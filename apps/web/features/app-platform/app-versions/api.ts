import { http } from '@/lib/api/client';
import type { PlatformAppVersion } from '../app-listings/api';

const root = '/v1/platform/app-platform/app-versions';

export const appVersionsApi = {
  list: (limit = 500) => http.get<PlatformAppVersion[]>(`${root}?limit=${limit}`),
  get: (id: string) => http.get<PlatformAppVersion>(`${root}/${encodeURIComponent(id)}`),
};
