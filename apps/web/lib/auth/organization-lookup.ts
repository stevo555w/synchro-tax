import { cache } from 'react';

import type { Locale } from '@/i18n/routing';
import {
  isNetworkError,
  isNotFound,
  isRateLimited,
  isServerError,
  isTimeoutError,
} from '@/lib/api/errors';
import { serverRequest } from '@/lib/api/server';
import type { PublicOrganizationLookup } from '@workspace/contracts';

const LOOKUP_RETRY_DELAYS_MS = [750, 1_500] as const;

export interface AuthOrganizationLookupResult {
  organization: PublicOrganizationLookup | null;
  unavailable: boolean;
}

/**
 * Attend brièvement les erreurs transitoires du backend avant de rendre
 * un portail sans son identité visuelle.
 *
 * @param delayMs Durée de l'attente avant la prochaine tentative.
 * @returns Une promesse résolue après le délai demandé.
 */
function waitBeforeRetry(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

export const getPublicOrganizationLookup = cache(
  async (slug: string, locale: Locale): Promise<PublicOrganizationLookup | null> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await serverRequest<PublicOrganizationLookup>(
          `/v1/organizations/marketplace/${encodeURIComponent(slug)}/lookup`,
          { locale, redirectOn401: false, timeoutMs: 3_000 },
        );
      } catch (error) {
        if (isNotFound(error)) return null;

        const delayMs = LOOKUP_RETRY_DELAYS_MS[attempt];
        const isTransient =
          isNetworkError(error) ||
          isTimeoutError(error) ||
          isServerError(error) ||
          isRateLimited(error);

        if (!isTransient || delayMs === undefined) throw error;
        await waitBeforeRetry(delayMs);
      }
    }
  },
);

export async function getAuthOrganizationLookup(
  slug: string,
  locale: Locale,
): Promise<AuthOrganizationLookupResult> {
  try {
    return {
      organization: await getPublicOrganizationLookup(slug, locale),
      unavailable: false,
    };
  } catch (error) {
    if (
      isNetworkError(error) ||
      isTimeoutError(error) ||
      isServerError(error) ||
      isRateLimited(error)
    ) {
      return { organization: null, unavailable: true };
    }

    throw error;
  }
}
