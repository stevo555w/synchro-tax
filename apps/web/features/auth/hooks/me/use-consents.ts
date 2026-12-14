import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { userConsentsApi } from '@/features/auth/consents/api';
import { authKeys } from '@/lib/state/query-keys';

type RecordConsentBody = Parameters<typeof userConsentsApi.record>[0];

/**
 * Charge l'état courant et l'historique des consentements du compte.
 *
 * Le résultat est mis en cache sous `authKeys.consents.list()` et hérite
 * du `staleTime` global de 30 secondes. Après l'enregistrement d'un
 * consentement, invalider `authKeys.consents.all()` pour recharger la liste.
 *
 * @returns Résultat TanStack Query typé par la réponse OpenAPI des consentements.
 * @throws L'erreur API normalisée si la session est absente ou expirée.
 *
 * @example
 * ```tsx
 * const { data, isPending } = useConsents();
 * const consentItems = data?.items ?? [];
 * ```
 */
export function useConsents() {
  return useQuery({
    queryKey: authKeys.consents.list(),
    queryFn: () => userConsentsApi.list(),
  });
}

/**
 * Enregistre l'acceptation d'une version de consentement présentée.
 *
 * Une répétition du même type/version est traitée de façon idempotente par
 * le backend. À la réussite, l'état et l'historique sont rechargés.
 *
 * @returns Mutation prenant le DTO OpenAPI `UserConsentsControllerRecordBody`.
 * @throws L'erreur API normalisée si la version ne correspond pas à celle
 *   attendue ou si la session a expiré.
 *
 * @example
 * ```tsx
 * const record = useRecordConsent();
 * await record.mutateAsync(consentPayload);
 * ```
 */
export function useRecordConsent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: RecordConsentBody) => userConsentsApi.record(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.consents.all() });
    },
  });
}
