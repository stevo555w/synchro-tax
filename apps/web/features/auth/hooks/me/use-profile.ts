'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { authApi } from '@/features/auth/api/api';
import { authKeys } from '@/lib/state/query-keys';

type UpdateProfileBody = Parameters<typeof authApi.updateProfile>[0];

/**
 * Charge le profil du compte courant depuis `GET /v1/me`.
 *
 * Le profil est partagé sous `authKeys.me()` avec les données hydratées
 * au login. Le QueryProvider définit sa durée de fraîcheur et les flows
 * qui changent l'identité invalident cette même clé.
 *
 * @returns Résultat TanStack Query typé par `MeControllerProfileResponse`.
 * @throws L'erreur API normalisée si la session est absente ou expirée.
 *
 * @example
 * ```tsx
 * const { data: profile, isPending } = useProfile();
 * ```
 */
export function useProfile() {
  return useQuery({
    queryKey: authKeys.me(),
    queryFn: () => authApi.me(),
  });
}

/**
 * Modifie les champs autorisés du profil courant (`PATCH /v1/me`).
 *
 * Met immédiatement à jour le cache avec la réponse du backend, puis
 * invalide la query pour garder le profil en accord avec la session serveur.
 *
 * @returns Mutation TanStack Query prenant les champs OpenAPI modifiables
 *   (`fullName`, `locale`).
 * @throws L'erreur API normalisée si le DTO est invalide ou la session absente.
 *
 * @example
 * ```tsx
 * const updateProfile = useUpdateProfile();
 * await updateProfile.mutateAsync({ fullName: 'Amina' });
 * ```
 */
export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: UpdateProfileBody) => authApi.updateProfile(body),
    onSuccess: async (profile) => {
      queryClient.setQueryData(authKeys.me(), profile);
      await queryClient.invalidateQueries({ queryKey: authKeys.me() });
    },
  });
}
