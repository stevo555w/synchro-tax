import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';

export interface AppPartnerRow {
  id: string;
  company_name: string;
  contact_name: string;
  contact_email: string;
  website_url: string | null;
  account_user_id: string | null;
  account_email: string | null;
  eligible_for_activation: boolean;
  status: 'pending' | 'active' | 'suspended';
  can_delete?: boolean;
  created_by: string;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppPartnerProfileRow {
  id: string;
  company_name: string;
  contact_name: string;
  contact_email: string;
  website_url: string | null;
  status: 'active';
}

export interface DeletePendingAppPartnerResult {
  outcome: 'deleted' | 'not_found' | 'not_pending' | 'has_apps';
  account_deleted: boolean;
}

export interface AppPartnerApplicationRow {
  id: string;
  code: string;
  name: string;
  developer_name: string;
  summary: string;
  description: string | null;
  logo_url: string | null;
  cover_url: string | null;
  kind: 'connector' | 'extension' | 'custom';
  visibility: 'public' | 'private' | 'custom';
  status: 'draft' | 'in_review' | 'published' | 'suspended' | 'retired';
  homepage_url: string | null;
  privacy_policy_url: string | null;
  support_url: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicAppListingRow {
  id: string;
  code: string;
  name: string;
  developer_name: string;
  summary: string;
  description: string | null;
  logo_url: string | null;
  cover_url: string | null;
  kind: 'connector' | 'extension' | 'custom';
  homepage_url: string | null;
  privacy_policy_url: string | null;
  support_url: string | null;
  reviewed_at: string;
  version: string;
}

export interface AppPartnerApplicationVersionRow {
  app_id: string;
  id: string;
  version: string;
  status: 'draft' | 'published' | 'deprecated';
  requested_scopes: string[];
  webhook_topics: string[];
  redirect_urls: string[];
  embedded_url: string | null;
  created_at: string;
  published_at: string | null;
}

export interface AppPartnerCredentialRow {
  id: string;
  app_id: string;
  client_id: string;
  created_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
}

export interface AppPartnerExtensionRow {
  id: string;
  app_id: string;
  app_version_id: string;
  version: string;
  extension_point: string;
  surface: string;
  extension_description: string;
  handle: string;
  title: string;
  target_url: string;
  is_active: boolean;
}

export interface AppPartnerScopeRow {
  code: string;
  description: string;
  is_sensitive: boolean;
}

export interface AppPartnerWebhookTopicRow {
  code: string;
  description: string;
  payload_version: string;
}

export interface PartnerAppListingInput {
  code: string;
  name: string;
  summary: string;
  description: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  homepageUrl: string;
  privacyPolicyUrl: string | null;
  supportUrl: string | null;
  version: string;
  requestedScopes: string[];
  webhookTopics: string[];
  redirectUrls: string[];
  embeddedUrl: string | null;
}

export type PartnerAppListingPatch = Partial<
  Omit<
    PartnerAppListingInput,
    | 'version'
    | 'requestedScopes'
    | 'webhookTopics'
    | 'redirectUrls'
    | 'embeddedUrl'
    | 'homepageUrl'
  >
> & { homepageUrl?: string | null };

export interface AppPartnerActivitySnapshot {
  period_days: 30;
  applications: Array<{
    app_id: string;
    app_name: string;
    app_code: string;
    installations: {
      total: number;
      pending: number;
      active: number;
      suspended: number;
      uninstalled: number;
    };
    subscriptions: {
      total: number;
      pending: number;
      active: number;
      cancelled: number;
      expired: number;
    };
    events_last_30_days: number;
    recent_activity: Array<{
      event_type: string;
      activity_day: string;
      event_count: number;
    }>;
  }>;
}

@Injectable()
export class AppPartnersRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  listPublicMarketplaceApps(
    ctx: TenantContext,
    limit = 12,
  ): Promise<PublicAppListingRow[]> {
    return this.query<PublicAppListingRow>(
      ctx,
      `SELECT a.id, a.code, a.name, a.developer_name, a.summary, a.description,
              a.logo_url, a.cover_url, a.kind, a.homepage_url,
              a.privacy_policy_url, a.support_url, a.reviewed_at,
              v.version
         FROM app_listings a
         JOIN app_partners p ON p.id = a.partner_id AND p.status = 'active'
         JOIN LATERAL (
           SELECT version FROM app_versions
            WHERE app_id = a.id AND status = 'published'
            ORDER BY published_at DESC NULLS LAST, created_at DESC, id DESC
            LIMIT 1
         ) v ON true
        WHERE a.visibility = 'public'
          AND a.status = 'published'
          AND a.partner_id IS NOT NULL
        ORDER BY a.reviewed_at DESC NULLS LAST, a.name ASC, a.id ASC
        LIMIT $1`,
      [Math.min(Math.max(limit, 1), 100)],
    );
  }

  list(ctx: TenantContext, limit = 100): Promise<AppPartnerRow[]> {
    return this.query<AppPartnerRow>(
      ctx,
      `SELECT p.id, p.company_name, p.contact_name, p.contact_email, p.website_url,
              p.account_user_id, u.email AS account_email,
              EXISTS (
                SELECT 1 FROM users eligible
                 WHERE lower(eligible.email) = p.contact_email
                   AND (eligible.id = p.account_user_id OR
                        (p.account_user_id IS NULL AND lower(eligible.email) = p.contact_email))
                   AND eligible.status = 'active'
                   AND eligible.email_verified_at IS NOT NULL
                   AND eligible.password_hash IS NOT NULL
              ) AS eligible_for_activation,
              (p.status = 'pending' AND NOT EXISTS (
                SELECT 1 FROM app_listings a WHERE a.partner_id = p.id
              )) AS can_delete,
              p.status,
              p.created_by, p.activated_at, p.created_at, p.updated_at
         FROM app_partners p
         LEFT JOIN users u ON u.id = p.account_user_id
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT $1`,
      [Math.min(Math.max(limit, 1), 200)],
    );
  }

  findById(ctx: TenantContext, id: string): Promise<AppPartnerRow | null> {
    return this.queryOne<AppPartnerRow>(
      ctx,
      `SELECT p.id, p.company_name, p.contact_name, p.contact_email, p.website_url,
              p.account_user_id, u.email AS account_email,
              EXISTS (
                SELECT 1 FROM users eligible
                 WHERE lower(eligible.email) = p.contact_email
                   AND (eligible.id = p.account_user_id OR
                        (p.account_user_id IS NULL AND lower(eligible.email) = p.contact_email))
                   AND eligible.status = 'active'
                   AND eligible.email_verified_at IS NOT NULL
                   AND eligible.password_hash IS NOT NULL
              ) AS eligible_for_activation,
              (p.status = 'pending' AND NOT EXISTS (
                SELECT 1 FROM app_listings a WHERE a.partner_id = p.id
              )) AS can_delete,
              p.status,
              p.created_by, p.activated_at, p.created_at, p.updated_at
         FROM app_partners p
         LEFT JOIN users u ON u.id = p.account_user_id
        WHERE p.id = $1`,
      [id],
    );
  }

  listPartnerApps(
    ctx: TenantContext,
    partnerId: string,
  ): Promise<AppPartnerApplicationRow[]> {
    return this.query<AppPartnerApplicationRow>(
      ctx,
      `SELECT a.id, a.code, a.name, a.developer_name, a.summary, a.description,
              a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
              a.homepage_url, a.privacy_policy_url, a.support_url,
              a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at
         FROM app_listings a
        WHERE a.partner_id = $1
        ORDER BY a.updated_at DESC, a.id DESC`,
      [partnerId],
    );
  }

  findPartnerApp(
    ctx: TenantContext,
    partnerId: string,
    appId: string,
  ): Promise<AppPartnerApplicationRow | null> {
    return this.queryOne<AppPartnerApplicationRow>(
      ctx,
      `SELECT a.id, a.code, a.name, a.developer_name, a.summary, a.description,
              a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
              a.homepage_url, a.privacy_policy_url, a.support_url,
              a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at
         FROM app_listings a
        WHERE a.partner_id = $1 AND a.id = $2`,
      [partnerId, appId],
    );
  }

  listPartnerAppVersions(
    ctx: TenantContext,
    partnerId: string,
    appId: string,
  ): Promise<AppPartnerApplicationVersionRow[]> {
    return this.query<AppPartnerApplicationVersionRow>(
      ctx,
      `SELECT v.id, v.app_id, v.version, v.status, v.requested_scopes,
              v.webhook_topics, v.redirect_urls, v.embedded_url,
              v.created_at, v.published_at
         FROM app_versions v
         JOIN app_listings a ON a.id = v.app_id
        WHERE a.partner_id = $1 AND a.id = $2
        ORDER BY v.created_at DESC, v.id DESC`,
      [partnerId, appId],
    );
  }

  async reviewPartnerApp(
    ctx: TenantContext,
    input: {
      partnerId: string;
      appId: string;
      decision: 'approve' | 'return_to_draft';
      reviewerId: string;
      correlationId: string;
    },
  ): Promise<AppPartnerApplicationRow | null> {
    return this.withTenant(ctx, async (q) => {
      const nextStatus = input.decision === 'approve' ? 'published' : 'draft';
      const { rows } = await q.query<AppPartnerApplicationRow>(
        `UPDATE app_listings a
            SET status = $3, reviewed_by = $4, reviewed_at = now()
           FROM app_partners p
          WHERE a.id = $1 AND a.partner_id = p.id AND p.id = $2
            AND p.status = 'active' AND a.status = 'in_review'
          RETURNING a.id, a.code, a.name, a.developer_name, a.summary, a.description,
                    a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
                    a.homepage_url, a.privacy_policy_url, a.support_url,
                    a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at`,
        [input.appId, input.partnerId, nextStatus, input.reviewerId],
      );
      const app = rows[0] ?? null;
      if (!app) return null;

      if (input.decision === 'approve') {
        await q.query(
          `UPDATE app_versions
              SET status = 'published', published_at = now()
            WHERE app_id = $1 AND status = 'draft'`,
          [app.id],
        );
      }

      await q.query(
        `INSERT INTO audit_events
           (actor_type, actor_user_id, organization_id, action,
            object_type, object_id, outcome, reason, correlation_id, metadata)
         VALUES ('user', $1, NULL, 'platform.app_listing.reviewed',
                 'app_listing', $2, 'success', $3, $4, $5::jsonb)`,
        [
          input.reviewerId,
          app.id,
          input.decision,
          input.correlationId,
          JSON.stringify({
            partnerId: input.partnerId,
            fromStatus: 'in_review',
            toStatus: nextStatus,
          }),
        ],
      );
      return app;
    });
  }

  findByEmail(
    ctx: TenantContext,
    contactEmail: string,
  ): Promise<{ id: string } | null> {
    return this.queryOne<{ id: string }>(
      ctx,
      'SELECT id FROM app_partners WHERE contact_email = $1',
      [contactEmail],
    );
  }

  deletePending(
    ctx: TenantContext,
    partnerId: string,
  ): Promise<DeletePendingAppPartnerResult | null> {
    return this.queryOne<DeletePendingAppPartnerResult>(
      ctx,
      'SELECT * FROM delete_pending_app_partner($1)',
      [partnerId],
    );
  }

  findCurrentProfile(ctx: TenantContext): Promise<AppPartnerProfileRow | null> {
    return this.queryOne<AppPartnerProfileRow>(
      ctx,
      `SELECT id, company_name, contact_name, contact_email, website_url, status
         FROM app_partners
        WHERE account_user_id = $1 AND status = 'active'`,
      [ctx.userId],
    );
  }

  updateCurrentProfile(
    ctx: TenantContext,
    input: {
      companyName?: string;
      contactName?: string;
      websiteUrl?: string | null;
    },
  ): Promise<AppPartnerProfileRow | null> {
    return this.queryOne<AppPartnerProfileRow>(
      ctx,
      `UPDATE app_partners
          SET company_name = COALESCE($2, company_name),
              contact_name = COALESCE($3, contact_name),
              website_url = CASE WHEN $4::boolean THEN $5::text ELSE website_url END
        WHERE account_user_id = $1 AND status = 'active'
        RETURNING id, company_name, contact_name, contact_email, website_url, status`,
      [
        ctx.userId,
        input.companyName ?? null,
        input.contactName ?? null,
        input.websiteUrl !== undefined,
        input.websiteUrl ?? null,
      ],
    );
  }

  listCurrentApps(
    ctx: TenantContext,
    limit = 50,
  ): Promise<AppPartnerApplicationRow[]> {
    return this.query<AppPartnerApplicationRow>(
      ctx,
      `SELECT a.id, a.code, a.name, a.developer_name, a.summary, a.description,
              a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
              a.homepage_url, a.privacy_policy_url, a.support_url, a.reviewed_by, a.reviewed_at,
              a.created_at, a.updated_at
         FROM app_listings a
         JOIN app_partners p ON p.id = a.partner_id
        WHERE p.account_user_id = $1 AND p.status = 'active'
        ORDER BY a.updated_at DESC, a.id DESC
        LIMIT $2`,
      [ctx.userId, Math.min(Math.max(limit, 1), 100)],
    );
  }

  findCurrentApp(
    ctx: TenantContext,
    id: string,
  ): Promise<AppPartnerApplicationRow | null> {
    return this.queryOne<AppPartnerApplicationRow>(
      ctx,
      `SELECT a.id, a.code, a.name, a.developer_name, a.summary, a.description,
              a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
              a.homepage_url, a.privacy_policy_url, a.support_url, a.reviewed_by, a.reviewed_at,
              a.created_at, a.updated_at
         FROM app_listings a
         JOIN app_partners p ON p.id = a.partner_id
        WHERE a.id = $1 AND p.account_user_id = $2 AND p.status = 'active'`,
      [id, ctx.userId],
    );
  }

  async createCurrentApp(
    ctx: RequestContext,
    input: PartnerAppListingInput,
  ): Promise<AppPartnerApplicationRow> {
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<AppPartnerApplicationRow>(
        `INSERT INTO app_listings
           (code, name, developer_name, summary, description, logo_url, cover_url,
            kind, visibility, status, homepage_url, privacy_policy_url, support_url,
            created_by, partner_id)
         SELECT $2, $3, p.company_name, $4, $5, $6, $7,
                'custom', 'public', 'draft', $8, $9, $10, $1, p.id
           FROM app_partners p
          WHERE p.account_user_id = $1 AND p.status = 'active'
         RETURNING id, code, name, developer_name, summary, description,
                   logo_url, cover_url, kind, visibility, status, homepage_url,
                   privacy_policy_url, support_url, reviewed_by, reviewed_at,
                   created_at, updated_at`,
        [
          ctx.userId,
          input.code,
          input.name,
          input.summary,
          input.description,
          input.logoUrl,
          input.coverUrl,
          input.homepageUrl,
          input.privacyPolicyUrl,
          input.supportUrl,
        ],
      );
      const app = rows[0];
      if (!app)
        throw new Error(
          'Active app partner profile required to create a listing',
        );
      await q.query(
        `INSERT INTO app_versions
           (app_id, version, status, requested_scopes, webhook_topics, redirect_urls, embedded_url)
         VALUES ($1, $2, 'draft', $3, $4, $5, $6)`,
        [
          app.id,
          input.version,
          input.requestedScopes,
          input.webhookTopics,
          input.redirectUrls,
          input.embeddedUrl,
        ],
      );
      await q.query(
        `INSERT INTO audit_events
           (actor_type, actor_user_id, organization_id, action, object_type, object_id,
            outcome, reason, correlation_id, metadata)
         VALUES ('user', $1, NULL, 'platform.app_listing.created', 'app_listing', $2,
                 'success', 'partner_submission', $3, $4::jsonb)`,
        [
          ctx.userId,
          app.id,
          ctx.correlationId,
          JSON.stringify({ publisherAccountId: ctx.userId, status: 'draft' }),
        ],
      );
      return app;
    });
  }

  async updateCurrentApp(
    ctx: RequestContext,
    appId: string,
    input: PartnerAppListingPatch,
  ): Promise<AppPartnerApplicationRow | null> {
    const entries = Object.entries(input).filter(
      ([, value]) => value !== undefined,
    );
    if (entries.length === 0) return this.findCurrentApp(ctx, appId);
    const columns: Record<keyof PartnerAppListingPatch, string> = {
      code: 'code',
      name: 'name',
      summary: 'summary',
      description: 'description',
      logoUrl: 'logo_url',
      coverUrl: 'cover_url',
      homepageUrl: 'homepage_url',
      privacyPolicyUrl: 'privacy_policy_url',
      supportUrl: 'support_url',
    };
    return this.withTenant(ctx, async (q) => {
      const params: unknown[] = [appId, ctx.userId];
      const sets = entries.map(([key, value]) => {
        params.push(value);
        return `${columns[key as keyof PartnerAppListingPatch]} = $${params.length}`;
      });
      const { rows } = await q.query<AppPartnerApplicationRow>(
        `UPDATE app_listings a SET ${sets.join(', ')}
          FROM app_partners p
         WHERE a.id = $1 AND p.account_user_id = $2 AND p.status = 'active'
           AND a.partner_id = p.id AND a.status = 'draft'
         RETURNING a.id, a.code, a.name, a.developer_name, a.summary, a.description,
                   a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
                   a.homepage_url, a.privacy_policy_url, a.support_url,
                   a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at`,
        params,
      );
      if (rows[0]) {
        await q.query(
          `INSERT INTO audit_events
             (actor_type, actor_user_id, organization_id, action, object_type, object_id,
              outcome, reason, correlation_id, metadata)
           VALUES ('user', $1, NULL, 'platform.app_listing.updated', 'app_listing', $2,
                   'success', 'partner_draft_edit', $3, $4::jsonb)`,
          [
            ctx.userId,
            appId,
            ctx.correlationId,
            JSON.stringify({ fields: entries.map(([key]) => key) }),
          ],
        );
      }
      return rows[0] ?? null;
    });
  }

  async submitCurrentAppForReview(
    ctx: RequestContext,
    appId: string,
  ): Promise<AppPartnerApplicationRow | null> {
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<AppPartnerApplicationRow>(
        `UPDATE app_listings a
            SET status = 'in_review'
           FROM app_partners p
          WHERE a.id = $1 AND p.account_user_id = $2 AND p.status = 'active'
            AND a.partner_id = p.id AND a.status = 'draft'
            AND a.homepage_url IS NOT NULL AND a.privacy_policy_url IS NOT NULL
            AND EXISTS (SELECT 1 FROM app_versions v WHERE v.app_id = a.id AND v.status = 'draft')
          RETURNING a.id, a.code, a.name, a.developer_name, a.summary, a.description,
                    a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
                    a.homepage_url, a.privacy_policy_url, a.support_url,
                    a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at`,
        [appId, ctx.userId],
      );
      const app = rows[0] ?? null;
      if (app) {
        await q.query(
          `INSERT INTO audit_events
             (actor_type, actor_user_id, organization_id, action, object_type, object_id,
              outcome, reason, correlation_id, metadata)
           VALUES ('user', $1, NULL, 'platform.app_listing.submitted', 'app_listing', $2,
                   'success', 'partner_review_request', $3, '{}'::jsonb)`,
          [ctx.userId, appId, ctx.correlationId],
        );
      }
      return app;
    });
  }

  listCurrentAppVersions(
    ctx: TenantContext,
    appId: string,
  ): Promise<AppPartnerApplicationVersionRow[]> {
    return this.query<AppPartnerApplicationVersionRow>(
      ctx,
      `SELECT v.id, v.app_id, v.version, v.status, v.requested_scopes,
              v.webhook_topics, v.redirect_urls, v.embedded_url,
              v.created_at, v.published_at
         FROM app_versions v
         JOIN app_listings a ON a.id = v.app_id
         JOIN app_partners p ON p.id = a.partner_id
        WHERE a.id = $1 AND p.account_user_id = $2 AND p.status = 'active'
        ORDER BY v.created_at DESC, v.id DESC`,
      [appId, ctx.userId],
    );
  }

  listCurrentCredentials(
    ctx: TenantContext,
  ): Promise<AppPartnerCredentialRow[]> {
    return this.query<AppPartnerCredentialRow>(
      ctx,
      `SELECT c.id, c.app_id, c.client_id, c.created_at, c.rotated_at, c.revoked_at
         FROM app_credentials c
         JOIN app_listings a ON a.id = c.app_id
         JOIN app_partners p ON p.id = a.partner_id
        WHERE p.account_user_id = $1 AND p.status = 'active'
        ORDER BY c.created_at DESC, c.id DESC`,
      [ctx.userId],
    );
  }

  listCurrentExtensions(ctx: TenantContext): Promise<AppPartnerExtensionRow[]> {
    return this.query<AppPartnerExtensionRow>(
      ctx,
      `SELECT e.id, v.app_id, e.app_version_id, v.version,
              e.extension_point, point.surface, point.description AS extension_description,
              e.handle, e.title, e.target_url, e.is_active
         FROM app_extensions e
         JOIN app_versions v ON v.id = e.app_version_id
         JOIN app_listings a ON a.id = v.app_id
         JOIN app_partners p ON p.id = a.partner_id
         JOIN extension_points point ON point.code = e.extension_point
        WHERE p.account_user_id = $1 AND p.status = 'active'
        ORDER BY a.name, v.created_at DESC, e.title`,
      [ctx.userId],
    );
  }

  listCurrentScopeCatalog(ctx: TenantContext): Promise<AppPartnerScopeRow[]> {
    return this.query<AppPartnerScopeRow>(
      ctx,
      `SELECT code, description, is_sensitive
         FROM api_scopes
        ORDER BY code`,
    );
  }

  listCurrentWebhookTopicCatalog(
    ctx: TenantContext,
  ): Promise<AppPartnerWebhookTopicRow[]> {
    return this.query<AppPartnerWebhookTopicRow>(
      ctx,
      `SELECT code, description, payload_version
         FROM webhook_topics
        ORDER BY code`,
    );
  }

  currentActivity(
    ctx: TenantContext,
  ): Promise<AppPartnerActivitySnapshot | null> {
    return this.queryOne<{ result: AppPartnerActivitySnapshot }>(
      ctx,
      'SELECT get_app_partner_activity($1) AS result',
      [ctx.userId],
    ).then((row) => row?.result ?? null);
  }

  create(
    ctx: TenantContext,
    input: {
      companyName: string;
      contactName: string;
      contactEmail: string;
      websiteUrl: string | null;
    },
  ): Promise<AppPartnerRow | null> {
    return this.queryOne<AppPartnerRow>(
      ctx,
      `INSERT INTO app_partners (company_name, contact_name, contact_email, website_url, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, company_name, contact_name, contact_email, website_url, account_user_id,
                 NULL::text AS account_email, false AS eligible_for_activation,
                 status, created_by,
                 activated_at, created_at, updated_at`,
      [
        input.companyName,
        input.contactName,
        input.contactEmail,
        input.websiteUrl,
        ctx.userId,
      ],
    );
  }

  linkAccount(
    ctx: TenantContext,
    id: string,
    userId: string,
    accountCreatedByInvitation: boolean,
  ): Promise<AppPartnerRow | null> {
    return this.queryOne<AppPartnerRow>(
      ctx,
      `UPDATE app_partners p
          SET account_user_id = $2,
              account_created_by_invitation = CASE
                WHEN p.account_user_id IS NULL THEN $3
                ELSE p.account_created_by_invitation
              END
         FROM users u
        WHERE p.id = $1 AND u.id = $2 AND lower(u.email) = p.contact_email
          AND (p.account_user_id IS NULL OR p.account_user_id = u.id)
        RETURNING p.id, p.company_name, p.contact_name, p.contact_email, p.website_url,
                  p.account_user_id, u.email AS account_email,
                  (u.status = 'active' AND u.email_verified_at IS NOT NULL AND u.password_hash IS NOT NULL) AS eligible_for_activation,
                  (p.status = 'pending' AND NOT EXISTS (
                    SELECT 1 FROM app_listings a WHERE a.partner_id = p.id
                  )) AS can_delete,
                  p.status, p.created_by, p.activated_at, p.created_at, p.updated_at`,
      [id, userId, accountCreatedByInvitation],
    );
  }

  async activate(
    ctx: TenantContext,
    id: string,
  ): Promise<AppPartnerRow | null> {
    return this.queryOne<AppPartnerRow>(
      ctx,
      `UPDATE app_partners p
          SET account_user_id = COALESCE(p.account_user_id, u.id),
              status = 'active',
              activated_at = COALESCE(p.activated_at, now())
         FROM users u
        WHERE p.id = $1
          AND (p.account_user_id = u.id OR
               (p.account_user_id IS NULL AND lower(u.email) = p.contact_email))
          AND lower(u.email) = p.contact_email
          AND u.status = 'active'
          AND u.email_verified_at IS NOT NULL
          AND u.password_hash IS NOT NULL
        RETURNING p.id, p.company_name, p.contact_name, p.contact_email, p.website_url,
                  p.account_user_id, u.email AS account_email,
                  true AS eligible_for_activation, p.status,
                  p.created_by, p.activated_at, p.created_at, p.updated_at`,
      [id],
    );
  }

  suspend(ctx: TenantContext, id: string): Promise<AppPartnerRow | null> {
    return this.queryOne<AppPartnerRow>(
      ctx,
      `UPDATE app_partners p
          SET status = 'suspended'
         FROM users u
        WHERE p.id = $1
          AND p.account_user_id = u.id
          AND p.status = 'active'
        RETURNING p.id, p.company_name, p.contact_name, p.contact_email, p.website_url,
                  p.account_user_id, u.email AS account_email,
                  true AS eligible_for_activation, p.status,
                  p.created_by, p.activated_at, p.created_at, p.updated_at`,
      [id],
    );
  }
}
