/**
 * @module features/organizations/api
 *
 * @description **Façade API des organisations** — regroupe TOUS les
 * endpoints `/v1/organizations/*` en fonctions nommées courtes,
 * cohérentes avec les autres features du projet (`countriesApi`,
 * `referenceApi`, etc.).
 *
 * **Couverture complète** :
 *   - **CRUD** — `createOrganization`, `getOrganization`,
 *     `updateOrganization` (profil fiscal).
 *   - **Branding** — `updateOrganizationCustomization` (logo, cover,
 *     theme, hero, contact public, slug).
 *   - **Publication Marketplace** — `publishOrganizationMarketplace`,
 *     `unpublishOrganizationMarketplace`.
 *   - **Soft-close** — `softCloseOrganization` (DELETE = `closed_at`
 *     set, aucune ligne supprimée).
 *   - **Identifiants officiels** — `listIdentifiers`,
 *     `createIdentifier`, `updateIdentifier`, `deactivateIdentifier`,
 *     `verifyIdentifier`.
 *   - **Adhésions** — `listMemberships`, `updateMembershipStatus`,
 *     `revokeMembership`; aucune création directe (acceptation
 *     d'invitation uniquement).
 *   - **Vérifications** — `listVerifications`, `createVerification`,
 *     `findLatestVerificationByType` (historique append-only).
 *   - **Assets** — `uploadOrganizationAsset` (create + replace
 *     client-side orchestré), `deleteOrganizationAsset`.
 *   - **Marketplace public** — `listMarketplaceOrganizations`,
 *     `getMarketplaceOrganizationBySlug`, `lookupMarketplaceOrganization`.
 *
 * **Deux contextes d'authentification** :
 *   - **CRUD / branding / publish / assets** — SessionGuard +
 *     OrganizationGuard + permission org (`organization.update` ou
 *     `marketplace.publish`).
 *   - **Marketplace reads** — `@Public()` (pas de session requise),
 *     uniquement sur les orgs publiées (`is_marketplace_public = true
 *     AND closed_at IS NULL`).
 *
 * ⚠️ **Assets multipart** — `uploadOrganizationAsset` utilise
 *    `multipart/form-data` via `createUploadFileFn`. Le backend stocke
 *    dans Supabase Storage et retourne `{ id, name, size, mimeType,
 *    url }` avec `url` HTTPS publique durable.
 *
 * ⚠️ **Replacement strategy** — `uploadOrganizationAsset` orchestre
 *    le remplacement côté client : upload nouveau → persistance
 *    (callback) → suppression ancien. Rollback complet en cas d'échec
 *    (voir JSDoc de la fonction pour la séquence exacte).
 *
 * ⚠️ **Soft-close = DELETE** — Le endpoint `DELETE /v1/organizations/:id`
 *    effectue un soft-close (`closed_at`, `closed_by`, `closed_reason`).
 *    Aucune ligne n'est supprimée. Cascade DB : révoque
 *    `organization_identifiers` et invitations pending. L'opération
 *    est terminale (pas de réouverture).
 *
 * ⚠️ **Table plateforme orgs** — Les endpoints `/v1/platform/
 *    organizations/*` (liste admin, verifications, identifiers,
 *    memberships, invitations, fiscal-years) vivent dans un module
 *    séparé (`./platform.ts`). Ne PAS les dupliquer ici.
 *
 * ⚠️ **Types** — Les fonctions existantes utilisent les alias courts
 *    (`CreateOrganizationRequest`, `OrganizationResponse`, …). Les
 *    routes ajoutées utilisent les types de contrôleurs générés par
 *    OpenAPI, sans DTO frontend redéfini.
 *
 * Dépend de :
 *   - **@workspace/contracts** : types OpenAPI (`OrganizationsController*`)
 *     + alias courts pour les endpoints existants.
 *   - **@/lib/api/client** : `http`, `httpMultipart` (transport partagé).
 *   - **@/features/uploads/api/api** : `createUploadFileFn`
 *     (fabrique de transport multipart).
 *   - **@/components/form/file-uploader** : `UploadFileFn` (type du
 *     contrat `ImageInput`).
 *
 * Utilisé par :
 *   - `apps/web/features/organizations/flows/create-organization-flow.tsx`
 *   - `apps/web/features/organizations/flows/organization-creation-*`
 *   - `apps/web/app/[locale]/(app)/o/[organizationId]/settings/*`
 *   - `apps/web/app/[locale]/(public)/marketplace/*`
 *   - `apps/web/app/[locale]/(auth)/login/[slug]/page.tsx`
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (organizations, roles)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0024_organization_marketplace` (slug, branding, theme)
 */

import type {
  CreateOrganizationRequest,
  CreateOrganizationResponse,
  MarketplacePublicationStateDto,
  OrganizationResponse,
  PublishMarketplaceRequest,
  UnpublishMarketplaceRequest,
  UpdateOrganizationBrandingRequest,
  OrganizationsControllerUpdateBody,
  OrganizationsControllerSoftCloseBody,
  OrganizationsControllerListPublicQuery,
  OrganizationsControllerFindPublicBySlugQuery,
  OrganizationsControllerFindPublicBySlugResponse,
  OrganizationsControllerListPublicResponse,
  OrganizationsControllerFindPublicBySlugForLookupResponse,
  OrganizationsControllerReplaceAssetResponse,
  OrganizationIdentifiersControllerCreateBody,
  OrganizationIdentifiersControllerCreateResponse,
  OrganizationIdentifiersControllerDeactivateResponse,
  OrganizationIdentifiersControllerListQuery,
  OrganizationIdentifiersControllerListResponse,
  OrganizationIdentifiersControllerFindByIdResponse,
  OrganizationIdentifiersControllerUpdateBody,
  OrganizationIdentifiersControllerUpdateResponse,
  OrganizationIdentifiersControllerVerifyBody,
  OrganizationIdentifiersControllerVerifyResponse,
  OrganizationAuthoritiesControllerCreateBody,
  OrganizationAuthoritiesControllerCreateResponse,
  OrganizationAuthoritiesControllerDeregisterResponse,
  OrganizationAuthoritiesControllerFindByIdResponse,
  OrganizationAuthoritiesControllerListResponse,
  OrganizationAuthoritiesControllerUpdateBody,
  OrganizationAuthoritiesControllerUpdateResponse,
  OrganizationMembershipsControllerListQuery,
  OrganizationMembershipsControllerListResponse,
  OrganizationMembershipsControllerFindByIdResponse,
  OrganizationMembershipsControllerRevokeResponse,
  OrganizationMembershipsControllerUpdateStatusBody,
  OrganizationMembershipsControllerUpdateStatusResponse,
  OrganizationVerificationsControllerCreateBody,
  OrganizationVerificationsControllerCreateResponse,
  OrganizationVerificationsControllerFindLatestByTypePathParams,
  OrganizationVerificationsControllerFindLatestByTypeResponse,
  OrganizationVerificationsControllerListQuery,
  OrganizationVerificationsControllerListResponse,
  OrganizationVerificationsControllerFindByIdResponse,
  OrganizationRolesControllerCreateBody,
  OrganizationRolesControllerCreateResponse,
  OrganizationRolesControllerFindByIdResponse,
  OrganizationRolesControllerListPermissionsResponse,
  OrganizationRolesControllerListQuery,
  OrganizationRolesControllerListResponse,
  OrganizationRolesControllerSetPermissionsBody,
  OrganizationRolesControllerSetPermissionsResponse,
  OrganizationRolesControllerUpdateBody,
  OrganizationRolesControllerUpdateResponse,
  AccessGrantsControllerCreateBody,
  AccessGrantsControllerCreateResponse,
  AccessGrantsControllerListQuery,
  AccessGrantsControllerListResponse,
  AccessGrantsControllerFindByIdResponse,
  AccessGrantsControllerRevokeResponse,
  FiscalYearsControllerCloseBody,
  FiscalYearsControllerCloseResponse,
  FiscalYearsControllerListQuery,
  FiscalYearsControllerListResponse,
  FiscalYearsControllerFindByIdResponse,
  FiscalYearsControllerOpenBody,
  FiscalYearsControllerOpenResponse,
  InvitationsControllerCreateBody,
  InvitationsControllerCreateResponse,
  InvitationsControllerFindByIdResponse,
  InvitationsControllerListQuery,
  InvitationsControllerListResponse,
  InvitationsControllerRevokeResponse,
  InvitationsControllerUpdateBody,
  InvitationsControllerUpdateResponse,
} from '@workspace/contracts';

import type { UploadFileFn } from '@/components/form/file-uploader';

import { createUploadFileFn } from '@/features/uploads/api/api';
import { http } from '@/lib/api/client';

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND (constants privées)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Segments d'URL des endpoints `/v1/organizations/*` — centralisés.
 *
 * ⚠️ **Ordre des routes côté backend** — `/marketplace/*` statique AVANT
 *    `/:id` dynamique. Pas de conflit d'interprétation URL côté client
 *    (le client ne réordonne pas).
 */
const ORGANIZATIONS_BACKEND = {
  /** Collection (create). */
  collection: '/v1/organizations',
  /** Fiche par UUID. */
  byId: (id: string) => `/v1/organizations/${encodeURIComponent(id)}`,
  /** Collection des identifiants officiels d'une organisation. */
  identifiers: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/identifiers`,
  /** Identifiant officiel précis dans son organisation propriétaire. */
  identifier: (organizationId: string, identifierId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/identifiers/${encodeURIComponent(identifierId)}`,
  /** Collection des memberships d'une organisation. */
  memberships: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/memberships`,
  /** Membership précis dans son organisation propriétaire. */
  membership: (organizationId: string, membershipId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/memberships/${encodeURIComponent(membershipId)}`,
  /** Collection append-only des vérifications d'une organisation. */
  verifications: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/verifications`,
  /** Collection des administrations liées à une organisation. */
  authorities: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/authorities`,
  /** Rattachement administratif précis de l'organisation propriétaire. */
  authority: (organizationId: string, organizationAuthorityId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/authorities/${encodeURIComponent(organizationAuthorityId)}`,
  /**
   * `GET /v1/organizations/:organizationId/verifications/:verificationId` —
   * détail d'une vérification de l'organisation courante.
   *
   * @throws `ApiError` — 401 ; 403 `organization.read` ; 404 `verifications.not_found`.
   */
  verification: (organizationId: string, verificationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/verifications/${encodeURIComponent(verificationId)}`,

  /** Dernière vérification d'un type dans une organisation. */
  latestVerification: (
    organizationId: string,
    checkType: OrganizationVerificationsControllerFindLatestByTypePathParams['checkType'],
  ) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/verifications/latest/${encodeURIComponent(checkType)}`,

  /** Collection des invitations de l'organisation. */
  invitations: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/invitations`,
  /** Invitation individuelle de l'organisation. */
  invitation: (organizationId: string, invitationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/invitations/${encodeURIComponent(invitationId)}`,
  /** Collection des exercices fiscaux. */
  fiscalYears: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/fiscal-years`,
  /** Exercice fiscal individuel. */
  fiscalYear: (organizationId: string, fiscalYearId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/fiscal-years/${encodeURIComponent(fiscalYearId)}`,
  /** Fermeture d'un exercice fiscal. */
  closeFiscalYear: (organizationId: string, fiscalYearId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/fiscal-years/${encodeURIComponent(fiscalYearId)}/close`,
  /** Collection des grants d'accès de l'organisation. */
  grants: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/grants`,
  /** Grant individuel de l'organisation. */
  grant: (organizationId: string, grantId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/grants/${encodeURIComponent(grantId)}`,
  /** Collection des grants d'un membership. */
  membershipGrants: (organizationId: string, membershipId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/memberships/${encodeURIComponent(membershipId)}/grants`,
  /** Collection des rôles personnalisés de l'organisation. */
  roles: (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/roles`,
  /** Rôle personnalisé individuel. */
  role: (organizationId: string, roleId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/roles/${encodeURIComponent(roleId)}`,
  /** Permissions associées à un rôle personnalisé. */
  rolePermissions: (organizationId: string, roleId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/roles/${encodeURIComponent(roleId)}/permissions`,

  /** Branding (logo, cover, theme, hero, contact). */
  branding: (id: string) => `/v1/organizations/${encodeURIComponent(id)}/branding`,
  /** Publication marketplace (slug requis). */
  publish: (id: string) => `/v1/organizations/${encodeURIComponent(id)}/publish`,
  /** Dépublication marketplace (slug conservé). */
  unpublish: (id: string) => `/v1/organizations/${encodeURIComponent(id)}/unpublish`,
  /** Upload d'un asset (multipart). */
  assets: '/v1/organizations/assets',
  /** Asset par ID (delete). */
  asset: (assetId: string) => `/v1/organizations/assets/${encodeURIComponent(assetId)}`,
  /** Liste marketplace publique. */
  marketplace: '/v1/organizations/marketplace',
  /** Fiche marketplace par slug. */
  marketplaceBySlug: (slug: string) => `/v1/organizations/marketplace/${encodeURIComponent(slug)}`,
  /** Lookup léger pour pages login/register org-scoped. */
  lookup: (slug: string) => `/v1/organizations/marketplace/${encodeURIComponent(slug)}/lookup`,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// CRUD — profil principal
// ════════════════════════════════════════════════════════════════════════════

/**
 * `POST /v1/organizations` — crée une organisation contribuable avec
 * profil fiscal + branding (logo, cover, theme) initial.
 *
 * `kind`, `countryCode`, `baseCurrency` sont **immuables après
 * création** (traçabilité OHADA). Pour les modifier : soft-close +
 * recréer.
 *
 * Le backend génère `id`, `createdBy`, `verificationStatus`
 * (`to_complete`), `createdAt`, `rowVersion` (`1`).
 *
 * ⚠️ **Idempotence** — un `Idempotency-Key` header est requis pour
 *    éviter les doublons en cas de retry réseau. Le caller le génère
 *    (typiquement UUID v4 par soumission via `newIdempotencyKey()`).
 *
 * @param body           — champs validés par `CreateOrganizationSchema`
 *                         (Zod backend).
 * @param idempotencyKey — clé d'idempotence UUID (retries sûrs).
 * @returns `{ organization, fiscalYear | null }` — l'exercice fiscal
 *          est créé si `createDefaultFiscalYear === true` (défaut).
 * @throws `ApiError` — 400 DTO invalide (regex slug, E.164, URL) ;
 *   401 sans session ; 403 permission insuffisante ; 409
 *   `marketplace.slug_taken` si le slug est pris.
 *
 * @example
 *   ```ts
 *   const { organization, fiscalYear } = await create(
 *     {
 *       kind: 'legal_entity',
 *       legalName: 'Acme SARL',
 *       countryCode: 'CM',
 *       baseCurrency: 'XAF',
 *       slug: 'acme-cm',
 *       createDefaultFiscalYear: true,
 *     },
 *     newIdempotencyKey(),
 *   );
 *   ```
 */
export function create(
  body: CreateOrganizationRequest,
  idempotencyKey: string,
): Promise<CreateOrganizationResponse> {
  return http.post<CreateOrganizationResponse>(ORGANIZATIONS_BACKEND.collection, body, {
    idempotencyKey,
    timeoutMs: 60_000,
  });
}

/**
 * `GET /v1/organizations/:id` — fiche complète d'une organisation.
 *
 * Le caller doit être membre actif de l'org
 * (`organization_memberships.status='active'`). Retourne tous les
 * champs exposés par `OrganizationResponse` (profil fiscal, branding,
 * theme, statut marketplace).
 *
 * @param organizationId — UUID de l'organisation.
 * @returns Fiche complète (`OrganizationResponse`).
 * @throws `ApiError` — 401 sans session ; 403 non-membre ; 404
 *   introuvable.
 *
 * @example
 *   ```ts
 *   const org = await get('550e8400-e29b-41d4-a716-446655440000');
 *   console.log(org.legalName, org.isMarketplacePublic);
 *   ```
 */
export function get(organizationId: string): Promise<OrganizationResponse> {
  return http.get<OrganizationResponse>(ORGANIZATIONS_BACKEND.byId(organizationId));
}

/**
 * `PATCH /v1/organizations/:id` — mise à jour partielle du profil
 * **fiscal** (hors branding).
 *
 * Champs modifiables : `legalName`, `tradeName`, `sector`, `region`,
 * `city`, `address`, `fiscalYearStartMonth`, `requireDeclarationReview`,
 * `taxAuthorityId`, `taxCentreId`.
 *
 * ⚠️ **Champs immuables absents** — `kind`, `countryCode`,
 *    `baseCurrency`, `createdBy`. Une tentative de les passer → 400
 *    `VALIDATION_ERROR` (schéma Zod `.strict()`).
 *
 * ⚠️ **`taxCentreId` sans `taxAuthorityId`** — refusé par le CHECK
 *    `organizations_tax_centre_needs_authority`. Le service vérifie
 *    l'état actuel avant l'UPDATE.
 *
 * ⚠️ **Branding séparé** — Pour modifier `logoUrl`, `coverUrl`,
 *    `theme`, `slug`, etc., utiliser `updateOrganizationCustomization`.
 *
 * @param organizationId — UUID de l'organisation.
 * @param body           — champs fiscaux modifiables.
 * @returns Fiche mise à jour (`OrganizationResponse`).
 * @throws `ApiError` — 400 DTO invalide ; 401 sans session ; 403
 *   permission insuffisante ; 404 introuvable.
 *
 * @example
 *   ```ts
 *   const updated = await update('550e8400-e29b-41d4-a716-446655440000', {
 *     legalName: 'Acme SARL (renommée)',
 *     taxAuthorityId: 'dgi-cm-uuid',
 *   });
 *   ```
 */
export function update(
  organizationId: string,
  body: OrganizationsControllerUpdateBody,
): Promise<OrganizationResponse> {
  return http.patch<OrganizationResponse>(ORGANIZATIONS_BACKEND.byId(organizationId), body);
}

// ════════════════════════════════════════════════════════════════════════════
// BRANDING — personnalisation visuelle et publique
// ════════════════════════════════════════════════════════════════════════════

/**
 * `PATCH /v1/organizations/:id/branding` — mise à jour du branding
 * visuel et de la personnalisation des pages de connexion.
 *
 * Champs modifiables : `slug`, `logoUrl`, `coverUrl`, `websiteUrl`,
 * `contactEmail`, `contactPhone`, `shortDescription`,
 * `longDescription`, `loginHeroText`, `loginBackgroundUrl`, `theme`.
 *
 * ⚠️ **`slug` null interdit si `isMarketplacePublic = true`** —
 *    CHECK `organizations_public_needs_slug`. Pour retirer le slug :
 *    d'abord dépublier via `unpublishOrganizationMarketplace`.
 *
 * ⚠️ **`theme` null** — réinitialise le thème au branding neutre
 *    (objet vide côté web).
 *
 * @param organizationId — UUID de l'organisation.
 * @param body           — champs branding modifiables.
 * @returns Fiche mise à jour (`OrganizationResponse`).
 * @throws `ApiError` — 400 DTO invalide (URL https, hex color) ; 401
 *   sans session ; 403 permission insuffisante ; 404 introuvable ;
 *   409 `marketplace.slug_taken` si le slug est déjà pris.
 *
 * @example
 *   ```ts
 *   const updated = await updateCustomization(orgId, {
 *     logoUrl: 'https://storage.example.com/logo.png',
 *     theme: {
 *       primaryColor: '#0066CC',
 *       fontFamily: 'inter',
 *     },
 *   });
 *   ```
 */
export function updateCustomization(
  organizationId: string,
  body: UpdateOrganizationBrandingRequest,
): Promise<OrganizationResponse> {
  return http.patch<OrganizationResponse>(ORGANIZATIONS_BACKEND.branding(organizationId), body);
}

// ════════════════════════════════════════════════════════════════════════════
// PUBLICATION MARKETPLACE
// ════════════════════════════════════════════════════════════════════════════

/**
 * `POST /v1/organizations/:id/publish` — publie l'organisation dans
 * la marketplace publique avec un slug URL-safe.
 *
 * ⚠️ **Slug obligatoire** — pas d'auto-génération serveur. Le
 *    frontend peut suggérer (`toSlug(tradeName)`) mais le client envoie
 *    la valeur finale.
 *
 * ⚠️ **Idempotence** — re-publier avec le même slug = no-op 200.
 *    Publier avec un slug différent = UPDATE (change l'URL publique).
 *
 * @param organizationId — UUID de l'organisation.
 * @param body           — `{ slug }` (3–62 chars, regex kebab-case).
 * @returns État de publication (`MarketplacePublicationStateDto`).
 * @throws `ApiError` — 400 slug invalide ; 401 sans session ; 403
 *   permission `marketplace.publish` requise ; 404 introuvable ;
 *   409 `marketplace.slug_taken`.
 *
 * @example
 *   ```ts
 *   const state = await publish(orgId, {
 *     slug: 'acme-cm',
 *   });
 *   console.log(state.isMarketplacePublic); // true
 *   ```
 */
export function publish(
  organizationId: string,
  body: PublishMarketplaceRequest,
): Promise<MarketplacePublicationStateDto> {
  return http.post<MarketplacePublicationStateDto>(
    ORGANIZATIONS_BACKEND.publish(organizationId),
    body,
  );
}

/**
 * `POST /v1/organizations/:id/unpublish` — retire l'organisation de
 * la marketplace publique.
 *
 * ⚠️ **Slug CONSERVÉ** — `organizations.slug` reste en base. Le slug
 *    est toujours réservé (index partiel sur `slug IS NOT NULL`),
 *    aucune autre org ne peut le prendre tant que l'org n'est pas
 *    fermée.
 *
 * ⚠️ **Idempotence** — unpublish sur org déjà unpublished = no-op 200.
 *
 * @param organizationId — UUID de l'organisation.
 * @param body           — optionnel (réservé pour évolution future).
 * @returns État de publication mis à jour
 *   (`MarketplacePublicationStateDto`, `isMarketplacePublic: false`).
 * @throws `ApiError` — 401 sans session ; 403 permission requise ;
 *   404 introuvable.
 *
 * @example
 *   ```ts
 *   const state = await unpublish(orgId);
 *   console.log(state.isMarketplacePublic); // false
 *   ```
 */
export function unpublish(
  organizationId: string,
  body: UnpublishMarketplaceRequest = {},
): Promise<MarketplacePublicationStateDto> {
  return http.post<MarketplacePublicationStateDto>(
    ORGANIZATIONS_BACKEND.unpublish(organizationId),
    body,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SOFT-CLOSE
// ════════════════════════════════════════════════════════════════════════════

/**
 * `DELETE /v1/organizations/:id` — soft-close avec motif optionnel.
 *
 * ⚠️ **Terminal** — une fois fermée, l'organisation est définitivement
 *    inaccessible (RLS filtre `closed_at IS NULL`). Aucune réouverture
 *    n'est supportée.
 *
 * ⚠️ **Cascade DB** — révoque automatiquement :
 *      - `organization_identifiers` (libère les identifiants) ;
 *      - invitations pending.
 *    Les memberships et grants restent en l'état (traçabilité) mais
 *    deviennent inaccessibles.
 *
 * ⚠️ **Libération du slug** — L'index partiel exclut les orgs fermées.
 *    Le slug peut être réutilisé par une nouvelle org.
 *
 * @param organizationId — UUID de l'organisation.
 * @param body           — `{ reason? }` (3–500 chars si fourni).
 * @returns Void (204 No Content — pas de body).
 * @throws `ApiError` — 400 raison invalide ; 401 sans session ; 403
 *   permission owner requise ; 404 introuvable.
 *
 * @example
 *   ```ts
 *   await softClose(orgId, {
 *     reason: 'Fusion avec une autre entité légale.',
 *   });
 *   ```
 */
export function softClose(
  organizationId: string,
  body: OrganizationsControllerSoftCloseBody = {},
): Promise<void> {
  return http.delete<void>(ORGANIZATIONS_BACKEND.byId(organizationId), { body });
}

// ════════════════════════════════════════════════════════════════════════════
// IDENTIFIANTS OFFICIELS — CRUD et vérification
// ════════════════════════════════════════════════════════════════════════════

/**
 * `GET /v1/organizations/:organizationId/identifiers` — liste les
 * identifiants officiels et leur état de vérification.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param query Filtres et curseur de pagination OpenAPI.
 * @returns Page d'identifiants officiels.
 * @throws `ApiError` si la session, les permissions ou les paramètres sont invalides.
 */
export function listIdentifiers(
  organizationId: string,
  query: OrganizationIdentifiersControllerListQuery = {},
): Promise<OrganizationIdentifiersControllerListResponse> {
  return http.get<OrganizationIdentifiersControllerListResponse>(
    ORGANIZATIONS_BACKEND.identifiers(organizationId),
    { query },
  );
}

/**
 * `POST /v1/organizations/:organizationId/identifiers` — ajoute un
 * identifiant officiel à l'organisation.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param body Schéma, valeur et éventuel indicateur principal.
 * @returns Identifiant officiel créé.
 * @throws `ApiError` si les données sont invalides ou si le schéma est déjà actif.
 */
export function createIdentifier(
  organizationId: string,
  body: OrganizationIdentifiersControllerCreateBody,
): Promise<OrganizationIdentifiersControllerCreateResponse> {
  return http.post<OrganizationIdentifiersControllerCreateResponse>(
    ORGANIZATIONS_BACKEND.identifiers(organizationId),
    body,
  );
}

/**
 * `PATCH /v1/organizations/:organizationId/identifiers/:identifierId` —
 * met à jour la valeur ou le statut principal d'un identifiant.
 *
 * La modification d'un identifiant vérifié le remet à l'état non vérifié.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param identifierId UUID de l'identifiant.
 * @param body Champs modifiables selon le contrat OpenAPI.
 * @returns Identifiant mis à jour.
 * @throws `ApiError` si l'identifiant est absent, inaccessible ou invalide.
 */
export function updateIdentifier(
  organizationId: string,
  identifierId: string,
  body: OrganizationIdentifiersControllerUpdateBody,
): Promise<OrganizationIdentifiersControllerUpdateResponse> {
  return http.patch<OrganizationIdentifiersControllerUpdateResponse>(
    ORGANIZATIONS_BACKEND.identifier(organizationId, identifierId),
    body,
  );
}

/**
 * `DELETE /v1/organizations/:organizationId/identifiers/:identifierId` —
 * désactive un identifiant sans supprimer sa trace d'audit.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param identifierId UUID de l'identifiant.
 * @returns Identifiant désactivé.
 * @throws `ApiError` si l'identifiant est absent ou inaccessible.
 */
export function deactivateIdentifier(
  organizationId: string,
  identifierId: string,
): Promise<OrganizationIdentifiersControllerDeactivateResponse> {
  return http.delete<OrganizationIdentifiersControllerDeactivateResponse>(
    ORGANIZATIONS_BACKEND.identifier(organizationId, identifierId),
  );
}

/**
 * `POST /v1/organizations/:organizationId/identifiers/:identifierId/verify` —
 * enregistre le résultat de vérification et ajoute l'événement append-only.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param identifierId UUID de l'identifiant.
 * @param body Résultat, source et référence éventuelle de vérification.
 * @returns Identifiant avec son résultat de vérification actualisé.
 * @throws `ApiError` si les données ou l'accès sont invalides.
 */
export function verifyIdentifier(
  organizationId: string,
  identifierId: string,
  body: OrganizationIdentifiersControllerVerifyBody,
): Promise<OrganizationIdentifiersControllerVerifyResponse> {
  return http.post<OrganizationIdentifiersControllerVerifyResponse>(
    `${ORGANIZATIONS_BACKEND.identifier(organizationId, identifierId)}/verify`,
    body,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// RATTACHEMENTS ADMINISTRATIFS
// ════════════════════════════════════════════════════════════════════════════

/**
 * `GET /v1/organizations/:organizationId/authorities` — liste les
 * rattachements administratifs actifs et historiques de l'organisation.
 *
 * La réponse inclut les références d'administration et de centre, les
 * identifiants associés ainsi que les périodes d'affectation de régime.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @returns Liste des rattachements triée par priorité par le service.
 * @throws `ApiError` — 401 session absente; 403 permission
 *   `organization.read` absente; 404 organisation hors périmètre.
 */
export function listAuthorities(
  organizationId: string,
): Promise<OrganizationAuthoritiesControllerListResponse> {
  return http.get<OrganizationAuthoritiesControllerListResponse>(
    ORGANIZATIONS_BACKEND.authorities(organizationId),
  );
}

/**
 * `GET /v1/organizations/:organizationId/authorities/:id` — lit un
 * rattachement dans le périmètre de son organisation propriétaire.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param organizationAuthorityId UUID du rattachement, différent de l'UUID
 *   de l'administration de référence.
 * @returns Fiche avec administration, centre, identifiants et historique
 *   des régimes.
 * @throws `ApiError` — 401 session absente; 403 permission
 *   `organization.read` absente; 404 rattachement absent ou hors périmètre.
 */
export function findAuthority(
  organizationId: string,
  organizationAuthorityId: string,
): Promise<OrganizationAuthoritiesControllerFindByIdResponse> {
  return http.get<OrganizationAuthoritiesControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.authority(organizationId, organizationAuthorityId),
  );
}

/** Crée un rattachement avec ses identifiants et régimes initiaux atomiquement. */
export function createAuthority(
  organizationId: string,
  body: OrganizationAuthoritiesControllerCreateBody,
): Promise<OrganizationAuthoritiesControllerCreateResponse> {
  return http.post<OrganizationAuthoritiesControllerCreateResponse>(
    ORGANIZATIONS_BACKEND.authorities(organizationId),
    body,
  );
}

/** Modifie le centre, le statut ou la priorité d'un rattachement. */
export function updateAuthority(
  organizationId: string,
  organizationAuthorityId: string,
  body: OrganizationAuthoritiesControllerUpdateBody,
): Promise<OrganizationAuthoritiesControllerUpdateResponse> {
  return http.patch<OrganizationAuthoritiesControllerUpdateResponse>(
    ORGANIZATIONS_BACKEND.authority(organizationId, organizationAuthorityId),
    body,
  );
}

/** Radie logiquement un rattachement et préserve son historique. */
export function deregisterAuthority(
  organizationId: string,
  organizationAuthorityId: string,
): Promise<OrganizationAuthoritiesControllerDeregisterResponse> {
  return http.delete<OrganizationAuthoritiesControllerDeregisterResponse>(
    ORGANIZATIONS_BACKEND.authority(organizationId, organizationAuthorityId),
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ADHÉSIONS — lecture, suspension et révocation
// ════════════════════════════════════════════════════════════════════════════

/**
 * `GET /v1/organizations/:organizationId/memberships` — liste les
 * adhésions avec filtres et pagination.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param query Statut éventuel et curseur de pagination OpenAPI.
 * @returns Page d'adhésions.
 * @throws `ApiError` si la session, les permissions ou les paramètres sont invalides.
 */
export function listMemberships(
  organizationId: string,
  query: OrganizationMembershipsControllerListQuery = {},
): Promise<OrganizationMembershipsControllerListResponse> {
  return http.get<OrganizationMembershipsControllerListResponse>(
    ORGANIZATIONS_BACKEND.memberships(organizationId),
    { query },
  );
}

/**
 * `PATCH /v1/organizations/:organizationId/memberships/:membershipId` —
 * suspend ou réactive une adhésion.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param membershipId UUID de l'adhésion.
 * @param body Nouveau statut réversible (`active` ou `suspended`).
 * @returns Adhésion actualisée.
 * @throws `ApiError` si la transition ou l'accès est invalide.
 */
export function updateMembershipStatus(
  organizationId: string,
  membershipId: string,
  body: OrganizationMembershipsControllerUpdateStatusBody,
): Promise<OrganizationMembershipsControllerUpdateStatusResponse> {
  return http.patch<OrganizationMembershipsControllerUpdateStatusResponse>(
    ORGANIZATIONS_BACKEND.membership(organizationId, membershipId),
    body,
  );
}

/**
 * `DELETE /v1/organizations/:organizationId/memberships/:membershipId` —
 * révoque définitivement une adhésion.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param membershipId UUID de l'adhésion.
 * @returns Adhésion révoquée.
 * @throws `ApiError` si le dernier propriétaire actif ne peut pas être révoqué
 *   ou si l'adhésion est absente/inaccessible.
 */
export function revokeMembership(
  organizationId: string,
  membershipId: string,
): Promise<OrganizationMembershipsControllerRevokeResponse> {
  return http.delete<OrganizationMembershipsControllerRevokeResponse>(
    ORGANIZATIONS_BACKEND.membership(organizationId, membershipId),
  );
}

// ════════════════════════════════════════════════════════════════════════════
// VÉRIFICATIONS — historique append-only
// ════════════════════════════════════════════════════════════════════════════

/**
 * `GET /v1/organizations/:organizationId/verifications` — liste
 * l'historique paginé des vérifications.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param query Filtres de type/résultat et curseur OpenAPI.
 * @returns Page de vérifications, les plus récentes en premier.
 * @throws `ApiError` si la session, les permissions ou les paramètres sont invalides.
 */
export function listVerifications(
  organizationId: string,
  query: OrganizationVerificationsControllerListQuery = {},
): Promise<OrganizationVerificationsControllerListResponse> {
  return http.get<OrganizationVerificationsControllerListResponse>(
    ORGANIZATIONS_BACKEND.verifications(organizationId),
    { query },
  );
}

/**
 * `POST /v1/organizations/:organizationId/verifications` — ajoute une
 * nouvelle entrée à l'historique append-only.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param body Type de contrôle, résultat, source et détails non sensibles.
 * @returns Vérification enregistrée.
 * @throws `ApiError` si les données ou l'accès sont invalides.
 */
export function createVerification(
  organizationId: string,
  body: OrganizationVerificationsControllerCreateBody,
): Promise<OrganizationVerificationsControllerCreateResponse> {
  return http.post<OrganizationVerificationsControllerCreateResponse>(
    ORGANIZATIONS_BACKEND.verifications(organizationId),
    body,
  );
}

/**
 * `GET /v1/organizations/:organizationId/verifications/latest/:checkType` —
 * charge la dernière vérification d'un type précis.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param checkType Type de vérification régi par le contrat OpenAPI.
 * @returns Dernière vérification enregistrée.
 * @throws `ApiError` si aucune vérification de ce type n'existe ou si l'accès est refusé.
 */
export function findLatestVerificationByType(
  organizationId: string,
  checkType: OrganizationVerificationsControllerFindLatestByTypePathParams['checkType'],
): Promise<OrganizationVerificationsControllerFindLatestByTypeResponse> {
  return http.get<OrganizationVerificationsControllerFindLatestByTypeResponse>(
    ORGANIZATIONS_BACKEND.latestVerification(organizationId, checkType),
  );
}

/**
 * `GET /v1/organizations/:organizationId/verifications/:verificationId` —
 * lit une vérification de l'historique de l'organisation.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param verificationId UUID de la vérification.
 * @returns La vérification, au format des éléments de la liste.
 * @throws `ApiError` si la vérification est absente ou inaccessible.
 */
export function findVerification(
  organizationId: string,
  verificationId: string,
): Promise<OrganizationVerificationsControllerFindByIdResponse> {
  return http.get<OrganizationVerificationsControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.verification(organizationId, verificationId),
  );
}

/**
 * `GET /v1/organizations/:organizationId/identifiers/:identifierId` —
 * lit un identifiant officiel de l'organisation.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param identifierId UUID de l'identifiant.
 * @returns L'identifiant au format des éléments de la liste.
 * @throws `ApiError` si l'identifiant est absent ou inaccessible.
 */
export function findIdentifier(
  organizationId: string,
  identifierId: string,
): Promise<OrganizationIdentifiersControllerFindByIdResponse> {
  return http.get<OrganizationIdentifiersControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.identifier(organizationId, identifierId),
  );
}

/**
 * `GET /v1/organizations/:organizationId/memberships/:membershipId` —
 * lit une adhésion de l'organisation.
 *
 * @param organizationId UUID de l'organisation propriétaire.
 * @param membershipId UUID de l'adhésion.
 * @returns L'adhésion au format des éléments de la liste.
 * @throws `ApiError` si l'adhésion est absente ou inaccessible.
 */
export function findMembership(
  organizationId: string,
  membershipId: string,
): Promise<OrganizationMembershipsControllerFindByIdResponse> {
  return http.get<OrganizationMembershipsControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.membership(organizationId, membershipId),
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INVITATIONS — gestion dans l'organisation propriétaire
// ════════════════════════════════════════════════════════════════════════════

/** Liste les invitations d'une organisation, avec filtres et pagination. */
export function listInvitations(
  organizationId: string,
  query: InvitationsControllerListQuery = {},
): Promise<InvitationsControllerListResponse> {
  return http.get<InvitationsControllerListResponse>(
    ORGANIZATIONS_BACKEND.invitations(organizationId),
    { query },
  );
}

/**
 * Lit une invitation; le DTO ne divulgue jamais le hash du jeton secret.
 */
export function findInvitation(
  organizationId: string,
  invitationId: string,
): Promise<InvitationsControllerFindByIdResponse> {
  return http.get<InvitationsControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.invitation(organizationId, invitationId),
  );
}

/** Crée une invitation dans l'organisation courante. */
export function createInvitation(
  organizationId: string,
  body: InvitationsControllerCreateBody,
): Promise<InvitationsControllerCreateResponse> {
  return http.post<InvitationsControllerCreateResponse>(
    ORGANIZATIONS_BACKEND.invitations(organizationId),
    body,
  );
}

/** Met à jour les champs modifiables d'une invitation en attente. */
export function updateInvitation(
  organizationId: string,
  invitationId: string,
  body: InvitationsControllerUpdateBody,
): Promise<InvitationsControllerUpdateResponse> {
  return http.patch<InvitationsControllerUpdateResponse>(
    ORGANIZATIONS_BACKEND.invitation(organizationId, invitationId),
    body,
  );
}

/** Révoque une invitation de l'organisation. */
export function revokeInvitation(
  organizationId: string,
  invitationId: string,
): Promise<InvitationsControllerRevokeResponse> {
  return http.delete<InvitationsControllerRevokeResponse>(
    ORGANIZATIONS_BACKEND.invitation(organizationId, invitationId),
  );
}

// ════════════════════════════════════════════════════════════════════════════
// EXERCICES FISCAUX — ouverture et clôture org-scoped
// ════════════════════════════════════════════════════════════════════════════

/** Liste les exercices fiscaux d'une organisation. */
export function listFiscalYears(
  organizationId: string,
  query: FiscalYearsControllerListQuery = {},
): Promise<FiscalYearsControllerListResponse> {
  return http.get<FiscalYearsControllerListResponse>(
    ORGANIZATIONS_BACKEND.fiscalYears(organizationId),
    { query },
  );
}

/** Lit un exercice fiscal de l'organisation. */
export function findFiscalYear(
  organizationId: string,
  fiscalYearId: string,
): Promise<FiscalYearsControllerFindByIdResponse> {
  return http.get<FiscalYearsControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.fiscalYear(organizationId, fiscalYearId),
  );
}

/** Ouvre un exercice fiscal dans l'organisation propriétaire. */
export function openFiscalYear(
  organizationId: string,
  body: FiscalYearsControllerOpenBody,
): Promise<FiscalYearsControllerOpenResponse> {
  return http.post<FiscalYearsControllerOpenResponse>(
    ORGANIZATIONS_BACKEND.fiscalYears(organizationId),
    body,
  );
}

/** Clôture un exercice fiscal de l'organisation propriétaire. */
export function closeFiscalYear(
  organizationId: string,
  fiscalYearId: string,
  body: FiscalYearsControllerCloseBody,
): Promise<FiscalYearsControllerCloseResponse> {
  return http.post<FiscalYearsControllerCloseResponse>(
    ORGANIZATIONS_BACKEND.closeFiscalYear(organizationId, fiscalYearId),
    body,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// GRANTS — attribution de rôles supplémentaires aux memberships
// ════════════════════════════════════════════════════════════════════════════

/** Liste les grants d'accès d'une organisation. */
export function listGrants(
  organizationId: string,
  query: AccessGrantsControllerListQuery = {},
): Promise<AccessGrantsControllerListResponse> {
  return http.get<AccessGrantsControllerListResponse>(
    ORGANIZATIONS_BACKEND.grants(organizationId),
    { query },
  );
}

/** Lit un grant d'accès appartenant à l'organisation. */
export function findGrant(
  organizationId: string,
  grantId: string,
): Promise<AccessGrantsControllerFindByIdResponse> {
  return http.get<AccessGrantsControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.grant(organizationId, grantId),
  );
}

/** Attribue un grant à un membership de l'organisation. */
export function createGrant(
  organizationId: string,
  membershipId: string,
  body: AccessGrantsControllerCreateBody,
): Promise<AccessGrantsControllerCreateResponse> {
  return http.post<AccessGrantsControllerCreateResponse>(
    ORGANIZATIONS_BACKEND.membershipGrants(organizationId, membershipId),
    body,
  );
}

/** Révoque un grant d'accès de l'organisation. */
export function revokeGrant(
  organizationId: string,
  grantId: string,
): Promise<AccessGrantsControllerRevokeResponse> {
  return http.delete<AccessGrantsControllerRevokeResponse>(
    ORGANIZATIONS_BACKEND.grant(organizationId, grantId),
  );
}

// ════════════════════════════════════════════════════════════════════════════
// RÔLES PERSONNALISÉS — ownership org, lectures également ouvertes plateforme
// ════════════════════════════════════════════════════════════════════════════

/** Liste les rôles personnalisés de l'organisation. */
export function listRoles(
  organizationId: string,
  query: OrganizationRolesControllerListQuery = {},
): Promise<OrganizationRolesControllerListResponse> {
  return http.get<OrganizationRolesControllerListResponse>(
    ORGANIZATIONS_BACKEND.roles(organizationId),
    { query },
  );
}

/** Lit un rôle personnalisé appartenant à l'organisation. */
export function getRole(
  organizationId: string,
  roleId: string,
): Promise<OrganizationRolesControllerFindByIdResponse> {
  return http.get<OrganizationRolesControllerFindByIdResponse>(
    ORGANIZATIONS_BACKEND.role(organizationId, roleId),
  );
}

/** Crée un rôle personnalisé; l'organisation et le scope viennent du chemin. */
export function createRole(
  organizationId: string,
  body: OrganizationRolesControllerCreateBody,
): Promise<OrganizationRolesControllerCreateResponse> {
  return http.post<OrganizationRolesControllerCreateResponse>(
    ORGANIZATIONS_BACKEND.roles(organizationId),
    body,
  );
}

/** Modifie le libellé d'un rôle personnalisé. */
export function updateRole(
  organizationId: string,
  roleId: string,
  body: OrganizationRolesControllerUpdateBody,
): Promise<OrganizationRolesControllerUpdateResponse> {
  return http.patch<OrganizationRolesControllerUpdateResponse>(
    ORGANIZATIONS_BACKEND.role(organizationId, roleId),
    body,
  );
}

/** Supprime normalement un rôle personnalisé non référencé. */
export function deleteRole(organizationId: string, roleId: string): Promise<void> {
  return http.delete<void>(ORGANIZATIONS_BACKEND.role(organizationId, roleId));
}

/** Lit l'ensemble des permissions d'un rôle personnalisé. */
export function listRolePermissions(
  organizationId: string,
  roleId: string,
): Promise<OrganizationRolesControllerListPermissionsResponse> {
  return http.get<OrganizationRolesControllerListPermissionsResponse>(
    ORGANIZATIONS_BACKEND.rolePermissions(organizationId, roleId),
  );
}

/** Remplace atomiquement les permissions d'un rôle personnalisé. */
export function replaceRolePermissions(
  organizationId: string,
  roleId: string,
  body: OrganizationRolesControllerSetPermissionsBody,
): Promise<OrganizationRolesControllerSetPermissionsResponse> {
  return http.put<OrganizationRolesControllerSetPermissionsResponse>(
    ORGANIZATIONS_BACKEND.rolePermissions(organizationId, roleId),
    body,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ASSETS — Supabase Storage (multipart)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fabrique de transport multipart pour les assets d'organisation.
 *
 * ⚠️ **Create-only côté transport** — Chaque upload crée un nouvel
 *    objet à URL immuable. Le remplacement est orchestré manuellement
 *    dans `uploadOrganizationAsset` (voir ci-dessous) pour garantir
 *    l'atomicité.
 */
const createAsset = createUploadFileFn({
  replace: false,
  path: () => '/v1/organizations/assets',
});

/**
 * Fabrique de transport multipart pour le **remplacement** (PUT).
 *
 * ⚠️ **`replace: true`** — Indique à `createUploadFileFn` d'utiliser
 *    `PUT` au lieu de `POST`, et de lire `uploadId` depuis les options
 *    pour construire le path (`/v1/organizations/assets/{uploadId}`).
 *
 * ⚠️ **`path` reçoit `uploadId`** — Le callback est appelé avec
 *    l'`uploadId` courant (fourni en option à l'appel).
 */
const replaceAssetFile = createUploadFileFn({
  replace: true,
  path: (uploadId) => `/v1/organizations/assets/${encodeURIComponent(uploadId!)}`,
});
/**
 * `POST /v1/organizations/assets` + orchestration de remplacement —
 * upload d'un nouvel asset (logo, cover, login background) et
 * remplacement atomique de l'ancien.
 *
 * **Séquence de remplacement** (client-side, robuste) :
 *
 *   1. **Upload** — crée un nouvel asset côté backend (URL immuable).
 *   2. **Persistance** — appelle `options.onUploaded(uploaded)` pour
 *      que le caller persiste l'URL dans son brouillon (sessionStorage)
 *      ou son formulaire. Si cette étape échoue, l'asset uploadé est
 *      **supprimé côté serveur** (pas d'orphelin Storage).
 *   3. **Suppression ancien** — si `options.uploadId` était fourni
 *      (asset précédent connu), le supprime. En cas d'échec :
 *      - supprime le nouvel asset (rollback) ;
 *      - appelle `options.onUploadRollback()` (restaure le brouillon) ;
 *      - lève une erreur agrégée si plusieurs étapes ont échoué.
 *
 * **Pourquoi une URL immuable ?** — Supabase Storage met fortement en
 * cache les URLs publiques. Réutiliser l'ID d'un asset pour un contenu
 * différent laisserait des CDN servir l'ancienne image. Chaque
 * remplacement = nouvelle URL.
 *
 * ⚠️ **Atomicité garantie** — L'ancien asset reste intact si le nouvel
 *    upload échoue. Si la suppression de l'ancien échoue après upload
 *    réussi, le nouvel asset est annulé et le brouillon restauré.
 *
 * @param file    — `File` navigateur (`<input type="file">`).
 * @param options — options `UploadFileFn` :
 *   - `uploadId` (optionnel) — ID de l'asset précédent à remplacer ;
 *   - `onUploaded` (optionnel) — callback persistance URL ;
 *   - `onUploadRollback` (optionnel) — callback restauration brouillon ;
 *   - `signal` — `AbortSignal` pour annulation.
 * @returns Métadonnées de l'asset (`{ id, name, size, mimeType, url }`).
 * @throws `ApiError` — 400 type/taille invalide ; 401 sans session ;
 *   413 payload trop gros.
 * @throws `AggregateError` — échec multiple (upload + cleanup +
 *   rollback). Contient toutes les causes.
 *
 * @example Upload initial (pas de remplacement)
 *   ```tsx
 *   <ImageInput
 *     upload={uploadOrganizationAsset}
 *     onUploaded={(file) => saveDraft({ logoUrl: file.url })}
 *     labels={imageLabels}
 *   />
 *   ```
 *
 * @example Remplacement (avec ancien asset)
 *   ```tsx
 *   await uploadAsset(newFile, {
 *     uploadId: currentAssetId,
 *     onUploaded: (file) => saveDraft({ logoUrl: file.url }),
 *     onUploadRollback: () => restoreDraft(),
 *   });
 *   ```
 */
export const uploadAsset: UploadFileFn = async (file, options) => {
  const previousAssetId = options.uploadId;
  const { onUploaded, onUploadRollback, ...uploadOptions } = options;
  const uploaded = await createAsset(file, {
    ...uploadOptions,
    uploadId: undefined,
  });

  // ── Étape 1 : persistance côté caller ─────────────────────────────
  try {
    await onUploaded?.(uploaded);
  } catch (persistError) {
    try {
      await deleteAsset(uploaded.id);
    } catch (cleanupError) {
      throw new AggregateError(
        [persistError, cleanupError],
        'Le nouvel asset n’a pas pu être persisté ni nettoyé après son téléversement.',
        { cause: cleanupError },
      );
    }

    throw new Error('Le nouvel asset n’a pas pu être enregistré dans le brouillon.', {
      cause: persistError,
    });
  }

  // ── Étape 2 : suppression de l'ancien (si remplacement) ───────────
  if (!previousAssetId) return uploaded;

  try {
    await deleteAsset(previousAssetId);
  } catch (deletePreviousError) {
    const cleanupErrors: unknown[] = [deletePreviousError];
    try {
      await deleteAsset(uploaded.id);
    } catch (deleteNewError) {
      cleanupErrors.push(deleteNewError);
    }
    try {
      await onUploadRollback?.();
    } catch (rollbackError) {
      cleanupErrors.push(rollbackError);
    }

    if (cleanupErrors.length > 1) {
      throw new AggregateError(
        cleanupErrors,
        'Le remplacement a échoué et son nettoyage local ou distant est incomplet.',
        { cause: deletePreviousError },
      );
    }
    throw new Error(
      'La nouvelle image a été téléversée, mais l’image précédente n’a pas pu être supprimée. Le remplacement a été annulé.',
      { cause: deletePreviousError },
    );
  }

  return uploaded;
};

/**
 * `PUT /v1/organizations/assets/:assetId` — remplace un asset existant
 * (fichier Storage).
 *
 * **Différence avec `uploadAsset`** :
 *   - **`uploadAsset`** — orchestre le remplacement côté CLIENT
 *     (POST new + DELETE old + rollback manuel). Utile quand vous
 *     contrôlez les callbacks de persistance (brouillon sessionStorage).
 *   - **`replaceAsset`** — délègue au BACKEND (`PUT` atomique). Le
 *     serveur crée le nouveau fichier, supprime l'ancien, et fait le
 *     rollback si l'upload échoue. **Préférer** cette version quand
 *     l'atomicité transactionnelle côté serveur suffit.
 *
 * ⚠️ **URL change** — Le backend crée un nouveau fichier Storage
 *    (nouvel UUID) et supprime l'ancien. L'URL publique retournée est
 *    DIFFÉRENTE de l'ancienne (évite les CDN cache-stale).
 *
 * ⚠️ **Atomicité backend** — Si l'upload échoue, l'ancien asset reste
 *    intact. Pas d'orphelin Storage.
 *
 * ⚠️ **Utilisation** — Fonction `UploadFileFn`-compatible pour
 *    `<ImageInput upload={...}>`, mais accepte aussi un appel direct :
 *
 *    ```ts
 *    const updated = await replaceAsset(currentAssetId, newFile);
 *    console.log(updated.url); // nouvelle URL
 *    ```
 *
 * @param assetId — UUID de l'asset à remplacer.
 * @param file    — Nouveau `File` navigateur.
 * @returns Métadonnées du nouvel asset (`{ id, name, size, mimeType, url }`).
 * @throws `ApiError` — 400 fichier invalide ; 401 sans session ;
 *   404 si l'asset n'existe pas.
 */
export function replaceAsset(
  assetId: string,
  file: File,
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
): Promise<OrganizationsControllerReplaceAssetResponse> {
  return replaceAssetFile(file, {
    uploadId: assetId,
    onProgress: options.onProgress ?? (() => {}),
    signal: options.signal ?? new AbortController().signal,
  }) as Promise<OrganizationsControllerReplaceAssetResponse>;
}

/**
 * `DELETE /v1/organizations/assets/:assetId` — supprime un asset du
 * Storage.
 *
 * ⚠️ **Hard DELETE** — le fichier est retiré du bucket Storage
 *    immédiatement. L'URL devient 404. Rollback impossible.
 *
 * ⚠️ **Idempotence** — supprimer un asset déjà supprimé retourne 404
 *    (pas d'erreur 500).
 *
 * ⚠️ **Usage interne** — Généralement appelé indirectement par
 *    `uploadOrganizationAsset`. Un appel direct n'est nécessaire que
 *    pour nettoyer un asset orphelin (ex. brouillon abandonné).
 *
 * @param assetId — UUID de l'asset.
 * @returns Void (204 No Content).
 * @throws `ApiError` — 401 sans session ; 404 si l'asset n'existe
 *   pas.
 */
export function deleteAsset(assetId: string): Promise<void> {
  return http.delete<void>(ORGANIZATIONS_BACKEND.asset(assetId));
}

// ════════════════════════════════════════════════════════════════════════════
// MARKETPLACE PUBLIC (@Public — pas de session requise)
// ════════════════════════════════════════════════════════════════════════════

/**
 * `GET /v1/organizations/marketplace` — liste paginée des orgs
 * publiées (`is_marketplace_public = true AND closed_at IS NULL`).
 *
 * Filtres : `countryCode`, `featured`, `search`, `cursor`, `limit`.
 * Tri canonique : `(isFeatured DESC, sortOrder ASC, id ASC)`.
 *
 * ⚠️ **Vue `v_public_organizations`** — La vue filtre déjà les orgs
 *    fermées / non publiées. Aucun filtre `includeClosed` exposé — les
 *    orgs fermées ne sont JAMAIS retournées.
 *
 * @param query — filtres + pagination keyset (défaut `{}`).
 * @returns `{ items: PublicOrganizationSummary[], nextCursor }`.
 * @throws `ApiError` — 400 filtres invalides (regex country, limit
 *   > 100) ; 500 rare.
 *
 * @example
 *   ```ts
 *   const page = await listMarketplaces({
 *     countryCode: 'CM',
 *     featured: true,
 *     limit: 20,
 *   });
 *   ```
 */
export function listMarketplaces(
  query: OrganizationsControllerListPublicQuery = {},
): Promise<OrganizationsControllerListPublicResponse> {
  return http.get<OrganizationsControllerListPublicResponse>(ORGANIZATIONS_BACKEND.marketplace, {
    query,
  });
}

/**
 * `GET /v1/organizations/marketplace/:slug` — fiche détaillée d'une
 * org publiée par son slug.
 *
 * Inclut optionnellement le catalogue d'articles
 * (`includeCatalogItems`, plafonné à 50 par `catalogItemLimit`).
 *
 * ⚠️ **Slug inconnu → 404** — Pas de fallback silencieux. Le client
 *    affiche `<OrganizationNotFound>` ou redirige vers
 *    `/marketplace`.
 *
 * @param slug  — slug URL-safe de l'organisation (kebab-case).
 * @param query — `{ includeCatalogItems?, catalogItemLimit? }`.
 * @returns `PublicOrganizationDetails` (avec ou sans `catalogItems`).
 * @throws `ApiError` — 400 query invalide ; 404 slug introuvable.
 *
 * @example
 *   ```ts
 *   const org = await getMarketplaceBySlug('acme-cm', {
 *     includeCatalogItems: true,
 *     catalogItemLimit: 20,
 *   });
 *   ```
 */
export function getBySlug(
  slug: string,
  query: OrganizationsControllerFindPublicBySlugQuery = {},
): Promise<OrganizationsControllerFindPublicBySlugResponse> {
  return http.get<OrganizationsControllerFindPublicBySlugResponse>(
    ORGANIZATIONS_BACKEND.marketplaceBySlug(slug),
    { query },
  );
}

/**
 * `GET /v1/organizations/marketplace/:slug/lookup` — payload
 * ultra-léger (< 1 KB) pour pages login/register org-scoped.
 *
 * Contient UNIQUEMENT :
 *   - `id`, `slug`, `displayName` ;
 *   - `logoUrl`, `coverUrl` ;
 *   - `theme` (JSONB), `loginHeroText`, `loginBackgroundUrl` ;
 *   - `countryCode`.
 *
 * Aucun article, aucune description longue — destiné au SSR du
 * branding dans `/[locale]/<slug>/login`.
 *
 * ⚠️ **Cache HTTP recommandé 60 s** — La page login peut être rechargée
 *    plusieurs fois, le branding change rarement.
 *
 * ⚠️ **Usage SSR-only** — Appelé depuis un Server Component
 *    (`getLookup(slug)` en amont de la page login) — pas de
 *    `useQuery` côté client.
 *
 * @param slug — slug URL-safe de l'organisation.
 * @returns `PublicOrganizationLookup` (payload minimal).
 * @throws `ApiError` — 404 si le slug n'existe pas ou si l'org n'est
 *   pas publiée.
 *
 * @example
 *   ```tsx
 *   // app/[locale]/(auth)/login/[slug]/page.tsx
 *   const lookup = await lookup(slug);
 *   return <LoginFlow organization={lookup} />;
 *   ```
 */
export function lookup(
  slug: string,
): Promise<OrganizationsControllerFindPublicBySlugForLookupResponse> {
  return http.get<OrganizationsControllerFindPublicBySlugForLookupResponse>(
    ORGANIZATIONS_BACKEND.lookup(slug),
  );
}
