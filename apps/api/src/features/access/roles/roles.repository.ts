/**
 * Rôle : Dépôt SQL de la table `roles`. Seul point d'accès à la table
 * depuis l'API. Toutes les requêtes passent par `TenantContextRunner`
 * (RLS appliquée par la base).
 *
 * ⚠️ **Colonne `organization_id` nullable** — la table mélange deux
 *    natures de rôles :
 *      - **Système** : `is_system = TRUE`, `organization_id = NULL` —
 *        modèles GUC disponibles pour toutes les organisations
 *        (`org_owner`, `org_admin`, …, `platform_admin`, …).
 *      - **Custom** : `is_system = FALSE`, `organization_id` non null —
 *        propres à une organisation.
 *    Le RLS de `roles` filtre les lectures custom par organisation, mais
 *    laisse passer les rôles système (orgId = NULL) pour tout utilisateur
 *    authentifié. La migration `0034_scoped_role_management` réserve la
 *    gestion des rôles système à `platform.manage_users` et celle des rôles
 *    personnalisés à `members.manage` dans leur organisation propriétaire.
 *    Aucun rôle système ne peut être supprimé.
 *
 * ⚠️ **PK = `id` (UUID)** — contrairement à `countries` / `currencies`
 *    / `permissions` (PK = `code`). Un même `code` peut exister pour
 *    plusieurs organisations (rôles custom), mais un code système est
 *    unique globalement. C'est garanti par l'index partiel
 *    `roles_code_key : (code, COALESCE(organization_id, '000…'))`.
 *
 * ⚠️ **Contraintes DB enforce-side** :
 *      - `roles_custom_needs_organization` :
 *        `is_system = TRUE OR organization_id IS NOT NULL`
 *      - `roles_platform_has_no_organization` :
 *        `scope_kind = 'organization' OR organization_id IS NULL`
 *    Le repo ne fait PAS de pré-check — la DB rejette avec SQLSTATE
 *    23514 → 409 via le filtre global. Zod valide en amont les cas
 *    standards (voir `CreateRoleSchema`).
 *
 * ⚠️ **Champs immuables** : `code`, `scope_kind`, `organization_id`,
 *    `is_system` — l'`UpdateRoleDto` n'expose QUE `label`, même pour un
 *    rôle système. Modifier ces champs casserait les FK (`access_grants`,
 *    `invitations`, `platform_role_assignments`) et la sémantique de
 *    `v_user_effective_permissions`.
 *
 * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — curseur
 *    opaque base64url (via `buildCursorClause` / `encodeCursor`),
 *    comme `users.repository.ts`. La clé composite `(createdAt, id)`
 *    garantit la stabilité même si plusieurs rôles partagent le même
 *    timestamp de création (seed massif).
 *
 * ⚠️ **`delete()` = hard DELETE** — la suppression est bloquée par FK
 *    si le rôle est référencé :
 *      - `access_grants.role_id` (NO ACTION) → SQLSTATE 23503 → 409
 *      - `invitations.role_id` (NO ACTION) → SQLSTATE 23503 → 409
 *      - `platform_role_assignments.role_id` (NO ACTION) → 23503 → 409
 *    En revanche, `role_permissions.role_id` (CASCADE) supprime
 *    automatiquement les assignments de permissions du rôle — côté
 *    service, on peut décider de ce comportement (défaut : CASCADE,
 *    c'est l'effet PostgreSQL attendu).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`, `encodeCursor`)
 *   - `./roles.dto.ts` (`ListRolesQuery`, `CreateRoleDto`, `UpdateRoleDto`, `RoleScopeKind`)
 *
 * Ressources DB touchées : `roles`.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `001_reference_data` (seed — 9 rôles système)
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { CreateRoleDto, ListRolesQuery, UpdateRoleDto } from './roles.dto';
import { RoleScopeKind } from '../permissions/permissions.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `roles` — projection exacte des colonnes métier
 * (camelCase). Aucun champ sensible.
 */
export interface RolesRow {
  /** UUID PK (server-generated). */
  id: string;
  /** Code unique (snake_case). */
  code: string;
  /** Libellé lisible. */
  label: string;
  /** `organization` ou `platform`. */
  scopeKind: RoleScopeKind;
  /** UUID de l'org propriétaire (rôle custom) ou `null` (rôle système). */
  organizationId: string | null;
  /** `true` = modèle GUC immuable, `false` = custom créé par un admin. */
  isSystem: boolean;
  createdAt: Date;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  id,
  code,
  label,
  scope_kind       AS "scopeKind",
  organization_id  AS "organizationId",
  is_system        AS "isSystem",
  created_at       AS "createdAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `roles`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class RolesRepository extends SqlRepository {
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
   * Cherche un rôle par son UUID (PK).
   *
   * @param ctx Contexte tenant (RLS)
   * @param id  UUID du rôle
   * @returns La ligne, ou `null`
   */
  async findById(ctx: TenantContext, id: string): Promise<RolesRow | null> {
    return this.queryOne<RolesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM roles WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche un rôle par son `code` dans un contexte donné.
   *
   * **Deux modes** :
   *   - `organizationId` absent ou `null` → cherche le **rôle système**
   *     correspondant au code (`WHERE organization_id IS NULL`). C'est
   *     le mode utilisé par les lookups cross-feature :
   *     `CreateOrganizationUseCase` → `findByCode('org_owner')`,
   *     `InviteMemberUseCase` → résolution de rôle standard.
   *   - `organizationId` fourni → cherche un **rôle custom** propre à
   *     cette organisation (`WHERE organization_id = $2`).
   *
   * ⚠️ **`org_owner` avec un `organizationId` non null ne matche PAS**
   *    — le code `org_owner` n'existe qu'en système (orgId = NULL), pas
   *    en custom. La query retourne `null` — c'est le comportement
   *    attendu (on ne peut pas créer un rôle custom « org_owner » pour
   *    une org, la collision d'index `roles_code_key` l'interdit).
   *
   * @param ctx            Contexte tenant
   * @param code           Code du rôle (`[a-z_]+`)
   * @param organizationId UUID de l'org (rôle custom) ou `null` /
   *                       `undefined` (rôle système)
   * @returns La ligne, ou `null`
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
    organizationId?: string | null,
  ): Promise<RolesRow | null> {
    if (organizationId === undefined || organizationId === null) {
      // Rôle système (organization_id IS NULL).
      return this.queryOne<RolesRow>(
        ctx,
        `SELECT ${SELECT_COLUMNS}
           FROM roles
          WHERE code = $1
            AND organization_id IS NULL
          LIMIT 1`,
        [code],
      );
    }
    // Rôle custom (organization_id = UUID).
    return this.queryOne<RolesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM roles
        WHERE code = $1
          AND organization_id = $2
        LIMIT 1`,
      [code, organizationId],
    );
  }

  /**
   * Liste paginée avec filtres (admin ou consultation catalogue).
   *
   * Tri : `created_at DESC, id DESC` — clé composite stable. Le curseur
   * encode `{createdAt, id}` en base64url (via `encodeCursor`).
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
    query: ListRolesQuery,
  ): Promise<{ rows: RolesRow[]; nextCursor: string | null }> {
    return this.listPage(query, (sql, params) =>
      this.query<RolesRow>(ctx, sql, params),
    );
  }

  /**
   * Liste les rôles personnalisés d'une organisation pour un appel
   * plateforme. Les critères de portée sont imposés ici afin qu'aucun
   * paramètre de requête ne puisse élargir la lecture système.
   */
  async listForPlatform(
    ctx: TenantContext,
    organizationId: string,
    query: ListRolesQuery,
  ): Promise<{ rows: RolesRow[]; nextCursor: string | null }> {
    return this.listPage(
      {
        ...query,
        scopeKind: 'organization',
        organizationId,
        isSystem: false,
      },
      (sql, params) => this.query<RolesRow>(ctx, sql, params),
    );
  }

  private async listPage(
    query: ListRolesQuery,
    execute: (sql: string, params: unknown[]) => Promise<RolesRow[]>,
  ): Promise<{ rows: RolesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.scopeKind) {
      where.push(`scope_kind = ${addParam(query.scopeKind)}::role_scope_kind`);
    }
    if (query.organizationId) {
      where.push(`organization_id = ${addParam(query.organizationId)}`);
    }
    if (query.isSystem !== undefined) {
      where.push(`is_system = ${addParam(query.isSystem)}`);
    }
    if (query.q) {
      // Escape `%` et `_` pour éviter le pattern injection ILIKE.
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(code ILIKE ${p} ESCAPE '\\' OR label ILIKE ${p} ESCAPE '\\')`,
      );
    }

    // Pagination keyset (created_at, id) DESC
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await execute(
      `SELECT ${SELECT_COLUMNS}
         FROM roles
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

  /**
   * Liste **tous les rôles système** (`is_system = TRUE`), triés par
   * `code ASC`.
   *
   * Pas de pagination — 9 rôles seedés par défaut, jamais plus de
   * quelques dizaines même après ajout de builtins custom par un
   * platform admin.
   *
   * ⚠️ **Utilisé par** :
   *    - `GET /v1/access/roles/system` (frontend qui affiche le
   *      catalogue des rôles disponibles pour toutes les orgs)
   *    - `CreateOrganizationUseCase` (résolution de `org_owner` — mais
   *      celui-ci utilise `findByCode` pour cibler précisément)
   *
   * @param ctx Contexte tenant
   * @returns Tableau de rows (les 9 rôles système, ou plus si des
   *          builtins ont été ajoutés via l'API)
   */
  async listSystem(ctx: TenantContext): Promise<RolesRow[]> {
    return this.query<RolesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM roles
        WHERE is_system = TRUE
        ORDER BY code ASC`,
      [],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau rôle (système ou custom).
   *
   * ⚠️ **RLS** : policy `roles_write` (voir migration) — seul un admin
   *    plateforme (INSERT système) ou un admin d'organisation (INSERT
   *    custom de sa propre org) peut créer. Un appel non autorisé
   *    échoue avec 42501 → 403 via le filtre.
   *
   * ⚠️ **Conflit de code** : la violation de l'index partiel
   *    `roles_code_key` (collision sur `(code, COALESCE(orgId, '000…'))`)
   *    remonte SQLSTATE 23505 → **409** via le filtre global. Exemples :
   *      - `(code='org_owner', orgId=NULL)` → 409 (rôle système existant)
   *      - `(code='billing_viewer', orgId=A)` → 409 si A a déjà un rôle
   *        de ce code
   *      - `(code='billing_viewer', orgId=B)` → **OK** (org B différente)
   *
   * ⚠️ **CHECK violations** :
   *      - `roles_custom_needs_organization` (isSystem=false sans orgId)
   *        → SQLSTATE 23514 → 409
   *      - `roles_platform_has_no_organization` (scope=platform avec
   *        orgId) → SQLSTATE 23514 → 409
   *    Le `.superRefine()` de `CreateRoleSchema` rejette ces deux cas
   *    en 400 AVANT la DB (message plus lisible).
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreateRoleSchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(ctx: TenantContext, input: CreateRoleDto): Promise<RolesRow> {
    const row = await this.queryOne<RolesRow>(
      ctx,
      `INSERT INTO roles (
         code, label, scope_kind, organization_id, is_system
       ) VALUES ($1, $2, $3::role_scope_kind, $4, $5)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.code,
        input.label,
        input.scopeKind,
        input.organizationId ?? null,
        input.isSystem,
      ],
    );
    if (!row) throw new Error('roles: INSERT sans RETURNING');
    return row;
  }

  /**
   * Met à jour partiellement un rôle (patch).
   *
   * ⚠️ **Seul `label` est modifiable** — `code`, `scope_kind`,
   *    `organization_id`, `is_system` sont immuables. Exclus du
   *    `UpdateRoleDto` par construction.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile (sémantique PATCH
   *    idempotente).
   *
   * ⚠️ **Rôles système** : leur libellé est modifiable comme celui d'un
   *    rôle personnalisé. Seul `label` est pris du DTO; l'identité et les
   *    références du rôle ne sont jamais modifiées.
   *
   * @param ctx  Contexte tenant
   * @param id   UUID du rôle à modifier
   * @param dto  Champs à modifier (validés par `UpdateRoleSchema`)
   * @returns La ligne mise à jour, ou `null` si introuvable
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateRoleDto,
  ): Promise<RolesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.label !== undefined) {
      sets.push(`label = ${addParam(dto.label)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<RolesRow>(
      ctx,
      `UPDATE roles
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement un rôle (hard DELETE).
   *
   * ⚠️ **CASCADE sur `role_permissions`** — les assignments de
   *    permissions du rôle sont supprimés automatiquement (FK
   *    `role_permissions_role_id_fkey` ON DELETE CASCADE). C'est
   *    volontaire : le rôle disparaît, ses permissions avec lui.
   *
   * ⚠️ **FK bloquante sur `access_grants`, `invitations`,
   *    `platform_role_assignments`** — si le rôle est assigné à un
   *    membre (`access_grants.role_id`), mentionné dans une invitation
   *    non acceptée (`invitations.role_id`), ou attribué en tant que
   *    rôle plateforme (`platform_role_assignments.role_id`), le
   *    DELETE échoue avec SQLSTATE 23503 → **409 Conflict** via le
   *    filtre global. Aucune alternative (pas de soft-disable sur
   *    cette table).
   *
   * ⚠️ **Rôles système** : le repo ne vérifie pas leur nature; le service
   *    refuse leur suppression avant d'appeler le dépôt.
   *
   * ⚠️ **RLS** : policy `roles_write`.
   *
   * @param ctx Contexte tenant
   * @param id  UUID du rôle
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const count = await this.execute(ctx, `DELETE FROM roles WHERE id = $1`, [
      id,
    ]);
    return count > 0;
  }
}
