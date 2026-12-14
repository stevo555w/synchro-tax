'use client';

import { useQuery } from '@tanstack/react-query';

import { authApi } from '@/features/auth/api/api';
import { meKeys } from '@/lib/state/query-keys';

type MyOrganizationsResponse = Awaited<ReturnType<typeof authApi.myOrganizations>>;

/**
 * Charge la liste des organisations auxquelles le compte courant a accès.
 *
 * Une organisation peut produire plusieurs éléments (par exemple accès
 * staff et client) ; conserver la clé métier `(id, kind)` pour l'affichage.
 * La query utilise la clé `meKeys.organizations()` partagée avec les flows
 * d'hydratation et de rattachement d'organisation.
 *
 * @param options.initialData Organisations déjà chargées côté serveur
 *   (facultatif), réutilisées pour éviter un appel au montage.
 * @returns Résultat TanStack Query typé par la réponse OpenAPI. `items`
 *   peut être vide pour un compte sans rattachement.
 * @throws L'erreur API normalisée si la session est absente ou expirée.
 *
 * @example
 * ```tsx
 * const { data, isPending } = useMyOrganizations();
 * const organizations = data?.items ?? [];
 * ```
 */
export function useMyOrganizations(options: { initialData?: MyOrganizationsResponse } = {}) {
  return useQuery({
    queryKey: meKeys.organizations(),
    queryFn: () => authApi.myOrganizations(),
    initialData: options.initialData,
  });
}
