/**
 * Contrats de la table d’audit des identifiants officiels.
 *
 * Les filtres sont ceux de l’API plateforme. La page conserve le chargement
 * et transmet ici les lignes et les changements de query.
 *
 * @module organizations/identifiers/table/types
 */

import type {
  PlatformIdentifierResponse,
  PlatformOrganizationsControllerListIdentifiersQuery,
} from '@workspace/contracts';

/** Ligne d’audit d’un identifiant officiel. */
export type PlatformOrganizationIdentifier = PlatformIdentifierResponse;

/** État accepté par le filtre serveur du résultat de vérification. */
export type IdentifierVerificationFilter = 'pending' | 'verified' | 'failed' | 'unavailable';

/** Props de la table d’audit des identifiants officiels. */
export interface IdentifiersTableProps {
  /** Lignes de la page serveur courante. */
  data: PlatformOrganizationIdentifier[];
  /** Filtres et pagination transmis à l’API. */
  query: PlatformOrganizationsControllerListIdentifiersQuery;
  /** Curseur de la page suivante, ou `null` si la liste est terminée. */
  nextCursor?: string | null;
  /** Indique le chargement ou l’actualisation de la liste. */
  isLoading?: boolean;
  /** Transmet à la page les filtres et le curseur à charger. */
  onQueryChange: (query: PlatformOrganizationsControllerListIdentifiersQuery) => void;
  /** Ouvre le détail de la ligne sélectionnée. */
  onRowClick?: (identifier: PlatformOrganizationIdentifier) => void;
  /** Titre traduit pour une liste vide. */
  emptyTitle?: string;
  /** Description traduite pour une liste vide. */
  emptyDescription?: string;
  /** Message compact traduit pour une liste vide. */
  emptyMessage?: string;
  /** Nombre de lignes squelettes affichées au chargement. */
  skeletonRows?: number;
}
