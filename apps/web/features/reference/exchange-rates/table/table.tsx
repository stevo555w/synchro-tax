'use client';

/**
 * Rôle : **Table des taux de change — prop-driven**. Reçoit TOUTES ses
 * données et callbacks du parent
 * (`app/[locale]/(app)/admin/reference/exchange-rates/page.tsx`) et
 * gère uniquement son **UI interne** :
 *
 *   - **faceted filters** (`source`, `baseCurrency`, `quoteCurrency`),
 *   - **plage de dates** (deux `<Input type="date" />` dans
 *     `extraActions` du `<DataTable>`, alignés avec la toolbar),
 *   - **pagination keyset** (pile de curseurs visités, reset par
 *     remount via `key={getFilterKey(query)}`),
 *   - configuration des colonnes (`useExchangeRateColumns`),
 *   - rendu de `<DataTable>`.
 *
 * **Architecture finale** (2 composants) :
 *
 *   - **`ExchangeRatesTable`** — wrapper fin qui monte le content avec
 *     une `key={getFilterKey(props.query)}`. Tout changement de filtre
 *     (ou de `limit`) provoque un remount complet : l'état interne
 *     (`cursorState`, dates locales, `filterError`) est réinitialisé
 *     proprement. **Pas de `useEffect` de synchronisation, pas de
 *     détection de "filterKey a changé"** — le remount React est la
 *     source de vérité.
 *
 *   - **`ExchangeRatesTableContent`** — composant interne qui gère le
 *     state (curseur, dates locales, erreur de validation) et le
 *     rendu `<DataTable>` + `extraActions`.
 *
 * **Faceted filters** :
 *   - `source` — 4 options statiques (`EXCHANGE_RATE_SOURCES`).
 *   - `baseCurrency` — options depuis `currencies` (prop parent).
 *   - `quoteCurrency` — idem.
 *
 * **Plage de dates — pourquoi `extraActions` et pas `facetedFilters`** —
 *   `FacetedFilterConfig` ne gère que des options discrètes
 *   (`{ value, label }[]`). Les dates sont des valeurs **continues** :
 *   il faut deux `<Input type="date" />` + un bouton « Appliquer »
 *   (validation de plage avant envoi). Ces contrôles sont injectés
 *   dans `extraActions` du `<DataTable>` (slot toolbar), style aligné
 *   avec la recherche et les autres filtres.
 *
 * **Validation de plage** — si `rateDateFrom > rateDateTo`, on n'appelle
 *   PAS `emitQueryChange` et on affiche `filterError` (rouge, sous la
 *   table). Le bouton « Effacer les dates » réinitialise les deux
 *   bornes et retire le filtre. La validation est locale, le backend
 *   revalide (Zod).
 *
 * **Recherche textuelle — désactivée** — `disableLocalSearch: true` et
 *   `showSearch={false}`. L'API n'expose pas de `q` pour
 *   `exchange_rates`. Les filtres discrets (source, devises) et la
 *   plage de dates couvrent le besoin.
 *
 * **Pagination keyset — `emitQueryChange` efface toujours `cursor`** —
 *   contrairement à `CountriesTable` où la logique est conditionnelle,
 *   ici `emitQueryChange` supprime systématiquement `cursor`. Combiné
 *   au remount par `key`, l'état est totalement frais à chaque
 *   changement de filtre/limit. **`handlePageChange` n'utilise PAS
 *   `emitQueryChange`** — il passe le curseur mémorisé directement à
 *   `onQueryChange`, sans reset.
 *
 * **`getFilterKey` — `limit` INCLUS** — un changement de limite change
 *   la pagination (retour à la première page). Inclure `limit` dans la
 *   clé déclenche un remount au changement de limite, ce qui est
 *   **souhaitable** (les curseurs mémorisés deviendraient invalides de
 *   toute façon).
 *
 * ⚠️ **`currencies` — prop, pas hook** — la page charge déjà
 *    `useEnabledCurrencies()` pour le convert flow. Passer par prop
 *    évite un double-fetch et garantit une seule clé TanStack Query
 *    (`['reference','currencies','enabled']`). Si `currencies` est
 *    vide, les faceted filters devises ne s'affichent pas
 *    (dégradation gracieuse) — les filtres `source` et dates restent.
 *
 * ⚠️ **`externalFilters` inclut les dates** — même si les dates sont
 *    gérées par `extraActions` (inputs), on les expose aussi dans
 *    `externalFilters` pour que les **chips actifs** s'affichent dans
 *    la toolbar. `onFiltersChange` N'EST PAS appelé pour les dates
 *    (les inputs gèrent le changement), mais les chips reflètent
 *    l'état actif.
 *
 * ⚠️ **`columnConfig` supporté** — passé à `useExchangeRateColumns`.
 *    Permet au parent de masquer les colonnes de traçabilité ou d'identité.
 *
 * ⚠️ **`onUpdateExchangeRate` — non supporté en pratique** — le type
 *    l'expose (préparation), mais la table ne le câble pas : la
 *    variante `'editable'` n'est jamais activée (append-only, trigger
 *    `reject_mutation` rejette 409/405). Si besoin futur, rajouter
 *    `variant: onUpdateExchangeRate ? 'editable' : 'simple'` dans
 *    l'appel à `useExchangeRateColumns`.
 *
 * ⚠️ **A11y** — héritée de `<DataTable>` (`aria-sort`, `aria-busy`,
 *    `aria-pressed` sur les filtres). Les inputs date ont `<Label>`
 *    associés par `htmlFor`. `filterError` a `role="alert"` pour
 *    annonce lecteur d'écran.
 *
 * ⚠️ **i18n — `admin.reference.exchangeRates.*`** — clés utilisées :
 *      - `filters.{source,baseCurrency,quoteCurrency}`
 *      - `filters.{dateFrom,dateTo,clearDates}`
 *      - `sources.{fixed_parity,central_bank,provider,manual}`
 *      - `pagination.{limit,page}`
 *      - `actions.{applyFilters,viewDetails}`
 *      - `validation.invalidDateRange`
 *      - `empty.{title,description}`
 *      - `table.searchPlaceholder` (masqué — clé existante pour
 *        compatibilité)
 *
 * Dépend de :
 *   - `react` (`useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`CoinsDollarIcon` — empty state)
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/input` (`Input`)
 *   - `@workspace/ui/components/label` (`Label`)
 *   - `@/components/tables/data-table` (`DataTable`)
 *   - `@/components/tables/types` (`CursorState`, `FacetedFilterConfig`)
 *   - `./columns` (`useExchangeRateColumns`)
 *   - `./types` (`EXCHANGE_RATE_SOURCES`, `ExchangeRatesTableProps`,
 *     `ExchangeRatesTableQuery`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/reference/exchange-rates/page.tsx`
 */

import * as React from 'react';
import { CoinsDollarIcon, Exchange01Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { Label } from '@workspace/ui/components/label';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { useExchangeRateColumns } from './columns';
import { EXCHANGE_RATE_SOURCES } from './types';
import type { ExchangeRatesTableProps, ExchangeRatesTableQuery } from './types';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/** Options du sélecteur de limite par page. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Produit une clé stable des filtres + limit, SANS curseur.
 *
 * Cette clé est utilisée de deux manières :
 *   1. `key={getFilterKey(props.query)}` sur le wrapper — provoque un
 *      remount complet du content à chaque changement de filtre/limit.
 *      Reset propre de `cursorState`, des dates locales et de
 *      `filterError`.
 *   2. Sérialisation dans un ordre FIXE (jamais d'ordre d'insertion JS).
 *      Sans ça, `{ baseCurrency: 'EUR', source: 'manual' }` et
 *      `{ source: 'manual', baseCurrency: 'EUR' }` produiraient des
 *      clés différentes alors qu'elles sont sémantiquement identiques.
 *
 * ⚠️ **`limit` INCLUS** — un changement de limite change la pagination
 *    (retour à la première page). Inclure `limit` déclenche le remount
 *    au changement de limite, ce qui est **correct** : les curseurs
 *    mémorisés deviendraient invalides avec un nouveau page size.
 *
 * ⚠️ **`cursor` EXCLU** — c'est la pagination elle-même, pas un filtre.
 *    Inclure `cursor` provoquerait un remount à CHAQUE navigation
 *    (prev/next), ce qui réinitialiserait la pile de curseurs et
 *    empêcherait le retour arrière.
 */
function getFilterKey(query: ExchangeRatesTableQuery): string {
  return JSON.stringify({
    baseCurrency: query.baseCurrency ?? '',
    quoteCurrency: query.quoteCurrency ?? '',
    rateDateFrom: query.rateDateFrom ?? '',
    rateDateTo: query.rateDateTo ?? '',
    source: query.source ?? '',
    limit: query.limit ?? 50,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PUBLIC — wrapper à clé
// ════════════════════════════════════════════════════════════════════════════

/**
 * Table des taux de change — prop-driven.
 *
 * **Rôle du wrapper** — Le wrapper ne fait qu'ajouter une
 * `key={getFilterKey(props.query)}` sur le content. Tout changement de
 * filtre (ou de `limit`) provoque un remount complet, ce qui
 * réinitialise proprement :
 *   - `cursorState` (pile de curseurs),
 *   - les dates locales des inputs,
 *   - `filterError`.
 *
 * Cette approche remplace la détection "filterKey a changé" via
 * `useEffect` — le remount React est la source de vérité, plus simple,
 * plus prévisible, plus performant (pas de reconciliation d'état).
 *
 * @param props — voir `ExchangeRatesTableProps`.
 * @returns `<ExchangeRatesTableContent>` monté avec une clé dérivée des filtres.
 */
export function ExchangeRatesTable(props: ExchangeRatesTableProps): React.JSX.Element {
  return <ExchangeRatesTableContent key={getFilterKey(props.query)} {...props} />;
}

ExchangeRatesTable.displayName = 'ExchangeRatesTable';

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT INTERNE — state + rendu
// ════════════════════════════════════════════════════════════════════════════

/**
 * Content remonté à chaque changement de filtre (via le wrapper).
 *
 * **State local** (réinitialisé à chaque remount) :
 *   - `cursorState` — pile de curseurs pour la pagination keyset.
 *   - `rateDateFrom` / `rateDateTo` — valeurs des inputs date (avant
 *     application via le bouton « Appliquer »). Ne PAS confondre avec
 *     `query.rateDateFrom` / `query.rateDateTo` qui sont les valeurs
 *     **appliquées** (envoyées au backend).
 *   - `filterError` — message d'erreur de validation (plage inversée).
 */
function ExchangeRatesTableContent({
  data,
  query,
  nextCursor,
  onQueryChange,
  showCurrencyFilters = true,
  actions,
  currencies = [],
  onRowClick,
  isLoading = false,
  skeletonRows = 8,
  className,
  emptyTitle,
  emptyDescription,
  columnConfig,
  onUpdateExchangeRate,
  // ⚠️ `emptyMessage` est redondant avec emptyTitle + emptyDescription.
}: ExchangeRatesTableProps): React.JSX.Element {
  const t = useTranslations('admin.reference.exchangeRates');

  // ── Miroir de `query` pour identité stable de `emitQueryChange` ────
  //
  // ⚠️ `queryRef.current` est mis à jour à chaque render de `query`.
  //    `emitQueryChange` lit `queryRef.current` au moment de l'appel
  //    (dernier query), pas la `query` capturée dans la closure. Sans
  //    ça, `emitQueryChange` dépendrait de `query` et changerait
  //    d'identité à chaque render → rerenders superflus du parent.
  const queryRef = React.useRef(query);
  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  // ── Pagination keyset ─────────────────────────────────────────────
  //
  // `filterKey` n'est plus vérifié à chaque render (le wrapper remonte
  // tout à chaque changement de filtre). L'état est donc toujours
  // cohérent — pas besoin de `activeCursorState` calculé.
  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });

  // ── Dates locales (inputs avant application) ──────────────────────
  //
  // ⚠️ Différent de `query.rateDateFrom` / `query.rateDateTo` — ces
  //    valeurs ne sont envoyées au backend qu'après clic sur
  //    « Appliquer ». Permet à l'utilisateur de saisir les deux bornes
  //    avant validation (si la plage est inversée, on bloque).
  const [rateDateFrom, setRateDateFrom] = React.useState(query.rateDateFrom ?? '');
  const [rateDateTo, setRateDateTo] = React.useState(query.rateDateTo ?? '');
  const [filterError, setFilterError] = React.useState<string | null>(null);

  // ── Colonnes ──────────────────────────────────────────────────────
  const columns = useExchangeRateColumns({
    actions,
    columnConfig,
    currencies,
    onUpdateExchangeRate,
    variant: onUpdateExchangeRate ? 'editable' : 'simple',
  });

  // ── Émission de changements de query ──────────────────────────────
  //
  // ⚠️ `cursor: undefined` TOUJOURS — tout appel à `emitQueryChange`
  //    est un changement de filtre (ou limit), donc on repart de la
  //    première page. Combiné au remount par `key`, l'état est
  //    totalement frais. Aucune autre logique conditionnelle nécessaire.
  const emitQueryChange = React.useCallback(
    (patch: Partial<ExchangeRatesTableQuery>) => {
      const nextQuery: ExchangeRatesTableQuery = {
        ...queryRef.current,
        ...patch,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      const nextFilterKey = getFilterKey(nextQuery);
      setCursorState({
        filterKey: nextFilterKey,
        pageIndex: 0,
        cursors: [undefined],
      });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  // ── Options pour les faceted filters devises ──────────────────────
  const currencyOptions = React.useMemo(
    () =>
      currencies.map((currency) => ({
        value: currency.code,
        label: `${currency.code} — ${currency.name}`,
        icon: CoinsDollarIcon,
      })),
    [currencies],
  );

  // ── Faceted filters ───────────────────────────────────────────────
  //
  // Le tableau est construit dynamiquement :
  //   - `baseCurrency` et `quoteCurrency` dépendent de `currencies`
  //     (si vide, ils ne s'affichent pas — dégradation gracieuse) ;
  //   - `source` a des options statiques, toujours présent.
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(() => {
    const filters: FacetedFilterConfig[] = [];
    if (showCurrencyFilters && currencyOptions.length > 0) {
      filters.push(
        {
          columnId: 'baseCurrency',
          title: t('filters.baseCurrency'),
          singleSelect: true,
          options: currencyOptions,
        },
        {
          columnId: 'quoteCurrency',
          title: t('filters.quoteCurrency'),
          singleSelect: true,
          options: currencyOptions,
        },
      );
    }
    filters.push({
      columnId: 'source',
      title: t('filters.source'),
      singleSelect: true,
      options: EXCHANGE_RATE_SOURCES.map((source) => ({
        value: source,
        label: t(`sources.${source}`),
        icon: Exchange01Icon,
      })),
    });
    return filters;
  }, [currencyOptions, showCurrencyFilters, t]);

  // ── Filtres externes actifs (chips dans la toolbar) ───────────────
  //
  // ⚠️ Inclut les dates pour afficher les chips actifs dans la
  //    toolbar. `onFiltersChange` n'est PAS appelé pour les dates
  //    (les inputs gèrent leur propre cycle), mais les chips reflètent
  //    l'état appliqué.
  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      baseCurrency: query.baseCurrency ? [query.baseCurrency] : [],
      quoteCurrency: query.quoteCurrency ? [query.quoteCurrency] : [],
      source: query.source ? [query.source] : [],
      rateDateFrom: query.rateDateFrom ? [query.rateDateFrom] : [],
      rateDateTo: query.rateDateTo ? [query.rateDateTo] : [],
    }),
    [query.baseCurrency, query.quoteCurrency, query.rateDateFrom, query.rateDateTo, query.source],
  );

  // ── Handlers filtres facettés ─────────────────────────────────────
  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      emitQueryChange({
        baseCurrency: filters.baseCurrency?.[0],
        quoteCurrency: filters.quoteCurrency?.[0],
        source: filters.source?.[0] as ExchangeRatesTableQuery['source'] | undefined,
      });
    },
    [emitQueryChange],
  );

  // ── Handlers dates ────────────────────────────────────────────────
  //
  // ⚠️ Validation locale AVANT envoi : si les deux dates sont
  //    fournies et que `from > to`, on affiche `filterError` et on
  //    NE modifie PAS la query. Le backend revalide de toute façon
  //    (Zod), mais on évite un aller-retour inutile.
  const handleApplyDates = React.useCallback(() => {
    setFilterError(null);
    if (rateDateFrom && rateDateTo && rateDateFrom > rateDateTo) {
      setFilterError(t('validation.invalidDateRange'));
      return;
    }
    emitQueryChange({
      rateDateFrom: rateDateFrom || undefined,
      rateDateTo: rateDateTo || undefined,
    });
  }, [emitQueryChange, rateDateFrom, rateDateTo, t]);

  const handleClearDates = React.useCallback(() => {
    setRateDateFrom('');
    setRateDateTo('');
    setFilterError(null);
    emitQueryChange({
      rateDateFrom: undefined,
      rateDateTo: undefined,
    });
  }, [emitQueryChange]);

  // ── Reset global (filtres + dates) ────────────────────────────────
  const handleResetFilters = React.useCallback(() => {
    setRateDateFrom('');
    setRateDateTo('');
    setFilterError(null);
    emitQueryChange({
      baseCurrency: undefined,
      quoteCurrency: undefined,
      rateDateFrom: undefined,
      rateDateTo: undefined,
      source: undefined,
    });
  }, [emitQueryChange]);

  // ── Pagination keyset ─────────────────────────────────────────────
  //
  // ⚠️ N'utilise PAS `emitQueryChange` — pas de reset de la pile.
  //    Modifie directement `cursorState` avec le curseur mémorisé.
  const handlePageChange = React.useCallback(
    (targetPageIndex: number) => {
      if (
        targetPageIndex < 0 ||
        targetPageIndex > cursorState.pageIndex + 1 ||
        (targetPageIndex > cursorState.pageIndex && !nextCursor)
      ) {
        return;
      }

      const cursors = [...cursorState.cursors];
      if (targetPageIndex > cursorState.pageIndex && nextCursor) {
        cursors[targetPageIndex] = nextCursor;
      }

      const cursor = cursors[targetPageIndex];
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });

      const nextQuery: ExchangeRatesTableQuery = {
        ...queryRef.current,
        cursor,
      };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [cursorState, filterKey, nextCursor, onQueryChange],
  );

  // ── Limite de page (options + custom) ─────────────────────────────
  const currentLimit = query.limit ?? 50;
  const pageLimitOptions = (PAGE_LIMIT_OPTIONS as readonly number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);

  // ── Slot `extraActions` — inputs date + bouton Appliquer ──────────
  //
  // ⚠️ Rendu comme children de la toolbar `<DataTable>`, à droite de
  //    la recherche et des filtres facettés. Styles alignés (`h-9`,
  //    `text-xs` sur les labels).
  const extraActions = (
    <div className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <Label htmlFor="exchange-rate-date-from" className="text-muted-foreground text-xs">
          {t('filters.dateFrom')}
        </Label>
        <Input
          id="exchange-rate-date-from"
          type="date"
          value={rateDateFrom}
          onChange={(event) => setRateDateFrom(event.target.value)}
          className="h-9 w-36"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="exchange-rate-date-to" className="text-muted-foreground text-xs">
          {t('filters.dateTo')}
        </Label>
        <Input
          id="exchange-rate-date-to"
          type="date"
          value={rateDateTo}
          onChange={(event) => setRateDateTo(event.target.value)}
          className="h-9 w-36"
        />
      </div>
      <Button type="button" size="sm" className="h-9" onClick={handleApplyDates}>
        {t('actions.applyFilters')}
      </Button>
      {(query.rateDateFrom || query.rateDateTo || rateDateFrom || rateDateTo) && (
        <Button type="button" variant="ghost" size="sm" className="h-9" onClick={handleClearDates}>
          {t('filters.clearDates')}
        </Button>
      )}
    </div>
  );

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <div className={className}>
      <DataTable
        data={data}
        columns={columns}
        enableRowSelection={false}
        enableToolbar
        showSearch={false}
        extraActions={extraActions}
        facetedFilters={facetedFilters}
        externalFilters={externalFilters}
        onFiltersChange={handleFiltersChange}
        disableLocalFilters
        onResetFilters={handleResetFilters}
        enablePagination
        manualPagination
        paginationMode="cursor"
        defaultPageSize={50}
        pageSizeOptions={pageLimitOptions}
        pageIndex={cursorState.pageIndex}
        pageSize={currentLimit}
        hasNextPage={Boolean(nextCursor)}
        paginationLoading={isLoading}
        pageSizeLabel={t('pagination.limit')}
        pageLabel={t('pagination.page', {
          current: cursorState.pageIndex + 1,
        })}
        onPageChange={handlePageChange}
        onPageSizeChange={(limit) => emitQueryChange({ limit })}
        isLoading={isLoading}
        skeletonRows={skeletonRows}
        onRowClick={onRowClick}
        emptyTitle={emptyTitle ?? t('empty.title')}
        emptyDescription={emptyDescription ?? t('empty.description')}
        emptyIcon={CoinsDollarIcon}
      />
      {filterError && (
        <p role="alert" className="text-destructive mt-3 text-sm">
          {filterError}
        </p>
      )}
    </div>
  );
}
