/**
 * Rôle : Dépôt SQL de la table `tax_centres` (feature reference). Seul
 * point d'accès à la table depuis l'API. Toutes les requêtes passent
 * par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table globale** — pas d'`organization_id`. La RLS de
 *    `tax_centres` autorise :
 *      - SELECT à tout utilisateur authentifié (référentiel public)
 *      - INSERT/UPDATE/DELETE **uniquement aux admins plateforme**
 *        (policy `tax_centres_platform_admin_write` — voir migration).
 *    `ctx.organizationIds` n'est pas utilisé par les policies mais
 *    reste passé au `TenantContextRunner` (contrat uniforme).
 *
 * ⚠️ **PK = `id` (UUID)** — comme `tax_authorities`. Le `code` est
 *    **unique par administration** (composite `(authority_id, code)`)
 *    mais **PAS unique global** — deux administrations peuvent avoir
 *    un centre de même code. Le `findByAuthorityAndCode` exploite
 *    cette unicité composite pour les lookups (seed scripts, tests).
 *
 * ⚠️ **Champs immuables** : `authority_id` (FK composite vers
 *    `organization_authorities.centre_id`) et `code` (stable technical code,
 *    référencé par les seed scripts). Exclus de
 *    `UpdateTaxCentreDto` par construction.
 *
 * ⚠️ **Pas de `created_at`** — cette table n'a NI `created_at` NI
 *    `updated_at` (contrairement à `tax_authorities`). `list()` garde un
 *    plafond de sécurité (`limit`, défaut 200, max 500), car le code
 *    n'est pas unique globalement. `findByAuthority()` est paginé sur
 *    `code ASC`, unique au sein de l'administration.
 *
 * ⚠️ **`delete()` = hard DELETE** — peut échouer sur FK
 *    `ON DELETE NO ACTION` (`organization_authorities.centre_id` — composite
 *    `(centre_id, authority_id)`). Le filtre global traduit
 *    SQLSTATE 23503 en **409 Conflict**. Pour "retirer" un centre
 *    d'usage, préférer `update({ isActive: false })` (soft-disable).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./tax-centres.dto.ts` (`ListTaxCentresQuery`, `CreateTaxCentreDto`, `UpdateTaxCentreDto`)
 *
 * Ressources DB touchées : `tax_centres`.
 *
 * Migrations d'origine : `0004_reference_data`, `0011_row_level_security`,
 * `0057_organization_authorites`
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateTaxCentreDto,
  FindTaxCentresByAuthorityQuery,
  ListTaxCentresQuery,
  UpdateTaxCentreDto,
} from './tax-centres.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `tax_centres` — projection exacte des
 * colonnes métier (camelCase). Aucun champ sensible (la `city` est
 * classée Personnelle par le dictionnaire, mais elle est publique
 * dans ce référentiel — elle représente le siège du centre fiscal,
 * pas une adresse personnelle).
 */
export interface TaxCentresRow {
  /** UUID PK (server-generated). */
  id: string;
  /** UUID de l'administration fiscale parente. */
  authorityId: string;
  /** Code technique (unique par administration, snake_case). */
  code: string;
  name: string;
  category: string | null;
  city: string | null;
  isActive: boolean;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  id,
  authority_id     AS "authorityId",
  code,
  name,
  category,
  city,
  is_active        AS "isActive"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `tax_centres`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class TaxCentresRepository extends SqlRepository {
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
   * Cherche un centre fiscal par son UUID (PK).
   *
   * @param ctx Contexte tenant (RLS)
   * @param id  UUID du centre
   * @returns La ligne, ou `null`
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<TaxCentresRow | null> {
    return this.queryOne<TaxCentresRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM tax_centres WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche un centre fiscal par son couple unique
   * `(authority_id, code)`.
   *
   * Utilisé par les seed scripts (résolution `authority_code + centre_code`
   * → centre_id), par les validateurs de rattachement fiscal, et par
   * les tests d'intégration.
   *
   * @param ctx         Contexte tenant (RLS)
   * @param authorityId UUID de l'administration parente
   * @param code        Code technique du centre (ex. `cge_douala`)
   * @returns La ligne, ou `null`
   */
  async findByAuthorityAndCode(
    ctx: TenantContext,
    authorityId: string,
    code: string,
  ): Promise<TaxCentresRow | null> {
    return this.queryOne<TaxCentresRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_centres
        WHERE authority_id = $1
          AND code = $2`,
      [authorityId, code],
    );
  }

  /**
   * Liste les centres d'une administration fiscale donnée, triés et
   * paginés par `code ASC`. Le code est unique au sein d'une
   * administration et sert donc de curseur keyset.
   *
   * @param ctx         Contexte tenant
   * @param authorityId UUID de l'administration parente
   * @returns Lignes de la page et code de reprise (null en fin de liste)
   */
  async findByAuthority(
    ctx: TenantContext,
    authorityId: string,
    query: FindTaxCentresByAuthorityQuery,
  ): Promise<{ rows: TaxCentresRow[]; nextCursor: string | null }> {
    const where = ['authority_id = $1'];
    const params: unknown[] = [authorityId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.q) {
      const escaped = query.q.replace(/[\\%_]/g, '\\$&');
      const pattern = addParam(`%${escaped}%`);
      where.push(
        `(code ILIKE ${pattern} ESCAPE '\\'` +
          ` OR name ILIKE ${pattern} ESCAPE '\\'` +
          ` OR category ILIKE ${pattern} ESCAPE '\\'` +
          ` OR city ILIKE ${pattern} ESCAPE '\\')`,
      );
    }
    if (query.cursor) {
      where.push(`code > ${addParam(query.cursor)}`);
    }

    const limitParam = addParam(query.limit + 1);
    const rows = await this.query<TaxCentresRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_centres
        WHERE ${where.join(' AND ')}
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
   * Liste plafonnée avec filtres.
   *
   * ⚠️ **Pas de pagination keyset globale** — cette table n'a pas de
   *    `created_at` (contrairement à `tax_authorities`). Le `limit`
   *    (défaut 200, max 500) borne la requête pour éviter des retours
   *    accidentellement énormes. Le tri est `code ASC, authority_id ASC`
   *    (déterministe, stable).
   *
   *    Pour une liste paginée, utiliser `findByAuthority()`, qui s'appuie
   *    sur le code unique dans le périmètre d'une administration.
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + limite (validés par Zod côté controller)
   * @returns Tableau de rows (au plus `query.limit` éléments)
   */
  async list(
    ctx: TenantContext,
    query: ListTaxCentresQuery,
  ): Promise<TaxCentresRow[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.authorityId) {
      where.push(`authority_id = ${addParam(query.authorityId)}`);
    }
    if (query.isActive !== undefined) {
      where.push(`is_active = ${addParam(query.isActive)}`);
    }

    const limitParam = addParam(query.limit);
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    return this.query<TaxCentresRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_centres
         ${whereSql}
         ORDER BY code ASC, authority_id ASC
         LIMIT ${limitParam}`,
      params,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau centre fiscal.
   *
   * ⚠️ **RLS** : seule une policy admin plateforme autorise l'INSERT
   *    (voir migration `0011_row_level_security`). Un appel non-admin
   *    échoue avec `42501 insufficient_privilege` → 403 via le filtre.
   *
   * ⚠️ **Conflits DB** :
   *    - `(authority_id, code)` déjà existant → SQLSTATE 23505 →
   *      **409** via le filtre global
   *    - `authority_id` inexistant dans `tax_authorities` → SQLSTATE
   *      23503 → **400/409** via le filtre global
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreateTaxCentreSchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    input: CreateTaxCentreDto,
  ): Promise<TaxCentresRow> {
    const row = await this.queryOne<TaxCentresRow>(
      ctx,
      `INSERT INTO tax_centres (
         authority_id, code, name, category, city, is_active
       ) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.authorityId,
        input.code,
        input.name,
        input.category ?? null,
        input.city ?? null,
        input.isActive,
      ],
    );
    if (!row) throw new Error('tax_centres: INSERT sans RETURNING');
    return row;
  }

  /**
   * Met à jour partiellement un centre fiscal (patch).
   *
   * Chaque champ fourni devient un `SET` explicite. Aucun champ non
   * listé n'est modifié. `authority_id` et `code` sont **immuables** —
   * exclus du `UpdateTaxCentreDto` par construction.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile. C'est cohérent avec la
   *    sémantique PATCH (idempotent).
   *
   * ⚠️ **RLS** : policy admin plateforme (même contrainte que `create`).
   *
   * @param ctx  Contexte tenant
   * @param id   UUID du centre à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdateTaxCentreSchema`)
   * @returns La ligne mise à jour, ou `null` si introuvable
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateTaxCentreDto,
  ): Promise<TaxCentresRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.name !== undefined) sets.push(`name = ${addParam(dto.name)}`);
    if (dto.category !== undefined) {
      sets.push(`category = ${addParam(dto.category)}`);
    }
    if (dto.city !== undefined) {
      sets.push(`city = ${addParam(dto.city)}`);
    }
    if (dto.isActive !== undefined) {
      sets.push(`is_active = ${addParam(dto.isActive)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<TaxCentresRow>(
      ctx,
      `UPDATE tax_centres
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement un centre fiscal (hard DELETE).
   *
   * ⚠️ **FK bloquante** : si le centre est référencé par une
   *    rattachement (`organization_authorities.centre_id` — composite
   *    `(centre_id, authority_id)`), le DELETE échoue avec
   *    SQLSTATE 23503 → **409 Conflict** via le filtre global. Pour
   *    "retirer" un centre d'usage, préférer
   *    `update({ isActive: false })`.
   *
   * ⚠️ **RLS** : policy admin plateforme.
   *
   * @param ctx Contexte tenant
   * @param id  UUID du centre (PK)
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM tax_centres WHERE id = $1`,
      [id],
    );
    return count > 0;
  }
}
