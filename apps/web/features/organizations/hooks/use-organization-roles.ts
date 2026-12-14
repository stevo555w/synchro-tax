'use client';

/**
 * Hooks TanStack Query des rôles personnalisés org-scoped.
 *
 * Ces hooks utilisent uniquement `/v1/organizations/:organizationId/roles`.
 * Les administrateurs plateforme peuvent lire cette surface avec
 * `platform.manage_users`; les mutations exigent `members.manage` dans
 * l'organisation propriétaire.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
  type UseQueryOptions,
} from '@tanstack/react-query';

import type {
  OrganizationRolesControllerCreateBody,
  OrganizationRolesControllerCreateResponse,
  OrganizationRolesControllerFindByIdResponse,
  OrganizationRolesControllerListPermissionsResponse,
  OrganizationRolesControllerListQuery,
  OrganizationRolesControllerListResponse,
  OrganizationRolesControllerSetPermissionsBody,
  OrganizationRolesControllerSetPermissionsResponse,
  OrganizationRolesControllerUpdateBody,
  OrganizationRolesControllerUpdateResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';
import { organizationsKeys } from '@/lib/state/query-keys';

export type OrganizationRoleQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  'queryKey' | 'queryFn'
>;

export interface OrganizationRoleMutationCallbacks<TData> {
  onSuccess?: (data: TData) => void | Promise<void>;
  onError?: (error: Error) => void;
}

function useOrganizationRoleMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKey: (variables: TVariables) => readonly unknown[],
  callbacks: OrganizationRoleMutationCallbacks<TData> = {},
): UseMutationResult<TData, Error, TVariables> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async (data, variables) => {
      await queryClient.invalidateQueries({ queryKey: invalidationKey(variables) });
      await callbacks.onSuccess?.(data);
    },
    onError: (error) => callbacks.onError?.(error),
  });
}

/** Charge une page de rôles personnalisés de l'organisation. */
export function useOrganizationRoles(
  organizationId: string,
  query: OrganizationRolesControllerListQuery = {},
  options: OrganizationRoleQueryOptions<OrganizationRolesControllerListResponse> = {},
): UseQueryResult<OrganizationRolesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.roles.list(organizationId, { ...query }),
    queryFn: () => organizationsApi.listRoles(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge le détail d'un rôle personnalisé de l'organisation. */
export function useOrganizationRole(
  organizationId: string,
  roleId: string,
  options: OrganizationRoleQueryOptions<OrganizationRolesControllerFindByIdResponse> = {},
): UseQueryResult<OrganizationRolesControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.roles.detail(organizationId, roleId),
    queryFn: () => organizationsApi.getRole(organizationId, roleId),
    enabled: Boolean(organizationId && roleId) && (options.enabled ?? true),
  });
}

/** Charge les permissions assignées à un rôle personnalisé. */
export function useOrganizationRolePermissions(
  organizationId: string,
  roleId: string,
  options: OrganizationRoleQueryOptions<OrganizationRolesControllerListPermissionsResponse> = {},
): UseQueryResult<OrganizationRolesControllerListPermissionsResponse> {
  return useQuery({
    ...options,
    queryKey: organizationsKeys.roles.permissions(organizationId, roleId),
    queryFn: () => organizationsApi.listRolePermissions(organizationId, roleId),
    enabled: Boolean(organizationId && roleId) && (options.enabled ?? true),
  });
}

/** Crée un rôle personnalisé dans l'organisation. */
export function useCreateOrganizationRole(
  callbacks: OrganizationRoleMutationCallbacks<OrganizationRolesControllerCreateResponse> = {},
): UseMutationResult<
  OrganizationRolesControllerCreateResponse,
  Error,
  { organizationId: string; body: OrganizationRolesControllerCreateBody }
> {
  return useOrganizationRoleMutation(
    ({ organizationId, body }) => organizationsApi.createRole(organizationId, body),
    (variables) => organizationsKeys.roles.organization(variables.organizationId),
    callbacks,
  );
}

/** Modifie le libellé d'un rôle personnalisé. */
export function useUpdateOrganizationRole(
  callbacks: OrganizationRoleMutationCallbacks<OrganizationRolesControllerUpdateResponse> = {},
): UseMutationResult<
  OrganizationRolesControllerUpdateResponse,
  Error,
  { organizationId: string; roleId: string; body: OrganizationRolesControllerUpdateBody }
> {
  return useOrganizationRoleMutation(
    ({ organizationId, roleId, body }) => organizationsApi.updateRole(organizationId, roleId, body),
    (variables) => organizationsKeys.roles.organization(variables.organizationId),
    callbacks,
  );
}

/** Remplace atomiquement les permissions d'un rôle personnalisé. */
export function useReplaceOrganizationRolePermissions(
  callbacks: OrganizationRoleMutationCallbacks<OrganizationRolesControllerSetPermissionsResponse> = {},
): UseMutationResult<
  OrganizationRolesControllerSetPermissionsResponse,
  Error,
  { organizationId: string; roleId: string; body: OrganizationRolesControllerSetPermissionsBody }
> {
  return useOrganizationRoleMutation(
    ({ organizationId, roleId, body }) =>
      organizationsApi.replaceRolePermissions(organizationId, roleId, body),
    (variables) => organizationsKeys.roles.permissions(variables.organizationId, variables.roleId),
    callbacks,
  );
}

/** Supprime normalement un rôle personnalisé non référencé. */
export function useDeleteOrganizationRole(
  callbacks: OrganizationRoleMutationCallbacks<void> = {},
): UseMutationResult<void, Error, { organizationId: string; roleId: string }> {
  return useOrganizationRoleMutation(
    ({ organizationId, roleId }) => organizationsApi.deleteRole(organizationId, roleId),
    (variables) => organizationsKeys.roles.organization(variables.organizationId),
    callbacks,
  );
}
