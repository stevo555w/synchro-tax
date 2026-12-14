/**
 * Contrats typés de la table de catégories Marketplace (`product_categories`).
 * Ils couvrent les catégories globales du référentiel et les sélections
 * organisationnelles; le consumer fournit les données et le changement de
 * requête, tandis que les colonnes/actions restent configurables.
 *
 * ⚠️ **`code` immuable** — référence stable dans les exports/webhooks.
 * ⚠️ **`parentId` auto-référent** — cycle interdit (CHECK DB +
 *    détection applicative). Toute tentative de cycle → 422
 *    `categories.cycle_detected`.
 *
 * Dépend de :
 *   - `@workspace/contracts` (réponses catégories et requêtes de liste)
 *   - `@tanstack/react-table` (définitions de colonnes consommées par la table)
 *
 * Utilisé par :
 *   - `./columns.tsx`
 *   - `./table.tsx`
 *   - `../details.tsx`
 *   - `../form.tsx`
 */

import type {
  CategoryResponse,
  CategoriesControllerListQuery,
  CategoriesControllerListGlobalQuery,
} from '@workspace/contracts';
import type { RowSelectionState } from '@tanstack/react-table';

/** Ligne affichée — alias exact de la réponse catégorie OpenAPI. */
export type CategoryRow = CategoryResponse;

/**
 * Union des requêtes globales et organisationnelles; leurs contrats
 * d'API peuvent différer par le mode de pagination; `parentId: null`
 * représente explicitement les catégories racines.
 */
export type CategoriesListQuery =
  CategoriesControllerListQuery | CategoriesControllerListGlobalQuery;

/** Callbacks optionnels du menu d'actions de chaque ligne. */
export interface CategoryRowActions {
  /** Ouvre la fiche détail (`?view=<id>`). */
  onViewDetails?: (row: CategoryRow) => void;
  /** Ouvre l'édition (`?edit=<id>`). */
  onEdit?: (row: CategoryRow) => void;
  /** Crée une sous-catégorie (`?create&parentId=<id>`). */
  onCreateChild?: (row: CategoryRow) => void;
  /** Ouvre la confirmation de désactivation logique (soft-disable). */
  onDelete?: (row: CategoryRow) => void;
}

/** Identifiants de colonnes connus pour la visibilité et la configuration. */
export type CategoryColumnId = keyof CategoryRow | 'actions';

/**
 * Contrôle les colonnes optionnelles de la table. Une propriété omise garde
 * le comportement par défaut de la fabrique.
 */
export interface CategoriesColumnConfig {
  /** Affiche la couverture miniature dans la cellule du nom. */
  showImage?: boolean;
  /** Affiche le code stable de la catégorie. */
  showCode?: boolean;
  /** Affiche le nom et le lien de détail. */
  showName?: boolean;
  /** Affiche le nom de la catégorie parente ou l'indicateur racine. */
  showParent?: boolean;
  /** Affiche le compteur d'articles actifs quand la réponse le fournit. */
  showProductCount?: boolean;
  /** Affiche la description. */
  showDescription?: boolean;
  /** Affiche le nom technique de l'icône. */
  showIcon?: boolean;
  /** Affiche l'ordre d'affichage. */
  showSortOrder?: boolean;
  /** Affiche le statut actif/inactif. */
  showIsActive?: boolean;
  /** Affiche la date de création. */
  showCreatedAt?: boolean;
  /** Affiche la date de dernière mise à jour. */
  showUpdatedAt?: boolean;
  /** Affiche le menu d'actions lorsque des callbacks sont fournis. */
  showActions?: boolean;
}

/**
 * Contrat prop-driven de `<CategoriesTable>`; aucun chargement de données
 * n'est effectué par le composant.
 */
export interface CategoriesTableProps {
  /** Page de catégories actuellement affichée. */
  data: CategoryRow[];
  /** Requête contrôlée, incluant recherche, statut, parent et curseur. */
  query: CategoriesListQuery;
  /** Curseur de page suivant; absent ou null lorsqu'il n'y en a pas. */
  nextCursor?: string | null;
  /** Indique une requête initiale ou une transition de pagination. */
  isLoading?: boolean;
  /** Notifie le consumer de chaque modification de filtre ou de page. */
  onQueryChange: (query: CategoriesListQuery) => void;
  /** Actions de ligne disponibles selon la portée et les permissions. */
  actions?: CategoryRowActions;
  /** Affiche les cases de sélection de ligne. */
  enableRowSelection?: boolean;
  /** Sélection contrôlée, utile pour conserver les choix entre les pages curseur. */
  rowSelection?: RowSelectionState;
  /** Reçoit l'état de sélection des lignes. */
  onRowSelectionChange?: (selection: RowSelectionState) => void;
  /** Colonnes activées pour ce contexte de rendu. */
  columnConfig?: CategoriesColumnConfig;
  /** Colonnes masquées à l'ouverture, en complément des valeurs par défaut. */
  hiddenColumns?: CategoryColumnId[];
  /** Action facultative lors du clic sur une ligne. */
  onRowClick?: (row: CategoryRow) => void;
  /** Classe additionnelle du conteneur de tableau. */
  className?: string;
  /** Titre localisé de l'état vide. */
  emptyTitle?: string;
  /** Description localisée de l'état vide. */
  emptyDescription?: string;
  /** Message compact alternatif pour l'état vide. */
  emptyMessage?: string;
  /** Nombre de lignes de squelette pendant le chargement. */
  skeletonRows?: number;
  /**
   * Résolveur `parentId` → `CategoryRow` (pour afficher le nom du parent
   * au lieu du UUID). Construire depuis la liste complète chargée
   * (fetch `tree` ou `list` avec limit élevé).
   */
  parentLookup?: (parentId: string) => CategoryRow | null;
  /** Construit l'URL de fiche en overlay pour une catégorie. */
  detailHref?: (id: string) => string;
  /** Catégories hiérarchisées proposées comme filtres de parent. */
  parentOptions?: CategoryParentFilterOption[];
}

/** Option de filtre représentant une catégorie qui possède des enfants. */
export interface CategoryParentFilterOption {
  /** Identifiant transmis au filtre API `parentId`. */
  id: string;
  /** Chemin lisible incluant les ancêtres et le nom de la catégorie. */
  label: string;
}
