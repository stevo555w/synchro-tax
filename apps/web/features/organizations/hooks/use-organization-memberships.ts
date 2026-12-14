'use client';

/**
 * @module organizations/hooks/use-organization-memberships
 * @description Hooks TanStack Query des adhésions organisationnelles.
 *
 * Couvre la liste, le détail, le changement de statut et la révocation.
 * Toutes les mutations restent org-scoped et utilisent `members.manage`.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  OrganizationMembershipsControllerFindByIdResponse,
  OrganizationMembershipsControllerListQuery,
  OrganizationMembershipsControllerListResponse,
  OrganizationMembershipsControllerRevokeResponse,
  OrganizationMembershipsControllerUpdateStatusBody,
  OrganizationMembershipsControllerUpdateStatusResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { organizationsKeys } from '@/lib/state/query-keys';
import type { OrganizationMutationCallbacks, OrganizationQueryOptions } from './use-organizations';

/** Charge une page d'adhésions org-scoped. */
export function useOrganizationMemberships(
  organizationId: string,
  query: OrganizationMembershipsControllerListQuery = {},
  options: OrganizationQueryOptions<OrganizationMembershipsControllerListResponse> = {},
): UseQueryResult<OrganizationMembershipsControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.memberships.list({ organizationId, ...query }),
    queryFn: () => organizationsApi.listMemberships(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge une adhésion précise de l'organisation. */
export function useOrganizationMembership(
  organizationId: string,
  membershipId: string,
  options: OrganizationQueryOptions<OrganizationMembershipsControllerFindByIdResponse> = {},
): UseQueryResult<OrganizationMembershipsControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.memberships.detail(`${organizationId}:${membershipId}`),
    queryFn: () => organizationsApi.findMembership(organizationId, membershipId),
    enabled: Boolean(organizationId && membershipId) && (options.enabled ?? true),
  });
}

/** Suspend ou réactive une adhésion. */
export function useUpdateOrganizationMembershipStatus(
  callbacks: OrganizationMutationCallbacks<OrganizationMembershipsControllerUpdateStatusResponse> = {},
): UseMutationResult<
  OrganizationMembershipsControllerUpdateStatusResponse,
  Error,
  {
    organizationId: string;
    membershipId: string;
    body: OrganizationMembershipsControllerUpdateStatusBody;
  }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, membershipId, body }) =>
      organizationsApi.updateMembershipStatus(organizationId, membershipId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.memberships.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Révoque définitivement une adhésion. */
export function useRevokeOrganizationMembership(
  callbacks: OrganizationMutationCallbacks<OrganizationMembershipsControllerRevokeResponse> = {},
): UseMutationResult<
  OrganizationMembershipsControllerRevokeResponse,
  Error,
  { organizationId: string; membershipId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, membershipId }) =>
      organizationsApi.revokeMembership(organizationId, membershipId),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.memberships.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}
