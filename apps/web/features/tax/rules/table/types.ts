/**
 * Contrats contrôlés du tableau d’administration des règles fiscales.
 *
 * Les lignes, requêtes et réponses proviennent des contrats OpenAPI. Ce
 * fichier ne déclare que les callbacks de présentation et de pagination.
 *
 * @module features/tax/rules/table/types
 */
import type {
  CountryResponse,
  PlatformRulesControllerListQuery,
  PlatformRulesControllerListResponse,
  RuleResponse,
  RuleSetResponse,
  TaxObligationTypeResponse,
} from '@workspace/contracts';

import type { FacetedFilterConfig } from '@/components/tables/types';

/** Actions déléguées au propriétaire de la liste. */
export interface TaxRulesTableActions {
  /** Ouvre la fiche de la règle. */
  onView: (id: string) => void;
  /** Ouvre l’édition d’une règle appartenant à un brouillon. */
  onEdit: (id: string) => void;
  /** Demande confirmation de suppression. */
  onDelete: (record: RuleResponse) => void;
  /** Désactive les commandes pendant une mutation. */
  isPending?: boolean;
}

/** Props de la table distante paginée par curseur. */
export interface TaxRulesTableProps {
  /** Règles de la page courante. */
  data: RuleResponse[];
  /** Filtres actuellement appliqués par l’API. */
  query: PlatformRulesControllerListQuery;
  /** Curseur de continuation opaque renvoyé par le serveur. */
  nextCursor: PlatformRulesControllerListResponse['nextCursor'];
  /** Jeux déjà chargés pour résoudre les références de chaque ligne. */
  ruleSetsById: ReadonlyMap<string, RuleSetResponse>;
  /** Types chargés pour résoudre périodicité et logos sans requête par ligne. */
  obligationTypesById: ReadonlyMap<string, TaxObligationTypeResponse>;
  /** Pays activés pour l’affichage localisé des jeux parents. */
  countries: CountryResponse[];
  /** Filtres distants partagés avec la vue cartes. */
  facetedFilters: FacetedFilterConfig[];
  /** Recherche contrôlée par la page afin de préserver l’état lors du changement de vue. */
  searchValue: string;
  /** État de chargement/actualisation distant du contenu du tableau. */
  isLoading?: boolean;
  /** Index de la page curseur affichée, à partir de zéro. */
  pageIndex: number;
  /** Notifie la page des changements de filtre ou de limite. */
  onQueryChange: (query: PlatformRulesControllerListQuery) => void;
  /** Recherche textuelle partagée avec la vue cartes. */
  onSearchChange: (value: string) => void;
  /** Navigation avant/arrière dans l’historique de curseurs. */
  onPageChange: (pageIndex: number) => void;
  /** Changement de limite de page. */
  onPageSizeChange: (limit: number) => void;
  /** Ouvre le formulaire de création depuis l’état vide du tableau. */
  /** Actions disponibles sur chaque ligne. */
  actions: TaxRulesTableActions;
}
