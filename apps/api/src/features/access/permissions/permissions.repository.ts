/**
 * Rôle : Dépôt SQL de la table `permissions`. Seul point d'accès à la
 * table depuis l'API. Toutes les requêtes passent par
 * `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table globale** — pas d'`organization_id`. La RLS de
 *    `permissions` autorise :
 *      - SELECT à tout utilisateur authentifié (catalogue public aux
 *        clients — nécessaire pour construire l'UI de gestion des rôles)
 *      - INSERT/UPDATE/DELETE **uniquement aux admins plateforme**
 *        (policy `permissions_platform_admin_write` — voir migration
 *        `0011_row_level_security`).
 *    `ctx.organizationIds` n'est pas utilisé par les policies mais reste
 *    passé au `TenantContextRunner` (contrat uniforme).
 *
 * ⚠️ **PK = `code` (string, snake_case, format `domaine.verbe`)** — pas
 *    d'UUID. Les méthodes `findByCode` / `update` / `delete` prennent
 *    `code` en argument. Le path param du contrôleur est `:code`.
 *
 * ⚠️ **Pas de `created_at`, pas de `updated_at`, pas de `row_version`**
 *    — la table est un catalogue pur (voir dictionnaire de données).
 *    Pas de verrou optimiste : writes concurrents suivent la sémantique
 *    PostgreSQL standard (dernier write gagne) — acceptable car les
 *    mutations sont rares (ajout de permissions à l'ajout d'une feature).
 *
 * ⚠️ **`scope_kind` immuable** — l'`UpdatePermissionDto` n'expose que
 *    `description`. Changer le scope d'une permission existante
 *    casserait `v_user_effective_permissions` et les rôles qui la
 *    portent (`role_permissions`).
 *
 * ⚠️ **Pagination keyset `code ASC`** — le curseur est simplement le
 *    dernier `code` de la page précédente (string `domaine.verbe`, pas
 *    d'encodage). `WHERE code > $cursor`.
 *
 * ⚠️ **`delete()` = hard DELETE** — bloque sur FK
 *    `role_permissions.permission_code` (ON DELETE NO ACTION) si la
 *    permission est assignée à au moins un rôle. SQLSTATE 23503 → 409
 *    via le filtre global. Aucune alternative (pas de soft-disable).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./permissions.dto.ts` (`ListPermissionsQuery`, `CreatePermissionDto`, `UpdatePermissionDto`, `RoleScopeKind`)
 *
 * Ressources DB touchées : `permissions`.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `001_reference_data` (seed — 36 codes)
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreatePermissionDto,
  ListPermissionsQuery,
  RoleScopeKind,
  UpdatePermissionDto,
} from './permissions.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `permissions` — projection exacte des colonnes
 * métier (camelCase). Aucun champ sensible.
 */
export interface PermissionsRow {
  /** Code unique (PK, format `domaine.verbe`). */
  code: string;
  /** Portée : `organization` ou `platform`. Immuable. */
  scopeKind: RoleScopeKind;
  /** Description lisible (seul champ modifiable). */
  description: string;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  code,
  scope_kind   AS "scopeKind",
  description
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `permissions`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class PermissionsRepository extends SqlRepository {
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
   * Cherche une permission par son code (PK).
   *
   * @param ctx  Contexte tenant (RLS)
   * @param code Code `domaine.verbe` (ex. `organization.read`)
   * @returns La ligne, ou `null`
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
  ): Promise<PermissionsRow | null> {
    return this.queryOne<PermissionsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM permissions WHERE code = $1`,
      [code],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `code ASC` — curseur keyset = dernier `code` de la page
   * précédente (`WHERE code > $cursor`). Le curseur est directement le
   * code, jamais encodé.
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
    query: ListPermissionsQuery,
  ): Promise<{ rows: PermissionsRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.scopeKind) {
      where.push(`scope_kind = ${addParam(query.scopeKind)}::role_scope_kind`);
    }
    if (query.q) {
      // Escape `%` et `_` pour éviter le pattern injection ILIKE.
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(code ILIKE ${p} ESCAPE '\\' OR description ILIKE ${p} ESCAPE '\\')`,
      );
    }
    // Curseur keyset : WHERE code > $cursor
    if (query.cursor) {
      where.push(`code > ${addParam(query.cursor)}`);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<PermissionsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM permissions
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
   * Liste **toutes** les permissions (pas de pagination), triées par
   * `code ASC`.
   *
   * Utilisé par :
   *   - `GET /v1/access/permissions/catalog` (frontend qui hydrate l'UI
   *     de gestion des rôles — pas de pagination nécessaire car le
   *     catalogue fait < 100 lignes)
   *   - `ResolvePermissionsUseCase` et `PermissionsGuard` (hydratation
   *     du `Set<string>` des codes valides)
   *
   * ⚠️ **Aucune limite** — la table est un catalogue contrôlé par les
   *    admins plateforme. Si le volume dépasse 500 lignes, revoir la
   *    stratégie (cache Redis, pagination côté frontend).
   *
   * @param ctx Contexte tenant
   * @returns Tableau de rows (vide si aucune permission)
   */
  async listAll(ctx: TenantContext): Promise<PermissionsRow[]> {
    return this.query<PermissionsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM permissions
        ORDER BY code ASC`,
      [],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle permission.
   *
   * ⚠️ **RLS** : seule une policy admin plateforme autorise l'INSERT.
   *    Un appel non-admin échoue avec `42501 insufficient_privilege` →
   *    403 via le filtre.
   *
   * ⚠️ **Conflit `code`** : si le code existe déjà, SQLSTATE 23505 →
   *    **409** via le filtre global.
   *
   * ⚠️ **Convention `platform.*` → `scope_kind='platform'`** — vérifiée
   *    par le `.refine()` de `CreatePermissionSchema` côté Zod. La DB
   *    ne l'impose PAS (pas de CHECK) — le repo ne fait pas de
   *    pré-check non plus (défense en profondeur : Zod à l'entrée,
   *    DB en dernier recours).
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreatePermissionSchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    input: CreatePermissionDto,
  ): Promise<PermissionsRow> {
    const row = await this.queryOne<PermissionsRow>(
      ctx,
      `INSERT INTO permissions (code, scope_kind, description)
       VALUES ($1, $2::role_scope_kind, $3)
       RETURNING ${SELECT_COLUMNS}`,
      [input.code, input.scopeKind, input.description],
    );
    if (!row) throw new Error('permissions: INSERT sans RETURNING');
    return row;
  }

  /**
   * Met à jour partiellement une permission (patch).
   *
   * ⚠️ **Seul `description` est modifiable** — `code` (PK) et
   *    `scope_kind` (sémantique FK) sont immuables. Exclus du
   *    `UpdatePermissionDto` par construction.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile (sémantique PATCH
   *    idempotente).
   *
   * ⚠️ **RLS** : policy admin plateforme (même contrainte que
   *    `create`).
   *
   * @param ctx  Contexte tenant
   * @param code Code de la permission à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdatePermissionSchema`)
   * @returns La ligne mise à jour, ou `null` si introuvable
   */
  async update(
    ctx: TenantContext,
    code: string,
    dto: UpdatePermissionDto,
  ): Promise<PermissionsRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.description !== undefined) {
      sets.push(`description = ${addParam(dto.description)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findByCode(ctx, code);
    }

    const codeParam = addParam(code);

    return this.queryOne<PermissionsRow>(
      ctx,
      `UPDATE permissions
          SET ${sets.join(', ')}
        WHERE code = ${codeParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement une permission (hard DELETE).
   *
   * ⚠️ **FK bloquante** : si la permission est assignée à au moins un
   *    rôle (`role_permissions.permission_code`), le DELETE échoue
   *    avec SQLSTATE 23503 → **409 Conflict** via le filtre global.
   *    Aucune alternative (pas de soft-disable sur cette table) — il
   *    faut d'abord retirer la permission de tous les rôles qui la
   *    portent via `PUT /v1/access/roles/:id/permissions` (bulk set).
   *
   * ⚠️ **RLS** : policy admin plateforme.
   *
   * @param ctx  Contexte tenant
   * @param code Code de la permission (PK)
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, code: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM permissions WHERE code = $1`,
      [code],
    );
    return count > 0;
  }
}
