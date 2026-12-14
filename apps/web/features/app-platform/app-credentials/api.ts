import { http } from '@/lib/api/client';
import type { PlatformAppCredential } from '../app-listings/api';

const root = '/v1/platform/app-platform/app-credentials';

export const appCredentialsApi = {
  list: (limit = 200) => http.get<PlatformAppCredential[]>(`${root}?limit=${limit}`),
  get: (id: string) =>
    http.get<PlatformAppCredential & { secret_available: false }>(
      `${root}/${encodeURIComponent(id)}`,
    ),
};
