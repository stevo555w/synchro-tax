/**
 * Rôle : **Contrats TypeScript des tables de Permissions**. Définit les
 * paramètres, les lignes et les propriétés du tableau de catalogue, ainsi
 * que les lignes et callbacks de la table relationnelle des permissions
 * associées à un rôle.
 *
 * Les contrats de requête et de réponse sont dérivés de la façade API; leur
 * source demeure la description OpenAPI partagée.
 *
 * Dépend de :
 *   - `listPermissions` pour les filtres et les lignes paginées du catalogue;
 *   - `listPermissionCatalog` pour les lignes complètes de la table
 *     relationnelle sans pagination.
 *
 * Utilisé par :
 *   - `permissions/table/table.tsx` pour les deux tables, leurs états,
 *     filtres, curseurs et brouillons;
 *   - `permissions/table/columns.tsx` pour typer les colonnes du catalogue
 *     et les colonnes relationnelles.
 */

import type { PermissionResponse } from '@workspace/contracts';
import type { listPermissionCatalog, listPermissions, updatePermission } from '../api';

/**
 * Paramètres de liste acceptés par la table.
 *
 * Comprend les filtres de portée et de recherche ainsi que la taille de page
 * et le curseur opaque de navigation.
 */
export type PermissionsTableQuery = NonNullable<Parameters<typeof listPermissions>[0]>;

/**
 * Type d’une permission issue d’une page de catalogue.
 *
 * Comprend notamment le code immuable, la portée et la description modifiable.
 */
export type PermissionTableRow = PermissionResponse;

/** Une page du catalogue conforme à la réponse de liste du backend. */
export type PermissionsTablePage = Awaited<ReturnType<typeof listPermissions>>;

/**
 * Données et callbacks contrôlés par la page qui orchestre le catalogue.
 */
export interface PermissionsTableProps {
  /** Classes additionnelles du tableau. */
  className?: string;
  /** Permissions de la page courante. */
  data: PermissionsTablePage['items'];
  /** Filtres et curseur de la requête courante. */
  query: PermissionsTableQuery;
  /** Curseur serveur de la page suivante, s’il existe. */
  nextCursor: PermissionsTablePage['nextCursor'];
  /** Indique que la query est en chargement ou en rafraîchissement. */
  isLoading: boolean;
  /** Transmet à la page une nouvelle query complète. */
  onQueryChange: (query: PermissionsTableQuery) => void;
  /** Ouvre le formulaire de création dans l’overlay de la table. */
  /** Enregistre la description modifiée d’une permission. */
  onUpdatePermission: (
    row: PermissionTableRow,
    body: Parameters<typeof updatePermission>[1],
  ) => Promise<void>;
  /** Ouvre le détail de la permission dans l’overlay partagé. */
  onViewDetails: (row: PermissionTableRow) => void;
  /** Ouvre le formulaire de modification de la description. */
  onEdit: (row: PermissionTableRow) => void;
  /** Demande confirmation avant de supprimer la permission. */
  onDelete: (row: PermissionTableRow) => void;
}

/**
 * Ligne affichée pour une permission déjà associée au rôle.
 *
 * Les champs de la permission de catalogue sont conservés sans
 * transformation. `scopeKind` ajoute l’état `unknown` pour les codes
 * associés qui ne sont plus présents dans le catalogue. La table garde ces
 * associations visibles afin que le remplacement atomique de la liste
 * complète ne les supprime pas sans action explicite.
 *
 * `searchText` réunit le code et la description lisibles dans une valeur unique
 * consommée par la recherche intégrée à `DataTable`.
 *
 * @property code Code métier intégral de permission, jamais un UUID.
 * @property description Description du catalogue ou texte explicatif local
 *   pour une permission inconnue.
 * @property scopeKind Portée API (`organization` ou `platform`) ou `unknown`
 *   lorsqu’une permission associée ne figure plus dans le catalogue.
 * @property searchText Texte dérivé pour rechercher le code ou la description.
 */
export type RolePermissionTableRow = Omit<
  Awaited<ReturnType<typeof listPermissionCatalog>>[number],
  'scopeKind'
> & {
  /**
   * Portée du contrat serveur, ou `unknown` pour préserver une association
   * dont la permission n’est plus répertoriée par le catalogue.
   */
  scopeKind: Awaited<ReturnType<typeof listPermissionCatalog>>[number]['scopeKind'] | 'unknown';
  /** Code et description concaténés pour la recherche locale de la table. */
  searchText: string;
};

/** Entrée du catalogue complet utilisée pour le sélecteur d’ajout. */
export type RolePermissionCatalogEntry = Awaited<ReturnType<typeof listPermissionCatalog>>[number];

/**
 * Données et callbacks de la table relationnelle des permissions d’un rôle.
 *
 * La page imbriquée charge le rôle, son catalogue, ses associations et la
 * mutation de remplacement. La table ne déclenche aucune query ni mutation;
 * elle conserve l’état local de recherche et pagination, et contrôle la
 * sélection native des lignes pour synchroniser les actions groupées.
 */
export interface RolePermissionsTableProps {
  /** Associations complètes à afficher, y compris les codes inconnus. */
  data: RolePermissionTableRow[];
  /** Catalogue complet des permissions disponibles pour l’ajout. */
  catalog: RolePermissionCatalogEntry[];
  /** Autorise les actions d’ajout et de retrait sur les permissions du rôle. */
  canEdit: boolean;
  /** Indique un rafraîchissement des associations ou du catalogue. */
  isLoading: boolean;
  /** Indique qu’un remplacement atomique est en cours. */
  isSaving: boolean;
  /** Erreur du dernier remplacement, rendue dans le dialogue actif. */
  mutationError: Error | null;
  /** Remplace atomiquement les codes du rôle avec la liste complète fournie. */
  onSetPermissions: (permissionCodes: string[]) => Promise<void>;
}
/**
 * Enregistre la nouvelle description d’une ligne de permission.
 *
 * @param row Ligne typée par la réponse de liste du service permissions.
 * @param body Corps de mise à jour limité aux propriétés permises par le
 *   contrat partagé.
 * @returns Une promesse résolue après l’enregistrement réussi.
 */
export type UpdatePermissionRow = (
  row: PermissionTableRow,
  body: Parameters<typeof updatePermission>[1],
) => Promise<void>;

/**
 * Dépendances requises pour construire les colonnes.
 *
 * @property onUpdatePermission Persiste la description après validation
 *   de l’éditeur de cellule.
 */
export interface PermissionsColumnsOptions {
  /** Persiste les changements autorisés de description. */
  onUpdatePermission: UpdatePermissionRow;
  /** Ouvre la fiche détaillée de la permission. */
  onViewDetails: (row: PermissionTableRow) => void;
  /** Ouvre le formulaire d’édition de la permission. */
  onEdit: (row: PermissionTableRow) => void;
  /** Demande confirmation avant de supprimer la permission. */
  onDelete: (row: PermissionTableRow) => void;
}
