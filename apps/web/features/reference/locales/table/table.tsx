'use client';

/**
 * Rôle : **table prop-driven du référentiel des langues**.
 *
 * La page parente possède la query serveur, les données et les effets
 * métier. Ce composant possède seulement l’état transitoire des contrôles,
 * construit les colonnes et remonte les interactions via ses props.
 *
 * **Contrat de données et de recherche**
 *
 * - `query` correspond aux paramètres de liste OpenAPI (`limit`, `cursor`,
 *   `q`, `isEnabled`, `isRtl`).
 * - La recherche conserve la frappe dans `searchValue`, puis transmet
 *   `q` au serveur après 350 ms. Aucun filtrage local n’est appliqué.
 * - Les filtres d’état et de direction sont des sélections uniques. Une
 *   nouvelle recherche ou un filtre modifié efface `cursor` et remet la
 *   pile de navigation à la première page.
 * - Les filtres sont sérialisés par `getFilterKey`, sans curseur; un
 *   changement de filtre invalide donc les curseurs mémorisés.
 *
 * **Pagination keyset**
 *
 * `cursorState.cursors[n]` contient le curseur nécessaire pour relire la
 * page `n`. Le curseur suivant reçu par le parent est mémorisé avant
 * l’avance. Le retour vers une page connue réutilise son curseur; toute
 * navigation impossible (index négatif, saut de page ou absence de
 * `nextCursor`) est ignorée.
 *
 * **Chargement et remise à zéro**
 *
 * L’UI affiche les skeletons lorsque le parent charge ou quand la valeur
 * de recherche saisie ne correspond pas encore à `query.q`. Le reset
 * efface simultanément la saisie et les filtres serveur. `DataTable` est
 * configurée en pagination manuelle et en recherche/filtres non locaux.
 *
 * Dépend de :
 *   - `react` (état local, refs, callbacks et effets de debounce)
 *   - `next-intl` (`admin.reference.locales.*`)
 *   - `@/components/tables/data-table` (rendu, skeleton, contrôles)
 *   - `@/components/tables/types` (`CursorState`, filtres facettés)
 *   - `./columns` (colonnes de langue)
 *   - `./types` (props et query OpenAPI)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/reference/locales/page.tsx`
 *
 * Clés i18n consommées : `filters.enabled`, `filters.direction`,
 * `table.searchPlaceholder`, `table.emptyTitle`, `table.emptyDescription`,
 * `values.enabled`, `values.disabled`, `values.ltr`, `values.rtl`,
 * `actions.create`, `pagination.limit`, `pagination.page`.
 *
 * Ressources DB touchées : lecture de `locales` via la page parente;
 * aucune requête ni mutation n’est déclenchée directement ici.
 * Migrations d'origine : `0004_reference_data`.
 */

import * as React from 'react';
import {
  AlignLeftIcon,
  AlignRightIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  LanguageCircleIcon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { useLocaleColumns } from './columns';
import type { LocalesTableProps, LocalesTableQuery } from './types';

/**
 * Tailles standards proposées par le sélecteur de pagination.
 * Une limite non standard déjà présente dans l’URL reste aussi proposée.
 */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;
/** Délai de regroupement des frappes avant l’émission de `query.q`. */
const SEARCH_DEBOUNCE_MS = 350;

/**
 * Table prop-driven du référentiel des langues.
 *
 * @param props Données de la page et handlers contrôlés; `onUpdateLocale`
 *   active les cellules éditables, tandis que `actions` configure le menu.
 * @returns Barre d’outils et table, avec skeleton pendant le chargement.
 *
 * @example
 * ```tsx
 * <LocalesTable
 *   data={items}
 *   query={query}
 *   nextCursor={nextCursor}
 *   onQueryChange={setQuery}
 * />
 * ```
 */
export function LocalesTable(props: LocalesTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    actions,
    onRowClick,
    onUpdateLocale,
    columnConfig,
    className,
    emptyTitle,
    emptyDescription,
    skeletonRows = 8,
  } = props;
  const t = useTranslations('admin.reference.locales');
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });
  const activeCursorState = React.useMemo(
    () =>
      cursorState.filterKey === filterKey
        ? cursorState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [cursorState, filterKey],
  );

  const emitQueryChange = React.useCallback(
    (changes: Partial<LocalesTableQuery>) => {
      const nextQuery: LocalesTableQuery = {
        ...queryRef.current,
        ...changes,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      const nextFilterKey = getFilterKey(nextQuery);
      setCursorState({ filterKey: nextFilterKey, pageIndex: 0, cursors: [undefined] });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const normalizedSearch = searchValue.trim();
    if (normalizedSearch === (query.q ?? '')) return;
    const timeout = window.setTimeout(() => {
      emitQueryChange({ q: normalizedSearch || undefined });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      isEnabled: query.isEnabled ? [query.isEnabled] : [],
      isRtl: query.isRtl ? [query.isRtl] : [],
    }),
    [query.isEnabled, query.isRtl],
  );
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'isEnabled',
        title: t('filters.enabled'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.enabled'), icon: CheckmarkCircle02Icon },
          { value: 'false', label: t('values.disabled'), icon: CancelCircleIcon },
        ],
      },
      {
        columnId: 'isRtl',
        title: t('filters.direction'),
        singleSelect: true,
        options: [
          { value: 'false', label: t('values.ltr'), icon: AlignLeftIcon },
          { value: 'true', label: t('values.rtl'), icon: AlignRightIcon },
        ],
      },
    ],
    [t],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      emitQueryChange({
        isEnabled: filters.isEnabled?.[0],
        isRtl: filters.isRtl?.[0],
      });
    },
    [emitQueryChange],
  );
  const handleResetFilters = React.useCallback(() => {
    setSearchValue('');
    emitQueryChange({ q: undefined, isEnabled: undefined, isRtl: undefined });
  }, [emitQueryChange]);

  const handlePageChange = React.useCallback(
    (targetPageIndex: number) => {
      if (
        targetPageIndex < 0 ||
        targetPageIndex > activeCursorState.pageIndex + 1 ||
        (targetPageIndex > activeCursorState.pageIndex && !nextCursor)
      ) {
        return;
      }

      const cursors = [...activeCursorState.cursors];
      if (targetPageIndex > activeCursorState.pageIndex && nextCursor) {
        cursors[targetPageIndex] = nextCursor;
      }
      const cursor = cursors[targetPageIndex];
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      const nextQuery = { ...queryRef.current, cursor };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  const columns = useLocaleColumns({
    columnConfig,
    variant: onUpdateLocale ? 'editable' : 'simple',
    onUpdateLocale,
    actions,
  });
  const currentLimit = query.limit ?? 50;
  const pageSizeOptions = ([...PAGE_LIMIT_OPTIONS] as number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);
  const isTableBusy = isLoading || searchValue.trim() !== (query.q ?? '');

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      emptyIcon={LanguageCircleIcon}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={pageSizeOptions}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isTableBusy}
      pageSizeLabel={t('pagination.limit')}
      pageLabel={t('pagination.page', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isTableBusy}
      skeletonRows={skeletonRows}
      facetedFilters={facetedFilters}
      searchColumn="name"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
      onResetFilters={handleResetFilters}
      onRowClick={onRowClick}
    />
  );
}

/**
 * Produit l’identité d’une recherche/pagination, hors curseur keyset.
 *
 * Inclut le texte de recherche normalisé par le parent, les deux filtres
 * facettés et la limite. Le curseur est volontairement exclu afin qu’une
 * page suivante ne réinitialise pas sa propre pile de navigation.
 *
 * @param query Query serveur contrôlée par la page parente.
 * @returns Clé sérialisée stable pour le jeu de filtres courant.
 */
function getFilterKey(query: LocalesTableQuery): string {
  return JSON.stringify([
    query.q ?? '',
    query.isEnabled ?? '',
    query.isRtl ?? '',
    query.limit ?? 50,
  ]);
}
