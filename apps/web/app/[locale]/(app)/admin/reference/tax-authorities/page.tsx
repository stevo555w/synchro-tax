'use client';

/**
 * Rôle : **page de liste du référentiel des administrations fiscales**.
 *
 * La page détient l’état de la query serveur, charge les données avec
 * React Query et transmet query/résultats/curseur à la table prop-driven.
 * Elle fournit aussi les libellés de page, le compteur textuel et les
 * états d’erreur/rechargement. La table garde uniquement l’état de saisie
 * transitoire, les filtres visuels et la pile de curseurs.
 *
 * Dépend de :
 *   - `react`
 *   - `@tanstack/react-query` (`keepPreviousData`)
 *   - `next-intl`
 *   - `@hugeicons/core-free-icons` (`BankIcon`)
 *   - `@hugeicons/core-free-icons` (`RefreshIcon`)
 *   - `@workspace/ui/components/button`
 *   - `@/components/layout/page-container`
 *   - `@/components/layout/page-header`
 *   - `@/features/reference/hooks` (`useTaxAuthorities`)
 *   - `@/features/reference/tax-authorities/list`
 *   - `@/features/reference/tax-authorities/table/types`
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/reference/tax-authorities`
 *
 * Clés i18n consommées : `page.{eyebrow,title,description,currentPageCount}`,
 * `actions.{refresh,refreshing,retry}` et
 * `table.{emptyTitle,emptyDescription}`.
 *
 * Ressources DB touchées : lecture paginée de `tax_authorities`; aucun accès
 * direct à la base depuis cette page.
 * Migrations d'origine : `0004_reference_data`, `0011_row_level_security`.
 */

import * as React from 'react';
import { Add01Icon, File02Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { keepPreviousData } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useEnabledCountries, useTaxAuthorities } from '@/features/reference/hooks';
import {
  TaxAuthoritiesList,
  TaxAuthoritiesViewToggle,
  type TaxAuthoritiesView,
} from '@/features/reference/tax-authorities/list';
import type { TaxAuthoritiesTableQuery } from '@/features/reference/tax-authorities/table/types';
import { useDeleteTaxAuthority, useUpdateTaxAuthority } from '@/features/reference/hooks';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { useRouter } from '@/i18n/navigation';
import { adminPaths, setOverlayTarget } from '@/lib/constants/routes';
import type { TaxAuthorityRow } from '@/features/reference/tax-authorities/table/types';
import type { UpdateTaxAuthorityRequest } from '@workspace/contracts';
import { LoadingState } from '@/components/layout/loading-state';

/**
 * Liste interactive paginée avec recherche et filtres servis par l’API.
 *
 * @returns En-tête avec compteur/actualisation, erreur éventuelle et
 *   table contrôlée avec pagination keyset.
 */
export default function TaxAuthoritiesListPage(): React.JSX.Element {
  const t = useTranslations('admin.reference.taxAuthorities');
  const [query, setQuery] = React.useState<TaxAuthoritiesTableQuery>({ limit: 50 });
  const [view, setView] = React.useState<TaxAuthoritiesView>('cards');
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const list = useTaxAuthorities(query, { placeholderData: keepPreviousData });
  const countries = useEnabledCountries();
  const updateAuthority = useUpdateTaxAuthority();
  const deleteAuthority = useDeleteTaxAuthority();
  const router = useRouter();
  const [deletingAuthority, setDeletingAuthority] = React.useState<TaxAuthorityRow | null>(null);
  const rows = list.data?.items ?? [];
  const isRefreshing = list.isFetching || countries.isFetching;

  const handleViewChange = React.useCallback(
    (nextView: TaxAuthoritiesView) => {
      setView(nextView);
      setQuery((current) => ({
        ...current,
        q: searchValue.trim() || undefined,
        cursor: undefined,
      }));
    },
    [searchValue],
  );

  const openTaxAuthority = React.useCallback(
    (authority: TaxAuthorityRow) =>
      setOverlayTarget({
        mode: 'view',
        id: authority.id,
      }),
    [],
  );
  const editTaxAuthority = React.useCallback(
    (authority: TaxAuthorityRow) =>
      setOverlayTarget({
        mode: 'edit',
        id: authority.id,
      }),
    [],
  );
  const openTaxAuthorityCentres = React.useCallback(
    (authority: TaxAuthorityRow) =>
      router.push(adminPaths.referenceTaxCentresForAuthority(authority.id)),
    [router],
  );
  const handleUpdate = React.useCallback(
    async (authority: TaxAuthorityRow, body: UpdateTaxAuthorityRequest) => {
      updateAuthority.reset();
      await updateAuthority.mutateAsync({ id: authority.id, body });
    },
    [updateAuthority],
  );

  if (list.isPending && !list.data && !countries.isError) {
    return <LoadingState variant="centered" label={t('page.loading')} />;
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={File02Icon}
        description={t('page.description')}
        className="mb-6"
        badges={[
          ...(list.data && !list.isError && !countries.isError
            ? [{ label: t('page.currentPageCount', { count: rows.length }) }]
            : []),
          ...(query.q ? [{ label: `${t('filters.search')}: ${query.q}` }] : []),
          ...(query.kind
            ? [
                {
                  label: `${t('filters.kind')}: ${
                    query.kind === 'tax'
                      ? t('kinds.tax')
                      : query.kind === 'customs'
                        ? t('kinds.customs')
                        : query.kind === 'social_security'
                          ? t('kinds.social_security')
                          : query.kind === 'treasury'
                            ? t('kinds.treasury')
                            : t('kinds.other')
                  }`,
                },
              ]
            : []),
          ...(query.countryCode
            ? [{ label: `${t('filters.country')}: ${query.countryCode}` }]
            : []),
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TaxAuthoritiesViewToggle view={view} onChange={handleViewChange} />
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full gap-2 rounded-lg sm:w-auto"
              onClick={() => void Promise.all([list.refetch(), countries.refetch()])}
              disabled={isRefreshing}
            >
              {isRefreshing ? (
                <Spinner size="sm" ariaLabel={t('actions.refreshing')} />
              ) : (
                <HugeiconsIcon icon={RefreshIcon} className="size-4" aria-hidden="true" />
              )}
              {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
            <Button
              type="button"
              className="h-10 gap-2"
              onClick={() => setOverlayTarget({ mode: 'create' })}
            >
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
            </Button>
          </div>
        }
      />

      {(list.isError || countries.isError) && (
        <ErrorState
          error={list.error ?? countries.error}
          onRetry={() => void Promise.all([list.refetch(), countries.refetch()])}
          isPending={list.isFetching || countries.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {updateAuthority.isError && !list.isError && !countries.isError && (
        <ErrorState
          error={updateAuthority.error}
          retryable={false}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {!list.isError && !countries.isError && (
        <TaxAuthoritiesList
          data={rows}
          query={query}
          view={view}
          searchValue={searchValue}
          onSearchChange={setSearchValue}
          nextCursor={list.data?.nextCursor ?? null}
          isLoading={list.isFetching || countries.isPending}
          onQueryChange={setQuery}
          onUpdateTaxAuthority={handleUpdate}
          onRowClick={openTaxAuthority}
          actions={{
            onViewDetails: openTaxAuthority,
            onViewCentres: openTaxAuthorityCentres,
            onEdit: editTaxAuthority,
            onDelete: (authority) => setDeletingAuthority(authority),
          }}
          emptyTitle={t('table.emptyTitle')}
          emptyDescription={t('table.emptyDescription')}
          skeletonRows={8}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingAuthority)}
        onOpenChange={(open) => {
          if (!open) setDeletingAuthority(null);
        }}
        onConfirm={async () => {
          if (!deletingAuthority) return;
          try {
            await deleteAuthority.mutateAsync(deletingAuthority.id);
            setDeletingAuthority(null);
          } catch {
            // L’erreur est affichée dans le dialogue.
          }
        }}
        isPending={deleteAuthority.isPending}
        title={t('delete.title')}
        description={t('delete.description', { name: deletingAuthority?.name ?? '' })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteAuthority.isError && (
          <ErrorState
            error={deleteAuthority.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}
