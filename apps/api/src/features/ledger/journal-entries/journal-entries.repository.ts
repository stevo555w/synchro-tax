/**
 * Accès SQL tenant-scoped aux écritures du grand livre et à leur balance.
 *
 * Ce dépôt est la frontière de persistance du sous-domaine `journal-entries`.
 * Il ne reçoit jamais une organisation issue du corps HTTP : l'identifiant
 * transmis par le service est combiné au `TenantContext` et chaque requête de
 * lecture/mutation le contraint explicitement.
 *
 * Responsabilités couvertes :
 *   - lecture d'une écriture, pagination keyset et lecture groupée des lignes;
 *   - calcul SQL de la balance pour le plan validé;
 *   - création/suppression transactionnelle des brouillons manuels;
 *   - transition de posting, extourne et comptabilisation d'une écriture
 *     métier produite par le module Accounting;
 *   - écriture des audits et traduction des préconditions SQL en résultats ou
 *     exceptions de domaine.
 *
 * Garanties transactionnelles :
 *   - `withTenant` enveloppe chaque ensemble de mutations afin d'établir le
 *     contexte de tenant et de valider/annuler la transaction;
 *   - le verrou `FOR UPDATE` protège les transitions concurrentes;
 *   - la création des écritures/lignes, la transition d'état et l'audit
 *     correspondent à une seule unité atomique, sauf l'audit secondaire
 *     Accounting explicitement best-effort;
 *   - les lignes d'une écriture postée sont conservées et ne sont pas
 *     modifiées par une suppression manuelle.
 *
 * Règles de posting métier :
 *   - une écriture comptable source doit être un brouillon et disposer d'un
 *     plan validé, d'un compte financier imputable, d'un mapping
 *     `accounting_category_accounts` propre à l'organisation et d'un journal
 *     actif correspondant;
 *   - le débit/crédit est inversé selon le type recette/dépense;
 *   - les écritures en devise étrangère conservent devise, montant et taux
 *     d'origine sur les lignes, tandis que le grand livre reste en devise de
 *     base;
 *   - les comptes globaux sont admis uniquement lorsqu'ils appartiennent au
 *     plan affecté et sont actifs/imputables.
 *
 * Pagination :
 *   - la liste des écritures est triée par `created_at DESC, id DESC`;
 *   - les lignes sont triées par UUID d'écriture, numéro de ligne et UUID;
 *   - chaque requête lit `limit + 1` pour déterminer si un curseur suivant
 *     doit être fourni.
 *
 * Dépend de `SqlRepository`, `TenantContextRunner`, du générateur de curseur
 * commun et des types de lignes/écritures comptables. Ce dépôt n'exécute pas
 * de validation DTO ni de contrôle de permission.
 *
 * Tables consultées/modifiées :
 * `journal_entries`, `journal_lines`, `journals`, `accounting_periods`,
 * `accounting_entries`, `organizations`, `account_plans`, `ledger_accounts`,
 * `financial_accounts`, `accounting_categories`,
 * `accounting_category_accounts`, `audit_events`.
 *
 * Migration fondatrice : `0017_treasury_ledger`; les correspondances
 * organisationnelles sont introduites dans la migration propre aux catégories.
 */
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  TenantContext,
  TenantQuery,
} from '../../../database/tenant-context';
import type {
  CreateJournalEntryDto,
  JournalEntrySourceType,
  ListJournalEntriesQuery,
  ReverseJournalEntryDto,
} from './journal-entries.dto';
import type { JournalKind } from '../journals/journals.dto';
import type { TrialBalanceQuery } from './trial-balance.dto';
import type { AccountingEntriesRow } from '../../accounting/entries/accounting-entries.repository';
import {
  JOURNAL_LINE_COLUMNS,
  type JournalLinesRow,
} from '../journal-lines/journal-lines.repository';

/** Projection complète d'une écriture et des métadonnées de son journal. */
export interface JournalEntriesRow {
  /** UUID primaire de l'écriture. */
  id: string;
  /** UUID de l'organisation propriétaire, sélectionné pour le cloisonnement. */
  organizationId: string;
  /** UUID du journal auquel l'écriture est rattachée. */
  journalId: string;
  /** Date comptable au format ISO YYYY-MM-DD. */
  entryDate: string;
  /** Référence fonctionnelle facultative de l'écriture. */
  reference: string | null;
  /** Libellé principal conservé avec l'écriture. */
  description: string;
  /** État SQL courant de l'écriture. */
  status: 'draft' | 'posted' | 'reversed';
  /** Type du journal associé. */
  journalKind: JournalKind;
  /** Devise de base dans laquelle les lignes sont enregistrées. */
  currency: string;
  /** UUID de l'utilisateur créateur. */
  createdBy: string;
  /** Horodatage SQL de création. */
  createdAt: Date;
  /** Horodatage du posting, nul pour un brouillon. */
  postedAt: Date | null;
  /** UUID du validateur, nul avant posting. */
  postedBy: string | null;
  /** UUID de l'écriture d'extourne liée, le cas échéant. */
  reversalEntryId: string | null;
  /** Origine métier; null pour les écritures historiques sans source codée. */
  sourceType: JournalEntrySourceType | null;
  /** UUID de l'objet métier source, s'il existe. */
  sourceId: string | null;
}

/** Projection SQL d'un compte et de ses trois agrégats de balance. */
export interface TrialBalanceAccountRow {
  /** UUID du compte comptable. */
  id: string;
  /** Numéro ordonné du compte dans le plan. */
  number: string;
  /** Libellé de référence du compte. */
  label: string;
  /** Total débit en texte décimal sans conversion flottante. */
  debit: string;
  /** Total crédit en texte décimal sans conversion flottante. */
  credit: string;
  /** Solde débit moins crédit en texte décimal. */
  balance: string;
}

/** Résultat du plan validé et des comptes pour une balance. */
export interface TrialBalanceRows {
  /** UUID du plan comptable effectivement utilisé. */
  planId: string;
  /** Devise de base de l'organisation associée au plan. */
  baseCurrency: string;
  /** Comptes du plan, y compris ceux sans mouvement. */
  accounts: TrialBalanceAccountRow[];
}

/** Projection minimale de la source Accounting lue lors d'un posting. */
interface AccountingSourceEntryRow {
  /** UUID primaire de l'écriture Accounting. */
  id: string;
  /** Tenant propriétaire de l'écriture source. */
  organizationId: string;
  /** Référence générée par le module Accounting. */
  entryNumber: string;
  /** Détermine le sens de l'imputation entre trésorerie et catégorie. */
  kind: 'income' | 'expense';
  /** Date comptable source. */
  entryDate: string;
  /** Montant dans la devise d'origine. */
  amount: string;
  /** Montant converti en devise de base. */
  amountBase: string;
  /** Taux appliqué à la conversion, conservé en chaîne exacte. */
  exchangeRate: string;
  /** Devise d'origine de l'opération. */
  currency: string;
  /** Catégorie comptable à relier au plan de l'organisation. */
  categoryId: string;
  /** Libellé partagé par les lignes générées. */
  description: string;
  /** Tiers métier facultatif recopié sur les lignes. */
  partyId: string | null;
  /** État source relu sous forme de texte SQL. */
  status: string;
  /** Compte financier d'origine dont le compte de grand livre sert au posting. */
  financialAccountId: string | null;
}

/** Projection des comptes résolus nécessaires à la génération des lignes. */
interface AccountingPostingRow {
  /** Devise de base de l'organisation. */
  baseCurrency: string;
  /** Nature du compte financier pour choisir le journal correspondant. */
  financialAccountKind: 'cash' | 'bank' | 'mobile_money' | 'other';
  /** Compte du grand livre associé au compte financier. */
  cashLedgerAccountId: string | null;
  /** Indique si le compte de trésorerie est actif. */
  cashLedgerAccountActive: boolean | null;
  /** Indique si le compte de trésorerie accepte des imputations. */
  cashLedgerAccountPostable: boolean | null;
  /** Compte organisationnel associé à la catégorie comptable. */
  categoryLedgerAccountId: string | null;
  /** Indique si le compte de catégorie est actif. */
  categoryLedgerAccountActive: boolean | null;
  /** Indique si le compte de catégorie accepte des imputations. */
  categoryLedgerAccountPostable: boolean | null;
}

/**
 * Résultat déterministe d'une tentative de posting manuel.
 *
 * Les états de conflit métier sont retournés explicitement plutôt que
 * transformés ici en exceptions HTTP; le use case choisit la traduction.
 */
export type PostJournalEntryResult =
  | { kind: 'posted'; id: string }
  | { kind: 'not-found' }
  | { kind: 'not-draft' }
  | { kind: 'period-closed' };

/** Résultat atomique d'une tentative d'extourne manuelle. */
export type ReverseJournalEntryResult =
  | { kind: 'reversed'; id: string; reversedEntryId: string }
  | { kind: 'not-found' }
  | { kind: 'not-posted' }
  | { kind: 'source-owned' }
  | { kind: 'period-closed' }
  | { kind: 'transition-conflict' };

/**
 * Projection SQL centralisée des colonnes exposées par une écriture.
 *
 * Tous les alias sont camelCase pour correspondre à `JournalEntriesRow`.
 */
const ENTRY_COLUMNS = `
  je.id,
  je.organization_id AS "organizationId",
  je.journal_id AS "journalId",
  je.entry_date::text AS "entryDate",
  je.reference,
  je.description,
  je.status::text AS status,
  j.kind::text AS "journalKind",
  je.currency,
  je.created_by AS "createdBy",
  je.created_at AS "createdAt",
  je.posted_at AS "postedAt",
  je.posted_by AS "postedBy",
  je.reversal_entry_id AS "reversalEntryId",
  je.source_type AS "sourceType",
  je.source_id AS "sourceId"
`;

@Injectable()
export class JournalEntriesRepository extends SqlRepository {
  private readonly logger = new Logger(JournalEntriesRepository.name);

  /**
   * Initialise les primitives SQL avec le runner de contexte tenant.
   *
   * @param runner Runner qui établit le tenant et la transaction SQL.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche une écriture dans une organisation donnée.
   *
   * L'organisation figure toujours dans le prédicat SQL; un UUID valide
   * appartenant à un autre tenant est donc indistinguable d'un UUID absent.
   *
   * @param ctx Contexte tenant de la requête.
   * @param organizationId UUID de l'organisation autorisée.
   * @param id UUID de l'écriture recherchée.
   * @returns Projection normalisée ou null si absente/hors organisation.
   */
  findById(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<JournalEntriesRow | null> {
    return this.queryOne<JournalEntriesRow>(
      ctx,
      `SELECT ${ENTRY_COLUMNS}
         FROM journal_entries je
         JOIN journals j ON j.id = je.journal_id
        WHERE je.organization_id = $1 AND je.id = $2`,
      [organizationId, id],
    );
  }

  /**
   * Poste un brouillon manuel dans une période comptable ouverte.
   *
   * La ligne est verrouillée avant vérification; l'état est relu dans la
   * mutation afin de prévenir une double comptabilisation concurrente.
   * Posting et événement d'audit sont exécutés dans la même transaction.
   *
   * @param ctx Contexte tenant à établir.
   * @param organizationId Organisation propriétaire.
   * @param journalEntryId Écriture candidate.
   * @param userId Validateur attribué à l'écriture et à l'audit.
   * @param correlationId Identifiant de corrélation de l'audit.
   * @returns Résultat typé `posted`, `not-found`, `not-draft` ou
   * `period-closed`.
   */
  async postDraft(
    ctx: TenantContext,
    organizationId: string,
    journalEntryId: string,
    userId: string,
    correlationId: string,
  ): Promise<PostJournalEntryResult> {
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<{ id: string; status: string }>(
        `SELECT id, status::text AS status
           FROM journal_entries
          WHERE id = $1 AND organization_id = $2
          FOR UPDATE`,
        [journalEntryId, organizationId],
      );
      const entry = rows[0];
      if (!entry) return { kind: 'not-found' };
      if (entry.status !== 'draft') return { kind: 'not-draft' };

      const { rows: periodRows } = await q.query<{ id: string }>(
        `SELECT id
           FROM accounting_periods
          WHERE organization_id = $1
            AND status = 'open'
            AND period @> (
              SELECT entry_date
                FROM journal_entries
               WHERE id = $2 AND organization_id = $1
            )
          LIMIT 1`,
        [organizationId, journalEntryId],
      );
      if (!periodRows[0]) return { kind: 'period-closed' };

      const { rows: posted } = await q.query<{ id: string }>(
        `UPDATE journal_entries
            SET status = 'posted', posted_at = now(), posted_by = $1
          WHERE id = $2 AND organization_id = $3 AND status = 'draft'
       RETURNING id`,
        [userId, journalEntryId, organizationId],
      );
      if (!posted[0]) return { kind: 'not-draft' };
      await q.query(
        `INSERT INTO audit_events
           (actor_type, actor_user_id, organization_id, action,
            object_type, object_id, outcome, reason, correlation_id, metadata)
         VALUES ('user', $1, $2, 'ledger.journal_entry_posted',
                 'journal_entry', $3, 'success', 'Posting manuel', $4, '{}'::jsonb)`,
        [userId, organizationId, posted[0].id, correlationId],
      );
      return { kind: 'posted', id: posted[0].id };
    });
  }

  /**
   * Crée et poste l'extourne miroir d'une écriture manuelle.
   *
   * L'originale est verrouillée, puis les lignes sont copiées avec débit et
   * crédit inversés. La nouvelle écriture est postée, l'originale marquée
   * `reversed`, puis l'audit est inséré dans la même transaction. Une course
   * de transition est convertie en résultat `transition-conflict`; toute
   * autre erreur SQL est propagée pour permettre le rollback.
   *
   * @param ctx Contexte tenant à établir.
   * @param organizationId Organisation propriétaire.
   * @param journalEntryId UUID de l'originale à extourner.
   * @param userId Opérateur à attribuer au posting de l'extourne.
   * @param correlationId Identifiant de corrélation de l'audit.
   * @param input Date d'extourne et motif.
   * @returns Résultat explicite ou raisons de refus.
   */
  async reverseManualEntry(
    ctx: TenantContext,
    organizationId: string,
    journalEntryId: string,
    userId: string,
    correlationId: string,
    input: ReverseJournalEntryDto,
  ): Promise<ReverseJournalEntryResult> {
    try {
      return await this.withTenant(ctx, async (q) => {
        const { rows } = await q.query<{
          id: string;
          journalId: string;
          status: string;
          currency: string;
          sourceType: JournalEntrySourceType | null;
        }>(
          `SELECT id, journal_id AS "journalId",
                  status::text AS status, currency,
                  source_type AS "sourceType"
             FROM journal_entries
            WHERE id = $1 AND organization_id = $2
            FOR UPDATE`,
          [journalEntryId, organizationId],
        );
        const entry = rows[0];
        if (!entry) return { kind: 'not-found' };
        if (entry.status !== 'posted') return { kind: 'not-posted' };
        if (entry.sourceType !== 'manual' && entry.sourceType !== null) {
          return { kind: 'source-owned' };
        }

        const { rows: openPeriodRows } = await q.query<{ id: string }>(
          `SELECT id FROM accounting_periods
            WHERE organization_id = $1
              AND status = 'open'
              AND period @> $2::date
            LIMIT 1`,
          [organizationId, input.reversalDate],
        );
        if (!openPeriodRows[0]) return { kind: 'period-closed' };

        const { rows: reversalRows } = await q.query<{ id: string }>(
          `INSERT INTO journal_entries
             (organization_id, journal_id, entry_date, reference, description,
              currency, created_by)
           VALUES ($1, $2, $3::date, NULL, $4, $5, $6)
           RETURNING id`,
          [
            organizationId,
            entry.journalId,
            input.reversalDate,
            `Extourne ${entry.id}: ${input.reason}`,
            entry.currency,
            userId,
          ],
        );
        const reversalId = reversalRows[0]?.id;
        if (!reversalId) {
          throw new Error('journal_entries reversal insert returned no row');
        }

        await q.query(
          `INSERT INTO journal_lines
             (organization_id, journal_entry_id, line_no, ledger_account_id,
              debit, credit, description, party_id, original_currency,
              original_amount, exchange_rate)
           SELECT organization_id, $2, line_no, ledger_account_id,
                  credit, debit, description, party_id, original_currency,
                  original_amount, exchange_rate
             FROM journal_lines
            WHERE organization_id = $1 AND journal_entry_id = $3
            ORDER BY line_no`,
          [organizationId, reversalId, entry.id],
        );

        const { rows: postedRows } = await q.query<{ id: string }>(
          `UPDATE journal_entries
              SET status = 'posted', posted_at = now(), posted_by = $1
            WHERE id = $2 AND organization_id = $3 AND status = 'draft'
         RETURNING id`,
          [userId, reversalId, organizationId],
        );
        if (!postedRows[0]) throw new JournalEntryTransitionConflictError();

        const { rows: reversedRows } = await q.query<{ id: string }>(
          `UPDATE journal_entries
              SET status = 'reversed',
                  reversal_entry_id = $1,
                  reversed_at = now()
            WHERE id = $2 AND organization_id = $3 AND status = 'posted'
         RETURNING id`,
          [reversalId, entry.id, organizationId],
        );
        if (!reversedRows[0]) throw new JournalEntryTransitionConflictError();
        await q.query(
          `INSERT INTO audit_events
             (actor_type, actor_user_id, organization_id, action,
              object_type, object_id, outcome, reason, correlation_id, metadata)
           VALUES ('user', $1, $2, 'ledger.journal_entry_reversed',
                   'journal_entry', $3, 'success', $4, $5, $6::jsonb)`,
          [
            userId,
            organizationId,
            entry.id,
            input.reason,
            correlationId,
            JSON.stringify({ reversalEntryId: reversalId }),
          ],
        );
        return {
          kind: 'reversed',
          id: reversalId,
          reversedEntryId: entry.id,
        };
      });
    } catch (error) {
      if (error instanceof JournalEntryTransitionConflictError) {
        return { kind: 'transition-conflict' };
      }
      throw error;
    }
  }

  /**
   * Recherche une page d'écritures dans l'organisation, du plus récent au plus ancien.
   *
   * Les filtres facultatifs sont combinés par AND. Le curseur keyset partage
   * le même ordre de tri `created_at DESC, id DESC`; un élément supplémentaire
   * permet de distinguer la dernière page.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId UUID du tenant courant.
   * @param query Filtres Zod et curseur de la page.
   * @returns Page SQL et curseur opaque de continuation éventuel.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListJournalEntriesQuery,
  ): Promise<{ rows: JournalEntriesRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId];
    const filters = ['je.organization_id = $1'];
    if (query.status) {
      params.push(query.status);
      filters.push(`je.status = $${params.length}`);
    }
    if (query.journalId) {
      params.push(query.journalId);
      filters.push(`je.journal_id = $${params.length}`);
    }
    if (query.from) {
      params.push(query.from);
      filters.push(`je.entry_date >= $${params.length}::date`);
    }
    if (query.to) {
      params.push(query.to);
      filters.push(`je.entry_date <= $${params.length}::date`);
    }
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      filters.push(
        cursorClause.where
          .replaceAll('created_at', 'je.created_at')
          .replaceAll('id', 'je.id'),
      );
      params.push(...cursorClause.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<JournalEntriesRow>(
      ctx,
      `SELECT ${ENTRY_COLUMNS}
         FROM journal_entries je
         JOIN journals j ON j.id = je.journal_id
        WHERE ${filters.join(' AND ')}
        ORDER BY je.created_at DESC, je.id DESC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor:
        hasMore && last
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /**
   * Agrège les soldes de tous les comptes du plan validé de l'organisation.
   *
   * Le `LEFT JOIN` conserve également les comptes sans mouvement. Seules les
   * écritures postées ou extournées sont comptées; les dates éventuelles sont
   * inclusives. Les valeurs sont renvoyées en texte décimal pour éviter les
   * conversions flottantes.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId UUID de l'organisation.
   * @param input Bornes de dates facultatives.
   * @returns Plan, devise et agrégats, ou null en l'absence de plan validé.
   */
  async trialBalance(
    ctx: TenantContext,
    organizationId: string,
    input: TrialBalanceQuery,
  ): Promise<TrialBalanceRows | null> {
    const plan = await this.queryOne<{
      id: string;
      baseCurrency: string;
    }>(
      ctx,
      `SELECT p.id, o.base_currency AS "baseCurrency"
         FROM organizations o
         JOIN account_plans p
           ON p.id = o.account_plan_id AND p.status = 'validated'
        WHERE o.id = $1`,
      [organizationId],
    );
    if (!plan) return null;

    const accounts = await this.query<TrialBalanceAccountRow>(
      ctx,
      `SELECT la.id,
              la.number,
              la.label,
              COALESCE(sum(
                CASE WHEN je.id IS NOT NULL THEN jl.debit ELSE 0 END
              ), 0)::text AS debit,
              COALESCE(sum(
                CASE WHEN je.id IS NOT NULL THEN jl.credit ELSE 0 END
              ), 0)::text AS credit,
              COALESCE(sum(
                CASE WHEN je.id IS NOT NULL THEN jl.debit - jl.credit ELSE 0 END
              ), 0)::text AS balance
         FROM organizations o
         JOIN ledger_accounts la
           ON la.plan_id = $2
          AND (la.organization_id IS NULL OR la.organization_id = o.id)
         LEFT JOIN journal_lines jl
           ON jl.ledger_account_id = la.id
          AND jl.organization_id = o.id
         LEFT JOIN journal_entries je
           ON je.id = jl.journal_entry_id
          AND je.organization_id = o.id
          AND je.status IN ('posted', 'reversed')
          AND ($3::date IS NULL OR je.entry_date >= $3::date)
          AND ($4::date IS NULL OR je.entry_date <= $4::date)
        WHERE o.id = $1
        GROUP BY la.id, la.number, la.label
        ORDER BY la.number ASC, la.id ASC`,
      [organizationId, plan.id, input.from ?? null, input.to ?? null],
    );
    return {
      planId: plan.id,
      baseCurrency: plan.baseCurrency,
      accounts,
    };
  }

  /**
   * Génère les lignes du grand livre et valide une écriture Accounting.
   *
   * Cette méthode constitue le pont transactionnel entre `accounting_entries`
   * et le journal : elle verrouille la source, contrôle plan, compte financier,
   * catégorie et journal, crée l'écriture ainsi que les deux lignes équilibrées,
   * puis marque la source validée. Un mapping de catégorie absent ou un compte
   * inactif/imputable de manière interdite interrompt la transaction avant
   * toute création de ligne.
   *
   * La devise de base est utilisée pour `debit`/`credit`; en cas de devise
   * étrangère, la devise et le montant d'origine ainsi que le taux restent
   * attachés aux deux lignes.
   *
   * @param ctx Contexte tenant de la transaction.
   * @param organizationId Organisation propriétaire de la source.
   * @param userId Validateur attribué aux écritures résultantes.
   * @param accountingEntryId UUID de l'écriture Accounting en brouillon.
   * @returns Écriture source après validation et liaison au journal.
   * @throws NotFoundException si la source est absente/hors tenant.
   * @throws ConflictException si plan, journal, mapping ou état requis manque.
   */
  async postAccountingEntryToLedger(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    accountingEntryId: string,
  ): Promise<AccountingEntriesRow> {
    return this.withTenant(ctx, async (q) => {
      const { rows: sourceRows } = await q.query<AccountingSourceEntryRow>(
        `SELECT id,
                organization_id AS "organizationId",
                entry_number AS "entryNumber",
                kind::text AS kind,
                entry_date::text AS "entryDate",
                amount::text AS amount,
                amount_base::text AS "amountBase",
                exchange_rate::text AS "exchangeRate",
                currency,
                category_id AS "categoryId",
                description,
                party_id AS "partyId",
                status::text AS status,
                financial_account_id AS "financialAccountId"
           FROM accounting_entries
          WHERE id = $1 AND organization_id = $2
          FOR UPDATE`,
        [accountingEntryId, organizationId],
      );
      const entry = sourceRows[0];
      if (!entry) throw this.accountingEntryNotFound();
      if (entry.status !== 'draft') throw this.accountingEntryNotDraft();

      const { rows: planRows } = await q.query<{ id: string }>(
        `SELECT p.id
           FROM organizations o
           JOIN account_plans p
             ON p.id = o.account_plan_id AND p.status = 'validated'
          WHERE o.id = $1`,
        [entry.organizationId],
      );
      if (!planRows[0]) throw this.accountingEntryPlanRequired();
      if (!entry.financialAccountId) {
        throw this.financialAccountRequired();
      }

      const { rows: postingRows } = await q.query<AccountingPostingRow>(
        `SELECT o.base_currency AS "baseCurrency",
                fa.kind::text AS "financialAccountKind",
                fa.ledger_account_id AS "cashLedgerAccountId",
                cash.is_active AS "cashLedgerAccountActive",
                cash.is_postable AS "cashLedgerAccountPostable",
                aca.ledger_account_id AS "categoryLedgerAccountId",
                category_account.is_active AS "categoryLedgerAccountActive",
                category_account.is_postable AS "categoryLedgerAccountPostable"
           FROM organizations o
           JOIN financial_accounts fa
             ON fa.organization_id = o.id
            AND fa.id = $2
            AND fa.closed_at IS NULL
           LEFT JOIN ledger_accounts cash
             ON cash.id = fa.ledger_account_id
            AND cash.plan_id = o.account_plan_id
            AND (cash.organization_id IS NULL OR cash.organization_id = o.id)
           JOIN accounting_categories c
             ON c.id = $3
            AND c.is_active
            AND c.kind = $4
            AND (c.is_system OR c.organization_id = o.id)
           LEFT JOIN accounting_category_accounts aca
             ON aca.category_id = c.id
            AND aca.organization_id = o.id
           LEFT JOIN ledger_accounts category_account
             ON category_account.id = aca.ledger_account_id
            AND category_account.plan_id = o.account_plan_id
            AND (category_account.organization_id IS NULL OR category_account.organization_id = o.id)
          WHERE o.id = $1`,
        [
          entry.organizationId,
          entry.financialAccountId,
          entry.categoryId,
          entry.kind,
        ],
      );
      const posting = postingRows[0];
      if (!posting || !posting.cashLedgerAccountId) {
        throw this.financialAccountLedgerMappingRequired();
      }
      if (
        !posting.cashLedgerAccountActive ||
        !posting.cashLedgerAccountPostable
      ) {
        throw this.accountUnavailable('trésorerie');
      }
      if (!posting.categoryLedgerAccountId) {
        throw this.categoryMappingRequired();
      }
      if (
        !posting.categoryLedgerAccountActive ||
        !posting.categoryLedgerAccountPostable
      ) {
        throw this.accountUnavailable('catégorie');
      }

      const journalKind =
        posting.financialAccountKind === 'other'
          ? 'general'
          : posting.financialAccountKind;
      const { rows: journalRows } = await q.query<{ id: string }>(
        `SELECT id
           FROM journals
          WHERE organization_id = $1
            AND kind = $2
            AND is_active
          ORDER BY code ASC, id ASC
          LIMIT 1`,
        [entry.organizationId, journalKind],
      );
      const journal = journalRows[0];
      if (!journal) throw this.journalNotConfigured(journalKind);

      const { rows: journalEntryRows } = await q.query<{ id: string }>(
        `INSERT INTO journal_entries
           (organization_id, journal_id, entry_date, reference, description,
            source_type, source_id, currency, created_by)
         VALUES ($1, $2, $3, $4, $5, 'accounting_entry', $6, $7, $8)
         RETURNING id`,
        [
          entry.organizationId,
          journal.id,
          entry.entryDate,
          entry.entryNumber,
          entry.description,
          entry.id,
          posting.baseCurrency,
          userId,
        ],
      );
      const journalEntry = journalEntryRows[0];
      if (!journalEntry) {
        throw new Error('journal_entries: INSERT sans RETURNING');
      }

      const debitAccountId =
        entry.kind === 'income'
          ? posting.cashLedgerAccountId
          : posting.categoryLedgerAccountId;
      const creditAccountId =
        entry.kind === 'income'
          ? posting.categoryLedgerAccountId
          : posting.cashLedgerAccountId;
      await q.query(
        `INSERT INTO journal_lines
           (organization_id, journal_entry_id, line_no, ledger_account_id,
            debit, credit, description, party_id, original_currency,
            original_amount, exchange_rate)
         VALUES
           ($1, $2, 1, $3, $4, 0, $6, $7, $8, $9, $10),
           ($1, $2, 2, $5, 0, $4, $6, $7, $8, $9, $10)`,
        [
          entry.organizationId,
          journalEntry.id,
          debitAccountId,
          entry.amountBase,
          creditAccountId,
          entry.description,
          entry.partyId,
          entry.currency === posting.baseCurrency ? null : entry.currency,
          entry.currency === posting.baseCurrency ? null : entry.amount,
          entry.currency === posting.baseCurrency ? null : entry.exchangeRate,
        ],
      );

      const { rows: postedRows } = await q.query<{ id: string }>(
        `UPDATE journal_entries
            SET status = 'posted', posted_at = now(), posted_by = $1
          WHERE id = $2 AND organization_id = $3 AND status = 'draft'
       RETURNING id`,
        [userId, journalEntry.id, entry.organizationId],
      );
      if (!postedRows[0]) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Comptabilisation concurrente',
          status: 409,
          detail:
            'L’écriture de journal a changé d’état. Rechargez l’écriture comptable.',
          code: 'journal_entries.not_draft',
        });
      }

      const { rows: validatedRows } = await q.query<AccountingEntriesRow>(
        `UPDATE accounting_entries
            SET status = 'validated',
                validated_at = now(),
                validated_by = $1,
                journal_entry_id = $2
          WHERE id = $3 AND organization_id = $4 AND status = 'draft'
       RETURNING id,
                 organization_id AS "organizationId",
                 entry_number AS "entryNumber",
                 kind::text AS kind,
                 entry_date::text AS "entryDate",
                 amount::text AS amount,
                 currency,
                 category_id AS "categoryId",
                 description,
                 payment_method::text AS "paymentMethod",
                 party_id AS "partyId",
                 status::text AS status,
                 created_by AS "createdBy",
                 created_at AS "createdAt",
                 updated_at AS "updatedAt",
                 validated_at AS "validatedAt",
                 validated_by AS "validatedBy",
                 corrects_entry_id AS "correctsEntryId",
                 correction_reason AS "correctionReason",
                 cancelled_at AS "cancelledAt",
                 cancelled_by AS "cancelledBy",
                 cancellation_reason AS "cancellationReason",
                 exchange_rate::text AS "exchangeRate",
                 amount_base::text AS "amountBase",
                 exchange_rate_id AS "exchangeRateId",
                 financial_account_id AS "financialAccountId",
                 journal_entry_id AS "journalEntryId",
                 row_version AS "rowVersion"`,
        [userId, journalEntry.id, entry.id, entry.organizationId],
      );
      const validatedEntry = validatedRows[0];
      if (!validatedEntry) throw this.accountingEntryNotDraft();
      return validatedEntry;
    });
  }

  /**
   * Tente d'enregistrer un audit secondaire de validation Accounting.
   *
   * Contrairement à l'audit transactionnel du journal, cet événement est
   * explicitement best-effort : la validation déjà réussie n'est pas annulée
   * par une panne de la table d'audit secondaire; l'échec est signalé au
   * logger avec un message non sensible.
   *
   * @param ctx Contexte tenant utilisé par l'insertion.
   * @param organizationId Organisation concernée.
   * @param userId Utilisateur ayant validé l'écriture.
   * @param correlationId Identifiant de corrélation.
   * @param entryId UUID de l'écriture Accounting validée.
   * @param journalEntryId UUID de l'écriture de journal liée, ou null.
   * @returns Promesse résolue après l'insertion ou le signalement du défaut.
   */
  async auditAccountingEntryPosted(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    correlationId: string,
    entryId: string,
    journalEntryId: string | null,
  ): Promise<void> {
    try {
      await this.execute(
        ctx,
        `INSERT INTO audit_events
           (actor_type, actor_user_id, organization_id, action,
            object_type, object_id, outcome, correlation_id, metadata)
         VALUES ('user', $1, $2, 'ledger.accounting_entry_posted',
                 'accounting_entry', $3, 'success', $4, $5::jsonb)`,
        [
          userId,
          organizationId,
          entryId,
          correlationId,
          JSON.stringify({ journalEntryId }),
        ],
      );
    } catch (error) {
      this.logger.warn(
        `Audit ledger.accounting_entry_posted ignoré : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
    }
  }

  /** Construit l'erreur 404 commune à la source Accounting cherchée. */
  private accountingEntryNotFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Écriture comptable introuvable',
      status: 404,
      detail:
        'Aucune écriture de cette organisation ne correspond à cet identifiant.',
      code: 'accounting_entries.not_found',
    });
  }

  /** Construit le conflit lorsqu'une source Accounting n'est plus un brouillon. */
  private accountingEntryNotDraft(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Écriture non modifiable',
      status: 409,
      detail: 'Seule une écriture en brouillon peut être comptabilisée.',
      code: 'accounting_entries.not_draft',
    });
  }

  /** Construit le conflit lorsqu'aucun plan validé n'est affecté au tenant. */
  private accountingEntryPlanRequired(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Plan comptable requis',
      status: 409,
      detail:
        'Sélectionnez un plan comptable validé et initialisez les journaux avant de valider une écriture comptable.',
      code: 'account_plans.organization_plan_required',
    });
  }

  /** Construit le conflit lorsqu'aucun compte financier n'est sélectionné. */
  private financialAccountRequired(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Compte de trésorerie requis',
      status: 409,
      detail:
        'L’écriture doit être rattachée à un compte financier avant sa validation dans le grand livre.',
      code: 'accounting_entries.financial_account_required',
    });
  }

  /** Construit le conflit lorsqu'un compte financier n'a pas de compte GL. */
  private financialAccountLedgerMappingRequired(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Compte de grand livre manquant',
      status: 409,
      detail:
        'Le compte financier doit être associé à un compte actif du plan comptable de l’organisation.',
      code: 'financial_accounts.ledger_account_required',
    });
  }

  /** Construit le conflit lorsqu'une catégorie n'est pas reliée au plan local. */
  private categoryMappingRequired(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Correspondance de catégorie manquante',
      status: 409,
      detail:
        'Associez la catégorie comptable à un compte actif du plan avant de valider cette écriture.',
      code: 'accounting_category_accounts.mapping_required',
    });
  }

  /**
   * Construit le conflit d'imputabilité du compte de trésorerie ou catégorie.
   *
   * @param side Côté dont le compte est inactif/non imputable.
   */
  private accountUnavailable(
    side: 'trésorerie' | 'catégorie',
  ): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Compte comptable indisponible',
      status: 409,
      detail: `Le compte comptable de ${side} est inactif ou non imputable.`,
      code: 'ledger_accounts.not_postable',
    });
  }

  /**
   * Construit le conflit lorsqu'aucun journal actif ne correspond à la source.
   *
   * @param kind Type de journal requis par le compte financier.
   */
  private journalNotConfigured(kind: string): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Journal comptable non configuré',
      status: 409,
      detail: `Aucun journal actif de type « ${kind} » n’est configuré pour cette organisation.`,
      code: 'journals.not_configured',
    });
  }

  /**
   * Charge en une requête les lignes de plusieurs écritures du même tenant.
   *
   * L'entrée vide est optimisée sans requête SQL; l'appelant doit tout de
   * même fournir la portée organisationnelle pour les autres cas.
   *
   * @param ctx Contexte tenant de lecture.
   * @param organizationId Organisation propriétaire des lignes.
   * @param entryIds UUID des écritures à charger.
   * @returns Lignes triées par écriture puis numéro/UUID.
   */
  async linesForEntries(
    ctx: TenantContext,
    organizationId: string,
    entryIds: string[],
  ): Promise<JournalLinesRow[]> {
    if (entryIds.length === 0) return [];
    return this.query<JournalLinesRow>(
      ctx,
      `SELECT ${JOURNAL_LINE_COLUMNS}
         FROM journal_lines jl
         JOIN ledger_accounts la ON la.id = jl.ledger_account_id
        WHERE jl.organization_id = $1
          AND jl.journal_entry_id = ANY($2::uuid[])
        ORDER BY jl.journal_entry_id, jl.line_no, jl.id`,
      [organizationId, entryIds],
    );
  }

  /**
   * Crée atomiquement un brouillon manuel, ses lignes et son audit.
   *
   * Le plan doit être validé; le journal doit être actif et appartenir au
   * tenant; chaque compte doit appartenir au plan et rester actif/imputable.
   * Une précondition manquante provoque une exception afin que `withTenant`
   * annule la création partielle et l'audit.
   *
   * @param ctx Contexte tenant de la transaction.
   * @param organizationId Organisation propriétaire.
   * @param userId Auteur du brouillon et de l'audit.
   * @param correlationId Identifiant de corrélation d'audit.
   * @param input Corps normalisé contenant journal, date, libellé et lignes.
   * @returns Écriture rechargée et lignes insérées.
   */
  async createDraft(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    correlationId: string,
    input: CreateJournalEntryDto,
  ): Promise<{ entry: JournalEntriesRow; lines: JournalLinesRow[] }> {
    return this.withTenant(ctx, async (q) => {
      const { rows: planRows } = await q.query<{ planId: string }>(
        `SELECT p.id AS "planId"
           FROM organizations o
           JOIN account_plans p
             ON p.id = o.account_plan_id AND p.status = 'validated'
          WHERE o.id = $1
          FOR UPDATE OF o`,
        [organizationId],
      );
      const plan = planRows[0];
      if (!plan) throw this.planRequired();

      const { rows: entryRows } = await q.query<{ id: string }>(
        `INSERT INTO journal_entries
           (organization_id, journal_id, entry_date, reference, description,
            currency, created_by)
         SELECT o.id, j.id, $3::date, $4, $5, o.base_currency, $6
           FROM organizations o
           JOIN journals j
             ON j.id = $2 AND j.organization_id = o.id AND j.is_active
          WHERE o.id = $1
         RETURNING id`,
        [
          organizationId,
          input.journalId,
          input.entryDate,
          input.reference ?? null,
          input.description,
          userId,
        ],
      );
      const entry = entryRows[0];
      if (!entry) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Journal indisponible',
          status: 409,
          detail:
            'Le journal est absent, inactif ou hors de cette organisation.',
          code: 'journals.not_available',
        });
      }

      const lines: JournalLinesRow[] = [];
      for (const [index, line] of input.lines.entries()) {
        const inserted = await this.insertDraftLine(
          q,
          organizationId,
          plan.planId,
          entry.id,
          index + 1,
          line,
        );
        if (!inserted) {
          throw new ConflictException({
            type: 'https://guc.cm/errors/conflict',
            title: 'Compte comptable indisponible',
            status: 409,
            detail:
              'Chaque compte doit être actif, imputable et appartenir au plan affecté.',
            code: 'ledger_accounts.not_available',
          });
        }
        lines.push(inserted);
      }
      const { rows: fullEntryRows } = await q.query<JournalEntriesRow>(
        `SELECT ${ENTRY_COLUMNS}
           FROM journal_entries je
           JOIN journals j ON j.id = je.journal_id
          WHERE je.organization_id = $1 AND je.id = $2`,
        [organizationId, entry.id],
      );
      const fullEntry = fullEntryRows[0];
      if (!fullEntry) {
        throw new Error(
          'journal_entries: inserted entry could not be reloaded',
        );
      }
      await q.query(
        `INSERT INTO audit_events
           (actor_type, actor_user_id, organization_id, action,
            object_type, object_id, outcome, reason, correlation_id, metadata)
         VALUES ('user', $1, $2, 'ledger.journal_entry_created',
                 'journal_entry', $3, 'success', $4, $5, $6::jsonb)`,
        [
          userId,
          organizationId,
          fullEntry.id,
          input.description,
          correlationId,
          JSON.stringify({ journalId: fullEntry.journalId }),
        ],
      );
      return { entry: fullEntry, lines };
    });
  }

  /**
   * Supprime uniquement un brouillon manuel et audite la suppression.
   *
   * Les filtres SQL empêchent la suppression d'une écriture postée ou issue
   * d'une source métier; l'absence et le refus sont signalés par `false` afin
   * que le service puisse distinguer 404 et 409.
   *
   * @param ctx Contexte tenant de la transaction.
   * @param organizationId Organisation propriétaire.
   * @param userId Opérateur ayant demandé la suppression.
   * @param correlationId Identifiant de corrélation de l'audit.
   * @param id UUID de l'écriture candidate.
   * @returns `true` si supprimée, `false` si aucune ligne admissible.
   */
  async deleteDraft(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    correlationId: string,
    id: string,
  ): Promise<boolean> {
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<{ id: string }>(
        `DELETE FROM journal_entries
          WHERE organization_id = $1
            AND id = $2
            AND status = 'draft'
            AND source_type IS NULL
         RETURNING id`,
        [organizationId, id],
      );
      if (!rows[0]) return false;
      await q.query(
        `INSERT INTO audit_events
           (actor_type, actor_user_id, organization_id, action,
            object_type, object_id, outcome, reason, correlation_id)
         VALUES ('user', $1, $2, 'ledger.journal_entry_deleted',
                 'journal_entry', $3, 'success', 'Suppression du brouillon', $4)`,
        [userId, organizationId, id, correlationId],
      );
      return true;
    });
  }

  /**
   * Insère une ligne de brouillon uniquement si le compte est admissible.
   *
   * Les valeurs numériques sont transmises comme chaînes vers `numeric`;
   * numéro et libellé du compte sont relus pour compléter la projection.
   *
   * @param q Session SQL déjà rattachée au tenant et à la transaction.
   * @param organizationId Organisation propriétaire.
   * @param planId Plan validé auquel le compte doit appartenir.
   * @param entryId UUID du brouillon parent.
   * @param lineNo Numéro séquentiel attribué à cette ligne.
   * @param line Contrat de ligne déjà validé par le DTO.
   * @returns Ligne persistée et enrichie, ou null si le compte n'est pas admis.
   */
  private async insertDraftLine(
    q: TenantQuery,
    organizationId: string,
    planId: string,
    entryId: string,
    lineNo: number,
    line: CreateJournalEntryDto['lines'][number],
  ): Promise<JournalLinesRow | null> {
    const { rows } = await q.query<JournalLinesRow>(
      `INSERT INTO journal_lines
         (organization_id, journal_entry_id, line_no, ledger_account_id,
          debit, credit, description, party_id)
       SELECT $1, $2, $3, la.id, $5::numeric, $6::numeric, $7, $8
         FROM ledger_accounts la
        WHERE la.id = $4
          AND la.plan_id = $9
          AND (la.organization_id IS NULL OR la.organization_id = $1)
          AND la.is_active
          AND la.is_postable
       RETURNING id,
                 organization_id AS "organizationId",
                 journal_entry_id AS "journalEntryId",
                 line_no AS "lineNo",
                 ledger_account_id AS "ledgerAccountId",
                 $4::text AS "accountNumber",
                 ''::text AS "accountLabel",
                 debit::text AS debit,
                 credit::text AS credit,
                 description,
                 party_id AS "partyId",
                 original_currency AS "originalCurrency",
                 original_amount::text AS "originalAmount",
                 exchange_rate::text AS "exchangeRate"`,
      [
        organizationId,
        entryId,
        lineNo,
        line.ledgerAccountId,
        line.debit,
        line.credit,
        line.description ?? null,
        line.partyId ?? null,
        planId,
      ],
    );
    if (!rows[0]) return null;
    const account = await q.query<{ number: string; label: string }>(
      'SELECT number, label FROM ledger_accounts WHERE id = $1',
      [line.ledgerAccountId],
    );
    return {
      ...rows[0],
      accountNumber: account.rows[0]?.number ?? '',
      accountLabel: account.rows[0]?.label ?? '',
    };
  }

  /** Construit le conflit de précondition de plan lors d'une création manuelle. */
  private planRequired(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Plan comptable requis',
      status: 409,
      detail:
        'Sélectionnez un plan comptable validé avant de créer des écritures de journal.',
      code: 'account_plans.organization_plan_required',
    });
  }
}

/**
 * Signal interne d'une transition concurrente pendant une extourne.
 *
 * Il est intercepté exclusivement par `reverseManualEntry` et converti en
 * `transition-conflict`; les autres erreurs restent propagées pour rollback.
 */
class JournalEntryTransitionConflictError extends Error {}
