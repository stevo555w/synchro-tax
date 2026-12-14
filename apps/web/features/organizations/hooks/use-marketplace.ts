/**
 * @module features/organizations/hooks/use-marketplace
 *
 * @description **Hooks TanStack Query du marketplace public** —
 * wrappers typés autour de `organizationsApi` pour les endpoints
 * `@Public()` `/v1/organizations/marketplace/*`.
 *
 * **Couverture** :
 *   - `useMarketplaces` — liste paginée des orgs publiées.
 *   - `useMarketplaceBySlug` — fiche détaillée par slug.
 *   - `useMarketplaceLookup` — payload ultra-léger pour SSR login.
 *
 * **Cache keys — inline** — Les query keys sont définies inline
 * (`['marketplace', 'list', { ...query }]`) pour rester
 * auto-suffisantes. Pour homogénéité, un futur `marketplaceKeys`
 * centralisé peut remplacer les inline sans casser les consommateurs.
 *
 * **Pas d'authentification** — Les endpoints `marketplace/*` sont
 * publics (pas de session requise). Aucun `enabled` spécifique n'est
 * nécessaire.
 *
 * ⚠️ **`useMarketplaceLookup` — usage SSR** — L'endpoint `/lookup`
 *    retourne un payload < 1 KB destiné au SSR de la page login
 *    org-scoped (`app/[locale]/(auth)/login/[slug]/page.tsx`). Le
 *    hook est exposé pour les cas CLIENT (ex. prévisualisation de
 *    thème), mais l'usage SSR direct via `fetch` de
 *    `organizationsApi.lookup(slug)` reste préférable (cache HTTP
 *    60 s recommandé côté CDN).
 *
 * ⚠️ **Invalidation** — Les hooks de `use-organizations` invalident
 *    `['marketplace']` sur publish/unpublish/updateCustomization. Les
 *    queries marketplace se rafraîchissent automatiquement en
 *    arrière-plan.
 *
 * Dépend de :
 *   - **@tanstack/react-query** : `useQuery`, `UseQueryOptions`,
 *     `UseQueryResult`
 *   - **@workspace/contracts** : `OrganizationsControllerListPublicQuery`,
 *     `OrganizationsControllerListPublicResponse`,
 *     `OrganizationsControllerFindPublicBySlugQuery`,
 *     `OrganizationsControllerFindPublicBySlugResponse`,
 *     `OrganizationsControllerFindPublicBySlugForLookupResponse`
 *   - **@/features/organizations/api** : `organizationsApi`
 *
 * Utilisé par :
 *   - `apps/web/app/[locale]/(public)/marketplace/page.tsx`
 *   - `apps/web/app/[locale]/(public)/marketplace/[slug]/page.tsx`
 *   - `apps/web/features/organizations/components/marketplace/*`
 *
 * Migrations d'origine :
 *   - `0024_organization_marketplace` (slug, branding, theme)
 *   - `0011_row_level_security` (vue `v_public_organizations`)
 */

import { useQuery, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query';

import type {
  OrganizationsControllerFindPublicBySlugForLookupResponse,
  OrganizationsControllerFindPublicBySlugQuery,
  OrganizationsControllerFindPublicBySlugResponse,
  OrganizationsControllerListPublicQuery,
  OrganizationsControllerListPublicResponse,
} from '@workspace/contracts';

import * as organizationsApi from '@/features/organizations/api';

// ════════════════════════════════════════════════════════════════════════════
// TYPES COMMUNS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options standards d'une query marketplace.
 *
 * `queryKey` et `queryFn` ne sont pas surchargeables — la clé et le
 * fetch restent centralisés.
 */
export type MarketplaceQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  'queryKey' | 'queryFn'
>;

// ════════════════════════════════════════════════════════════════════════════
// QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * `GET /v1/organizations/marketplace` — liste paginée des organisations
 * publiées (`is_marketplace_public = true AND closed_at IS NULL`).
 *
 * Filtres : `countryCode`, `featured`, `search`, `cursor`, `limit`.
 * Tri canonique : `(isFeatured DESC, sortOrder ASC, id ASC)`.
 *
 * @param query   — filtres + pagination keyset (défaut `{}`).
 * @param options — options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 filtres invalides
 *   (regex country, limit > 100) ; 500 rare.
 *
 * @example
 *   ```tsx
 *   const { data, isPending } = useMarketplaces({
 *     countryCode: 'CM',
 *     featured: true,
 *     limit: 20,
 *   });
 *   ```
 */
export function useMarketplaces(
  query: OrganizationsControllerListPublicQuery = {},
  options: MarketplaceQueryOptions<OrganizationsControllerListPublicResponse> = {},
): UseQueryResult<OrganizationsControllerListPublicResponse> {
  return useQuery({
    ...options,
    queryKey: ['marketplace', 'list', { ...query }],
    queryFn: () => organizationsApi.listMarketplaces(query),
  });
}

/**
 * `GET /v1/organizations/marketplace/:slug` — fiche détaillée d'une
 * organisation publiée par son slug.
 *
 * Inclut optionnellement le catalogue d'articles
 * (`includeCatalogItems`, plafonné à 50 par `catalogItemLimit`).
 *
 * ⚠️ **Slug inconnu → 404** — Pas de fallback silencieux. Le client
 *    affiche `<OrganizationNotFound>` ou redirige vers `/marketplace`.
 *
 * @param slug    — slug URL-safe de l'organisation (kebab-case).
 * @param query   — `{ includeCatalogItems?, catalogItemLimit? }`.
 * @param options — options TanStack.
 * @returns `UseQueryResult<PublicOrganizationDetails>`.
 * @throws `ApiError` (via `result.error`) — 400 query invalide ;
 *   404 slug introuvable.
 *
 * @example
 *   ```tsx
 *   const { data: org } = useMarketplaceBySlug('acme-cm', {
 *     includeCatalogItems: true,
 *     catalogItemLimit: 20,
 *   });
 *   ```
 */
export function useMarketplaceBySlug(
  slug: string,
  query: OrganizationsControllerFindPublicBySlugQuery = {},
  options: MarketplaceQueryOptions<OrganizationsControllerFindPublicBySlugResponse> = {},
): UseQueryResult<OrganizationsControllerFindPublicBySlugResponse> {
  return useQuery({
    ...options,
    queryKey: ['marketplace', 'bySlug', slug, { ...query }],
    queryFn: () => organizationsApi.getBySlug(slug, query),
    // ⚠️ Désactive tant que le slug est vide.
    enabled: Boolean(slug) && (options.enabled ?? true),
  });
}

/**
 * `GET /v1/organizations/marketplace/:slug/lookup` — payload ultra-léger
 * (< 1 KB) pour pages login/register org-scoped.
 *
 * Contient UNIQUEMENT : `{ id, slug, displayName, logoUrl, coverUrl,
 * theme, loginHeroText, loginBackgroundUrl, countryCode }`.
 *
 * ⚠️ **Usage SSR préféré** — Pour la page login
 *    (`app/[locale]/(auth)/login/[slug]/page.tsx`), appeler
 *    directement `organizationsApi.lookup(slug)` depuis le Server
 *    Component. Ce hook est réservé aux cas CLIENT (prévisualisation
 *    de thème, etc.).
 *
 * @param slug    — slug URL-safe de l'organisation.
 * @param options — options TanStack.
 * @returns `UseQueryResult<PublicOrganizationLookup>`.
 * @throws `ApiError` (via `result.error`) — 404 si le slug n'existe
 *   pas ou si l'org n'est pas publiée.
 *
 * @example
 *   ```tsx
 *   // Côté client (rare) — preview de thème avant login
 *   const { data: lookup } = useMarketplaceLookup(slug);
 *   ```
 */
export function useMarketplaceLookup(
  slug: string,
  options: MarketplaceQueryOptions<OrganizationsControllerFindPublicBySlugForLookupResponse> = {},
): UseQueryResult<OrganizationsControllerFindPublicBySlugForLookupResponse> {
  return useQuery({
    ...options,
    queryKey: ['marketplace', 'lookup', slug],
    queryFn: () => organizationsApi.lookup(slug),
    // ⚠️ Désactive tant que le slug est vide.
    enabled: Boolean(slug) && (options.enabled ?? true),
    // ⚠️ Le branding change rarement — staleTime 60 s (miroir du cache
    //    HTTP recommandé côté CDN).
    staleTime: 60_000,
  });
}
