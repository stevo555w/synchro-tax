import { http } from '@/lib/api/client';

export type AppPartnerStatus = 'pending' | 'active' | 'suspended';

export interface AppPartner {
  id: string;
  company_name: string;
  contact_name: string;
  contact_email: string;
  website_url: string | null;
  account_user_id: string | null;
  account_email: string | null;
  eligible_for_activation: boolean;
  status: AppPartnerStatus;
  can_delete?: boolean;
  created_by: string;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
}

export type AppPartnerProfile = Pick<
  AppPartner,
  'id' | 'company_name' | 'contact_name' | 'contact_email' | 'website_url' | 'status'
>;

export interface AppPartnerApplicationVersion {
  id: string;
  app_id?: string;
  version: string;
  status: 'draft' | 'published' | 'deprecated';
  requested_scopes: string[];
  webhook_topics: string[];
  redirect_urls: string[];
  embedded_url: string | null;
  created_at: string;
  published_at: string | null;
}

export interface AppPartnerApplication {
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
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type AppPartnerApplicationDetail = AppPartnerApplication & {
  versions: AppPartnerApplicationVersion[];
};

export interface AppPartnerIntegrationCredential {
  id: string;
  client_id: string;
  created_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
  status: 'active' | 'revoked';
  secret_available: false;
}

export interface AppPartnerIntegrationExtension {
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

export interface AppPartnerIntegrationApplication extends AppPartnerApplication {
  versions: AppPartnerApplicationVersion[];
  credentials: AppPartnerIntegrationCredential[];
  extensions: AppPartnerIntegrationExtension[];
}

export interface AppPartnerIntegrations {
  applications: AppPartnerIntegrationApplication[];
  scope_catalog: Array<{ code: string; description: string; is_sensitive: boolean }>;
  webhook_topic_catalog: Array<{ code: string; description: string; payload_version: string }>;
}

export type AppPartnerInstallStatus = 'pending' | 'active' | 'suspended' | 'uninstalled';
export type AppPartnerSubscriptionStatus = 'pending' | 'active' | 'cancelled' | 'expired';

export interface AppPartnerActivityApplication {
  app_id: string;
  app_name: string;
  app_code: string;
  installations: Record<AppPartnerInstallStatus | 'total', number>;
  subscriptions: Record<AppPartnerSubscriptionStatus | 'total', number>;
  events_last_30_days: number;
  recent_activity: Array<{ event_type: string; activity_day: string; event_count: number }>;
}

export interface AppPartnerActivity {
  period_days: 30;
  applications: AppPartnerActivityApplication[];
}

export type AppPartnerReviewDecision = 'approve' | 'return_to_draft';
export type AppPartnerAdminApplication = AppPartnerApplication & {
  versions: AppPartnerApplicationVersion[];
};
export type PartnerEmailDelivery = {
  status: 'sent' | 'failed' | 'skipped';
  correlationId?: string;
};
export type InvitationDeliveryStatus =
  'queued' | 'sent' | 'failed' | 'verified' | 'not_started' | 'unavailable';

export interface CreatePartnerApplicationInput {
  code: string;
  name: string;
  summary: string;
  description?: string;
  logoUrl?: string;
  coverUrl?: string;
  homepageUrl: string;
  privacyPolicyUrl?: string;
  supportUrl?: string;
  version: string;
  requestedScopes: string[];
  webhookTopics: string[];
  redirectUrls: string[];
  embeddedUrl?: string;
}

export type UpdatePartnerApplicationInput = Partial<
  Omit<
    CreatePartnerApplicationInput,
    'version' | 'requestedScopes' | 'webhookTopics' | 'redirectUrls' | 'embeddedUrl'
  >
>;

const root = '/v1/platform/app-partners';

export const appPartnersApi = {
  getMyProfile: () => http.get<AppPartnerProfile>('/v1/me/app-partner'),
  updateMyProfile: (body: { companyName?: string; contactName?: string; websiteUrl?: string }) =>
    http.patch<AppPartnerProfile>('/v1/me/app-partner', body),
  listMyApps: (limit = 50) =>
    http.get<AppPartnerApplication[]>(`/v1/me/app-partner/apps?limit=${limit}`),
  getMyApp: (id: string) =>
    http.get<AppPartnerApplicationDetail>(`/v1/me/app-partner/apps/${encodeURIComponent(id)}`),
  createMyApp: (body: CreatePartnerApplicationInput) =>
    http.post<AppPartnerApplication>('/v1/me/app-partner/apps', body),
  updateMyApp: (id: string, body: UpdatePartnerApplicationInput) =>
    http.patch<AppPartnerApplication>(`/v1/me/app-partner/apps/${encodeURIComponent(id)}`, body),
  submitMyAppForReview: (id: string) =>
    http.post<AppPartnerApplication>(
      `/v1/me/app-partner/apps/${encodeURIComponent(id)}/submit-review`,
      {},
    ),
  getMyIntegrations: () => http.get<AppPartnerIntegrations>('/v1/me/app-partner/integrations'),
  getMyActivity: () => http.get<AppPartnerActivity>('/v1/me/app-partner/activity'),
  list: () => http.get<AppPartner[]>(root),
  getAdmin: (id: string) => http.get<AppPartner>(`${root}/${encodeURIComponent(id)}`),
  listAdminApps: (id: string) =>
    http.get<AppPartnerAdminApplication[]>(`${root}/${encodeURIComponent(id)}/apps`),
  reviewAdminApp: (partnerId: string, appId: string, decision: AppPartnerReviewDecision) =>
    http.post<AppPartnerApplication & { emailDelivery: PartnerEmailDelivery }>(
      `${root}/${encodeURIComponent(partnerId)}/apps/${encodeURIComponent(appId)}/review`,
      { decision },
    ),
  create: (body: {
    companyName: string;
    contactName: string;
    contactEmail: string;
    websiteUrl?: string;
  }) => http.post<AppPartner>(root, body),
  invite: (id: string) =>
    http.post<{
      partner: AppPartner;
      invitationDelivery: { status: InvitationDeliveryStatus; message?: string };
    }>(`${root}/${encodeURIComponent(id)}/invite`),
  invitationDelivery: (id: string) =>
    http.get<{ status: InvitationDeliveryStatus; message?: string }>(
      `${root}/${encodeURIComponent(id)}/invitation-delivery`,
    ),
  activate: (id: string) =>
    http.post<{ partner: AppPartner; notification: PartnerEmailDelivery }>(
      `${root}/${encodeURIComponent(id)}/activate`,
    ),
  suspend: (id: string) => http.post<AppPartner>(`${root}/${encodeURIComponent(id)}/suspend`),
  deletePending: (id: string) =>
    http.delete<{ deleted: true; accountDeleted: boolean }>(`${root}/${encodeURIComponent(id)}`),
};
