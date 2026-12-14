import { useQuery } from '@tanstack/react-query';

import { platformUsersApi } from '@/features/auth/users/api';
import { authKeys } from '@/lib/state/query-keys';
import {
  PlatformUsersControllerListQuery,
  PlatformUsersControllerListUserDevicesQuery,
  PlatformUsersControllerListUserMfaFactorsQuery,
  PlatformUsersControllerListUserSessionsQuery,
} from '@workspace/contracts/resources';

/**
 * Recherche les utilisateurs plateforme et met chaque page en cache
 * séparément selon ses filtres et paramètres de pagination.
 *
 * La requête utilise `platformUsersApi.list` (`GET /v1/platform/users`),
 * dont l'autorisation est vérifiée côté backend. Elle hérite du
 * `staleTime` global de 30 secondes.
 *
 * @param query Filtres et pagination OpenAPI (`search`, statut, scope/code de rôle,
 *   contacts, locale, dates, curseur et taille de page). Défaut : `{}`.
 * @returns Résultat TanStack Query typé par la réponse paginée OpenAPI.
 * @throws L'erreur API normalisée si l'utilisateur n'a pas la permission
 *   plateforme ou si les paramètres sont invalides.
 *
 * @example
 * ```tsx
 * const { data, isPending } = useUsers({ search: 'amina', limit: 20 });
 * ```
 */
export function useUsers(query: PlatformUsersControllerListQuery = {}) {
  return useQuery({
    queryKey: authKeys.users.list({ ...query }),
    queryFn: () => platformUsersApi.list(query),
  });
}

/**
 * Charge une fiche utilisateur plateforme, utilisée notamment pour résoudre
 * le nom du compte dans les pages et le fil d'Ariane scoped.
 *
 * @param userId UUID du compte.
 * @returns Fiche publique du compte.
 */
export function usePlatformUser(userId: string) {
  return useQuery({
    queryKey: authKeys.users.detail(userId),
    queryFn: () => platformUsersApi.get(userId),
    enabled: Boolean(userId),
  });
}

/**
 * Charge l'état et l'historique des consentements d'un compte utilisateur.
 *
 * @param userId UUID du compte propriétaire.
 * @returns Consentements avec leur statut calculé et leurs événements.
 */
export function useAdminUserConsents(userId: string) {
  return useQuery({
    queryKey: authKeys.consents.detail(userId),
    queryFn: () => platformUsersApi.listConsents(userId),
    enabled: Boolean(userId),
  });
}

/**
 * Charge les sessions associées à un compte utilisateur dans l'administration.
 *
 * @param userId UUID du compte propriétaire.
 * @param query Filtres OpenAPI, notamment l'inclusion de l'historique révoqué.
 * @returns Sessions publiques sans jeton ni empreinte secrète.
 */
export function useUserSessions(
  userId: string,
  query: PlatformUsersControllerListUserSessionsQuery = {},
) {
  return useQuery({
    queryKey: authKeys.sessions.list({ userId, ...query }),
    queryFn: () => platformUsersApi.listSessions(userId, query),
    enabled: Boolean(userId),
  });
}

/**
 * Charge une session en vérifiant côté serveur son appartenance au compte.
 *
 * @param userId UUID du propriétaire.
 * @param sessionId UUID de la session.
 * @returns Métadonnées publiques de la session.
 */
export function useUserSession(userId: string, sessionId: string) {
  return useQuery({
    queryKey: authKeys.sessions.detail(`${userId}:${sessionId}`),
    queryFn: () => platformUsersApi.getSession(userId, sessionId),
    enabled: Boolean(userId && sessionId),
  });
}

/**
 * Charge les attributions effectives plateforme et organisation avec les
 * permissions détaillées pour la page scoppée du compte.
 *
 * @param userId UUID du compte propriétaire.
 * @returns Attributions, métadonnées de traçabilité et descriptions.
 */
export function usePlatformUserPermissions(userId: string) {
  return useQuery({
    queryKey: authKeys.users.permissions(userId),
    queryFn: () => platformUsersApi.listPermissions(userId),
    enabled: Boolean(userId),
  });
}
// ════════════════════════════════════════════════════════════════════════════
// DEVICES — scoped user (admin view)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge les appareils enregistrés pour un compte utilisateur.
 *
 * Vue admin en lecture seule. `pushTokenReference` n'est jamais retourné
 * (masqué par `pushEnabled: boolean` côté backend). Les appareils révoqués
 * sont inclus uniquement si `includeRevoked=true`.
 *
 * ⚠️ **`isCurrent` sera toujours `false`** — l'admin consulte un AUTRE
 *    compte, aucun appareil n'est "sa" session courante. Le backend
 *    passe `currentSessionId = null` à `DevicesService.listForUser`.
 *
 * ⚠️ **Cache séparé par `(userId, query)`** — la `queryKey` inclut les
 *    filtres (`includeRevoked`, `platform`) pour que chaque combinaison
 *    soit cachée indépendamment. Un toggle `includeRevoked` refetch
 *    proprement sans partager le cache avec la vue "actifs seulement".
 *
 * ⚠️ **`enabled: Boolean(userId)`** — pas de fetch tant que l'UUID n'est
 *    pas résolu (route `[id]` en cours d'hydratation, picker de user
 *    vide, etc.). Évite un 400 inutile côté API.
 *
 * ⚠️ **Pas de pagination** — `devices` plafonné à `DEVICE_LIMIT_PER_USER`
 *    (≤ 10 par user). La liste complète tient dans une réponse.
 *
 * @param userId UUID du compte propriétaire.
 * @param query  Filtres (`includeRevoked` défaut `false`, `platform`).
 * @returns Query TanStack typée par la réponse OpenAPI (`DeviceResponse[]`).
 *
 * @throws L'erreur API normalisée (`ApiError`) si l'utilisateur n'existe
 *   pas (404) ou si l'admin n'a pas la permission plateforme (403).
 *
 * @example
 *   ```tsx
 *   const { data: devices, isPending } = useUserDevices(userId);
 *   const { data: allDevices } = useUserDevices(userId, { includeRevoked: true });
 *   ```
 */
export function useUserDevices(
  userId: string,
  query: PlatformUsersControllerListUserDevicesQuery = {},
) {
  return useQuery({
    queryKey: authKeys.devices.list({ userId, ...query }),
    queryFn: () => platformUsersApi.listDevices(userId, query),
    enabled: Boolean(userId),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// MFA FACTORS — scoped user (admin view)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge les facteurs MFA d'un compte utilisateur.
 *
 * Vue admin en lecture seule. `secret_reference` et `credential_id` ne
 * sont jamais retournés. `includeRevoked=true` expose l'historique des
 * facteurs révoqués (audit sécurité).
 *
 * ⚠️ **Aucun endpoint d'écriture admin** — l'admin peut consulter l'état
 *    des facteurs mais ne peut PAS les créer, confirmer, ou révoquer.
 *    Ces opérations exigent le secret/challenge que seul l'utilisateur
 *    possède (code TOTP, code de secours). Pour une révocation de
 *    sécurité immédiate, l'admin doit passer par
 *    `POST /v1/platform/users/:id/status` (statut `locked` ou `disabled`)
 *    qui invalidera toutes les sessions et forcera une réauthentification.
 *
 * ⚠️ **Cache séparé par `(userId, query)`** — la `queryKey` inclut
 *    `includeRevoked` pour que les deux vues (actifs / historique)
 *    soient cachées indépendamment.
 *
 * ⚠️ **Pas de pagination** — un utilisateur a 1-2 facteurs en pratique
 *    (TOTP + éventuellement WebAuthn).
 *
 * @param userId UUID du compte propriétaire.
 * @param query  Filtre `includeRevoked` (défaut `false`).
 * @returns Query TanStack typée par la réponse OpenAPI
 *   (`MfaFactorResponseDto[]`).
 *
 * @throws L'erreur API normalisée si l'utilisateur n'existe pas (404) ou
 *   si l'admin n'a pas la permission plateforme (403).
 *
 * @example
 *   ```tsx
 *   const { data: factors, isPending } = useUserMfaFactors(userId);
 *   const { data: revoked } = useUserMfaFactors(userId, { includeRevoked: true });
 *   ```
 */
export function useUserMfaFactors(
  userId: string,
  query: PlatformUsersControllerListUserMfaFactorsQuery = {},
) {
  return useQuery({
    queryKey: authKeys.mfaFactors.list({ userId, ...query }),
    queryFn: () => platformUsersApi.listMfaFactors(userId, query),
    enabled: Boolean(userId),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// OAUTH IDENTITIES — scoped user (admin view)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge les identités OAuth 2.0 liées à un compte utilisateur.
 *
 * Vue admin en lecture seule. Retourne `provider` (google / facebook /
 * apple), `subject` (identifiant immuable, non-secret), `email`,
 * `displayName`, `avatarUrl`, `linkedAt`, `lastUsedAt`.
 *
 * ⚠️ **Aucun token OAuth** — `access_token` et `refresh_token` ne sont
 *    jamais stockés côté DB (la dance OAuth est rejouée à chaque login).
 *    Aucun secret à exposer, aucune action admin à proposer.
 *
 * ⚠️ **Aucun endpoint d'écriture admin** — l'admin ne peut pas lier ou
 *    délier un provider. Ces opérations passent par
 *    `/v1/me/oauth/:provider/authorize` et
 *    `/v1/me/oauth/:provider/unlink` (consentement OAuth obligatoire,
 *    impossible à simuler côté serveur).
 *
 * ⚠️ **Pas de pagination** — un utilisateur a 1-3 providers liés
 *    (Google + Facebook + Apple max).
 *
 * ⚠️ **`enabled: Boolean(userId)`** — pas de fetch tant que l'UUID n'est
 *    pas résolu.
 *
 * @param userId UUID du compte propriétaire.
 * @returns Query TanStack typée par la réponse OpenAPI
 *   (`OAuthIdentityResponse[]`).
 *
 * @throws L'erreur API normalisée si l'utilisateur n'existe pas (404) ou
 *   si l'admin n'a pas la permission plateforme (403).
 *
 * @example
 *   ```tsx
 *   const { data: identities, isPending } = useUserOAuthIdentities(userId);
 *   // → [{ provider: 'google', email, displayName, linkedAt, ... }]
 *   ```
 */
export function useUserOAuthIdentities(userId: string) {
  return useQuery({
    queryKey: authKeys.oauthIdentities.list({ userId }),
    queryFn: () => platformUsersApi.listOAuthIdentities(userId),
    enabled: Boolean(userId),
  });
}
