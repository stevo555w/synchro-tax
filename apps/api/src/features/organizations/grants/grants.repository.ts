/**
 * Rôle : Dépôt SQL de la table `access_grants`. Seul point d'accès SQL à
 * `access_grants` depuis l'API.
 *
 * ⚠️ **Idempotence stricte** : index unique partiel
 *    `access_grants_active_key`
 *    `(membership_id, role_id, COALESCE(period_from, '-infinity'),
 *    COALESCE(period_to, 'infinity'))`
 *    WHERE status='active'. Un doublon exact → SQLSTATE 23505 → 409.
 *
 * ⚠️ **Trigger `access_grants_keep_owner`** — refuse la révocation du
 *    dernier `org_owner` actif. Vérifier en amont via
 *    `countActiveOwners` avant `revoke`.
 *
 * ⚠️ **Trigger `access_grants_scope`** — valide que le `role_id`
 *    référencé est compatible avec le scope organization (rôle système
 *    ou custom de l'org). Un rôle `platform` → 23514 CHECK violation.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `access_grants`, `organization_memberships`
 *   (jointure pour `countActiveOwners`), `roles` (jointure pour la
 *   lookup `findActiveRoleInOrg`).
 *
 * À respecter :
 *   - Jamais d'interpolation : `$1`, `$2`, …
 *   - `SELECT` explicite des colonnes.
 *   - Un `UPDATE` ne touche qu'un grant (`WHERE id = $n`).
 *   - `status='revoked'` posé avec `revoked_at` + `revoked_by` ensemble
 *     (CHECK `access_grants_revocation`).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import { Injectable } from '@nestjs/common';

import { decodeCursor, encodeCursor } from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreateAccessGrantDto,
  GrantStatus,
  ListAccessGrantsQuery,
} from './grants.dto';

/**
 * Row typée d'un access grant.
 */
export interface AccessGrantsRow {
  id: string;
  membershipId: string;
  roleId: string;
  status: GrantStatus;
  periodFrom: string | null;
  periodTo: string | null;
  validUntil: Date | null;
  grantedBy: string;
  grantedAt: Date;
  revokedAt: Date | null;
  revokedBy: string | null;
}

export interface PlatformAccessGrantRow extends AccessGrantsRow {
  membership: {
    userId: string;
    userFullName: string | null;
    userEmail: string | null;
    userAvatarUrl: string | null;
  };
  role: {
    id: string;
    code: string;
    label: string;
    scopeKind: 'organization' | 'platform';
    isSystem: boolean;
  };
  grantedByUser: {
    fullName: string | null;
    email: string | null;
    avatarUrl: string | null;
  } | null;
  revokedByUser: {
    fullName: string | null;
    email: string | null;
    avatarUrl: string | null;
  } | null;
}

/**
 * Données persistées pour la création d'un grant : champs métier du DTO
 * d'attribution, complétés des identifiants internes et de la date déjà
 * normalisée par le service.
 */
export type CreateAccessGrantInput = Omit<CreateAccessGrantDto, 'validUntil'> &
  Pick<AccessGrantsRow, 'membershipId' | 'grantedBy' | 'validUntil'>;

/** Colonnes sélectionnées par les SELECT du dépôt. */
const SELECT_COLUMNS = `
  id,
  membership_id     AS "membershipId",
  role_id           AS "roleId",
  status::text      AS status,
  period_from::text AS "periodFrom",
  period_to::text   AS "periodTo",
  valid_until       AS "validUntil",
  granted_by        AS "grantedBy",
  granted_at        AS "grantedAt",
  revoked_at        AS "revokedAt",
  revoked_by        AS "revokedBy"
`;

const PLATFORM_SELECT_COLUMNS = `
  ag.id,
  ag.membership_id AS "membershipId",
  ag.role_id AS "roleId",
  ag.status::text AS status,
  ag.period_from::text AS "periodFrom",
  ag.period_to::text AS "periodTo",
  ag.valid_until AS "validUntil",
  ag.granted_by AS "grantedBy",
  ag.granted_at AS "grantedAt",
  ag.revoked_at AS "revokedAt",
  ag.revoked_by AS "revokedBy",
  jsonb_build_object(
    'userId', member.id,
    'userFullName', member.full_name,
    'userEmail', member.email,
    'userAvatarUrl', member.avatar_url
  ) AS membership,
  jsonb_build_object(
    'id', role.id,
    'code', role.code,
    'label', role.label,
    'scopeKind', role.scope_kind::text,
    'isSystem', role.is_system
  ) AS role,
  CASE WHEN grant_actor.id IS NULL THEN NULL ELSE jsonb_build_object(
    'fullName', grant_actor.full_name,
    'email', grant_actor.email,
    'avatarUrl', grant_actor.avatar_url
  ) END AS "grantedByUser",
  CASE WHEN revoke_actor.id IS NULL THEN NULL ELSE jsonb_build_object(
    'fullName', revoke_actor.full_name,
    'email', revoke_actor.email,
    'avatarUrl', revoke_actor.avatar_url
  ) END AS "revokedByUser"
`;

@Injectable()
export class AccessGrantsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un grant par ID.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<AccessGrantsRow | null> {
    return this.queryOne<AccessGrantsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM access_grants WHERE id = $1`,
      [id],
    );
  }

  /**
   * Vérifie qu'un grant appartient à une organisation via son membership.
   *
   * @param ctx Contexte tenant ou plateforme.
   * @param grantId UUID du grant.
   * @param organizationId UUID organisation attendue.
   * @returns `true` si le JOIN membership→organisation correspond.
   */
  async grantBelongsToOrganization(
    ctx: TenantContext,
    grantId: string,
    organizationId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ belongs: boolean }>(
      ctx,
      `SELECT EXISTS (
         SELECT 1
           FROM access_grants ag
           JOIN organization_memberships om ON om.id = ag.membership_id
          WHERE ag.id = $1
            AND om.organization_id = $2
       ) AS belongs`,
      [grantId, organizationId],
    );
    return row?.belongs === true;
  }

  /**
   * Vérifie qu'un rôle est utilisable par une organisation donnée.
   *
   * Un rôle est valide s'il est :
   *   - **système** (`organization_id IS NULL`, `is_system = TRUE`) —
   *     rôles fournis par seed (org_owner, accountant, etc.)
   *   - **custom** de cette organisation (`organization_id = $organizationId`)
   *
   * ⚠️ Refuse les rôles custom d'une AUTRE organisation (protection
   *    contre l'attribution croisée de rôles entre tenants).
   *
   * @returns `{ id, code, scopeKind }` si valide, `null` sinon
   */
  async findActiveRoleInOrg(
    ctx: TenantContext,
    roleId: string,
    organizationId: string,
  ): Promise<{
    id: string;
    code: string;
    scopeKind: 'organization' | 'platform';
  } | null> {
    return this.queryOne<{
      id: string;
      code: string;
      scopeKind: 'organization' | 'platform';
    }>(
      ctx,
      `SELECT id, code, scope_kind::text AS "scopeKind"
         FROM roles
        WHERE id = $1
          AND (organization_id = $2 OR (organization_id IS NULL AND is_system = TRUE))`,
      [roleId, organizationId],
    );
  }

  /**
   * Liste paginée des grants d'une organisation (optionnellement
   * filtrés par membership et/ou rôle).
   *
   * ⚠️ La RLS d'`access_grants` filtre via `membership_id IN (...)` →
   *    il faut que `ctx.organizationIds` contienne l'org cible.
   *
   * @returns `{ rows, nextCursor }`
   */
  async listByOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListAccessGrantsQuery,
  ): Promise<{ rows: AccessGrantsRow[]; nextCursor: string | null }> {
    const where: string[] = [
      `membership_id IN (
         SELECT id FROM organization_memberships
          WHERE organization_id = $1
       )`,
    ];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.membershipId) {
      where.push(`membership_id = ${addParam(query.membershipId)}`);
    }
    if (query.roleId) {
      where.push(`role_id = ${addParam(query.roleId)}`);
    }
    if (query.status) {
      where.push(`status = ${addParam(query.status)}::grant_status`);
    }
    if (query.memberSearch) {
      const pattern = `%${query.memberSearch.replace(/[%_]/g, '\\$&')}%`;
      const searchParam = addParam(pattern);
      where.push(
        `EXISTS (
           SELECT 1
             FROM organization_memberships search_membership
             JOIN users search_user ON search_user.id = search_membership.user_id
            WHERE search_membership.id = access_grants.membership_id
              AND search_membership.organization_id = $1
              AND (
                search_user.full_name ILIKE ${searchParam} ESCAPE '\\'
                OR search_user.email ILIKE ${searchParam} ESCAPE '\\'
                OR search_membership.user_id::text ILIKE ${searchParam} ESCAPE '\\'
                OR search_membership.id::text ILIKE ${searchParam} ESCAPE '\\'
              )
         )`,
      );
    }

    if (query.cursor) {
      const { createdAt, id } = decodeCursor(query.cursor);
      where.push(
        `(granted_at, id) < (${addParam(createdAt)}, ${addParam(id)})`,
      );
    }

    const limitParam = addParam(query.limit + 1);

    const rows = await this.query<AccessGrantsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM access_grants
        WHERE ${where.join(' AND ')}
        ORDER BY granted_at DESC, id DESC
        LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.grantedAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Liste les grants plateforme et leurs références lisibles avec une seule
   * requête RLS-aware, afin d'éviter les lookups par ligne dans le client.
   */
  async listForPlatform(
    ctx: TenantContext,
    organizationId: string,
    query: ListAccessGrantsQuery,
  ): Promise<{ rows: PlatformAccessGrantRow[]; nextCursor: string | null }> {
    const where: string[] = ['om.organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.membershipId) {
      where.push(`ag.membership_id = ${addParam(query.membershipId)}`);
    }
    if (query.roleId) {
      where.push(`ag.role_id = ${addParam(query.roleId)}`);
    }
    if (query.status) {
      where.push(`ag.status = ${addParam(query.status)}::grant_status`);
    }
    if (query.memberSearch) {
      const pattern = `%${query.memberSearch.replace(/[%_]/g, '\\$&')}%`;
      const searchParam = addParam(pattern);
      where.push(
        `(member.full_name ILIKE ${searchParam} ESCAPE '\\'
          OR member.email ILIKE ${searchParam} ESCAPE '\\'
          OR om.user_id::text ILIKE ${searchParam} ESCAPE '\\'
          OR om.id::text ILIKE ${searchParam} ESCAPE '\\')`,
      );
    }

    if (query.cursor) {
      const { createdAt, id } = decodeCursor(query.cursor);
      where.push(
        `(ag.granted_at, ag.id) < (${addParam(createdAt)}, ${addParam(id)})`,
      );
    }

    const limitParam = addParam(query.limit + 1);
    const rows = await this.query<PlatformAccessGrantRow>(
      ctx,
      `SELECT ${PLATFORM_SELECT_COLUMNS}
         FROM access_grants ag
         JOIN organization_memberships om ON om.id = ag.membership_id
         JOIN users member ON member.id = om.user_id
         JOIN roles role ON role.id = ag.role_id
         LEFT JOIN users grant_actor ON grant_actor.id = ag.granted_by
         LEFT JOIN users revoke_actor ON revoke_actor.id = ag.revoked_by
        WHERE ${where.join(' AND ')}
        ORDER BY ag.granted_at DESC, ag.id DESC
        LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.grantedAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  /** Charge un grant plateforme avec ses références dans une seule lecture. */
  async findForPlatform(
    ctx: TenantContext,
    organizationId: string,
    grantId: string,
  ): Promise<PlatformAccessGrantRow | null> {
    return this.queryOne<PlatformAccessGrantRow>(
      ctx,
      `SELECT ${PLATFORM_SELECT_COLUMNS}
         FROM access_grants ag
         JOIN organization_memberships om ON om.id = ag.membership_id
         JOIN users member ON member.id = om.user_id
         JOIN roles role ON role.id = ag.role_id
         LEFT JOIN users grant_actor ON grant_actor.id = ag.granted_by
         LEFT JOIN users revoke_actor ON revoke_actor.id = ag.revoked_by
        WHERE ag.id = $1
          AND om.organization_id = $2`,
      [grantId, organizationId],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un grant `active` (utilisé par `AcceptInvitationUseCase` staff
   * et par `AccessGrantsService.create`).
   *
   * ⚠️ Contrainte `access_grants_active_key` : doublon exact
   *    `(membership_id, role_id, period)` → SQLSTATE 23505 → 409.
   *
   * @throws Error si INSERT sans RETURNING
   */
  async create(
    ctx: TenantContext,
    input: CreateAccessGrantInput,
  ): Promise<AccessGrantsRow> {
    const row = await this.queryOne<AccessGrantsRow>(
      ctx,
      `INSERT INTO access_grants
         (membership_id, role_id, period_from, period_to, valid_until, granted_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.membershipId,
        input.roleId,
        input.periodFrom ?? null,
        input.periodTo ?? null,
        input.validUntil,
        input.grantedBy,
      ],
    );
    if (!row) {
      throw new Error('access_grants: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Révoque un grant actif (idempotent).
   *
   * ⚠️ Trigger `access_grants_keep_owner` refuse la révocation du
   *    dernier `org_owner` actif → 23514 → 409.
   *
   * @returns La row révoquée, ou `null` si introuvable ou déjà révoquée
   */
  async revoke(
    ctx: TenantContext,
    id: string,
    revokedBy: string,
  ): Promise<AccessGrantsRow | null> {
    return this.queryOne<AccessGrantsRow>(
      ctx,
      `UPDATE access_grants
          SET status = 'revoked'::grant_status,
              revoked_at = now(),
              revoked_by = $1
        WHERE id = $2
          AND status = 'active'::grant_status
        RETURNING ${SELECT_COLUMNS}`,
      [revokedBy, id],
    );
  }
}
