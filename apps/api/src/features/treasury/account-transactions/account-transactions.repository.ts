/**
 * Rôle : seul accès SQL de la ressource `account_transactions`.
 *
 * Toutes les opérations passent par `TenantContextRunner` et sont donc
 * scoppées à l'organisation courante avec les politiques RLS de PostgreSQL.
 * Les mouvements sont immuables côté métier après création :
 * `occurred_on`, `amount`, `currency`, `financial_account_id`,
 * `description`, `source` et `external_id` ne sont pas exposés à PATCH.
 *
 * Mutations disponibles :
 * - création manuelle atomique avec garde de compte ouvert/devise/date;
 * - rapprochement confirmé vers une écriture validée et miroir;
 * - ignore/reopen pour les états du workflow bancaire;
 * - aucune suppression dure : le mouvement reste une trace métier/audit.
 *
 * Dépendances : `SqlRepository`, `TenantContextRunner`,
 * `buildCursorClause`, `encodeCursor`, `TreasuryContext`.
 * Ressources DB : `account_transactions`, `financial_accounts`,
 * `accounting_entries`, `import_batches`.
 * Migrations : `0001_foundation`, `0017_treasury_ledger`,
 * `0021_rls_supabase_hardening`.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TreasuryContext } from '../treasury.types';
import type {
  CreateAccountTransactionsDto,
  ListAccountTransactionsQuery,
  TransactionSource,
} from './account-transactions.dto';

/**
 * Row projetée de `account_transactions`.
 *
 * - `amount` reste une chaîne décimale exacte pour préserver NUMERIC(18,2).
 * - `occurredOn` et `createdAt` sont sérialisés en chaînes côté SQL.
 * - `source`, `matchStatus`, `accountingEntryId` et `importBatchId` sont
 *   relus depuis PostgreSQL plutôt que dérivés côté HTTP.
 *
 * `accountingEntryId` est non nul uniquement pour `matchStatus = 'matched'`.
 * Cette cohérence est garantie par la contrainte SQL
 * `account_transactions_match_link`.
 */
export interface AccountTransactionsRow {
  /** UUID primaire du mouvement. */
  id: string;
  /** UUID du tenant propriétaire du mouvement. */
  organizationId: string;
  /** UUID du compte financier associé. */
  financialAccountId: string;
  /** Date effective du mouvement sérialisée en `YYYY-MM-DD`. */
  occurredOn: string;
  /** Montant signé exact en représentation décimale. */
  amount: string;
  /** Code devise ISO 4217. */
  currency: string;
  /** Libellé métier du mouvement. */
  description: string;
  /** Référence source externe, si disponible. */
  externalId: string | null;
  /** Origine persistée (`manual`, `import`, `api` ou `provider`). */
  source: TransactionSource;
  /** État actuel du rapprochement. */
  matchStatus: 'unmatched' | 'matched' | 'ignored';
  /** UUID de l'écriture liée uniquement si le statut est `matched`. */
  accountingEntryId: string | null;
  /** UUID du lot source pour un mouvement importé. */
  importBatchId: string | null;
  /** Horodatage de création sérialisé par PostgreSQL. */
  createdAt: string;
}

/**
 * Projection d'une écriture comptable validée candidate au rapprochement.
 *
 * Les champs sont sélectionnés uniquement après filtrage tenant, devise,
 * montant, sens et fenêtre de dates dans le repository.
 */
export interface ReconciliationCandidateRow {
  /** UUID de l'écriture comptable. */
  id: string;
  /** Numéro séquentiel affiché dans Accounting. */
  entryNumber: string;
  /** Date comptable au format `YYYY-MM-DD`. */
  entryDate: string;
  /** Montant non signé exact de l'écriture. */
  amount: string;
  /** Code devise ISO 4217 de l'écriture. */
  currency: string;
  /** Nature permettant de vérifier le sens du mouvement. */
  kind: 'income' | 'expense';
  /** Libellé descriptif de l'écriture. */
  description: string;
  /** Tiers de l'écriture, si renseigné. */
  partyId: string | null;
  /** Les candidats retournés sont tous validés. */
  status: 'validated';
}

/**
 * Accès SQL tenant-aware aux mouvements et aux transitions de rapprochement.
 */
@Injectable()
export class AccountTransactionsRepository extends SqlRepository {
  /**
   * Construit le dépôt avec l'exécuteur SQL tenant-aware.
   *
   * @param runner Exécuteur transactionnel qui pose les variables RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Lit un mouvement par UUID dans l'organisation courante.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du mouvement.
   * @returns La ligne projetée ou `null` si elle est absente/hors tenant.
   */
  async findById(
    ctx: TreasuryContext,
    id: string,
  ): Promise<AccountTransactionsRow | null> {
    return this.queryOne<AccountTransactionsRow>(
      ctx,
      `SELECT id, organization_id AS "organizationId",
              financial_account_id AS "financialAccountId",
              occurred_on::text AS "occurredOn", amount::text AS amount, currency,
              description, external_id AS "externalId", source,
              match_status AS "matchStatus",
              accounting_entry_id AS "accountingEntryId",
              import_batch_id AS "importBatchId", created_at::text AS "createdAt"
         FROM account_transactions
        WHERE organization_id = $1 AND id = $2`,
      [ctx.organizationId, id],
    );
  }

  /**
   * Liste les mouvements et construit la page suivante si nécessaire.
   *
   * Les filtres sont ajoutés avec des paramètres SQL liés; le curseur suit
   * l'ordre `created_at DESC, id DESC`.
   *
   * @param ctx Contexte Treasury validé.
   * @param query Filtres validés et limites de pagination.
   * @returns Les lignes et le curseur opaque de continuation éventuel.
   */
  async list(
    ctx: TreasuryContext,
    query: ListAccountTransactionsQuery,
  ): Promise<{ rows: AccountTransactionsRow[]; nextCursor: string | null }> {
    const params: unknown[] = [ctx.organizationId];
    const filters = ['organization_id = $1'];
    if (query.financialAccountId) {
      params.push(query.financialAccountId);
      filters.push(`financial_account_id = $${params.length}`);
    }
    if (query.matchStatus) {
      params.push(query.matchStatus);
      filters.push(`match_status = $${params.length}`);
    }
    if (query.occurredFrom) {
      params.push(query.occurredFrom);
      filters.push(`occurred_on >= $${params.length}::date`);
    }
    if (query.occurredTo) {
      params.push(query.occurredTo);
      filters.push(`occurred_on <= $${params.length}::date`);
    }
    const cursor = buildCursorClause(query.cursor, params.length + 1);
    if (cursor) {
      filters.push(cursor.where);
      params.push(...cursor.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<AccountTransactionsRow>(
      ctx,
      `SELECT id, organization_id AS "organizationId",
              financial_account_id AS "financialAccountId",
              occurred_on::text AS "occurredOn", amount::text AS amount, currency,
              description, external_id AS "externalId", source,
              match_status AS "matchStatus",
              accounting_entry_id AS "accountingEntryId",
              import_batch_id AS "importBatchId", created_at::text AS "createdAt"
         FROM account_transactions
        WHERE ${filters.join(' AND ')}
        ORDER BY created_at DESC, id DESC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      rows: page,
      nextCursor:
        hasMore && page.length
          ? encodeCursor({
              createdAt: page[page.length - 1].createdAt,
              id: page[page.length - 1].id,
            })
          : null,
    };
  }

  /**
   * Crée un mouvement manuel non rapproché dans une transaction.
   *
   * Verrouille le compte financier et vérifie son existence, son état, sa
   * devise et sa date d'ouverture avant l'insertion.
   *
   * @param ctx Contexte Treasury validé.
   * @param input Données manuelles validées.
   * @returns La ligne créée par PostgreSQL.
   * @throws NotFoundException si le compte n'appartient pas au tenant.
   * @throws ConflictException si le compte est fermé.
   * @throws BadRequestException si la devise ou la date est incompatible.
   */
  async create(
    ctx: TreasuryContext,
    input: CreateAccountTransactionsDto,
  ): Promise<AccountTransactionsRow> {
    return this.withTenant(ctx, async (q) => {
      const { rows: accounts } = await q.query<{
        currency: string;
        closed_at: string | null;
        opening_date: string;
      }>(
        `SELECT currency, closed_at::text AS closed_at,
                opening_date::text AS opening_date
           FROM financial_accounts
          WHERE organization_id = $1 AND id = $2
          FOR UPDATE`,
        [ctx.organizationId, input.financialAccountId],
      );
      const account = accounts[0];
      if (!account)
        throw new NotFoundException('Compte de trésorerie introuvable.');
      if (account.closed_at) {
        throw new ConflictException(
          'Un mouvement ne peut pas être ajouté à un compte clôturé.',
        );
      }
      if (account.currency !== input.currency) {
        throw new BadRequestException(
          'La devise du mouvement doit correspondre au compte.',
        );
      }
      if (input.occurredOn < account.opening_date) {
        throw new BadRequestException(
          'La date du mouvement précède la date d’ouverture du compte.',
        );
      }
      const { rows } = await q.query<AccountTransactionsRow>(
        `INSERT INTO account_transactions
           (organization_id, financial_account_id, occurred_on, amount, currency,
            description, external_id, source, match_status)
         VALUES ($1, $2, $3::date, $4::numeric, $5, $6, $7, 'manual', 'unmatched')
         RETURNING id, organization_id AS "organizationId",
                   financial_account_id AS "financialAccountId",
                   occurred_on::text AS "occurredOn", amount::text AS amount, currency,
                   description, external_id AS "externalId", source,
                   match_status AS "matchStatus",
                   accounting_entry_id AS "accountingEntryId",
                   import_batch_id AS "importBatchId", created_at::text AS "createdAt"`,
        [
          ctx.organizationId,
          input.financialAccountId,
          input.occurredOn,
          input.amount,
          input.currency,
          input.description,
          input.externalId ?? null,
        ],
      );
      const row = rows[0];
      if (!row)
        throw new Error('La création du mouvement de trésorerie a échoué.');
      return row;
    });
  }

  /**
   * Charge un mouvement non rapproché et ses écritures candidates validées.
   *
   * Les candidats doivent correspondre à la devise, au montant absolu, au
   * sens et à une fenêtre de dates de 90 jours; les écritures déjà utilisées
   * sont exclues.
   *
   * @param ctx Contexte Treasury validé.
   * @param transactionId UUID du mouvement.
   * @returns Le mouvement et les écritures candidates.
   * @throws NotFoundException si le mouvement est absent du tenant.
   * @throws ConflictException si le mouvement n'est pas `unmatched`.
   */
  async findMatchCandidates(
    ctx: TreasuryContext,
    transactionId: string,
  ): Promise<{
    transaction: AccountTransactionsRow;
    candidates: ReconciliationCandidateRow[];
  }> {
    return this.withTenant(ctx, async (q) => {
      const { rows: transactionRows } = await q.query<AccountTransactionsRow>(
        `SELECT id, organization_id AS "organizationId",
                financial_account_id AS "financialAccountId",
                occurred_on::text AS "occurredOn", amount::text AS amount, currency,
                description, external_id AS "externalId", source,
                match_status AS "matchStatus",
                accounting_entry_id AS "accountingEntryId",
                import_batch_id AS "importBatchId", created_at::text AS "createdAt"
           FROM account_transactions
          WHERE organization_id = $1 AND id = $2`,
        [ctx.organizationId, transactionId],
      );
      const transaction = transactionRows[0];
      if (!transaction) throw new NotFoundException('Mouvement introuvable.');
      if (transaction.matchStatus !== 'unmatched') {
        throw new ConflictException(
          'Seuls les mouvements non rapprochés peuvent être proposés.',
        );
      }
      const kind = transaction.amount.startsWith('-') ? 'expense' : 'income';
      const { rows: candidates } = await q.query<ReconciliationCandidateRow>(
        `SELECT id, entry_number AS "entryNumber", entry_date::text AS "entryDate",
                amount::text AS amount, currency, kind, description,
                party_id AS "partyId", status
           FROM accounting_entries
          WHERE organization_id = $1 AND status = 'validated'
            AND currency = $2 AND amount = abs($3::numeric) AND kind = $4
            AND entry_date BETWEEN $5::date - 90 AND $5::date + 90
            AND NOT EXISTS (
              SELECT 1 FROM account_transactions t
               WHERE t.organization_id = $1
                 AND t.accounting_entry_id = accounting_entries.id
                 AND t.match_status = 'matched'
            )
          ORDER BY abs(entry_date - $5::date), id
          LIMIT 500`,
        [
          ctx.organizationId,
          transaction.currency,
          transaction.amount,
          kind,
          transaction.occurredOn,
        ],
      );
      return { transaction, candidates };
    });
  }

  /**
   * Lie atomiquement un mouvement à une écriture comptable validée.
   *
   * Les deux lignes sont verrouillées et les attributs métier sont contrôlés
   * avant la mise à jour conditionnelle du mouvement.
   *
   * @param ctx Contexte Treasury validé.
   * @param transactionId UUID du mouvement.
   * @param accountingEntryId UUID de l'écriture comptable.
   * @returns Le mouvement après passage à `matched`.
   * @throws NotFoundException si l'une des deux lignes est absente du tenant.
   * @throws BadRequestException si l'écriture ne correspond pas au mouvement.
   * @throws ConflictException si le mouvement a déjà été traité.
   */
  async match(
    ctx: TreasuryContext,
    transactionId: string,
    accountingEntryId: string,
  ): Promise<AccountTransactionsRow> {
    return this.withTenant(ctx, async (q) => {
      const { rows: transactions } = await q.query<{
        amount: string;
        currency: string;
        match_status: string;
      }>(
        `SELECT amount::text AS amount, currency, match_status
           FROM account_transactions
          WHERE organization_id = $1 AND id = $2
          FOR UPDATE`,
        [ctx.organizationId, transactionId],
      );
      const transaction = transactions[0];
      if (!transaction) throw new NotFoundException('Mouvement introuvable.');
      if (transaction.match_status !== 'unmatched') {
        throw new ConflictException(
          'Ce mouvement n’est plus disponible pour rapprochement.',
        );
      }
      const { rows: entries } = await q.query<{
        amount: string;
        currency: string;
        kind: string;
        status: string;
      }>(
        `SELECT amount::text AS amount, currency, kind, status
           FROM accounting_entries
          WHERE organization_id = $1 AND id = $2
          FOR UPDATE`,
        [ctx.organizationId, accountingEntryId],
      );
      const entry = entries[0];
      if (!entry)
        throw new NotFoundException('Écriture comptable introuvable.');
      if (
        entry.status !== 'validated' ||
        entry.currency !== transaction.currency ||
        entry.amount !== transaction.amount.replace(/^-/, '') ||
        (entry.kind === 'income') !== !transaction.amount.startsWith('-')
      ) {
        throw new BadRequestException(
          'L’écriture doit être validée et correspondre au montant, à la devise et au sens du mouvement.',
        );
      }
      const { rows } = await q.query<AccountTransactionsRow>(
        `UPDATE account_transactions
            SET accounting_entry_id = $3, match_status = 'matched'
          WHERE organization_id = $1 AND id = $2 AND match_status = 'unmatched'
        RETURNING id, organization_id AS "organizationId",
                  financial_account_id AS "financialAccountId",
                  occurred_on::text AS "occurredOn", amount::text AS amount, currency,
                  description, external_id AS "externalId", source,
                  match_status AS "matchStatus",
                  accounting_entry_id AS "accountingEntryId",
                  import_batch_id AS "importBatchId", created_at::text AS "createdAt"`,
        [ctx.organizationId, transactionId, accountingEntryId],
      );
      if (!rows[0]) {
        throw new ConflictException(
          'Ce mouvement a été rapproché entre-temps.',
        );
      }
      return rows[0];
    });
  }

  /**
   * Ignore un mouvement encore en attente de rapprochement.
   *
   * @param ctx Contexte Treasury validé.
   * @param transactionId UUID du mouvement.
   * @returns Le mouvement après passage à `ignored`.
   * @throws NotFoundException si le mouvement est absent du tenant.
   * @throws ConflictException si le mouvement a déjà été traité.
   */
  async ignore(
    ctx: TreasuryContext,
    transactionId: string,
  ): Promise<AccountTransactionsRow> {
    const row = await this.queryOne<AccountTransactionsRow>(
      ctx,
      `UPDATE account_transactions
          SET match_status = 'ignored'
        WHERE organization_id = $1 AND id = $2 AND match_status = 'unmatched'
      RETURNING id, organization_id AS "organizationId",
                financial_account_id AS "financialAccountId",
                occurred_on::text AS "occurredOn", amount::text AS amount, currency,
                description, external_id AS "externalId", source,
                match_status AS "matchStatus",
                accounting_entry_id AS "accountingEntryId",
                import_batch_id AS "importBatchId", created_at::text AS "createdAt"`,
      [ctx.organizationId, transactionId],
    );
    if (row) return row;
    const existing = await this.findById(ctx, transactionId);
    if (!existing) throw new NotFoundException('Mouvement introuvable.');
    throw new ConflictException(
      'Seul un mouvement non rapproché peut être ignoré.',
    );
  }

  /**
   * Remet un mouvement traité dans l'état `unmatched`.
   *
   * Autorisé pour `matched` et `ignored`; une transaction déjà unmatched est
   * refusée comme opération sans effet. Pour un match confirmé, la FK
   * `accounting_entry_id` est atomiquement relâchée puis le statut repasse
   * à `unmatched`. Un mouvement importé reprend aussi son flux normal de
   * rapprochement.
   *
   * @param ctx Contexte Treasury validé.
   * @param transactionId UUID du mouvement.
   * @returns Le mouvement réinitialisé à `unmatched`.
   * @throws NotFoundException si le mouvement est absent du tenant.
   * @throws ConflictException si le mouvement ne peut pas être rouvert.
   */
  async reopen(
    ctx: TreasuryContext,
    transactionId: string,
  ): Promise<AccountTransactionsRow> {
    const row = await this.queryOne<AccountTransactionsRow>(
      ctx,
      `UPDATE account_transactions
          SET match_status = 'unmatched',
              accounting_entry_id = NULL
        WHERE organization_id = $1
          AND id = $2
          AND match_status IN ('matched', 'ignored')
      RETURNING id, organization_id AS "organizationId",
                financial_account_id AS "financialAccountId",
                occurred_on::text AS "occurredOn", amount::text AS amount, currency,
                description, external_id AS "externalId", source,
                match_status AS "matchStatus",
                accounting_entry_id AS "accountingEntryId",
                import_batch_id AS "importBatchId", created_at::text AS "createdAt"`,
      [ctx.organizationId, transactionId],
    );
    if (row) return row;

    const existing = await this.findById(ctx, transactionId);
    if (!existing) throw new NotFoundException('Mouvement introuvable.');
    if (existing.matchStatus === 'unmatched') {
      throw new ConflictException(
        'Le mouvement est déjà en attente de rapprochement.',
      );
    }
    throw new ConflictException('Le mouvement ne peut pas être rouvert.');
  }
}
