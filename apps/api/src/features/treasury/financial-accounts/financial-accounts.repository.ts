/**
 * Rôle : accès SQL tenant-aware à `financial_accounts` et à ses soldes
 * calculés.
 *
 * Toutes les lectures et mutations sont filtrées par l'organisation issue de
 * `TreasuryContext`; elles passent par `SqlRepository` et le runner tenant.
 * Les valeurs fournies par le client sont toujours des paramètres liés.
 *
 * Responsabilités :
 * - projeter les comptes et leurs soldes depuis
 *   `v_financial_account_balances`;
 * - paginer les résultats selon `(created_at DESC, id DESC)`;
 * - vérifier l'association à `ledger_accounts` avant création ou modification;
 * - verrouiller les mutations qui dépendent de l'état du compte;
 * - refuser la modification d'un compte clôturé et sa clôture si des
 *   mouvements restent `unmatched`.
 *
 * Le repository ne reçoit aucun identifiant tenant provenant directement
 * d'une requête HTTP. Le service transmet le contexte validé par les guards.
 *
 * Dépendances : `SqlRepository`, `TenantContextRunner`, les helpers de
 * pagination keyset et les contrats validés de `financial-accounts.dto.ts`.
 * Ressources DB : `financial_accounts`, `account_transactions`,
 * `ledger_accounts`, `v_financial_account_balances`.
 * Migrations : `0017_treasury_ledger`, `0021_rls_supabase_hardening`.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateFinancialAccountsDto,
  FinancialAccountKind,
  FinancialAccountsListResultDto,
  ListFinancialAccountsQuery,
  UpdateFinancialAccountsDto,
} from './financial-accounts.dto';
import type { TreasuryContext } from '../treasury.types';
import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';

/**
 * Projection SQL d'un compte et de ses soldes courants.
 *
 * Les valeurs `NUMERIC` et les compteurs sont des chaînes pour éviter toute
 * perte de précision; les dates sont déjà sérialisées au format HTTP.
 */
export interface FinancialAccountsRow {
  /** UUID primaire du compte. */
  id: string;
  /** UUID de l'organisation propriétaire. */
  organizationId: string;
  /** Nature persistée du compte financier. */
  kind: FinancialAccountKind;
  /** Nom lisible du compte. */
  name: string;
  /** Devise ISO 4217 associée aux soldes et mouvements. */
  currency: string;
  /** Banque ou opérateur de paiement mobile, si disponible. */
  providerLabel: string | null;
  /** Référence masquée du compte, si disponible. */
  maskedReference: string | null;
  /** Solde d'ouverture exact en représentation décimale. */
  openingBalance: string;
  /** Date d'ouverture sérialisée en `YYYY-MM-DD`. */
  openingDate: string;
  /** UUID du compte comptable associé, ou null. */
  ledgerAccountId: string | null;
  /** Horodatage de création sérialisé en ISO-8601. */
  createdAt: string;
  /** Horodatage de clôture, ou null si le compte est ouvert. */
  closedAt: string | null;
  /** Solde courant exact calculé à partir du compte et de ses mouvements. */
  balance: string;
  /** Nombre SQL exact de mouvements de trésorerie non rapprochés. */
  unmatchedTransactions: string;
}

/**
 * Repository SQL des comptes financiers et de leurs opérations atomiques.
 */
@Injectable()
export class FinancialAccountsRepository extends SqlRepository {
  /**
   * Construit le repository avec le runner qui applique le contexte tenant.
   *
   * @param runner Exécuteur SQL transactionnel qui établit les variables RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Cherche un compte dans l'organisation active.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du compte.
   * @returns La projection calculée, ou null si absente/hors organisation.
   */
  async findById(
    ctx: TreasuryContext,
    id: string,
  ): Promise<FinancialAccountsRow | null> {
    return this.queryOne<FinancialAccountsRow>(
      ctx,
      `SELECT a.id, a.organization_id AS "organizationId", a.kind, a.name,
              a.currency, a.provider_label AS "providerLabel",
              a.masked_reference AS "maskedReference",
              a.opening_balance::text AS "openingBalance",
              a.opening_date::text AS "openingDate",
              a.ledger_account_id AS "ledgerAccountId",
              a.created_at::text AS "createdAt", a.closed_at::text AS "closedAt",
              COALESCE(b.balance, a.opening_balance)::text AS balance,
              COALESCE(b.unmatched_transactions, 0)::text AS "unmatchedTransactions"
         FROM financial_accounts a
         LEFT JOIN v_financial_account_balances b
           ON b.financial_account_id = a.id
        WHERE a.organization_id = $1 AND a.id = $2`,
      [ctx.organizationId, id],
    );
  }

  /**
   * Liste les comptes et leurs soldes selon les filtres demandés.
   *
   * Les comptes clôturés sont exclus par défaut. La pagination keyset utilise
   * l'ordre décroissant `(created_at, id)` et lit une ligne supplémentaire
   * pour calculer le curseur suivant.
   *
   * @param ctx Contexte Treasury validé.
   * @param query Filtres métier et curseur keyset.
   * @returns Les lignes de la page et le curseur opaque de continuation, ou
   *   `null` si la page est terminale.
   */
  async list(
    ctx: TreasuryContext,
    query: ListFinancialAccountsQuery,
  ): Promise<FinancialAccountsListResultDto> {
    const params: unknown[] = [ctx.organizationId];
    const filters = ['a.organization_id = $1'];
    if (!query.includeClosed) filters.push('a.closed_at IS NULL');
    if (query.kind) {
      params.push(query.kind);
      filters.push(`a.kind = $${params.length}`);
    }
    if (query.currency) {
      params.push(query.currency);
      filters.push(`a.currency = $${params.length}`);
    }
    const cursor = buildCursorClause(query.cursor, params.length + 1);
    if (cursor) {
      filters.push(cursor.where);
      params.push(...cursor.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<FinancialAccountsRow>(
      ctx,
      `SELECT a.id, a.organization_id AS "organizationId", a.kind, a.name,
              a.currency, a.provider_label AS "providerLabel",
              a.masked_reference AS "maskedReference",
              a.opening_balance::text AS "openingBalance",
              a.opening_date::text AS "openingDate",
              a.ledger_account_id AS "ledgerAccountId",
              a.created_at::text AS "createdAt", a.closed_at::text AS "closedAt",
              COALESCE(b.balance, a.opening_balance)::text AS balance,
              COALESCE(b.unmatched_transactions, 0)::text AS "unmatchedTransactions"
         FROM financial_accounts a
         LEFT JOIN v_financial_account_balances b
           ON b.financial_account_id = a.id
        WHERE ${filters.join(' AND ')}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      rows: page,
      nextCursor:
        hasMore && page.length > 0
          ? encodeCursor({
              createdAt: page[page.length - 1].createdAt,
              id: page[page.length - 1].id,
            })
          : null,
    };
  }

  /**
   * Crée un compte après validation éventuelle de son compte comptable lié.
   *
   * @param ctx Contexte Treasury validé.
   * @param input Données validées par le schéma de création.
   * @returns Le compte créé avec son solde d'ouverture.
   * @throws BadRequestException si le compte comptable est absent du tenant.
   * @throws Error si l'insertion ne retourne pas la ligne créée.
   */
  async create(
    ctx: TreasuryContext,
    input: CreateFinancialAccountsDto,
  ): Promise<FinancialAccountsRow> {
    if (input.ledgerAccountId) {
      const ledgerAccount = await this.queryOne<{
        /** UUID retourné pour confirmer l'existence tenant-aware du compte. */
        id: string;
      }>(
        ctx,
        `SELECT id FROM ledger_accounts
          WHERE organization_id = $1 AND id = $2`,
        [ctx.organizationId, input.ledgerAccountId],
      );
      if (!ledgerAccount) {
        throw new BadRequestException('Le compte du grand livre est invalide.');
      }
    }
    const row = await this.queryOne<FinancialAccountsRow>(
      ctx,
      `INSERT INTO financial_accounts
         (organization_id, kind, name, currency, provider_label,
          masked_reference, opening_balance, opening_date, ledger_account_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::numeric, COALESCE($8::date, CURRENT_DATE), $9)
       RETURNING id, organization_id AS "organizationId", kind, name, currency,
                 provider_label AS "providerLabel", masked_reference AS "maskedReference",
                 opening_balance::text AS "openingBalance", opening_date::text AS "openingDate",
                 ledger_account_id AS "ledgerAccountId", created_at::text AS "createdAt",
                 closed_at::text AS "closedAt", opening_balance::text AS balance,
                 '0'::text AS "unmatchedTransactions"`,
      [
        ctx.organizationId,
        input.kind,
        input.name,
        input.currency,
        input.providerLabel ?? null,
        input.maskedReference ?? null,
        input.openingBalance,
        input.openingDate ?? null,
        input.ledgerAccountId ?? null,
      ],
    );
    if (!row) throw new Error('La création du compte de trésorerie a échoué.');
    return row;
  }

  /**
   * Modifie uniquement les métadonnées fournies d'un compte encore ouvert.
   *
   * Un champ absent est laissé inchangé; un champ nullable transmis avec
   * `null` est effacé. La condition d'ouverture est vérifiée dans l'UPDATE
   * afin qu'une clôture concurrente ne permette pas de modifier le compte.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du compte.
   * @param input Métadonnées modifiables.
   * @returns La projection du compte modifié.
   * @throws NotFoundException si le compte est absent.
   * @throws ConflictException si le compte est clôturé.
   * @throws BadRequestException si le compte comptable lié est absent du tenant.
   */
  async update(
    ctx: TreasuryContext,
    id: string,
    input: UpdateFinancialAccountsDto,
  ): Promise<FinancialAccountsRow> {
    if (input.ledgerAccountId) {
      const ledgerAccount = await this.queryOne<{
        /** UUID retourné pour confirmer l'existence tenant-aware du compte. */
        id: string;
      }>(
        ctx,
        `SELECT id FROM ledger_accounts
          WHERE organization_id = $1 AND id = $2`,
        [ctx.organizationId, input.ledgerAccountId],
      );
      if (!ledgerAccount) {
        throw new BadRequestException('Le compte du grand livre est invalide.');
      }
    }
    const row = await this.queryOne<FinancialAccountsRow>(
      ctx,
      `UPDATE financial_accounts
          SET name = CASE WHEN $3::boolean THEN $4::text ELSE name END,
              provider_label = CASE WHEN $5::boolean THEN $6::text ELSE provider_label END,
              masked_reference = CASE WHEN $7::boolean THEN $8::text ELSE masked_reference END,
              ledger_account_id = CASE WHEN $9::boolean THEN $10::uuid ELSE ledger_account_id END
        WHERE organization_id = $1 AND id = $2 AND closed_at IS NULL
       RETURNING id, organization_id AS "organizationId", kind, name, currency,
                 provider_label AS "providerLabel", masked_reference AS "maskedReference",
                 opening_balance::text AS "openingBalance", opening_date::text AS "openingDate",
                 ledger_account_id AS "ledgerAccountId", created_at::text AS "createdAt",
                 closed_at::text AS "closedAt", opening_balance::text AS balance,
                 '0'::text AS "unmatchedTransactions"`,
      [
        ctx.organizationId,
        id,
        input.name !== undefined,
        input.name ?? null,
        input.providerLabel !== undefined,
        input.providerLabel ?? null,
        input.maskedReference !== undefined,
        input.maskedReference ?? null,
        input.ledgerAccountId !== undefined,
        input.ledgerAccountId ?? null,
      ],
    );
    if (!row) {
      const existing = await this.findById(ctx, id);
      if (!existing)
        throw new NotFoundException('Compte de trésorerie introuvable.');
      throw new ConflictException(
        'Un compte clôturé ne peut plus être modifié.',
      );
    }
    return row;
  }

  /**
   * Clôture le compte dans une transaction qui verrouille et contrôle ses
   * mouvements.
   *
   * Le compte est verrouillé avant le comptage des mouvements `unmatched`;
   * une clôture concurrente ou un mouvement en attente fait échouer toute la
   * transaction. L'horodatage de clôture est produit par PostgreSQL.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du compte à clôturer.
   * @returns Le compte avec sa date de clôture.
   * @throws NotFoundException si le compte est absent.
   * @throws ConflictException si le compte est déjà clôturé ou comporte des
   *   mouvements non rapprochés.
   * @throws Error si l'UPDATE ne retourne pas la ligne clôturée.
   */
  async close(ctx: TreasuryContext, id: string): Promise<FinancialAccountsRow> {
    return this.withTenant(ctx, async (q) => {
      const { rows: locked } = await q.query<{
        /** UUID du compte verrouillé, utilisé pour vérifier son existence. */
        id: string;
        /** Horodatage de clôture existant, ou null si le compte est ouvert. */
        closed_at: string | null;
      }>(
        `SELECT id, closed_at::text AS closed_at
           FROM financial_accounts
          WHERE organization_id = $1 AND id = $2
          FOR UPDATE`,
        [ctx.organizationId, id],
      );
      const account = locked[0];
      if (!account)
        throw new NotFoundException('Compte de trésorerie introuvable.');
      if (account.closed_at) {
        throw new ConflictException(
          'Le compte de trésorerie est déjà clôturé.',
        );
      }
      const { rows: unmatched } = await q.query<{
        /** Nombre exact de mouvements toujours à rapprocher. */
        count: string;
      }>(
        `SELECT count(*)::text AS count FROM account_transactions
          WHERE organization_id = $1 AND financial_account_id = $2
            AND match_status = 'unmatched'`,
        [ctx.organizationId, id],
      );
      if (Number(unmatched[0]?.count ?? 0) > 0) {
        throw new ConflictException(
          'Rapprochez ou ignorez les mouvements en attente avant de clôturer le compte.',
        );
      }
      const { rows } = await q.query<FinancialAccountsRow>(
        `UPDATE financial_accounts SET closed_at = now()
          WHERE organization_id = $1 AND id = $2
        RETURNING id, organization_id AS "organizationId", kind, name, currency,
                  provider_label AS "providerLabel", masked_reference AS "maskedReference",
                  opening_balance::text AS "openingBalance", opening_date::text AS "openingDate",
                  ledger_account_id AS "ledgerAccountId", created_at::text AS "createdAt",
                  closed_at::text AS "closedAt", opening_balance::text AS balance,
                  '0'::text AS "unmatchedTransactions"`,
        [ctx.organizationId, id],
      );
      const result = rows[0];
      if (!result)
        throw new Error('La clôture du compte de trésorerie a échoué.');
      return result;
    });
  }
}
