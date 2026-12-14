'use client';

import { useQuery } from '@tanstack/react-query';

import { authApi } from '@/features/auth/api/api';
import { meKeys } from '@/lib/state/query-keys';

/**
 * Charge les permissions effectives du compte pour une organisation.
 *
 * Chaque organisation a une query distincte. Sans identifiant, la query
 * reste désactivée et aucun appel API n'est envoyé.
 *
 * @param organizationId UUID de l'organisation cible; `undefined` désactive
 *   la query.
 * @returns Résultat TanStack Query avec `{ permissions: string[] }`.
 * @throws L'erreur API normalisée en cas d'échec de la requête.
 *
 * @example
 * ```tsx
 * const { data } = useMyPermissions(activeOrganizationId);
 * const permissions = new Set(data?.permissions ?? []);
 * ```
 */
export function useMyPermissions(organizationId?: string) {
  return useQuery({
    queryKey: organizationId
      ? meKeys.permissions(organizationId)
      : [...meKeys.all, 'permissions', 'disabled'],
    enabled: Boolean(organizationId),
    queryFn: () => {
      if (!organizationId) {
        throw new Error('organizationId is required to load organization permissions');
      }
      return authApi.myPermissions(organizationId);
    },
  });
}

/**
 * Charge les permissions globales issues des rôles plateforme actifs.
 *
 * Ces permissions sont distinctes des permissions d'organisation et ont
 * leur propre entrée de cache.
 *
 * @returns Résultat TanStack Query avec les permissions plateforme.
 * @throws L'erreur API normalisée si la session est absente ou expirée.
 *
 * @example
 * ```tsx
 * const { data } = useMyPlatformPermissions();
 * ```
 */
export function useMyPlatformPermissions() {
  return useQuery({
    queryKey: meKeys.platformPermissions(),
    queryFn: () => authApi.myPlatformPermissions(),
  });
}
