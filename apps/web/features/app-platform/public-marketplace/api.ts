import { http } from '@/lib/api/client';

export interface PublicAppListing {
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

export const publicMarketplaceApi = {
  list: (limit = 12) =>
    http.get<PublicAppListing[]>(`/v1/app-platform/marketplace/apps?limit=${limit}`),
};
