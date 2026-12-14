'use client';

/**
 * @module organizations/hooks/use-organization-fiscal-years
 * @description Hooks TanStack Query des exercices fiscaux organisationnels.
 *
 * Fournit la liste, le détail, l'ouverture et la clôture des exercices.
 * Les mutations sont org-scoped et respectent les transitions serveur.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  FiscalYearsControllerCloseBody,
  FiscalYearsControllerCloseResponse,
  FiscalYearsControllerFindByIdResponse,
  FiscalYearsControllerListQuery,
  FiscalYearsControllerListResponse,
  FiscalYearsControllerOpenBody,
  FiscalYearsControllerOpenResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { organizationsKeys } from '@/lib/state/query-keys';
import type { OrganizationMutationCallbacks, OrganizationQueryOptions } from './use-organizations';

/** Liste les exercices fiscaux de l'organisation. */
export function useOrganizationFiscalYears(
  organizationId: string,
  query: FiscalYearsControllerListQuery = {},
  options: OrganizationQueryOptions<FiscalYearsControllerListResponse> = {},
): UseQueryResult<FiscalYearsControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.fiscalYears.list({ organizationId, ...query }),
    queryFn: () => organizationsApi.listFiscalYears(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge un exercice fiscal précis. */
export function useOrganizationFiscalYear(
  organizationId: string,
  fiscalYearId: string,
  options: OrganizationQueryOptions<FiscalYearsControllerFindByIdResponse> = {},
): UseQueryResult<FiscalYearsControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.fiscalYears.detail(`${organizationId}:${fiscalYearId}`),
    queryFn: () => organizationsApi.findFiscalYear(organizationId, fiscalYearId),
    enabled: Boolean(organizationId && fiscalYearId) && (options.enabled ?? true),
  });
}

/** Ouvre un exercice fiscal. */
export function useOpenOrganizationFiscalYear(
  callbacks: OrganizationMutationCallbacks<FiscalYearsControllerOpenResponse> = {},
): UseMutationResult<
  FiscalYearsControllerOpenResponse,
  Error,
  { organizationId: string; body: FiscalYearsControllerOpenBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, body }) => organizationsApi.openFiscalYear(organizationId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.fiscalYears.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Clôture un exercice fiscal. */
export function useCloseOrganizationFiscalYear(
  callbacks: OrganizationMutationCallbacks<FiscalYearsControllerCloseResponse> = {},
): UseMutationResult<
  FiscalYearsControllerCloseResponse,
  Error,
  { organizationId: string; fiscalYearId: string; body: FiscalYearsControllerCloseBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, fiscalYearId, body }) =>
      organizationsApi.closeFiscalYear(organizationId, fiscalYearId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.fiscalYears.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}
