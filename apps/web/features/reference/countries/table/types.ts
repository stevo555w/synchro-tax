/**
 * Rôle : **Contrats de la table d'administration des pays**.
 *
 * Toutes les formes de données sont DÉRIVÉES des réponses OpenAPI
 * (`@workspace/contracts`) — aucune redéfinition manuelle de DTO
 * backend. Si le contrat API évolue, ces types suivent
 * automatiquement.
 *
 * ⚠️ **Dérivation, pas duplication** — `CountryRow` utilise directement
 *    le type `CountryResponse` généré par OpenAPI. Toute évolution du DTO
 *    backend (ajout de champ, renommage) est reflétée ici sans intervention manuelle. Le test TypeScript
 *    (`tsc --noEmit`) détecte les ruptures d'intégration.
 *
 * ⚠️ **Actions optionnelles** — `CountryRowActions` déclare tous les
 *    callbacks comme optionnels. Le consommateur fournit uniquement
 *    ceux qu'il supporte (une page « consultation seule » n'a que
 *    `onViewDetails` ; une page « édition complète » a tous).
 *    `useCountryColumns` ne génère la colonne actions que si au
 *    moins un callback est fourni.
 *
 * ⚠️ **`variant: 'editable' | 'simple'`** — pilote l'apparition des
 *    éditeurs inline. En `'simple'`, `useCountryColumns` produit
 *    des colonnes strictement lecture (badges, texte, statut). En
 *    `'editable'`, il produit des colonnes avec `renderRead` (pour
 *    la lecture) ET `editType` (pour l'édition) — les deux modes
 *    sont strictement séparés côté `EditableCell`.
 *
 * ⚠️ **`CountryColumnConfig` — opt-out par colonne** — chaque champ
 *    est un booléen optionnel (`showCode`, `showCemac`…). `undefined`
 *    et `true` activent ; `false` désactive. Permet au consommateur
 *    de réduire l'empreinte (ex. tableau mobile : `showTimezone:
 *    false`).
 *
 * Dépend de :
 *   - `@workspace/contracts` (`CountriesControllerListQuery`,
 *     `CountriesControllerListResponse`, `UpdateCountryRequest`)
 *
 * Utilisé par :
 *   - `apps/web/features/reference/countries/table/columns.tsx`
 *   - `apps/web/features/reference/countries/table/table.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/reference/countries/page.tsx`
 */

import type {
  CountryResponse,
  CountriesControllerListQuery,
  UpdateCountryRequest,
} from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// TYPES DE DONNÉES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Une ligne de pays telle qu'exposée par `GET /v1/reference/countries`.
 *
 * ⚠️ **Dérivé du contrat** — `NonNullable` en chaîne couvre le cas où
 *    `items` est optionnel et ses éléments nullable (contrat actuel :
 *    `items?: (CountryResponse | null)[]`). Aucune duplication de
 *    DTO.
 *
 * Champs disponibles (dépendent du contrat) :
 *   - `code` (ISO 3166-1 alpha-2)
 *   - `nameFr`, `nameEn`
 *   - `phonePrefix` (E.164 tronqué)
 *   - `defaultCurrency` (ISO 4217)
 *   - `defaultLocale` (ISO 639)
 *   - `timezone` (IANA)
 *   - `logoUrl` (nullable)
 *   - `isCemac`, `isOhada`, `isEnabled`
 */
export type CountryRow = CountryResponse;

/**
 * Filtres serveur et curseur acceptés par `GET /v1/reference/countries`.
 *
 * ⚠️ **Aligné sur l'OpenAPI** — recherche `q`, facettes `isCemac` /
 *    `isOhada` / `isEnabled`, curseur keyset, limite.
 */
export type CountriesTableQuery = CountriesControllerListQuery;

// ════════════════════════════════════════════════════════════════════════════
// TYPES D'ACTIONS & CONFIG
// ════════════════════════════════════════════════════════════════════════════

/**
 * Actions disponibles dans le menu contextuel d'un pays.
 *
 * ⚠️ **Toutes optionnelles** — `useCountryColumns` ne génère la
 *    colonne actions que si AU MOINS un callback est fourni. Un
 *    écran de consultation seule n'a que `onViewDetails`; les actions
 *    vers les ressources enfants sont affichées seulement quand leurs
 *    callbacks sont fournis.
 */
export interface CountryRowActions {
  /** Ouvre la fiche détaillée du pays (`/admin/reference/countries/{code}`). */
  onViewDetails?: (country: CountryRow) => void;

  /** Ouvre les administrations fiscales rattachées au pays. */
  onViewTaxAuthorities?: (country: CountryRow) => void;

  /** Ouvre les schémas d'identification rattachés au pays. */
  onViewIdentifierSchemes?: (country: CountryRow) => void;

  /** Ouvre le formulaire de modification (dialog ou page dédiée). */
  onEdit?: (country: CountryRow) => void;

  /** Active / désactive le pays sans le supprimer (`PATCH isEnabled`). */
  onSetEnabled?: (country: CountryRow, enabled: boolean) => void;

  /** Demande confirmation avant la suppression définitive (`DELETE`). */
  onDelete?: (country: CountryRow) => void;
}

/**
 * Configuration d'inclusion des colonnes (opt-out par colonne).
 *
 * ⚠️ **`undefined` = `true`** — seuls les `false` explicites
 *    désactivent une colonne. Permet de passer
 *    `{ showTimezone: false }` sans énumérer toutes les colonnes
 *    actives.
 */
export interface CountryColumnConfig {
  /** Colonne `code` ISO alpha-2 (défaut `true`). */
  showCode?: boolean;
  /** Colonne `phonePrefix` (défaut `true`). */
  showPhonePrefix?: boolean;
  /** Colonne `defaultCurrency` (défaut `true`). */
  showDefaultCurrency?: boolean;
  /** Colonne `defaultLocale` (défaut `true`). */
  showDefaultLocale?: boolean;
  /** Colonne `timezone` (défaut `true`). */
  showTimezone?: boolean;
  /** Colonne `isCemac` (défaut `true`). */
  showCemac?: boolean;
  /** Colonne `isOhada` (défaut `true`). */
  showOhada?: boolean;
  /** Colonne `isEnabled` (défaut `true`). */
  showEnabled?: boolean;
  /** Colonne actions contextuelles (défaut `true`). */
  showActions?: boolean;
}

/**
 * Options passées à `useCountryColumns`.
 *
 * ⚠️ **`variant`** — détermine si les colonnes éditables sont produites :
 *      - `'simple'` (défaut) : lecture seule (badges, statuts, texte) ;
 *      - `'editable'` : lecture + édition inline (via `renderRead`
 *        + `editType`), nécessite `onUpdateCountry`.
 *
 * ⚠️ **`onUpdateCountry` obligatoire en mode éditable** — si
 *    `variant='editable'` mais `onUpdateCountry` absent, les colonnes
 *    restent en lecture seule (dégradation gracieuse).
 *
 * ⚠️ **`currencyOptions` / `localeOptions`** — injectées par le
 *    consommateur (`CountriesTable` les récupère via
 *    `useEnabledCurrencies` / `useEnabledLocales`). Requises pour
 *    les selects éditables.
 */
export interface CountryColumnsOptions {
  /** Callbacks disponibles dans le menu contextuel. */
  actions?: CountryRowActions;

  /** Mode de rendu : `'simple'` (lecture) ou `'editable'` (inline). */
  variant?: 'simple' | 'editable';

  /** Persiste une modification inline (`PATCH /v1/reference/countries/{code}`). */
  onUpdateCountry?: (country: CountryRow, body: UpdateCountryRequest) => Promise<void>;

  /** Options du select `defaultCurrency` (mode éditable uniquement). */
  currencyOptions?: Array<{ code: string; name: string }>;

  /** Options du select `defaultLocale` (mode éditable uniquement). */
  localeOptions?: Array<{ code: string; name: string }>;

  /** Opt-out par colonne. */
  columnConfig?: CountryColumnConfig;
}

// ════════════════════════════════════════════════════════════════════════════
// PROPS DU COMPOSANT TABLE
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<CountriesTable>`.
 *
 * ⚠️ **Contrat parent ↔ table** — la table ne fait AUCUNE query ni
 *    mutation elle-même. Toutes les données arrivent via `data` /
 *    `query` / `nextCursor` / `isLoading`, et toutes les décisions
 *    métier remontent via les callbacks (`onQueryChange`,
 *    `onUpdateCountry`, `actions.*`).
 */
export interface CountriesTableProps {
  /** Données de la page courante (issues de `useCountries`). */
  data: CountryRow[];

  /** Query courante (filtres + pagination). */
  query: CountriesTableQuery;

  /** Curseur pour la page suivante, ou `undefined` si dernière. */
  nextCursor?: string;

  /** Indicateur de chargement (passé par `<DataTable>`). */
  isLoading?: boolean;

  /**
   * Callback déclenché sur changement de query (filtre, recherche,
   * limit, pagination). Le parent applique via `setQuery`.
   */
  onQueryChange: (query: CountriesTableQuery) => void;

  /** Callbacks du menu contextuel (view/edit/status/delete). */
  actions?: CountryRowActions;

  /** Callback du bouton « Créer » (route création). Optionnel. */

  /** Callback au clic sur une ligne (route détail). Optionnel. */
  onRowClick?: (country: CountryRow) => void;

  /** Persiste une modification inline (`PATCH /countries/{code}`). */
  onUpdateCountry?: (country: CountryRow, body: UpdateCountryRequest) => Promise<void>;

  /** Options du select `defaultCurrency` (mode éditable). */
  currencyOptions?: Array<{ code: string; name: string }>;

  /** Opt-out par colonne (délégué à `useCountryColumns`). */
  columnConfig?: import('./types').CountryColumnConfig;

  /** Classes CSS additionnelles sur le conteneur racine. */
  className?: string;

  /** Titre de l'état vide. */
  emptyTitle?: string;

  /** Description de l'état vide. */
  emptyDescription?: string;

  /** Message court de l'état vide. */
  emptyMessage?: string;

  /** Nombre de lignes du skeleton. Défaut `8`. */
  skeletonRows?: number;
}
