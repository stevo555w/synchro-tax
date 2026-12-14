/**
 * Rôle : Définit les paramètres de liste, les lignes enrichies et les
 * propriétés de la table d’historique des attributions plateforme.
 *
 * Les contrats de requête et de réponse sont dérivés de la façade API. Les
 * métadonnées d’utilisateur et de rôle proviennent de la réponse enrichie
 * du point de liste.
 *
 * Dépend de :
 *   - `listGrants` pour les filtres et les lignes paginées.
 *
 * Utilisé par :
 *   - `grants/table/table.tsx` pour l’état de recherche et les curseurs;
 *   - `grants/table/columns.tsx` pour typer les colonnes d’audit.
 */

import type { PlatformRoleAssignmentListItemResponse } from '@workspace/contracts';
import type { listGrants } from '../api';

/**
 * Paramètres de liste acceptés par la table.
 *
 * Inclut la recherche, les filtres d’utilisateur, de rôle et d’état, ainsi
 * que la taille de page et le curseur opaque.
 */
export type GrantsTableQuery = NonNullable<Parameters<typeof listGrants>[0]>;

/**
 * Type d’une attribution issue d’une page d’historique.
 *
 * La ligne contient les identifiants persistés et les noms descriptifs
 * résolus par le serveur pour l’affichage.
 */
export type GrantTableRow = PlatformRoleAssignmentListItemResponse;

/** Une page d’attributions conforme à la réponse de liste du backend. */
export type GrantsTablePage = Awaited<ReturnType<typeof listGrants>>;

/**
 * Données et callbacks contrôlés par la page qui orchestre l’historique.
 */
export interface GrantsTableProps {
  /** Classes additionnelles du tableau. */
  className?: string;
  /** Attributions de la page courante. */
  data: GrantsTablePage['items'];
  /** Filtres et curseur de la requête courante. */
  query: GrantsTableQuery;
  /** Curseur serveur de la page suivante, s’il existe. */
  nextCursor: GrantsTablePage['nextCursor'];
  /** Indique que la query est en chargement ou en rafraîchissement. */
  isLoading: boolean;
  /** Transmet à la page une nouvelle query complète. */
  onQueryChange: (query: GrantsTableQuery) => void;
  /** Ouvre le formulaire de création dans l’overlay de la table. */
  /** Ouvre le détail de l’attribution dans l’overlay partagé. */
  onViewDetails: (row: GrantTableRow) => void;
  /** Ouvre le formulaire de révocation d’une attribution encore active. */
  onRevoke: (row: GrantTableRow) => void;
}
