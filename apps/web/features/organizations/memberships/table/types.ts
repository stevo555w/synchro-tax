/**
 * Contrats de la table réutilisable des adhésions organisationnelles.
 *
 * Ce module définit les lignes partagées, les filtres serveur, la visibilité
 * des colonnes et les actions fournies par les pages. Il ne contient aucune
 * logique de chargement ni de navigation.
 *
 * @module organizations/memberships/table/types
 */

import type {
  OrganizationMembershipsControllerListQuery,
  OrganizationMembershipsControllerListResponse,
  PlatformOrganizationsControllerListMembershipsQuery,
  PlatformMembershipResponse,
} from '@workspace/contracts';

import type { CustomRowAction } from '@/components/tables/types';

/** DTO de base renvoyé par le point de liste organisationnel. */
type OrganizationMembershipRow = OrganizationMembershipsControllerListResponse['items'][number];

/** Détails facultatifs de l’utilisateur, de l’organisation, des rôles et du révocateur. */
type ResolvedMembershipContext = Pick<
  PlatformMembershipResponse,
  | 'organizationName'
  | 'organizationSecondaryName'
  | 'organizationLogoUrl'
  | 'organizationRoles'
  | 'userFullName'
  | 'userAvatarUrl'
  | 'userEmail'
  | 'revokerFullName'
  | 'revokerAvatarUrl'
>;

/**
 * Ligne d’adhésion partagée entre les vues organisationnelles et plateforme.
 *
 * Les champs principaux viennent toujours du DTO organisationnel. Les
 * identités et détails d’organisation sont facultatifs, car seule la liste
 * plateforme les fournit déjà résolus.
 */
export type MembershipRow = OrganizationMembershipRow & Partial<ResolvedMembershipContext>;

/** États acceptés par les filtres et affichés dans la table. */
export const MEMBERSHIP_STATUSES = [
  'active',
  'suspended',
  'revoked',
] as const satisfies readonly MembershipRow['status'][];

/** État accepté par l’API des adhésions. */
export type MembershipStatusFilter = (typeof MEMBERSHIP_STATUSES)[number];

/** États modifiables sans révoquer définitivement l’adhésion. */
export type EditableMembershipStatus = Exclude<MembershipStatusFilter, 'revoked'>;

/**
 * Navigation et actions personnalisées fournies par la page appelante.
 *
 * Les callbacks d’URL sont facultatifs; sans URL, les références résolues
 * restent du texte. Les actions personnalisées permettent à la page d’ajouter
 * ses propres parcours, notamment une révocation avec motif et confirmation.
 */
export interface MembershipRowActions {
  /** Ouvre la fiche de l’utilisateur dans le contexte de navigation courant. */
  onViewUser?: (membership: MembershipRow) => void;
  /** Ouvre l’organisation de l’adhésion dans le contexte courant. */
  onViewOrganization?: (membership: MembershipRow) => void;
  /** Construit l’URL de l’utilisateur selon les routes de l’appelant. */
  getUserHref?: (userId: string, membership: MembershipRow) => string | undefined;
  /** Construit l’URL de l’organisation selon les routes de l’appelant. */
  getOrganizationHref?: (organizationId: string, membership: MembershipRow) => string | undefined;
  /** Actions localisées supplémentaires du menu standard de la ligne. */
  customActions?: CustomRowAction<MembershipRow>[];
}

/** Identifiant d’une colonne de la table des adhésions. */
export type MembershipColumnId = keyof MembershipRow | 'actions';

/**
 * Configuration des colonnes visibles de la table des adhésions.
 *
 * `createdAt` est disponible dans le sélecteur, mais masqué par défaut:
 * il représente la persistance du DTO et diffère de la date d’adhésion.
 */
export interface MembershipColumnConfig {
  /** Affiche l’identité de l’utilisateur membre. */
  showUser?: boolean;
  /** Affiche l’identité de l’organisation propriétaire. */
  showOrganization?: boolean;
  /** Affiche les rôles organisationnels effectifs. */
  showRoles?: boolean;
  /** Affiche l’état de l’adhésion. */
  showStatus?: boolean;
  /** Affiche la date d’adhésion. */
  showJoinedAt?: boolean;
  /** Affiche la date de révocation, si elle existe. */
  showRevokedAt?: boolean;
  /** Affiche l’utilisateur qui a révoqué l’adhésion. */
  showRevokedBy?: boolean;
  /** Affiche la date de création technique du DTO. */
  showCreatedAt?: boolean;
  /** Affiche le menu d’actions de la ligne. */
  showActions?: boolean;
}

/**
 * Options transmises à la fabrique de colonnes des adhésions.
 *
 * Le mode modifiable exige un callback de persistance afin qu’aucun contrôle
 * d’édition inerte ne soit affiché.
 */
export type MembershipColumnFactoryOptions =
  | {
      actions?: MembershipRowActions;
      columnConfig?: MembershipColumnConfig;
      variant?: 'simple';
      onUpdateStatus?: never;
    }
  | {
      actions?: MembershipRowActions;
      columnConfig?: MembershipColumnConfig;
      variant: 'editable';
      onUpdateStatus: (
        membership: MembershipRow,
        status: EditableMembershipStatus,
      ) => Promise<void>;
    };

/**
 * Filtres de table communs aux listes d’adhésions.
 *
 * La recherche de membre est disponible dans la liste d’audit plateforme.
 */
export type MembershipsTableQuery = Pick<
  OrganizationMembershipsControllerListQuery,
  'cursor' | 'limit' | 'status'
> & {
  /** Recherche plateforme sur le nom, l’e-mail ou l’identifiant du membre. */
  memberSearch?: PlatformOrganizationsControllerListMembershipsQuery['memberSearch'];
};

/** Props communes aux deux modes de la table. */
interface MembershipsTableBaseProps {
  /** Lignes de la page serveur courante. */
  data: MembershipRow[];
  /** Filtres serveur, limite et curseur opaque de la requête courante. */
  query: MembershipsTableQuery;
  /** Curseur de la page suivante, ou `null` à la fin de la liste. */
  nextCursor?: string | null;
  /** Indique le chargement ou l’actualisation de la requête courante. */
  isLoading?: boolean;
  /** Reçoit la query complète produite par un filtre ou la pagination. */
  onQueryChange: (query: MembershipsTableQuery) => void;
  /** Affiche la recherche distante par membre, réservée à l’audit plateforme. */
  searchable?: boolean;
  /** Navigation et actions de ligne gérées par l’appelant. */
  actions?: MembershipRowActions;
  /** Règles facultatives d’inclusion des colonnes. */
  columnConfig?: MembershipColumnConfig;
  /** Colonnes supplémentaires masquées au premier affichage. */
  hiddenColumns?: MembershipColumnId[];
  /** Navigation facultative au clic sur une ligne. */
  onRowClick?: (membership: MembershipRow) => void;
  /** Classe CSS additionnelle appliquée au tableau. */
  className?: string;
  /** Titre facultatif de l’état vide. */
  emptyTitle?: string;
  /** Description facultative de l’état vide. */
  emptyDescription?: string;
  /** Message facultatif et compact pour l’état vide. */
  emptyMessage?: string;
  /** Nombre de lignes squelettes affichées pendant le chargement. */
  skeletonRows?: number;
}

/**
 * Props de la table des adhésions.
 *
 * En mode `simple`, toutes les colonnes sont en lecture seule. Le mode
 * `editable` exige un callback explicite et permet de passer en ligne d’un
 * état actif à suspendu, sans modifier une adhésion révoquée. Le chargement,
 * les erreurs, les confirmations et la navigation restent gérés par l’appelant.
 */
export type MembershipsTableProps = MembershipsTableBaseProps &
  (
    | {
        /** Présentation en lecture seule, notamment pour l’audit plateforme. */
        variant?: 'simple';
        /** Les changements d’état sont interdits en mode lecture seule. */
        onUpdateStatus?: never;
      }
    | {
        /** Présentation organisationnelle avec modification d’état en ligne. */
        variant: 'editable';
        /** Persiste le passage de cette ligne entre actif et suspendu. */
        onUpdateStatus: (
          membership: MembershipRow,
          status: EditableMembershipStatus,
        ) => Promise<void>;
      }
  );
