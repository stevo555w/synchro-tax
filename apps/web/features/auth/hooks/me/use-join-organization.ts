'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { authApi } from '@/features/auth/api/api';
import { authKeys, meKeys } from '@/lib/state/query-keys';

/**
 * Rattache le compte courant à l'organisation portée par la session du portail.
 *
 * L'identifiant d'organisation n'est pas fourni par le navigateur : le backend
 * déduit le contexte de la session et traite les répétitions sans effet.
 * Après succès, les organisations, permissions et profil sont invalidés.
 *
 * @returns Mutation sans variable, avec la réponse OpenAPI du rattachement.
 * @throws L'erreur API normalisée si la session ou le contexte portail est invalide.
 *
 * @example
 * ```tsx
 * const joinOrganization = useJoinOrganization();
 * await joinOrganization.mutateAsync();
 * ```
 */
export function useJoinOrganization() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: authApi.joinOrganization,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: meKeys.organizations() }),
        queryClient.invalidateQueries({ queryKey: meKeys.all }),
        queryClient.invalidateQueries({ queryKey: authKeys.me() }),
      ]);
    },
  });
}
