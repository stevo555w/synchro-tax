/**
 * @module tables/types
 * @description Contrats publics des composants, filtres, actions et options du tableau partagé.
 */

import type { Column, ColumnDef, RowData, RowSelectionState, Table } from '@tanstack/react-table';
import type { IconSvgElement } from '@hugeicons/react';
import type React from 'react';

/** Forme visuelle d’une cellule pendant le chargement du tableau. */
export type DataTableSkeletonKind =
  'text' | 'avatar' | 'avatarText' | 'badge' | 'badgeList' | 'code' | 'date' | 'actions';

declare module '@tanstack/react-table' {
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Variante de squelette adaptée au contenu normal de la colonne. */
    skeletonKind?: DataTableSkeletonKind;
  }
}

/**
 * État de navigation des pages déjà consultées pour un même ensemble de filtres.
 */
export interface CursorState {
  /** Filtres sans curseur; invalide l’historique quand ils changent. */
  filterKey: string;
  /** Index de page affiché, à partir de zéro. */
  pageIndex: number;
  /** Curseur opaque permettant de recharger chaque page visitée. */
  cursors: Array<string | undefined>;
}

/**
 * Option affichée dans un filtre à facettes.
 */
export interface FacetedFilterOption {
  /** Libellé affiché */
  label: string;
  /** Valeur de filtrage */
  value: string;
  /** Icône sémantique obligatoire affichée dans toutes les facettes. */
  icon: IconSvgElement;
  /** Image représentative facultative, affichée avant l’icône de repli. */
  imageUrl?: string;
  /** Classes du conteneur de l’image, par exemple `rounded-full` pour un pays. */
  imageClassName?: string;
  /** Ajustement de l’image dans son conteneur. */
  imageFit?: 'contain' | 'cover';
  /** Image de repli lorsque l’image représentative échoue à charger. */
  fallbackImageUrl?: string;
  /** Images de repli essayées dans l’ordre lorsque plusieurs ressources sont liées. */
  fallbackImageUrls?: string[];
  /** Couleur optionnelle du badge de libellé dans la liste des options. */
  badgeClassName?: string;
  /** Couleur optionnelle de l'icône dans la liste des options. */
  iconClassName?: string;
}

/**
 * Configuration d'un filtre à facettes associé à une colonne.
 */
export interface FacetedFilterConfig {
  /** Identifiant de la colonne cible */
  columnId: string;
  /** Titre du filtre */
  title: string;
  /** Liste des options */
  options: FacetedFilterOption[];
  /** Indique que les options sont chargées ou actualisées à distance. */
  isLoading?: boolean;
  /** Mode sélection unique (radio) au lieu de multi-sélection (checkbox) */
  singleSelect?: boolean;
}

/**
 * Propriétés de `DataTableToolbar`.
 *
 * @template TData Type des objets de ligne.
 */
export interface DataTableToolbarProps<TData> {
  /** Instance de la table TanStack */
  table: Table<TData>;
  /** Colonne utilisée pour la recherche textuelle. À configurer par la feature. */
  searchColumn?: string;
  /** Affiche ou masque le champ de recherche. Défaut : `true`. */
  showSearch?: boolean;
  /** Placeholder du champ de recherche */
  searchPlaceholder?: string;
  /** Filtres facettés à afficher */
  facetedFilters?: FacetedFilterConfig[];
  /** Texte du bouton d'ajout */
  addButtonText?: string;
  /** Action du bouton d'ajout */
  onAddClick?: () => void;
  /** Actions supplémentaires (éléments React) */
  extraActions?: React.ReactNode;

  // ── Mode recherche externe  ──────────────────────
  /** Valeur contrôlée de la recherche (pour mode distant) */
  searchValue?: string;
  /** Callback lorsque la valeur de recherche change */
  onSearchChange?: (value: string) => void;
  /** Callback lors de l’appui sur une touche (ex: Enter pour déclencher la recherche) */
  onSearchKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  /** Désactive la recherche locale via TanStack Table (obligatoire en mode distant) */
  disableLocalSearch?: boolean;

  // ── Mode filtres externes (optionnel) ───────────────────────
  /** État courant des filtres (pour refléter l’état externe) */
  externalFilters?: Record<string, string[]>;
  /** Callback lorsque les filtres changent */
  onFiltersChange?: (filters: Record<string, string[]>) => void;
  /** Désactive les filtres locaux via TanStack Table */
  disableLocalFilters?: boolean;

  /** Callback pour réinitialiser les filtres (prioritaire sur table.resetColumnFilters) */
  onResetFilters?: () => void;
}

/**
 * Propriétés de `DataTableViewOptions`.
 *
 * @template TData Type des objets de ligne.
 */
export interface DataTableViewOptionsProps<TData> {
  /** Instance de la table */
  table: Table<TData>;
}

/**
 * Propriétés de `DataTablePagination`; l'instance TanStack est absente en mode distant.
 *
 * @template TData Type des objets de ligne.
 */
export interface DataTablePaginationProps<TData> {
  /** Instance de la table TanStack (mode local) */
  table?: Table<TData>;
  /** Mode distant : pagination avec total de pages ou navigation par curseur. */
  paginationMode?: 'pages' | 'cursor';
  /** Options de tailles de page */
  pageSizeOptions?: number[];

  /** Nombre total de pages (requis en mode distant `pages`). */
  pageCount?: number;
  /** Index de la page courante (0‑based) */
  pageIndex?: number;
  /** Nombre de lignes par page */
  pageSize?: number;
  /** Nombre total d’enregistrements */
  totalRows?: number;
  /** Indique si un curseur suivant existe, en mode `cursor`. */
  hasNextPage?: boolean;
  /** Désactive les contrôles pendant le chargement d’une page distante. */
  paginationLoading?: boolean;
  /** Libellé personnalisé du sélecteur de taille. */
  pageSizeLabel?: string;
  /** Libellé personnalisé de la page courante. */
  pageLabel?: string;
  /** Callback changement de page */
  onPageChange?: (pageIndex: number) => void;
  /** Callback changement de taille de page */
  onPageSizeChange?: (size: number) => void;
}

/**
 * Propriétés de `DataTableColumnHeader`.
 *
 * @template TData Type des objets de ligne.
 * @template TValue Type de la valeur de la colonne.
 */
export interface DataTableColumnHeaderProps<TData, TValue> {
  /** Colonne concernée */
  column: Column<TData, TValue>;
  /** Titre affiché */
  title: string;
  /** Icône */
  icon?: IconSvgElement;
  /** Classes CSS additionnelles */
  className?: string;
}

/**
 * Propriétés de `DataTableFacetedFilter`.
 *
 * @template TData Type des objets de ligne.
 * @template TValue Type de la valeur de la colonne.
 */
export interface DataTableFacetedFilterProps<TData, TValue> {
  /** Colonne concernée (optionnelle) */
  column?: Column<TData, TValue>;
  /** Titre du filtre */
  title?: string;
  /** Options disponibles */
  options: FacetedFilterOption[];
  /** Indique que les options sont chargées ou actualisées à distance. */
  isLoading?: boolean;
  /** Callback appelé avec la liste des valeurs sélectionnées (mode distant) */
  onFacetChange?: (values: string[]) => void;
  /** Valeurs sélectionnées contrôlées (mode distant) */
  selectedValues?: string[];
  /** Mode sélection unique (radio) au lieu de multi-sélection */
  singleSelect?: boolean;
}

/**
 * Action personnalisable de ligne, éventuellement composée d'un sous-menu.
 *
 * @template TData Type des objets de ligne.
 */
export interface CustomRowAction<TData> {
  /** Libellé de l'action affiché dans le menu. */
  label: string;
  /** Désactive l'action tout en la laissant visible dans le menu, par exemple pour une ressource immuable. */
  disabled?: boolean;
  /** Classes CSS additionnelles pour l'élément du menu. */
  className?: string;
  /** Icône ou contenu React affiché avant le libellé. */
  icon?: React.ReactNode;
  /** Callback exécuté avec la ligne, ignoré si un sous-menu est défini. */
  onClick?: (row: TData) => void;
  /** Sous‑menu imbriqué (ex: formats d’export). Si présent, `onClick` est ignoré. */
  submenu?: CustomRowAction<TData>[];
}

/**
 * Configuration des actions intégrées et personnalisées d'une ligne.
 *
 * @template TData Type des objets de ligne.
 */
export interface RowActionsConfig<TData> {
  /** Action d'édition */
  onEdit?: (row: TData) => void;
  /** Détermine si l'action d'édition est disponible pour cette ligne. */
  canEdit?: (row: TData) => boolean;
  /** Action de suppression */
  onDelete?: (row: TData) => void;
  /** Détermine si l'action de suppression est disponible pour cette ligne. */
  canDelete?: (row: TData) => boolean;
  /** Action de duplication */
  onDuplicate?: (row: TData) => void;
  /** Actions personnalisées supplémentaires */
  customActions?: CustomRowAction<TData>[];
}

/**
 * Propriétés de `DataTableRowActions`.
 *
 * @template TData Type des objets de ligne.
 */
export interface DataTableRowActionsProps<TData> {
  /** Ligne concernée */
  row: TData;
  /** Configuration des actions */
  actions?: RowActionsConfig<TData>;
}

/**
 * Propriétés du composant principal `DataTable`. Les options de la
 * barre d'outils, de la pagination et de l'état vide sont réutilisées depuis
 * leurs contrats respectifs.
 *
 * @template TData Type des objets de ligne.
 * @template TValue Type des valeurs des colonnes.
 */
export interface DataTableProps<TData, TValue>
  // Props de la barre d'outils (recherche, facettes, bouton d'ajout, actions)
  extends
    Pick<
      DataTableToolbarProps<TData>,
      | 'searchColumn'
      | 'showSearch'
      | 'searchPlaceholder'
      | 'facetedFilters'
      | 'addButtonText'
      | 'onAddClick'
      | 'extraActions'
      | 'searchValue'
      | 'onSearchChange'
      | 'onSearchKeyDown'
      | 'disableLocalSearch'
      | 'externalFilters'
      | 'onFiltersChange'
      | 'disableLocalFilters'
      | 'onResetFilters'
    >,
    // Props de la pagination (options, mode distant)
    Pick<
      DataTablePaginationProps<TData>,
      | 'pageSizeOptions'
      | 'paginationMode'
      | 'pageCount'
      | 'pageIndex'
      | 'pageSize'
      | 'totalRows'
      | 'hasNextPage'
      | 'paginationLoading'
      | 'pageSizeLabel'
      | 'pageLabel'
      | 'onPageChange'
      | 'onPageSizeChange'
    >,
    // Props de l'état vide (icône, messages, boutons)
    Pick<
      DataTableEmptyProps<TData>,
      | 'emptyIcon'
      | 'emptyMessage'
      | 'emptyDescription'
      | 'EmptyIllustration'
      | 'emptyTitle'
      | 'onCreateNew'
      | 'canCreate'
      | 'EmptyActionIcon'
      | 'createButtonText'
      | 'resetButtonText'
    > {
  /** Colonnes définies par l'utilisateur */
  columns: ColumnDef<TData, TValue>[];
  /** Données à afficher */
  data: TData[];
  /** Classes CSS additionnelles */
  className?: string;
  /** Activer la sélection des lignes */
  enableRowSelection?: boolean;
  /** État contrôlé des lignes sélectionnées. */
  rowSelection?: RowSelectionState;
  /** Reçoit l’état de sélection TanStack des lignes. */
  onRowSelectionChange?: (selection: RowSelectionState) => void;
  /** Identifiant stable de chaque ligne, notamment pour conserver la sélection entre pages. */
  getRowId?: (row: TData, index: number) => string;
  /** Activer la pagination */
  enablePagination?: boolean;
  /** Activer la barre d'outils */
  enableToolbar?: boolean;
  /** Activer le glisser-déposer pour réordonner les lignes */
  enableDragAndDrop?: boolean;
  /** Taille de page par défaut */
  defaultPageSize?: number;
  /** Actions sur les lignes (éditer, supprimer, etc.) */
  rowActions?: RowActionsConfig<TData>;
  /** État initial de visibilité des colonnes */
  initialColumnVisibility?: Record<string, boolean>;
  /** État de chargement */
  isLoading?: boolean;
  /** Nombre de lignes skeleton à afficher */
  skeletonRows?: number;
  /** Silhouette de chargement personnalisée dans chaque colonne visible. */
  skeletonColumnKinds?: readonly DataTableSkeletonKind[];
  /** Fonction appelée lorsque l'ordre des lignes change (drag & drop) */
  onReorder?: (newData: TData[]) => void;
  /** Fonction appelée lorsque l'utilisateur clique sur une ligne */
  onRowClick?: (row: TData) => void;
  /** Identifiant unique utilisé pour le drag & drop (défaut: 'id') */
  dragIdKey?: keyof TData;
  /** Active la pagination manuelle (côté serveur). Nécessite les props `pageCount`, `pageIndex`… */
  manualPagination?: boolean;
}

/**
 * Propriétés de `DataTableEmpty`.
 *
 * @template TData Type des objets de ligne de la table.
 */
/**
 * Propriétés de {@link DataTableEmpty}.
 *
 * @template TData Type des objets de ligne de la table.
 */
export interface DataTableEmptyProps<TData> {
  /** Instance de la table TanStack */
  table: Table<TData>;
  /** Indique si des filtres sont actifs (détermine le message) */
  hasFilters?: boolean;
  /** Callback pour créer un nouvel élément */
  onCreateNew?: () => void;
  /** Afficher le bouton de création (si `onCreateNew` fourni) */
  canCreate?: boolean;
  /** Message personnalisé (remplace le message par défaut) */
  emptyMessage?: string;
  /** Description supplémentaire */
  emptyDescription?: string;
  /** Icône personnalisée (remplace l'icône par défaut) */
  emptyIcon?: IconSvgElement;
  /**  Icône personnalisée (remplace l'icône par défaut) */
  EmptyActionIcon?: IconSvgElement;
  /** URL d'une image personnalisée (remplace l'icône) */
  EmptyIllustration?: string;
  /** Titre personnalisé */
  emptyTitle?: string;
  /** Texte du bouton de création (défaut: "Créer") */
  createButtonText?: string;
  /** Texte du bouton de réinitialisation (défaut: "Effacer les filtres") */
  resetButtonText?: string;
  /** Callback personnalisé pour réinitialiser les filtres (mode distant). */
  onResetFilters?: () => void;
  /** Classes additionnelles */
  className?: string;
}
