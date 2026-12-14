'use client';

/**
 * @module organizations/hooks/use-organization-verifications
 * @description Hooks TanStack Query de l'historique append-only des vérifications.
 *
 * Les lignes ne sont jamais modifiées après création; elles sont listées,
 * consultées individuellement ou chargées par leur dernier type.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  OrganizationVerificationsControllerCreateBody,
  OrganizationVerificationsControllerCreateResponse,
  OrganizationVerificationsControllerFindByIdResponse,
  OrganizationVerificationsControllerFindLatestByTypePathParams,
  OrganizationVerificationsControllerFindLatestByTypeResponse,
  OrganizationVerificationsControllerListQuery,
  OrganizationVerificationsControllerListResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { organizationsKeys } from '@/lib/state/query-keys';
import type { OrganizationMutationCallbacks, OrganizationQueryOptions } from './use-organizations';

/** Liste l'historique append-only des vérifications. */
export function useOrganizationVerifications(
  organizationId: string,
  query: OrganizationVerificationsControllerListQuery = {},
  options: OrganizationQueryOptions<OrganizationVerificationsControllerListResponse> = {},
): UseQueryResult<OrganizationVerificationsControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.verifications.list({ organizationId, ...query }),
    queryFn: () => organizationsApi.listVerifications(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge une vérification précise de l'organisation. */
export function useOrganizationVerification(
  organizationId: string,
  verificationId: string,
  options: OrganizationQueryOptions<OrganizationVerificationsControllerFindByIdResponse> = {},
): UseQueryResult<OrganizationVerificationsControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.verifications.detail(`${organizationId}:${verificationId}`),
    queryFn: () => organizationsApi.findVerification(organizationId, verificationId),
    enabled: Boolean(organizationId && verificationId) && (options.enabled ?? true),
  });
}

/** Charge la dernière vérification d'un type donné. */
export function useLatestOrganizationVerification(
  organizationId: string,
  checkType: OrganizationVerificationsControllerFindLatestByTypePathParams['checkType'],
  options: OrganizationQueryOptions<OrganizationVerificationsControllerFindLatestByTypeResponse> = {},
): UseQueryResult<OrganizationVerificationsControllerFindLatestByTypeResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.verifications.detail(`${organizationId}:${checkType}`),
    queryFn: () => organizationsApi.findLatestVerificationByType(organizationId, checkType),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Ajoute une vérification append-only. */
export function useCreateOrganizationVerification(
  callbacks: OrganizationMutationCallbacks<OrganizationVerificationsControllerCreateResponse> = {},
): UseMutationResult<
  OrganizationVerificationsControllerCreateResponse,
  Error,
  { organizationId: string; body: OrganizationVerificationsControllerCreateBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, body }) =>
      organizationsApi.createVerification(organizationId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.verifications.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}
