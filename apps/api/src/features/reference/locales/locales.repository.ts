/**
 * Rôle : Dépôt SQL de la table `locales` (feature reference). Seul
 * point d'accès à la table depuis l'API. Toutes les requêtes passent
 * par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table globale** — pas d'`organization_id`. La RLS de `locales`
 *    autorise :
 *      - SELECT à tout utilisateur authentifié (référentiel public),
 *        et même aux anonymes via `@Public()` sur les endpoints
 *      - INSERT/UPDATE/DELETE **uniquement aux admins plateforme**
 *        (policy `locales_platform_admin_write` — voir migration).
 *    `ctx.organizationIds` n'est pas utilisé par les policies mais reste
 *    passé au `TenantContextRunner` (contrat uniforme).
 *
 * ⚠️ **PK = `code` (ISO 639 alpha-2/3)** — pas d'UUID. Les méthodes
 *    `findByCode` / `update` / `delete` prennent `code` en argument
 *    (et non `id`). Le path param du contrôleur est `:code`.
 *
 * ⚠️ **Pas d'`id`, pas de `created_at`, pas de `updated_at`,
 *    pas de `row_version`** — référentiel pur (voir dictionnaire de
 *    données). Pas de verrou optimiste : les writes concurrents
 *    suivent la sémantique PostgreSQL standard (dernier write gagne).
 *
 * ⚠️ **`is_enabled` défaut DB `TRUE`** — si le repo INSERT n'expose pas
 *    `is_enabled` explicitement, PostgreSQL applique le défaut. Le DTO
 *    Zod pose aussi `default(true)` — les deux sont alignés (defense
 *    in depth).
 *
 * ⚠️ **Pagination keyset `code ASC`** — le curseur est simplement le
 *    dernier `code` de la page précédente (pas d'encodage base64, la
 *    clé est déjà URL-safe). `WHERE code > $cursor`.
 *
 * ⚠️ **`delete()` = hard DELETE** — peut échouer sur FK
 *    `ON DELETE NO ACTION` (users.locale, countries.default_locale,
 *    message_templates.locale). Le filtre global traduit SQLSTATE
 *    23503 en **409 Conflict**. Pour "retirer" une locale d'usage,
 *    préférer `update({ isEnabled: false })` (soft-disable).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./locales.dto.ts` (`ListLocalesQuery`, `CreateLocaleDto`, `UpdateLocaleDto`)
 *
 * Ressources DB touchées : `locales`.
 *
 * Migrations d'origine : `0004_reference_data`, `0011_row_level_security`
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateLocaleDto,
  ListLocalesQuery,
  UpdateLocaleDto,
} from './locales.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `locales` — projection exacte des colonnes
 * métier (camelCase). Aucun champ sensible (table publique).
 */
export interface LocalesRow {
  /** Code ISO 639 alpha-2/3 (PK). */
  code: string;
  name: string;
  logoUrl: string | null;
  isRtl: boolean;
  isEnabled: boolean;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  code,
  name,
  logo_url         AS "logoUrl",
  is_rtl           AS "isRtl",
  is_enabled       AS "isEnabled"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `locales`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class LocalesRepository extends SqlRepository {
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
   * Cherche une locale par son code ISO 639.
   *
   * @param ctx  Contexte tenant (RLS)
   * @param code Code locale (ex. `fr`, `ar`, `swa`)
   * @returns La ligne, ou `null`
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
  ): Promise<LocalesRow | null> {
    return this.queryOne<LocalesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM locales WHERE code = $1`,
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
    query: ListLocalesQuery,
  ): Promise<{ rows: LocalesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.isEnabled !== undefined) {
      where.push(`is_enabled = ${addParam(query.isEnabled)}`);
    }
    if (query.isRtl !== undefined) {
      where.push(`is_rtl = ${addParam(query.isRtl)}`);
    }
    if (query.q) {
      // Traiter %, _ et \ comme des caractères littéraux dans ILIKE.
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const pattern = addParam(`%${escaped}%`);
      where.push(`(code ILIKE ${pattern} OR name ILIKE ${pattern})`);
    }
    // Curseur keyset : WHERE code > $cursor
    if (query.cursor) {
      where.push(`code > ${addParam(query.cursor)}`);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<LocalesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM locales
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
   * Liste des locales **activées** (`is_enabled = TRUE`), triées par
   * `code ASC`. Utilisé par les endpoints publics (login, register,
   * marketplace) qui ne doivent proposer que les langues supportées.
   *
   * Pas de pagination — un référentiel locale activé < 20 lignes.
   *
   * @param ctx Contexte tenant
   * @returns Tableau de rows (vide si aucune locale activée)
   */
  async listEnabled(ctx: TenantContext): Promise<LocalesRow[]> {
    return this.query<LocalesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM locales
        WHERE is_enabled = TRUE
        ORDER BY code ASC`,
      [],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle locale.
   *
   * ⚠️ **RLS** : seule une policy admin plateforme autorise l'INSERT
   *    (voir migration `0011_row_level_security`). Un appel non-admin
   *    échoue avec `42501 insufficient_privilege` → 403 via le filtre.
   *
   * ⚠️ **Conflit `code`** : si le code existe déjà, SQLSTATE 23505 →
   *    **409** via le filtre global.
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreateLocaleSchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    input: CreateLocaleDto,
  ): Promise<LocalesRow> {
    const row = await this.queryOne<LocalesRow>(
      ctx,
      `INSERT INTO locales (code, name, logo_url, is_rtl, is_enabled)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.code,
        input.name,
        input.logoUrl ?? null,
        input.isRtl,
        input.isEnabled,
      ],
    );
    if (!row) throw new Error('locales: INSERT sans RETURNING');
    return row;
  }

  /**
   * Met à jour partiellement une locale (patch).
   *
   * Chaque champ fourni devient un `SET` explicite. Aucun champ non
   * listé n'est modifié. Le `code` (PK) N'EST PAS modifiable — il est
   * exclu du `UpdateLocaleDto` par construction.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile. C'est cohérent avec la
   *    sémantique PATCH (idempotent).
   *
   * ⚠️ **RLS** : policy admin plateforme (même contrainte que `create`).
   *
   * @param ctx  Contexte tenant
   * @param code Code ISO de la locale à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdateLocaleSchema`)
   * @returns La ligne mise à jour, ou `null` si la locale n'existe pas
   */
  async update(
    ctx: TenantContext,
    code: string,
    dto: UpdateLocaleDto,
  ): Promise<LocalesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.name !== undefined) sets.push(`name = ${addParam(dto.name)}`);
    if (dto.logoUrl !== undefined) {
      sets.push(`logo_url = ${addParam(dto.logoUrl)}`);
    }
    if (dto.isRtl !== undefined) {
      sets.push(`is_rtl = ${addParam(dto.isRtl)}`);
    }
    if (dto.isEnabled !== undefined) {
      sets.push(`is_enabled = ${addParam(dto.isEnabled)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findByCode(ctx, code);
    }

    const codeParam = addParam(code);

    return this.queryOne<LocalesRow>(
      ctx,
      `UPDATE locales
          SET ${sets.join(', ')}
        WHERE code = ${codeParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement une locale (hard DELETE).
   *
   * ⚠️ **FK bloquante** : si la locale est référencée par un
   *    utilisateur (`users.locale`), un pays (`countries.default_locale`)
   *    ou un modèle de message (`message_templates.locale`), le DELETE
   *    échoue avec SQLSTATE 23503 → **409 Conflict** via le filtre
   *    global. Pour "retirer" une locale d'usage, préférer
   *    `update({ isEnabled: false })`.
   *
   * ⚠️ **RLS** : policy admin plateforme.
   *
   * @param ctx  Contexte tenant
   * @param code Code ISO de la locale (PK)
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, code: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM locales WHERE code = $1`,
      [code],
    );
    return count > 0;
  }
}
