import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { userSessionsApi } from '@/features/auth/sessions/api';
import { authKeys } from '@/lib/state/query-keys';

type SessionsListQuery = NonNullable<Parameters<typeof userSessionsApi.list>[0]>;
type RevokeSessionVariables = {
  id: Parameters<typeof userSessionsApi.revoke>[0];
  body?: Parameters<typeof userSessionsApi.revoke>[1];
};
type RevokeOtherSessionsBody = Parameters<typeof userSessionsApi.revokeOthers>[0];

/**
 * Charge les sessions du compte courant et met chaque variante de filtre
 * en cache sous `authKeys.sessions`. Les mutations de session doivent
 * invalider cette racine pour rafraîchir la liste.
 *
 * La requête hérite du `staleTime` global de 30 secondes du QueryProvider.
 *
 * @param query Filtres de `GET /v1/me/sessions`, notamment
 *   `includeRevoked`. Défaut : `{}`.
 * @returns Résultat TanStack Query typé par la réponse OpenAPI de sessions.
 * @throws L'erreur API normalisée si la session est absente ou expirée.
 *
 * @example
 * ```tsx
 * const { data, isPending } = useSessions({ includeRevoked: false });
 * ```
 */
export function useSessions(query: SessionsListQuery = {}) {
  return useQuery({
    queryKey: authKeys.sessions.list({ ...query }),
    queryFn: () => userSessionsApi.list(query),
  });
}

/**
 * Révoque une session du compte courant, puis actualise la liste.
 *
 * @returns Mutation recevant l'identifiant de session et le motif d'audit
 *   facultatif.
 * @throws L'erreur API normalisée si la session cible est introuvable,
 *   n'appartient pas au compte ou si la session courante a expiré.
 *
 * @example
 * ```tsx
 * const revoke = useRevokeSession();
 * await revoke.mutateAsync({ id: sessionId, body: { reason: 'user_revocation' } });
 * ```
 */
export function useRevokeSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, body }: RevokeSessionVariables) => userSessionsApi.revoke(id, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.sessions.all() });
    },
  });
}

/**
 * Révoque toutes les autres sessions, en conservant la session courante.
 *
 * @returns Mutation recevant un motif d'audit facultatif.
 * @throws L'erreur API normalisée si la session courante est absente ou expirée.
 *
 * @example
 * ```tsx
 * const revokeOthers = useRevokeOtherSessions();
 * await revokeOthers.mutateAsync({});
 * ```
 */
export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: RevokeOtherSessionsBody = {}) => userSessionsApi.revokeOthers(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.sessions.all() });
    },
  });
}
