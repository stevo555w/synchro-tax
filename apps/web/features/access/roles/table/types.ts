/**
 * Rôle : Définit les filtres, les lignes paginées et les propriétés de la
 * table du catalogue des rôles.
 *
 * Les types de liste et de réponse sont dérivés de la façade API; aucune
 * structure OpenAPI n’est recopiée localement.
 *
 * Dépend de :
 *   - `listRoles` pour les filtres et les lignes paginées.
 *
 * Utilisé par :
 *   - `roles/table/table.tsx` pour construire et paginer la requête;
 *   - `roles/table/columns.tsx` pour typer les colonnes et leurs actions.
 */

import type { RoleResponse } from '@workspace/contracts';
import type { listRoles, updateRole } from '../api';

/**
 * Paramètres de liste acceptés par la table.
 *
 * Inclut la recherche, la portée, l’organisation, la nature du rôle et les
 * paramètres de pagination par curseur.
 */
export type RolesTableQuery = NonNullable<Parameters<typeof listRoles>[0]>;

/**
 * Type d’un rôle issu d’une page du catalogue.
 *
 * Les propriétés comprennent les métadonnées affichées et les indicateurs
 * qui déterminent si le libellé peut être modifié.
 */
export type RoleTableRow = RoleResponse;

/** Une page de rôles conforme à la réponse de liste du backend. */
export type RolesTablePage = Awaited<ReturnType<typeof listRoles>>;

/**
 * Données et callbacks contrôlés par la page qui orchestre la ressource.
 */
export interface RolesTableProps {
  /** Classes additionnelles du tableau. */
  className?: string;
  /** Rôles de la page courante. */
  data: RolesTablePage['items'];
  /** Filtres et curseur de la requête courante. */
  query: RolesTableQuery;
  /** Curseur serveur de la page suivante, s’il existe. */
  nextCursor: RolesTablePage['nextCursor'];
  /** Indique que la query est en chargement ou en rafraîchissement. */
  isLoading: boolean;
  /** Autorise les actions de gestion permises dans le contexte courant. */
  canManage: boolean;
  /** Indique que la table ne contient que les rôles d’une organisation. */
  isOrganizationContext?: boolean;
  /** Affiche le filtre système/personnalisé du catalogue. */
  showSystemFilter?: boolean;
  /** Transmet à la page une nouvelle query complète. */
  onQueryChange: (query: RolesTableQuery) => void;
  /** Ouvre le formulaire de création dans l’overlay de la table. */
  /** Enregistre le libellé modifié d’un rôle système ou personnalisé. */
  onUpdateRole: (row: RoleTableRow, body: Parameters<typeof updateRole>[1]) => Promise<void>;
  /** Ouvre le détail du rôle dans l’overlay partagé. */
  onViewDetails: (row: RoleTableRow) => void;
  /** Ouvre le formulaire de modification du libellé du rôle. */
  onEdit: (row: RoleTableRow) => void;
  /** Demande confirmation avant de supprimer un rôle personnalisé. */
  onDelete: (row: RoleTableRow) => void;
  /** Ouvre la table relationnelle des permissions du rôle. */
  onViewPermissions: (row: RoleTableRow) => void;
}
