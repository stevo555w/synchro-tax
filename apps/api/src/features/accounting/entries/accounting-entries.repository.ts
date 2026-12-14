/**
 * Rôle : Dépôt SQL de la table `accounting_entries`. Seul point
 * d'accès à la table depuis l'API. Toutes les requêtes passent par
 * `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table ORG-SCOPED** — chaque écriture appartient à UNE
 *    organisation. La RLS `accounting_entries_org_isolation`
 *    (migration 0011) filtre par
 *    `organization_id = ANY(app_organization_ids())`.
 *
 * ⚠️ **PK = `id` (UUID)** — path param `:id` côté contrôleur.
 *    Lookup par `(organizationId, entryNumber)` via
 *    `findByEntryNumber` (unicité composite, utilisé par les seeds
 *    et l'import CSV).
 *
 * ⚠️ **`entry_number`, `amount_base`, `exchange_rate`,
 *    `exchange_rate_id`, `status`, `created_by` NE SONT PAS fournis
 *    par le client** — le use-case (Vague 3) les calcule / renseigne
 *    AVANT d'appeler `create()`. Le repo reçoit un input "préparé"
 *    (`CreatePreparedAccountingEntryInput`).
 *
 * ⚠️ **Pagination keyset `(entry_date DESC, id DESC)`** — le curseur
 *    est **opaque base64url** encodant `{d: 'YYYY-MM-DD', i: uuid}`
 *    (le `entry_date` est un type SQL `date`, pas `timestamptz` — pas
 *    de composante horaire). Le tri composite correspond à l'index
 *    `accounting_entries_org_date_idx (organization_id, entry_date DESC, id)`.
 *
 * ⚠️ **Workflow append-only** :
 *      - `updateDraft()` — UPDATE libre tant que `status = 'draft'`
 *        (le trigger `accounting_entry_guard` rejette sinon → 23514
 *        → **409** via le filtre).
 *      - `markValidated()` — UPDATE `draft → validated` (garde SQL
 *        `WHERE status = 'draft'` pour l'idempotence).
 *      - `markCorrected()` — UPDATE `validated → corrected` (appelé
 *        par `CorrectEntryUseCase` APRÈS l'INSERT de la corrective).
 *      - `markCancelled()` — UPDATE `validated|corrected → cancelled`
 *        + trace (`cancelled_at`, `cancelled_by`,
 *        `cancellation_reason`).
 *      - **AUCUN `delete()`** — le DELETE n'est autorisé par la RLS
 *        que sur les `draft` jamais référencés (règle métier). Le
 *        repo n'expose PAS de `delete()` (l'annulation via
 *        `markCancelled()` est la seule "suppression" disponible pour
 *        un `validated`, et le DELETE hard n'est jamais nécessaire
 *        côté API).
 *
 * ⚠️ **FK composites** — le repo utilise les colonnes `_id` **et**
 *    `organization_id` dans les WHERE des jointures côté triggers.
 *    Côté repo, on ne fait PAS de jointure cross-table : le use-case
 *    valide les FK amont. Les violations remontent 23503 → **409**
 *    via le filtre.
 *
 * ⚠️ **`findPotentialDuplicates`** — recherche bornée `entry_date ± 1
 *    jour` + `amount` + `kind` + `party_id`, hors `cancelled` et hors
 *    l'écriture cible (si `excludeId` fourni). Utilisé par
 *    `DetectDuplicatesUseCase` (Vague 3).
 *
 * ⚠️ **`row_version`** — exposé en lecture. Le trigger
 *    `bump_row_version` l'incrémente à chaque UPDATE. Le repo ne fait
 *    AUCUN check de verrou optimiste (V1 — V2 si conflits détectés).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./accounting-entries.dto.ts` (`ListAccountingEntriesQuery`,
 *     `UpdateAccountingEntryDto`, `PaymentMethod`,
 *     `AccountingEntryStatus`)
 *   - `../accounting-categories/accounting-categories.dto.ts`
 *     (`AccountingEntryKind`)
 *
 * Ressources DB touchées : `accounting_entries`.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { AccountingEntryKind } from '../categories/accounting-categories.dto';
import type {
  AccountingEntryStatus,
  ListAccountingEntriesQuery,
  PaymentMethod,
} from './accounting-entries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `accounting_entries` — projection exacte des
 * colonnes métier (camelCase). Aucun champ sensible.
 *
 * ⚠️ **Types** :
 *    - `entryDate` — string `YYYY-MM-DD` (cast SQL `::text`,
 *      évite les conflits timezone `date` ↔ Date)
 *    - `amount`, `amountBase`, `exchangeRate` — string (précision
 *      NUMERIC préservée)
 *    - tous les autres champs métier sont en camelCase JS natif
 */
export interface AccountingEntriesRow {
  id: string;
  organizationId: string;
  entryNumber: string;
  kind: AccountingEntryKind;
  entryDate: string;
  amount: string;
  currency: string;
  categoryId: string;
  description: string;
  paymentMethod: PaymentMethod | null;
  partyId: string | null;
  status: AccountingEntryStatus;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  validatedAt: Date | null;
  validatedBy: string | null;
  correctsEntryId: string | null;
  correctionReason: string | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
  exchangeRate: string;
  amountBase: string;
  exchangeRateId: string | null;
  financialAccountId: string | null;
  journalEntryId: string | null;
  rowVersion: number;
}

/**
 * Row « overview » — projection de `v_accounting_entries_overview` :
 * toutes les colonnes de `AccountingEntriesRow` **plus** deux
 * indicateurs calculés :
 *
 *   - `hasDocument` — au moins une pièce justificative rattachée
 *     (via `document_links` + `documents.deleted_at IS NULL`).
 *   - `receiptMissing` — l'écriture est `validated` ET n'a aucune
 *     pièce → badge « Receipt missing » côté Transactions (UC-03).
 *
 * ⚠️ **Utilisé uniquement par `findById` et `list`** — les mutations
 *    (`create`, `updateDraft`, `markValidated`, `markCorrected`,
 *    `markCancelled`) et `findPotentialDuplicates` retournent
 *    `AccountingEntriesRow` (table `RETURNING`, pas de flag).
 */
export interface AccountingEntriesOverviewRow extends AccountingEntriesRow {
  hasDocument: boolean;
  receiptMissing: boolean;
}

/**
 * Input "préparé" pour `create` — TOUS les champs serveur sont déjà
 * calculés par le use-case (`RecordEntryUseCase`, Vague 3) :
 *   - `entryNumber` — généré par `DocumentSequencesRepository.nextValue`
 *   - `amountBase` + `exchangeRate` + `exchangeRateId` — via
 *     `ConvertAmountUseCase` (ou valeurs par défaut si devise ==
 *     devise org)
 *   - `createdBy` — `ctx.userId`
 *   - `status` — toujours `'draft'`
 *
 * ⚠️ **Le repo n'accepte PAS `status`** — il est hardcodé à `'draft'`
 *    dans l'INSERT. La transition vers `validated` passe par
 *    `markValidated()`.
 */
export interface CreatePreparedAccountingEntryInput {
  entryNumber: string;
  createdBy: string;
  kind: AccountingEntryKind;
  entryDate: string;
  amount: string;
  currency: string;
  categoryId: string;
  description: string;
  paymentMethod: PaymentMethod | null;
  partyId: string | null;
  exchangeRate: string;
  amountBase: number;
  exchangeRateId: string | null;
  financialAccountId: string | null;
  /**
   * ⚠️ **FK vers l'écriture corrigée** — `null` pour une écriture
   * normale, UUID pour une écriture corrective. Le trigger
   * `accounting_entries_guard` exige que l'originale soit
   * `validated` et du **même `kind`** (SQLSTATE 23514 → 409 sinon).
   */
  correctsEntryId?: string | null;
  /**
   * ⚠️ **Motif de correction** — requis si `correctsEntryId` est
   * non-null (CHECK `accounting_entries_correction_reason` :
   * `corrects_entry_id IS NULL OR char_length(btrim(...)) >= 3`).
   * `null` sinon.
   */
  correctionReason?: string | null;
}

/**
 * Input "préparé" pour `updateDraft` — le use-case recalcule
 * `amountBase` / `exchangeRate` si `amount` ou `currency` change.
 *
 * ⚠️ **`kind`, `entryNumber`, `organizationId`, `status` EXCLUS** —
 *    immuables après création.
 */
export interface UpdatePreparedAccountingEntryInput {
  entryDate?: string;
  amount?: string;
  currency?: string;
  categoryId?: string;
  description?: string;
  paymentMethod?: PaymentMethod | null;
  partyId?: string | null;
  exchangeRate?: string;
  amountBase?: string;
  exchangeRateId?: string | null;
  financialAccountId?: string | null;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour
 * garantir qu'on n'oublie pas une colonne et qu'on n'en ajoute pas
 * une par accident.
 *
 * ⚠️ **`entry_date::text`** — cast explicite pour garantir le
 *    format `YYYY-MM-DD` en sortie (indépendant du type parser pg).
 *
 * ⚠️ **Casts `::text` sur les numériques** — la précision de
 *    NUMERIC(18,2) et NUMERIC(20,10) ne tient pas dans un `Number`
 *    JS au-delà de 2^53. Le driver `pg` renvoie déjà `string` pour
 *    NUMERIC par défaut, mais le cast explicite sécurise le contrat.
 */
const SELECT_COLUMNS = `
  id,
  organization_id        AS "organizationId",
  entry_number           AS "entryNumber",
  kind::text             AS kind,
  entry_date::text       AS "entryDate",
  amount::text           AS amount,
  currency,
  category_id            AS "categoryId",
  description,
  payment_method::text   AS "paymentMethod",
  party_id               AS "partyId",
  status::text           AS status,
  created_by             AS "createdBy",
  created_at             AS "createdAt",
  updated_at             AS "updatedAt",
  validated_at           AS "validatedAt",
  validated_by           AS "validatedBy",
  corrects_entry_id      AS "correctsEntryId",
  correction_reason      AS "correctionReason",
  cancelled_at           AS "cancelledAt",
  cancelled_by           AS "cancelledBy",
  cancellation_reason    AS "cancellationReason",
  exchange_rate::text    AS "exchangeRate",
  amount_base::text      AS "amountBase",
  exchange_rate_id       AS "exchangeRateId",
  financial_account_id   AS "financialAccountId",
  journal_entry_id       AS "journalEntryId",
  row_version            AS "rowVersion"
`;

/**
 * Colonnes supplémentaires exposées par
 * `v_accounting_entries_overview` (SQL de la migration).
 *
 * ⚠️ **Noms EXACTS** de la vue — toute divergence serait un bug de
 *    typage à l'exécution (le driver `pg` retournerait `undefined`).
 *
 * ⚠️ **Ne PAS oublier `e.*`** — la vue expose TOUTES les colonnes de
 *    `accounting_entries` via `SELECT e.*`, donc `SELECT_COLUMNS`
 *    reste valide tel quel (mêmes noms de colonnes) ; on ajoute
 *    juste les 2 indicateurs calculés.
 */
const OVERVIEW_EXTRA_COLUMNS = `
  has_document    AS "hasDocument",
  receipt_missing AS "receiptMissing"
`;

const SELECT_COLUMNS_OVERVIEW = `
  ${SELECT_COLUMNS},
  ${OVERVIEW_EXTRA_COLUMNS}
`;
// ══════════════════════════════════════════════════════════════════════════════
// CURSEUR
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Format interne du curseur keyset pour cette table :
 *   `{ d: 'YYYY-MM-DD' (entry_date), i: uuid (id) }`
 *
 * ⚠️ **Format différent du curseur commun** (`{createdAt: Date, id}`) —
 *    `entry_date` est un SQL `date` (pas `timestamptz`), il n'a pas
 *    de composante horaire. Utiliser un `Date` à minuit UTC créerait
 *    une ambiguïté timezone. Le format `{d, i}` est explicite.
 */
interface AccountingEntriesCursor {
  d: string; // entry_date — 'YYYY-MM-DD'
  i: string; // id — uuid
}

/** Encode un curseur `{d, i}` en base64url. */
function encodeEntryCursor(c: AccountingEntriesCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf-8').toString('base64url');
}

/** Décode un curseur base64url en `{d, i}`. */
function decodeEntryCursor(cursor: string): AccountingEntriesCursor {
  const raw = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf-8'));
  if (typeof raw.d !== 'string' || typeof raw.i !== 'string') {
    throw new Error('accounting_entries: curseur invalide');
  }
  return { d: raw.d, i: raw.i };
}

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `accounting_entries`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class AccountingEntriesRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une écriture par son UUID (PK).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de l'écriture
   * @returns La ligne, ou `null`
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<AccountingEntriesRow | null> {
    return this.queryOne<AccountingEntriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM accounting_entries WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche une écriture par son couple unique
   * `(organizationId, entryNumber)`.
   *
   * Utilisé par :
   *   - les seeds (création idempotente),
   *   - les imports CSV (résolution de `entryNumber` fourni par
   *     l'utilisateur),
   *   - les tests d'intégration.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation
   * @param entryNumber    Numéro (ex. `TRX-2026-0042`)
   * @returns La ligne, ou `null`
   */
  async findByEntryNumber(
    ctx: TenantContext,
    organizationId: string,
    entryNumber: string,
  ): Promise<AccountingEntriesRow | null> {
    return this.queryOne<AccountingEntriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM accounting_entries
        WHERE organization_id = $1
          AND entry_number = $2
        LIMIT 1`,
      [organizationId, entryNumber],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `(entry_date DESC, id DESC)` — clé composite stable,
   * alignée sur l'index `accounting_entries_org_date_idx
   * (organization_id, entry_date DESC, id)`. Le curseur est
   * **opaque base64url** encodant `{d, i}` (voir `AccountingEntriesCursor`).
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant (RLS filtre par `organization_id`)
   * @param query Filtres + pagination (validés par Zod côté contrôleur)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListAccountingEntriesQuery,
  ): Promise<{ rows: AccountingEntriesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.kind) {
      where.push(`kind = ${addParam(query.kind)}::entry_kind`);
    }
    if (query.status) {
      where.push(`status = ${addParam(query.status)}::entry_status`);
    }
    if (query.categoryId) {
      where.push(`category_id = ${addParam(query.categoryId)}`);
    }
    if (query.partyId) {
      where.push(`party_id = ${addParam(query.partyId)}`);
    }
    if (query.entryDateFrom) {
      where.push(`entry_date >= ${addParam(query.entryDateFrom)}::date`);
    }
    if (query.entryDateTo) {
      where.push(`entry_date <= ${addParam(query.entryDateTo)}::date`);
    }
    if (query.q) {
      // Escape `%` et `_` pour éviter le pattern injection ILIKE.
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(description ILIKE ${p} ESCAPE '\\' OR entry_number ILIKE ${p} ESCAPE '\\')`,
      );
    }

    // Pagination keyset (entry_date, id) DESC.
    if (query.cursor) {
      const cur = decodeEntryCursor(query.cursor);
      const dParam = addParam(cur.d);
      const iParam = addParam(cur.i);
      where.push(`(entry_date, id) < (${dParam}::date, ${iParam}::uuid)`);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<AccountingEntriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM accounting_entries
         ${whereSql}
         ORDER BY entry_date DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeEntryCursor({ d: last.entryDate, i: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Cherche les écritures **potentiellement dupliquées** autour d'une
   * date donnée (`entry_date ± 1 jour`), avec les mêmes `amount`,
   * `kind`, `party_id`. Exclut `cancelled` et l'écriture cible si
   * `excludeId` est fourni.
   *
   * Utilisé par `DetectDuplicatesUseCase` (Vague 3) :
   *   - avant INSERT (création) : `excludeId = null`
   *   - après UPDATE (vérification) : `excludeId = <id de l'écriture
   *     modifiée>`
   *
   * ⚠️ **`party_id IS NOT DISTINCT FROM $5`** — null matche null
   *    (deux écritures sans tiers sont comparables).
   *
   * ⚠️ **`id IS DISTINCT FROM $6`** — null n'exclut rien (toutes
   *    les écritures sont candidates). Un UUID exclut cette écriture
   *    précise.
   *
   * ⚠️ **`status <> 'cancelled'`** — une écriture annulée n'est
   *    jamais un doublon (elle a été remplacée).
   *
   * ⚠️ **Pas de pagination** — le résultat est borné par la fenêtre
   *    temporelle ± 1 jour + les 3 filtres. En pratique ≤ 10 lignes.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation
   * @param entryDate      Date de référence (`YYYY-MM-DD`)
   * @param amount         Montant (NUMERIC(18,2) en string)
   * @param kind           `income` ou `expense`
   * @param partyId        UUID du tiers (`null` accepté)
   * @param excludeId      UUID de l'écriture à exclure (`null` =
   *                       aucune exclusion)
   * @returns Liste des candidates (vide si aucune)
   */
  async findPotentialDuplicates(
    ctx: TenantContext,
    organizationId: string,
    entryDate: string,
    amount: string,
    kind: AccountingEntryKind,
    partyId: string | null,
    excludeId: string | null,
  ): Promise<AccountingEntriesRow[]> {
    return this.query<AccountingEntriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM accounting_entries
        WHERE organization_id = $1
          AND entry_date BETWEEN ($2::date - INTERVAL '1 day')
                             AND ($2::date + INTERVAL '1 day')
          AND amount = $3::numeric
          AND kind = $4::entry_kind
          AND party_id IS NOT DISTINCT FROM $5::uuid
          AND status <> 'cancelled'::entry_status
          AND id IS DISTINCT FROM $6::uuid
        ORDER BY entry_date DESC, id DESC`,
      [organizationId, entryDate, amount, kind, partyId, excludeId],
    );
  }

  /**
   * Compte les écritures `draft` dont la `entry_date` est dans
   * `[periodFrom, periodTo]` (bornes INCLUSIVES).
   *
   * ⚠️ **Utilisé par `ClosePeriodUseCase`** — une période ne peut pas
   *    être clôturée si des écritures y sont encore en brouillon (le
   *    comptable doit les valider ou les annuler d'abord).
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation
   * @param periodFrom     Borne basse INCLUSIVE (`YYYY-MM-DD`)
   * @param periodTo       Borne haute INCLUSIVE (`YYYY-MM-DD`)
   * @returns Nombre d'écritures draft (0 = pas de blocage)
   */
  async countDraftsInRange(
    ctx: TenantContext,
    organizationId: string,
    periodFrom: string,
    periodTo: string,
  ): Promise<number> {
    const row = await this.queryOne<{ count: string }>(
      ctx,
      `SELECT count(*)::text AS count
         FROM accounting_entries
        WHERE organization_id = $1
          AND status = 'draft'::entry_status
          AND entry_date BETWEEN $2::date AND $3::date`,
      [organizationId, periodFrom, periodTo],
    );
    return row ? Number(row.count) : 0;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle écriture (status `draft`).
   *
   * ⚠️ **RLS** : `organization_id` doit correspondre à une org dont
   *    l'utilisateur est membre actif — policy
   *    `accounting_entries_insert`.
   *
   * ⚠️ **Unicité composite** : `(organizationId, entryNumber)` —
   *    violation → SQLSTATE 23505 → **409** via le filtre.
   *
   * ⚠️ **FK composites** : si `categoryId`, `partyId`,
   *    `financialAccountId`, `exchangeRateId` ou `correctsEntryId`
   *    pointent vers des IDs inexistants ou d'une autre org, SQLSTATE
   *    23503 → **409** via le filtre (le use-case fait les pré-checks
   *    côté service pour des messages plus clairs).
   *
   * ⚠️ **`status` hardcodé `'draft'`** — le use-case ne peut PAS
   *    créer une écriture directement en `validated` (workflow :
   *    draft → validated via `markValidated()`).
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation propriétaire
   * @param input          Champs préparés par le use-case (tous les
   *                       champs serveur déjà calculés)
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    input: CreatePreparedAccountingEntryInput,
  ): Promise<AccountingEntriesRow> {
    const row = await this.queryOne<AccountingEntriesRow>(
      ctx,
      `INSERT INTO accounting_entries (
         organization_id, entry_number, kind, entry_date,
         amount, currency, category_id, description,
         payment_method, party_id, status,
         created_by,
         exchange_rate, amount_base, exchange_rate_id,
         financial_account_id,
         corrects_entry_id, correction_reason
       ) VALUES (
         $1, $2, $3::entry_kind, $4::date,
         $5::numeric, $6, $7, $8,
         $9::payment_method, $10, 'draft'::entry_status,
         $11,
         $12::numeric, $13::numeric, $14,
         $15,
         $16, $17
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        organizationId,
        input.entryNumber,
        input.kind,
        input.entryDate,
        input.amount,
        input.currency,
        input.categoryId,
        input.description,
        input.paymentMethod,
        input.partyId,
        input.createdBy,
        input.exchangeRate,
        input.amountBase,
        input.exchangeRateId,
        input.financialAccountId,
        input.correctsEntryId ?? null,
        input.correctionReason ?? null,
      ],
    );
    if (!row) {
      throw new Error('accounting_entries: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Met à jour partiellement une écriture **en brouillon**.
   *
   * ⚠️ **`kind`, `entry_number`, `organization_id`, `status` EXCLUS** —
   *    immuables. Exclus du `UpdatePreparedAccountingEntryInput`.
   *
   * ⚠️ **`amount_base` et `exchange_rate`** — si `amount` ou `currency`
   *    change, le use-case DOIT les recalculer et les inclure dans
   *    `input`. Sinon la DB garde les anciennes valeurs → incohérence
   *    silencieuse (pas de CHECK DB croisé).
   *
   * ⚠️ **Body vide** : si aucun champ, retourne l'état courant sans
   *    UPDATE inutile (PATCH idempotent).
   *
   * ⚠️ **Trigger `accounting_entry_guard`** : si l'écriture n'est pas
   *    en `draft`, le trigger rejette avec SQLSTATE 23514 →
   *    **409** via le filtre (message : « écriture non brouillon
   *    immuable »).
   *
   * @param ctx   Contexte tenant (RLS)
   * @param id    UUID de l'écriture
   * @param input Champs préparés par le use-case
   * @returns La ligne mise à jour, ou `null` si introuvable
   */
  async updateDraft(
    ctx: TenantContext,
    id: string,
    input: UpdatePreparedAccountingEntryInput,
  ): Promise<AccountingEntriesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (input.entryDate !== undefined) {
      sets.push(`entry_date = ${addParam(input.entryDate)}::date`);
    }
    if (input.amount !== undefined) {
      sets.push(`amount = ${addParam(input.amount)}::numeric`);
    }
    if (input.currency !== undefined) {
      sets.push(`currency = ${addParam(input.currency)}`);
    }
    if (input.categoryId !== undefined) {
      sets.push(`category_id = ${addParam(input.categoryId)}`);
    }
    if (input.description !== undefined) {
      sets.push(`description = ${addParam(input.description)}`);
    }
    if (input.paymentMethod !== undefined) {
      sets.push(
        `payment_method = ${addParam(input.paymentMethod)}::payment_method`,
      );
    }
    if (input.partyId !== undefined) {
      sets.push(`party_id = ${addParam(input.partyId)}`);
    }
    if (input.exchangeRate !== undefined) {
      sets.push(`exchange_rate = ${addParam(input.exchangeRate)}::numeric`);
    }
    if (input.amountBase !== undefined) {
      sets.push(`amount_base = ${addParam(input.amountBase)}::numeric`);
    }
    if (input.exchangeRateId !== undefined) {
      sets.push(`exchange_rate_id = ${addParam(input.exchangeRateId)}`);
    }
    if (input.financialAccountId !== undefined) {
      sets.push(`financial_account_id = ${addParam(input.financialAccountId)}`);
    }

    if (sets.length === 0) {
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<AccountingEntriesRow>(
      ctx,
      `UPDATE accounting_entries
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
          AND status = 'draft'::entry_status
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Valide une écriture (`draft → validated`).
   *
   * ⚠️ **`WHERE status = 'draft'`** — idempotence au niveau SQL : si
   *    déjà validée (ou tout autre statut), retourne `null`. Le
   *    use-case distingue les cas via un `findById` préalable (404
   *    introuvable vs 409 not-draft).
   *
   * ⚠️ **Trigger `accounting_entries_transition`** : si la transition
   *    n'est pas autorisée (state_transitions), SQLSTATE 23514 → 409.
   *
   * @param ctx         Contexte tenant
   * @param id          UUID de l'écriture
   * @param validatedBy UUID de l'utilisateur qui valide
   * @returns La ligne validée, ou `null` si introuvable / déjà
   *          validée / transition rejetée par la DB
   */
  async markValidated(
    ctx: TenantContext,
    id: string,
    validatedBy: string,
  ): Promise<AccountingEntriesRow | null> {
    return this.queryOne<AccountingEntriesRow>(
      ctx,
      `UPDATE accounting_entries
          SET status = 'validated'::entry_status,
              validated_at = now(),
              validated_by = $1
        WHERE id = $2
          AND status = 'draft'::entry_status
        RETURNING ${SELECT_COLUMNS}`,
      [validatedBy, id],
    );
  }

  /**
   * Marque une écriture comme corrigée (`validated → corrected`).
   *
   * Appelé par `CorrectEntryUseCase` **APRÈS** l'INSERT réussi de
   * l'écriture corrective (`corrects_entry_id = <original>`, `correction_reason = <reason>`), PAS avant.
   *
   * ⚠️ **Pas de `correction_reason` sur l'ORIGINALE** — le motif vit
   *    sur l'écriture corrective (`corrects_entry_id IS NOT NULL`).
   *    L'originale passe juste `status = 'corrected'` — cohérent avec
   *    le CHECK `accounting_entries_correction_reason`.
   *
   * ⚠️ **`WHERE status = 'validated'`** — idempotence SQL : si
   *    l'écriture est encore `draft` (pas encore validée) ou déjà
   *    `corrected` / `cancelled`, retourne `null`.
   *
   * ⚠️ **Trigger `accounting_entries_transition`** : si la transition
   *    n'est pas autorisée, SQLSTATE 23514 → 409.
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'écriture à marquer comme corrigée
   * @returns La ligne mise à jour (`status = 'corrected'`), ou `null`
   *          si introuvable ou transition impossible
   */
  async markCorrected(
    ctx: TenantContext,
    id: string,
  ): Promise<AccountingEntriesRow | null> {
    return this.queryOne<AccountingEntriesRow>(
      ctx,
      `UPDATE accounting_entries
          SET status = 'corrected'::entry_status
        WHERE id = $1
          AND status = 'validated'::entry_status
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /**
   * Annule une écriture (`validated|corrected → cancelled`).
   *
   * ⚠️ **Trace obligatoire** — `cancelled_at`, `cancelled_by`,
   *    `cancellation_reason` sont TOUS renseignés ensemble. La
   *    contrainte `accounting_entries_cancelled_trace` enforce ce
   *    triplet ↔ `status = 'cancelled'`.
   *
   * ⚠️ **`WHERE status IN ('validated', 'corrected')`** — un brouillon
   *    n'est pas annulable via cette méthode (workflow : soit validé
   *    soit laissé en brouillon). Si une future itération autorise
   *    `draft → cancelled`, ajuster la clause WHERE et le use-case
   *    correspondant.
   *
   * ⚠️ **Idempotence SQL** — un second appel retourne `null` (row
   *    déjà `cancelled` ou statut incompatible).
   *
   * @param ctx         Contexte tenant
   * @param id          UUID de l'écriture
   * @param cancelledBy UUID de l'utilisateur qui annule
   * @param reason      Motif (≥ 3 chars, validé par Zod côté
   *                    contrôleur + CHECK via
   *                    `accounting_entries_cancelled_trace`)
   * @returns La ligne annulée, ou `null` si introuvable / transition
   *          impossible
   */
  async markCancelled(
    ctx: TenantContext,
    id: string,
    cancelledBy: string,
    reason: string,
  ): Promise<AccountingEntriesRow | null> {
    return this.queryOne<AccountingEntriesRow>(
      ctx,
      `UPDATE accounting_entries
          SET status = 'cancelled'::entry_status,
              cancelled_at = now(),
              cancelled_by = $1,
              cancellation_reason = $2
        WHERE id = $3
          AND status IN (
            'validated'::entry_status,
            'corrected'::entry_status
          )
        RETURNING ${SELECT_COLUMNS}`,
      [cancelledBy, reason, id],
    );
  }
}
