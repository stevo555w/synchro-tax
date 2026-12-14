/**
 * Rôle : **Hooks TanStack Query d’Access Control** — expose les queries et
 * mutations de permissions, rôles, permissions associées aux rôles et grants
 * plateforme à partir des façades API dédiées à chaque ressource.
 *
 * Couverture des opérations :
 *   - Permissions : liste paginée, catalogue complet, détail, création,
 *     modification et suppression.
 *   - Rôles : liste paginée, rôles système, rôles personnalisés par
 *     organisation, détail, création, modification, remplacement des
 *     permissions et suppression.
 *   - Rôles : lecture et remplacement atomique des permissions du rôle via
 *     `features/access/roles/api.ts`; le cache reste sous la racine `roles`.
 *   - Grants plateforme : liste paginée, détail, attribution et
 *     révocation sémantique.
 *
 * ⚠️ **Contrats API** — les arguments et réponses sont déduits des fonctions
 *    exportées par les modules `api.ts` de chaque ressource. Les contrats
 *    OpenAPI restent ainsi la source de vérité; ce module ne redéfinit ni
 *    DTO ni chemin HTTP.
 *
 * ⚠️ **Clés et invalidation** — toutes les queries utilisent
 *    `accessControlKeys`. Une mutation invalide les racines des ressources
 *    affectées; la clé des permissions de rôle reste imbriquée sous la
 *    racine `roles` et est donc invalidée avec les autres données du rôle,
 *    même si la façade et les composants sont rangés à plat sous `permissions`.
 *
 * ⚠️ **Erreurs** — aucune erreur n’est interceptée, normalisée ou remplacée.
 *    Les `ApiError` remontent à TanStack Query et restent disponibles via
 *    `error`, `isError` et le callback `onError`.
 *
 * ⚠️ **Options de query** — les options TanStack Query sont acceptées
 *    (notamment `enabled`, `staleTime` et `select`), mais `queryKey` et
 *    `queryFn` restent contrôlés par les hooks pour préserver les clés
 *    centralisées et le lien avec l’API correcte.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useQuery`, `useMutation`, `useQueryClient`)
 *   - les fichiers `api.ts` des ressources `features/access`
 *   - `@/lib/state/query-keys` (`accessControlKeys`)
 *
 * Utilisé par :
 *   - les formulaires et fiches des ressources Access Control;
 *   - les sélecteurs de permissions et de rôles;
 *   - les flows d’attribution et de révocation des rôles plateforme.
 *
 * Migrations d’origine : `0003_organizations_access`,
 *   `0011_row_level_security`.
 */

'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';

import {
  createPermission,
  deletePermission,
  getPermission,
  listPermissionCatalog,
  listPermissions,
  updatePermission,
} from '@/features/access/permissions/api';
import {
  createRole,
  deleteRole,
  getRole,
  listRolePermissions,
  listRoles,
  listSystemRoles,
  setRolePermissions,
  updateRole,
} from '@/features/access/roles/api';
import { createGrant, getGrant, listGrants, revokeGrant } from '@/features/access/grants/api';
import { accessControlKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES COMMUNS AUX HOOKS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options standards d’une query Access Control.
 *
 * `queryKey` et `queryFn` sont exclus afin que chaque hook conserve la
 * clé centralisée correspondant à sa ressource et appelle sa façade API.
 * `TSelected` vaut par défaut le type de réponse API et peut être précisé
 * lorsque `select` projette les données. `queryKey` et `queryFn` ne sont
 * pas surchargeables.
 */
export type AccessControlQueryOptions<TData, TSelected = TData> = Omit<
  UseQueryOptions<TData, Error, TSelected>,
  'queryKey' | 'queryFn'
>;

/**
 * Callbacks optionnels des mutations Access Control.
 *
 * Les erreurs transmises sont celles de TanStack Query; au runtime, le
 * client HTTP les expose sous la forme de ses erreurs API typées.
 */
export interface AccessControlMutationCallbacks<TData> {
  /**
   * Appelé après la réussite de la requête et le déclenchement des
   * invalidations de cache prévues par la mutation.
   *
   * @param data Réponse HTTP de la mutation; `undefined` pour un endpoint 204.
   */
  onSuccess?: (data: TData) => void;
  /**
   * Appelé lorsque l’API ou la mutation échoue. L’erreur reste également
   * disponible sur le résultat retourné par le hook.
   *
   * @param error Erreur propagée par TanStack Query.
   */
  onError?: (error: Error) => void;
}

/**
 * Construit une mutation qui invalide les préfixes indiqués après une
 * réponse réussie. Les variables, la réponse et les erreurs sont propagées
 * sans transformation.
 *
 * @param mutationFn Fonction de la façade API appelée par TanStack Query.
 * @param invalidationKeys Préfixes de query keys à rendre obsolètes au succès.
 * @param callbacks Callbacks facultatifs du consommateur.
 * @returns Résultat complet de mutation TanStack Query.
 */
function useAccessControlMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKeys: readonly (readonly unknown[])[],
  callbacks: AccessControlMutationCallbacks<TData> = {},
): UseMutationResult<TData, Error, TVariables> {
  const queryClient = useQueryClient();

  return useMutation<TData, Error, TVariables>({
    mutationFn,
    onSuccess: (data) => {
      for (const queryKey of invalidationKeys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      callbacks.onSuccess?.(data);
    },
    onError: (error) => callbacks.onError?.(error),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PERMISSIONS — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de permissions selon les filtres et le curseur fournis.
 *
 * La query peut être filtrée par portée et recherche textuelle. Le backend
 * renvoie une page `{ items, nextCursor }`; le curseur reste opaque pour le
 * client et doit être réutilisé tel quel pour charger la suite.
 *
 * @param query Filtres et paramètres de pagination OpenAPI; `{}` charge la
 *   première page.
 * @param options Options TanStack Query, dont `enabled`, `staleTime` et `select`.
 * @returns Query de liste paginée des permissions.
 */
export function usePermissions<TSelected = Awaited<ReturnType<typeof listPermissions>>>(
  query: Parameters<typeof listPermissions>[0] = {},
  options: AccessControlQueryOptions<Awaited<ReturnType<typeof listPermissions>>, TSelected> = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof listPermissions>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.permissions.list({ ...query }),
    queryFn: () => listPermissions(query),
  });
}

/**
 * Charge le catalogue non paginé de toutes les permissions disponibles.
 *
 * Cette query est destinée notamment aux sélecteurs de permissions des
 * formulaires de rôles. Elle est distincte de la liste administrative
 * paginée et possède sa propre clé de cache.
 *
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns Query contenant le catalogue typé par la façade API.
 */
export function usePermissionCatalog<TSelected = Awaited<ReturnType<typeof listPermissionCatalog>>>(
  options: AccessControlQueryOptions<
    Awaited<ReturnType<typeof listPermissionCatalog>>,
    TSelected
  > = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof listPermissionCatalog>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.permissions.catalog(),
    queryFn: () => listPermissionCatalog(),
  });
}

/**
 * Charge le détail d’une permission identifiée par son code métier.
 *
 * Le code de permission est une clé naturelle (par exemple `users.read`),
 * pas un UUID.
 *
 * @param code Code stable de la permission.
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns Query de détail de permission.
 */
export function usePermission<TSelected = Awaited<ReturnType<typeof getPermission>>>(
  code: string,
  options: AccessControlQueryOptions<Awaited<ReturnType<typeof getPermission>>, TSelected> = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof getPermission>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.permissions.detail(code),
    queryFn: () => getPermission(code),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PERMISSIONS — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ajoute une permission au catalogue.
 *
 * Après la création, les listes, le catalogue et les détails de permissions
 * sont invalidés. L’autorisation et la validation métier restent du ressort
 * du backend.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant le DTO de création OpenAPI.
 */
export function useCreatePermission(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof createPermission>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof createPermission>>,
  Error,
  Parameters<typeof createPermission>[0]
> {
  return useAccessControlMutation(
    createPermission,
    [accessControlKeys.permissions.all()],
    callbacks,
  );
}

/**
 * Modifie une permission existante à partir de son code immuable.
 *
 * Les données de la permission sont invalidées afin que les listes,
 * sélecteurs, catalogue complet et fiche affichent la réponse serveur.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant le code et le DTO de mise à jour.
 */
export function useUpdatePermission(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof updatePermission>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof updatePermission>>,
  Error,
  { code: Parameters<typeof updatePermission>[0]; body: Parameters<typeof updatePermission>[1] }
> {
  return useAccessControlMutation(
    ({ code, body }) => updatePermission(code, body),
    [accessControlKeys.permissions.all()],
    callbacks,
  );
}

/**
 * Supprime une permission non référencée par un rôle.
 *
 * La réponse HTTP 204 est conservée (`data` vaut `undefined`) et la
 * ressource permissions est invalidée au succès.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant le code stable de la permission.
 */
export function useDeletePermission(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof deletePermission>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof deletePermission>>,
  Error,
  Parameters<typeof deletePermission>[0]
> {
  return useAccessControlMutation(
    deletePermission,
    [accessControlKeys.permissions.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// RÔLES — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de rôles, système ou personnalisés.
 *
 * La query conserve les filtres et paramètres de pagination dans sa clé.
 * Elle retourne la page `{ items, nextCursor }` fournie par le backend.
 *
 * @param query Filtres et paramètres de pagination OpenAPI; `{}` charge la
 *   première page.
 * @param options Options TanStack Query, dont `enabled`, `staleTime` et `select`.
 * @returns Query de liste paginée des rôles.
 */
export function useRoles<TSelected = Awaited<ReturnType<typeof listRoles>>>(
  query: Parameters<typeof listRoles>[0] = {},
  options: AccessControlQueryOptions<Awaited<ReturnType<typeof listRoles>>, TSelected> = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof listRoles>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.roles.list({ ...query }),
    queryFn: () => listRoles(query),
  });
}

/**
 * Charge les modèles de rôles système GUC sans pagination.
 *
 * Cette query est séparée de la liste générale pour ne pas mélanger le
 * catalogue immuable des rôles système avec les rôles personnalisés.
 *
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns Query de la liste complète des rôles système.
 */
export function useSystemRoles<TSelected = Awaited<ReturnType<typeof listSystemRoles>>>(
  options: AccessControlQueryOptions<Awaited<ReturnType<typeof listSystemRoles>>, TSelected> = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof listSystemRoles>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.roles.system(),
    queryFn: () => listSystemRoles(),
  });
}

/**
 * Charge le détail d’un rôle à partir de son UUID.
 *
 * Les rôles système et personnalisés partagent cet endpoint de détail;
 * les droits d’accès et l’existence effective sont déterminés par le backend.
 *
 * @param id UUID du rôle.
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns Query du détail de rôle.
 */
export function useRole<TSelected = Awaited<ReturnType<typeof getRole>>>(
  id: string,
  options: AccessControlQueryOptions<Awaited<ReturnType<typeof getRole>>, TSelected> = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof getRole>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.roles.detail(id),
    queryFn: () => getRole(id),
  });
}

/**
 * Charge la liste non paginée des codes de permission d’un rôle.
 *
 * Un tableau vide est une réponse valide. La query possède une clé séparée
 * de celle du détail de rôle; un remplacement ciblé peut donc rafraîchir la
 * liste correspondante sans confondre les deux réponses.
 *
 * @param roleId UUID du rôle consulté.
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns Query des permissions associées au rôle.
 */
export function useRolePermissions<TSelected = Awaited<ReturnType<typeof listRolePermissions>>>(
  roleId: string,
  options: AccessControlQueryOptions<
    Awaited<ReturnType<typeof listRolePermissions>>,
    TSelected
  > = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof listRolePermissions>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.roles.permissions.byRole(roleId),
    queryFn: () => listRolePermissions(roleId),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// RÔLES — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée un rôle selon le DTO OpenAPI.
 *
 * La racine rôles est invalidée au succès afin de rafraîchir les listes,
 * le catalogue système éventuel, les rôles organisationnels et les détails.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant le DTO de création du rôle.
 */
export function useCreateRole(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof createRole>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof createRole>>,
  Error,
  Parameters<typeof createRole>[0]
> {
  return useAccessControlMutation(createRole, [accessControlKeys.roles.all()], callbacks);
}

/**
 * Modifie les champs autorisés d’un rôle personnalisé.
 *
 * Le backend interdit les modifications de rôles système; après succès,
 * les listes et la fiche des rôles sont invalidées.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant l’UUID du rôle et son DTO de mise à jour.
 */
export function useUpdateRole(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof updateRole>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof updateRole>>,
  Error,
  { id: Parameters<typeof updateRole>[0]; body: Parameters<typeof updateRole>[1] }
> {
  return useAccessControlMutation(
    ({ id, body }) => updateRole(id, body),
    [accessControlKeys.roles.all()],
    callbacks,
  );
}

/**
 * Remplace atomiquement tous les codes de permission d’un rôle.
 *
 * La racine `roles` invalide également la query imbriquée des permissions
 * associées. Un tableau vide est transmis tel quel et retire toutes les
 * permissions du rôle, selon le contrat backend.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant l’UUID du rôle et le DTO de remplacement.
 */
export function useSetRolePermissions(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof setRolePermissions>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof setRolePermissions>>,
  Error,
  { id: Parameters<typeof setRolePermissions>[0]; body: Parameters<typeof setRolePermissions>[1] }
> {
  return useAccessControlMutation(
    ({ id, body }) => setRolePermissions(id, body),
    [accessControlKeys.roles.all()],
    callbacks,
  );
}

/**
 * Supprime définitivement un rôle personnalisé.
 *
 * À la réussite (réponse HTTP 204), la racine des rôles et ses queries
 * imbriquées sont invalidées afin de retirer les données du cache.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant l’UUID du rôle.
 */
export function useDeleteRole(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof deleteRole>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof deleteRole>>,
  Error,
  Parameters<typeof deleteRole>[0]
> {
  return useAccessControlMutation(deleteRole, [accessControlKeys.roles.all()], callbacks);
}

// ════════════════════════════════════════════════════════════════════════════
// GRANTS PLATEFORME — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de l’historique des attributions de rôles plateforme.
 *
 * Les filtres utilisateur, rôle et état actif sont portés par la clé de
 * cache. Les attributions révoquées restent incluses si le filtre ne les
 * exclut pas explicitement.
 *
 * @param query Filtres et curseur OpenAPI; `{}` charge la première page.
 * @param options Options TanStack Query, dont `enabled`, `staleTime` et `select`.
 * @returns Query de la page d’attributions.
 */
export function useGrants<TSelected = Awaited<ReturnType<typeof listGrants>>>(
  query: Parameters<typeof listGrants>[0] = {},
  options: AccessControlQueryOptions<Awaited<ReturnType<typeof listGrants>>, TSelected> = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof listGrants>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.grants.list({ ...query }),
    queryFn: () => listGrants(query),
  });
}

/**
 * Charge le détail d’une attribution de rôle, active ou révoquée.
 *
 * @param id UUID de l’attribution.
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns Query du détail d’attribution.
 */
export function useGrant<TSelected = Awaited<ReturnType<typeof getGrant>>>(
  id: string,
  options: AccessControlQueryOptions<Awaited<ReturnType<typeof getGrant>>, TSelected> = {},
): UseQueryResult<TSelected> {
  return useQuery<Awaited<ReturnType<typeof getGrant>>, Error, TSelected>({
    ...options,
    queryKey: accessControlKeys.grants.detail(id),
    queryFn: () => getGrant(id),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// GRANTS PLATEFORME — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Attribue un rôle plateforme à un utilisateur.
 *
 * L’orchestration de l’attribution et le traitement d’une éventuelle
 * attribution active antérieure restent dans le cas d’usage backend. Les
 * listes et détails d’attributions sont invalidés au succès.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant le DTO d’attribution OpenAPI.
 */
export function useCreateGrant(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof createGrant>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof createGrant>>,
  Error,
  Parameters<typeof createGrant>[0]
> {
  return useAccessControlMutation(createGrant, [accessControlKeys.grants.all()], callbacks);
}

/**
 * Révoque une attribution en conservant sa ligne d’historique.
 *
 * Le motif de révocation est transmis sans transformation au DTO backend.
 * Les vues de liste et de détail des attributions sont invalidées après
 * réponse réussie.
 *
 * @param callbacks Callbacks facultatifs de succès et d’erreur.
 * @returns Mutation recevant l’UUID de l’attribution et le DTO de révocation.
 */
export function useRevokeGrant(
  callbacks: AccessControlMutationCallbacks<Awaited<ReturnType<typeof revokeGrant>>> = {},
): UseMutationResult<
  Awaited<ReturnType<typeof revokeGrant>>,
  Error,
  {
    id: Parameters<typeof revokeGrant>[0];
    body: Parameters<typeof revokeGrant>[1];
  }
> {
  return useAccessControlMutation(
    ({ id, body }) => revokeGrant(id, body),
    [accessControlKeys.grants.all()],
    callbacks,
  );
}
