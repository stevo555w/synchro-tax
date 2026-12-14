'use client';

/**
 * @module organizations/hooks/use-organization-identifiers
 * @description Hooks TanStack Query des identifiants officiels d'une organisation.
 *
 * Couvre la liste paginée, le détail, la création, la modification, la
 * désactivation et l'enregistrement de vérification des identifiants.
 *
 * Dépend de `organizationsApi`, `organizationsKeys` et des types OpenAPI
 * `OrganizationIdentifiersController*`.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  OrganizationIdentifiersControllerCreateBody,
  OrganizationIdentifiersControllerCreateResponse,
  OrganizationIdentifiersControllerDeactivateResponse,
  OrganizationIdentifiersControllerFindByIdResponse,
  OrganizationIdentifiersControllerListQuery,
  OrganizationIdentifiersControllerListResponse,
  OrganizationIdentifiersControllerUpdateBody,
  OrganizationIdentifiersControllerUpdateResponse,
  OrganizationIdentifiersControllerVerifyBody,
  OrganizationIdentifiersControllerVerifyResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { organizationsKeys } from '@/lib/state/query-keys';
import type { OrganizationMutationCallbacks, OrganizationQueryOptions } from './use-organizations';

/** Liste les identifiants officiels org-scoped avec filtres et curseur. */
export function useOrganizationIdentifiers(
  organizationId: string,
  query: OrganizationIdentifiersControllerListQuery = {},
  options: OrganizationQueryOptions<OrganizationIdentifiersControllerListResponse> = {},
): UseQueryResult<OrganizationIdentifiersControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.identifiers.list({ organizationId, ...query }),
    queryFn: () => organizationsApi.listIdentifiers(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge un identifiant officiel précis de l'organisation. */
export function useOrganizationIdentifier(
  organizationId: string,
  identifierId: string,
  options: OrganizationQueryOptions<OrganizationIdentifiersControllerFindByIdResponse> = {},
): UseQueryResult<OrganizationIdentifiersControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.identifiers.detail(`${organizationId}:${identifierId}`),
    queryFn: () => organizationsApi.findIdentifier(organizationId, identifierId),
    enabled: Boolean(organizationId && identifierId) && (options.enabled ?? true),
  });
}

/** Crée un identifiant officiel et invalide la liste correspondante. */
export function useCreateOrganizationIdentifier(
  callbacks: OrganizationMutationCallbacks<OrganizationIdentifiersControllerCreateResponse> = {},
): UseMutationResult<
  OrganizationIdentifiersControllerCreateResponse,
  Error,
  { organizationId: string; body: OrganizationIdentifiersControllerCreateBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, body }) =>
      organizationsApi.createIdentifier(organizationId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.identifiers.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Modifie un identifiant officiel et invalide sa ressource. */
export function useUpdateOrganizationIdentifier(
  callbacks: OrganizationMutationCallbacks<OrganizationIdentifiersControllerUpdateResponse> = {},
): UseMutationResult<
  OrganizationIdentifiersControllerUpdateResponse,
  Error,
  {
    organizationId: string;
    identifierId: string;
    body: OrganizationIdentifiersControllerUpdateBody;
  }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, identifierId, body }) =>
      organizationsApi.updateIdentifier(organizationId, identifierId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.identifiers.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Désactive un identifiant sans supprimer son historique d'audit. */
export function useDeactivateOrganizationIdentifier(
  callbacks: OrganizationMutationCallbacks<OrganizationIdentifiersControllerDeactivateResponse> = {},
): UseMutationResult<
  OrganizationIdentifiersControllerDeactivateResponse,
  Error,
  { organizationId: string; identifierId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, identifierId }) =>
      organizationsApi.deactivateIdentifier(organizationId, identifierId),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.identifiers.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Vérifie un identifiant et invalide les identifiants et vérifications. */
export function useVerifyOrganizationIdentifier(
  callbacks: OrganizationMutationCallbacks<OrganizationIdentifiersControllerVerifyResponse> = {},
): UseMutationResult<
  OrganizationIdentifiersControllerVerifyResponse,
  Error,
  {
    organizationId: string;
    identifierId: string;
    body: OrganizationIdentifiersControllerVerifyBody;
  }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, identifierId, body }) =>
      organizationsApi.verifyIdentifier(organizationId, identifierId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.identifiers.all() });
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.verifications.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}
