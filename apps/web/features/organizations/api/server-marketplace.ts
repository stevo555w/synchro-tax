import 'server-only';

import { cache } from 'react';
import type { OrganizationsControllerFindPublicBySlugResponse } from '@workspace/contracts';

import { isApiError } from '@/lib/api/errors';
import { serverHttp } from '@/lib/api/server';

/** Charge la fiche marketplace publique depuis le endpoint existant. */
export const getPublicOrganization = cache(
  async (slug: string): Promise<OrganizationsControllerFindPublicBySlugResponse | null> => {
    try {
      return await serverHttp.get<OrganizationsControllerFindPublicBySlugResponse>(
        `/v1/organizations/marketplace/${encodeURIComponent(slug)}`,
        { query: { includeCatalogItems: false }, redirectOn401: false },
      );
    } catch (error) {
      if (isApiError(error) && error.status === 404) return null;
      throw error;
    }
  },
);
