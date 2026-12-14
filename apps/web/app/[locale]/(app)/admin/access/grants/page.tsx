'use client';

/**
 * Rôle : Orchestre la page d’historique des attributions plateforme :
 * query serveur, pagination, création d’une attribution et détail.
 *
 * La table prop-driven reste responsable des filtres, de la saisie avec
 * debounce et de la navigation par curseur. La page conserve la query et
 * expose l’état de chargement, l’erreur et les actions d’en-tête.
 *
 * Dépend de :
 *   - `useGrants` pour charger les attributions actives et révoquées;
 *   - `GrantsTable` pour la recherche, le filtre d’état et la pagination;
 *   - composants communs de page, d’erreur et de bouton;
 *   - `setOverlayTarget` pour ouvrir les formulaires et fiches.
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/access/grants`.
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, RefreshIcon, UserMultiple02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useGrants } from '@/features/access/hooks';
import { GrantsTable } from '@/features/access/grants/table/table';
import type { GrantTableRow, GrantsTableQuery } from '@/features/access/grants/table/types';
import { setOverlayTarget } from '@/lib/constants/routes';

/**
 * Page d’administration de l’historique des attributions plateforme.
 *
 * @returns En-tête, query serveur et table prop-driven de l’historique.
 */
export default function GrantsListPage(): React.JSX.Element {
  const t = useTranslations('admin.accessControl.tables.grants');
  const tPage = useTranslations('navigation.sidebar.accessControlResources.grants');
  const tNavigation = useTranslations('navigation.sidebar');
  const [query, setQuery] = React.useState<GrantsTableQuery>({ limit: 50 });
  const list = useGrants(query, { placeholderData: keepPreviousData });
  const rows = list.data?.items ?? [];
  const isRefreshing = list.isFetching;

  const handleRefresh = React.useCallback(() => {
    void list.refetch();
  }, [list]);

  const handleCreate = React.useCallback(() => {
    setOverlayTarget({ mode: 'create' });
  }, []);

  const handleViewDetails = React.useCallback((row: GrantTableRow) => {
    setOverlayTarget({ mode: 'view', id: row.id });
  }, []);

  const handleRevoke = React.useCallback((row: GrantTableRow) => {
    setOverlayTarget({ mode: 'edit', id: row.id, formView: 'revoke' });
  }, []);
  const headerBadges = React.useMemo(
    () => [
      ...(list.data && !list.isError
        ? [{ label: t('currentPageCount', { count: rows.length }) }]
        : []),
      ...(query.q ? [{ label: `${t('filters.search')}: ${query.q}` }] : []),
      ...(query.isActive
        ? [
            {
              label: `${t('filters.status')}: ${t(
                query.isActive === 'true' ? 'values.active' : 'values.revoked',
              )}`,
            },
          ]
        : []),
    ],
    [list.data, list.isError, query, rows.length, t],
  );

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={tNavigation('accessControl')}
        eyebrowIcon={UserMultiple02Icon}
        title={tPage('title')}
        description={tPage('description')}
        badges={headerBadges}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={handleCreate} className="h-10 gap-2 rounded-lg">
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="h-10 w-full gap-2 rounded-lg sm:w-auto"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden
              />
              {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
          </div>
        }
        className="mb-6"
      />

      {list.isError ? (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5"
        />
      ) : (
        <GrantsTable
          data={rows}
          query={query}
          nextCursor={list.data?.nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          onViewDetails={handleViewDetails}
          onRevoke={handleRevoke}
        />
      )}
    </PageContainer>
  );
}
