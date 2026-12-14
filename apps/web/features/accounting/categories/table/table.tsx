'use client';

/**
 * @module features/accounting/categories/table/table
 *
 * @description Tableau **prop-driven** des catégories comptables — vue
 * **bi-portée** (`organization` / `platform`).
 *
 * **Fusion** — cette version reprend l'intégralité de la version
 * `reference/accounting-categories/table/table` (portée plateforme seule)
 * ET de la version `accounting/categories/table/table` (bi-portée).
 * La table expose les champs persistés utiles à l'administration, les
 * filtres comptables pris en charge par l'API et les mêmes contrôles pour
 * les catégories système partagées et celles de l'organisation.
 *
 * ════════════════════════════════════════════════════════════════════════
 * COMPORTEMENT
 * ════════════════════════════════════════════════════════════════════════
 *
 * **Prop-driven** — la table ne fait AUCUN fetch. Le consumer (page)
 * charge les données via `useAccountingCategories` (org) ou
 * `usePlatformAccountingCategories` (platform) et passe `data` + `query`
 * + `nextCursor` + `onQueryChange`.
 *
 * **Filtres (barre supérieure, avec icônes et badges colorés)** :
 *   - `kind` — nature income/expense, avec sa palette métier.
 *   - `isActive` — état actif/désactivé, vert ou neutre.
 *   - `accountClass` — classes 1 à 8, chacune avec sa propre teinte.
 *   - `ledgerKind` — icône et couleurs partagées avec les badges de la
 *     table, du détail et du formulaire.
 *   - `scopeKind` — system (Shield01) / organization (Building03).
 *     Disponible dans les deux portées, car les catégories système
 *     partagées sont visibles dans la liste organisationnelle.
 *
 * **Recherche** — debounce 350ms côté UI et recherche serveur sur le
 * libellé, le code, la description et les numéros de comptes.
 *
 * **Pagination** — curseur opaque (keyset `createdAt DESC, id DESC`).
 * La table conserve un historique de curseurs par `filterKey` pour
 * permettre la navigation backward. Tout changement de filtre
 * réinitialise l'historique (`cursor: undefined`).
 *
 * **Colonnes** — `useCategoriesColumns(scope, actions, columnConfig)`
 * sépare le libellé et le code technique en deux colonnes; le code utilise
 * le factory partagé `createCodeColumn`, tandis que les numéros de comptes
 * restent identifiés par leurs propres colonnes comptables. Seule
 * `organization` est masquée automatiquement en portée `organization`.
 * `getCategoriesInitialColumnVisibility` + `hiddenColumns` finalisent la
 * visibilité initiale.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **La portée dans `getFilterKey`** — critique : la vue change le
 *    JEU de résultats. Un switch `organization ↔ platform` DOIT
 *    invalider l'historique de curseurs, sinon on reste bloqué sur un
 *    curseur de l'autre portée → 404 ou résultats incohérents.
 *    La clé contient la portée de la vue et les filtres de portée de
 *    catégorie; un changement ne réutilise donc pas de curseur obsolète.
 *
 * ⚠️ **Filtres selon la portée** — `scopeKind` est pris en charge par
 *    les deux endpoints. Seul `organizationId` est réservé à la
 *    plateforme.
 *
 * ⚠️ **Guards de type** — `handleFiltersChange` utilise
 *    `isAccountingCategoryKind`, `isAccountingCategoryLedgerKind` et
 *    `isAccountingCategoryScopeKind`
 *    (importés depuis `./types`) au lieu de casts directs. Empêche
 *    qu'une valeur malformée de la facette (string arbitraire)
 *    atteigne la query.
 *
 * ⚠️ **`isActive` en string** — le filtre émet `'true' | 'false'`
 *    (forme attendue par l'API HTTP). La query type
 *    `AccountingCategoriesTableQuery.isActive` est `'true' | 'false'`.
 *    PAS de conversion `boolean` (évite une couche inutile —
 *    `useAccountingCategories` envoie la query telle quelle).
 *
 * ⚠️ **`initialColumnVisibility`** — la table accepte
 *    `columnConfig` et `hiddenColumns` du consumer et les passe à
 *    `getCategoriesInitialColumnVisibility(scope, columnConfig, hiddenColumns)`.
 *    En portée `organization`, la colonne `organization` est forcée à
 *    `false` (masquage garanti).
 *
 * ⚠️ **`onResetFilters`** — réinitialise TOUS les filtres (query + state
 *    local `searchValue` + historique de curseurs). En portée
 *    `organization`, réinitialise également `scopeKind` mais ne touche
 *    pas `organizationId` (absent de la query). En portée `platform`,
 *    les deux filtres sont effacés.
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`useState`, `useRef`, `useEffect`, `useCallback`,
 *     `useMemo`)
 *   - `@tanstack/react-table` (via `<DataTable>` — pas d'import direct)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`Building03Icon`, `CalculatorIcon`,
 *     `CancelCircleIcon`, `CheckmarkCircle02Icon`, `Shield01Icon`)
 *   - `@/components/tables/data-table` (`DataTable`)
 *   - `@/components/tables/types` (`CursorState`, `FacetedFilterConfig`)
 *   - `./columns` (`KIND_PRESENTATION`, `LEDGER_KIND_PRESENTATION`,
 *     `useCategoriesColumns`,
 *     `getCategoriesInitialColumnVisibility`)
 *   - `./types` (`AccountingCategoriesTableProps`,
 *     `AccountingCategoriesTableQuery`,
 *     `isAccountingCategoryKind`, `isAccountingCategoryLedgerKind`,
 *     `isAccountingCategoryScopeKind`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/o/[organizationId]/accounting/categories/page.tsx`
 *   - `app/[locale]/(app)/admin/accounting/categories/page.tsx`
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountingCategories`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `kinds.{income,expense}`
 *   - `scopes.{system,organization}`
 *   - `values.{enabled,disabled}`
 *   - `filters.{kind,isActive,accountClass,ledgerKind,scope,limit}`
 *   - `actions.create`
 *   - `table.searchPlaceholder`
 *   - `table.emptyTitle`, `table.emptyDescription`
 *   - `table.emptySearchTitle`, `table.emptySearchDescription`
 *   - `pagination.{page,limit}`
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0046_accounting_category_posting_config` (config comptable)
 */

import * as React from 'react';
import {
  Building03Icon,
  CalculatorIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import {
  ACCOUNT_CLASS_VALUES,
  getAccountClassPresentation,
  getCategoriesInitialColumnVisibility,
  KIND_PRESENTATION,
  LEDGER_KIND_PRESENTATION,
  useCategoriesColumns,
} from './columns';
import {
  isAccountingCategoryKind,
  isAccountingCategoryLedgerKind,
  isAccountingCategoryScopeKind,
  type AccountingCategoriesTableProps,
  type AccountingCategoriesTableQuery,
  type CategoryLedgerKind,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/** Délai de debounce de la recherche (ms). */
const SEARCH_DEBOUNCE_MS = 350;

/** Tailles de page proposées par la table. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/** Types de compte exposés comme facettes, alignés sur le contrat API. */
const LEDGER_KIND_FILTER_OPTIONS: readonly CategoryLedgerKind[] = [
  'asset',
  'liability',
  'equity',
  'income',
  'expense',
  'other',
];

// ════════════════════════════════════════════════════════════════════════════
// HELPERS — STABILITÉ DE FILTRE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sérialise les filtres hors curseur pour calculer une clé stable.
 *
 * ⚠️ **`scope` inclus** — un switch `organization ↔ platform` DOIT
 *    invalider l'historique de curseurs. Sans `scope` dans la clé, un
 *    changement de portée réutiliserait les curseurs de l'autre portée
 *    (bug latent).
 *
 * ⚠️ **`organizationId` inclus seulement si platform** — la portée de
 *    catégorie (`scopeKind`) existe dans les deux queries; le filtre
 *    d'organisation n'existe que dans la query plateforme.
 *
 * @param query Query contrôlée.
 * @param scope Portée de la vue (`organization` | `platform`).
 * @returns Clé JSON stable.
 */
function getFilterKey(
  query: AccountingCategoriesTableQuery,
  scope: AccountingCategoriesTableProps['scope'],
): string {
  return JSON.stringify([
    query.q ?? '',
    query.kind ?? '',
    query.isActive ?? '',
    query.accountClass ?? '',
    query.ledgerKind ?? '',
    query.scopeKind ?? '',
    scope === 'platform' ? (query.organizationId ?? '') : '',
    query.limit ?? 50,
  ]);
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Tableau d'administration des catégories comptables.
 *
 * **Prop-driven** — aucun fetch. Le consumer (page) pilote les données
 * via `useAccountingCategories` (org) ou `usePlatformAccountingCategories`
 * (platform).
 *
 * @param props Voir `AccountingCategoriesTableProps`.
 * @returns Barre de filtres (facettes + recherche), lignes, pagination
 *          keyset et état vide.
 *
 * @example Portée organisation
 *   ```tsx
 *   const [query, setQuery] = useState<AccountingCategoriesTableQuery>({
 *     limit: 50,
 *   });
 *   const list = useAccountingCategories(query);
 *
 *   <CategoriesTable
 *     scope="organization"
 *     data={list.data?.items ?? []}
 *     query={query}
 *     nextCursor={list.data?.nextCursor ?? null}
 *     isLoading={list.isPending}
 *     onQueryChange={setQuery}
 *
 *     actions={{
 *       onViewDetails: (row) => openDetailOverlay(row.id),
 *       onEdit: (row) => openEditOverlay(row.id),
 *       onDelete: (row) => openDeleteDialog(row),
 *     }}
 *   />
 *   ```
 *
 * @example Portée plateforme
 *   ```tsx
 *   const list = usePlatformAccountingCategories(query);
 *
 *   <CategoriesTable
 *     scope="platform"
 *     data={list.data?.items ?? []}
 *     query={query}
 *     nextCursor={list.data?.nextCursor ?? null}
 *     isLoading={list.isPending}
 *     onQueryChange={setQuery}
 *     columnConfig={{ showCreatedAt: false }}
 *     actions={{ ... }}
 *   />
 *   ```
 */
export function CategoriesTable(props: AccountingCategoriesTableProps): React.JSX.Element {
  const {
    scope,
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    actions,
    columnConfig,
    hiddenColumns,
    onRowClick,
    className,
    emptyTitle,
    emptyDescription,
    skeletonRows = 8,
  } = props;

  const t = useTranslations('admin.reference.accountingCategories');

  // ── Colonnes (via factory partagée) ────────────────────────────────
  const columns = useCategoriesColumns(scope, actions, columnConfig);

  // ── Recherche debouncée ────────────────────────────────────────────
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);
  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const emitQueryChange = React.useCallback(
    (patch: Partial<AccountingCategoriesTableQuery>) => {
      const nextQuery: AccountingCategoriesTableQuery = {
        ...queryRef.current,
        ...patch,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const normalized = searchValue.trim();
    if (normalized === (query.q ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ q: normalized || undefined }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

  // ── Facettes ───────────────────────────────────────────────────────
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(() => {
    const filters: FacetedFilterConfig[] = [
      {
        columnId: 'kind',
        title: t('filters.kind'),
        singleSelect: true,
        options: [
          {
            value: 'income',
            label: t('kinds.income'),
            icon: KIND_PRESENTATION.income.icon,
            iconClassName: KIND_PRESENTATION.income.iconText,
            badgeClassName: KIND_PRESENTATION.income.badgeClassName,
          },
          {
            value: 'expense',
            label: t('kinds.expense'),
            icon: KIND_PRESENTATION.expense.icon,
            iconClassName: KIND_PRESENTATION.expense.iconText,
            badgeClassName: KIND_PRESENTATION.expense.badgeClassName,
          },
        ],
      },
      {
        columnId: 'isActive',
        title: t('filters.isActive'),
        singleSelect: true,
        options: [
          {
            value: 'true',
            label: t('values.enabled'),
            icon: CheckmarkCircle02Icon,
            iconClassName: 'text-emerald-700 dark:text-emerald-300',
            badgeClassName:
              'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
          },
          {
            value: 'false',
            label: t('values.disabled'),
            icon: CancelCircleIcon,
            iconClassName: 'text-slate-600 dark:text-slate-300',
            badgeClassName:
              'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
          },
        ],
      },
      {
        columnId: 'accountClass',
        title: t('filters.accountClass'),
        singleSelect: true,
        options: ACCOUNT_CLASS_VALUES.map((accountClass) => ({
          value: String(accountClass),
          label: t('form.classOption', { class: accountClass }),
          icon: CalculatorIcon,
          ...getAccountClassPresentation(accountClass),
        })),
      },
      {
        columnId: 'ledgerKind',
        title: t('filters.ledgerKind'),
        singleSelect: true,
        options: LEDGER_KIND_FILTER_OPTIONS.map((ledgerKind) => ({
          value: ledgerKind,
          label: t(`ledgerKinds.${ledgerKind}`),
          icon: LEDGER_KIND_PRESENTATION[ledgerKind].icon,
          iconClassName: LEDGER_KIND_PRESENTATION[ledgerKind].iconText,
          badgeClassName: LEDGER_KIND_PRESENTATION[ledgerKind].badgeClassName,
        })),
      },
    ];

    filters.push({
      columnId: 'scopeKind',
      title: t('filters.scope'),
      singleSelect: true,
      options: [
        {
          value: 'system',
          label: t('scopes.system'),
          icon: Shield01Icon,
          iconClassName: 'text-violet-700 dark:text-violet-300',
          badgeClassName:
            'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
        },
        {
          value: 'organization',
          label: t('scopes.organization'),
          icon: Building03Icon,
          iconClassName: 'text-blue-700 dark:text-blue-300',
          badgeClassName: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
        },
      ],
    });

    return filters;
  }, [t]);

  // ── Filtres externes (query → UI) ─────────────────────────────────
  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      kind: query.kind ? [query.kind] : [],
      isActive: query.isActive === undefined ? [] : [query.isActive],
      accountClass: query.accountClass === undefined ? [] : [String(query.accountClass)],
      ledgerKind: query.ledgerKind ? [query.ledgerKind] : [],
      scopeKind: query.scopeKind ? [query.scopeKind] : [],
    }),
    [query.accountClass, query.kind, query.isActive, query.ledgerKind, query.scopeKind],
  );

  // ── Changement de filtres (UI → query) ────────────────────────────
  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const kind = filters.kind?.[0];
      const isActive = filters.isActive?.[0];
      const accountClassValue = filters.accountClass?.[0];
      const accountClass = accountClassValue === undefined ? undefined : Number(accountClassValue);
      const scopeKind = filters.scopeKind?.[0];
      const ledgerKind = filters.ledgerKind?.[0];
      emitQueryChange({
        kind: isAccountingCategoryKind(kind) ? kind : undefined,
        isActive: isActive === 'true' || isActive === 'false' ? isActive : undefined,
        accountClass:
          accountClass !== undefined &&
          Number.isInteger(accountClass) &&
          accountClass >= 1 &&
          accountClass <= 8
            ? accountClass
            : undefined,
        ledgerKind: isAccountingCategoryLedgerKind(ledgerKind) ? ledgerKind : undefined,
        scopeKind: isAccountingCategoryScopeKind(scopeKind) ? scopeKind : undefined,
      });
    },
    [emitQueryChange],
  );

  // ── Pagination curseur (historique par filterKey) ─────────────────
  const filterKey = getFilterKey(query, scope);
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
      const nextQuery: AccountingCategoriesTableQuery = {
        ...queryRef.current,
        cursor: cursors[targetPageIndex],
      };
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  // ── Tailles de page disponibles ────────────────────────────────────
  const currentLimit = query.limit ?? 50;
  const pageSizeOptions = (PAGE_LIMIT_OPTIONS as readonly number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);

  const isSearchPending = searchValue.trim() !== (query.q ?? '');
  const isBusy = isLoading || isSearchPending;

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={query.q ? t('table.emptySearchTitle') : (emptyTitle ?? t('table.emptyTitle'))}
      emptyDescription={
        query.q
          ? t('table.emptySearchDescription', { q: query.q })
          : (emptyDescription ?? t('table.emptyDescription'))
      }
      emptyIcon={CalculatorIcon}
      enableToolbar
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={pageSizeOptions}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isBusy}
      pageSizeLabel={t('pagination.limit')}
      pageLabel={t('pagination.page', {
        current: activeCursorState.pageIndex + 1,
      })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isBusy}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getCategoriesInitialColumnVisibility(
        scope,
        columnConfig,
        hiddenColumns,
      )}
      facetedFilters={facetedFilters}
      searchColumn="label"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({
          q: undefined,
          kind: undefined,
          isActive: undefined,
          accountClass: undefined,
          ledgerKind: undefined,
          scopeKind: undefined,
          ...(scope === 'platform' ? { organizationId: undefined } : {}),
        });
      }}
      onRowClick={onRowClick}
    />
  );
}

CategoriesTable.displayName = 'CategoriesTable';
