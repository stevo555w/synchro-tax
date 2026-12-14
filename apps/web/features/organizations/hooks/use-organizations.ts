/**
 * @module features/organizations/hooks/use-organizations
 *
 * @description **Hooks TanStack Query org-scoped** — wrappers typés
 * autour de `organizationsApi` pour les endpoints `/v1/organizations/*`
 * (CRUD, branding, publish, soft-close).
 *
 * **Couverture** :
 *   - **CRUD** — `useOrganization`, `useCreateOrganization`,
 *     `useUpdateOrganization`.
 *   - **Branding** — `useUpdateOrganizationCustomization`.
 *   - **Publication** — `usePublishOrganizationMarketplace`,
 *     `useUnpublishOrganizationMarketplace`.
 *   - **Soft-close** — `useSoftCloseOrganization`.
 *
 * **Cache keys — inline** — Les query keys sont définies inline
 * (`['organizations', 'detail', id]`) pour rester auto-suffisantes
 * (aucun import de `lib/state/query-keys`). Pour homogénéité avec
 * `platformOrganizationsKeys`, un futur `organizationsKeys` centralisé
 * peut remplacer les inline sans casser les consommateurs :
 *
 *   ```ts
 *   export const organizationsKeys = {
 *     all: ['organizations'] as const,
 *     detail: (id: string) =>
 *       [...organizationsKeys.all, 'detail', id] as const,
 *   } as const;
 *   ```
 *
 * **Invalidation ciblée** :
 *   - `create` → `['organizations']` root (broad — couvre list/detail
 *     de toutes les vues éventuelles)
 *   - `update` → `['organizations', 'detail', id]`
 *   - `updateCustomization` → `['organizations', 'detail', id]`
 *     + `['marketplace']` (branding affecte la fiche publique)
 *   - `publish` / `unpublish` → detail + `['marketplace']`
 *   - `softClose` → `['organizations']` root + `['marketplace']`
 *     (l'org disparaît de l'annuaire public si elle était publiée)
 *
 * ⚠️ **Assets NON couverts** — `uploadAsset` (`UploadFileFn`) et
 *    `deleteAsset` (utilitaire interne) ne sont PAS des hooks. Ils
 *    s'utilisent directement depuis `organizationsApi` (via
 *    `<ImageInput upload={...}>` et cleanup manuel pour les brouillons
 *    abandonnés).
 *
 * ⚠️ **Types mixtes** — Les hooks utilisent les types du contrat
 *    existant (`CreateOrganizationRequest`, `OrganizationResponse`,
 *    `MarketplacePublicationStateDto`). Les body/query spécifiques
 *    (update fiscal, soft-close) utilisent les types `OrganizationsController*`
 *    générés par OpenAPI, conformément à l'API façade.
 *
 * ⚠️ **Erreurs** — Aucune erreur n'est interceptée. Les `ApiError`
 *    remontent directement à TanStack Query. Les callbacks `onError`
 *    des mutations sont optionnels.
 *
 * Dépend de :
 *   - **@tanstack/react-query** : `useMutation`, `useQuery`,
 *     `useQueryClient`, `UseMutationResult`, `UseQueryOptions`,
 *     `UseQueryResult`
 *   - **@workspace/contracts** : `CreateOrganizationRequest`,
 *     `CreateOrganizationResponse`, `MarketplacePublicationStateDto`,
 *     `OrganizationResponse`, `PublishMarketplaceRequest`,
 *     `UnpublishMarketplaceRequest`, `UpdateOrganizationBrandingRequest`,
 *     `OrganizationsControllerUpdateBody`, `OrganizationsControllerSoftCloseBody`
 *   - **@/features/organizations/api** : `organizationsApi` façade
 *     (importée comme namespace : `import * as organizationsApi from '../api'`)
 *
 * Utilisé par :
 *   - `apps/web/features/organizations/flows/create-organization-flow.tsx`
 *   - `apps/web/app/[locale]/(app)/o/[organizationId]/settings/*`
 *   - `apps/web/features/organizations/components/*`
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (organizations)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0024_organization_marketplace` (slug, branding, theme)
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
  CreateOrganizationRequest,
  CreateOrganizationResponse,
  MarketplacePublicationStateDto,
  OrganizationResponse,
  PublishMarketplaceRequest,
  UnpublishMarketplaceRequest,
  UpdateOrganizationBrandingRequest,
  OrganizationsControllerSoftCloseBody,
  OrganizationsControllerUpdateBody,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';

// ════════════════════════════════════════════════════════════════════════════
// TYPES COMMUNS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options standards d'une query organisation.
 *
 * `queryKey` et `queryFn` ne sont pas surchargeables — la clé et le
 * fetch restent centralisés. Les options TanStack (`enabled`,
 * `staleTime`, `placeholderData`, `select`) restent disponibles.
 */
export type OrganizationQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  'queryKey' | 'queryFn'
>;

/**
 * Callbacks optionnels des mutations organisation.
 *
 * ⚠️ `onSuccess` est appelé APRÈS l'invalidation des caches. L'UI
 *    peut fermer un dialog immédiatement pendant que TanStack refetch
 *    en arrière-plan.
 */
export interface OrganizationMutationCallbacks<TData> {
  /** Appelé après succès HTTP + invalidation; une promesse retarde la fin de mutation. */
  onSuccess?: (data: TData) => void | Promise<void>;
  /** Appelé en cas d'échec ; l'erreur n'est PAS masquée. */
  onError?: (error: Error) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPER — mutation avec invalidation
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit une mutation qui invalide les clés données au succès.
 *
 * ⚠️ **Fire-and-forget** — Les `invalidateQueries` ne sont pas
 *    attendues (`void`). L'appel `onSuccess` du caller est immédiat,
 *    les refetch se font en arrière-plan.
 *
 * @internal
 */
function useOrganizationMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKeys: readonly (readonly unknown[])[],
  callbacks: OrganizationMutationCallbacks<TData> = {},
): UseMutationResult<TData, Error, TVariables> {
  const queryClient = useQueryClient();

  return useMutation<TData, Error, TVariables>({
    mutationFn,
    onSuccess: async (data) => {
      for (const queryKey of invalidationKeys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      await callbacks.onSuccess?.(data);
    },
    onError: (error) => callbacks.onError?.(error),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// QUERIES — lecture
// ════════════════════════════════════════════════════════════════════════════

/**
 * `GET /v1/organizations/:id` — charge la fiche complète d'une
 * organisation dont l'utilisateur est membre actif.
 *
 * @param organizationId — UUID de l'organisation (PK).
 * @param options        — options TanStack (défaut `{}`).
 * @returns `UseQueryResult<OrganizationResponse>`.
 * @throws `ApiError` (via `result.error`) — 401 sans session ;
 *   403 non-membre ; 404 introuvable.
 *
 * @example
 *   ```tsx
 *   const { data: org, isPending } = useOrganization(organizationId);
 *   ```
 */
export function useOrganization(
  organizationId: string,
  options: OrganizationQueryOptions<OrganizationResponse> = {},
): UseQueryResult<OrganizationResponse> {
  return useQuery({
    ...options,
    queryKey: ['organizations', 'detail', organizationId],
    queryFn: () => organizationsApi.get(organizationId),
    // ⚠️ Désactive tant que l'ID est vide — évite un fetch sur `/` (404).
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// MUTATIONS — création / mise à jour
// ════════════════════════════════════════════════════════════════════════════

/**
 * `POST /v1/organizations` — crée une organisation contribuable avec
 * profil fiscal + branding initial.
 *
 * ⚠️ **Idempotency-Key obligatoire** — Le caller génère la clé
 *    (typiquement `newIdempotencyKey()`). La mutation prend
 *    `{ body, idempotencyKey }` en variable.
 *
 * ⚠️ **`kind`/`countryCode`/`baseCurrency` immuables** après création
 *    (traçabilité OHADA).
 *
 * **Invalidation** — `['organizations']` root (couvre futurs listes /
 * détails). Le caller peut chaîner un refetch de session via
 * `onSuccess`.
 *
 * @param callbacks — callbacks optionnels.
 * @returns Mutation recevant `{ body, idempotencyKey }` et renvoyant
 *   `{ organization, fiscalYear | null }`.
 * @throws `ApiError` — 400 DTO invalide ; 401 sans session ; 403
 *   permission insuffisante ; 409 `marketplace.slug_taken`.
 *
 * @example
 *   ```tsx
 *   const create = useCreateOrganization({
 *     onSuccess: ({ organization }) => router.push(`/o/${organization.id}`),
 *   });
 *   create.mutate({
 *     body: { kind: 'legal_entity', legalName: 'Acme SARL', ... },
 *     idempotencyKey: newIdempotencyKey(),
 *   });
 *   ```
 */
export function useCreateOrganization(
  callbacks: OrganizationMutationCallbacks<CreateOrganizationResponse> = {},
): UseMutationResult<
  CreateOrganizationResponse,
  Error,
  { body: CreateOrganizationRequest; idempotencyKey: string }
> {
  return useOrganizationMutation(
    ({ body, idempotencyKey }) => organizationsApi.create(body, idempotencyKey),
    [['organizations']],
    callbacks,
  );
}

/**
 * `PATCH /v1/organizations/:id` — mise à jour partielle du profil
 * **fiscal** (hors branding).
 *
 * Champs modifiables : `legalName`, `tradeName`, `sector`, `region`,
 * `city`, `address`, `fiscalYearStartMonth`,
 * `requireDeclarationReview`, `taxAuthorityId`, `taxCentreId`.
 *
 * ⚠️ **Branding séparé** — Pour `logoUrl`, `coverUrl`, `theme`, `slug`,
 *    etc., utiliser `useUpdateOrganizationCustomization`.
 *
 * **Invalidation** — `['organizations', 'detail', id]`.
 *
 * @param callbacks — callbacks optionnels.
 * @returns Mutation recevant `{ id, body }` et renvoyant
 *   `OrganizationResponse`.
 * @throws `ApiError` — 400 DTO invalide ; 401 sans session ; 403
 *   permission insuffisante ; 404 introuvable.
 *
 * @example
 *   ```tsx
 *   const update = useUpdateOrganization();
 *   update.mutate({
 *     id: orgId,
 *     body: { legalName: 'Acme SARL (renommée)' },
 *   });
 *   ```
 */
export function useUpdateOrganization(
  callbacks: OrganizationMutationCallbacks<OrganizationResponse> = {},
): UseMutationResult<
  OrganizationResponse,
  Error,
  { id: string; body: OrganizationsControllerUpdateBody }
> {
  return useOrganizationMutation(
    ({ id, body }) => organizationsApi.update(id, body),
    [['organizations']], // broad — couvre detail + listes éventuelles
    callbacks,
  );
}

/**
 * `PATCH /v1/organizations/:id/branding` — mise à jour du branding
 * visuel et des paramètres publics (slug, contact, descriptions,
 * thème).
 *
 * ⚠️ **`slug` null interdit si `isMarketplacePublic = true`** —
 *    Dépublier avant de retirer le slug.
 *
 * **Invalidation** — `['organizations']` + `['marketplace']` (le
 * branding affecte la fiche publique + la carte marketplace).
 *
 * @param callbacks — callbacks optionnels.
 * @returns Mutation recevant `{ id, body }` et renvoyant
 *   `OrganizationResponse`.
 * @throws `ApiError` — 400 DTO invalide ; 401 ; 403 ; 404 ; 409
 *   `marketplace.slug_taken`.
 *
 * @example
 *   ```tsx
 *   const updateBranding = useUpdateOrganizationCustomization();
 *   updateBranding.mutate({
 *     id: orgId,
 *     body: { theme: { primaryColor: '#0066CC' } },
 *   });
 *   ```
 */
export function useUpdateOrganizationCustomization(
  callbacks: OrganizationMutationCallbacks<OrganizationResponse> = {},
): UseMutationResult<
  OrganizationResponse,
  Error,
  { id: string; body: UpdateOrganizationBrandingRequest }
> {
  return useOrganizationMutation(
    ({ id, body }) => organizationsApi.updateCustomization(id, body),
    [['organizations'], ['marketplace']],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// MUTATIONS — publication marketplace
// ════════════════════════════════════════════════════════════════════════════

/**
 * `POST /v1/organizations/:id/publish` — publie l'organisation dans la
 * marketplace publique avec un slug URL-safe.
 *
 * ⚠️ **Slug obligatoire** — Le caller fournit la valeur finale
 *    (suggestion possible via `toSlug(tradeName)`).
 *
 * **Invalidation** — `['organizations', 'detail', id]` + `['marketplace']`.
 *
 * @param callbacks — callbacks optionnels.
 * @returns Mutation recevant `{ id, body }` et renvoyant
 *   `MarketplacePublicationStateDto`.
 * @throws `ApiError` — 400 slug invalide ; 401 ; 403 permission
 *   `marketplace.publish` requise ; 404 ; 409 `marketplace.slug_taken`.
 *
 * @example
 *   ```tsx
 *   const publish = usePublishOrganizationMarketplace();
 *   publish.mutate({ id: orgId, body: { slug: 'acme-cm' } });
 *   ```
 */
export function usePublishOrganizationMarketplace(
  callbacks: OrganizationMutationCallbacks<MarketplacePublicationStateDto> = {},
): UseMutationResult<
  MarketplacePublicationStateDto,
  Error,
  { id: string; body: PublishMarketplaceRequest }
> {
  return useOrganizationMutation(
    ({ id, body }) => organizationsApi.publish(id, body),
    [['organizations'], ['marketplace']],
    callbacks,
  );
}

/**
 * `POST /v1/organizations/:id/unpublish` — retire l'organisation de la
 * marketplace publique.
 *
 * ⚠️ **Slug conservé** — Le slug reste réservé en base. Aucune autre
 *    org ne peut le prendre tant que l'org n'est pas fermée.
 *
 * **Invalidation** — `['organizations', 'detail', id]` + `['marketplace']`.
 *
 * @param callbacks — callbacks optionnels.
 * @returns Mutation recevant `{ id, body? }` et renvoyant
 *   `MarketplacePublicationStateDto`.
 * @throws `ApiError` — 401 ; 403 ; 404.
 *
 * @example
 *   ```tsx
 *   const unpublish = useUnpublishOrganizationMarketplace();
 *   unpublish.mutate({ id: orgId });
 *   ```
 */
export function useUnpublishOrganizationMarketplace(
  callbacks: OrganizationMutationCallbacks<MarketplacePublicationStateDto> = {},
): UseMutationResult<
  MarketplacePublicationStateDto,
  Error,
  { id: string; body?: UnpublishMarketplaceRequest }
> {
  return useOrganizationMutation(
    ({ id, body }) => organizationsApi.unpublish(id, body ?? {}),
    [['organizations'], ['marketplace']],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// MUTATIONS — soft-close
// ════════════════════════════════════════════════════════════════════════════

/**
 * `DELETE /v1/organizations/:id` — soft-close avec motif optionnel.
 *
 * ⚠️ **Terminal** — Aucune réouverture. Cascade DB : révoque
 *    `organization_identifiers` et invitations pending. Memberships
 *    restent mais deviennent inaccessibles (RLS).
 *
 * ⚠️ **Slug libéré** — L'index partiel exclut les orgs fermées. Le
 *    slug peut être réutilisé par une nouvelle org.
 *
 * **Invalidation** — `['organizations']` + `['marketplace']` (broad —
 * l'org disparaît partout).
 *
 * @param callbacks — callbacks optionnels.
 * @returns Mutation recevant `{ id, body? }` et résolvant à `void`.
 * @throws `ApiError` — 400 raison invalide ; 401 ; 403 permission
 *   owner ; 404.
 *
 * @example
 *   ```tsx
 *   const close = useSoftCloseOrganization({
 *     onSuccess: () => router.push('/dashboard'),
 *   });
 *   close.mutate({
 *     id: orgId,
 *     body: { reason: 'Fusion avec une autre entité légale.' },
 *   });
 *   ```
 */
export function useSoftCloseOrganization(
  callbacks: OrganizationMutationCallbacks<void> = {},
): UseMutationResult<void, Error, { id: string; body?: OrganizationsControllerSoftCloseBody }> {
  return useOrganizationMutation(
    ({ id, body }) => organizationsApi.softClose(id, body ?? {}),
    [['organizations'], ['marketplace']],
    callbacks,
  );
}
