'use client';

/**
 * @module organizations/hooks/use-organization-grants
 * @description Hooks TanStack Query des grants d'accès organisationnels.
 *
 * Couvre la liste, le détail, la création et la révocation des grants.
 * Une création/révocation doit rester limitée au scope de l'organisation.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AccessGrantsControllerCreateBody,
  AccessGrantsControllerCreateResponse,
  AccessGrantsControllerFindByIdResponse,
  AccessGrantsControllerListQuery,
  AccessGrantsControllerListResponse,
  AccessGrantsControllerRevokeResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { organizationsKeys } from '@/lib/state/query-keys';
import type { OrganizationMutationCallbacks, OrganizationQueryOptions } from './use-organizations';

/** Liste les grants d'accès de l'organisation. */
export function useOrganizationGrants(
  organizationId: string,
  query: AccessGrantsControllerListQuery = {},
  options: OrganizationQueryOptions<AccessGrantsControllerListResponse> = {},
): UseQueryResult<AccessGrantsControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.grants.list({ organizationId, ...query }),
    queryFn: () => organizationsApi.listGrants(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge un grant précis appartenant à l'organisation. */
export function useOrganizationGrant(
  organizationId: string,
  grantId: string,
  options: OrganizationQueryOptions<AccessGrantsControllerFindByIdResponse> = {},
): UseQueryResult<AccessGrantsControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.grants.detail(`${organizationId}:${grantId}`),
    queryFn: () => organizationsApi.findGrant(organizationId, grantId),
    enabled: Boolean(organizationId && grantId) && (options.enabled ?? true),
  });
}

/** Attribue un grant à un membership de l'organisation. */
export function useCreateOrganizationGrant(
  callbacks: OrganizationMutationCallbacks<AccessGrantsControllerCreateResponse> = {},
): UseMutationResult<
  AccessGrantsControllerCreateResponse,
  Error,
  { organizationId: string; membershipId: string; body: AccessGrantsControllerCreateBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, membershipId, body }) =>
      organizationsApi.createGrant(organizationId, membershipId, body),
    onSuccess: async (data, variables) => {
      await queryClient.invalidateQueries({
        queryKey: organizationsKeys.grants.list({ organizationId: variables.organizationId }),
      });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Révoque un grant d'accès de l'organisation. */
export function useRevokeOrganizationGrant(
  callbacks: OrganizationMutationCallbacks<AccessGrantsControllerRevokeResponse> = {},
): UseMutationResult<
  AccessGrantsControllerRevokeResponse,
  Error,
  { organizationId: string; grantId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, grantId }) =>
      organizationsApi.revokeGrant(organizationId, grantId),
    onSuccess: async (data, variables) => {
      await queryClient.invalidateQueries({
        queryKey: organizationsKeys.grants.list({ organizationId: variables.organizationId }),
      });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}
