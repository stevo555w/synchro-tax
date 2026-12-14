/**
 * Rôle : **Façade API des opérations plateforme sur les organisations**
 * — endpoints `/v1/platform/organizations/*`. Couvre :
 *
 *   - **Annuaire plateforme** — liste / détail de TOUTES les
 *     organisations (publiées, non publiées, fermées selon
 *     `includeClosed`), options minimales pour sélecteurs admin.
 *   - **Curation marketplace** — `updateFeature` (isFeatured +
 *     sortOrder), `forceUnpublish` (retrait avec motif).
 *   - **Audits par organisation** — vérifications, identifiants,
 *     adhésions, rôles personnalisés, invitations, exercices fiscaux et
 *     administrations liées avec leurs identifiants/régimes.
 *
 * ⚠️ **Guard plateforme** — toutes les routes exigent
 *    `PlatformRoleGuard` avec les permissions suivantes :
 *      - annuaire (`list`, `get`, `listOptions`, `findById`,
 *        `listVerifications`, `listIdentifiers`, `listMemberships`,
 *        `listRoles`, `listInvitations`, `listFiscalYears`,
 *        `listAuthorities`, `findAuthority`) —
 *        `platform.manage_users` ;
 *      - curation et attributs d'organisation (`updateFeature`,
 *        `forceUnpublish`, `listAttributeDefinitions`,
 *        `createAttributeDefinition`, `updateAttributeDefinition`,
 *        `disableAttributeDefinition`) —
 *        `platform.manage_marketplace`.
 *    Le client HTTP transmet la session courante ; le backend refuse
 *    403 si le rôle est absent.
 *
 * ⚠️ **`organizationId` filtré côté SQL** — les endpoints audit
 *    retournent des rows ENRICHIES du nom de l'organisation parente.
 *    Pas de N+1 côté client.
 *
 * ⚠️ **Contrats `@workspace/contracts`** — tous les types viennent
 *    d'OpenAPI (`PlatformOrganizationsController*`). Ne PAS redéfinir.
 *
 * Dépend de :
 *   - `@/lib/api/client` (`http`)
 *   - `@workspace/contracts` (types OpenAPI :
 *     `PlatformOrganizationsController*`)
 *
 * Utilisé par :
 *   - `apps/web/app/[locale]/(app)/admin/organizations/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/verifications/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/identifiers/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/memberships/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/invitations/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/organizations/fiscal-years/page.tsx`
 *   - `apps/web/features/auth/hooks/platform/use-organizations.ts`
 *     (à créer si absent)
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (organizations, memberships,
 *     invitations, verifications, identifiers, fiscal_years, roles,
 *     role_permissions)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *     — les policies plateforme (`platform_admin`) autorisent la
 *     lecture cross-org.
 *   - `0024_organization_marketplace` (marketplace.publish,
 *     platform.manage_marketplace)
 */

import type {
  PlatformOrganizationsControllerListQuery,
  PlatformOrganizationsControllerListResponse,
  PlatformOrganizationsControllerFindByIdResponse,
  PlatformOrganizationsControllerUpdateFeatureBody,
  PlatformOrganizationsControllerUpdateFeatureResponse,
  PlatformOrganizationsControllerForceUnpublishBody,
  PlatformOrganizationsControllerForceUnpublishResponse,
  PlatformOrganizationsControllerListVerificationsQuery,
  PlatformOrganizationsControllerListVerificationsResponse,
  PlatformOrganizationsControllerListIdentifiersQuery,
  PlatformOrganizationsControllerListIdentifiersResponse,
  PlatformOrganizationsControllerListMembershipsQuery,
  PlatformOrganizationsControllerListMembershipsResponse,
  PlatformOrganizationsControllerListInvitationsQuery,
  PlatformOrganizationsControllerListInvitationsResponse,
  PlatformOrganizationsControllerListFiscalYearsQuery,
  PlatformOrganizationsControllerListFiscalYearsResponse,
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
  PlatformOrganizationsControllerListAuthoritiesResponse,
  PlatformOrganizationsControllerFindAuthorityResponse,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND (constants privées)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Segments d'URL des endpoints `/v1/platform/organizations/*` — centralisés.
 *
 * ⚠️ **Ordre** — `/options`, `/verifications`, etc. statiques AVANT
 *    `/:id` dynamique côté NestJS. Le client les référence explicitement.
 *
 * ⚠️ **EncodeURIComponent** — `organizationId` et `roleId` sont des
 *    UUIDs, mais on encode par défense en profondeur (protection
 *    contre les IDs malformés côté caller).
 */
const PLATFORM_ORGS_BACKEND = {
  /** Annuaire plateforme global (toutes les orgs). */
  collection: '/v1/platform/organizations',
  /** Fiche par UUID. */
  byId: (id: string) => `/v1/platform/organizations/${encodeURIComponent(id)}`,
  /** Curation éditoriale (feature + sortOrder) — admin plateforme. */
  feature: (id: string) =>
    `/v1/platform/organizations/${encodeURIComponent(id)}/marketplace/feature`,
  /** Retrait forcé avec motif — admin plateforme. */
  forceUnpublish: (id: string) =>
    `/v1/platform/organizations/${encodeURIComponent(id)}/marketplace/unpublish`,
  /** Recherche légère pour sélecteurs admin (exclut les fermées). */
  options: '/v1/platform/organizations/options',
  /** Vérifications d'une organisation. */
  verifications: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/verifications`,
  /** Détail d'une vérification. */
  verificationById: (organizationId: string, verificationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/verifications/${encodeURIComponent(verificationId)}`,
  /** Identifiants d'une organisation. */
  identifiers: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/identifiers`,
  /** Détail d'un identifiant officiel. */
  identifierById: (organizationId: string, identifierId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/identifiers/${encodeURIComponent(identifierId)}`,
  /** Adhésions d'une organisation. */
  memberships: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/memberships`,
  /** Détail d'un membership. */
  membershipById: (organizationId: string, membershipId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/memberships/${encodeURIComponent(membershipId)}`,
  /** Rôles personnalisés d'une organisation, lecture plateforme. */
  roles: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/roles`,
  /** Invitations d'une organisation. */
  invitations: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/invitations`,
  /** Détail d'une invitation. */
  invitationById: (organizationId: string, invitationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/invitations/${encodeURIComponent(invitationId)}`,
  /** Exercices fiscaux d'une organisation. */
  fiscalYears: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/fiscal-years`,
  /** Détail d'un exercice fiscal. */
  fiscalYearById: (organizationId: string, fiscalYearId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/fiscal-years/${encodeURIComponent(fiscalYearId)}`,
  /** Rattachements administratifs d'une organisation. */
  authorities: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/authorities`,
  /** Détail d'un rattachement administratif. */
  authorityById: (organizationId: string, authorityId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/authorities/${encodeURIComponent(authorityId)}`,

  /** Collection des grants d'accès d'une organisation. */
  grants: (organizationId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/grants`,
  /** Détail d'un grant d'accès. */
  grantById: (organizationId: string, grantId: string) =>
    `/v1/platform/organizations/${encodeURIComponent(organizationId)}/grants/${encodeURIComponent(grantId)}`,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FAÇADE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Façade API des endpoints plateforme `/v1/platform/organizations/*` —
 * annuaire admin, curation et audits par organisation.
 *
 * ⚠️ **Cible des audits** — leurs chemins comprennent
 *    `organizationId`; ces opérations ne portent que sur cette
 *    organisation. L'annuaire seul reste global.
 */
export const platformOrganizationsApi = {
  // ══════════════════════════════════════════════════════════════════════════
  // ANNUAIRE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/organizations` — annuaire plateforme des
   * organisations.
   *
   * Inclut les orgs publiées, non publiées ET fermées selon
   * `includeClosed` (défaut `false`). Filtres disponibles :
   *   - `kind` (`individual` | `legal_entity`) ;
   *   - `verificationStatus` (5 valeurs) ;
   *   - `countryCode` (ISO 3166-1 alpha-2) ;
   *   - `q` (recherche multi-champs : displayName, legalName,
   *     tradeName, slug) ;
   *   - `isPublished`, `isFeatured` (booléens) ;
   *   - `includeClosed` (booléen, défaut `false`) ;
   *   - `cursor`, `limit` (keyset, max 200).
   *
   * @param query Filtres + pagination keyset.
   * @returns Page d'organisations (payload complet `OrganizationResponse`)
   *   + curseur suivant.
   * @throws `ApiError` — 400 filtres invalides ; 401 sans session ;
   *   403 permission plateforme requise.
   */
  list: (
    query: PlatformOrganizationsControllerListQuery = {},
  ): Promise<PlatformOrganizationsControllerListResponse> =>
    http.get<PlatformOrganizationsControllerListResponse>(PLATFORM_ORGS_BACKEND.collection, {
      query,
    }),

  /**
   * `GET /v1/platform/organizations/:id` — fiche complète d'une
   * organisation (vue plateforme).
   *
   * Retourne les 40+ champs d'`OrganizationResponse` : profil fiscal,
   * branding, theme, statut marketplace, row_version (lecture seule
   * pour détection concurrente).
   *
   * @param id UUID de l'organisation.
   * @returns Fiche complète.
   * @throws `ApiError` — 401 sans session ; 403 permission requise ;
   *   404 si l'org n'existe pas.
   */
  get: (id: string): Promise<PlatformOrganizationsControllerFindByIdResponse> =>
    http.get<PlatformOrganizationsControllerFindByIdResponse>(PLATFORM_ORGS_BACKEND.byId(id)),

  /**
   * `PATCH /v1/platform/organizations/:id/marketplace/feature` — mise
   * en avant (`isFeatured`) et/ou ordre (`sortOrder`) d'une organisation.
   *
   * ⚠️ **Curation plateforme uniquement** — l'org admin ne peut PAS
   *    modifier ces champs (pas dans `PublishMarketplaceSchema` ni
   *    `UpdateOrganizationBrandingSchema`). Séparation des pouvoirs.
   *
   * ⚠️ **Au moins un champ requis** — `{ }` vide → 400
   *    `VALIDATION_ERROR` (`.refine()` côté Zod).
   *
   * ⚠️ **Idempotent** — no-op 200 si les valeurs sont identiques.
   *    L'audit event est écrit quand même (`marketplace.organization_featured`).
   *
   * ⚠️ **Fonctionne sur org non publiée / fermée** — les flags sont
   *    stockés et prennent effet à la prochaine publication.
   *
   * @param id   UUID de l'organisation.
   * @param body `{ isFeatured?, sortOrder? }` (au moins un).
   * @returns État curation mis à jour.
   * @throws `ApiError` — 400 aucun champ ; 401 sans session ; 403
   *   permission `platform.manage_marketplace` requise ; 404.
   */
  updateFeature: (
    id: string,
    body: PlatformOrganizationsControllerUpdateFeatureBody,
  ): Promise<PlatformOrganizationsControllerUpdateFeatureResponse> =>
    http.patch<PlatformOrganizationsControllerUpdateFeatureResponse>(
      PLATFORM_ORGS_BACKEND.feature(id),
      body,
    ),

  /**
   * `POST /v1/platform/organizations/:id/marketplace/unpublish` —
   * retrait forcé d'une organisation de la marketplace.
   *
   * ⚠️ **Motif obligatoire** (3–500 chars) — tracé dans
   *    `audit_events.metadata.reason`. L'admin plateforme DOIT
   *    documenter la décision (contenu illicite, fraude, décision légale).
   *
   * ⚠️ **Slug NON effacé** — l'org peut re-publier avec le même slug
   *    (via son admin, ou une future réactivation plateforme).
   *
   * ⚠️ **Curation préservée** — `isFeatured` et `sortOrder` ne sont
   *    PAS touchés. Si l'org re-publie, elle retrouve son état de
   *    curation.
   *
   * ⚠️ **Idempotent** — POST sur org déjà unpublished = no-op 200.
   *    L'audit event est écrit quand même
   *    (`marketplace.organization_force_unpublished`).
   *
   * @param id   UUID de l'organisation.
   * @param body `{ reason }` (3–500 chars après trim).
   * @returns État de publication mis à jour (`isMarketplacePublic: false`).
   * @throws `ApiError` — 400 raison invalide ; 401 sans session ; 403
   *   permission `platform.manage_marketplace` requise ; 404.
   */
  forceUnpublish: (
    id: string,
    body: PlatformOrganizationsControllerForceUnpublishBody,
  ): Promise<PlatformOrganizationsControllerForceUnpublishResponse> =>
    http.post<PlatformOrganizationsControllerForceUnpublishResponse>(
      PLATFORM_ORGS_BACKEND.forceUnpublish(id),
      body,
    ),

  // ══════════════════════════════════════════════════════════════════════════
  // AUDITS PAR ORGANISATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/organizations/:organizationId/verifications` —
   * historique des vérifications d'identité, NIU et activité d'une org.
   *
   * Retourne des rows ENRICHIES du nom de l'organisation parente
   * (`organizationDisplayName`) pour éviter le N+1 côté client.
   * Table `organization_verifications` append-only.
   *
   * Filtres : `checkType` (niu / identity / activity), `result`
   * (pending / verified / failed / unavailable), `cursor`, `limit`.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param query Filtres d'audit + pagination.
   * @returns Page de vérifications enrichies.
   * @throws `ApiError` — 400 filtres invalides ; 401 sans session ;
   *   403 permission plateforme requise.
   */
  listVerifications: (
    organizationId: string,
    query: PlatformOrganizationsControllerListVerificationsQuery = {},
  ): Promise<PlatformOrganizationsControllerListVerificationsResponse> =>
    http.get<PlatformOrganizationsControllerListVerificationsResponse>(
      PLATFORM_ORGS_BACKEND.verifications(organizationId),
      { query },
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/verifications/:verificationId` —
   * détail d'une **vérification** (audit plateforme).
   *
   * ⚠️ **Append-only** — les vérifications ne sont pas modifiables
   *    (trigger `organization_verifications_append_only`). Retour
   *    purement read-only.
   *
   * ⚠️ **Contrôle cross-tenant** — 404 `verifications.not_found` si la
   *    vérification n'appartient pas à l'org cible.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param verificationId UUID de la vérification.
   * @returns              Le DTO complet de la vérification.
   * @throws `ApiError` — 401 sans session ; 403 `platform.manage_users`
   *   requise ; 404 `verifications.not_found`.
   */
  findVerification: (
    organizationId: string,
    verificationId: string,
  ): Promise<PlatformOrganizationsControllerFindVerificationResponse> =>
    http.get<PlatformOrganizationsControllerFindVerificationResponse>(
      PLATFORM_ORGS_BACKEND.verificationById(organizationId, verificationId),
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/identifiers` —
   * identifiants officiels (NIU, RCCM, etc.) d'une organisation.
   *
   * Retourne les identifiants ENRICHIS du nom de l'organisation
   * parente. Utile pour la détection de fraude (même NIU sur plusieurs
   * orgs actives — la contrainte UNIQUE partielle
   * `organization_identifiers_active_value_key` empêche le doublon
   * sur orgs actives, mais le rapport facilite la revue).
   *
   * Filtres : `schemeCode`, `result`, `activeOnly`, `cursor`, `limit`.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param query Filtres d'audit + pagination.
   * @returns Page d'identifiants enrichis.
   * @throws `ApiError` — 400 filtres invalides ; 401 sans session ;
   *   403 permission requise.
   */
  listIdentifiers: (
    organizationId: string,
    query: PlatformOrganizationsControllerListIdentifiersQuery = {},
  ): Promise<PlatformOrganizationsControllerListIdentifiersResponse> =>
    http.get<PlatformOrganizationsControllerListIdentifiersResponse>(
      PLATFORM_ORGS_BACKEND.identifiers(organizationId),
      { query },
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/identifiers/:identifierId` —
   * détail d'un **identifiant officiel** (NIU, RCCM, CNPS, etc.).
   *
   * ⚠️ **Contrôle cross-tenant** — 404 `identifiers.not_found` si
   *    l'identifiant n'appartient pas à l'org cible.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param identifierId   UUID de l'identifiant.
   * @returns              Le DTO complet de l'identifiant.
   * @throws `ApiError` — 401 sans session ; 403 permission requise ;
   *   404 `identifiers.not_found`.
   */
  findIdentifier: (
    organizationId: string,
    identifierId: string,
  ): Promise<PlatformOrganizationsControllerFindIdentifierResponse> =>
    http.get<PlatformOrganizationsControllerFindIdentifierResponse>(
      PLATFORM_ORGS_BACKEND.identifierById(organizationId, identifierId),
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/memberships` —
   * adhésions et statut des membres d'une organisation.
   *
   * Retourne les memberships ENRICHIES du nom de l'organisation et du
   * nom complet de l'utilisateur (via JOIN). Utile pour l'audit
   * d'accès et la revue de conformité.
   *
   * Filtres : `status` (active / suspended / revoked), `cursor`, `limit`.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param query Filtres d'audit + pagination.
   * @returns Page de memberships enrichies.
   * @throws `ApiError` — 400 filtres invalides ; 401 sans session ;
   *   403 permission requise.
   */
  listMemberships: (
    organizationId: string,
    query: PlatformOrganizationsControllerListMembershipsQuery = {},
  ): Promise<PlatformOrganizationsControllerListMembershipsResponse> =>
    http.get<PlatformOrganizationsControllerListMembershipsResponse>(
      PLATFORM_ORGS_BACKEND.memberships(organizationId),
      { query },
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/roles` — rôles
   * personnalisés, accessibles sans adhésion à l'organisation.
   */
  listRoles: (
    organizationId: string,
    query: PlatformOrganizationsControllerListRolesQuery = {},
  ): Promise<PlatformOrganizationsControllerListRolesResponse> => {
    const { limit, cursor, q } = query;
    return http.get<PlatformOrganizationsControllerListRolesResponse>(
      PLATFORM_ORGS_BACKEND.roles(organizationId),
      { query: { limit, cursor, q } },
    );
  },

  /**
   * `GET /v1/platform/organizations/:organizationId/memberships/:membershipId` —
   * détail d'un **membership** (appartenance staff).
   *
   * ⚠️ **Lecture seule plateforme** — les mutations (PATCH statut,
   *    DELETE révocation) restent org-scoped. Cet endpoint existe
   *    uniquement pour l'audit (overlay de détail sans re-fetch de la
   *    liste).
   *
   * ⚠️ **Contrôle cross-tenant** — 404 `memberships.not_found` si le
   *    membership n'appartient pas à l'org cible.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param membershipId   UUID du membership.
   * @returns              Le DTO complet du membership.
   * @throws `ApiError` — 401 sans session ; 403 permission requise ;
   *   404 `memberships.not_found`.
   */
  findMembership: (
    organizationId: string,
    membershipId: string,
  ): Promise<PlatformOrganizationsControllerFindMembershipResponse> =>
    http.get<PlatformOrganizationsControllerFindMembershipResponse>(
      PLATFORM_ORGS_BACKEND.membershipById(organizationId, membershipId),
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/invitations` —
   * invitations envoyées par une organisation.
   *
   * Retourne les invitations SANS le hash du jeton (secret) mais avec
   * un statut calculé (`pending` / `accepted` / `revoked` /
   * `expired`) et le nom de l'organisation parente.
   *
   * Filtres : `kind` (staff / customer / supplier), `status`, `cursor`,
   * `limit`.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param query Filtres d'audit + pagination.
   * @returns Page d'invitations enrichies.
   * @throws `ApiError` — 400 filtres invalides ; 401 sans session ;
   *   403 permission requise.
   */
  listInvitations: (
    organizationId: string,
    query: PlatformOrganizationsControllerListInvitationsQuery = {},
  ): Promise<PlatformOrganizationsControllerListInvitationsResponse> =>
    http.get<PlatformOrganizationsControllerListInvitationsResponse>(
      PLATFORM_ORGS_BACKEND.invitations(organizationId),
      { query },
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/invitations/:invitationId` —
   * détail d'une **invitation** (staff / customer / supplier).
   *
   * ⚠️ **Pas de hash de jeton** — Le `token_hash` n'est JAMAIS retourné
   *    (ni en lecture, ni en création plateforme). Pour regénérer, il
   *    faut révoquer + recréer côté org admin.
   *
   * ⚠️ **Statut calculé** — `status` ∈ { `pending`, `accepted`,
   *    `revoked`, `expired` } calculé côté service.
   *
   * ⚠️ **Contrôle cross-tenant** — 404 `invitations.not_found` si
   *    l'invitation n'appartient pas à l'org cible.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param invitationId   UUID de l'invitation.
   * @returns              Le DTO complet de l'invitation.
   * @throws `ApiError` — 401 sans session ; 403 permission requise ;
   *   404 `invitations.not_found`.
   */
  findInvitation: (
    organizationId: string,
    invitationId: string,
  ): Promise<PlatformOrganizationsControllerFindInvitationResponse> =>
    http.get<PlatformOrganizationsControllerFindInvitationResponse>(
      PLATFORM_ORGS_BACKEND.invitationById(organizationId, invitationId),
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/fiscal-years` —
   * exercices fiscaux d'une organisation.
   *
   * Retourne les exercices ENRICHIS du nom de l'organisation parente.
   * Filtres : `status` (open / closed), `cursor`, `limit`.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param query Filtres d'audit + pagination.
   * @returns Page d'exercices enrichis.
   * @throws `ApiError` — 400 filtres invalides ; 401 sans session ;
   *   403 permission requise.
   */
  listFiscalYears: (
    organizationId: string,
    query: PlatformOrganizationsControllerListFiscalYearsQuery = {},
  ): Promise<PlatformOrganizationsControllerListFiscalYearsResponse> =>
    http.get<PlatformOrganizationsControllerListFiscalYearsResponse>(
      PLATFORM_ORGS_BACKEND.fiscalYears(organizationId),
      { query },
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/fiscal-years/:fiscalYearId` —
   * détail d'un **exercice fiscal**.
   *
   * ⚠️ **Contrôle cross-tenant** — 404 `fiscal_years.not_found` si
   *    l'exercice n'appartient pas à l'org cible.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param fiscalYearId   UUID de l'exercice.
   * @returns              Le DTO complet de l'exercice.
   * @throws `ApiError` — 401 sans session ; 403 permission requise ;
   *   404 `fiscal_years.not_found`.
   */
  findFiscalYear: (
    organizationId: string,
    fiscalYearId: string,
  ): Promise<PlatformOrganizationsControllerFindFiscalYearResponse> =>
    http.get<PlatformOrganizationsControllerFindFiscalYearResponse>(
      PLATFORM_ORGS_BACKEND.fiscalYearById(organizationId, fiscalYearId),
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/authorities` —
   * rattachements administratifs et données associées.
   *
   * @param organizationId UUID de l'organisation cible.
   * @returns Administrations actives et historiques avec centres,
   * identifiants officiels et affectations de régime.
   * @throws `ApiError` si la session ou la permission plateforme manque.
   */
  listAuthorities: (
    organizationId: string,
    query: {
      limit?: number;
      cursor?: string;
      status?: 'active' | 'suspended' | 'deregistered';
      kind?: 'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
      isPrimary?: 'true' | 'false';
      q?: string;
    } = {},
  ): Promise<PlatformOrganizationsControllerListAuthoritiesResponse> =>
    http.get<PlatformOrganizationsControllerListAuthoritiesResponse>(
      PLATFORM_ORGS_BACKEND.authorities(organizationId),
      { query },
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/authorities/:id` —
   * fiche complète d'un rattachement administratif.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param authorityId UUID relationnel du rattachement.
   * @returns Fiche avec son centre, ses identifiants et son historique fiscal.
   * @throws `ApiError` si la session ou la permission plateforme manque,
   * ou si le rattachement n'appartient pas à l'organisation.
   */
  findAuthority: (
    organizationId: string,
    authorityId: string,
  ): Promise<PlatformOrganizationsControllerFindAuthorityResponse> =>
    http.get<PlatformOrganizationsControllerFindAuthorityResponse>(
      PLATFORM_ORGS_BACKEND.authorityById(organizationId, authorityId),
    ),

  // ══════════════════════════════════════════════════════════════════════════
  listGrants: (
    organizationId: string,
    query: PlatformOrganizationsControllerListGrantsQuery = {},
  ): Promise<PlatformOrganizationsControllerListGrantsResponse> =>
    http.get<PlatformOrganizationsControllerListGrantsResponse>(
      PLATFORM_ORGS_BACKEND.grants(organizationId),
      { query },
    ),

  /**
   * `GET /v1/platform/organizations/:organizationId/grants/:grantId` —
   * détail d'un **grant d'accès**.
   *
   * ⚠️ **Contrôle cross-tenant via JOIN** — le grant n'a pas
   *    `organizationId` direct. Le service fait la vérification en
   *    cascade (`grant.membershipId → membership.organizationId`). Une
   *    confusion cross-tenant → 404 `grants.not_found`.
   *
   * ⚠️ **Lecture seule** — la création et la révocation des grants
   *    restent exclusivement disponibles dans les endpoints organisationnels.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param grantId        UUID du grant.
   * @returns              Le DTO complet du grant.
   * @throws `ApiError` — 401 sans session ; 403 permission requise ;
   *   404 `grants.not_found`.
   */
  findGrant: (
    organizationId: string,
    grantId: string,
  ): Promise<PlatformOrganizationsControllerFindGrantResponse> =>
    http.get<PlatformOrganizationsControllerFindGrantResponse>(
      PLATFORM_ORGS_BACKEND.grantById(organizationId, grantId),
    ),
} as const;

/**
 * Type de la façade `platformOrganizationsApi` — utile pour les mocks
 * en test.
 *
 * @example
 *   ```typescript
 *   const mockApi: PlatformOrganizationsApi = {
 *     list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
 *     // ...
 *   };
 *   ```
 */
export type PlatformOrganizationsApi = typeof platformOrganizationsApi;
