'use client';

/**
 * Rôle : Affiche et filtre les organisations de la plateforme avec
 * pagination par curseur.
 *
 * **Prop-driven** — la table ne fait AUCUN fetch. Le consumer (page)
 * gère `data`, `query`, `nextCursor`, `isLoading` et `onQueryChange`.
 *
 * **Couverture UI** :
 *   - Recherche debouncée (350 ms) sur `legalName` / `tradeName`.
 *   - Facettes : kind, verificationStatus, isPublished, isFeatured,
 *     includeClosed.
 *   - Pagination keyset (curseur opaque, sans offset).
 *   - Column selector (TanStack natif).
 *   - Skeleton pendant `isLoading`.
 *
 * ⚠️ **Filtres — conversion locale** — les facettes émettent des
 *    `Record<string, string[]>`. Le composant convertit en query
 *    typé `PlatformOrganizationsControllerListQuery` (booléens,
 *    énumérations) avant `onQueryChange`.
 *
 * ⚠️ **Pas de tri serveur** — Le backend ne supporte pas le tri
 *    distant. Le tri TanStack reste LOCAL à la page courante.
 *
 * ⚠️ **Passage des props** — Toutes les props de
 *    `OrganizationsTableProps` sont transmises à `<DataTable>` (data,
 *    colonnes, actions, empty state, skeleton). Aucun prop n'est
 *    mangled.
 *
 * Dépend de :
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (icônes filtres)
 *   - `@/components/tables/data-table` (`DataTable`)
 *   - `@/components/tables/types` (`FacetedFilterConfig`)
 *   - `./columns` (`useOrganizationColumns`,
 *     `getOrganizationInitialColumnVisibility`)
 *   - `./types` (types locaux)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/organizations/page.tsx`
 */

import * as React from 'react';
import {
  Building03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Globe02Icon,
  StarIcon,
  UserCircleIcon,
  UserMultiple02Icon,
} from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { useEnabledCountries } from '@/features/reference/hooks';

import {
  getOrganizationCountryLabel,
  getOrganizationInitialColumnVisibility,
  useOrganizationColumns,
} from './columns';
import {
  ORGANIZATION_KIND_FILTERS,
  ORGANIZATION_VERIFICATION_STATUSES,
  type OrganizationKindFilter,
  type OrganizationVerificationStatus,
  type OrganizationsTableProps,
  type OrganizationsTableQuery,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/** Options de page size proposées par la table. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Table d'administration des organisations plateforme.
 *
 * @param props Données, filtres, curseur, actions et callback de
 *              requête (voir `OrganizationsTableProps`).
 * @returns Barre de filtres, colonnes, pagination keyset, skeleton.
 *
 * @example
 *   ```tsx
 *   <PlatformOrganizationsTable
 *     data={items}
 *     query={{ limit: 50 }}
 *     nextCursor={nextCursor}
 *     isLoading={isPending}
 *     onQueryChange={setQuery}
 *     actions={{ onViewDetails: openDetails }}
 *   />
 *   ```
 */
export function PlatformOrganizationsTable(props: OrganizationsTableProps): React.JSX.Element {
  const {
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
    emptyMessage,
    skeletonRows = 8,
  } = props;

  const t = useTranslations('admin.organizations.table');
  const locale = useLocale();
  const countriesQuery = useEnabledCountries();
  const countries = React.useMemo(() => countriesQuery.data ?? [], [countriesQuery.data]);

  // ── Colonnes (via factory) ──────────────────────────────────────
  const columns = useOrganizationColumns(actions, columnConfig, countries, locale);

  // ── Recherche debouncée ─────────────────────────────────────────
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);
  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const emitQueryChange = React.useCallback(
    (changes: Partial<OrganizationsTableQuery>) => {
      const nextQuery: OrganizationsTableQuery = {
        ...queryRef.current,
        ...changes,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    if (searchValue === (query.q ?? '')) return;
    const timeout = window.setTimeout(() => emitQueryChange({ q: searchValue || undefined }), 350);
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

  // ── Facettes ────────────────────────────────────────────────────
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'kind',
        title: t('filters.kind'),
        singleSelect: true,
        options: ORGANIZATION_KIND_FILTERS.map((kind) => ({
          value: kind,
          label: t(`kinds.${kind}`),
          icon: kind === 'legal_entity' ? Building03Icon : UserCircleIcon,
        })),
      },
      {
        columnId: 'verificationStatus',
        title: t('filters.verificationStatus'),
        singleSelect: true,
        options: ORGANIZATION_VERIFICATION_STATUSES.map((status) => ({
          value: status,
          label: t(`verificationStatuses.${status}`),
          icon:
            status === 'verified'
              ? CheckmarkCircle02Icon
              : status === 'in_verification'
                ? Clock01Icon
                : status === 'suspended'
                  ? CancelCircleIcon
                  : UserMultiple02Icon,
        })),
      },
      {
        columnId: 'isPublished',
        title: t('filters.isPublished'),
        singleSelect: true,
        options: [
          {
            value: 'true',
            label: t('values.published'),
            icon: CheckmarkCircle02Icon,
          },
          {
            value: 'false',
            label: t('values.unpublished'),
            icon: CancelCircleIcon,
          },
        ],
      },
      {
        columnId: 'isFeatured',
        title: t('filters.isFeatured'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.featured'), icon: StarIcon },
          {
            value: 'false',
            label: t('values.notFeatured'),
            icon: CancelCircleIcon,
          },
        ],
      },
      {
        columnId: 'includeClosed',
        title: t('filters.includeClosed'),
        singleSelect: true,
        options: [
          {
            value: 'true',
            label: t('values.includeClosed'),
            icon: CancelCircleIcon,
          },
          {
            value: 'false',
            label: t('values.activeOnly'),
            icon: CheckmarkCircle02Icon,
          },
        ],
      },
      {
        columnId: 'countryCode',
        title: t('filters.countryCode'),
        singleSelect: true,
        options: getCountryOptions(countries, query.countryCode, locale).map((country) => ({
          value: country.code,
          label: country.label,
          icon: Globe02Icon,
          imageUrl: country.logoUrl ?? undefined,
          imageClassName: 'rounded-full',
          imageFit: 'cover' as const,
        })),
      },
    ],
    [countries, locale, query.countryCode, t],
  );

  // ── Conversion filtres UI → query typée ────────────────────────
  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const selectedKind = filters.kind?.[0];
      const selectedVerificationStatus = filters.verificationStatus?.[0];
      const selectedPublished = filters.isPublished?.[0];
      const selectedFeatured = filters.isFeatured?.[0];
      const selectedIncludeClosed = filters.includeClosed?.[0];
      const selectedCountry = filters.countryCode?.[0];

      emitQueryChange({
        kind: isOrganizationKind(selectedKind) ? selectedKind : undefined,
        verificationStatus: isOrganizationVerificationStatus(selectedVerificationStatus)
          ? selectedVerificationStatus
          : undefined,
        isPublished: parseBooleanFilter(selectedPublished),
        isFeatured: parseBooleanFilter(selectedFeatured),
        includeClosed: parseBooleanFilter(selectedIncludeClosed),
        countryCode: selectedCountry || undefined,
      });
    },
    [emitQueryChange],
  );

  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      kind: query.kind ? [query.kind] : [],
      verificationStatus: query.verificationStatus ? [query.verificationStatus] : [],
      isPublished: query.isPublished === undefined ? [] : [String(query.isPublished)],
      isFeatured: query.isFeatured === undefined ? [] : [String(query.isFeatured)],
      includeClosed: query.includeClosed === undefined ? [] : [String(query.includeClosed)],
      countryCode: query.countryCode ? [query.countryCode] : [],
    }),
    [
      query.kind,
      query.verificationStatus,
      query.isPublished,
      query.isFeatured,
      query.includeClosed,
      query.countryCode,
    ],
  );

  // ── Pagination keyset ──────────────────────────────────────────
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey: getFilterKey(query),
    pageIndex: 0,
    cursors: [query.cursor],
  });

  const filterKey = getFilterKey(query);
  const activeCursorState =
    cursorState.filterKey === filterKey
      ? cursorState
      : { filterKey, pageIndex: 0, cursors: [undefined] };

  const handlePageChange = (targetPageIndex: number) => {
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

    const nextQuery: OrganizationsTableQuery = {
      ...queryRef.current,
      cursor,
    };
    queryRef.current = nextQuery;
    onQueryChange(nextQuery);
  };

  const currentLimit = query.limit ?? 50;
  const pageLimitOptions = PAGE_LIMIT_OPTIONS.includes(
    currentLimit as (typeof PAGE_LIMIT_OPTIONS)[number],
  )
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      emptyMessage={emptyMessage}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={[...pageLimitOptions]}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading || searchValue !== (query.q ?? '')}
      pageSizeLabel={t('filters.limit')}
      pageLabel={t('pagination.page', {
        current: activeCursorState.pageIndex + 1,
      })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isLoading || searchValue !== (query.q ?? '')}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getOrganizationInitialColumnVisibility(columnConfig, hiddenColumns)}
      onRowClick={onRowClick}
      facetedFilters={facetedFilters}
      searchColumn="legalName"
      searchPlaceholder={t('searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
    />
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/** État de navigation des pages déjà consultées (curseur par page). */
interface CursorState {
  filterKey: string;
  pageIndex: number;
  cursors: Array<string | undefined>;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sérialise les paramètres qui changent l'ensemble de résultats (hors
 * curseur) — clé stable pour invalider l'historique de curseurs.
 */
function getFilterKey(query: OrganizationsTableQuery): string {
  return JSON.stringify([
    query.q ?? '',
    query.kind ?? '',
    query.verificationStatus ?? '',
    query.isPublished ?? null,
    query.isFeatured ?? null,
    query.includeClosed ?? null,
    query.countryCode ?? '',
    query.limit ?? 50,
  ]);
}

/** Valide une valeur de facette `kind`. */
function isOrganizationKind(value: string | undefined): value is OrganizationKindFilter {
  return value !== undefined && ORGANIZATION_KIND_FILTERS.some((kind) => kind === value);
}

/** Valide une valeur de facette `verificationStatus`. */
function isOrganizationVerificationStatus(
  value: string | undefined,
): value is OrganizationVerificationStatus {
  return (
    value !== undefined && ORGANIZATION_VERIFICATION_STATUSES.some((status) => status === value)
  );
}

/** Conserve uniquement les valeurs booléennes sérialisées acceptées par l’API. */
function parseBooleanFilter(value: string | undefined): 'true' | 'false' | undefined {
  if (value === 'true' || value === 'false') return value;
  return undefined;
}

/**
 * Construit les options du filtre depuis le référentiel des pays activés.
 * Le pays sélectionné reste présent même s'il a depuis été désactivé.
 */
function getCountryOptions(
  countries: Array<{ code: string; nameFr: string; nameEn: string; logoUrl?: string | null }>,
  selectedCode: string | undefined,
  locale: string,
): Array<{ code: string; label: string; logoUrl?: string | null }> {
  const options = countries.map((country) => ({
    code: country.code,
    label: `${getOrganizationCountryLabel(country.code, countries, locale)} (${country.code})`,
    logoUrl: country.logoUrl,
  }));

  if (selectedCode && !options.some((country) => country.code === selectedCode)) {
    options.push({
      code: selectedCode,
      label: `${getOrganizationCountryLabel(selectedCode, countries, locale)} (${selectedCode})`,
      logoUrl: undefined,
    });
  }

  return options.sort((left, right) => left.label.localeCompare(right.label, locale));
}
