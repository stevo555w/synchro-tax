'use client';

/**
 * @module organizations/hooks/use-organization-invitations
 * @description Hooks TanStack Query des invitations organisationnelles.
 *
 * Couvre la liste, le détail, la création, la modification et la révocation.
 * Les réponses ne contiennent jamais le hash du jeton d'invitation.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  InvitationsControllerCreateBody,
  InvitationsControllerCreateResponse,
  InvitationsControllerFindByIdResponse,
  InvitationsControllerListQuery,
  InvitationsControllerListResponse,
  InvitationsControllerRevokeResponse,
  InvitationsControllerUpdateBody,
  InvitationsControllerUpdateResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { organizationsKeys } from '@/lib/state/query-keys';
import type { OrganizationMutationCallbacks, OrganizationQueryOptions } from './use-organizations';

/** Liste les invitations de l'organisation. */
export function useOrganizationInvitations(
  organizationId: string,
  query: InvitationsControllerListQuery = {},
  options: OrganizationQueryOptions<InvitationsControllerListResponse> = {},
): UseQueryResult<InvitationsControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.invitations.list({ organizationId, ...query }),
    queryFn: () => organizationsApi.listInvitations(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge une invitation précise sans retourner son token. */
export function useOrganizationInvitation(
  organizationId: string,
  invitationId: string,
  options: OrganizationQueryOptions<InvitationsControllerFindByIdResponse> = {},
): UseQueryResult<InvitationsControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.invitations.detail(`${organizationId}:${invitationId}`),
    queryFn: () => organizationsApi.findInvitation(organizationId, invitationId),
    enabled: Boolean(organizationId && invitationId) && (options.enabled ?? true),
  });
}

/** Crée une invitation. */
export function useCreateOrganizationInvitation(
  callbacks: OrganizationMutationCallbacks<InvitationsControllerCreateResponse> = {},
): UseMutationResult<
  InvitationsControllerCreateResponse,
  Error,
  { organizationId: string; body: InvitationsControllerCreateBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, body }) =>
      organizationsApi.createInvitation(organizationId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.invitations.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Modifie une invitation en attente. */
export function useUpdateOrganizationInvitation(
  callbacks: OrganizationMutationCallbacks<InvitationsControllerUpdateResponse> = {},
): UseMutationResult<
  InvitationsControllerUpdateResponse,
  Error,
  { organizationId: string; invitationId: string; body: InvitationsControllerUpdateBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, invitationId, body }) =>
      organizationsApi.updateInvitation(organizationId, invitationId, body),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.invitations.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}

/** Révoque une invitation. */
export function useRevokeOrganizationInvitation(
  callbacks: OrganizationMutationCallbacks<InvitationsControllerRevokeResponse> = {},
): UseMutationResult<
  InvitationsControllerRevokeResponse,
  Error,
  { organizationId: string; invitationId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, invitationId }) =>
      organizationsApi.revokeInvitation(organizationId, invitationId),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: organizationsKeys.invitations.all() });
      await callbacks.onSuccess?.(data);
    },
    onError: callbacks.onError,
  });
}
