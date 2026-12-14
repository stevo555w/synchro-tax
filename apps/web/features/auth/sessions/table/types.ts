/**
 * Contrats publics des composants de table d'administration des sessions.
 *
 * Dépend de :
 *   - `@workspace/contracts` pour le DTO OpenAPI `SessionResponseDto`
 *   - `@tanstack/react-table` via les colonnes utilisées par la table
 *
 * Ressource affichée : `user_sessions`, exclusivement dans le périmètre d'un
 * compte utilisateur.
 *
 * À respecter :
 *   - Ne jamais redéfinir les propriétés de session générées depuis OpenAPI.
 *   - Les champs calculés de recherche et de filtrage restent propres à l'UI.
 *   - Les actions sont consultatives; aucune session ne peut être modifiée
 *     depuis cette table d'administration.
 */

import type { PlatformUsersControllerListUserSessionsResponse } from '@workspace/contracts';

/** Une session telle que retournée par l'API d'administration. */
export type AdminUserSession = PlatformUsersControllerListUserSessionsResponse[number];

/** Familles d'appareils indicatives déduites du User-Agent. */
export type AdminUserSessionDeviceClass = 'desktop' | 'mobile' | 'tablet' | 'unknown';

/** États de session calculés à partir des champs du DTO OpenAPI. */
export type AdminUserSessionStatus = 'active' | 'expired' | 'revoked';

/**
 * Ligne enrichie pour le filtrage local de TanStack Table.
 *
 * Les propriétés ajoutées ne sont pas envoyées au serveur et ne modifient pas
 * le contrat DTO.
 */
export interface AdminUserSessionTableRow extends AdminUserSession {
  /** Texte consolidé pour rechercher UUID, IP et User-Agent en une seule saisie. */
  searchText: string;
  /** Famille d'appareil détectée à titre informatif depuis le User-Agent. */
  deviceClass: AdminUserSessionDeviceClass;
}

/**
 * Actions facultatives associées aux lignes de session.
 *
 * Les mutations de session ne font volontairement pas partie de cette
 * interface : cette vue est une consultation administrative en lecture seule.
 */
export interface AdminUserSessionRowActions {
  /** Ouvre la fiche de la session en respectant le périmètre du compte. */
  onViewDetails?: (session: AdminUserSession) => void;
}

/**
 * Sélection des colonnes disponibles dans la table.
 *
 * Toutes les colonnes de session sont affichées par défaut. Les colonnes
 * auxiliaires `searchText` et `deviceClass` ne sont jamais exposées dans le
 * sélecteur puisqu'elles ne servent qu'à la recherche et aux facettes.
 */
export interface AdminUserSessionColumnConfig {
  /** Inclure l'identifiant de session et sa date de création. */
  showSession?: boolean;
  /** Inclure la date de dernière activité. */
  showLastSeenAt?: boolean;
  /** Inclure l'adresse IP connue. */
  showIpAddress?: boolean;
  /** Inclure l'appareil, le navigateur et le système estimés. */
  showDevice?: boolean;
  /** Inclure la date d'expiration. */
  showExpiresAt?: boolean;
  /** Inclure l'état actif, expiré ou révoqué. */
  showStatus?: boolean;
  /** Inclure le menu d'actions lorsqu'une action est configurée. */
  showActions?: boolean;
}

/** Identifiants de colonnes visibles ou masquables de la table des sessions. */
export type AdminUserSessionColumnId =
  'id' | 'lastSeenAt' | 'ipAddress' | 'userAgent' | 'expiresAt' | 'status' | 'actions';

/** Contrat commun des propriétés de la table scoppée à un compte. */
export interface AdminUserSessionsTableProps {
  /** UUID du compte propriétaire; requis pour construire les routes de détail. */
  userId: string;
  /** Sessions déjà chargées pour le compte indiqué. */
  data: AdminUserSession[];
  /**
   * Horodatage courant utilisé pour le statut d'expiration.
   *
   * `null` pendant le rendu initial évite les différences de rendu serveur /
   * client; les lignes restent alors en état neutre jusqu'à l'hydratation.
   */
  now: number | null;
  /** Affiche les lignes de squelette pendant le chargement initial. */
  isLoading?: boolean;
  /** Actions consultatives personnalisées disponibles dans le menu de ligne. */
  actions?: AdminUserSessionRowActions;
  /** Colonnes initialement incluses ou exclues de la définition. */
  columnConfig?: AdminUserSessionColumnConfig;
  /** Colonnes masquées au chargement, mais activables dans le menu de colonnes. */
  hiddenColumns?: AdminUserSessionColumnId[];
  /** Callback facultatif appelé au clic sur une ligne. */
  onRowClick?: (session: AdminUserSession) => void;
  /** Classes CSS supplémentaires sur la table. */
  className?: string;
  /** Titre personnalisé de l'état sans résultat. */
  emptyTitle?: string;
  /** Description personnalisée de l'état sans résultat. */
  emptyDescription?: string;
  /** Message de remplacement de l'état sans résultat. */
  emptyMessage?: string;
  /** Nombre de lignes squelette pendant le chargement. */
  skeletonRows?: number;
}

/**
 * Construit les champs calculés de filtrage à partir du DTO.
 *
 * @param session Session fournie par l'API.
 * @param deviceClass Famille d'appareil calculée depuis le User-Agent.
 * @returns Ligne enrichie pour les recherches et facettes du tableau.
 */
export function toAdminUserSessionTableRow(
  session: AdminUserSession,
  deviceClass: AdminUserSessionDeviceClass,
): AdminUserSessionTableRow {
  return {
    ...session,
    searchText: [session.id, session.ipAddress, session.userAgent, session.deviceId]
      .filter((value): value is string => Boolean(value))
      .join(' '),
    deviceClass,
  };
}
