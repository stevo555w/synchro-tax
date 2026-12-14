/**
 * @module reference/tax-centres/table/types
 * @description Contrats partagés de la table des centres fiscaux.
 *
 * Les contrats de données et de query sont dérivés d'OpenAPI. Ce module
 * ajoute uniquement les options de présentation, les callbacks d'actions et
 * les props du tableau prop-driven.
 *
 * Le backend accepte la recherche `q`, le curseur keyset et `limit` sur la
 * liste scoppée à une administration. Le `code` d'un centre est immuable;
 * `name`, `category`, `city` et `isActive` peuvent être modifiés.
 *
 * Dépend de :
 * - `@workspace/contracts` (`TaxCentresControllerFindByAuthorityQuery`,
 *   `TaxCentresControllerFindByAuthorityResponse`, `TaxCentreResponse`,
 *   `UpdateTaxCentreRequest`)
 *
 * Utilisé par :
 * - `./columns.tsx`
 * - `./table.tsx`
 * - `app/[locale]/(app)/admin/reference/tax-authorities/[id]/tax-centres/page.tsx`
 */
import type {
  TaxAuthorityResponse,
  TaxCentresControllerFindByAuthorityQuery,
  TaxCentreResponse,
  UpdateTaxCentreRequest,
} from '@workspace/contracts';

import type { CursorState } from '@/components/tables/types';

/** Une ligne de liste, directement dérivée de la réponse OpenAPI. */
export type TaxCentreRow = TaxCentreResponse;

/** Recherche, limite et curseur acceptés par la liste d'une administration. */
export type TaxCentresTableQuery = TaxCentresControllerFindByAuthorityQuery;

/** Callbacks des actions de ligne, fournis par la page propriétaire. */
export interface TaxCentreRowActions {
  /** Ouvre la fiche détaillée du centre. */
  onViewDetails?: (centre: TaxCentreRow) => void;
  /** Ouvre le formulaire de modification du centre. */
  onEdit?: (centre: TaxCentreRow) => void;
  /** Demande confirmation avant la suppression du centre. */
  onDelete?: (centre: TaxCentreRow) => void;
}

/** Colonnes facultatives de la table; `undefined` conserve la colonne. */
export interface TaxCentreColumnConfig {
  /** Administration parente représentée par son nom et son emblème. */
  showAuthority?: boolean;
  /** Code technique immuable du centre. */
  showCode?: boolean;
  /** Nom officiel du centre. */
  showName?: boolean;
  /** Catégorie administrative du centre. */
  showCategory?: boolean;
  /** Ville du centre. */
  showCity?: boolean;
  /** Statut actif/inactif. */
  showStatus?: boolean;
  /** Menu d'actions, affiché uniquement si un callback est fourni. */
  showActions?: boolean;
}

/** Options de génération des colonnes. */
export interface TaxCentreColumnsOptions {
  /** Administration associée aux centres affichés. */
  authority: Pick<TaxAuthorityResponse, 'id' | 'name' | 'logoUrl' | 'countryCode' | 'kind'>;
  /** Affiche les champs modifiables comme cellules inline si fourni. */
  onUpdateTaxCentre?: (centre: TaxCentreRow, body: UpdateTaxCentreRequest) => Promise<void>;
  /** Actions du menu contextuel. */
  actions?: TaxCentreRowActions;
  /** Configuration d'inclusion des colonnes. */
  columnConfig?: TaxCentreColumnConfig;
}

/**
 * Props publiques de `<TaxCentresTable>`.
 *
 * La page possède les requêtes et mutations; la table ne fait que rendre les
 * données, gérer la saisie de recherche et conserver la pile des curseurs
 * utilisés pour la navigation arrière.
 */
export interface TaxCentresTableProps {
  /** Enregistrements de la page courante. */
  data: TaxCentreRow[];
  /** Filtres actifs et pagination du backend. */
  query: TaxCentresTableQuery;
  /** Curseur de la page suivante, ou `null` en fin de liste. */
  nextCursor: string | null;
  /** Administration parente affichée dans chaque ligne. */
  authority: TaxCentreColumnsOptions['authority'];
  /** Informe le parent de changements de recherche ou pagination. */
  onQueryChange: (query: TaxCentresTableQuery) => void;
  /** Callback de sauvegarde inline des champs modifiables. */
  onUpdateTaxCentre?: TaxCentreColumnsOptions['onUpdateTaxCentre'];
  /** Callbacks disponibles dans le menu contextuel. */
  actions?: TaxCentreRowActions;
  /** Ouvre le formulaire de création; absent, le bouton est masqué. */
  /** Clic sur une ligne hors action, généralement navigation vers le détail. */
  onRowClick?: (centre: TaxCentreRow) => void;
  /** Indique que la query est en cours de chargement. */
  isLoading?: boolean;
  /** Nombre de lignes skeleton pendant le chargement. */
  skeletonRows?: number;
  /** Colonnes à masquer ou à conserver. */
  columnConfig?: TaxCentreColumnConfig;
  /** Classes additionnelles du conteneur racine. */
  className?: string;
  /** Titre personnalisé de l'état vide. */
  emptyTitle?: string;
  /** Description personnalisée de l'état vide. */
  emptyDescription?: string;
  /** Message court personnalisé de l'état vide. */
  emptyMessage?: string;
}

/** Type public de pile des curseurs keyset de la table. */
export type { CursorState };
