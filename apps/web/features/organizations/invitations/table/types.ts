/**
 * Contrats de la table d’audit des invitations.
 *
 * La table reste en lecture seule et ne reçoit ni secret d’invitation ni
 * callback d’acceptation ou de révocation.
 *
 * @module organizations/invitations/table/types
 */

import type {
  PlatformInvitationResponse,
  PlatformOrganizationsControllerListInvitationsQuery,
} from '@workspace/contracts';

/** Ligne d’audit d’une invitation sans secret de jeton. */
export type PlatformOrganizationInvitation = PlatformInvitationResponse;

/** Props de la table d’audit des invitations. */
export interface InvitationsTableProps {
  /** Lignes de la page serveur courante. */
  data: PlatformOrganizationInvitation[];
  /** Filtres et pagination transmis à l’API. */
  query: PlatformOrganizationsControllerListInvitationsQuery;
  /** Curseur de la page suivante, ou `null` si la liste est terminée. */
  nextCursor?: string | null;
  /** Indique le chargement ou l’actualisation de la liste. */
  isLoading?: boolean;
  /** Transmet à la page les filtres et le curseur à charger. */
  onQueryChange: (query: PlatformOrganizationsControllerListInvitationsQuery) => void;
  /** Ouvre le détail de la ligne sélectionnée. */
  onRowClick?: (invitation: PlatformOrganizationInvitation) => void;
  /** Titre traduit pour une liste vide. */
  emptyTitle?: string;
  /** Description traduite pour une liste vide. */
  emptyDescription?: string;
  /** Message compact traduit pour une liste vide. */
  emptyMessage?: string;
  /** Nombre de lignes squelettes affichées au chargement. */
  skeletonRows?: number;
}
