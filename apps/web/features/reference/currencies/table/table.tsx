'use client';

/**
 * Rôle : **Table d'administration des devises — prop-driven**.
 * Reçoit TOUTES ses données et callbacks du parent
 * (`app/[locale]/(app)/admin/reference/currencies/page.tsx`) et gère
 * uniquement son **UI interne** :
 *
 *   - debounce de recherche (350 ms) ;
 *   - pagination keyset (pile de curseurs visités) ;
 *   - faceted filter UI (pastille Enabled) ;
 *   - configuration des colonnes (`useCurrencyColumns`) ;
 *   - rendu de `<DataTable>`.
 *
 * **Contrat avec le parent** :
 *
 *   ```
 *   Parent (page)                       Enfant (CurrenciesTable)
 *   ───────────────────────────────────────────────────────────────
 *   query           ──────── props ────► query + onQueryChange
 *   data            ──────── props ────► data
 *   nextCursor      ──────── props ────► nextCursor
 *   isLoading       ──────── props ────► isLoading
 *   mutations       ──────── props ────► actions (callbacks)
 *                                       onUpdateCurrency (inline)
 *                                       onRowClick (route)
 *                   ◄──── onQueryChange ──── filter/search/limit change
 *                   ◄──── onSetEnabled  ──── toggle rapide
 *                   ◄──── onEdit        ──── open dialog
 *                   ◄──── onDelete      ──── open confirmation
 *                   ◄──── onUpdateCurrency ── inline save
 *                   ◄──── onViewDetails ──── route détail
 *                   ◄──── onRowClick    ──── route détail
 *   ```
 *
 * **State interne de la table** (NON exposé au parent) :
 *
 *   - `searchValue` — frappes courantes, débouncées vers `query.q`
 *     via `onQueryChange` après 350 ms. Le state séparé empêche
 *     l'input de perdre la frappe pendant le debounce.
 *
 *   - `cursorState` — pile de curseurs visités, mémorisée par index
 *     de page. Utilisé pour le retour arrière (prev) sans re-fetch.
 *     Reset à `[undefined]` quand un filtre change (via `filterKey`).
 *
 *   - `queryRef` — ref miroir de `query` (props). Permet à
 *     `emitQueryChange` d'avoir une identité stable (deps
 *     `[onQueryChange]` seulement) tout en accédant à la dernière
 *     `query`. Sans ce ref, `emitQueryChange` change d'identité à
 *     chaque render (car `query` change), et le debounce qui le
 *     référence se relance à chaque frappe — cycle infini.
 *
 * **Pagination keyset — détail** :
 *
 *   ```
 *   Initial  : cursorState = { filterKey, pageIndex: 0, cursors: [undefined] }
 *   Next     : cursors[1] = nextCursor, pageIndex = 1
 *   Prev     : cursors[1] conservé,     pageIndex = 0
 *   Next     : cursors[1] réutilisé,    pageIndex = 1
 *   ```
 *
 *   Le tableau `cursors` n'est PAS tronqué au retour arrière — un
 *   aller-retour ne re-fetch PAS la page 1 (cache TanStack Query).
 *
 *   ⚠️ **Un changement de filtre reset la pile** — `emitQueryChange`
 *      remet `cursors = [undefined]` et `pageIndex = 0`.
 *      `filterKey` (dérivé de la query hors cursor) détecte
 *      structurellement les changements.
 *
 *   ⚠️ **`handlePageChange` NE PASSE PAS par `emitQueryChange`** —
 *      il modifie le curseur SANS reset la pile (c'est le but du
 *      prev/next). Il appelle `onQueryChange` avec le curseur
 *      mémorisé.
 *
 * ⚠️ **Le parent possède la source de vérité `query`** — la table
 *    émet des intentions (`onQueryChange`), le parent décide de les
 *    appliquer (via `setQuery`). Pas de state dupliqué : la table ne
 *    maintient PAS une copie de `query`, elle lit directement la prop.
 *    `queryRef` est un miroir technique pour l'identité stable de
 *    `emitQueryChange`, pas un state parallèle.
 *
 * ⚠️ **Actions du menu contextuel — optionnelles** — la table rend
 *    la colonne `actions` uniquement si `actions` est fourni ET si
 *    au moins un callback est défini. Une utilisation sans actions
 *    (page de consultation seule) fonctionne.
 *
 * ⚠️ **`onUpdateCurrency` — optionnel** — sans ce callback, les
 *    colonnes `name`, `minorUnit`, `isEnabled` restent en lecture
 *    seule. Le parent doit fournir `onUpdateCurrency` pour activer
 *    l'édition inline.
 *
 *    « Créer » n'apparaît pas dans la toolbar (mode consultation
 *    seule). Si présent, il est rendu à côté de la recherche
 *    (pattern `<DataTable>`).
 *
 * ⚠️ **`getFilterKey` — stabilité structurelle** — la fonction
 *    sérialise les filtres dans un ordre FIXE (pas d'ordre
 *    d'insertion). Sans ça, une query `{ limit: 50, q: 'XAF' }` et
 *    une query `{ q: 'XAF', limit: 50 }` produiraient des clés
 *    différentes alors qu'elles sont sémantiquement identiques.
 *
 * ⚠️ **A11y** — la table hérite de `<DataTable>` qui gère
 *    `aria-sort` sur les colonnes triables et `aria-busy` pendant
 *    le fetch. La recherche a `aria-label` via
 *    `searchPlaceholder`. Les facetted filters sont rendus comme
 *    des boutons avec `aria-pressed` (via le composant partagé).
 *
 * ⚠️ **i18n — `admin.reference.currencies.*`** — clés utilisées dans
 *    CE fichier :
 *      - `filters.enabled`
 *      - `values.{enabled,disabled}`
 *      - `actions.create`
 *      - `table.{searchPlaceholder,emptyTitle,emptyDescription}`
 *      - `pagination.{limit,page}`
 *
 * Dépend de :
 *   - `react` (`useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`CoinsDollarIcon`)
 *   - `@workspace/contracts` (`UpdateCurrencyRequest`)
 *   - `@/components/tables/data-table` (`DataTable`)
 *   - `@/components/tables/types` (`CursorState`, `FacetedFilterConfig`)
 *   - `./columns` (`useCurrencyColumns`)
 *   - `./types` (`CurrenciesTableQuery`, `CurrenciesTableProps`,
 *     `CurrencyRow`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/reference/currencies/page.tsx`
 */

import * as React from 'react';
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  CoinsDollarIcon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { useCurrencyColumns } from './columns';
import type { CurrenciesTableProps, CurrenciesTableQuery } from './types';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options du sélecteur de limite par page.
 */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/**
 * Délai de debounce pour la recherche (ms).
 */
const SEARCH_DEBOUNCE_MS = 350;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Table d'administration des devises — prop-driven.
 *
 * @param props — voir `CurrenciesTableProps`.
 * @returns La toolbar (recherche + filtres) et le tableau paginé.
 */
export function CurrenciesTable(props: CurrenciesTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    actions,
    onRowClick,
    onUpdateCurrency,
    columnConfig,
    className,
    emptyTitle,
    emptyDescription,
    emptyMessage,
    skeletonRows = 8,
  } = props;

  const t = useTranslations('admin.reference.currencies');

  // ── Recherche locale (debounced vers query.q) ──────────────────────
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');

  // ── Miroir de query pour identité stable de `emitQueryChange` ──────
  //
  // ⚠️ `queryRef.current` est mis à jour à chaque render de `query`.
  //    `emitQueryChange` lit `queryRef.current` au moment de l'appel
  //    (dernière query), pas la `query` capturée dans la closure. Sans
  //    ça, `emitQueryChange` dépendrait de `query` et changerait
  //    d'identité à chaque render → debounce relancé en boucle.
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

  const activeCursorState = React.useMemo(
    () =>
      cursorState.filterKey === filterKey
        ? cursorState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [cursorState, filterKey],
  );

  // ── emitQueryChange — délègue au parent ───────────────────────────
  const emitQueryChange = React.useCallback(
    (changes: Partial<CurrenciesTableQuery>) => {
      const nextQuery: CurrenciesTableQuery = {
        ...queryRef.current,
        ...changes,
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

  // ── Debounce de la recherche ──────────────────────────────────────
  React.useEffect(() => {
    if (searchValue.trim() === (query.q ?? '')) return;
    const timeout = window.setTimeout(() => {
      emitQueryChange({ q: searchValue.trim() || undefined });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

  // ── Filtres facettés ──────────────────────────────────────────────
  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      isEnabled: query.isEnabled ? [query.isEnabled] : [],
    }),
    [query.isEnabled],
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
    ],
    [t],
  );

  // ── Handlers ──────────────────────────────────────────────────────
  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      emitQueryChange({
        isEnabled: filters.isEnabled?.[0],
      });
    },
    [emitQueryChange],
  );
  const handleResetFilters = React.useCallback(() => {
    setSearchValue('');
    emitQueryChange({ q: undefined, isEnabled: undefined });
  }, [emitQueryChange]);

  /**
   * Pagination keyset — N'utilise PAS `emitQueryChange` (pas de reset
   * de la pile). Modifie directement `cursorState` et appelle
   * `onQueryChange` avec le curseur mémorisé.
   */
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

      const nextQuery: CurrenciesTableQuery = {
        ...queryRef.current,
        cursor,
      };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  // ── Colonnes ──────────────────────────────────────────────────────
  const isEditable = onUpdateCurrency !== undefined;

  const columns = useCurrencyColumns({
    columnConfig,
    variant: isEditable ? 'editable' : 'simple',
    onUpdateCurrency,
    actions,
  });

  // ── Limite de page (options + custom) ─────────────────────────────
  const currentLimit = query.limit ?? 50;
  const pageLimitOptions = (PAGE_LIMIT_OPTIONS as readonly number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);

  // ── Indicateur "recherche en cours" (frappe non débouncée) ────────
  const isSearchPending = searchValue.trim() !== (query.q ?? '');
  const isTableBusy = isLoading || isSearchPending;

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      emptyMessage={emptyMessage}
      emptyIcon={CoinsDollarIcon}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={pageLimitOptions}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isTableBusy}
      pageSizeLabel={t('pagination.limit')}
      pageLabel={t('pagination.page', {
        current: activeCursorState.pageIndex + 1,
      })}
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

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Produit une clé structurellement stable pour identifier une
 * combinaison de filtres (hors curseur). Sert à :
 *
 *   1. Détecter les changements de filtre (reset de la pile de
 *      curseurs dans `cursorState`).
 *   2. Décider si `activeCursorState` est encore valide.
 *
 * ⚠️ **Ordre FIXE des champs** — pas d'ordre d'insertion. Une query
 *    `{ limit: 50, q: 'XAF' }` et `{ q: 'XAF', limit: 50 }` doivent
 *    produire la MÊME clé (ce sont des queries sémantiquement
 *    équivalentes).
 *
 * @param query — query courante.
 * @returns Chaîne JSON stable des filtres pertinents (sans `cursor`).
 */
function getFilterKey(query: CurrenciesTableQuery): string {
  return JSON.stringify([query.q ?? '', query.isEnabled ?? '', query.limit ?? 50]);
}
