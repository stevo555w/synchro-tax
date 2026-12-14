import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../database/sql-repository';
import { TenantContextRunner } from '../../database/tenant-context';
import type { TenantContext } from '../../database/tenant-context';

export interface PlatformAppListingRow {
  id: string;
  partner_id: string | null;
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

export interface PlatformAppVersionRow {
  id: string;
  app_id: string;
  app_code: string;
  app_name: string;
  version: string;
  status: 'draft' | 'published' | 'deprecated';
  requested_scopes: string[];
  webhook_topics: string[];
  redirect_urls: string[];
  embedded_url: string | null;
  created_at: string;
  published_at: string | null;
}

export interface PlatformAppCredentialRow {
  id: string;
  app_id: string;
  app_code: string;
  app_name: string;
  client_id: string;
  created_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
}

@Injectable()
export class AppPlatformAdminRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  listListings(
    ctx: TenantContext,
    limit = 100,
  ): Promise<PlatformAppListingRow[]> {
    return this.query<PlatformAppListingRow>(
      ctx,
      `SELECT a.id, a.partner_id, a.code, a.name, a.developer_name, a.summary, a.description,
              a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
              a.homepage_url, a.privacy_policy_url, a.support_url,
              a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at
         FROM app_listings a
        ORDER BY a.updated_at DESC, a.id DESC
        LIMIT $1`,
      [Math.min(Math.max(limit, 1), 200)],
    );
  }

  findListing(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformAppListingRow | null> {
    return this.queryOne<PlatformAppListingRow>(
      ctx,
      `SELECT a.id, a.partner_id, a.code, a.name, a.developer_name, a.summary, a.description,
              a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
              a.homepage_url, a.privacy_policy_url, a.support_url,
              a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at
         FROM app_listings a
        WHERE a.id = $1`,
      [id],
    );
  }

  listVersions(
    ctx: TenantContext,
    limit = 200,
  ): Promise<PlatformAppVersionRow[]> {
    return this.query<PlatformAppVersionRow>(
      ctx,
      `SELECT v.id, v.app_id, a.code AS app_code, a.name AS app_name,
              v.version, v.status, v.requested_scopes, v.webhook_topics,
              v.redirect_urls, v.embedded_url, v.created_at, v.published_at
         FROM app_versions v
         JOIN app_listings a ON a.id = v.app_id
        ORDER BY v.created_at DESC, v.id DESC
        LIMIT $1`,
      [Math.min(Math.max(limit, 1), 500)],
    );
  }

  listListingVersions(
    ctx: TenantContext,
    appId: string,
  ): Promise<PlatformAppVersionRow[]> {
    return this.query<PlatformAppVersionRow>(
      ctx,
      `SELECT v.id, v.app_id, a.code AS app_code, a.name AS app_name,
              v.version, v.status, v.requested_scopes, v.webhook_topics,
              v.redirect_urls, v.embedded_url, v.created_at, v.published_at
         FROM app_versions v
         JOIN app_listings a ON a.id = v.app_id
        WHERE v.app_id = $1
        ORDER BY v.created_at DESC, v.id DESC`,
      [appId],
    );
  }

  findVersion(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformAppVersionRow | null> {
    return this.queryOne<PlatformAppVersionRow>(
      ctx,
      `SELECT v.id, v.app_id, a.code AS app_code, a.name AS app_name,
              v.version, v.status, v.requested_scopes, v.webhook_topics,
              v.redirect_urls, v.embedded_url, v.created_at, v.published_at
         FROM app_versions v
         JOIN app_listings a ON a.id = v.app_id
        WHERE v.id = $1`,
      [id],
    );
  }

  listCredentials(
    ctx: TenantContext,
    limit = 100,
  ): Promise<PlatformAppCredentialRow[]> {
    return this.query<PlatformAppCredentialRow>(
      ctx,
      `SELECT c.id, c.app_id, a.code AS app_code, a.name AS app_name,
              c.client_id, c.created_at, c.rotated_at, c.revoked_at
         FROM app_credentials c
         JOIN app_listings a ON a.id = c.app_id
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT $1`,
      [Math.min(Math.max(limit, 1), 200)],
    );
  }

  listListingCredentials(
    ctx: TenantContext,
    appId: string,
  ): Promise<PlatformAppCredentialRow[]> {
    return this.query<PlatformAppCredentialRow>(
      ctx,
      `SELECT c.id, c.app_id, a.code AS app_code, a.name AS app_name,
              c.client_id, c.created_at, c.rotated_at, c.revoked_at
         FROM app_credentials c
         JOIN app_listings a ON a.id = c.app_id
        WHERE c.app_id = $1
        ORDER BY c.created_at DESC, c.id DESC`,
      [appId],
    );
  }

  findCredential(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformAppCredentialRow | null> {
    return this.queryOne<PlatformAppCredentialRow>(
      ctx,
      `SELECT c.id, c.app_id, a.code AS app_code, a.name AS app_name,
              c.client_id, c.created_at, c.rotated_at, c.revoked_at
         FROM app_credentials c
         JOIN app_listings a ON a.id = c.app_id
        WHERE c.id = $1`,
      [id],
    );
  }

  async transitionListing(
    ctx: TenantContext,
    input: {
      id: string;
      from: PlatformAppListingRow['status'];
      to: PlatformAppListingRow['status'];
      reviewerId: string;
      correlationId: string;
      action: string;
    },
  ): Promise<PlatformAppListingRow | null> {
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<PlatformAppListingRow>(
        `UPDATE app_listings a
            SET status = $3, reviewed_by = $4, reviewed_at = now()
          WHERE a.id = $1 AND a.status = $2 AND a.visibility = 'public'
          RETURNING a.id, a.partner_id, a.code, a.name, a.developer_name, a.summary, a.description,
                    a.logo_url, a.cover_url, a.kind, a.visibility, a.status,
                    a.homepage_url, a.privacy_policy_url, a.support_url,
                    a.reviewed_by, a.reviewed_at, a.created_at, a.updated_at`,
        [input.id, input.from, input.to, input.reviewerId],
      );
      const app = rows[0] ?? null;
      if (!app) return null;
      if (input.to === 'published' && app.partner_id) {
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
         VALUES ('user', $1, NULL, $2, 'app_listing', $3, 'success', $4, $5, $6::jsonb)`,
        [
          input.reviewerId,
          input.action,
          app.id,
          `${input.from}->${input.to}`,
          input.correlationId,
          JSON.stringify({ fromStatus: input.from, toStatus: input.to }),
        ],
      );
      return app;
    });
  }
}
