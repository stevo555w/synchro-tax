/**
 * Contrats prop-driven du tableau d'administration des types de produits.
 *
 * Le tableau reçoit les lignes déjà chargées par la page Marketplace, puis
 * applique recherche, filtres, tri et pagination localement. Il ne possède
 * ni requêtes ni mutations. Les callbacks de détails et d'édition restent
 * ainsi alignés sur le routeur d'overlay du parent.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`ProductTypeResponse`);
 *   - `@tanstack/react-table` (identifiants de colonnes);
 *   - `./columns` (colonnes et visibilité initiale);
 *   - `./table` (composant `<ProductTypesTable>`).
 *
 * Utilisé par :
 *   - `./columns.tsx`;
 *   - `./table.tsx`;
 *   - `../list.tsx`.
 */

import type { ProductTypeResponse } from '@workspace/contracts';
import type { DataTableProps } from '@/components/tables/types';

/**
 * Identifiants utilisables pour personnaliser la visibilité des colonnes.
 *
 * @remarks Inclut les propriétés métier de `ProductTypeResponse` et la
 * colonne dédiée aux actions de ligne.
 */
export type ProductTypeColumnId = keyof ProductTypeResponse | 'actions';

/**
 * Props génériques de `DataTable` acceptées par la ressource.
 *
 * @remarks Inclut notamment `onRowClick`, la sélection, les états vides,
 * les contrôles de recherche/facettes et toutes les options de pagination.
 * Les colonnes, l'identifiant de ligne, la visibilité initiale, les actions
 * de ligne et les options de glisser-déposer restent gérés par la ressource.
 */
export type ProductTypesDataTableOptions = Omit<
  DataTableProps<ProductTypeResponse, unknown>,
  | 'columns'
  | 'data'
  | 'getRowId'
  | 'initialColumnVisibility'
  | 'rowActions'
  | 'searchColumn'
  | 'enableDragAndDrop'
  | 'dragIdKey'
  | 'onReorder'
>;

/**
 * Actions de navigation fournies par la page qui héberge le tableau.
 *
 * @remarks Le tableau ne connaît ni le routeur ni les overlays; la page
 * traduit les codes stables reçus ici en navigation.
 */
export interface ProductTypeTableActions {
  /** Ouvre la fiche overlay du type identifié par son code stable. */
  onViewDetails: (code: string) => void;
  /** Ouvre le formulaire overlay d'édition du type identifié par son code. */
  onEdit: (code: string) => void;
  /** Ouvre la gestion des attributs associés au type. */
  onManageAttributes: (code: string) => void;
}

/**
 * Propriétés du tableau des types de produits.
 *
 * @remarks Les lignes doivent inclure les types actifs et désactivés. La
 * recherche, les facettes, le tri et la pagination sont gérés par `DataTable`
 * dans ce composant; aucune recherche de page n'est transmise à cette vue.
 */
export interface ProductTypesTableProps extends ProductTypesDataTableOptions {
  /** Ensemble des types globaux actifs et désactivés à afficher. */
  data: ProductTypeResponse[];
  /** Navigation vers la fiche et le formulaire d'édition. */
  actions: ProductTypeTableActions;
  /** Colonnes à masquer dès le premier rendu. */
  hiddenColumns?: readonly ProductTypeColumnId[];
}
