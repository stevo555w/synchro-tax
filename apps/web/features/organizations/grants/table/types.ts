/**
 * Contrats de la table réutilisable des grants d’accès organisationnels.
 *
 * Les listes plateforme et organisation utilisent les mêmes filtres et le
 * même DTO. Les références enrichies restent facultatives afin que chaque
 * appelant puisse les résoudre avec les permissions de son propre contexte.
 *
 * Dépend de :
 *   - `@workspace/contracts` pour les DTO et les paramètres des endpoints;
 *   - `components/tables/types` pour les actions normalisées des lignes.
 *
 * Utilisé par :
 *   - `columns.tsx` pour typer les colonnes et les références;
 *   - `table.tsx` pour les filtres, la pagination et les callbacks.
 */

import type {
  AccessGrantResponse,
  AccessGrantsControllerListQuery,
  PlatformMembershipResponse,
  PlatformOrganizationsControllerListGrantsQuery,
  RoleResponse,
} from '@workspace/contracts';

import type { CustomRowAction } from '@/components/tables/types';

/** États pris en charge par les grants d’accès. */
export const ORGANIZATION_GRANT_STATUSES = [
  'active',
  'revoked',
] as const satisfies readonly AccessGrantResponse['status'][];

/** État utilisable dans un filtre de grants. */
export type OrganizationGrantStatus = (typeof ORGANIZATION_GRANT_STATUSES)[number];

/** Références de l’adhésion résolues par l’appelant ou par la vue plateforme. */
export type OrganizationGrantMembershipReference = Pick<
  PlatformMembershipResponse,
  'userId' | 'userFullName' | 'userEmail' | 'userAvatarUrl'
> & {
  /** URL calculée par la page pour ouvrir la fiche utilisateur dans son scope. */
  href?: string;
};

/** Champs descriptifs utiles à l’affichage d’un rôle attribué. */
export type OrganizationGrantRoleReference = Pick<
  RoleResponse,
  'id' | 'code' | 'label' | 'scopeKind' | 'isSystem'
> & {
  /** URL calculée par la page si elle possède une route de détail adaptée. */
  href?: string;
};

/** Identité facultative d’un utilisateur associé à l’audit du grant. */
export interface OrganizationGrantActorReference {
  /** Nom lisible renvoyé ou résolu par l’appelant. */
  fullName?: string | null;
  /** Adresse électronique de l’utilisateur, si elle est accessible. */
  email?: string | null;
  /** URL de l’avatar, si elle est accessible. */
  avatarUrl?: string | null;
  /** URL de détail adaptée au contexte de navigation de l’appelant. */
  href?: string;
}

/**
 * Ligne d’un grant, enrichissable sans modifier le contrat de réponse API.
 *
 * Le serveur fournit les identifiants et les métadonnées d’audit. Les
 * informations de membre, de rôle et d’acteurs peuvent être résolues par
 * une vue plateforme ou transmises par une vue organisationnelle.
 */
export type OrganizationGrantRow = AccessGrantResponse & {
  /** Identité de l’utilisateur rattaché à l’adhésion du grant. */
  membership?: OrganizationGrantMembershipReference;
  /** Libellé et code du rôle associé au grant. */
  role?: OrganizationGrantRoleReference;
  /** Identité enrichie de l’auteur de l’attribution. */
  grantedByUser?: OrganizationGrantActorReference | null;
  /** Identité enrichie de l’auteur de la révocation. */
  revokedByUser?: OrganizationGrantActorReference | null;
};

/**
 * Filtres des listes plateforme et organisation.
 *
 * L’intersection conserve les filtres partagés; `memberSearch` n’est utilisé
 * que par l’endpoint de lecture plateforme.
 */
export type OrganizationGrantsTableQuery = Pick<
  AccessGrantsControllerListQuery & PlatformOrganizationsControllerListGrantsQuery,
  'cursor' | 'limit' | 'membershipId' | 'memberSearch' | 'roleId' | 'status'
>;

/** Actions de navigation et de révocation fournies par la page appelante. */
export interface OrganizationGrantTableActions {
  /** Ouvre la fiche détaillée du grant dans le contexte de navigation courant. */
  onViewDetails?: (grant: OrganizationGrantRow) => void;
  /** Révoque un grant actif après confirmation gérée par l’appelant. */
  onRevoke?: (grant: OrganizationGrantRow) => void;
  /** Actions supplémentaires localisées et gérées par l’appelant. */
  customActions?: CustomRowAction<OrganizationGrantRow>[];
}

/** Options transmises de la table à la fabrique de colonnes. */
export interface OrganizationGrantColumnFactoryOptions {
  /** Contexte d’accès qui détermine quelles références la table peut résoudre. */
  scope: 'platform' | 'organization';
  /** Actions de ligne fournies par la page appelante. */
  actions?: OrganizationGrantTableActions;
}

/** Props communes aux vues plateforme et organisationnelle. */
interface OrganizationGrantsTableBaseProps {
  /** Lignes de la page serveur courante. */
  data: OrganizationGrantRow[];
  /** Filtres, taille de page et curseur actuellement appliqués. */
  query: OrganizationGrantsTableQuery;
  /** Curseur opaque de la page suivante, ou `null` en fin de liste. */
  nextCursor: string | null;
  /** Indique le chargement ou l’actualisation de la page. */
  isLoading: boolean;
  /** Transmet à la page une nouvelle query complète. */
  onQueryChange: (query: OrganizationGrantsTableQuery) => void;
  /** Ouvre le détail du grant au clic sur une ligne. */
  onRowClick?: (grant: OrganizationGrantRow) => void;
  /** Classes CSS additionnelles du tableau. */
  className?: string;
  /** Titre facultatif de l’état vide. */
  emptyTitle?: string;
  /** Description facultative de l’état vide. */
  emptyDescription?: string;
  /** Nombre de lignes squelettes affichées pendant le chargement. */
  skeletonRows?: number;
}

/**
 * Props de la table de grants.
 *
 * La vue plateforme est strictement en lecture seule. La vue organisationnelle
 * peut exposer la création et la révocation, mais ces callbacks restent la
 * responsabilité de la page qui dispose du contexte `members.manage`.
 */
export type OrganizationGrantsTableProps =
  | (OrganizationGrantsTableBaseProps & {
      /** Vue d’audit plateforme, sans action de révocation. */
      scope: 'platform';
      /** La plateforme peut consulter les détails, mais pas modifier un grant. */
      actions?: Pick<OrganizationGrantTableActions, 'onViewDetails'>;
    })
  | (OrganizationGrantsTableBaseProps & {
      /** Vue organisationnelle, seule autorisée à proposer la révocation. */
      scope: 'organization';
      /** Actions incluant éventuellement la révocation org-scoped. */
      actions?: OrganizationGrantTableActions;
    });
