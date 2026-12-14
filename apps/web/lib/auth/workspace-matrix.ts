/**
 * Matrice des espaces produit et de leurs règles d'accès.
 *
 * Ce fichier centralise le découpage métier pour les prochaines étapes de
 * séparation de navigation. Il ne remplace pas les guards backend : les
 * controllers API restent l'autorité finale pour chaque permission.
 *
 * Distinctions à préserver :
 * - `organizationKind` décrit le contribuable (`individual` / `legal_entity`) ;
 * - `membershipKind` décrit le lien du compte à l'organisation
 *   (`staff` / `customer` / `supplier`) ;
 * - `roleCode` décrit les droits dans un scope organisation ou plateforme.
 * Ces trois valeurs ne sont pas interchangeables.
 */

import type { MyOrganizationItemDtoKind, OrganizationResponseKind } from '@workspace/contracts';

import { PERMISSION, type PermissionCode } from '@/lib/constants/permissions';
import { adminPaths, dashboardPaths, mePaths } from '@/lib/constants/routes';

export type WorkspaceId = 'taxpayer' | 'partner' | 'platform';

export type WorkspaceAction = {
  /** Action fonctionnelle décrite par la règle. */
  action: string;
  /** Permission API exigée pour cette action précise. Vide pour une route de session. */
  permissions: readonly PermissionCode[];
  /** Rôles seedés qui possèdent actuellement ces permissions par défaut. */
  defaultRoles: readonly string[];
};

export type WorkspaceArea = {
  /** Écrans frontend existants ou prévus dans cet espace. */
  frontendRoutes: readonly string[];
  /** Préfixes API actuels ou prévus ; voir currentState pour leur disponibilité. */
  apiRoutes: readonly string[];
  /** Portée d'accès actuelle ou prévue pour cette zone. */
  accessScope: 'session' | 'organization' | 'platform' | 'partner' | 'public';
  /** Contrainte de nature juridique lorsque la ressource est une organisation. */
  organizationKinds?: readonly OrganizationResponseKind[];
  /** Indique si cette contrainte est réellement vérifiée par un guard backend. */
  organizationKindEnforcedByApi?: boolean;
  /** Nature d'appartenance attendue dans `/v1/me/organizations`. */
  membershipKinds?: readonly MyOrganizationItemDtoKind[];
  /** Avancement : planned signifie que les pages ou routes ne sont pas encore disponibles. */
  currentState: 'separate' | 'shared-organization-routes' | 'conditional' | 'planned' | 'public';
  actions: readonly WorkspaceAction[];
};

export type WorkspaceDefinition = {
  /** Libellé technique stable, indépendant de la langue de l'interface. */
  id: WorkspaceId;
  /** Condition d'entrée dans l'espace, distincte des grants d'organisation. */
  entryRequirement:
    'authenticated-account' | 'admin-enabled-partner-profile' | 'platform-permission';
  areas: Readonly<Record<string, WorkspaceArea>>;
};

const ORG_ROLES = {
  owner: 'org_owner',
  admin: 'org_admin',
  accountant: 'accountant',
  preparer: 'preparer',
  approver: 'approver',
  viewer: 'viewer',
} as const;
const PLATFORM_ROLES = {
  admin: 'platform_admin',
  rulesValidator: 'rules_validator',
  supportAgent: 'support_agent',
} as const;

const ALL_ORG_ROLES = Object.values(ORG_ROLES);

/** Rôles métier seedés. Un compte peut cumuler des grants par organisation et plateforme. */
export const WORKSPACE_ROLE_CATALOG = {
  org_owner: { scope: 'organization', label: 'Propriétaire / représentant' },
  org_admin: { scope: 'organization', label: 'Administrateur de l’organisation' },
  accountant: { scope: 'organization', label: 'Comptable / mandataire' },
  preparer: { scope: 'organization', label: 'Collaborateur préparateur' },
  approver: { scope: 'organization', label: 'Approbateur' },
  viewer: { scope: 'organization', label: 'Lecture seule' },
  platform_admin: { scope: 'platform', label: 'Administrateur GUC' },
  rules_validator: { scope: 'platform', label: 'Validateur de règles fiscales' },
  support_agent: { scope: 'platform', label: 'Agent de support' },
} as const;

/** Les appartenances client/fournisseur ne sont pas des rôles ni des espaces admin. */
export const ORGANIZATION_RELATIONSHIP_KINDS = ['staff', 'customer', 'supplier'] as const;

/**
 * Règles d'accès par espace. Les rôles listés sont les attributions par défaut
 * du seed; des rôles personnalisés peuvent également obtenir la permission.
 */
export const WORKSPACE_MATRIX = {
  /** Espace du contribuable : profil global et dossiers fiscaux d'organisations particulières ou d'entreprises. */
  taxpayer: {
    id: 'taxpayer',
    entryRequirement: 'authenticated-account',
    areas: {
      account: {
        frontendRoutes: [
          mePaths.home,
          mePaths.profile,
          '/me/organizations/**',
          '/me/security/**',
          '/me/sessions',
          '/me/devices',
          '/me/notifications/**',
          '/me/notification-preferences/**',
          '/me/preferences',
        ],
        apiRoutes: [
          '/v1/me',
          '/v1/me/organizations',
          '/v1/me/sessions',
          '/v1/me/devices',
          '/v1/me/mfa/**',
          '/v1/me/notifications/**',
          '/v1/me/notification-preferences/**',
          '/v1/me/preferences',
        ],
        accessScope: 'session',
        currentState: 'separate',
        actions: [
          {
            action: 'Consulter et modifier le profil du compte',
            permissions: [],
            defaultRoles: [],
          },
          {
            action: 'Gérer sécurité, sessions, appareils et MFA',
            permissions: [],
            defaultRoles: [],
          },
        ],
      },
      organizationTax: {
        frontendRoutes: ['/o/:organizationId/tax/**'],
        apiRoutes: ['/v1/organizations/:organizationId/tax/**'],
        accessScope: 'organization',
        organizationKinds: ['individual', 'legal_entity'],
        organizationKindEnforcedByApi: false,
        membershipKinds: ['staff'],
        currentState: 'shared-organization-routes',
        actions: [
          {
            action: 'Lire obligations et résultats fiscaux',
            permissions: [PERMISSION.TAX_READ],
            defaultRoles: ALL_ORG_ROLES,
          },
          {
            action: 'Calculer les impôts',
            permissions: [PERMISSION.TAX_CALCULATE],
            defaultRoles: [
              ORG_ROLES.owner,
              ORG_ROLES.admin,
              ORG_ROLES.accountant,
              ORG_ROLES.preparer,
            ],
          },
        ],
      },
      organizationDeclarations: {
        frontendRoutes: ['/o/:organizationId/declarations/**'],
        apiRoutes: ['/v1/organizations/:organizationId/declaration-cases/**'],
        accessScope: 'organization',
        organizationKinds: ['individual', 'legal_entity'],
        organizationKindEnforcedByApi: false,
        membershipKinds: ['staff'],
        currentState: 'shared-organization-routes',
        actions: [
          {
            action: 'Lire les déclarations',
            permissions: [PERMISSION.DECLARATIONS_READ],
            defaultRoles: ALL_ORG_ROLES,
          },
          {
            action: 'Préparer une déclaration',
            permissions: [PERMISSION.DECLARATIONS_PREPARE],
            defaultRoles: [
              ORG_ROLES.owner,
              ORG_ROLES.admin,
              ORG_ROLES.accountant,
              ORG_ROLES.preparer,
            ],
          },
          {
            action: 'Approuver une déclaration',
            permissions: [PERMISSION.DECLARATIONS_APPROVE],
            defaultRoles: [ORG_ROLES.owner, ORG_ROLES.admin, ORG_ROLES.approver],
          },
          {
            action: 'Soumettre une déclaration',
            permissions: [PERMISSION.DECLARATIONS_SUBMIT],
            defaultRoles: [ORG_ROLES.owner],
          },
        ],
      },
      personalDocumentsAndPayments: {
        frontendRoutes: ['/o/:organizationId/documents/**', '/o/:organizationId/payments/**'],
        apiRoutes: [
          '/v1/organizations/:organizationId/documents/**',
          '/v1/organizations/:organizationId/payments/**',
        ],
        accessScope: 'organization',
        membershipKinds: ['staff'],
        currentState: 'shared-organization-routes',
        actions: [
          {
            action: 'Lire les documents personnels et fiscaux',
            permissions: [PERMISSION.DOCUMENTS_READ],
            defaultRoles: [
              ORG_ROLES.owner,
              ORG_ROLES.admin,
              ORG_ROLES.accountant,
              ORG_ROLES.preparer,
              ORG_ROLES.viewer,
            ],
          },
          {
            action: 'Téléverser ou modifier un document',
            permissions: [PERMISSION.DOCUMENTS_WRITE],
            defaultRoles: [
              ORG_ROLES.owner,
              ORG_ROLES.admin,
              ORG_ROLES.accountant,
              ORG_ROLES.preparer,
            ],
          },
          {
            action: 'Lire paiements et reçus',
            permissions: [PERMISSION.PAYMENTS_READ],
            defaultRoles: [ORG_ROLES.owner, ORG_ROLES.admin, ORG_ROLES.approver, ORG_ROLES.viewer],
          },
          {
            action: 'Initier un paiement',
            permissions: [PERMISSION.PAYMENTS_INITIATE],
            defaultRoles: [ORG_ROLES.owner],
          },
        ],
      },
      organizationCreation: {
        frontendRoutes: [dashboardPaths.home, dashboardPaths.newOrganization],
        apiRoutes: ['/v1/organizations'],
        accessScope: 'session',
        organizationKinds: ['individual', 'legal_entity'],
        currentState: 'conditional',
        actions: [
          {
            action:
              'Créer une organisation particulière ou une entreprise fiscale; le créateur reçoit org_owner',
            permissions: [],
            defaultRoles: [ORG_ROLES.owner],
          },
        ],
      },
    },
  },

  /** Espace éditeur SaaS, accordé par GUC et indépendant des organisations fiscales du compte. */
  partner: {
    id: 'partner',
    entryRequirement: 'admin-enabled-partner-profile',
    areas: {
      developerProfile: {
        frontendRoutes: ['/partner'],
        apiRoutes: ['/v1/me/app-partner'],
        accessScope: 'partner',
        currentState: 'separate',
        actions: [
          {
            action: 'Accéder au portail éditeur après activation par un administrateur GUC',
            permissions: [],
            defaultRoles: [],
          },
          {
            action: 'Gérer le profil éditeur et les informations de son entreprise',
            permissions: [],
            defaultRoles: [],
          },
        ],
      },
      softwareListings: {
        frontendRoutes: ['/partner/apps/**'],
        apiRoutes: ['/v1/me/app-partner/apps/**', '/v1/me/app-partner/activity'],
        accessScope: 'partner',
        currentState: 'conditional',
        actions: [
          {
            action: 'Consulter ses applications éditeur et leurs versions (lecture seule)',
            permissions: [],
            defaultRoles: [],
          },
          {
            action:
              'Consulter les installations, abonnements et événements agrégés de ses applications',
            permissions: [],
            defaultRoles: [],
          },
        ],
      },
      publicationRequests: {
        frontendRoutes: ['/partner/publication-requests/**'],
        apiRoutes: ['/v1/me/app-partner/apps'],
        accessScope: 'partner',
        currentState: 'conditional',
        actions: [
          {
            action:
              'Consulter les statuts réels de ses fiches (brouillon, revue, publiée, suspendue ou retirée)',
            permissions: [],
            defaultRoles: [],
          },
          {
            action:
              'Soumettre une fiche et consulter un motif de refus (use case et données de décision absents)',
            permissions: [],
            defaultRoles: [],
          },
        ],
      },
      integrations: {
        frontendRoutes: ['/partner/integrations/**'],
        apiRoutes: ['/v1/me/app-partner/integrations'],
        accessScope: 'partner',
        currentState: 'conditional',
        actions: [
          {
            action:
              'Consulter les identifiants publics, versions, portées, webhooks et extensions de ses applications',
            permissions: [],
            defaultRoles: [],
          },
          {
            action: 'Créer ou renouveler des identifiants OAuth (route backend encore absente)',
            permissions: [],
            defaultRoles: [],
          },
        ],
      },
    },
  },
  platform: {
    id: 'platform',
    entryRequirement: 'platform-permission',
    areas: {
      administration: {
        frontendRoutes: [adminPaths.home],
        apiRoutes: ['/v1/platform/**'],
        accessScope: 'platform',
        currentState: 'separate',
        actions: [
          {
            action:
              'Gérer les comptes, les organisations, les accès et les profils partenaires éditeurs',
            permissions: [PERMISSION.PLATFORM_MANAGE_USERS],
            defaultRoles: [PLATFORM_ROLES.admin],
          },
          {
            action: 'Gérer les référentiels',
            permissions: [PERMISSION.PLATFORM_MANAGE_REFERENCES],
            defaultRoles: [PLATFORM_ROLES.admin],
          },
          {
            action: 'Gérer intégrations et fournisseurs de paiement',
            permissions: [PERMISSION.PLATFORM_MANAGE_INTEGRATIONS],
            defaultRoles: [PLATFORM_ROLES.admin],
          },
          {
            action: 'Valider les règles fiscales',
            permissions: [PERMISSION.PLATFORM_VALIDATE_RULES],
            defaultRoles: [PLATFORM_ROLES.admin, PLATFORM_ROLES.rulesValidator],
          },
          {
            action: 'Traiter le support',
            permissions: [PERMISSION.PLATFORM_HANDLE_SUPPORT],
            defaultRoles: [PLATFORM_ROLES.admin, PLATFORM_ROLES.supportAgent],
          },
          {
            action: 'Consulter les audits plateforme',
            permissions: [PERMISSION.PLATFORM_READ_AUDIT],
            defaultRoles: [PLATFORM_ROLES.admin],
          },
          {
            action: 'Mettre en avant ou retirer une entreprise de la marketplace',
            permissions: [PERMISSION.PLATFORM_MANAGE_MARKETPLACE],
            defaultRoles: [PLATFORM_ROLES.admin],
          },
          {
            action: 'Examiner et publier les applications',
            permissions: [PERMISSION.PLATFORM_REVIEW_APPS],
            defaultRoles: [PLATFORM_ROLES.admin],
          },
          {
            action: 'Traiter les anomalies',
            permissions: [PERMISSION.PLATFORM_MANAGE_ANOMALIES],
            defaultRoles: [PLATFORM_ROLES.admin],
          },
        ],
      },
      publicMarketplace: {
        frontendRoutes: ['/marketplace', '/marketplace/:slug'],
        apiRoutes: ['/v1/organizations/marketplace', '/v1/organizations/marketplace/:slug'],
        accessScope: 'public',
        currentState: 'public',
        actions: [
          { action: 'Consulter les entreprises publiées', permissions: [], defaultRoles: [] },
        ],
      },
    },
  },
} as const satisfies Readonly<Record<WorkspaceId, WorkspaceDefinition>>;

/**
 * Comportement actuel de navigation entre les espaces, consigné ici pour que
 * les changements frontend ultérieurs partent du fonctionnement réel.
 */
export const WORKSPACE_TRANSITIONS = {
  afterLogin: {
    anyPlatformPermission: adminPaths.home,
    activeOrganization: 'Destination calculée depuis la session et /v1/me/organizations.',
    noOrganization: dashboardPaths.home,
  },
  explicitOrganizationSwitch: {
    listRoute: '/v1/me/organizations',
    selectRoute: 'PATCH /v1/me/sessions/current/organization',
    staffDestination: '/o/:organizationId/dashboard',
    customerOrSupplierDestination: '/portal/:slug',
  },
  classificationGap: {
    membershipKind: 'MyOrganizationItemDto.kind = staff | customer | supplier',
    legalKind:
      'MyOrganizationItemDto.organizationKind = individual | legal_entity, indépendant de organization.read',
    currentUi:
      'La sidebar actuelle classe à tort toute organisation legal_entity comme espace partenaire; la matrice cible sépare le dossier fiscal du profil éditeur.',
    targetAvailability: {
      taxpayer:
        'Compte connecté; les fonctions fiscales demandent une organisation fiscalement concernée et ses grants.',
      partner:
        'Profil éditeur SaaS activé par un administrateur GUC; les grants fiscaux restent séparés.',
      platform:
        'Au moins une permission plateforme active; chaque page admin contrôle ensuite son droit précis.',
    },
    targetSwitch:
      'Un sélecteur de premier niveau présente les espaces disponibles; le choix d’une organisation met à jour la session active via PATCH /v1/me/sessions/current/organization.',
  },
} as const;
