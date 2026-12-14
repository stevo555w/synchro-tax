/**
 * Rôle : Dépôt SQL de la vue « mes organisations ». Deux SELECT agrégés par
 * UNION ALL.
 *
 * ⚠️ La policy `organization_memberships_self_read` (migration 0030)
 *    et `business_parties_self_read` (migration 0024) autorisent
 *    l'auto-lecture nécessaire à la découverte des IDs avec
 *    `ctx.organizationIds = []`.
 *
 * Dépend de : SqlRepository
 * Ressources DB touchées : organization_memberships, business_parties,
 *   organizations, access_grants, roles, v_user_effective_permissions,
 *   invitations, fiscal_years, notifications
 * Migrations d'origine : 0024, 0030
 */

import { Injectable } from '@nestjs/common';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  MyOrganizationDetailsDto,
  MyOrganizationKind,
  MyOrganizationOverviewDto,
} from './organizations.dto';

export interface MyOrganizationRow {
  id: string;
  organizationKind: 'individual' | 'legal_entity';
  slug: string | null;
  displayName: string;
  logoUrl: string | null;
  coverUrl: string | null;
  countryCode: string;
  kind: MyOrganizationKind;
  status: string;
  joinedAt: Date;
  roleCode: string | null;
  details: MyOrganizationDetailsDto | null;
  overview: MyOrganizationOverviewDto;
}

export interface MyOrganizationActivityRow {
  id: string;
  organizationName: string;
  action: string;
  actorType: string;
  occurredAt: Date;
}

@Injectable()
export class MyOrganizationsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Liste les organisations d'un compte, tous modes confondus.
   *
   * @param ctx    Contexte tenant (`{ userId, organizationIds: [] }`)
   * @param userId UUID du compte
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<MyOrganizationRow[]> {
    return this.query<MyOrganizationRow>(
      ctx,
      `WITH accessible_organizations AS (
         SELECT organization_id AS id
           FROM organization_memberships
          WHERE user_id = $1
            AND status = 'active'
         UNION ALL
         SELECT organization_id AS id
           FROM business_parties
          WHERE user_id = $1
            AND archived_at IS NULL
       ),
       organization_permissions AS (
         SELECT o.id,
                EXISTS (
                  SELECT 1
                    FROM v_user_effective_permissions permissions
                   WHERE permissions.user_id = $1
                     AND permissions.organization_id = o.id
                     AND permissions.permission_code = 'organization.read'
                     AND (permissions.period_from IS NULL OR permissions.period_from <= CURRENT_DATE)
                     AND (permissions.period_to IS NULL OR permissions.period_to >= CURRENT_DATE)
                ) AS can_read_organization,
                EXISTS (
                  SELECT 1
                    FROM v_user_effective_permissions permissions
                   WHERE permissions.user_id = $1
                     AND permissions.organization_id = o.id
                     AND permissions.permission_code = 'members.read'
                     AND (permissions.period_from IS NULL OR permissions.period_from <= CURRENT_DATE)
                     AND (permissions.period_to IS NULL OR permissions.period_to >= CURRENT_DATE)
                ) AS can_read_members
           FROM organizations o
           JOIN accessible_organizations accessible ON accessible.id = o.id
          WHERE o.closed_at IS NULL
       ),
       organization_overview AS (
         SELECT o.id,
                CASE WHEN op.can_read_organization THEN jsonb_build_object(
                  'organizationKind', o.kind::text,
                  'legalName', o.legal_name,
                  'tradeName', o.trade_name,
                  'sector', o.sector,
                  'region', o.region,
                  'city', o.city,
                  'address', o.address,
                  'baseCurrency', o.base_currency,
                  'verificationStatus', o.verification_status::text,
                  'verificationProgress', jsonb_build_object(
                    'percentage', (100 * (5 - cardinality(progress.missing_fields)) / 5),
                    'completedCount', (5 - cardinality(progress.missing_fields)),
                    'totalCount', 5,
                    'missingFields', to_jsonb(progress.missing_fields)
                  ),
                  'verifiedAt', o.verified_at,
                  'requireDeclarationReview', o.require_declaration_review,
                  'fiscalYearStartMonth', o.fiscal_year_start_month,
                  'contactEmail', o.contact_email,
                  'contactPhone', o.contact_phone,
                  'websiteUrl', o.website_url,
                  'shortDescription', o.short_description,
                  'longDescription', o.long_description,
                  'isMarketplacePublic', o.is_marketplace_public,
                  'createdAt', o.created_at,
                  'updatedAt', o.updated_at
                ) ELSE NULL::jsonb END AS details,
                jsonb_build_object(
                  'members', CASE WHEN op.can_read_members THEN jsonb_build_object(
                    'active', (SELECT COUNT(*)::int
                                 FROM organization_memberships stats
                                WHERE stats.organization_id = o.id
                                  AND stats.status = 'active'),
                    'suspended', (SELECT COUNT(*)::int
                                    FROM organization_memberships stats
                                   WHERE stats.organization_id = o.id
                                     AND stats.status = 'suspended')
                  ) ELSE NULL::jsonb END,
                  'pendingInvitations', CASE WHEN op.can_read_members THEN (
                    SELECT jsonb_build_object(
                             'total', COUNT(*)::int,
                             'staff', COUNT(*) FILTER (
                               WHERE invitation_kind = 'staff'
                             )::int,
                             'customer', COUNT(*) FILTER (
                               WHERE invitation_kind = 'customer'
                             )::int,
                             'supplier', COUNT(*) FILTER (
                               WHERE invitation_kind = 'supplier'
                             )::int
                           )
                      FROM invitations
                     WHERE organization_id = o.id
                       AND accepted_at IS NULL
                       AND revoked_at IS NULL
                       AND expires_at > now()
                  ) ELSE NULL::jsonb END,
                  'fiscalYears', CASE WHEN op.can_read_organization THEN jsonb_build_object(
                    'open', (SELECT COUNT(*)::int
                               FROM fiscal_years fy
                              WHERE fy.organization_id = o.id
                                AND fy.status = 'open'),
                    'closed', (SELECT COUNT(*)::int
                                 FROM fiscal_years fy
                                WHERE fy.organization_id = o.id
                                  AND fy.status = 'closed'),
                    'current', (
                      SELECT jsonb_build_object(
                               'id', fy.id,
                               'label', fy.label,
                               'startsAt', lower(fy.period)::text,
                               'endsAt', (upper(fy.period) - 1)::text
                             )
                        FROM fiscal_years fy
                       WHERE fy.organization_id = o.id
                         AND fy.period @> CURRENT_DATE
                       ORDER BY lower(fy.period) DESC
                       LIMIT 1
                    )
                  ) ELSE NULL::jsonb END,
                  'alerts', jsonb_build_object(
                    'unreadNotificationsCount', (
                      SELECT COUNT(*)::int
                        FROM notifications n
                       WHERE n.user_id = $1
                         AND n.organization_id = o.id
                         AND n.read_at IS NULL
                    ),
                    'verificationNeedsAction', CASE
                      WHEN op.can_read_organization
                      THEN o.verification_status IN ('to_complete', 'to_correct')
                      ELSE NULL
                    END
                  )
                ) AS staff_overview,
                (SELECT COUNT(*)::int
                   FROM notifications n
                  WHERE n.user_id = $1
                    AND n.organization_id = o.id
                    AND n.read_at IS NULL) AS unread_notifications_count
           FROM organizations o
           JOIN organization_permissions op ON op.id = o.id
           CROSS JOIN LATERAL (
             SELECT ARRAY_REMOVE(ARRAY[
               CASE WHEN NULLIF(BTRIM(o.sector), '') IS NULL THEN 'sector'::text END,
               CASE WHEN NULLIF(BTRIM(o.city), '') IS NULL
                          AND NULLIF(BTRIM(o.region), '') IS NULL THEN 'location'::text END,
               CASE WHEN NULLIF(BTRIM(o.address), '') IS NULL THEN 'address'::text END,
               CASE WHEN NULLIF(BTRIM(o.contact_email), '') IS NULL
                          AND NULLIF(BTRIM(o.contact_phone), '') IS NULL THEN 'contact'::text END,
               CASE WHEN NULLIF(BTRIM(o.logo_url), '') IS NULL THEN 'logo'::text END
             ], NULL) AS missing_fields
           ) progress
          WHERE o.closed_at IS NULL
       )
       SELECT o.id,
              o.kind::text                         AS "organizationKind",
              o.slug,
              COALESCE(o.trade_name, o.legal_name) AS "displayName",
              o.logo_url                            AS "logoUrl",
              o.cover_url                           AS "coverUrl",
              o.country_code                        AS "countryCode",
              'staff'::text                         AS "kind",
              m.status::text                       AS status,
              m.joined_at                           AS "joinedAt",
              (SELECT r.code FROM access_grants ag
                 JOIN roles r ON r.id = ag.role_id
                WHERE ag.membership_id = m.id AND ag.status = 'active'
                ORDER BY ag.granted_at ASC LIMIT 1) AS "roleCode",
              oo.details,
              oo.staff_overview AS overview
         FROM organization_memberships m
         JOIN organizations o ON o.id = m.organization_id
         JOIN organization_overview oo ON oo.id = o.id
        WHERE m.user_id = $1
          AND m.status = 'active'
          AND o.closed_at IS NULL

       UNION ALL

       SELECT o.id,
              o.kind::text                         AS "organizationKind",
              o.slug,
              COALESCE(o.trade_name, o.legal_name) AS "displayName",
              o.logo_url                            AS "logoUrl",
              o.cover_url                           AS "coverUrl",
              o.country_code                        AS "countryCode",
              CASE WHEN bp.is_customer AND NOT bp.is_supplier THEN 'customer'
                   WHEN bp.is_supplier AND NOT bp.is_customer THEN 'supplier'
                   ELSE 'customer' END                AS "kind",
              'active'::text                        AS status,
              COALESCE(bp.signup_at, bp.created_at) AS "joinedAt",
              NULL::text                            AS "roleCode",
              NULL::jsonb                           AS details,
              jsonb_build_object(
                'members', NULL,
                'pendingInvitations', NULL,
                'fiscalYears', NULL,
                'alerts', jsonb_build_object(
                  'unreadNotificationsCount', oo.unread_notifications_count,
                  'verificationNeedsAction', NULL
                )
              ) AS overview
         FROM business_parties bp
         JOIN organizations o ON o.id = bp.organization_id
         JOIN organization_overview oo ON oo.id = o.id
        WHERE bp.user_id = $1
          AND bp.archived_at IS NULL
          AND o.closed_at IS NULL

        ORDER BY "joinedAt" DESC, "displayName" ASC`,
      [userId],
    );
  }

  /**
   * Événements récents de l'ensemble des organisations accessibles.
   * Les événements sont filtrés par `audit.read` organisation par
   * organisation et n'exposent jamais leurs métadonnées ni leur IP.
   */
  async listRecentActivity(
    ctx: TenantContext,
    userId: string,
  ): Promise<MyOrganizationActivityRow[]> {
    return this.query<MyOrganizationActivityRow>(
      ctx,
      `SELECT ae.id::text AS id,
              COALESCE(o.trade_name, o.legal_name) AS "organizationName",
              ae.action,
              ae.actor_type::text AS "actorType",
              ae.occurred_at AS "occurredAt"
         FROM audit_events ae
         JOIN organizations o ON o.id = ae.organization_id
        WHERE ae.organization_id = ANY($2::uuid[])
          AND EXISTS (
            SELECT 1
              FROM v_user_effective_permissions permissions
             WHERE permissions.user_id = $1
               AND permissions.organization_id = ae.organization_id
               AND permissions.permission_code = 'audit.read'
               AND (permissions.period_from IS NULL OR permissions.period_from <= CURRENT_DATE)
               AND (permissions.period_to IS NULL OR permissions.period_to >= CURRENT_DATE)
          )
        ORDER BY ae.occurred_at DESC, ae.id DESC
        LIMIT 8`,
      [userId, ctx.organizationIds],
    );
  }

  /**
   * Charge les IDs des organisations accessibles à l'utilisateur (staff
   * ou client/fournisseur), SANS joindre `organizations` — donc RLS-safe
   * même avec `ctx.organizationIds = []` :
   *   - `organization_memberships` : policy `organization_memberships_self_read`
   *     (`user_id = app_user_id()`, migration 0030)
   *   - `business_parties` : policy `business_parties_self_read`
   *     (`user_id = app_user_id()`, migration 0024)
   *
   * Utilisé par `MyOrganizationsService.list()` pour peupler
   * `ctx.organizationIds` avant le JOIN dans `listForUser()`.
   */
  async listUserOrgIds(ctx: TenantContext, userId: string): Promise<string[]> {
    const rows = await this.query<{ organizationId: string }>(
      ctx,
      `SELECT DISTINCT organization_id AS "organizationId"
         FROM organization_memberships
        WHERE user_id = $1 AND status = 'active'
       UNION
       SELECT DISTINCT organization_id AS "organizationId"
         FROM business_parties
        WHERE user_id = $1 AND archived_at IS NULL`,
      [userId],
    );
    return rows.map((r) => r.organizationId);
  }

  /**
   * Checks that an organization visible through the supplied user scope is
   * still open. Callers must first derive `ctx.organizationIds` from the
   * user's active memberships and business-party relationships.
   */
  async isOrganizationOpen(
    ctx: TenantContext,
    organizationId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ isOpen: boolean }>(
      ctx,
      `SELECT EXISTS (
         SELECT 1
           FROM organizations
          WHERE id = $1
            AND closed_at IS NULL
       ) AS "isOpen"`,
      [organizationId],
    );
    return row?.isOpen ?? false;
  }
}
