/**
 * Rôle : Contrats typés de la table d'administration des utilisateurs plateforme.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`UserResponse`, requête et DTO de mise à jour OpenAPI)
 *
 * Ressources DB touchées : users
 *
 * À respecter :
 *   - Ne pas redéfinir les DTO générés à partir d'OpenAPI.
 *   - La table administre les comptes globaux, sans dépendance à l'organisation active.
 *   - Les mutations de statut et l'anonymisation restent des flux dédiés.
 *
 * Migrations d'origine : 0002_identity
 */

import type {
  PlatformUsersControllerListQuery,
  PlatformUserListItemResponse,
  PlatformUsersControllerUpdateBody,
} from '@workspace/contracts';
import type { AdminUserScopedResource } from '@/lib/constants/routes';

/**
 * Ligne affichée dans la table des comptes globaux.
 *
 * C'est le DTO retourné par l'API de gestion des comptes.
 * Les champs de contact et certains horodatages sont nullables dans le
 * contrat et doivent rester représentés comme tels dans l'interface.
 */
export type PlatformUser = PlatformUserListItemResponse;

/** Scopes de rôle représentés dans le filtre de la table des comptes. */
export const USER_ROLE_SCOPE_FILTERS = ['platform', 'organization', 'none'] as const;

/** Valeurs disponibles dans le filtre de scope des rôles. */
export type UserRoleScopeFilter = (typeof USER_ROLE_SCOPE_FILTERS)[number];

/**
 * Ensemble fermé des statuts actuellement exposés par le DTO OpenAPI.
 *
 * @remarks
 * Le backend reste l'autorité pour valider une transition entre ces états.
 * Cette liste sert à typer les filtres et les libellés, pas à autoriser une
 * mutation côté client.
 */
export const PLATFORM_USER_STATUSES = [
  'pending_verification',
  'active',
  'locked',
  'disabled',
  'anonymized',
] as const satisfies readonly PlatformUser['status'][];

/**
 * Statut de compte accepté par l'API plateforme.
 */
export type PlatformUserStatus = (typeof PLATFORM_USER_STATUSES)[number];

/**
 * Identifiants de colonnes disponibles pour masquer des données secondaires.
 *
 * @remarks
 * Masquer une colonne ne supprime pas sa donnée du DTO et ne la masque pas à
 * l'autorisation backend. Les identifiants correspondent aux propriétés
 * OpenAPI, à l'exception de `actions`, qui est la colonne de menu facultative.
 */
export type PlatformUserColumnId = keyof PlatformUser | 'actions';

/**
 * Actions facultatives proposées dans le menu contextuel d'un utilisateur.
 *
 * Les callbacks sont déclenchés par la table; ils laissent au consommateur
 * l'ouverture des panneaux, la confirmation des opérations irréversibles et
 * la mutation via les façades/hooks existants.
 */
export interface PlatformUserRowActions {
  /** Ouvre la fiche détaillée de l'utilisateur. */
  onViewDetails?: (user: PlatformUser) => void;
  /** Ouvre la liste des permissions effectives de cet utilisateur. */
  onViewPermissions?: (user: PlatformUser) => void;
  /** Ouvre une ressource scoppée au compte depuis le menu de ligne. */
  onViewScopedResource?: (user: PlatformUser, resource: AdminUserScopedResource) => void;
  /** Ouvre l'interface de modification du profil utilisateur. */
  onEdit?: (user: PlatformUser) => void;
  /**
   * Ouvre l'interface de changement de statut.
   *
   * @remarks
   * La mutation backend requiert un motif d'audit et vérifie les transitions
   * autorisées. Le callback doit donc ouvrir un flux qui collecte ce motif,
   * plutôt que de changer directement le statut dans cette table.
   */
  onChangeStatus?: (user: PlatformUser) => void;
  /**
   * Lance le flux de demande d'anonymisation.
   *
   * @remarks
   * L'anonymisation est irréversible. Le consommateur doit présenter une
   * confirmation explicite avant d'appeler l'endpoint correspondant.
   */
  onAnonymize?: (user: PlatformUser) => void;
}

/**
 * Choix de présentation des colonnes de la table utilisateur.
 *
 * Toutes les colonnes du DTO sont disponibles par défaut, à l'exception des
 * métadonnées secondaires `id`, `updatedAt` et `anonymizedAt`, masquées
 * initialement mais activables dans le sélecteur de colonnes.
 */
export interface PlatformUserColumnConfig {
  /** Inclure l'identifiant UUID (`id`) dans les colonnes. */
  showId?: boolean;
  /** Inclure le nom complet (`fullName`). */
  showFullName?: boolean;
  /** Inclure l'adresse e-mail (`email`). */
  showEmail?: boolean;
  /** Inclure la date de vérification de l'e-mail (`emailVerifiedAt`). */
  showEmailVerifiedAt?: boolean;
  /** Inclure le numéro de téléphone E.164 (`phoneE164`). */
  showPhoneE164?: boolean;
  /** Inclure la date de vérification du téléphone (`phoneVerifiedAt`). */
  showPhoneVerifiedAt?: boolean;
  /** Inclure le statut du compte (`status`). */
  showStatus?: boolean;
  /** Inclure les rôles actifs de la plateforme et des organisations. */
  showRoles?: boolean;
  /** Inclure la préférence linguistique (`locale`). */
  showLocale?: boolean;
  /** Inclure la dernière connexion réussie (`lastLoginAt`). */
  showLastLoginAt?: boolean;
  /** Inclure la date de création (`createdAt`). */
  showCreatedAt?: boolean;
  /** Inclure la dernière mise à jour (`updatedAt`). */
  showUpdatedAt?: boolean;
  /** Inclure la date d'anonymisation (`anonymizedAt`). */
  showAnonymizedAt?: boolean;
  /** Inclure le menu d'actions si au moins un callback est fourni. */
  showActions?: boolean;
}

/**
 * Options données à la fabrique de colonnes.
 */
export interface PlatformUserColumnsBaseOptions {
  /** Callbacks disponibles dans le menu contextuel de chaque ligne. */
  actions?: PlatformUserRowActions;
  /** Colonnes à inclure ou exclure de la définition TanStack. */
  columnConfig?: PlatformUserColumnConfig;
}

/**
 * Colonnes en lecture seule ou éditables selon la configuration explicite.
 *
 * En mode éditable, seule la modification de `fullName` et `locale` est
 * activée dans la table : ce sont les champs modifiables du DTO OpenAPI.
 * Les changements de statut et les actions RGPD passent par leurs flux
 * dédiés, avec motif d'audit ou confirmation.
 */
export type PlatformUserColumnsOptions =
  | (PlatformUserColumnsBaseOptions & {
      /** Affichage simple (défaut), sans édition inline. */
      variant?: 'simple';
      /** Aucun callback d'édition n'est nécessaire en mode simple. */
      onUpdateUser?: never;
    })
  | (PlatformUserColumnsBaseOptions & {
      /** Active les éditeurs inline de nom complet et de langue. */
      variant: 'editable';
      /**
       * Persiste un changement au moyen de `platformUsersApi.update` ou du
       * hook qui l'encapsule.
       *
       * @param user Utilisateur dont le profil est modifié.
       * @param updates Champs autorisés par `PlatformUsersControllerUpdateBody`.
       * @returns Promesse résolue après persistance; un rejet est affiché par la cellule.
       */
      onUpdateUser: (
        user: PlatformUser,
        updates: PlatformUsersControllerUpdateBody,
      ) => Promise<void>;
    });

/**
 * Requête de liste des comptes, telle que définie par OpenAPI.
 *
 * Elle comprend notamment les filtres de recherche, statut, scope/code de rôle,
 * contacts, langue, dates de création, curseur opaque et taille de page.
 * Les composants ne convertissent pas le curseur en offset.
 */
export type PlatformUsersTableQuery = PlatformUsersControllerListQuery;

/**
 * Props du composant {@link PlatformUsersTable}.
 */
export interface PlatformUsersTableBaseProps {
  /** Utilisateurs de la page courante, déjà chargés par le hook ou la page appelante. */
  data: PlatformUser[];
  /** Filtres et curseur actuellement utilisés pour charger `data`. */
  query: PlatformUsersTableQuery;
  /**
   * Curseur opaque de la page suivante retourné par `GET /v1/platform/users`.
   * Une valeur absente ou `null` indique qu'il n'y a pas de page suivante.
   */
  nextCursor?: string | null;
  /** Affiche l'état de chargement à la place des lignes. */
  isLoading?: boolean;
  /** Callback obligatoire qui relance la requête avec les nouveaux filtres. */
  onQueryChange: (query: PlatformUsersTableQuery) => void;
  /** Actions contextuelles facultatives, transmises aux colonnes. */
  actions?: PlatformUserRowActions;
  /** Affichage simple par défaut ou édition inline des champs API modifiables. */
  variant?: 'simple';
  /** Pas de callback de mutation requis en mode simple. */
  onUpdateUser?: never;
  /** Configuration d'inclusion des colonnes. */
  columnConfig?: PlatformUserColumnConfig;
  /**
   * Colonnes masquées initialement dans le sélecteur de colonnes.
   *
   * @remarks
   * Par défaut, `id`, `updatedAt` et `anonymizedAt` sont masquées sans être
   * retirées de la table.
   */
  hiddenColumns?: PlatformUserColumnId[];
  /** Callback facultatif exécuté à la sélection d'une ligne. */
  onRowClick?: (user: PlatformUser) => void;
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

/**
 * Props de la table en mode édition inline.
 *
 * Le callback est obligatoire pour éviter d'afficher des éditeurs sans
 * comportement de persistance.
 */
export type EditablePlatformUsersTableProps = Omit<
  PlatformUsersTableBaseProps,
  'variant' | 'onUpdateUser'
> & {
  /** Active l'édition inline des champs de profil modifiables par OpenAPI. */
  variant: 'editable';
  /**
   * Persiste un changement via la façade API ou le hook de mutation existant.
   *
   * @param user Utilisateur modifié.
   * @param updates Mise à jour partielle conforme au DTO OpenAPI.
   * @returns Une promesse résolue uniquement après persistance réussie.
   */
  onUpdateUser: (user: PlatformUser, updates: PlatformUsersControllerUpdateBody) => Promise<void>;
};

/**
 * Props du composant {@link PlatformUsersTable}.
 *
 * L'union discriminée impose le callback de persistance lorsque la table est
 * configurée en mode éditable.
 */
export type PlatformUsersTableProps = PlatformUsersTableBaseProps | EditablePlatformUsersTableProps;
