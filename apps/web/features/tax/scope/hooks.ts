'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { PlatformTaxScopeResponseDto, SetPlatformTaxScopeRequest } from '@workspace/contracts';

import { meKeys, taxKeys } from '@/lib/state/query-keys';

import { taxScopeApi } from './api';

type TaxScopeQueryOptions = Omit<
  UseQueryOptions<PlatformTaxScopeResponseDto, Error>,
  'queryKey' | 'queryFn'
>;

/**
 * Loads the authoritative tax scope associated with the current session.
 *
 * @param options Query options such as conditional `enabled` state.
 * @returns Scope data and the normal TanStack Query loading/error states.
 */
export function useTaxScope(
  options: TaxScopeQueryOptions = {},
): UseQueryResult<PlatformTaxScopeResponseDto, Error> {
  return useQuery({
    ...options,
    queryKey: meKeys.taxScope(),
    queryFn: () => taxScopeApi.get(),
  });
}

/**
 * Persists a scope change and immediately updates the session-scope cache.
 *
 * @returns Typed mutation result; backend authorization errors remain exposed.
 */
export function useSetTaxScope(): UseMutationResult<
  PlatformTaxScopeResponseDto,
  Error,
  SetPlatformTaxScopeRequest
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body) => taxScopeApi.set(body),
    onSuccess: async (scope) => {
      queryClient.setQueryData(meKeys.taxScope(), scope);
      await queryClient.invalidateQueries({ queryKey: taxKeys.all });
    },
  });
}
