/**
 * Types d’affichage de la table plateforme des régimes fiscaux.
 *
 * Les contrats réseau proviennent d’OpenAPI; ce module ne décrit que les
 * callbacks et les données de présentation consommés par le tableau.
 *
 * @module features/tax/regimes/table/types
 */
import type {
  CountryResponse,
  PlatformRegimesControllerListQuery,
  PlatformRegimesControllerListResponse,
  TaxRegimeResponse,
} from '@workspace/contracts';

/** Actions ouvertes depuis une ligne du catalogue plateforme. */
export interface RegimeTableActions {
  /** Ouvre la fiche détaillée du régime. */
  onView: (id: string) => void;
  /** Ouvre le formulaire d’édition des métadonnées modifiables. */
  onEdit: (id: string) => void;
}

/** Propriétés contrôlées de la table distante des régimes. */
export interface RegimesTableProps {
  /** Régimes de la page courante renvoyés par l’API plateforme. */
  data: TaxRegimeResponse[];
  /** Recherche, filtres et taille de page effectivement appliqués. */
  query: PlatformRegimesControllerListQuery;
  /** Curseur de continuation opaque, ou `null` en fin de catalogue. */
  nextCursor: PlatformRegimesControllerListResponse['nextCursor'];
  /** Recherche ou actualisation distante en cours. */
  isLoading?: boolean;
  /** Notifie la page propriétaire de toute modification de requête. */
  onQueryChange: (query: PlatformRegimesControllerListQuery) => void;
  /** Référentiel pays utilisé pour afficher les juridictions de façon lisible. */
  countries?: CountryResponse[];
  /** Classe additionnelle transmise au tableau partagé. */
  className?: string;
  /** Ouvre le formulaire de création du régime. */
  /** Actions disponibles dans le menu de chaque ligne. */
  actions: RegimeTableActions;
}
