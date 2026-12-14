/**
 * TanStack Query accessors for an organization's administrative links.
 *
 * The organization ID partitions the client cache and is sent only to
 * the org-scoped routes declared by the API.
 */
'use client';

import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';

import type {
  OrganizationAuthoritiesControllerCreateBody,
  OrganizationAuthoritiesControllerCreateResponse,
  OrganizationAuthoritiesControllerDeregisterResponse,
  OrganizationAuthoritiesControllerUpdateBody,
  OrganizationAuthoritiesControllerUpdateResponse,
  PlatformOrganizationsControllerFindAuthorityResponse,
  PlatformOrganizationsControllerListAuthoritiesResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { platformOrganizationsApi } from '@/features/organizations/api/platform';
import { organizationsKeys, platformOrganizationsKeys } from '@/lib/state/query-keys';

type QueryOptions<TData> = Omit<UseQueryOptions<TData, Error>, 'queryKey' | 'queryFn'>;

function invalidateOrganizationAuthorityCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  organizationId: string,
) {
  void queryClient.invalidateQueries({
    queryKey: organizationsKeys.authorities.all(organizationId),
  });
  void queryClient.invalidateQueries({
    queryKey: platformOrganizationsKeys.authorities.all(organizationId),
  });
  void queryClient.invalidateQueries({
    queryKey: organizationsKeys.organizationDetail(organizationId),
  });
}

/** Charge en lecture plateforme tous les rattachements actifs et historiques. */
export function useOrganizationAuthorities(
  organizationId: string,
  query: {
    limit?: number;
    cursor?: string;
    status?: 'active' | 'suspended' | 'deregistered';
    kind?: 'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
    isPrimary?: 'true' | 'false';
    q?: string;
  } = {},
  options: QueryOptions<PlatformOrganizationsControllerListAuthoritiesResponse> = {},
) {
  return useQuery({
    ...options,
    queryKey: [...platformOrganizationsKeys.authorities.list(organizationId), query],
    queryFn: () => platformOrganizationsApi.listAuthorities(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge en lecture plateforme la fiche complète d'un rattachement. */
export function useOrganizationAuthority(
  organizationId: string,
  organizationAuthorityId: string,
  options: QueryOptions<PlatformOrganizationsControllerFindAuthorityResponse> = {},
) {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.authorities.detail(organizationId, organizationAuthorityId),
    queryFn: () => platformOrganizationsApi.findAuthority(organizationId, organizationAuthorityId),
    enabled: Boolean(organizationId && organizationAuthorityId) && (options.enabled ?? true),
  });
}

/** Ajoute un rattachement avec ses ressources dépendantes initiales. */
export function useCreateOrganizationAuthority() {
  const queryClient = useQueryClient();
  return useMutation<
    OrganizationAuthoritiesControllerCreateResponse,
    Error,
    { organizationId: string; body: OrganizationAuthoritiesControllerCreateBody }
  >({
    mutationFn: ({ organizationId, body }) =>
      organizationsApi.createAuthority(organizationId, body),
    onSuccess: (_data, { organizationId }) =>
      invalidateOrganizationAuthorityCaches(queryClient, organizationId),
  });
}

/** Met à jour le rattachement, y compris le transfert de priorité principale. */
export function useUpdateOrganizationAuthority() {
  const queryClient = useQueryClient();
  return useMutation<
    OrganizationAuthoritiesControllerUpdateResponse,
    Error,
    {
      organizationId: string;
      organizationAuthorityId: string;
      body: OrganizationAuthoritiesControllerUpdateBody;
    }
  >({
    mutationFn: ({ organizationId, organizationAuthorityId, body }) =>
      organizationsApi.updateAuthority(organizationId, organizationAuthorityId, body),
    onSuccess: (_data, { organizationId }) =>
      invalidateOrganizationAuthorityCaches(queryClient, organizationId),
  });
}

/** Radie un rattachement sans effacer ses identifiants ni l'historique des régimes. */
export function useDeregisterOrganizationAuthority() {
  const queryClient = useQueryClient();
  return useMutation<
    OrganizationAuthoritiesControllerDeregisterResponse,
    Error,
    { organizationId: string; organizationAuthorityId: string }
  >({
    mutationFn: ({ organizationId, organizationAuthorityId }) =>
      organizationsApi.deregisterAuthority(organizationId, organizationAuthorityId),
    onSuccess: (_data, { organizationId }) =>
      invalidateOrganizationAuthorityCaches(queryClient, organizationId),
  });
}
