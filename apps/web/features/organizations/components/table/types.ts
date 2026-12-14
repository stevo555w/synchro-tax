/**
 * Rôle : Contrats typés de la table d'administration des organisations
 * plateforme (`/admin/organizations`).
 *
 * **Couverture complète** :
 *   - **Types ligne** — `OrganizationRow` (alias `OrganizationResponse`).
 *   - **Filtres de liste** — kind (`individual` / `legal_entity`),
 *     statut de vérification (5 valeurs), publication marketplace
 *     (booléen), featured (booléen), `includeClosed` (booléen).
 *   - **Configuration colonnes** — flags `show<Column>` pour
 *     inclusion/exclusion par le page.
 *   - **Actions de ligne** — callbacks type, incluant `onViewScopedResource`
 *     (navigateur hiérarchique des ressources scoped d'organisation) et
 *     `onViewPublicPage` (lien externe vers la marketplace publique).
 *   - **Props de la table** — data, query, nextCursor, actions,
 *     columnConfig, empty state, etc.
 *
 * **Références résolues** — La réponse plateforme inclut les noms,
 * avatars/logos et identifiants techniques des références liées
 * (`createdBy`, `closedBy`, `taxAuthorityId`, `taxCentreId`,
 * `accountPlanId`) afin d'éviter les lookups N+1 côté frontend.
 *
 * ⚠️ **`includeClosed` — filter post-query** — Le backend filtre sur
 *    `closed_at IS NULL` par défaut. `includeClosed: true` élargit
 *    aux orgs fermées (pour l'audit historique).
 *
 * Dépend de :
 *   - `@workspace/contracts` (`OrganizationResponse`,
 *     `PlatformOrganizationsControllerListQuery`)
 *   - `../scoped-resource-catalog` (`OrganizationResourceId`)
 *
 * Utilisé par :
 *   - `features/organizations/organizations/table/columns.tsx`
 *   - `features/organizations/organizations/table/table.tsx`
 *   - `app/[locale]/(app)/admin/organizations/page.tsx`
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (organizations)
 *   - `0024_organization_marketplace` (marketplace fields)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 */

import type {
  PlatformOrganizationsControllerListResponse,
  PlatformOrganizationsControllerListQuery,
} from '@workspace/contracts';
import type { OrganizationResourceId } from '../scoped-resource-catalog';

// ════════════════════════════════════════════════════════════════════════════
// TYPES LIGNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ligne de la table des organisations — alias direct du DTO OpenAPI.
 *
 * C'est le DTO retourné par `GET /v1/platform/organizations`. Tous
 * les champs (40+) sont accessibles ; seuls ceux configurés dans
 * `OrganizationColumnConfig` sont rendus par défaut.
 */
export type OrganizationRow = PlatformOrganizationsControllerListResponse['items'][number];

// ════════════════════════════════════════════════════════════════════════════
// FILTRES
// ════════════════════════════════════════════════════════════════════════════

/** Valeurs de `kind` acceptées par le filtre de la table. */
export const ORGANIZATION_KIND_FILTERS = ['individual', 'legal_entity'] as const;
export type OrganizationKindFilter = (typeof ORGANIZATION_KIND_FILTERS)[number];

/** Valeurs de `verificationStatus` exposées par le DTO. */
export const ORGANIZATION_VERIFICATION_STATUSES = [
  'to_complete',
  'in_verification',
  'verified',
  'to_correct',
  'suspended',
] as const satisfies readonly OrganizationRow['verificationStatus'][];
export type OrganizationVerificationStatus = (typeof ORGANIZATION_VERIFICATION_STATUSES)[number];

// ════════════════════════════════════════════════════════════════════════════
// RESSOURCES SCOPÉES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ressources disponibles dans le navigateur à trois niveaux de la table.
 */
export type OrganizationScopedResource = OrganizationResourceId;

// ════════════════════════════════════════════════════════════════════════════
// ACTIONS DE LIGNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks disponibles dans le menu contextuel d'une ligne organisation.
 *
 * ⚠️ **Actions destructives** — `onClose`, `onForceUnpublish` sont
 *    irréversibles / terminales. Le consumer DOIT présenter une
 *    confirmation explicite avant la mutation.
 */
export interface OrganizationRowActions {
  /** Ouvre la fiche détaillée (overlay `?view=<id>`). */
  onViewDetails?: (organization: OrganizationRow) => void;
  /**
   * Ouvre une ressource scoped à l'organisation depuis le navigateur
   * « Voir les ressources ».
   */
  onViewScopedResource?: (
    organization: OrganizationRow,
    resource: OrganizationScopedResource,
  ) => void;
  /** Ouvre l'édition du profil (`?edit=<id>&form=profile`). */
  onEdit?: (organization: OrganizationRow) => void;
  /** Ouvre le formulaire de branding (`?edit=<id>&form=branding`). */
  onEditBranding?: (organization: OrganizationRow) => void;
  /** Ouvre la curation éditoriale (`?edit=<id>&form=feature`). */
  onUpdateFeature?: (organization: OrganizationRow) => void;
  /** Ouvre le formulaire de retrait forcé (motif requis). */
  onForceUnpublish?: (organization: OrganizationRow) => void;
  /** Ouvre le dialog de fermeture (soft-close terminal). */
  onClose?: (organization: OrganizationRow) => void;
  /** Ouvre la marketplace publique dans un nouvel onglet. */
  onViewPublicPage?: (organization: OrganizationRow) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURATION COLONNES
// ════════════════════════════════════════════════════════════════════════════

/** Identifiants de colonnes disponibles (clé DTO ou `actions`). */
export type OrganizationColumnId = keyof OrganizationRow | 'actions';

/**
 * Choix de présentation des colonnes de la table organisations.
 *
 * Toutes les colonnes sont disponibles par défaut (sauf `closedReason`
 * qui reste activable via le column selector). La page peut en
 * masquer via `hiddenColumns` ou exclure via `show<Column>: false`.
 */
export interface OrganizationColumnConfig {
  showLogo?: boolean;
  showId?: boolean;
  showLegalName?: boolean;
  showTradeName?: boolean;
  showKind?: boolean;
  showSector?: boolean;
  showCountryCode?: boolean;
  showRegion?: boolean;
  showCity?: boolean;
  showAddress?: boolean;
  showVerificationStatus?: boolean;
  showVerifiedAt?: boolean;
  showRequireDeclarationReview?: boolean;
  showMarketplacePublic?: boolean;
  showFeatured?: boolean;
  showSlug?: boolean;
  showCreatedBy?: boolean;
  showClosedBy?: boolean;
  showTaxAuthority?: boolean;
  showTaxCentre?: boolean;
  showAccountPlan?: boolean;
  showCreatedAt?: boolean;
  showUpdatedAt?: boolean;
  showClosedAt?: boolean;
  showClosedReason?: boolean;
  showBaseCurrency?: boolean;
  showFiscalYearStartMonth?: boolean;
  showRowVersion?: boolean;
  showCoverUrl?: boolean;
  showWebsiteUrl?: boolean;
  showContactEmail?: boolean;
  showContactPhone?: boolean;
  showShortDescription?: boolean;
  showLongDescription?: boolean;
  showLoginHeroText?: boolean;
  showLoginBackgroundUrl?: boolean;
  showTheme?: boolean;
  showSortOrder?: boolean;
  showMarketplacePublishedAt?: boolean;
  showActions?: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// QUERY & PROPS
// ════════════════════════════════════════════════════════════════════════════

/** Requête de liste — alias direct du contrat OpenAPI. */
export type OrganizationsTableQuery = PlatformOrganizationsControllerListQuery;

/**
 * Props de la table `<PlatformOrganizationsTable>`.
 *
 * **Prop-driven** — la table ne fait AUCUN fetch. Le consumer (page)
 * est responsable du chargement, du cache, des erreurs et des
 * mutations. Toutes les props sont passées explicitement (pas de
 * contexte implicite).
 */
export interface OrganizationsTableProps {
  /** Lignes de la page courante (déjà chargées par la page). */
  data: OrganizationRow[];
  /** Filtres + curseur actuellement utilisés pour charger `data`. */
  query: OrganizationsTableQuery;
  /** Curseur opaque de la page suivante ; null si dernière page. */
  nextCursor?: string | null;
  /** Affiche l'état de chargement à la place des lignes. */
  isLoading?: boolean;
  /** Callback obligatoire pour relancer la requête avec nouveaux filtres. */
  onQueryChange: (query: OrganizationsTableQuery) => void;
  /** Actions contextuelles facultatives (menu de ligne). */
  actions?: OrganizationRowActions;
  /** Configuration d'inclusion des colonnes. */
  columnConfig?: OrganizationColumnConfig;
  /** Colonnes masquées initialement (activable via column selector). */
  hiddenColumns?: OrganizationColumnId[];
  /** Callback facultatif exécuté à la sélection d'une ligne. */
  onRowClick?: (organization: OrganizationRow) => void;
  /** Classe CSS additionnelle appliquée au tableau. */
  className?: string;
  /** Titre personnalisé de l'état sans résultat. */
  emptyTitle?: string;
  /** Description personnalisée de l'état sans résultat. */
  emptyDescription?: string;
  /** Libellé de remplacement de l'état sans résultat. */
  emptyMessage?: string;
  /** Nombre de lignes du squelette pendant le chargement. */
  skeletonRows?: number;
}
