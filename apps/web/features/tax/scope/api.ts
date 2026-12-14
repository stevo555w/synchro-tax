import { http } from '@/lib/api/client';

import type { PlatformTaxScopeResponseDto, SetPlatformTaxScopeRequest } from '@workspace/contracts';

const TAX_SCOPE_ENDPOINT = '/v1/me/tax-scope';

/**
 * HTTP facade for reading and updating the tax scope of the current session.
 */
export const taxScopeApi = {
  /** Reads the active country, fixed assignment, and selection capability. */
  get(): Promise<PlatformTaxScopeResponseDto> {
    return http.get<PlatformTaxScopeResponseDto>(TAX_SCOPE_ENDPOINT);
  },

  /**
   * Persists a country selection or returns the session to global scope.
   *
   * @param body ISO alpha-2 country code, or `null` for supranational scope.
   * @returns The scope accepted and persisted by the backend.
   */
  set(body: SetPlatformTaxScopeRequest): Promise<PlatformTaxScopeResponseDto> {
    return http.patch<PlatformTaxScopeResponseDto>(TAX_SCOPE_ENDPOINT, body);
  },
};
