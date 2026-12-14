/**
 * Contrats typés du tableau des scénarios de test Tax.
 *
 * @module features/tax/rule-test-cases/table/types
 */
import type {
  CountryResponse,
  PlatformRuleTestCasesControllerListQuery,
  RuleResponse,
  RuleSetResponse,
  RuleTestCaseResponse,
} from '@workspace/contracts';

import type { FacetedFilterConfig } from '@/components/tables/types';

/** Actions disponibles sur une ligne ou une carte de scénario. */
export interface TaxRuleTestCaseTableActions {
  /** Ouvre le détail du scénario. */
  onView: (id: string) => void;
  /** Ouvre l'overlay de test isolé du scénario enregistré. */
  onTest: (id: string) => void;
  /** Ouvre le formulaire si le jeu parent est encore en brouillon. */
  onEdit: (id: string) => void;
  /** Demande confirmation avant suppression. */
  onDelete: (record: RuleTestCaseResponse) => void;
  /** Désactive les actions mutantes pendant une suppression. */
  isPending?: boolean;
}

/** Props complètes de la table distante de scénarios de test. */
export interface TaxRuleTestCasesTableProps {
  /** Page de scénarios renvoyée par l’API. */
  data: RuleTestCaseResponse[];
  /** Filtres actifs transmis au endpoint plateforme. */
  query: PlatformRuleTestCasesControllerListQuery;
  /** Curseur opaque de la page suivante, ou `null` en fin de liste. */
  nextCursor: string | null;
  /** Règles préchargées, indexées par UUID. */
  rulesById: ReadonlyMap<string, RuleResponse>;
  /** Jeux préchargés, indexés par UUID. */
  ruleSetsById: ReadonlyMap<string, RuleSetResponse>;
  /** Pays utilisés pour présenter le code de devise attendu. */
  countries: CountryResponse[];
  /** Filtres facettés distants associés aux paramètres API. */
  facetedFilters: FacetedFilterConfig[];
  /** Texte contrôlé du champ de recherche. */
  searchValue: string;
  /** Indique une lecture distante en cours sans remplacer la page. */
  isLoading?: boolean;
  /** Index de page courant, à partir de zéro. */
  pageIndex: number;
  /** Met à jour les paramètres de recherche et de facettes. */
  onQueryChange: (query: PlatformRuleTestCasesControllerListQuery) => void;
  /** Met à jour la recherche textuelle contrôlée. */
  onSearchChange: (value: string) => void;
  /** Change de page à partir des curseurs déjà parcourus. */
  onPageChange: (pageIndex: number) => void;
  /** Change le nombre de lignes par page. */
  onPageSizeChange: (limit: number) => void;
  /** Ouvre le formulaire de création depuis l’état vide. */
  /** Actions contextualisées selon l’état du jeu parent. */
  actions: TaxRuleTestCaseTableActions;
}
