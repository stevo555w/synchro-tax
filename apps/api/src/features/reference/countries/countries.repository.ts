/**
 * Rôle : Dépôt SQL de la table `countries` (feature reference). Seul
 * point d'accès à la table depuis l'API. Toutes les requêtes passent
 * par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table globale** — pas d'`organization_id`. La RLS de `countries`
 *    autorise :
 *      - SELECT à tout utilisateur authentifié (référentiel public)
 *      - INSERT/UPDATE/DELETE **uniquement aux admins plateforme**
 *        (policy `countries_platform_admin_write` — voir migration).
 *    `ctx.organizationIds` n'est pas utilisé par les policies mais reste
 *    passé au `TenantContextRunner` (contrat uniforme).
 *
 * ⚠️ **PK = `code` (ISO 3166-1 alpha-2)** — pas d'UUID. Les méthodes
 *    `findByCode` / `update` / `delete` prennent `code` en argument
 *    (et non `id`). Le path param du contrôleur est `:code`.
 *
 * ⚠️ **Pas d'`id`, pas de `created_at`, pas de `updated_at`,
 *    pas de `row_version`** — la table est un référentiel pur (voir
 *    dictionnaire de données). Pas de verrou optimiste : les writes
 *    concurrents suivent la sémantique PostgreSQL standard
 *    (dernier write gagne) — acceptable car les mutations sont rares
 *    et sérialisées par audit.
 *
 * ⚠️ **Pagination keyset `code ASC`** — le curseur est simplement le
 *    dernier `code` de la page précédente (pas d'encodage base64, la
 *    clé est déjà URL-safe). `WHERE code > $cursor`.
 *
 * ⚠️ **`delete()` = hard DELETE** — peut échouer sur FK
 *    `ON DELETE NO ACTION` (organisations, exchange_rates, users,
 *    business_parties). Le filtre global traduit SQLSTATE 23503 en
 *    **409 Conflict**. Pour "retirer" un pays d'usage, préférer
 *    `update({ isEnabled: false })` (soft-disable).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./countries.dto.ts` (`ListCountriesQuery`, `CreateCountryDto`, `UpdateCountryDto`)
 *
 * Ressources DB touchées : `countries`.
 *
 * Migrations d'origine : `0004_reference_data`, `0011_row_level_security`
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateCountryDto,
  ListCountriesQuery,
  UpdateCountryDto,
} from './countries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `countries` — projection exacte des colonnes
 * métier (camelCase). Aucun champ sensible (table publique).
 */
export interface CountriesRow {
  /** Code ISO 3166-1 alpha-2 (PK). */
  code: string;
  nameFr: string;
  nameEn: string;
  phonePrefix: string;
  defaultCurrency: string;
  defaultLocale: string;
  timezone: string;
  logoUrl: string | null;
  isCemac: boolean;
  isOhada: boolean;
  isEnabled: boolean;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  code,
  name_fr          AS "nameFr",
  name_en          AS "nameEn",
  phone_prefix     AS "phonePrefix",
  default_currency AS "defaultCurrency",
  default_locale   AS "defaultLocale",
  timezone,
  logo_url         AS "logoUrl",
  is_cemac         AS "isCemac",
  is_ohada         AS "isOhada",
  is_enabled       AS "isEnabled"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `countries`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class CountriesRepository extends SqlRepository {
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
   * Cherche un pays par son code ISO 3166-1 alpha-2.
   *
   * @param ctx  Contexte tenant (RLS)
   * @param code Code pays (ex. `CM`)
   * @returns La ligne, ou `null`
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
  ): Promise<CountriesRow | null> {
    return this.queryOne<CountriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM countries WHERE code = $1`,
      [code],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `code ASC` — curseur keyset = dernier `code` de la page
   * précédente (`WHERE code > $cursor`). Le curseur est directement le
   * code ISO, jamais encodé.
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod côté controller)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListCountriesQuery,
  ): Promise<{ rows: CountriesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.isCemac !== undefined) {
      where.push(`is_cemac = ${addParam(query.isCemac)}`);
    }
    if (query.isOhada !== undefined) {
      where.push(`is_ohada = ${addParam(query.isOhada)}`);
    }
    if (query.isEnabled !== undefined) {
      where.push(`is_enabled = ${addParam(query.isEnabled)}`);
    }
    if (query.q) {
      // Escape `%` et `_` pour éviter le pattern injection ILIKE.
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(name_fr ILIKE ${p} ESCAPE '\\' OR name_en ILIKE ${p} ESCAPE '\\')`,
      );
    }
    // Curseur keyset : WHERE code > $cursor
    if (query.cursor) {
      where.push(`code > ${addParam(query.cursor)}`);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<CountriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM countries
         ${whereSql}
         ORDER BY code ASC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor =
      hasMore && pageRows.length > 0
        ? pageRows[pageRows.length - 1].code
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Liste des pays **activés** (`is_enabled = TRUE`), triés par `code
   * ASC`. Utilisé par les endpoints publics (`GET /reference/countries/enabled`)
   * et par les validateurs de pays (register, create-organization).
   *
   * Pas de pagination — un référentiel pays activé < 50 lignes.
   *
   * @param ctx Contexte tenant
   * @returns Tableau de rows (vide si aucun pays activé)
   */
  async listEnabled(ctx: TenantContext): Promise<CountriesRow[]> {
    return this.query<CountriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM countries
        WHERE is_enabled = TRUE
        ORDER BY code ASC`,
      [],
    );
  }

  /**
   * Liste des pays **membres de la CEMAC** (`is_cemac = TRUE`), triés
   * par `code ASC`. Utilisé par la page marketing « zone CEMAC » et
   * par les règles fiscales régionales.
   *
   * @param ctx Contexte tenant
   * @returns Tableau de rows (6 pays seedés par défaut)
   */
  async listCemac(ctx: TenantContext): Promise<CountriesRow[]> {
    return this.query<CountriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM countries
        WHERE is_cemac = TRUE
        ORDER BY code ASC`,
      [],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau pays.
   *
   * ⚠️ **RLS** : seule une policy admin plateforme autorise l'INSERT
   *    (voir migration `0011_row_level_security`). Un appel non-admin
   *    échoue avec `42501 insufficient_privilege` → 403 via le filtre.
   *
   * ⚠️ **Conflit `code`** : si le code existe déjà, SQLSTATE 23505 →
   *    **409** via le filtre global.
   *
   * ⚠️ **FK `default_currency` / `default_locale`** : si la devise ou
   *    la locale n'existe pas, SQLSTATE 23503 → **400/409** via le
   *    filtre.
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreateCountrySchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    input: CreateCountryDto,
  ): Promise<CountriesRow> {
    const row = await this.queryOne<CountriesRow>(
      ctx,
      `INSERT INTO countries (
         code, name_fr, name_en, phone_prefix, default_currency,
         default_locale, timezone, logo_url, is_cemac, is_ohada, is_enabled
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.code,
        input.nameFr,
        input.nameEn,
        input.phonePrefix,
        input.defaultCurrency,
        input.defaultLocale,
        input.timezone,
        input.logoUrl ?? null,
        input.isCemac,
        input.isOhada,
        input.isEnabled,
      ],
    );
    if (!row) throw new Error('countries: INSERT sans RETURNING');
    return row;
  }

  /**
   * Met à jour partiellement un pays (patch).
   *
   * Chaque champ fourni devient un `SET` explicite. Aucun champ non
   * listé n'est modifié. Le `code` (PK) N'EST PAS modifiable — il est
   * exclu du `UpdateCountryDto` par construction.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile. C'est cohérent avec la
   *    sémantique PATCH (idempotent).
   *
   * ⚠️ **RLS** : policy admin plateforme (même contrainte que `create`).
   *
   * @param ctx  Contexte tenant
   * @param code Code ISO du pays à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdateCountrySchema`)
   * @returns La ligne mise à jour, ou `null` si le pays n'existe pas
   */
  async update(
    ctx: TenantContext,
    code: string,
    dto: UpdateCountryDto,
  ): Promise<CountriesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.nameFr !== undefined)
      sets.push(`name_fr = ${addParam(dto.nameFr)}`);
    if (dto.nameEn !== undefined)
      sets.push(`name_en = ${addParam(dto.nameEn)}`);
    if (dto.phonePrefix !== undefined) {
      sets.push(`phone_prefix = ${addParam(dto.phonePrefix)}`);
    }
    if (dto.defaultCurrency !== undefined) {
      sets.push(`default_currency = ${addParam(dto.defaultCurrency)}`);
    }
    if (dto.defaultLocale !== undefined) {
      sets.push(`default_locale = ${addParam(dto.defaultLocale)}`);
    }
    if (dto.timezone !== undefined) {
      sets.push(`timezone = ${addParam(dto.timezone)}`);
    }
    if (dto.logoUrl !== undefined) {
      sets.push(`logo_url = ${addParam(dto.logoUrl)}`);
    }
    if (dto.isCemac !== undefined) {
      sets.push(`is_cemac = ${addParam(dto.isCemac)}`);
    }
    if (dto.isOhada !== undefined) {
      sets.push(`is_ohada = ${addParam(dto.isOhada)}`);
    }
    if (dto.isEnabled !== undefined) {
      sets.push(`is_enabled = ${addParam(dto.isEnabled)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findByCode(ctx, code);
    }

    const codeParam = addParam(code);

    return this.queryOne<CountriesRow>(
      ctx,
      `UPDATE countries
          SET ${sets.join(', ')}
        WHERE code = ${codeParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement un pays (hard DELETE).
   *
   * ⚠️ **FK bloquante** : si le pays est référencé par une
   *    organisation, un taux de change, un utilisateur ou un tiers, le
   *    DELETE échoue avec SQLSTATE 23503 → **409 Conflict** via le
   *    filtre global. Pour "retirer" un pays d'usage, préférer
   *    `update({ isEnabled: false })`.
   *
   * ⚠️ **RLS** : policy admin plateforme.
   *
   * @param ctx  Contexte tenant
   * @param code Code ISO du pays (PK)
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, code: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM countries WHERE code = $1`,
      [code],
    );
    return count > 0;
  }
}
