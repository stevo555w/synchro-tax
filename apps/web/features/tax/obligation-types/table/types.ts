/**
 * Types partagés par les tableaux plateforme et organisation des types
 * d’obligations.
 *
 * Les paramètres et lignes API proviennent des contrats OpenAPI générés;
 * seules les props d’affichage, actions et options du tableau sont définies
 * dans cette feature.
 *
 * @module features/tax/obligation-types/table/types
 */
import type {
  CountryResponse,
  PlatformObligationTypesControllerListQuery,
  PlatformObligationTypesControllerListResponse,
  TaxObligationTypeResponse,
} from '@workspace/contracts';

/** Fréquences autorisées par l’API, proposées comme facette plateforme. */
export const TAX_OBLIGATION_FREQUENCIES = [
  'monthly',
  'quarterly',
  'annual',
  'one_off',
] as const satisfies readonly TaxObligationTypeResponse['frequency'][];

/** Paramètres OpenAPI plateforme; les filtres propres au catalogue restent ici. */
export type TaxObligationTypesTableQuery = PlatformObligationTypesControllerListQuery;

/** Actions de gestion disponibles uniquement dans le catalogue plateforme. */
export interface TaxObligationTypesTableActions {
  /** Ouvre la route canonique de détail du type. */
  onViewDetails: (id: string) => void;
  /** Ouvre le formulaire de modification du type. */
  onEdit: (id: string) => void;
  /** Demande confirmation avant la suppression. */
  onDelete: (id: string) => void;
  /** Active ou désactive le type selon son état courant. */
  onToggleActive: (record: TaxObligationTypeResponse) => void;
  /** Désactive les transitions de statut pendant une mutation. */
  isUpdating?: boolean;
}

/** Données et callbacks contrôlés par la page qui héberge le tableau. */
export interface TaxObligationTypesTableProps {
  /** Portée qui détermine les actions et les filtres affichés dans la table. */
  scope: 'platform' | 'organization';
  /** Enregistrements typés par le DTO commun aux deux endpoints OpenAPI. */
  data: TaxObligationTypeResponse[];
  /** Filtres et pagination appliqués par l’API. */
  query: TaxObligationTypesTableQuery;
  /** Curseur opaque pour la page suivante, ou `null` en fin de liste. */
  nextCursor: PlatformObligationTypesControllerListResponse['nextCursor'];
  /** Indique une lecture en cours ou une recherche temporisée. */
  isLoading?: boolean;
  /** Signale une nouvelle requête; la table réinitialise son curseur. */
  onQueryChange: (query: TaxObligationTypesTableQuery) => void;
  /** Ouvre le formulaire de création dans l’état vide du catalogue plateforme. */
  /** Ouvre la fiche en lecture seule lorsqu’une ligne est consultable. */
  onViewDetails?: (id: string) => void;
  /** Actions de mutation; absentes dans la vue en lecture seule d’une organisation. */
  actions?: TaxObligationTypesTableActions;
  /** Référentiel pays utilisé pour résoudre les noms, logos et facettes. */
  countries?: CountryResponse[];
  /** Classes CSS additionnelles pour la table partagée. */
  className?: string;
}
