'use client';

/**
 * @module organizations/hooks/use-organization-assets
 * @description Hook TanStack Query pour la suppression des assets d'organisation.
 *
 * Ce hook ne gère que le nettoyage serveur d'un asset temporaire ou orphelin.
 * Les uploads restent orchestrés par la façade `organizationsApi.uploadAsset`,
 * car ils utilisent le transport multipart et les callbacks de rollback.
 */

import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import * as organizationsApi from '@/features/organizations/api';

/**
 * Supprime un asset temporaire ou orphelin.
 *
 * @returns Mutation dont la variable est l'identifiant de l'asset.
 * @throws L'erreur API du endpoint `DELETE /v1/organizations/assets/:assetId`.
 */
export function useDeleteOrganizationAsset(): UseMutationResult<void, Error, string> {
  return useMutation({
    mutationFn: organizationsApi.deleteAsset,
  });
}
