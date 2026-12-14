'use client';

/**
 * Rôle : **Table d'administration des administrations fiscales —
 * prop-driven**. Reçoit les lignes, la query et les callbacks du parent
 * (`app/[locale]/(app)/admin/reference/tax-authorities/page.tsx`) et
 * gère uniquement son **UI interne** :
 *
 *   - debounce de recherche (350 ms),
 *   - pagination keyset (pile de curseurs visités),
 *   - faceted filters UI (`kind` + `countryCode`),
 *   - configuration des colonnes (`useTaxAuthorityColumns`),
 *   - options de pays activés via `useEnabledCountries` (cache TanStack partagé),
 *   - rendu de `<DataTable>`.
 *
 * **Contrat avec le parent** — identique à `<CountriesTable>` :
 *
 *   ```
 *   Parent (page)                          Enfant (TaxAuthoritiesTable)
 *   ──────────────────────────────────────────────────────────────────
 *   query           ──────── props ─────► query + onQueryChange
 *   data            ──────── props ─────► data
 *   nextCursor      ──────── props ─────► nextCursor
 *   isLoading       ──────── props ─────► isLoading
 *   mutations       ──────── props ─────► actions + onUpdateTaxAuthority
 *                   ◄──── onQueryChange ──── filter/search/limit change
 *                   ◄──── onUpdateTaxAuthority ── inline save
 *                   ◄──── onRowClick     ──── route détail
 *   ```
 *
 * **State interne** (NON exposé) :
 *
 *   - `searchValue` — frappes courantes, débouncées vers `query.q`
 *     via `onQueryChange` après 350 ms. Empêche l'input de perdre la
 *     frappe pendant le debounce.
 *
 *   - `cursorState` — pile de curseurs visités, mémorisée par index
 *     de page. `filterKey` (filtres et taille de page, hors curseur)
 *     remet la navigation à la première page lorsqu’il change.
 *
 *   - `queryRef` — miroir de `query` (props) pour identité stable de
 *     `emitQueryChange`. Évite le cycle infini : sans ce ref,
 *     `emitQueryChange` changerait d'identité à chaque render (car
 *     `query` change), relançant le debounce → boucle.
 *
 * **Pagination keyset** — la pile n'est **jamais tronquée** au retour
 * arrière : un prev/next réutilise les curseurs mémorisés, donc pas de
 * re-fetch de la page 1. Un **changement de filtre ou de limite** reset la
 * pile (`emitQueryChange` remet `cursors=[undefined]`,
 * `pageIndex=0`). `handlePageChange` NE passe PAS par
 * `emitQueryChange` — il appelle `onQueryChange` avec le curseur
 * mémorisé sans reset.
 *
 * **Faceted filters** :
 *   - `kind` — 5 options statiques (`TAX_AUTHORITY_KINDS`, définies dans `./types`).
 *   - `countryCode` — options dynamiques via `useEnabledCountries()`.
 *     La table les utilise pour la facette; `columns.tsx` utilise le
 *     même hook pour les tooltips de pays et TanStack Query mutualise
 *     le cache.
 *
 * ⚠️ **`filterKey` — sérialisation stable** — les filtres sont
 *    sérialisés dans un ordre FIXE (pas d'ordre d'insertion JS). Sans
 *    ça, `{ q: 'foo', kind: 'tax' }` et `{ kind: 'tax', q: 'foo' }`
 *    produiraient des clés différentes ⇒ reset intempestif de la
 *    pile de curseurs.
 *
 * ⚠️ **Reset de navigation** — une nouvelle recherche, facette ou
 *    limite efface le curseur et redémarre la pagination. Les
 *    changements de page, eux, réutilisent les curseurs mémorisés.
 *
 * ⚠️ **A11y** — la table hérite de `<DataTable>` qui gère
 *    `aria-sort` et `aria-busy`. La recherche a `aria-label`, les
 *    faceted filters sont des boutons `aria-pressed`.
 *
 * ⚠️ **i18n — `admin.reference.taxAuthorities.*`** — clés utilisées :
 *      - `filters.kind`, `filters.country`
 *      - `kinds.{tax,customs,social_security,treasury,other}`
 *      - `actions.create`
 *      - `table.{searchPlaceholder,emptyTitle,emptyDescription,emptySearchTitle,emptySearchDescription}`
 *      - `pagination.{limit,page}`
 *      - `actions.viewDetails`, `actions.edit`, `actions.delete`
 *
 * Dépend de :
 *   - `react` (`useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`)
 *   - `next-intl` (`useTranslations`)
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `@/components/tables/data-table` (`DataTable`)
 *   - `@/components/tables/types` (`CursorState`, `FacetedFilterConfig`)
 *   - `@/features/reference/hooks` (`useEnabledCountries`)
 *   - `./columns` (`useTaxAuthorityColumns`)
 *   - `./types` (`TAX_AUTHORITY_KINDS`, props, query et kind)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/reference/tax-authorities/page.tsx`
 */

import * as React from 'react';
import { BankIcon, Flag02Icon } from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';
import { ErrorState } from '@/components/common/error-state';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { useCountry, useEnabledCountries } from '@/features/reference/hooks';

import { useTaxAuthorityColumns } from './columns';
import { TAX_AUTHORITY_KINDS } from './types';
import type { TaxAuthoritiesTableProps, TaxAuthoritiesTableQuery } from './types';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/** Options du sélecteur de limite par page. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/** Délai de debounce de la recherche (ms). */
const SEARCH_DEBOUNCE_MS = 350;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sérialise les filtres et la limite dans un ordre stable, sans curseur.
 * La limite fait partie de la clé car un changement de taille de page
 * repart de la première page; le curseur courant ne doit pas identifier
 * un jeu de filtres.
 *
 * @param query Paramètres contrôlés par la page parente.
 * @returns Clé stable de la combinaison de filtres et de limite.
 */
function getFilterKey(query: TaxAuthoritiesTableQuery): string {
  return JSON.stringify([
    query.q ?? '',
    query.kind ?? '',
    query.countryCode ?? '',
    query.limit ?? 50,
  ]);
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Table d'administration des administrations fiscales — prop-driven.
 *
 * @param props Données déjà chargées, query contrôlée, callbacks métier
 *   et options d’affichage.
 * @returns Barre de recherche/filtres et table à pagination keyset.
 */
export function TaxAuthoritiesTable(props: TaxAuthoritiesTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    pageIndex,
    onPageChange,
    onPageSizeChange,
    searchValue: controlledSearchValue,
    onSearchChange,
    onQueryChange,
    showCountryFilter = true,
    actions,
    onRowClick,
    onUpdateTaxAuthority,
    columnConfig,
    className,
    emptyTitle,
    emptyDescription,
    emptyMessage,
    skeletonRows = 8,
  } = props;

  const t = useTranslations('admin.reference.taxAuthorities');
  const displayLocale = useLocale();

  // ── Recherche contrôlée localement, puis transmise au backend ─────
  const [internalSearchValue, setInternalSearchValue] = React.useState(query.q ?? '');
  const searchValue = controlledSearchValue ?? internalSearchValue;
  const handleSearchChange = onSearchChange ?? setInternalSearchValue;

  // ── Miroir de query pour callbacks stables et événements rapprochés ─
  const queryRef = React.useRef(query);

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  // ── Pagination keyset ─────────────────────────────────────────────
  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });

  /**
   * État de curseur effectif — recalculé à chaque render pour
   * neutraliser les états obsolètes quand le filtre change.
   *
   * ⚠️ Si `filterKey` change, on renvoie un état neuf index 0 ⇒ les
   *    curseurs mémorisés de l'ancien filtre sont ignorés (mais pas
   *    perdus — l'ancien `cursorState` reste en state, prêt à être
   *    réutilisé si l'utilisateur revient au filtre précédent).
   */
  const activeCursorState = React.useMemo<CursorState>(
    () =>
      cursorState.filterKey === filterKey
        ? cursorState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [cursorState, filterKey],
  );
  const currentPageIndex = pageIndex ?? activeCursorState.pageIndex;

  // ── Émission de changements de query ──────────────────────────────
  const emitQueryChange = React.useCallback(
    (patch: Partial<TaxAuthoritiesTableQuery>) => {
      const next: TaxAuthoritiesTableQuery = {
        ...queryRef.current,
        ...patch,
        cursor: undefined,
      };
      queryRef.current = next;
      const nextFilterKey = getFilterKey(next);
      setCursorState({ filterKey: nextFilterKey, pageIndex: 0, cursors: [undefined] });
      onQueryChange(next);
    },
    [onQueryChange],
  );

  // ── Debounce de la recherche ──────────────────────────────────────
  React.useEffect(() => {
    if (controlledSearchValue !== undefined || onSearchChange) return;
    const normalizedSearch = searchValue.trim();
    if (normalizedSearch === (query.q ?? '')) return;
    const timer = window.setTimeout(
      () => emitQueryChange({ q: normalizedSearch || undefined }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [controlledSearchValue, emitQueryChange, onSearchChange, query.q, searchValue]);

  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      kind: query.kind ? [query.kind] : [],
      countryCode: query.countryCode ? [query.countryCode] : [],
    }),
    [query.countryCode, query.kind],
  );

  // ── Pagination keyset indexée, comme le contrat partagé DataTable ─
  const handlePageChange = React.useCallback(
    (targetPageIndex: number) => {
      if (
        targetPageIndex < 0 ||
        targetPageIndex > currentPageIndex + 1 ||
        (targetPageIndex > currentPageIndex && !nextCursor)
      ) {
        return;
      }

      if (onPageChange) {
        onPageChange(targetPageIndex);
        return;
      }

      const cursors = [...activeCursorState.cursors];
      if (targetPageIndex > currentPageIndex && nextCursor) {
        cursors[targetPageIndex] = nextCursor;
      }

      const cursor = cursors[targetPageIndex];
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      const nextQuery = { ...queryRef.current, cursor };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [activeCursorState, currentPageIndex, filterKey, nextCursor, onPageChange, onQueryChange],
  );

  // ── Options pour le faceted filter pays ───────────────────────────
  const countries = useEnabledCountries();
  const selectedCountryQuery = useCountry(query.countryCode ?? '', {
    enabled:
      showCountryFilter &&
      Boolean(query.countryCode) &&
      !countries.isPending &&
      !(countries.data ?? []).some((country) => country.code === query.countryCode),
  });
  const countryOptions = React.useMemo(() => {
    const availableCountries = countries.data ?? [];
    const selectedCountry = selectedCountryQuery.data;
    const countriesWithSelection =
      selectedCountry && !availableCountries.some(({ code }) => code === selectedCountry.code)
        ? [...availableCountries, selectedCountry]
        : availableCountries;

    return countriesWithSelection.map((country) => ({
      value: country.code,
      label: getLocalizedCountryName(
        country.code,
        displayLocale,
        displayLocale.startsWith('fr') ? country.nameFr : country.nameEn,
      ),
      icon: Flag02Icon,
      imageUrl: country.logoUrl ?? undefined,
      imageClassName: 'rounded-full',
      imageFit: 'cover' as const,
    }));
  }, [countries.data, displayLocale, selectedCountryQuery.data]);
  const countryFilterError = countries.error ?? selectedCountryQuery.error;
  const countriesFailed = countries.isError;
  const refetchCountries = countries.refetch;
  const refetchSelectedCountry = selectedCountryQuery.refetch;
  const retryCountryOptions = React.useCallback(() => {
    if (countriesFailed) {
      void refetchCountries();
    } else {
      void refetchSelectedCountry();
    }
  }, [countriesFailed, refetchCountries, refetchSelectedCountry]);

  // ── Faceted filters ───────────────────────────────────────────────
  const facetedFilters: FacetedFilterConfig[] = React.useMemo(() => {
    const filters: FacetedFilterConfig[] = [
      {
        columnId: 'kind',
        title: t('filters.kind'),
        singleSelect: true,
        options: TAX_AUTHORITY_KINDS.map((kind) => ({
          value: kind,
          label: t(`kinds.${kind}`),
          icon: BankIcon,
        })),
      },
    ];
    if (showCountryFilter) {
      filters.push({
        columnId: 'countryCode',
        title: t('filters.country'),
        singleSelect: true,
        options: countryOptions,
        isLoading: countries.isFetching || selectedCountryQuery.isFetching,
      });
    }
    return filters;
  }, [t, countryOptions, showCountryFilter, countries.isFetching, selectedCountryQuery.isFetching]);

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const selectedCountry = filters.countryCode?.[0];
      const nextFilters: Partial<TaxAuthoritiesTableQuery> = {
        kind: TAX_AUTHORITY_KINDS.find((kind) => kind === filters.kind?.[0]),
      };

      if (showCountryFilter) {
        nextFilters.countryCode =
          selectedCountry === queryRef.current.countryCode ||
          countryOptions.some((country) => country.value === selectedCountry)
            ? selectedCountry
            : undefined;
      }

      emitQueryChange(nextFilters);
    },
    [countryOptions, emitQueryChange, showCountryFilter],
  );

  const handleResetFilters = React.useCallback(() => {
    handleSearchChange('');
    const reset: Partial<TaxAuthoritiesTableQuery> = {
      q: undefined,
      kind: undefined,
    };
    if (showCountryFilter) reset.countryCode = undefined;
    emitQueryChange(reset);
  }, [emitQueryChange, handleSearchChange, showCountryFilter]);

  // ── Colonnes ──────────────────────────────────────────────────────
  const columns = useTaxAuthorityColumns({
    actions,
    variant: onUpdateTaxAuthority ? 'editable' : 'simple',
    onUpdateTaxAuthority,
    columnConfig,
  });

  const currentLimit = query.limit ?? 50;
  const pageSizeOptions = ([...PAGE_LIMIT_OPTIONS] as number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);
  const isSearchPending = searchValue.trim() !== (query.q ?? '');
  const isTableBusy = isLoading || isSearchPending;

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <div className="min-w-0">
      {showCountryFilter && countryFilterError ? (
        <ErrorState
          error={countryFilterError}
          title={t('filters.country')}
          onRetry={retryCountryOptions}
          isPending={countries.isFetching || selectedCountryQuery.isFetching}
          variant="inline"
          className="mb-3"
        />
      ) : null}
      <DataTable
        data={data}
        columns={columns}
        className={className}
        emptyTitle={query.q ? t('table.emptySearchTitle') : (emptyTitle ?? t('table.emptyTitle'))}
        emptyDescription={
          query.q
            ? t('table.emptySearchDescription')
            : (emptyDescription ?? t('table.emptyDescription'))
        }
        emptyMessage={emptyMessage}
        emptyIcon={BankIcon}
        enableRowSelection={false}
        enablePagination
        manualPagination
        paginationMode="cursor"
        pageSizeOptions={pageSizeOptions}
        pageIndex={currentPageIndex}
        pageSize={currentLimit}
        hasNextPage={Boolean(nextCursor)}
        paginationLoading={isTableBusy}
        pageSizeLabel={t('pagination.limit')}
        pageLabel={t('pagination.page', { current: currentPageIndex + 1 })}
        onPageChange={handlePageChange}
        onPageSizeChange={(limit) => {
          if (onPageSizeChange) onPageSizeChange(limit);
          else emitQueryChange({ limit });
        }}
        isLoading={isTableBusy}
        skeletonRows={skeletonRows}
        facetedFilters={facetedFilters}
        searchColumn="name"
        searchPlaceholder={t('table.searchPlaceholder')}
        searchValue={searchValue}
        onSearchChange={handleSearchChange}
        disableLocalSearch
        externalFilters={externalFilters}
        onFiltersChange={handleFiltersChange}
        disableLocalFilters
        onResetFilters={handleResetFilters}
        onRowClick={onRowClick}
      />
    </div>
  );
}

TaxAuthoritiesTable.displayName = 'TaxAuthoritiesTable';
