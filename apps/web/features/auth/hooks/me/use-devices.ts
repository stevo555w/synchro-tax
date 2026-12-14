import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { devicesApi } from '@/features/auth/devices/api';
import { authKeys } from '@/lib/state/query-keys';

type DevicesListQuery = NonNullable<Parameters<typeof devicesApi.list>[0]>;
type RegisterDeviceBody = Parameters<typeof devicesApi.register>[0];
type UpdateDeviceVariables = {
  id: Parameters<typeof devicesApi.update>[0];
  body: Parameters<typeof devicesApi.update>[1];
};
type HeartbeatDeviceVariables = {
  id: Parameters<typeof devicesApi.heartbeat>[0];
  body?: Parameters<typeof devicesApi.heartbeat>[1];
};
type RevokeDeviceVariables = {
  id: Parameters<typeof devicesApi.revoke>[0];
  body?: Parameters<typeof devicesApi.revoke>[1];
};
type RevokeOtherDevicesBody = Parameters<typeof devicesApi.revokeAllOther>[0];

/**
 * Charge les appareils du compte courant et met chaque variante de filtre
 * en cache sous `authKeys.devices`. Les mutations d'appareil invalident
 * cette racine pour actualiser les listes concernées.
 *
 * La requête hérite du `staleTime` global de 30 secondes du QueryProvider.
 *
 * @param query Filtres OpenAPI de `GET /v1/me/devices`, notamment la
 *   plateforme et l'inclusion des appareils révoqués. Défaut : `{}`.
 * @returns Résultat TanStack Query typé par la réponse OpenAPI des appareils.
 * @throws L'erreur API normalisée si les filtres sont invalides ou si la
 *   session est absente ou expirée.
 *
 * @example
 * ```tsx
 * const { data, isPending } = useDevices({ includeRevoked: false });
 * ```
 */
export function useDevices(query: DevicesListQuery = {}) {
  return useQuery({
    queryKey: authKeys.devices.list({ ...query }),
    queryFn: () => devicesApi.list(query),
  });
}

/**
 * Enregistre un appareil et actualise la liste mise en cache.
 *
 * @returns Mutation recevant le DTO d'enregistrement OpenAPI.
 * @throws L'erreur API normalisée si le DTO est invalide ou si la limite
 *   d'appareils autorisés est atteinte.
 *
 * @example
 * ```tsx
 * const register = useRegisterDevice();
 * await register.mutateAsync(devicePayload);
 * ```
 */
export function useRegisterDevice() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: RegisterDeviceBody) => devicesApi.register(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.devices.all() });
    },
  });
}

/**
 * Met à jour les champs configurables d'un appareil puis actualise sa liste.
 *
 * @returns Mutation recevant `{ id, body }`.
 * @throws L'erreur API normalisée si l'appareil est absent ou le DTO invalide.
 *
 * @example
 * ```tsx
 * const update = useUpdateDevice();
 * await update.mutateAsync({ id: device.id, body: { label: 'Mon téléphone' } });
 * ```
 */
export function useUpdateDevice() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, body }: UpdateDeviceVariables) => devicesApi.update(id, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.devices.all() });
    },
  });
}

/**
 * Envoie un heartbeat pour actualiser l'activité d'un appareil.
 *
 * @returns Mutation recevant `{ id, body? }`; le backend limite la fréquence.
 * @throws L'erreur API normalisée si l'appareil n'appartient pas au compte.
 *
 * @example
 * ```tsx
 * const heartbeat = useDeviceHeartbeat();
 * await heartbeat.mutateAsync({ id: device.id });
 * ```
 */
export function useDeviceHeartbeat() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, body }: HeartbeatDeviceVariables) => devicesApi.heartbeat(id, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.devices.all() });
    },
  });
}

/**
 * Révoque un appareil et ses sessions actives, puis actualise les deux listes.
 *
 * @returns Mutation recevant `{ id, body? }`.
 * @throws L'erreur API normalisée si l'appareil est absent ou inaccessible.
 *
 * @example
 * ```tsx
 * const revoke = useRevokeDevice();
 * await revoke.mutateAsync({ id: device.id });
 * ```
 */
export function useRevokeDevice() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, body }: RevokeDeviceVariables) => devicesApi.revoke(id, body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: authKeys.devices.all() }),
        queryClient.invalidateQueries({ queryKey: authKeys.sessions.all() }),
      ]);
    },
  });
}

/**
 * Révoque les autres appareils et leurs sessions, en conservant l'appareil courant.
 *
 * @returns Mutation recevant un motif d'audit facultatif.
 * @throws L'erreur API normalisée si aucun appareil courant n'est associé
 *   à la session.
 *
 * @example
 * ```tsx
 * const revokeOthers = useRevokeOtherDevices();
 * await revokeOthers.mutateAsync({});
 * ```
 */
export function useRevokeOtherDevices() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: RevokeOtherDevicesBody = {}) => devicesApi.revokeAllOther(body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: authKeys.devices.all() }),
        queryClient.invalidateQueries({ queryKey: authKeys.sessions.all() }),
      ]);
    },
  });
}
