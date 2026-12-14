/**
 * Contrats de la table d’audit des vérifications.
 *
 * Les contrôles sont consultables uniquement. La page conserve les données
 * réseau et délègue à cette table les filtres et la pagination.
 *
 * @module organizations/verifications/table/types
 */

import type {
  PlatformOrganizationsControllerListVerificationsQuery,
  PlatformVerificationResponse,
} from '@workspace/contracts';

/** Ligne d’audit d’une vérification. */
export type PlatformOrganizationVerification = PlatformVerificationResponse;

/** Props de la table d’audit des vérifications. */
export interface VerificationsTableProps {
  /** Lignes de la page serveur courante. */
  data: PlatformOrganizationVerification[];
  /** Filtres et pagination transmis à l’API. */
  query: PlatformOrganizationsControllerListVerificationsQuery;
  /** Curseur de la page suivante, ou `null` si la liste est terminée. */
  nextCursor?: string | null;
  /** Indique le chargement ou l’actualisation de la liste. */
  isLoading?: boolean;
  /** Transmet à la page les filtres et le curseur à charger. */
  onQueryChange: (query: PlatformOrganizationsControllerListVerificationsQuery) => void;
  /** Ouvre le détail de la ligne sélectionnée. */
  onRowClick?: (verification: PlatformOrganizationVerification) => void;
  /** Titre traduit pour une liste vide. */
  emptyTitle?: string;
  /** Description traduite pour une liste vide. */
  emptyDescription?: string;
  /** Message compact traduit pour une liste vide. */
  emptyMessage?: string;
  /** Nombre de lignes squelettes affichées au chargement. */
  skeletonRows?: number;
}
