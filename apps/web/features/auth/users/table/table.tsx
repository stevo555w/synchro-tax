'use client';

/**
 * Rôle : Affiche et filtre les utilisateurs de la plateforme avec pagination par curseur.
 *
 * Dépend de :
 *   - `@/components/tables/data-table` (rendu, recherche, filtres et visibilité)
 *   - `features/auth/users/table/columns` (colonnes et mode éditable)
 *   - `features/auth/hooks/platform/use-users` côté consommateur (liste mise en cache)
 *   - `@workspace/contracts` via les types de requête de la ressource users
 *
 * Ressources DB touchées : users
 *
 * À respecter :
 *   - Le consommateur charge les données et gère le cache, les mutations et les erreurs API.
 *   - La navigation transmet exclusivement le curseur opaque du backend.
 *   - Les facettes utilisent uniquement les filtres définis par OpenAPI.
 *   - Les contrôles client ne remplacent jamais les autorisations du backend.
 *
 * Migrations d'origine : 0002_identity
 */

import * as React from 'react';
import {
  Building03Icon,
  Call02Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  LanguageCircleIcon,
  Mail01Icon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';
import { Input } from '@workspace/ui/components/input';

import { DataTable } from '@/components/tables/data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { getLocalePresentation } from '@/components/tables/factory';
import { routing, type Locale } from '@/i18n/routing';
import { getPlatformUserInitialColumnVisibility, usePlatformUserColumns } from './columns';
import {
  PLATFORM_USER_STATUSES,
  USER_ROLE_SCOPE_FILTERS,
  type UserRoleScopeFilter,
  type PlatformUserStatus,
  type PlatformUsersTableProps,
} from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/**
 * Table d'administration des comptes plateforme.
 *
 * Le filtrage est piloté par les paramètres de liste OpenAPI et non par les
 * lignes présentes dans la page courante. La pagination curseur partagée
 * conserve les curseurs reçus sans calculer d’offset ni de total artificiel.
 *
 * @param props Données déjà chargées, filtres, curseur suivant, actions et callback de requête.
 * @returns Barre de filtres et table avec pagination curseur partagée.
 *
 * @example
 * ```tsx
 * const query = { search: '', limit: 50 };
 * const { data, isPending } = useUsers(query);
 *
 * <PlatformUsersTable
 *   data={data?.items ?? []}
 *   query={query}
 *   nextCursor={data?.nextCursor}
 *   isLoading={isPending}
 *   onQueryChange={setQuery}
 * />
 *
 * // Inline editing is opt-in and requires a mutation callback.
 * <PlatformUsersTable
 *   data={users}
 *   query={query}
 *   nextCursor={nextCursor}
 *   variant="editable"
 *   onQueryChange={setQuery}
 *   onUpdateUser={async (user, updates) => {
 *     await platformUsersApi.update(user.id, updates);
 *   }}
 * />
 * ```
 */
export function PlatformUsersTable(props: PlatformUsersTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    columnConfig,
    hiddenColumns,
    onRowClick,
    className,
    emptyTitle,
    emptyDescription,
    emptyMessage,
    skeletonRows = 8,
  } = props;
  const t = useTranslations('auth.platformUsers.table');
  const statusT = useTranslations('statuses');
  const interfaceLocale = useLocale() as Locale;
  const [searchValue, setSearchValue] = React.useState(query.search ?? '');
  const columnOptions =
    props.variant === 'editable'
      ? {
          variant: 'editable' as const,
          actions: props.actions,
          columnConfig: props.columnConfig,
          onUpdateUser: props.onUpdateUser,
        }
      : {
          variant: 'simple' as const,
          actions: props.actions,
          columnConfig: props.columnConfig,
        };
  const columns = usePlatformUserColumns(columnOptions);
  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });
  const queryRef = React.useRef(query);

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const activeCursorState =
    cursorState.filterKey === filterKey
      ? cursorState
      : { filterKey, pageIndex: 0, cursors: [undefined] };

  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      status: query.status ? [query.status] : [],
      roleScopeKind: query.roleScopeKind ? [query.roleScopeKind] : [],
      hasEmail: query.hasEmail === undefined ? [] : [String(query.hasEmail)],
      hasPhone: query.hasPhone === undefined ? [] : [String(query.hasPhone)],
      emailVerified: query.emailVerified === undefined ? [] : [String(query.emailVerified)],
      phoneVerified: query.phoneVerified === undefined ? [] : [String(query.phoneVerified)],
      locale: query.locale ? [query.locale] : [],
    }),
    [
      query.emailVerified,
      query.hasEmail,
      query.hasPhone,
      query.locale,
      query.phoneVerified,
      query.roleScopeKind,
      query.status,
    ],
  );

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'status',
        title: t('filters.status'),
        singleSelect: true,
        options: PLATFORM_USER_STATUSES.map((status) => ({
          value: status,
          label: statusT(status),
          icon:
            status === 'active'
              ? CheckmarkCircle02Icon
              : status === 'pending_verification'
                ? Clock01Icon
                : CancelCircleIcon,
        })),
      },
      {
        columnId: 'roleScopeKind',
        title: t('filters.roles'),
        singleSelect: true,
        options: USER_ROLE_SCOPE_FILTERS.map((scope) => ({
          value: scope,
          label: t(`roleScopes.${scope}`),
          icon: scope === 'organization' ? Building03Icon : Shield01Icon,
        })),
      },
      {
        columnId: 'hasEmail',
        title: t('filters.hasEmail'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.yes'), icon: Mail01Icon },
          { value: 'false', label: t('values.no'), icon: CancelCircleIcon },
        ],
      },
      {
        columnId: 'hasPhone',
        title: t('filters.hasPhone'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.yes'), icon: Call02Icon },
          { value: 'false', label: t('values.no'), icon: CancelCircleIcon },
        ],
      },
      {
        columnId: 'emailVerified',
        title: t('filters.emailVerified'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.verified'), icon: CheckmarkCircle02Icon },
          { value: 'false', label: t('values.notVerified'), icon: CancelCircleIcon },
        ],
      },
      {
        columnId: 'phoneVerified',
        title: t('filters.phoneVerified'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.verified'), icon: CheckmarkCircle02Icon },
          { value: 'false', label: t('values.notVerified'), icon: CancelCircleIcon },
        ],
      },
      {
        columnId: 'locale',
        title: t('filters.locale'),
        singleSelect: true,
        options: routing.locales.map((locale) => {
          const presentation = getLocalePresentation(locale, interfaceLocale);
          return {
            value: locale,
            label: `${presentation.flag ?? ''} ${presentation.label}`.trim(),
            icon: LanguageCircleIcon,
          };
        }),
      },
    ],
    [interfaceLocale, statusT, t],
  );

  const emitQueryChange = React.useCallback(
    (changes: Partial<PlatformUsersTableProps['query']>) => {
      const nextQuery: PlatformUsersTableProps['query'] = {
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
    if (searchValue === (query.search ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ search: searchValue || undefined }),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.search, searchValue]);

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const selectedStatus = filters.status?.[0];
      const selectedRoleScope = filters.roleScopeKind?.[0];
      const selectedEmail = filters.hasEmail?.[0];
      const selectedPhone = filters.hasPhone?.[0];
      const selectedEmailVerification = filters.emailVerified?.[0];
      const selectedPhoneVerification = filters.phoneVerified?.[0];

      emitQueryChange({
        status: isPlatformUserStatus(selectedStatus) ? selectedStatus : undefined,
        roleScopeKind: isUserRoleScopeFilter(selectedRoleScope) ? selectedRoleScope : undefined,
        hasEmail: parseOptionalBoolean(selectedEmail),
        hasPhone: parseOptionalBoolean(selectedPhone),
        emailVerified: parseOptionalBoolean(selectedEmailVerification),
        phoneVerified: parseOptionalBoolean(selectedPhoneVerification),
        locale: filters.locale?.[0] || undefined,
        ...(Object.keys(filters).length === 0
          ? { createdAfter: undefined, createdBefore: undefined }
          : {}),
      });
    },
    [emitQueryChange],
  );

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

    const nextQuery: PlatformUsersTableProps['query'] = {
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

  const additionalFilters = (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs">
        <span>{t('filters.createdAfter')}</span>
        <Input
          type="date"
          value={query.createdAfter?.slice(0, 10) ?? ''}
          aria-label={t('filters.createdAfter')}
          className="h-10 w-40"
          onChange={(event) => emitQueryChange({ createdAfter: event.target.value || undefined })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span>{t('filters.createdBefore')}</span>
        <Input
          type="date"
          value={query.createdBefore?.slice(0, 10) ?? ''}
          aria-label={t('filters.createdBefore')}
          className="h-10 w-40"
          onChange={(event) => emitQueryChange({ createdBefore: event.target.value || undefined })}
        />
      </label>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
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
        paginationLoading={isLoading || searchValue !== (query.search ?? '')}
        pageSizeLabel={t('filters.limit')}
        pageLabel={t('pagination.page', { current: activeCursorState.pageIndex + 1 })}
        onPageChange={handlePageChange}
        onPageSizeChange={(limit) => emitQueryChange({ limit })}
        isLoading={isLoading || searchValue !== (query.search ?? '')}
        skeletonRows={skeletonRows}
        initialColumnVisibility={getPlatformUserInitialColumnVisibility(
          columnConfig,
          hiddenColumns,
        )}

        onRowClick={onRowClick}
        facetedFilters={facetedFilters}
        searchColumn="fullName"
        searchPlaceholder={t('searchPlaceholder')}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        disableLocalSearch
        externalFilters={externalFilters}
        onFiltersChange={handleFiltersChange}
        disableLocalFilters
        extraActions={additionalFilters}
      />
    </div>
  );
}

/**
 * État de navigation des pages déjà consultées.
 *
 * Le curseur d'index `n` est celui qui permet de charger la page `n`.
 */
interface CursorState {
  /** Empêche de réutiliser l'historique après un changement de filtres. */
  filterKey: string;
  /** Index de page affiché, à partir de zéro. */
  pageIndex: number;
  /** Curseur d'accès mémorisé par page; la première page ne possède pas de curseur. */
  cursors: Array<string | undefined>;
}

/**
 * Sérialise les paramètres qui changent l'ensemble de résultats, sans inclure
 * le curseur de navigation courant.
 *
 * @param query Paramètres de liste OpenAPI.
 * @returns Clé stable utilisée pour invalider l'historique de curseurs.
 */
function getFilterKey(query: PlatformUsersTableProps['query']): string {
  return JSON.stringify([
    query.search ?? '',
    query.status ?? '',
    query.roleScopeKind ?? '',
    query.hasEmail ?? null,
    query.hasPhone ?? null,
    query.emailVerified ?? null,
    query.phoneVerified ?? null,
    query.locale ?? '',
    query.createdAfter ?? '',
    query.createdBefore ?? '',
    query.limit ?? 50,
  ]);
}

/**
 * Valide une valeur de facette contre les statuts du contrat OpenAPI.
 *
 * @param value Valeur sélectionnée dans le filtre.
 * @returns `true` uniquement pour un statut utilisateur reconnu.
 */
function isPlatformUserStatus(value: string | undefined): value is PlatformUserStatus {
  return value !== undefined && PLATFORM_USER_STATUSES.some((status) => status === value);
}

/**
 * Vérifie qu'une valeur de facette est un rôle global ou l'option « aucun rôle ».
 *
 * @param value Valeur issue du composant de filtre.
 * @returns `true` uniquement pour une valeur définie par le contrat UI.
 */
function isUserRoleScopeFilter(value: string | undefined): value is UserRoleScopeFilter {
  return value !== undefined && USER_ROLE_SCOPE_FILTERS.some((scope) => scope === value);
}

/**
 * Convertit la valeur de chaîne utilisée par une facette en filtre booléen
 * OpenAPI, en conservant `undefined` lorsqu'aucune option n'est sélectionnée.
 *
 * @param value Valeur sélectionnée (`"true"`, `"false"` ou absente).
 * @returns Booléen du filtre ou `undefined`.
 */
function parseOptionalBoolean(value: string | undefined): boolean | undefined {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}
