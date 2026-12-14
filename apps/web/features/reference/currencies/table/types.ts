/**
 * Rôle : **Contrats de la table d'administration des devises**.
 *
 * Toutes les formes de données sont DÉRIVÉES des réponses OpenAPI
 * (`@workspace/contracts`) — aucune redéfinition manuelle de DTO
 * backend. Si le contrat API évolue, ces types suivent
 * automatiquement.
 *
 * ⚠️ **Dérivation, pas duplication** — `CurrencyRow` utilise directement
 *    le type `CurrencyResponse` généré par OpenAPI. Toute évolution du DTO
 *    backend (ajout de champ, renommage) est reflétée ici sans intervention manuelle. Le test TypeScript
 *    (`tsc --noEmit`) détecte les ruptures d'intégration.
 *
 * ⚠️ **Actions optionnelles** — `CurrencyRowActions` déclare tous les
 *    callbacks comme optionnels. Le consommateur fournit uniquement
 *    ceux qu'il supporte (une page « consultation seule » n'a que
 *    `onViewDetails` ; une page « édition complète » a tous).
 *    `useCurrencyColumns` ne génère la colonne actions que si au
 *    moins un callback est fourni.
 *
 * ⚠️ **`variant: 'editable' | 'simple'`** — pilote l'apparition des
 *    éditeurs inline. En `'simple'`, `useCurrencyColumns` produit
 *    des colonnes strictement lecture (badges, texte, mono,
 *    DateDisplay). En `'editable'`, il produit des colonnes avec
 *    `renderRead` (pour la lecture) ET `editType` (pour l'édition) —
 *    les deux modes sont strictement séparés côté `EditableCell`.
 *
 * ⚠️ **`code` — immuable** — le code ISO 4217 (clé primaire de la
 *    table `currencies`) n'est JAMAIS éditable. Changer `XAF` en
 *    `XAF2` casserait toutes les FK (organizations.base_currency,
 *    exchange_rates.base_currency, …). L'API `UpdateCurrencyRequest`
 *    n'expose d'ailleurs pas `code`. La colonne `code` reste donc
 *    en lecture seule dans les deux modes (`variant='simple'` et
 *    `'editable'`).
 *
 * Dépend de :
 *   - `@workspace/contracts` (`CurrenciesControllerListQuery`,
 *     `CurrenciesControllerListResponse`, `UpdateCurrencyRequest`)
 *
 * Utilisé par :
 *   - `apps/web/features/reference/currencies/table/columns.tsx`
 *   - `apps/web/features/reference/currencies/table/table.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/reference/currencies/page.tsx`
 */

import type {
  CurrencyResponse,
  CurrenciesControllerListQuery,
  UpdateCurrencyRequest,
} from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// TYPES DE DONNÉES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Une ligne de devise telle qu'exposée par `GET /v1/reference/currencies`.
 *
 * ⚠️ **Dérivé du contrat** — `NonNullable` en chaîne couvre le cas où
 *    `items` est optionnel et ses éléments nullable. Aucune
 *    duplication de DTO.
 *
 * Champs attendus (dépendent du contrat) :
 *   - `code` — ISO 4217 (`XAF`, `EUR`, `USD`…) ;
 *   - `name` — nom localisé (« Franc CFA (BEAC) », « Euro »…) ;
 *   - `minorUnit` — nombre de décimales (0 = XAF/XOF/JPY, 2 = EUR/USD,
 *     3 = BHD, 4 = certaines cryptos) ;
 *   - `isEnabled` — devise active sur la plateforme ;
 */
export type CurrencyRow = CurrencyResponse;

/**
 * Filtres serveur et curseur acceptés par `GET /v1/reference/currencies`.
 *
 * ⚠️ **Aligné sur l'OpenAPI** — recherche `q`, facette `isEnabled`,
 *    curseur keyset, limite. Pas de filtre par pays/région (les
 *    devises sont globales, pas territoriales).
 */
export type CurrenciesTableQuery = CurrenciesControllerListQuery;

// ════════════════════════════════════════════════════════════════════════════
// TYPES D'ACTIONS & CONFIG
// ════════════════════════════════════════════════════════════════════════════

/**
 * Actions disponibles dans le menu contextuel d'une devise.
 *
 * ⚠️ **Toutes optionnelles** — `useCurrencyColumns` ne génère la
 *    colonne actions que si AU MOINS un callback est fourni. Un
 *    écran de consultation seule n'a que `onViewDetails`; les actions
 *    vers les taux enfants sont affichées seulement quand leurs
 *    callbacks sont fournis.
 */
export interface CurrencyRowActions {
  /** Ouvre la fiche détaillée de la devise (`/admin/reference/currencies/{code}`). */
  onViewDetails?: (currency: CurrencyRow) => void;

  /** Ouvre les taux où cette devise est la devise de base. */
  onViewExchangeRatesAsBase?: (currency: CurrencyRow) => void;

  /** Ouvre les taux où cette devise est la devise de cotation. */
  onViewExchangeRatesAsQuote?: (currency: CurrencyRow) => void;

  /** Ouvre le formulaire de modification (dialog ou page dédiée). */
  onEdit?: (currency: CurrencyRow) => void;

  /** Active / désactive la devise sans la supprimer (`PATCH isEnabled`). */
  onSetEnabled?: (currency: CurrencyRow, enabled: boolean) => void;

  /** Demande confirmation avant la suppression définitive (`DELETE`). */
  onDelete?: (currency: CurrencyRow) => void;
}

/**
 * Configuration d'inclusion des colonnes (opt-out par colonne).
 *
 * ⚠️ **`undefined` = `true`** — seuls les `false` explicites
 *    désactivent une colonne. Permet de passer
 *    `{ showCreatedAt: false }` sans énumérer toutes les colonnes
 *    actives.
 */
export interface CurrencyColumnConfig {
  /** Colonne `code` ISO 4217 (défaut `true`). */
  showCode?: boolean;
  /** Colonne `name` (défaut `true`). */
  showName?: boolean;
  /** Colonne `minorUnit` (défaut `true`). */
  showMinorUnit?: boolean;
  /** Colonne `isEnabled` (défaut `true`). */
  showEnabled?: boolean;
  /** Colonne `createdAt` (défaut `false` — audit-only). */
  showCreatedAt?: boolean;
  /** Colonne `updatedAt` (défaut `false` — audit-only). */
  showUpdatedAt?: boolean;
  /** Colonne actions contextuelles (défaut `true`). */
  showActions?: boolean;
}

/**
 * Options passées à `useCurrencyColumns`.
 *
 * ⚠️ **`variant`** — détermine si les colonnes éditables sont produites :
 *      - `'simple'` (défaut) : lecture seule (badges, statuts, texte,
 *        mono) ;
 *      - `'editable'` : lecture + édition inline (via `renderRead`
 *        + `editType`), nécessite `onUpdateCurrency`.
 *
 * ⚠️ **`onUpdateCurrency` obligatoire en mode éditable** — si
 *    `variant='editable'` mais `onUpdateCurrency` absent, les
 *    colonnes restent en lecture seule (dégradation gracieuse).
 */
export interface CurrencyColumnsOptions {
  /** Callbacks disponibles dans le menu contextuel. */
  actions?: CurrencyRowActions;

  /** Mode de rendu : `'simple'` (lecture) ou `'editable'` (inline). */
  variant?: 'simple' | 'editable';

  /** Persiste une modification inline (`PATCH /v1/reference/currencies/{code}`). */
  onUpdateCurrency?: (currency: CurrencyRow, body: UpdateCurrencyRequest) => Promise<void>;

  /** Opt-out par colonne. */
  columnConfig?: CurrencyColumnConfig;
}

// ════════════════════════════════════════════════════════════════════════════
// PROPS DU COMPOSANT TABLE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du composant `<CurrenciesTable>` (prop-driven).
 *
 * ⚠️ **Contrat parent ↔ table** — la table ne fait AUCUNE query ni
 *    mutation elle-même. Toutes les données arrivent via `data` /
 *    `query` / `nextCursor` / `isLoading`, et toutes les décisions
 *    métier remontent via les callbacks (`onQueryChange`,
 *    `onUpdateCurrency`, `actions.*`).
 */
export interface CurrenciesTableProps {
  /** Données de la page courante (issues de `useCurrencies`). */
  data: CurrencyRow[];

  /** Query courante (filtres + pagination). */
  query: CurrenciesTableQuery;

  /** Curseur pour la page suivante, ou `undefined` si dernière. */
  nextCursor?: string;

  /** Indicateur de chargement (passé par `<DataTable>`). */
  isLoading?: boolean;

  /**
   * Callback déclenché sur changement de query (filtre, recherche,
   * limit, pagination). Le parent applique via `setQuery`.
   */
  onQueryChange: (query: CurrenciesTableQuery) => void;

  /** Callbacks du menu contextuel (view/edit/status/delete). */
  actions?: CurrencyRowActions;

  /** Callback du bouton « Créer » (route création). Optionnel. */

  /** Callback au clic sur une ligne (route détail). Optionnel. */
  onRowClick?: (currency: CurrencyRow) => void;

  /** Persiste une modification inline (`PATCH /currencies/{code}`). */
  onUpdateCurrency?: (currency: CurrencyRow, body: UpdateCurrencyRequest) => Promise<void>;

  /** Opt-out par colonne (délégué à `useCurrencyColumns`). */
  columnConfig?: CurrencyColumnConfig;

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
