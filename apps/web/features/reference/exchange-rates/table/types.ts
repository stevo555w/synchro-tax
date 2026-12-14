/**
 * @module reference/exchange-rates/table/types
 * @description Contrats prop-driven de la table des taux de change.
 *
 * **Relation avec les contrats** — les types de ligne et de query
 * viennent de `@workspace/contracts` (générés OpenAPI). Ce fichier ajoute :
 *   - la **variante de colonnes** `'simple' | 'editable'` (préparation
 *     pour quand le backend autorisera les écritures) ;
 *   - le type **local** `LocalExchangeRatePatch` des colonnes
 *     éditables — le contrat OpenAPI n'expose AUCUN
 *     `UpdateExchangeRateRequest` (le trigger PostgreSQL
 *     `exchange_rates_append_only` rejette toute mutation) ;
 *   - les **callbacks d'actions** (view seul) ;
 *   - les props de la table prop-driven (dont `currencies` pour les
 *     noms et filtres facettés — voir JSDoc ci-dessous).
 *
 * ⚠️ **Table APPEND-ONLY — pas de create/update/delete** — le trigger
 *    `exchange_rates_append_only BEFORE DELETE OR UPDATE FOR EACH ROW
 *    EXECUTE reject_mutation()` rejette toute mutation. L'écriture est
 *    réservée au worker serveur (sync FX). Le frontend n'a donc
 *    **aucun** endpoint de mutation disponible.
 *
 * ⚠️ **`variant: 'editable'` — préparation uniquement** — le flag
 *    existe pour préparer l'intégration future quand le backend
 *    ajoutera les endpoints PATCH (probablement réservés à un rôle
 *    plateforme précis). Aujourd'hui : si `onUpdateExchangeRate` n'est
 *    pas fourni, la table bascule en `'simple'` (lecture seule). Si
 *    fourni, les cellules utilisent `createEditableColumn` mais
 *    l'appel sera rejeté par le trigger PostgreSQL (409/405).
 *
 *    **En production actuelle : ne PAS passer `onUpdateExchangeRate`.**
 *
 * ⚠️ **Actions — `onViewDetails` uniquement** — pas de `onEdit`, pas
 *    de `onDelete`, pas de `onSetEnabled`. La consultation des détails
 *    (dialog) est la seule action possible côté UI.
 *
 * ⚠️ **`currencies` — prop OBLIGATOIRE en pratique** — la page
 *    parente DOIT passer `currencies={useEnabledCurrencies().data}`.
 *    Le composant a un défaut `= []` (safe for React), mais sans
 *    données, les noms et filtres facettés `baseCurrency` /
 *    `quoteCurrency` ne sont pas résolus (dégradation gracieuse). En
 *    pratique, la page attend
 *    `currencies.data` avant de rendre la table (ou `keepPreviousData`
 *    garde la dernière liste pendant un refetch).
 *
 *    **Pourquoi une prop et pas `useEnabledCurrencies()` interne ?** —
 *    La page charge déjà `useEnabledCurrencies()` pour :
 *      1. les noms et faceted filters de la table ;
 *      2. les selects du `<ConvertAmountFlow>` (convertisseur).
 *    Passer par prop évite un double-fetch et centralise le cache
 *    TanStack Query (une seule clé `['reference','currencies','enabled']`).
 *
 * Dépend de :
 *   - `@workspace/contracts` (`CurrencyResponse`, `ExchangeRateResponse`,
 *     `ExchangeRateResponseSource`, `ExchangeRatesControllerListQuery`)
 *   - `@/components/tables/types` (`CursorState`)
 */

import type {
  CurrencyResponse,
  ExchangeRateResponse,
  ExchangeRateResponseSource,
  ExchangeRatesControllerListQuery,
} from '@workspace/contracts';

import type { CursorState } from '@/components/tables/types';

// ════════════════════════════════════════════════════════════════════════════
// SOURCES (vocabulaire UI)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sources supportées par le contrat OpenAPI.
 *
 * `satisfies` garantit que chaque valeur reste compatible avec l'enum
 * généré sans redéfinir son type.
 */
export const EXCHANGE_RATE_SOURCES = [
  'fixed_parity',
  'central_bank',
  'provider',
  'manual',
] as const satisfies readonly ExchangeRateResponseSource[];

/** Union des sources affichées dans le filtre facetté. */
export type ExchangeRateSource = (typeof EXCHANGE_RATE_SOURCES)[number];

// ════════════════════════════════════════════════════════════════════════════
// ROW
// ════════════════════════════════════════════════════════════════════════════

/**
 * Row de la table — alias direct du contrat (pas de DTO local parallèle).
 *
 * Champs exposés (rappel contrat) :
 *   - `id`             : UUID
 *   - `baseCurrency`   : ISO 4217 alpha-3
 *   - `quoteCurrency`  : ISO 4217 alpha-3
 *   - `rate`           : NUMERIC sérialisé en string (`0.00152425`)
 *   - `rateDate`       : YYYY-MM-DD
 *   - `source`         : `fixed_parity` | `central_bank` | `provider` | `manual`
 *   - `sourceReference`: libellé de la source (BEAC, contrat, etc.)
 *   - `isFixed`        : parité fixe officielle
 *   - `recordedBy`     : UUID user ou `null` (automatisme)
 *   - `recordedAt`     : ISO datetime
 */
export type ExchangeRateRow = ExchangeRateResponse;

// ════════════════════════════════════════════════════════════════════════════
// QUERY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Query de la table — alias direct du contrat OpenAPI.
 *
 * Champs consommés par `useExchangeRates(...)` :
 *   - `limit`, `cursor` (pagination keyset `rateDate DESC, id DESC`)
 *   - `baseCurrency`, `quoteCurrency`, `source`
 *   - `rateDateFrom`, `rateDateTo` (YYYY-MM-DD, inclusifs)
 */
export type ExchangeRatesTableQuery = ExchangeRatesControllerListQuery;

// ════════════════════════════════════════════════════════════════════════════
// PATCH LOCAL (édition future)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Patch local pour la variante `'editable'`.
 *
 * ⚠️ **N'existe pas dans le contrat OpenAPI** — le trigger
 *    `reject_mutation` bloque toute écriture. Ce type est une
 *    **préparation** pour l'intégration future. Les seuls champs
 *    modifiables (s'ils étaient autorisés) sont `rate` et
 *    `sourceReference` — les autres sont sémantiquement immuables
 *    (`id`, `baseCurrency`, `quoteCurrency`, `rateDate`, `source`,
 *    `isFixed`, `recordedBy`, `recordedAt`).
 *
 * ⚠️ **Ne PAS câbler en production** — l'appel échouera 409/405.
 */
export interface LocalExchangeRatePatch {
  /** Taux décimal (NUMERIC sérialisé en string). */
  rate?: string;
  /** Référence officielle de la source. */
  sourceReference?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// ACTIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks d'actions de ligne.
 *
 * ⚠️ **`onViewDetails` UNIQUEMENT** — pas d'edit, pas de delete, pas de
 *    setEnabled (table append-only).
 */
export interface ExchangeRateRowActions {
  /** Ouvre le détail (dialog) — seule action supportée. */
  onViewDetails?: (rate: ExchangeRateRow) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// COLONNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration de visibilité des colonnes.
 *
 * Chaque flag à `false` retire la colonne. Toutes les colonnes de la
 * table `exchange_rates`, y compris l'ID et les métadonnées de
 * traçabilité, sont visibles par défaut.
 */
export interface ExchangeRateColumnConfig {
  showBaseCurrency?: boolean;
  showQuoteCurrency?: boolean;
  showRate?: boolean;
  showRateDate?: boolean;
  showSource?: boolean;
  showSourceReference?: boolean;
  showFixed?: boolean;
  showRecordedBy?: boolean;
  showRecordedAt?: boolean;
  showActions?: boolean;
}

/**
 * Options du hook `useExchangeRateColumns`.
 *
 * Deux variantes :
 *   - `'simple'` (défaut) — toutes colonnes en lecture seule.
 *   - `'editable'` — **préparation uniquement**, `rate` et
 *     `sourceReference` deviennent éditables inline SI
 *     `onUpdateExchangeRate` est fourni. Le backend rejette toute
 *     écriture (trigger append-only).
 */
export interface ExchangeRateColumnsOptions {
  actions?: ExchangeRateRowActions;
  /** Devises chargées par la page pour afficher les noms associés aux codes. */
  currencies?: CurrencyResponse[];
  variant?: 'simple' | 'editable';
  /**
   * Callback de sauvegarde inline. **N'existe pas dans l'API
   * actuelle** (append-only). Si fourni, active la variante
   * `'editable'` — mais l'appel échouera côté backend (trigger
   * `reject_mutation` → 409/405).
   *
   * **Laisser `undefined` en production actuelle.**
   */
  onUpdateExchangeRate?: (rate: ExchangeRateRow, body: LocalExchangeRatePatch) => Promise<void>;
  columnConfig?: ExchangeRateColumnConfig;
}

// ════════════════════════════════════════════════════════════════════════════
// TABLE (prop-driven)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<ExchangeRatesTable>`.
 *
 * **Contrat parent → enfant** (identique à `CountriesTable` /
 * `TaxAuthoritiesTable` / `IdentifierSchemesTable`) : la page possède
 * `query` (source de vérité), la table émet des intentions via
 * `onQueryChange`.
 */
export interface ExchangeRatesTableProps {
  /** Page courante de rows. */
  data: ExchangeRateRow[];
  /** Query active (source de vérité = parent). */
  query: ExchangeRatesTableQuery;
  /** Curseur de la page suivante, `null` sur la dernière. */
  nextCursor: string | null;
  /** Fetch en cours. */
  isLoading?: boolean;
  /** Change la query (filtres, dates, limite, curseur). */
  onQueryChange: (query: ExchangeRatesTableQuery) => void;
  /** Masque les facettes de devises lorsqu’une page est scoppée à une paire. */
  showCurrencyFilters?: boolean;

  /**
   * Devises actives — passées par le parent (déjà chargées pour le
   *    convert flow). Servent à afficher les noms et alimenter les
   *    faceted filters `baseCurrency` / `quoteCurrency`.
   *
   * ⚠️ Si absent ou vide → les noms ne sont pas résolus et les deux
   *    faceted filters devises ne s'affichent pas. Les codes restent
   *    visibles; les filtres `source` et dates restent disponibles.
   */
  currencies?: CurrencyResponse[];

  /** Actions de ligne (view uniquement). */
  actions?: ExchangeRateRowActions;
  /** Clic sur une row (hors action) — ouvre le détail. */
  onRowClick?: (rate: ExchangeRateRow) => void;
  /** Active l'édition inline (préparation — voir JSDoc de fichier). */
  onUpdateExchangeRate?: (rate: ExchangeRateRow, body: LocalExchangeRatePatch) => Promise<void>;

  /** Visibilité par colonne. */
  columnConfig?: ExchangeRateColumnConfig;

  className?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyMessage?: string;
  skeletonRows?: number;
}

/** State de pagination keyset — ré-exporté pour clarté des consommateurs. */
export type { CursorState };
