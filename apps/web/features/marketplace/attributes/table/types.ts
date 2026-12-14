/**
 * Contrats prop-driven du tableau des définitions d'attributs Marketplace.
 *
 * Le parent charge les définitions de tous les domaines et possède les
 * mutations. Ce tableau présente les lignes, applique la recherche locale et
 * expose les facettes contrôlées du domaine et du type de valeur.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`AttributeDefinitionResponse`,
 *     `ProductTypeResponseScope`);
 *   - `@/components/tables/types` (`DataTableProps`);
 *   - `./columns` et `./table`.
 *
 * Utilisé par :
 *   - `./columns.tsx`;
 *   - `./table.tsx`;
 *   - `../list.tsx`.
 */

import type { AttributeDefinitionResponse, ProductTypeResponseScope } from '@workspace/contracts';

import type { DataTableProps } from '@/components/tables/types';

/**
 * Identifiants de colonnes personnalisables par la visibilité initiale.
 *
 * @remarks Inclut les propriétés métier de la réponse API et la colonne
 * d'actions de ligne.
 */
export type AttributeDefinitionColumnId = keyof AttributeDefinitionResponse | 'actions';

/**
 * Options génériques du tableau partagé conservées par la ressource.
 *
 * @remarks Les colonnes, l'identifiant de ligne, la sélection, la facette de
 * les facettes, la recherche distante et le glisser-déposer sont contrôlés ici
 * pour préserver les invariants de la ressource.
 */
export type AttributeDefinitionsDataTableOptions = Omit<
  DataTableProps<AttributeDefinitionResponse, unknown>,
  | 'columns'
  | 'data'
  | 'getRowId'
  | 'initialColumnVisibility'
  | 'rowActions'
  | 'searchColumn'
  | 'facetedFilters'
  | 'externalFilters'
  | 'onFiltersChange'
  | 'disableLocalFilters'
  | 'disableLocalSearch'
  | 'searchValue'
  | 'onSearchChange'
  | 'onSearchKeyDown'
  | 'onAddClick'
  | 'onCreateNew'
  | 'canCreate'
  | 'addButtonText'
  | 'enableRowSelection'
  | 'enableDragAndDrop'
  | 'dragIdKey'
  | 'onReorder'
>;

/**
 * Actions métier fournies par la page qui héberge le tableau.
 *
 * @remarks La table ne connaît ni les mutations ni les dialogues de
 * confirmation; elle transmet la définition sélectionnée au parent.
 */
export interface AttributeDefinitionTableActions {
  /** Ouvre le formulaire de modification de la définition. */
  onEdit: (definition: AttributeDefinitionResponse) => void;
  /** Demande au parent de confirmer la désactivation. */
  onRequestDisable: (definition: AttributeDefinitionResponse) => void;
  /** Réactive immédiatement une définition désactivée. */
  onEnable: (definition: AttributeDefinitionResponse) => void;
}

/**
 * Propriétés du tableau des définitions d'attributs.
 *
 * @remarks Les lignes doivent inclure les définitions actives et désactivées.
 * La recherche, le tri et la pagination sont locaux; le scope sélectionné
 * et le type de valeur sont contrôlés à l'extérieur; le scope sélectionné
 * détermine aussi le domaine de création.
 */
export interface AttributeDefinitionsTableProps extends AttributeDefinitionsDataTableOptions {
  /** Définitions chargées depuis tous les domaines. */
  data: AttributeDefinitionResponse[];
  /** Callbacks d'édition, de désactivation et de réactivation. */
  actions: AttributeDefinitionTableActions;
  /** Domaine actuellement sélectionné dans la facette, ou aucun filtre. */
  selectedScope: ProductTypeResponseScope | null;
  /** Signale au parent le domaine choisi ou la suppression du filtre. */
  onScopeChange: (scope: ProductTypeResponseScope | null) => void;
  /** Type de valeur sélectionné dans la facette, ou aucun filtre. */
  selectedValueType: AttributeDefinitionResponse['valueType'] | null;
  /** Signale au parent le type de valeur choisi ou la suppression du filtre. */
  onValueTypeChange: (valueType: AttributeDefinitionResponse['valueType'] | null) => void;
  /** Affiche le squelette du tableau, notamment lors d'un rafraîchissement. */
  isLoading?: boolean;
  /** Désactive les actions de ligne pendant une mutation. */
  isMutating?: boolean;
  /** Colonnes à masquer au premier rendu. */
  hiddenColumns?: readonly AttributeDefinitionColumnId[];
}
