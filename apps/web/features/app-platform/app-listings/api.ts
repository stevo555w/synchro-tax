import { http } from '@/lib/api/client';

export type AppListingStatus = 'draft' | 'in_review' | 'published' | 'suspended' | 'retired';

export interface PlatformAppVersion {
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

export interface PlatformAppCredential {
  id: string;
  app_id: string;
  app_code: string;
  app_name: string;
  client_id: string;
  created_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
  status?: 'active' | 'revoked';
  secret_available?: false;
}

export interface PlatformAppListing {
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
  status: AppListingStatus;
  homepage_url: string | null;
  privacy_policy_url: string | null;
  support_url: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PlatformAppListingDetail = PlatformAppListing & {
  versions: PlatformAppVersion[];
  credentials: PlatformAppCredential[];
};

export type AppListingReviewDecision = 'approve' | 'return_to_draft';
export type AppListingDecisionResult = PlatformAppListing & {
  emailDelivery: { status: 'sent' | 'failed' | 'skipped'; correlationId?: string };
};
const root = '/v1/platform/app-platform/app-listings';

export const appListingsApi = {
  list: (limit = 200) => http.get<PlatformAppListing[]>(`${root}?limit=${limit}`),
  get: (id: string) => http.get<PlatformAppListingDetail>(`${root}/${encodeURIComponent(id)}`),
  review: (id: string, decision: AppListingReviewDecision) =>
    http.post<AppListingDecisionResult>(`${root}/${encodeURIComponent(id)}/review`, { decision }),
  suspend: (id: string) =>
    http.post<AppListingDecisionResult>(`${root}/${encodeURIComponent(id)}/suspend`),
};
