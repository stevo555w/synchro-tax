/**
 * Rôle : Dépôt SQL de la table `accounting_periods`. Seul point
 * d'accès à la table depuis l'API. Toutes les requêtes passent par
 * `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table ORG-SCOPED** — chaque période appartient à UNE
 *    organisation. RLS `accounting_periods_org_isolation`.
 *
 * ⚠️ **`period` est un `daterange` PostgreSQL** — la représentation
 *    SQL est `[lower, upper)` (borne basse inclusive, borne haute
 *    EXCLUSIVE). Le repo fait la conversion **bidirectionnelle** :
 *      - ENTRÉE (`create`, `findOverlapping`) — le client fournit
 *        `periodFrom` / `periodTo` **INCLUSIVES** → SQL
 *        `daterange(periodFrom::date, (periodTo::date + INTERVAL '1 day')::date, '[)')`
 *      - SORTIE (`findById`, `list`) — `lower(period)::text` pour
 *        `periodFrom`, `(upper(period) - INTERVAL '1 day')::date::text`
 *        pour `periodTo` (bornes INCLUSIVES)
 *    Testé par le spec : round-trip `INCLUSIVE → daterange → INCLUSIVE`.
 *
 * ⚠️ **`EXCLUDE USING gist (organization_id WITH =, period WITH &&)`** —
 *    contrainte `accounting_periods_no_overlap`. Deux périodes d'une
 *    même org ne peuvent PAS se chevaucher. Violation →
 *    SQLSTATE **23P01** (`exclusion_violation`) → **409** via le
 *    filtre global.
 *
 * ⚠️ **Pagination keyset `(lower(period) DESC, id DESC)`** — pas de
 *    `created_at` dans cette table. La clé naturelle pour un
 *    catalogue de périodes est la borne basse (`periodFrom`). Le
 *    curseur encode `{d: 'YYYY-MM-DD', i: uuid}` (même format que
 *    `accounting_entries` — voir JSDoc de ce repo pour la
 *    justification du format non-standard).
 *
 * ⚠️ **Workflow append-only** :
 *      - `create()` — INSERT status `'open'` hardcodé
 *      - `close()` — UPDATE `open → closed` + trace
 *      - **PAS de `update()`** — les bornes sont immuables
 *      - **PAS de `delete()`** — une période se clôt, elle ne se
 *        supprime pas (traçabilité des écritures validées)
 *      - **PAS de `reopen()`** — `closed` est terminal (le trigger
 *        `enforce_state_transition` rejetterait de toute façon)
 *
 * ⚠️ **`findOverlapping()`** — utilisé par :
 *      - `CreatePeriodUseCase` (pré-check explicite avant INSERT →
 *        message d'erreur « période chevauchante » plus clair qu'un
 *        23P01 brut)
 *      - `ValidateEntryUseCase` (vérifie qu'une écriture `draft` a
 *        une période `open` qui contient sa `entry_date` — cf.
 *        trigger `accounting_entries_guard`)
 *      - `ClosePeriodUseCase` (cascade potentielle — hors périmètre
 *        repo, voir le use-case)
 *
 * ⚠️ **`close()` idempotent côté SQL** — `WHERE status = 'open'`.
 *    Un second appel retourne `null` (row déjà `closed`). Le use-case
 *    distingue 404 (introuvable) vs 409 (déjà clôturée) via un
 *    `findById` préalable.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./accounting-periods.dto.ts` (`ListAccountingPeriodsQuery`,
 *     `CreateAccountingPeriodDto`, `PeriodStatus`)
 *
 * Ressources DB touchées : `accounting_periods`.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateAccountingPeriodDto,
  ListAccountingPeriodsQuery,
  PeriodStatus,
} from './accounting-periods.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `accounting_periods` — projection exacte des
 * colonnes métier (camelCase).
 *
 * ⚠️ **`periodFrom` / `periodTo` INCLUSIVES** — la conversion depuis
 *    `daterange` est faite dans `SELECT_COLUMNS` (voir plus bas).
 */
export interface AccountingPeriodsRow {
  id: string;
  organizationId: string;
  /** INCLUSIVE — `lower(period)::text`. */
  periodFrom: string;
  /** INCLUSIVE — `(upper(period) - 1 jour)::date::text`. */
  periodTo: string;
  status: PeriodStatus;
  closedAt: Date | null;
  closedBy: string | null;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour
 * garantir qu'on n'oublie pas une colonne et qu'on n'en ajoute pas
 * une par accident.
 *
 * ⚠️ **Conversion `daterange → bornes inclusives`** :
 *    - `lower(period)::text` → `'YYYY-MM-DD'` (borne basse, déjà
 *      inclusive)
 *    - `(upper(period) - INTERVAL '1 day')::date::text` → `'YYYY-MM-DD'`
 *      (borne haute, EXCLUSIVE en DB → rendue inclusive côté API)
 */
const SELECT_COLUMNS = `
  id,
  organization_id                                AS "organizationId",
  lower(period)::text                            AS "periodFrom",
  (upper(period) - INTERVAL '1 day')::date::text AS "periodTo",
  status::text                                   AS status,
  closed_at                                      AS "closedAt",
  closed_by                                      AS "closedBy"
`;

// ══════════════════════════════════════════════════════════════════════════════
// CURSEUR
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Format interne du curseur keyset pour cette table :
 *   `{ d: 'YYYY-MM-DD' (lower(period)), i: uuid (id) }`
 *
 * ⚠️ **Format identique à `accounting_entries`** — cohérent pour
 *    toutes les tables dont la pagination keyset porte sur une date.
 */
interface AccountingPeriodsCursor {
  d: string;
  i: string;
}

/** Encode un curseur `{d, i}` en base64url. */
function encodePeriodCursor(c: AccountingPeriodsCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf-8').toString('base64url');
}

/** Décode un curseur base64url en `{d, i}`. */
function decodePeriodCursor(cursor: string): AccountingPeriodsCursor {
  const raw = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf-8'));
  if (typeof raw.d !== 'string' || typeof raw.i !== 'string') {
    throw new Error('accounting_periods: curseur invalide');
  }
  return { d: raw.d, i: raw.i };
}

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `accounting_periods`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class AccountingPeriodsRepository extends SqlRepository {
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
   * Cherche une période par son UUID (PK).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de la période
   * @returns La ligne, ou `null`
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<AccountingPeriodsRow | null> {
    return this.queryOne<AccountingPeriodsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM accounting_periods
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `(lower(period) DESC, id DESC)` — clé composite stable
   * (les périodes les plus récentes en premier). Curseur **opaque
   * base64url** encodant `{d, i}`.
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
    query: ListAccountingPeriodsQuery,
  ): Promise<{ rows: AccountingPeriodsRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(`status = ${addParam(query.status)}::period_status`);
    }

    // Pagination keyset (lower(period), id) DESC.
    if (query.cursor) {
      const cur = decodePeriodCursor(query.cursor);
      const dParam = addParam(cur.d);
      const iParam = addParam(cur.i);
      where.push(`(lower(period), id) < (${dParam}::date, ${iParam}::uuid)`);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<AccountingPeriodsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM accounting_periods
         ${whereSql}
         ORDER BY lower(period) DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodePeriodCursor({ d: last.periodFrom, i: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Cherche toutes les périodes **qui chevauchent** l'intervalle
   * `[from, to]` (bornes INCLUSIVES, comme le DTO).
   *
   * Utilisé par :
   *   - `CreatePeriodUseCase` — pré-check avant INSERT (message
   *     d'erreur clair avant le 23P01 de la contrainte EXCLUDE)
   *   - `ValidateEntryUseCase` — vérifie qu'une écriture `draft` a
   *     bien une période `open` qui couvre sa `entry_date`
   *   - `ClosePeriodUseCase` — pour la cascade éventuelle
   *
   * ⚠️ **Opérateur `&&` (overlap)** — équivalent à
   *    `period && daterange(from, to+1j, '[)')`. Retourne **toutes**
   *    les périodes qui ont au moins un jour en commun avec
   *    l'intervalle fourni.
   *
   * ⚠️ **Le caller filtre par `status`** si nécessaire — la méthode
   *    retourne les périodes indépendamment de leur statut (`open` et
   *    `closed`). Pour « existe-t-il une période ouverte qui contient
   *    cette date ? », faire :
   *    ```typescript
   *    const overlapping = await repo.findOverlapping(
   *      ctx, orgId, entryDate, entryDate,
   *    );
   *    const hasOpen = overlapping.some((p) => p.status === 'open');
   *    ```
   *
   * ⚠️ **Pas de pagination** — le volume de périodes est borné
   *    (< 50 par org en pratique : mensuel sur 4 ans = 48).
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation (explicite pour
   *                       distinguer du contexte — utile en cascade
   *                       cross-org ? non, mais cohérent avec les
   *                       autres méthodes)
   * @param from           Borne basse INCLUSIVE (`YYYY-MM-DD`)
   * @param to             Borne haute INCLUSIVE (`YYYY-MM-DD`)
   * @returns Tableau des périodes qui chevauchent (vide si aucune)
   */
  async findOverlapping(
    ctx: TenantContext,
    organizationId: string,
    from: string,
    to: string,
  ): Promise<AccountingPeriodsRow[]> {
    return this.query<AccountingPeriodsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM accounting_periods
        WHERE organization_id = $1
          AND period && daterange(
            $2::date,
            ($3::date + INTERVAL '1 day')::date,
            '[)'
          )
        ORDER BY lower(period) ASC`,
      [organizationId, from, to],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle période comptable (`status = 'open'`).
   *
   * ⚠️ **RLS** : `organization_id` doit correspondre à une org dont
   *    l'utilisateur est membre actif — policy
   *    `accounting_periods_insert`.
   *
   * ⚠️ **Conversion `INCLUSIVE → daterange`** — `periodFrom` et
   *    `periodTo` sont INCLUSIFS côté client. L'INSERT fait :
   *    ```sql
   *    daterange(periodFrom::date,
   *              (periodTo::date + INTERVAL '1 day')::date,
   *              '[)')
   *    ```
   *    Le `+ 1 jour` transforme la borne haute inclusive en borne
   *    haute exclusive (sémantique PostgreSQL).
   *
   * ⚠️ **`status` hardcodé `'open'`** — workflow strict. La
   *    transition vers `closed` passe exclusivement par `close()`.
   *
   * ⚠️ **Chevauchement** — si une période existante de la même org
   *    chevauche, SQLSTATE **23P01** (`exclusion_violation`, via
   *    `accounting_periods_no_overlap`) → **409** via le filtre.
   *    Le use-case devrait pré-checker via `findOverlapping()` pour
   *    un message plus clair (mais l'INSERT direct est protégé).
   *
   * ⚠️ **FK `organization_id`** — si l'org n'existe pas (ne devrait
   *    jamais arriver — `OrganizationGuard` l'a déjà validée),
   *    SQLSTATE 23503 → **409**.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation propriétaire
   * @param input          Bornes INCLUSIVES validées par
   *                       `CreateAccountingPeriodSchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    input: CreateAccountingPeriodDto,
  ): Promise<AccountingPeriodsRow> {
    const row = await this.queryOne<AccountingPeriodsRow>(
      ctx,
      `INSERT INTO accounting_periods (
         organization_id, period, status
       ) VALUES (
         $1,
         daterange(
           $2::date,
           ($3::date + INTERVAL '1 day')::date,
           '[)'
         ),
         'open'::period_status
       )
       RETURNING ${SELECT_COLUMNS}`,
      [organizationId, input.periodFrom, input.periodTo],
    );
    if (!row) {
      throw new Error('accounting_periods: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Clôture une période (`open → closed`).
   *
   * ⚠️ **Trace complète** — `closed_at = now()` +
   *    `closed_by = $1`. La contrainte
   *    `accounting_periods_closure` enforce
   *    `status = 'closed'` ⇔ `(closed_at IS NOT NULL AND closed_by IS NOT NULL)`.
   *
   * ⚠️ **`WHERE status = 'open'`** — idempotence SQL. Un second
   *    appel retourne `null` (row déjà `closed`). Le use-case
   *    distingue 404 (introuvable) vs 409 (déjà close) via un
   *    `findById` préalable.
   *
   * ⚠️ **Trigger `accounting_periods_transition`** — si la
   *    transition n'est pas autorisée (`state_transitions`, entité
   *    `accounting_period`), SQLSTATE 23514 → 409.
   *
   * @param ctx      Contexte tenant
   * @param id       UUID de la période
   * @param closedBy UUID de l'utilisateur qui clôture
   * @returns La ligne clôturée, ou `null` si introuvable / déjà
   *          `closed` / transition rejetée
   */
  async close(
    ctx: TenantContext,
    id: string,
    closedBy: string,
  ): Promise<AccountingPeriodsRow | null> {
    return this.queryOne<AccountingPeriodsRow>(
      ctx,
      `UPDATE accounting_periods
          SET status = 'closed'::period_status,
              closed_at = now(),
              closed_by = $1
        WHERE id = $2
          AND status = 'open'::period_status
        RETURNING ${SELECT_COLUMNS}`,
      [closedBy, id],
    );
  }
}
