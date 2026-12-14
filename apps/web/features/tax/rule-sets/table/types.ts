/**
 * Contrats d’affichage de la table d’administration des jeux de règles.
 *
 * Les lignes, réponses et filtres réseau viennent des contrats OpenAPI
 * générés. Ce module ne définit que les callbacks et données de présentation
 * nécessaires au tableau.
 *
 * @module features/tax/rule-sets/table/types
 */
import type {
  CountryResponse,
  PlatformRuleSetsControllerListQuery,
  PlatformRuleSetsControllerListResponse,
  RuleSetResponse,
} from '@workspace/contracts';

/** Transitions proposées par le menu de ligne selon le statut du jeu. */
export type RuleSetWorkflowAction = 'submit' | 'returnToDraft' | 'publish' | 'retire';

/** Actions déléguées à la page qui possède les mutations et confirmations. */
export interface RuleSetTableActions {
  /** Ouvre la fiche détaillée du jeu. */
  onView: (id: string) => void;
  /** Ouvre l’édition des métadonnées d’un brouillon. */
  onEdit: (id: string) => void;
  /** Prépare la confirmation d’une transition de statut. */
  onWorkflow: (id: string, action: RuleSetWorkflowAction) => void;
  /** Prépare la confirmation de suppression d’un brouillon. */
  onDelete: (record: RuleSetResponse) => void;
  /** Désactive toutes les commandes pendant une mutation. */
  isPending?: boolean;
}

/** Props contrôlées du tableau de consultation paginé par curseur. */
export interface RuleSetsTableProps {
  /** Lignes de la page courante, telles que retournées par l’API plateforme. */
  data: RuleSetResponse[];
  /** Filtres OpenAPI effectivement appliqués par le serveur. */
  query: PlatformRuleSetsControllerListQuery;
  /** Curseur opaque de la prochaine page, ou `null` en fin de liste. */
  nextCursor: PlatformRuleSetsControllerListResponse['nextCursor'];
  /** Indique une lecture initiale ou une actualisation distante. */
  isLoading?: boolean;
  /** Signale les changements de recherche, filtre ou page au parent. */
  onQueryChange: (query: PlatformRuleSetsControllerListQuery) => void;
  /** Classe additionnelle transmise au tableau partagé. */
  className?: string;
  /** Catalogue de pays pour les libellés, logos et facettes localisés. */
  countries?: CountryResponse[];
  /** État de chargement des options de pays dans le filtre distant. */
  isCountriesLoading?: boolean;
  /** Actions disponibles sur chaque ligne. */
  actions: RuleSetTableActions;
}
