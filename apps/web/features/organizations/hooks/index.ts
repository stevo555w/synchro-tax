/**
 * @module features/organizations/hooks
 *
 * @description **Barrel export des hooks organisations** — point
 * d'entrée unique pour TOUS les hooks TanStack Query du feature
 * `organizations`. Expose les 20 hooks dérivés de
 * `features/organizations/api/index.ts` + `api/platform.ts`.
 *
 * **Structure (3 sous-modules)** :
 *
 *   - **`use-organizations`** — hooks **org-scoped** (`/v1/organizations/*`) :
 *     CRUD, branding, publish/unpublish, soft-close.
 *     → 7 hooks (1 query + 6 mutations).
 *
 *   - **`use-marketplace`** — hooks **marketplace public**
 *     (`/v1/organizations/marketplace/*`) : list, bySlug, lookup.
 *     → 3 queries.
 *
 *   - **`use-platform`** — hooks **plateforme** (`/v1/platform/organizations/*`) :
 *     annuaire admin, audits cross-org, curation.
 *     → 10 hooks (8 queries + 2 mutations).
 *
 * **Convention d'import** — Toujours importer depuis le barrel :
 *
 *   ```ts
 *   // ✅ Préféré — point d'entrée stable
 *   import { useOrganization, useMarketplaces } from '@/features/organizations/hooks';
 *
 *   // ❌ Éviter — dépendance directe au fichier interne
 *   import { useOrganization } from '@/features/organizations/hooks/use-organizations';
 *   ```
 *
 * **Avantages** :
 *   1. **Réorganisation interne sans casser les imports** consommateurs
 *      (renommage de fichiers, split futur en sous-modules).
 *   2. **Tree-shaking agressif** — chaque sous-module exporte
 *      nommément, permettant au bundler d'inclure uniquement les hooks
 *      utilisés.
 *   3. **Contrat public documenté en un seul endroit** — voir cette
 *      page pour la liste complète.
 *
 * ⚠️ **Pas de wildcard `export *`** — Interdit dans ce fichier. On
 *    préfère des exports NOMMÉS explicites pour deux raisons :
 *      1. **IntelliSense** — l'IDE liste tous les hooks disponibles
 *         sans parcourir les fichiers internes.
 *      2. **Refactoring sûr** — un renommage interne est détecté au
 *         compile-time par les consommateurs.
 *
 * ⚠️ **Types publics réexportés** — Les types `OrganizationQueryOptions`,
 *    `OrganizationMutationCallbacks`, `MarketplaceQueryOptions`,
 *    `PlatformQueryOptions`, `PlatformMutationCallbacks` sont exposés
 *    pour permettre aux callers de wrapper nos hooks (composition,
 *    mocks typés en tests).
 *
 * ⚠️ **Assets NON exposés** — `uploadAsset` (`UploadFileFn`) et
 *    `deleteAsset` (utilitaire) ne sont PAS des hooks. Ils restent
 *    accessibles via `organizationsApi` (import direct de
 *    `@/features/organizations/api`). Utilisation typique :
 *    `<ImageInput upload={organizationsApi.uploadAsset} ...>`.
 *
 * Dépend de :
 *   - **./use-organizations** : 7 hooks + 2 types
 *   - **./use-marketplace**   : 3 hooks + 1 type
 *   - **./use-platform**      : 10 hooks + 2 types
 *
 * Utilisé par :
 *   - `apps/web/features/organizations/**` (flows, composants, pages)
 *   - `apps/web/app/[locale]/(app)/admin/organizations/**` (pages admin)
 *   - `apps/web/app/[locale]/(app)/o/[organizationId]/**` (pages org-scoped)
 *   - `apps/web/app/[locale]/(public)/marketplace/**` (pages publiques)
 *   - `apps/web/app/[locale]/(auth)/login/[slug]/**` (login org-scoped)
 */

// ════════════════════════════════════════════════════════════════════════════
// ORG-SCOPED — /v1/organizations/*
// ════════════════════════════════════════════════════════════════════════════

export {
  // Queries
  useOrganization,
  // Mutations
  useCreateOrganization,
  useUpdateOrganization,
  useUpdateOrganizationCustomization,
  usePublishOrganizationMarketplace,
  useUnpublishOrganizationMarketplace,
  useSoftCloseOrganization,
} from './use-organizations';

export type { OrganizationMutationCallbacks, OrganizationQueryOptions } from './use-organizations';

export {
  useOrganizationIdentifiers,
  useOrganizationIdentifier,
  useCreateOrganizationIdentifier,
  useUpdateOrganizationIdentifier,
  useDeactivateOrganizationIdentifier,
  useVerifyOrganizationIdentifier,
} from './use-organization-identifiers';

export {
  useOrganizationAuthorities,
  useOrganizationAuthority,
  useCreateOrganizationAuthority,
  useUpdateOrganizationAuthority,
  useDeregisterOrganizationAuthority,
} from './use-organization-authorities';

export {
  useOrganizationMemberships,
  useOrganizationMembership,
  useUpdateOrganizationMembershipStatus,
  useRevokeOrganizationMembership,
} from './use-organization-memberships';

export {
  useOrganizationVerifications,
  useOrganizationVerification,
  useLatestOrganizationVerification,
  useCreateOrganizationVerification,
} from './use-organization-verifications';

export {
  useOrganizationFiscalYears,
  useOrganizationFiscalYear,
  useOpenOrganizationFiscalYear,
  useCloseOrganizationFiscalYear,
} from './use-organization-fiscal-years';

export {
  useOrganizationGrants,
  useOrganizationGrant,
  useCreateOrganizationGrant,
  useRevokeOrganizationGrant,
} from './use-organization-grants';

export {
  useOrganizationInvitations,
  useOrganizationInvitation,
  useCreateOrganizationInvitation,
  useUpdateOrganizationInvitation,
  useRevokeOrganizationInvitation,
} from './use-organization-invitations';

export {
  useOrganizationRoles,
  useOrganizationRole,
  useOrganizationRolePermissions,
  useCreateOrganizationRole,
  useUpdateOrganizationRole,
  useReplaceOrganizationRolePermissions,
  useDeleteOrganizationRole,
} from './use-organization-roles';

export type {
  OrganizationRoleMutationCallbacks,
  OrganizationRoleQueryOptions,
} from './use-organization-roles';

export { useDeleteOrganizationAsset } from './use-organization-assets';

// ════════════════════════════════════════════════════════════════════════════
// MARKETPLACE PUBLIC — /v1/organizations/marketplace/*
// ════════════════════════════════════════════════════════════════════════════

export { useMarketplaces, useMarketplaceBySlug, useMarketplaceLookup } from './use-marketplace';

export type { MarketplaceQueryOptions } from './use-marketplace';

// ════════════════════════════════════════════════════════════════════════════
// PLATEFORME — /v1/platform/organizations/*
// ════════════════════════════════════════════════════════════════════════════

export {
  // Annuaire
  usePlatformOrganizations,
  usePlatformOrganization,
  // Audits cross-org
  usePlatformOrganizationVerifications,
  usePlatformOrganizationIdentifiers,
  usePlatformOrganizationMemberships,
  usePlatformOrganizationRoles,
  usePlatformOrganizationInvitations,
  usePlatformOrganizationFiscalYears,
  // Mutations curation
  usePlatformOrganizationUpdateFeature,
  usePlatformOrganizationForceUnpublish,
} from './use-platform';

export type { PlatformMutationCallbacks, PlatformQueryOptions } from './use-platform';
