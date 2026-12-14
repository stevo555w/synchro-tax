/**
 * Rôle : Dépôt SQL de la table `organization_memberships` (feature
 * organizations). Seul point d'accès à la table depuis l'API.
 *
 * ⚠️ **Table org-scoped** — la RLS filtre par
 *    `organization_id = ANY(app_organization_ids())`. Le
 *    `TenantContextRunner` positionne les deux variables de session
 *    nécessaires.
 *
 * ⚠️ **Unicité `(organization_id, user_id)`** — contrainte
 *    `organization_memberships_organization_id_user_id_key` (0003).
 *    Un `create` sur un couple existant → SQLSTATE 23505 → 409.
 *
 * ⚠️ **Trigger `organization_memberships_keep_owner`** — refuse la
 *    révocation du dernier `org_owner` actif. Le service doit
 *    pré-vérifier via `countActiveOwners` pour retourner un message
 *    d'erreur clair AVANT l'UPDATE.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `organization_memberships`.
 *
 * À respecter :
 *   - Jamais d'interpolation : `$1`, `$2`, … — protection SQL + RLS.
 *   - `SELECT` explicite des colonnes.
 *   - Un `UPDATE` ne touche qu'un membership (`WHERE id = $n`).
 *   - `status='revoked'` posé avec `revoked_at` + `revoked_by` ensemble
 *     (CHECK `organization_memberships_revocation`).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { ListMembershipsQuery, MembershipStatus } from './memberships.dto';
import type { PlatformListOrganizationMembershipsQuery } from '../platform.dto';

/**
 * Row typée d'un membership.
 */
export interface OrganizationMembershipsRow {
  id: string;
  organizationId: string;
  userId: string;
  status: MembershipStatus;
  joinedAt: Date;
  revokedAt: Date | null;
  revokedBy: string | null;
  createdAt: Date;
}

export interface PlatformMembershipRoleRow {
  roleCode: string;
  roleLabel: string;
}

export interface PlatformMembershipRow extends OrganizationMembershipsRow {
  organizationName: string;
  organizationSecondaryName: string | null;
  organizationLogoUrl: string | null;
  organizationRoles: PlatformMembershipRoleRow[];
  userFullName: string | null;
  userAvatarUrl: string | null;
  userEmail: string | null;
  revokerFullName: string | null;
  revokerAvatarUrl: string | null;
}

/** Colonnes sélectionnées par les SELECT du dépôt. */
const SELECT_COLUMNS = `
  id,
  organization_id    AS "organizationId",
  user_id            AS "userId",
  status::text       AS status,
  joined_at          AS "joinedAt",
  revoked_at         AS "revokedAt",
  revoked_by         AS "revokedBy",
  created_at         AS "createdAt"
`;

const ORGANIZATION_ROLES_SELECT = `
  COALESCE((
    SELECT jsonb_agg(
             jsonb_build_object(
               'roleCode', active_roles.code,
               'roleLabel', active_roles.label
             )
             ORDER BY active_roles.label, active_roles.code
           )
      FROM (
        SELECT DISTINCT r.code, r.label
          FROM access_grants ag
          JOIN roles r ON r.id = ag.role_id
         WHERE ag.membership_id = membership_page.id
           AND membership_page.status = 'active'
           AND ag.status = 'active'
           AND (ag.valid_until IS NULL OR ag.valid_until > now())
           AND (ag.period_from IS NULL OR ag.period_from <= CURRENT_DATE)
           AND (ag.period_to IS NULL OR ag.period_to >= CURRENT_DATE)
           AND r.scope_kind = 'organization'
           AND (
             r.organization_id = membership_page."organizationId"
             OR (r.organization_id IS NULL AND r.is_system)
           )
      ) AS active_roles
  ), '[]'::jsonb) AS "organizationRoles"
`;

@Injectable()
export class OrganizationMembershipsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un membership par ID (RLS normale).
   *
   * @returns La row, ou `null` si introuvable ou hors périmètre org
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<OrganizationMembershipsRow | null> {
    return this.queryOne<OrganizationMembershipsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_memberships
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Charge un membership pour l'audit plateforme.
   *
   * @param id UUID du membership.
   * @returns Membership enrichi du nom lisible de l'organisation, ou `null`.
   * @remarks Lookup système suivi d'une vérification explicite du cross-tenant
   * dans `MembershipsService`.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformMembershipRow | null> {
    return this.queryOne<PlatformMembershipRow>(
      ctx,
      `WITH membership_page AS (
         SELECT ${SELECT_COLUMNS}
           FROM organization_memberships
          WHERE id = $1
       )
       SELECT membership_page.*,
              COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS "organizationName",
              NULLIF(
                o.legal_name,
                COALESCE(NULLIF(o.trade_name, ''), o.legal_name)
              ) AS "organizationSecondaryName",
              o.logo_url AS "organizationLogoUrl",
              ${ORGANIZATION_ROLES_SELECT},
              u.full_name AS "userFullName",
              u.avatar_url AS "userAvatarUrl",
              u.email AS "userEmail",
              ru.full_name AS "revokerFullName",
              ru.avatar_url AS "revokerAvatarUrl"
         FROM membership_page
         JOIN organizations o ON o.id = membership_page."organizationId"
         LEFT JOIN users u ON u.id = membership_page."userId"
         LEFT JOIN users ru ON ru.id = membership_page."revokedBy"`,
      [id],
    );
  }

  /**
   * Cherche l'appartenance active d'un utilisateur dans une organisation.
   *
   * Utilisé par :
   *   - `LoginByOrgUseCase` (flag `isStaff`)
   *   - `AcceptInvitationUseCase` (anti-doublon staff)
   *   - `RegisterForOrgUseCase` (garde-fou : ne pas créer de business
   *     party pour un compte déjà staff)
   *
   * ⚠️ Retourne `null` si aucune appartenance **active** — un staff
   *    `suspended` ou `revoked` n'est pas considéré staff.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation
   * @param userId         UUID du compte
   * @returns `{ id, status }` si actif, `null` sinon
   */
  async findByOrgAndUser(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
  ): Promise<{ id: string; status: MembershipStatus } | null> {
    return this.queryOne<{ id: string; status: MembershipStatus }>(
      ctx,
      `SELECT id, status::text AS status
         FROM organization_memberships
        WHERE organization_id = $1
          AND user_id = $2
          AND status = 'active'
        LIMIT 1`,
      [organizationId, userId],
    );
  }

  /**
   * Liste paginée des memberships d'une organisation. Tri
   * `(created_at DESC, id DESC)` — clé composite stable et opaque.
   *
   * Filtre optionnel par `status`. Par défaut, liste TOUS les
   * memberships (actifs, suspendus, révoqués).
   *
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async listByOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListMembershipsQuery,
  ): Promise<{
    rows: OrganizationMembershipsRow[];
    nextCursor: string | null;
  }> {
    const where: string[] = [`organization_id = $1`];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(`status = ${addParam(query.status)}::membership_status`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);

    const rows = await this.query<OrganizationMembershipsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_memberships
        WHERE ${where.join(' AND ')}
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
   * Liste les memberships de toutes les organisations pour l'audit
   * plateforme, avec option de limitation à une organisation.
   *
   * @param ctx Contexte plateforme autorisé.
   * @param query Filtres transversaux et pagination keyset.
   * @returns Une page de memberships et son curseur opaque.
   */
  async listForPlatform(
    ctx: TenantContext,
    organizationId: string,
    query: PlatformListOrganizationMembershipsQuery,
  ): Promise<{
    rows: PlatformMembershipRow[];
    nextCursor: string | null;
  }> {
    const where: string[] = ['organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(`status = ${addParam(query.status)}::membership_status`);
    }
    if (query.memberSearch) {
      const pattern = `%${query.memberSearch.replace(/[%_]/g, '\\$&')}%`;
      const searchParam = addParam(pattern);
      where.push(
        `EXISTS (
           SELECT 1
             FROM users search_user
            WHERE search_user.id = organization_memberships.user_id
              AND (
                search_user.full_name ILIKE ${searchParam} ESCAPE '\\'
                OR search_user.email ILIKE ${searchParam} ESCAPE '\\'
                OR organization_memberships.user_id::text ILIKE ${searchParam} ESCAPE '\\'
                OR organization_memberships.id::text ILIKE ${searchParam} ESCAPE '\\'
              )
         )`,
      );
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<PlatformMembershipRow>(
      ctx,
      `WITH membership_page AS (
         SELECT ${SELECT_COLUMNS}
           FROM organization_memberships
           ${whereSql}
          ORDER BY created_at DESC, id DESC
          LIMIT ${limitParam}
       )
       SELECT membership_page.*,
              COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS "organizationName",
              NULLIF(
                o.legal_name,
                COALESCE(NULLIF(o.trade_name, ''), o.legal_name)
              ) AS "organizationSecondaryName",
              o.logo_url AS "organizationLogoUrl",
              ${ORGANIZATION_ROLES_SELECT},
              u.full_name AS "userFullName",
              u.avatar_url AS "userAvatarUrl",
              u.email AS "userEmail",
              ru.full_name AS "revokerFullName",
              ru.avatar_url AS "revokerAvatarUrl"
         FROM membership_page
         JOIN organizations o ON o.id = membership_page."organizationId"
         LEFT JOIN users u ON u.id = membership_page."userId"
         LEFT JOIN users ru ON ru.id = membership_page."revokedBy"
        ORDER BY membership_page."createdAt" DESC, membership_page.id DESC`,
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
   * Crée un membership `active` (utilisé par `AcceptInvitationUseCase`
   * pour `invitation_kind='staff'`).
   *
   * ⚠️ Contrainte `organization_memberships_organization_id_user_id_key`
   *    (0003) : un doublon `(org, user)` → SQLSTATE 23505 → 409.
   *
   * ⚠️ Le membership est créé en `active` — la phase d'acceptation
   *    d'invitation est réputée validée (le jeton a été vérifié).
   *
   * @returns La row créée
   * @throws Error si INSERT sans RETURNING (anormal)
   */
  async create(
    ctx: TenantContext,
    input: { organizationId: string; userId: string },
  ): Promise<OrganizationMembershipsRow> {
    const row = await this.queryOne<OrganizationMembershipsRow>(
      ctx,
      `INSERT INTO organization_memberships (organization_id, user_id, status)
       VALUES ($1, $2, 'active'::membership_status)
       RETURNING ${SELECT_COLUMNS}`,
      [input.organizationId, input.userId],
    );
    if (!row) {
      throw new Error('organization_memberships: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Change le statut d'un membership (suspend / réactive).
   *
   * ⚠️ Ne positionne PAS `revoked_at` / `revoked_by` — utiliser
   *    `revoke()` pour une révocation. Cette méthode gère uniquement
   *    la bascule `active ↔ suspended`.
   *
   * ⚠️ La validation des transitions est la responsabilité du service
   *    (`OrganizationMembershipsService.updateStatus`).
   *
   * @returns La row mise à jour, ou `null` si introuvable
   */
  async updateStatus(
    ctx: TenantContext,
    id: string,
    status: MembershipStatus,
  ): Promise<OrganizationMembershipsRow | null> {
    return this.queryOne<OrganizationMembershipsRow>(
      ctx,
      `UPDATE organization_memberships
          SET status = $1::membership_status
        WHERE id = $2
          AND status <> 'revoked'::membership_status
        RETURNING ${SELECT_COLUMNS}`,
      [status, id],
    );
  }

  /**
   * Révoque un membership (terminal — pas de résurrection).
   *
   * ⚠️ Trigger `organization_memberships_keep_owner` refuse la
   *    révocation du dernier `org_owner` actif → 23514 CHECK violation
   *    → 409 (mappé par le filtre global).
   *
   * @returns La row révoquée, ou `null` si introuvable ou déjà révoquée
   */
  async revoke(
    ctx: TenantContext,
    id: string,
    revokedBy: string,
  ): Promise<OrganizationMembershipsRow | null> {
    return this.queryOne<OrganizationMembershipsRow>(
      ctx,
      `UPDATE organization_memberships
          SET status = 'revoked'::membership_status,
              revoked_at = now(),
              revoked_by = $1
        WHERE id = $2
          AND status <> 'revoked'::membership_status
        RETURNING ${SELECT_COLUMNS}`,
      [revokedBy, id],
    );
  }
}
