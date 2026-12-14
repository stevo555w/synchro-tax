/**
 * Rôle : Dépôt SQL de la table `exchange_rates` (feature reference).
 * Seul point d'accès à la table depuis l'API. Toutes les requêtes
 * passent par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table globale** — pas d'`organization_id`. La RLS de
 *    `exchange_rates` autorise :
 *      - SELECT à tout utilisateur authentifié (référentiel public)
 *      - INSERT **uniquement aux admins plateforme** ou au worker sync
 *        (policy `exchange_rates_platform_admin_write` — voir
 *        migration `0011_row_level_security`)
 *      - UPDATE et DELETE — **refusés par trigger** (`reject_mutation()`
 *        via `exchange_rates_append_only`) — même pour un admin
 *        plateforme. La table est append-only strict.
 *
 * ⚠️ **Append-only strict — pas de `update()` ni `delete()`** —
 *    impossible par design (trigger DB). Une correction = un nouveau
 *    taux à une `rate_date` différente.
 *
 * ⚠️ **`insert()` — point d'entrée unique d'écriture** — retourne
 *    `ExchangeRatesRow | null` :
 *      - Row créée → insert réussi
 *      - `null` → conflit sur
 *        `(base_currency, quote_currency, rate_date, source)` →
 *        idempotence (déjà présent, pas une erreur)
 *    Utilise `ON CONFLICT DO NOTHING RETURNING` — atomique, pas de
 *    race entre SELECT check et INSERT.
 *
 * ⚠️ **PK = `id` (UUID)** — pas de `code` (contrairement à 4 autres
 *    référentiels). L'unicité métier est composite :
 *    `UNIQUE(base_currency, quote_currency, rate_date, source)`.
 *    Conséquence : pour un même couple `(pair, date)`, il peut y avoir
 *    jusqu'à 4 lignes (une par source). Le tri secondaire
 *    `is_fixed DESC` puis `recorded_at DESC` choisit la **meilleure**
 *    ligne pour la conversion.
 *
 * ⚠️ **Pagination keyset `(rate_date DESC, id DESC)`** — curseur
 *    opaque (`base64url(JSON.stringify({rateDate, id}))`). Cette
 *    table est la **seule** du module reference avec un curseur
 *    encodé (les 4 autres paginent sur `code ASC` brut).
 *
 * ⚠️ **`is_fixed` est DÉRIVÉ de `source`** — la méthode `insert()`
 *    calcule `is_fixed = (source === 'fixed_parity')` avant l'INSERT.
 *    Le caller ne peut PAS passer un `is_fixed` incohérent
 *    (CHECK DB `exchange_rates_fixed_source` → SQLSTATE 23514 → 409
 *    si tentative de bypass par INSERT direct).
 *
 * ⚠️ **Dépendance typage `date`** — la colonne `rate_date` est
 *    `date` en PG. Le driver `pg` retourne par défaut un `Date` JS
 *    (avec risque TZ). On **assume** que le projet configure un
 *    type parser custom (types.setTypeParser(1082, v => v)) qui
 *    retourne un `string` 'YYYY-MM-DD'. Si ce n'est pas le cas,
 *    adapter le mapping `row.rateDate` (via
 *    `row.rateDate.toISOString().slice(0, 10)`).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `./exchange-rates.dto.ts` (`ListExchangeRatesQuery`,
 *     `ExchangeRateSource`)
 *
 * Ressources DB touchées : `exchange_rates`.
 *
 * Migrations d'origine :
 *   - `0004_reference_data` (seed EUR→XAF fixe)
 *   - `0011_row_level_security`
 *   - `0014_multicurrency` (XOF, EUR, USD, fonction `fx_rate`)
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  ExchangeRateSource,
  ListExchangeRatesQuery,
} from './exchange-rates.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `exchange_rates` — projection exacte des
 * colonnes métier (camelCase). Aucun champ sensible.
 *
 * ⚠️ `rate` est `string` (NUMERIC(20,10) sérialisé par le driver pour
 *    préserver la précision). `rateDate` est `string` YYYY-MM-DD
 *    (voir la note en tête de fichier sur le type parser).
 */
export interface ExchangeRatesRow {
  /** UUID PK (server-generated). */
  id: string;
  baseCurrency: string;
  quoteCurrency: string;
  /** NUMERIC(20,10) sérialisé en string. */
  rate: string;
  /** Date de validité 'YYYY-MM-DD'. */
  rateDate: string;
  source: ExchangeRateSource;
  sourceReference: string;
  /** Dérivé de `source` (fixed_parity → true). */
  isFixed: boolean;
  /** UUID de l'utilisateur, `null` si worker/seed. */
  recordedBy: string | null;
  recordedAt: Date;
}

/** Paire orientée ayant au moins un taux applicable. */
export interface ExchangeRatePairRow {
  base: string;
  quote: string;
}

/**
 * Input du `insert()`. Contrairement aux autres repos, il n'y a
 * **PAS de `CreateExchangeRateDto`** dans le fichier DTO — la table
 * est append-only et l'insertion passe **exclusivement** par le
 * worker `SyncExchangeRatesUseCase` (ou une opération admin
 * plateforme V2). Ce type interne reflète l'insertion
 * programmatique.
 *
 * ⚠️ **`isFixed` n'est PAS dans ce type** — il est dérivé
 *    automatiquement de `source` (fixed_parity → true) par `insert()`.
 *    Un caller ne peut pas passer une valeur incohérente (CHECK DB
 *    `exchange_rates_fixed_source` → SQLSTATE 23514 si tentative).
 *
 * ⚠️ **`sourceReference` — CHECK DB non vide** — `char_length(btrim
 *    (source_reference)) > 0`. Le repo substitue `'auto-sync'` si le
 *    caller passe une chaîne vide (fallback pour les workers).
 */
export interface InsertExchangeRateInput {
  baseCurrency: string;
  quoteCurrency: string;
  /** NUMERIC(20,10) sérialisé en string. */
  rate: string;
  /** 'YYYY-MM-DD'. */
  rateDate: string;
  source: ExchangeRateSource;
  /** Référence officielle (URL, publication, banque). Fallback =
   *  `'auto-sync'` si vide. */
  sourceReference: string;
  /** UUID de l'utilisateur qui enregistre (`null` si worker/seed). */
  recordedBy: string | null;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  id,
  base_currency    AS "baseCurrency",
  quote_currency   AS "quoteCurrency",
  rate,
  rate_date        AS "rateDate",
  source,
  source_reference AS "sourceReference",
  is_fixed         AS "isFixed",
  recorded_by      AS "recordedBy",
  recorded_at      AS "recordedAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS CURSEUR OPAQUE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Encode le curseur keyset `(rateDate, id)` en base64url.
 *
 * Format : `base64url(JSON.stringify({ rateDate: 'YYYY-MM-DD', id: 'uuid' }))`.
 * Le curseur est **opaque** côté client (pas de `rateDate` / `id`
 * exposés dans le JSON de réponse).
 */
function encodeRateCursor(c: { rateDate: string; id: string }): string {
  return Buffer.from(JSON.stringify(c), 'utf-8').toString('base64url');
}

/**
 * Décode le curseur keyset. Lève une erreur si le format est invalide
 * (curseur corrompu, forgé, ou d'une ancienne version). Le filtre
 * global traduit en **400** (Bad Request).
 */
function decodeRateCursor(cursor: string): { rateDate: string; id: string } {
  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf-8'),
    );
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.rateDate !== 'string' ||
      typeof parsed.id !== 'string'
    ) {
      throw new Error('Format de curseur invalide');
    }
    return { rateDate: parsed.rateDate, id: parsed.id };
  } catch (err) {
    throw new Error(
      `Curseur de pagination invalide: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `exchange_rates`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class ExchangeRatesRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — CONVERSION (utilisé par ConvertAmountUseCase)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche le taux **le plus récent** ≤ `date` pour la paire
   * `(base, quote)`.
   *
   * Utilisé par `ConvertAmountUseCase` :
   *   1. Cherche d'abord `(from, to)` via cette méthode.
   *   2. Si absent, cherche via pivot EUR :
   *      `(from, EUR)` et `(EUR, to)` (deux appels supplémentaires).
   *   3. Si toujours absent → **404** `exchange_rates.not_found`.
   *
   * **Tie-breaker** (plusieurs lignes même `rate_date`) :
   *   - `is_fixed DESC` : parité officielle prioritaire sur taux
   *     providers (une parité BEAC prime sur un taux OpenExchange).
   *   - `recorded_at DESC` : la plus récente parmi les mêmes parités.
   *
   * ⚠️ Le mode `fallback last known` est **intentionnel** — un taux
   *    publié il y a 3 jours reste valide pour convertir aujourd'hui
   *    tant qu'aucun nouveau n'est publié (comportement attendu pour
   *    les parités fixes et les devises peu échangées).
   *
   * @param ctx           Contexte tenant (RLS)
   * @param base          Devise de base (ex. `EUR`)
   * @param quote         Devise de cotation (ex. `XAF`)
   * @param date          Date de référence 'YYYY-MM-DD' (borne haute
   *                      inclusive)
   * @returns La ligne la plus récente ≤ date, ou `null` si aucun taux
   *          n'existe à cette date ou avant
   */
  async findByCurrencyPairAndDate(
    ctx: TenantContext,
    base: string,
    quote: string,
    date: string,
  ): Promise<ExchangeRatesRow | null> {
    return this.queryOne<ExchangeRatesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM exchange_rates
        WHERE base_currency = $1
          AND quote_currency = $2
          AND rate_date <= $3::date
        ORDER BY rate_date DESC, is_fixed DESC, recorded_at DESC
        LIMIT 1`,
      [base, quote, date],
    );
  }

  /**
   * Retrieve one immutable rate row by its primary key.
   *
   * @param ctx Tenant/RLS context.
   * @param id UUID primary key of the rate.
   * @returns The row when found, otherwise `null`.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<ExchangeRatesRow | null> {
    return this.queryOne<ExchangeRatesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM exchange_rates
        WHERE id = $1::uuid
        LIMIT 1`,
      [id],
    );
  }

  /**
   * Liste les paires orientées ayant un taux valide à la date demandée.
   * Le taux le plus récent antérieur ou égal à cette date reste applicable.
   */
  async listAvailablePairs(
    ctx: TenantContext,
    date: string,
  ): Promise<ExchangeRatePairRow[]> {
    return this.query<ExchangeRatePairRow>(
      ctx,
      `SELECT DISTINCT
          base_currency AS base,
          quote_currency AS quote
         FROM exchange_rates
        WHERE rate_date <= $1::date
        ORDER BY base_currency, quote_currency`,
      [date],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — LISTE PAGINÉE (utilisé par ExchangeRatesService)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `rate_date DESC, id DESC` — clé composite stable et opaque.
   * Le curseur est `base64url(JSON.stringify({rateDate, id}))` —
   * opaque côté client.
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod côté controller)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws Error si le curseur fourni est invalide (format JSON ou
   *         clés manquantes) → filtre global → 400 Bad Request
   */
  async list(
    ctx: TenantContext,
    query: ListExchangeRatesQuery,
  ): Promise<{ rows: ExchangeRatesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.baseCurrency) {
      where.push(`base_currency = ${addParam(query.baseCurrency)}`);
    }
    if (query.quoteCurrency) {
      where.push(`quote_currency = ${addParam(query.quoteCurrency)}`);
    }
    if (query.rateDateFrom) {
      where.push(`rate_date >= ${addParam(query.rateDateFrom)}::date`);
    }
    if (query.rateDateTo) {
      where.push(`rate_date <= ${addParam(query.rateDateTo)}::date`);
    }
    if (query.source) {
      where.push(`source = ${addParam(query.source)}::exchange_rate_source`);
    }

    if (query.cursor) {
      const { rateDate, id } = decodeRateCursor(query.cursor);
      const pDate = addParam(rateDate);
      const pId = addParam(id);
      where.push(`(rate_date, id) < (${pDate}::date, ${pId}::uuid)`);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<ExchangeRatesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM exchange_rates
         ${whereSql}
         ORDER BY rate_date DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeRateCursor({ rateDate: last.rateDate, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — APPEND-ONLY IDEMPOTENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère un taux de change **si absent** (idempotent, append-only).
   *
   * ⚠️ **`ON CONFLICT DO NOTHING RETURNING`** — retourne la row créée
   *    ou `null` si conflit sur
   *    `(base_currency, quote_currency, rate_date, source)`. Atomique
   *    (pas de race entre SELECT check et INSERT), pas de try/catch
   *    sur 23505 côté caller.
   *
   * ⚠️ **`isFixed` dérivé de `source`** — le caller ne peut PAS
   *    forcer une incohérence. Si `source = 'fixed_parity'` →
   *    `is_fixed = true`, sinon `false`. CHECK DB
   *    `exchange_rates_fixed_source` refuse l'inverse.
   *
   * ⚠️ **`recorded_by = null`** pour un worker/seed. Le CHECK DB
   *    `exchange_rates_recorded_by_fkey` autorise NULL. Pour un admin
   *    plateforme V2, passer `recorded_by = ctx.userId`.
   *
   * ⚠️ **`sourceReference` fallback** — CHECK DB exige
   *    `char_length(btrim(source_reference)) > 0`. Si le caller passe
   *    `''` ou `'   '`, on substitue `'auto-sync'` (permet au worker
   *    de ne pas avoir à connaître la référence exacte du provider).
   *
   * ⚠️ **Conflits DB possibles (autres que UNIQUE)** :
   *    - `base_currency` ou `quote_currency` inexistant dans
   *      `currencies` → SQLSTATE 23503 → 400/409 via filtre.
   *    - `base_currency = quote_currency` → SQLSTATE 23514 →
   *      409 via filtre.
   *    Ces cas n'arrivent qu'avec un caller défectueux (le worker
   *    parse les codes depuis le provider, normalement valides).
   *
   * @param input Champs préparés par le caller (voir
   *              `InsertExchangeRateInput`)
   * @returns La row créée, ou `null` si conflit UNIQUE (idempotence)
   */
  async insert(
    input: InsertExchangeRateInput,
  ): Promise<ExchangeRatesRow | null> {
    // is_fixed est DÉRIVÉ de source (CHECK DB exchange_rates_fixed_source).
    const isFixed = input.source === 'fixed_parity';

    return this.queryOne<ExchangeRatesRow>(
      {} as TenantContext, // table plateforme — RLS = TRUE pour INSERT
      `INSERT INTO exchange_rates (
         base_currency, quote_currency, rate, rate_date,
         source, source_reference, is_fixed, recorded_by
       ) VALUES (
         $1, $2, $3::numeric, $4::date,
         $5::exchange_rate_source, $6, $7, $8
       )
       ON CONFLICT (base_currency, quote_currency, rate_date, source)
       DO NOTHING
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.baseCurrency,
        input.quoteCurrency,
        input.rate,
        input.rateDate,
        input.source,
        input.sourceReference.trim() === ''
          ? 'auto-sync'
          : input.sourceReference,
        isFixed,
        input.recordedBy,
      ],
    );
  }
}
