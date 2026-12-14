/**
 * @module features/organizations/hooks/use-platform
 *
 * @description **Hooks TanStack Query de l'annuaire plateforme et des
 * audits par organisation** — wrappers typés autour de
 * `platformOrganizationsApi` (`/v1/platform/organizations/*`).
 *
 * **Couverture complète** :
 *   - **Annuaire** — liste paginée (`usePlatformOrganizations`),
 *     fiche détaillée (`usePlatformOrganization`),
 *   - **Audits par organisation** — vérifications, identifiants, adhésions,
 *     rôles personnalisés, invitations et exercices fiscaux (6 hooks query).
 *   - **Mutations curation marketplace** — mise en avant / ordre
 *     (`usePlatformOrganizationUpdateFeature`), retrait forcé
 *     (`usePlatformOrganizationForceUnpublish`).
 * La lecture plateforme des rôles personnalisés est exposée ici pour les
 * administrateurs sans adhésion active; les mutations restent org-scoped.
 *
 * ⚠️ **Cache par filtre + curseur** — Chaque hook passe `{ ...query }`
 *    au `queryKey`, garantissant que des pages / filtres / curseurs
 *    différents ne partagent JAMAIS le même cache. Sans ce spread,
 *    TanStack Query retournerait la 1re page pour toutes les
 *    combinaisons.
 *
 * ⚠️ **Mutations — invalidation ciblée** — Chaque mutation invalide
 *    ses clés propres après succès :
 *      - **curation** (`updateFeature`, `forceUnpublish`) →
 *        `platformOrganizationsKeys.organizations.all()` (touche la
 *        liste, le détail, les options) ;
 *    Les audits (verifications, identifiers, etc.) ne sont pas invalidés
 *    par les mutations de curation.
 *
 * ⚠️ **Options hook — cache key dédié** — L'endpoint `/options`
 *    retourne une shape DIFFÉRENTE (`{ id, legalName, tradeName, slug }`)
 *    que `/list` (payload complet). Pour éviter un conflit de cache
 *    avec `usePlatformOrganizations`, la query key est suffixée
 *    `'options'` sous `organizations.all()` :
 *
 *      `['platform','organizations','organizations','options', {...query}]`
 *
 *
 * ⚠️ **Callbacks optionnels sur les mutations** — Chaque hook accepte
 *    `{ onSuccess?, onError? }`. Les callbacks sont appelés APRÈS
 *    l'invalidation (les queries affectées reflètent déjà l'état
 *    serveur quand le callback `onSuccess` est invoqué). Pratique
 *    pour fermer un dialog, afficher un toast, etc.
 *
 * ⚠️ **Erreurs** — Aucune erreur n'est interceptée ou remplacée. Les
 *    `ApiError` du client HTTP remontent directement à TanStack Query.
 *
 * ⚠️ **Pas de `useEffect` interne** — Les hooks sont des wrappers
 *    purs. Aucune synchronisation d'état, aucune side effect.
 *
 * Dépend de :
 *   - **@tanstack/react-query** : `useQuery`, `useMutation`,
 *     `useQueryClient`, `UseMutationResult`, `UseQueryOptions`,
 *     `UseQueryResult`
 *   - **@workspace/contracts** : types OpenAPI (`PlatformOrganizationsController*`
 *     et `OrganizationRolesController*` pour les rôles)
 *   - **@/features/organizations/api/platform** : `platformOrganizationsApi`
 *   - **@/lib/state/query-keys** : `platformOrganizationsKeys`
 *
 * Utilisé par :
 *   - `apps/web/app/[locale]/(app)/admin/organizations/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/verifications/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/identifiers/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/memberships/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/invitations/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/fiscal-years/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/roles/page.tsx`
 *     (à créer si absent)
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (organizations, memberships,
 *     invitations, verifications, identifiers, fiscal_years, roles,
 *     role_permissions)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS
 *     plateforme — policies `platform_admin`)
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';

import type {
  PlatformOrganizationsControllerFindByIdResponse,
  PlatformOrganizationsControllerForceUnpublishBody,
  PlatformOrganizationsControllerForceUnpublishResponse,
  PlatformOrganizationsControllerListFiscalYearsQuery,
  PlatformOrganizationsControllerListFiscalYearsResponse,
  PlatformOrganizationsControllerListIdentifiersQuery,
  PlatformOrganizationsControllerListIdentifiersResponse,
  PlatformOrganizationsControllerListInvitationsQuery,
  PlatformOrganizationsControllerListInvitationsResponse,
  PlatformOrganizationsControllerListMembershipsQuery,
  PlatformOrganizationsControllerListMembershipsResponse,
  PlatformOrganizationsControllerListQuery,
  PlatformOrganizationsControllerListResponse,
  PlatformOrganizationsControllerListVerificationsQuery,
  PlatformOrganizationsControllerListVerificationsResponse,
  PlatformOrganizationsControllerUpdateFeatureBody,
  PlatformOrganizationsControllerUpdateFeatureResponse,
  PlatformOrganizationsControllerListGrantsQuery,
  PlatformOrganizationsControllerListGrantsResponse,
  PlatformOrganizationsControllerFindVerificationResponse,
  PlatformOrganizationsControllerFindIdentifierResponse,
  PlatformOrganizationsControllerFindMembershipResponse,
  PlatformOrganizationsControllerFindInvitationResponse,
  PlatformOrganizationsControllerFindFiscalYearResponse,
  PlatformOrganizationsControllerFindGrantResponse,
  PlatformOrganizationsControllerListRolesQuery,
  PlatformOrganizationsControllerListRolesResponse,
} from '@workspace/contracts';

import { platformOrganizationsApi } from '@/features/organizations/api/platform';
import { platformOrganizationsKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES COMMUNS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options standards d'une query plateforme.
 *
 * `queryKey` et `queryFn` ne sont pas surchargeables — la clé reste
 * centralisée (via `platformOrganizationsKeys` + helpers locaux) et la
 * requête reste liée à la méthode API correspondante. Les autres
 * options TanStack (`enabled`, `staleTime`, `placeholderData`,
 * `select`) sont disponibles.
 */
export type PlatformQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  'queryKey' | 'queryFn'
>;

/**
 * Callbacks optionnels des mutations plateforme.
 *
 * ⚠️ Les erreurs transmises sont celles remontées par TanStack Query ;
 *    le client HTTP les normalise en `ApiError` au runtime.
 */
export interface PlatformMutationCallbacks<TData> {
  /** Appelé APRÈS la réussite HTTP + l'invalidation des caches. */
  onSuccess?: (data: TData) => void;
  /** Appelé en cas d'échec ; l'erreur n'est PAS masquée. */
  onError?: (error: Error) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPER — mutation avec invalidation
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit une mutation qui invalide les ressources indiquées au
 * succès.
 *
 * **Séquence** :
 *   1. Appel de `mutationFn` (promesse HTTP).
 *   2. En cas de succès — invalidation en boucle des clés retournées
 *      par `invalidationKeys` (formes statique OU fonction des
 *      variables).
 *   3. Appel du `onSuccess` caller (les queries sont déjà marquées
 *      obsolètes mais les refetch ne sont pas encore terminés).
 *   4. En cas d'erreur — appel du `onError` caller.
 *
 * ⚠️ **`invalidationKeys` accepte deux formes** :
 *    - **statique** (`readonly Key[][]`) — pour les mutations dont
 *      l'invalidation ne dépend PAS des variables (ex. curation :
 *      `updateFeature` invalide toute la liste, quel que soit l'id) ;
 *    - **fonction** (`(variables) => Key[][]`) — pour les mutations
 *      dont l'invalidation DÉPEND des variables (ex. rôles :
 *      `createRole` invalide `rolesKey(variables.organizationId)`).
 *
 * ⚠️ **`invalidateQueries` fire-and-forget** — `void` explicite car
 *    on ne veut PAS attendre les refetch avant d'appeler `onSuccess`.
 *    L'UI peut fermer le dialog en parallèle du refetch.
 *
 * @param mutationFn        — promesse HTTP (wrappe `platformOrganizationsApi.*`).
 * @param invalidationKeys  — clés statiques OU fonction des variables.
 * @param callbacks         — callbacks optionnels du caller.
 * @returns `UseMutationResult` typé.
 *
 * @internal
 */
function usePlatformMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKeys:
    readonly (readonly unknown[])[] | ((variables: TVariables) => readonly (readonly unknown[])[]),
  callbacks: PlatformMutationCallbacks<TData> = {},
): UseMutationResult<TData, Error, TVariables> {
  const queryClient = useQueryClient();

  return useMutation<TData, Error, TVariables>({
    mutationFn,
    onSuccess: (data, variables) => {
      const keys =
        typeof invalidationKeys === 'function' ? invalidationKeys(variables) : invalidationKeys;
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      callbacks.onSuccess?.(data);
    },
    onError: (error) => callbacks.onError?.(error),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ANNUAIRE — queries
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de l'annuaire plateforme (toutes les organisations).
 *
 * Inclut les orgs publiées, non publiées ET fermées selon
 * `includeClosed` (défaut `false`). Filtres disponibles :
 *   - `kind` (`individual` | `legal_entity`) ;
 *   - `verificationStatus` (5 valeurs) ;
 *   - `countryCode` (ISO 3166-1 alpha-2) ;
 *   - `q` (recherche multi-champs : displayName, legalName, tradeName,
 *     slug) ;
 *   - `isPublished`, `isFeatured` (booléens) ;
 *   - `includeClosed` (booléen, défaut `false`) ;
 *   - `cursor`, `limit` (keyset, max 200).
 *
 * @param query   — filtres + pagination keyset (défaut `{}` = 1re page).
 * @param options — options TanStack (défaut `{}`).
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 filtres invalides ;
 *   401 sans session ; 403 permission plateforme requise.
 *
 * @example
 *   ```tsx
 *   const { data, isPending } = usePlatformOrganizations({
 *     q: 'acme',
 *     countryCode: 'CM',
 *     limit: 50,
 *   });
 *   ```
 */
export function usePlatformOrganizations(
  query: PlatformOrganizationsControllerListQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.organizations.list({ ...query }),
    queryFn: () => platformOrganizationsApi.list(query),
  });
}

/**
 * Charge la fiche détaillée d'une organisation (vue plateforme).
 *
 * Retourne les 40+ champs d'`OrganizationResponse` : profil fiscal,
 * branding, theme, statut marketplace, `rowVersion` (pour détection
 * de concurrence).
 *
 * @param organizationId — UUID de l'organisation (PK).
 * @param options        — options TanStack (défaut `{}`).
 * @returns `UseQueryResult<OrganizationResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ; 403
 *   permission plateforme ; 404 si l'org n'existe pas.
 *
 * @example
 *   ```tsx
 *   const { data: org, isPending } = usePlatformOrganization(organizationId);
 *   ```
 */
export function usePlatformOrganization(
  organizationId: string,
  options: PlatformQueryOptions<PlatformOrganizationsControllerFindByIdResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerFindByIdResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.organizations.detail(organizationId),
    queryFn: () => platformOrganizationsApi.get(organizationId),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// AUDITS PAR ORGANISATION — queries
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de vérifications d'identité pour une organisation.
 *
 * Table `organization_verifications` append-only. Les rows sont
 * ENRICHIES du nom de l'organisation parente
 * (`organizationDisplayName`) pour éviter le N+1 côté client.
 *
 * Filtres : `checkType` (`niu` / `identity` /
 * `activity`), `result` (`pending` / `verified` / `failed` /
 * `unavailable`), `source`, `cursor`, `limit`.
 *
 * @param organizationId — UUID de l'organisation visée par la route.
 * @param query   — filtres d'audit + pagination keyset.
 * @param options — options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 filtres invalides ;
 *   401 sans session ; 403 permission plateforme.
 *
 * @example
 *   ```tsx
 *   const { data } = usePlatformOrganizationVerifications(orgId, {
 *     result: 'failed',
 *   });
 *   ```
 */
export function usePlatformOrganizationVerifications(
  organizationId: string,
  query: PlatformOrganizationsControllerListVerificationsQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListVerificationsResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListVerificationsResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.verifications.list({
      organizationId,
      ...query,
    }),
    queryFn: () => platformOrganizationsApi.listVerifications(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge une page d'identifiants officiels pour une organisation.
 *
 * Les rows sont ENRICHIES du nom de l'organisation parente. Utile
 * pour la détection de fraude (même NIU sur plusieurs orgs — la
 * contrainte UNIQUE partielle `organization_identifiers_active_value_key`
 * empêche le doublon sur orgs actives, mais le rapport facilite la
 * revue manuelle).
 *
 * Filtres : `schemeCode`, `verificationResult`,
 * `isPrimary`, `cursor`, `limit`.
 *
 * @param organizationId — UUID de l'organisation visée par la route.
 * @param query   — filtres d'audit + pagination keyset.
 * @param options — options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 filtres invalides ;
 *   401 sans session ; 403 permission plateforme.
 *
 * @example
 *   ```tsx
 *   const { data } = usePlatformOrganizationIdentifiers(orgId, {
 *     schemeCode: 'cm_niu',
 *     verificationResult: 'verified',
 *   });
 *   ```
 */
export function usePlatformOrganizationIdentifiers(
  organizationId: string,
  query: PlatformOrganizationsControllerListIdentifiersQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListIdentifiersResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListIdentifiersResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.identifiers.list({
      organizationId,
      ...query,
    }),
    queryFn: () => platformOrganizationsApi.listIdentifiers(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge une page d'adhésions pour une organisation.
 *
 * Les rows sont ENRICHIES du nom de l'organisation + du nom complet
 * de l'utilisateur (via JOIN). Utile pour l'audit d'accès et la revue
 * de conformité.
 *
 * Filtres : `userId`, `status` (`active` /
 * `suspended` / `revoked`), `cursor`, `limit`.
 *
 * @param organizationId — UUID de l'organisation visée par la route.
 * @param query   — filtres d'audit + pagination keyset.
 * @param options — options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 filtres invalides ;
 *   401 sans session ; 403 permission plateforme.
 *
 * @example
 *   ```tsx
 *   const { data } = usePlatformOrganizationMemberships(orgId, {
 *     userId,
 *     status: 'active',
 *   });
 *   ```
 */
export function usePlatformOrganizationMemberships(
  organizationId: string,
  query: PlatformOrganizationsControllerListMembershipsQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListMembershipsResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListMembershipsResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.memberships.list({
      organizationId,
      ...query,
    }),
    queryFn: () => platformOrganizationsApi.listMemberships(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge les rôles personnalisés d'une organisation via la route
 * plateforme, sans dépendre d'une adhésion active à cette organisation.
 */
export function usePlatformOrganizationRoles(
  organizationId: string,
  query: PlatformOrganizationsControllerListRolesQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListRolesResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListRolesResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.roles.list({
      organizationId,
      ...query,
    }),
    queryFn: () => platformOrganizationsApi.listRoles(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge une page d'invitations pour une organisation.
 *
 * Les invitations sont retournées SANS le hash du jeton (secret) mais
 * avec un statut calculé (`pending` / `accepted` / `revoked` /
 * `expired`) et le nom de l'organisation parente.
 *
 * Filtres : `status`, `invitationKind` (`staff` /
 * `customer` / `supplier`), `cursor`, `limit`.
 *
 * @param organizationId — UUID de l'organisation visée par la route.
 * @param query   — filtres d'audit + pagination keyset.
 * @param options — options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 filtres invalides ;
 *   401 sans session ; 403 permission plateforme.
 *
 * @example
 *   ```tsx
 *   const { data } = usePlatformOrganizationInvitations(orgId, {
 *     status: 'pending',
 *     invitationKind: 'staff',
 *   });
 *   ```
 */
export function usePlatformOrganizationInvitations(
  organizationId: string,
  query: PlatformOrganizationsControllerListInvitationsQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListInvitationsResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListInvitationsResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.invitations.list({
      organizationId,
      ...query,
    }),
    queryFn: () => platformOrganizationsApi.listInvitations(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge une page d'exercices fiscaux pour une organisation.
 *
 * Les rows sont ENRICHIES du nom de l'organisation parente.
 *
 * Filtres : `status` (`open` / `closed`), `year`,
 * `cursor`, `limit`.
 *
 * @param organizationId — UUID de l'organisation visée par la route.
 * @param query   — filtres d'audit + pagination keyset.
 * @param options — options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 filtres invalides ;
 *   401 sans session ; 403 permission plateforme.
 *
 * @example
 *   ```tsx
 *   const { data } = usePlatformOrganizationFiscalYears(orgId, {
 *     status: 'open',
 *     year: 2025,
 *   });
 *   ```
 */
export function usePlatformOrganizationFiscalYears(
  organizationId: string,
  query: PlatformOrganizationsControllerListFiscalYearsQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListFiscalYearsResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListFiscalYearsResponse> {
  return useQuery({
    ...options,
    queryKey: platformOrganizationsKeys.fiscalYears.list({
      organizationId,
      ...query,
    }),
    queryFn: () => platformOrganizationsApi.listFiscalYears(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// MUTATIONS — curation marketplace
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mutation de curation — `isFeatured` / `sortOrder` d'une organisation.
 *
 * ⚠️ **Curation plateforme uniquement** — L'org admin ne peut PAS
 *    modifier ces champs. Séparation des pouvoirs.
 *
 * ⚠️ **Au moins un champ requis** — `{ }` vide → 400
 *    `VALIDATION_ERROR` (`.refine()` côté Zod backend).
 *
 * ⚠️ **Idempotent** — No-op 200 si les valeurs sont identiques.
 *
 * ⚠️ **Fonctionne sur org non publiée / fermée** — Les flags sont
 *    stockés et prennent effet à la prochaine publication.
 *
 * **Invalidation** — `platformOrganizationsKeys.organizations.all()`
 * après succès. Marque obsolètes : la liste paginée, la fiche
 * détaillée, les options de sélecteur.
 *
 * @param callbacks — callbacks optionnels (`onSuccess`, `onError`).
 * @returns Mutation recevant `{ id, body }` et renvoyant l'état de
 *   curation mis à jour.
 * @throws `ApiError` — 400 aucun champ ; 401 sans session ; 403
 *   permission `platform.manage_marketplace` requise ; 404 introuvable.
 *
 * @example
 *   ```tsx
 *   const feature = usePlatformOrganizationUpdateFeature({
 *     onSuccess: () => toast.add({ type: 'success', description: 'Mis en avant.' }),
 *   });
 *   feature.mutate({ id: orgId, body: { isFeatured: true, sortOrder: 10 } });
 *   ```
 */
export function usePlatformOrganizationUpdateFeature(
  callbacks: PlatformMutationCallbacks<PlatformOrganizationsControllerUpdateFeatureResponse> = {},
): UseMutationResult<
  PlatformOrganizationsControllerUpdateFeatureResponse,
  Error,
  { id: string; body: PlatformOrganizationsControllerUpdateFeatureBody }
> {
  return usePlatformMutation(
    ({ id, body }) => platformOrganizationsApi.updateFeature(id, body),
    [platformOrganizationsKeys.organizations.all()],
    callbacks,
  );
}

/**
 * Mutation de modération — retrait forcé d'une organisation de la
 * marketplace publique.
 *
 * ⚠️ **Motif obligatoire** (3–500 chars) — Tracé dans
 *    `audit_events.metadata.reason`. L'admin plateforme DOIT
 *    documenter la décision.
 *
 * ⚠️ **Slug NON effacé** — L'org peut re-publier avec le même slug.
 *
 * ⚠️ **Curation préservée** — `isFeatured` et `sortOrder` ne sont
 *    PAS touchés.
 *
 * ⚠️ **Idempotent** — POST sur org déjà unpublished = no-op 200.
 *
 * **Invalidation** — `platformOrganizationsKeys.organizations.all()`
 * après succès.
 *
 * @param callbacks — callbacks optionnels (`onSuccess`, `onError`).
 * @returns Mutation recevant `{ id, body }` et renvoyant l'état de
 *   publication mis à jour (`isMarketplacePublic: false`).
 * @throws `ApiError` — 400 raison invalide ; 401 sans session ; 403
 *   permission `platform.manage_marketplace` requise ; 404 introuvable.
 *
 * @example
 *   ```tsx
 *   const unpublish = usePlatformOrganizationForceUnpublish({
 *     onSuccess: () => setDialogOpen(false),
 *   });
 *   unpublish.mutate({
 *     id: orgId,
 *     body: { reason: 'Contenu non conforme à la charte.' },
 *   });
 *   ```
 */
export function usePlatformOrganizationForceUnpublish(
  callbacks: PlatformMutationCallbacks<PlatformOrganizationsControllerForceUnpublishResponse> = {},
): UseMutationResult<
  PlatformOrganizationsControllerForceUnpublishResponse,
  Error,
  { id: string; body: PlatformOrganizationsControllerForceUnpublishBody }
> {
  return usePlatformMutation(
    ({ id, body }) => platformOrganizationsApi.forceUnpublish(id, body),
    [platformOrganizationsKeys.organizations.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════

/** Préfixe de cache des vérifications d'une organisation. @internal */
const verificationsKey = (organizationId: string) =>
  [...platformOrganizationsKeys.organizations.all(), 'verifications', organizationId] as const;

/** Préfixe de cache des identifiants d'une organisation. @internal */
const identifiersKey = (organizationId: string) =>
  [...platformOrganizationsKeys.organizations.all(), 'identifiers', organizationId] as const;

/** Préfixe de cache des memberships d'une organisation. @internal */
const membershipsKey = (organizationId: string) =>
  [...platformOrganizationsKeys.organizations.all(), 'memberships', organizationId] as const;

/** Préfixe de cache des invitations d'une organisation. @internal */
const invitationsKey = (organizationId: string) =>
  [...platformOrganizationsKeys.organizations.all(), 'invitations', organizationId] as const;

/** Préfixe de cache des exercices fiscaux d'une organisation. @internal */
const fiscalYearsKey = (organizationId: string) =>
  [...platformOrganizationsKeys.organizations.all(), 'fiscal-years', organizationId] as const;

/**
 * Clé de cache des **grants d'accès** d'une organisation.
 *
 * Invalider cette clé (`invalidateQueries({ queryKey: grantsKey(orgId) })`)
 * invalide la liste des grants ET (par préfixe) toutes les vues
 * dérivées potentielles (ex. un futur `grantDetailKey`).
 *
 * ⚠️ **Nested sous `organizations.all()`** — Invalider
 *    `organizations.all()` (via `updateFeature`/`forceUnpublish`)
 *    n'invalide PAS les grants (les grants sont une sub-resource
 *    distincte). C'est VOULU — les mutations curation ne touchent
 *    pas `access_grants`.
 *
 * @internal
 */
const grantsKey = (organizationId: string) =>
  [...platformOrganizationsKeys.organizations.all(), 'grants', organizationId] as const;

/**
 * Charge une **vérification** individuelle d'une organisation (audit
 * plateforme).
 *
 * ⚠️ **`enabled` conditionnel** — Si `organizationId` OU
 *    `verificationId` est vide, la query est désactivée.
 *
 * ⚠️ **Append-only** — la ressource ne mute jamais. `staleTime` peut
 *    être élevé (5 min par défaut, à surcharger via `options.staleTime`).
 *
 * @param organizationId — UUID de l'organisation cible.
 * @param verificationId — UUID de la vérification.
 * @param options        — options TanStack.
 * @returns `UseQueryResult<VerificationResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ; 403
 *   `platform.manage_users` requise ; 404 `verifications.not_found`.
 *
 * @example
 *   ```tsx
 *   const { data: verification, isPending } =
 *     usePlatformOrganizationVerification(orgId, verificationId);
 *   ```
 */
export function usePlatformOrganizationVerification(
  organizationId: string,
  verificationId: string,
  options: PlatformQueryOptions<PlatformOrganizationsControllerFindVerificationResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerFindVerificationResponse> {
  return useQuery({
    ...options,
    queryKey: [...verificationsKey(organizationId), verificationId] as const,
    queryFn: () => platformOrganizationsApi.findVerification(organizationId, verificationId),
    enabled: Boolean(organizationId) && Boolean(verificationId) && (options.enabled ?? true),
  });
}

/**
 * Charge un **identifiant officiel** individuel d'une organisation.
 *
 * ⚠️ **`enabled` conditionnel** — Si `organizationId` OU
 *    `identifierId` est vide, la query est désactivée.
 *
 * @param organizationId — UUID de l'organisation cible.
 * @param identifierId   — UUID de l'identifiant.
 * @param options        — options TanStack.
 * @returns `UseQueryResult<IdentifierResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ; 403
 *   permission requise ; 404 `identifiers.not_found`.
 *
 * @example
 *   ```tsx
 *   const { data: identifier } =
 *     usePlatformOrganizationIdentifier(orgId, identifierId);
 *   ```
 */
export function usePlatformOrganizationIdentifier(
  organizationId: string,
  identifierId: string,
  options: PlatformQueryOptions<PlatformOrganizationsControllerFindIdentifierResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerFindIdentifierResponse> {
  return useQuery({
    ...options,
    queryKey: [...identifiersKey(organizationId), identifierId] as const,
    queryFn: () => platformOrganizationsApi.findIdentifier(organizationId, identifierId),
    enabled: Boolean(organizationId) && Boolean(identifierId) && (options.enabled ?? true),
  });
}

/**
 * Charge un **membership** individuel d'une organisation.
 *
 * ⚠️ **Lecture seule plateforme** — Les mutations (PATCH statut,
 *    DELETE révocation) restent org-scoped. Cet hook est utilisé
 *    uniquement pour l'overlay de détail.
 *
 * ⚠️ **`enabled` conditionnel** — Si `organizationId` OU
 *    `membershipId` est vide, la query est désactivée.
 *
 * @param organizationId — UUID de l'organisation cible.
 * @param membershipId   — UUID du membership.
 * @param options        — options TanStack.
 * @returns `UseQueryResult<MembershipResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ; 403
 *   permission requise ; 404 `memberships.not_found`.
 *
 * @example
 *   ```tsx
 *   const { data: membership } =
 *     usePlatformOrganizationMembership(orgId, membershipId);
 *   ```
 */
export function usePlatformOrganizationMembership(
  organizationId: string,
  membershipId: string,
  options: PlatformQueryOptions<PlatformOrganizationsControllerFindMembershipResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerFindMembershipResponse> {
  return useQuery({
    ...options,
    queryKey: [...membershipsKey(organizationId), membershipId] as const,
    queryFn: () => platformOrganizationsApi.findMembership(organizationId, membershipId),
    enabled: Boolean(organizationId) && Boolean(membershipId) && (options.enabled ?? true),
  });
}

/**
 * Charge une **invitation** individuelle d'une organisation.
 *
 * ⚠️ **`enabled` conditionnel** — Si `organizationId` OU
 *    `invitationId` est vide, la query est désactivée.
 *
 * @param organizationId — UUID de l'organisation cible.
 * @param invitationId   — UUID de l'invitation.
 * @param options        — options TanStack.
 * @returns `UseQueryResult<InvitationResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ; 403
 *   permission requise ; 404 `invitations.not_found`.
 *
 * @example
 *   ```tsx
 *   const { data: invitation } =
 *     usePlatformOrganizationInvitation(orgId, invitationId);
 *   ```
 */
export function usePlatformOrganizationInvitation(
  organizationId: string,
  invitationId: string,
  options: PlatformQueryOptions<PlatformOrganizationsControllerFindInvitationResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerFindInvitationResponse> {
  return useQuery({
    ...options,
    queryKey: [...invitationsKey(organizationId), invitationId] as const,
    queryFn: () => platformOrganizationsApi.findInvitation(organizationId, invitationId),
    enabled: Boolean(organizationId) && Boolean(invitationId) && (options.enabled ?? true),
  });
}

/**
 * Charge un **exercice fiscal** individuel d'une organisation.
 *
 * ⚠️ **`enabled` conditionnel** — Si `organizationId` OU
 *    `fiscalYearId` est vide, la query est désactivée.
 *
 * @param organizationId — UUID de l'organisation cible.
 * @param fiscalYearId   — UUID de l'exercice fiscal.
 * @param options        — options TanStack.
 * @returns `UseQueryResult<FiscalYearResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ; 403
 *   permission requise ; 404 `fiscal_years.not_found`.
 *
 * @example
 *   ```tsx
 *   const { data: fiscalYear } =
 *     usePlatformOrganizationFiscalYear(orgId, fiscalYearId);
 *   ```
 */
export function usePlatformOrganizationFiscalYear(
  organizationId: string,
  fiscalYearId: string,
  options: PlatformQueryOptions<PlatformOrganizationsControllerFindFiscalYearResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerFindFiscalYearResponse> {
  return useQuery({
    ...options,
    queryKey: [...fiscalYearsKey(organizationId), fiscalYearId] as const,
    queryFn: () => platformOrganizationsApi.findFiscalYear(organizationId, fiscalYearId),
    enabled: Boolean(organizationId) && Boolean(fiscalYearId) && (options.enabled ?? true),
  });
}

/**
 * Charge une page de **grants d'accès** d'une organisation (audit
 * cross-org).
 *
 * ⚠️ **Audit de conformité** — Utilisé pour :
 *    - la conformité OHADA (rôles sensibles attribués à des users
 *      non habilités) ;
 *    - la détection d'escalade (`org_owner` à un user récent) ;
 *    - le support (diagnostic de conflits d'accès).
 *
 * ⚠️ **Filtres disponibles** :
 *    - `membershipId` — restreindre à un membre précis ;
 *    - `memberSearch` — recherche partielle par nom, e-mail ou identifiant du membre ;
 *    - `roleId` — restreindre à un rôle précis ;
 *    - `status` (`active` | `revoked`) ;
 *    - `cursor` / `limit`.
 *
 * ⚠️ **`enabled` conditionnel** — Si `organizationId` est vide, la
 *    query est désactivée (évite un fetch sur
 *    `/v1/platform/organizations//grants`).
 *
 * @param organizationId — UUID de l'organisation cible.
 * @param query          — filtres + pagination keyset (défaut `{}`).
 * @param options        — options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 query invalide ;
 *   401 sans session ; 403 `platform.manage_users` requise ; 404
 *   organisation introuvable.
 *
 * @example
 *   ```tsx
 *   const { data, isPending } = usePlatformOrganizationGrants(orgId, {
 *     status: 'active',
 *     limit: 50,
 *   });
 *   ```
 */
export function usePlatformOrganizationGrants(
  organizationId: string,
  query: PlatformOrganizationsControllerListGrantsQuery = {},
  options: PlatformQueryOptions<PlatformOrganizationsControllerListGrantsResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerListGrantsResponse> {
  return useQuery({
    ...options,
    queryKey: [...grantsKey(organizationId), { ...query }] as const,
    queryFn: () => platformOrganizationsApi.listGrants(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge un **grant d'accès** individuel d'une organisation.
 *
 * ⚠️ **`enabled` conditionnel** — Si `organizationId` OU `grantId` est
 *    vide, la query est désactivée.
 *
 * La vue plateforme reste en lecture seule. La création et la révocation
 * passent par les hooks organisationnels et exigent `members.manage`.
 *
 * @param organizationId — UUID de l'organisation cible.
 * @param grantId        — UUID du grant.
 * @param options        — options TanStack.
 * @returns `UseQueryResult<AccessGrantResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ; 403
 *   permission requise ; 404 `grants.not_found`.
 *
 * @example
 *   ```tsx
 *   const { data: grant } =
 *     usePlatformOrganizationGrant(orgId, grantId);
 *   ```
 */
export function usePlatformOrganizationGrant(
  organizationId: string,
  grantId: string,
  options: PlatformQueryOptions<PlatformOrganizationsControllerFindGrantResponse> = {},
): UseQueryResult<PlatformOrganizationsControllerFindGrantResponse> {
  return useQuery({
    ...options,
    queryKey: [...grantsKey(organizationId), grantId] as const,
    queryFn: () => platformOrganizationsApi.findGrant(organizationId, grantId),
    enabled: Boolean(organizationId) && Boolean(grantId) && (options.enabled ?? true),
  });
}
