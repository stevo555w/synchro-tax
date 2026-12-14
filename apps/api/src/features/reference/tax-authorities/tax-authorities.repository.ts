/**
 * Rôle : Dépôt SQL de la table `tax_authorities` (feature reference).
 * Seul point d'accès à la table depuis l'API. Toutes les requêtes
 * passent par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table globale** — pas d'`organization_id`. La RLS de
 *    `tax_authorities` autorise :
 *      - SELECT à tout utilisateur authentifié (référentiel public)
 *      - INSERT/UPDATE/DELETE **uniquement aux admins plateforme**
 *        (policy `tax_authorities_platform_admin_write` — voir
 *        migration).
 *    `ctx.organizationIds` n'est pas utilisé par les policies mais
 *    reste passé au `TenantContextRunner` (contrat uniforme).
 *
 * ⚠️ **PK = `id` (UUID)** — contrairement à `countries` / `currencies`
 *    / `locales` où `code` est la PK. Cette table a un `id`
 *    server-generated et un `code` unique séparé. Les méthodes
 *    `findById` / `update` / `delete` prennent `id` en argument. Le
 *    `findByCode` est fourni en plus pour les lookups cross-feature
 *    (seed scripts, validation).
 *
 * ⚠️ **`code` et `country_code` modifiables** — les contraintes UNIQUE
 *    et FK sont garanties par la base; les autres tables référencent
 *    l'administration par UUID.
 *
 * ⚠️ **Pagination keyset `(createdAt DESC, id DESC)`** — cette table a
 *    un `created_at` et un `id` UUID. Le curseur est encodé via
 *    `encodeCursor`/`buildCursorClause` (comme `users.repository.ts`).
 *    Le WHERE clause compare `(created_at, id) < (cursor_createdAt,
 *    cursor_id)` — fonctionne car `created_at` est unique par paire
 *    avec `id`.
 *
 * ⚠️ **`delete()` = hard DELETE** — peut échouer sur FK
 *    `ON DELETE NO ACTION` (`organization_authorities.authority_id`,
 *    `tax_centres.authority_id`, `tax_rule_sets.authority_id`). Le
 *    filtre global traduit SQLSTATE 23503 en **409 Conflict**. Pas de
 *    soft-disable (pas de `is_enabled`) — DELETE ou masquer côté UI.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`, `encodeCursor`)
 *   - `./tax-authorities.dto.ts` (`ListTaxAuthoritiesQuery`, `CreateTaxAuthorityDto`, `UpdateTaxAuthorityDto`, `TaxAuthorityKind`)
 *
 * Ressources DB touchées : `tax_authorities`.
 *
 * Migrations d'origine : `0004_reference_data`, `0011_row_level_security`,
 * `0057_organization_authorites`
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateTaxAuthorityDto,
  ListTaxAuthoritiesQuery,
  TaxAuthorityKind,
  UpdateTaxAuthorityDto,
} from './tax-authorities.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `tax_authorities` — projection exacte des
 * colonnes métier (camelCase). Aucun champ sensible.
 */
export interface TaxAuthoritiesRow {
  /** UUID PK (server-generated). */
  id: string;
  /** Code pays ISO 3166-1 alpha-2. */
  countryCode: string;
  /** Code technique unique global (stable, snake_case). */
  code: string;
  name: string;
  kind: TaxAuthorityKind;
  logoUrl: string | null;
  websiteUrl: string | null;
  createdAt: Date;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  id,
  country_code     AS "countryCode",
  code,
  name,
  kind,
  logo_url         AS "logoUrl",
  website_url      AS "websiteUrl",
  created_at       AS "createdAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `tax_authorities`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class TaxAuthoritiesRepository extends SqlRepository {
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
   * Cherche une administration fiscale par son UUID (PK).
   *
   * @param ctx Contexte tenant (RLS)
   * @param id  UUID de l'administration
   * @returns La ligne, ou `null`
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<TaxAuthoritiesRow | null> {
    return this.queryOne<TaxAuthoritiesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM tax_authorities WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche une administration fiscale par son code technique unique
   * global.
   *
   * Utilisé par les seed scripts (`tax_rule_sets.authority_id` lookup
   * à partir de `authority_code`), par les validateurs de rattachement
   * fiscal, et par les tests d'intégration.
   *
   * @param ctx  Contexte tenant (RLS)
   * @param code Code technique (ex. `cm_dgi`)
   * @returns La ligne, ou `null`
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
  ): Promise<TaxAuthoritiesRow | null> {
    return this.queryOne<TaxAuthoritiesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM tax_authorities WHERE code = $1`,
      [code],
    );
  }

  /**
   * Liste les administrations fiscales d'un pays donné (toutes les
   * `kind` confondues). Triées par `created_at ASC` (ordre de seed).
   *
   * Pas de pagination — un pays a typiquement 1 à 5 administrations
   * (DGI, douanes, CNPS, trésor).
   *
   * @param ctx         Contexte tenant
   * @param countryCode Code pays ISO 3166-1 alpha-2
   * @returns Tableau de rows (vide si aucun pays trouvé)
   */
  async listByCountry(
    ctx: TenantContext,
    countryCode: string,
  ): Promise<TaxAuthoritiesRow[]> {
    return this.query<TaxAuthoritiesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_authorities
        WHERE country_code = $1
        ORDER BY created_at ASC, id ASC`,
      [countryCode],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `created_at DESC, id DESC` — clé composite stable et opaque.
   * Le curseur encode `{createdAt, id}` en base64url (via
   * `encodeCursor`) et le WHERE clause compare
   * `(created_at, id) < (cursor_createdAt, cursor_id)` (via
   * `buildCursorClause`).
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). `q` recherche sans distinction de casse dans `name`
   * et `code`; les caractères génériques utilisateur sont échappés
   * pour être interprétés littéralement. Les paramètres sont ajoutés
   * dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod côté controller)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListTaxAuthoritiesQuery,
  ): Promise<{ rows: TaxAuthoritiesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.countryCode) {
      where.push(`country_code = ${addParam(query.countryCode)}`);
    }
    if (query.kind) {
      where.push(`kind = ${addParam(query.kind)}`);
    }
    if (query.q) {
      const escapedQuery = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const searchParam = addParam(`%${escapedQuery}%`);
      where.push(`(name ILIKE ${searchParam} OR code ILIKE ${searchParam})`);
    }

    // Pagination keyset (created_at, id) DESC
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<TaxAuthoritiesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_authorities
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle administration fiscale.
   *
   * ⚠️ **RLS** : seule une policy admin plateforme autorise l'INSERT
   *    (voir migration `0011_row_level_security`). Un appel non-admin
   *    échoue avec `42501 insufficient_privilege` → 403 via le filtre.
   *
   * ⚠️ **Conflits DB** :
   *    - `code` déjà existant → SQLSTATE 23505 → **409**
   *    - `country_code` inexistant dans `countries` → SQLSTATE 23503
   *      → **400/409** via le filtre
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreateTaxAuthoritySchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    input: CreateTaxAuthorityDto,
  ): Promise<TaxAuthoritiesRow> {
    const row = await this.queryOne<TaxAuthoritiesRow>(
      ctx,
      `INSERT INTO tax_authorities (
         country_code, code, name, kind, logo_url, website_url
       ) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.countryCode,
        input.code,
        input.name,
        input.kind,
        input.logoUrl ?? null,
        input.websiteUrl ?? null,
      ],
    );
    if (!row) throw new Error('tax_authorities: INSERT sans RETURNING');
    return row;
  }

  /**
   * Met à jour partiellement une administration fiscale (patch).
   *
   * Chaque champ fourni devient un `SET` explicite. Aucun champ non
   * listé n'est modifié. Les contraintes d'unicité et de clé étrangère
   * protègent respectivement `code` et `country_code`.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile. C'est cohérent avec la
   *    sémantique PATCH (idempotent).
   *
   * ⚠️ **RLS** : policy admin plateforme (même contrainte que `create`).
   *
   * @param ctx  Contexte tenant
   * @param id   UUID de l'administration à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdateTaxAuthoritySchema`)
   * @returns La ligne mise à jour, ou `null` si introuvable
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateTaxAuthorityDto,
  ): Promise<TaxAuthoritiesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.countryCode !== undefined) {
      sets.push(`country_code = ${addParam(dto.countryCode)}`);
    }
    if (dto.code !== undefined) sets.push(`code = ${addParam(dto.code)}`);
    if (dto.name !== undefined) sets.push(`name = ${addParam(dto.name)}`);
    if (dto.kind !== undefined) sets.push(`kind = ${addParam(dto.kind)}`);
    if (dto.logoUrl !== undefined) {
      sets.push(`logo_url = ${addParam(dto.logoUrl)}`);
    }
    if (dto.websiteUrl !== undefined) {
      sets.push(`website_url = ${addParam(dto.websiteUrl)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<TaxAuthoritiesRow>(
      ctx,
      `UPDATE tax_authorities
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement une administration fiscale (hard DELETE).
   *
   * ⚠️ **FK bloquante** : si l'administration est référencée par une
   *    rattachement d'organisation (`organization_authorities.authority_id`), un centre
   *    fiscal (`tax_centres.authority_id`) ou un jeu de règles
   *    (`tax_rule_sets.authority_id`), le DELETE échoue avec SQLSTATE
   *    23503 → **409 Conflict** via le filtre global. Pas de
   *    soft-disable (pas de `is_enabled`).
   *
   * ⚠️ **RLS** : policy admin plateforme.
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'administration (PK)
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM tax_authorities WHERE id = $1`,
      [id],
    );
    return count > 0;
  }
}
