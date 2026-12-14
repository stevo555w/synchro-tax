'use client';

/**
 * Rôle : Orchestre le catalogue d’administration des permissions : query
 * serveur, modification de description, détails et création.
 *
 * La table prop-driven s’occupe de la recherche avec debounce, des facettes
 * et de la navigation keyset; la page possède la query et les mutations.
 *
 * Dépend de :
 *   - `usePermissions` et `useUpdatePermission` pour charger et modifier
 *     les descriptions permises par le DTO;
 *   - `PermissionsTable` pour les contrôles de recherche et de pagination;
 *   - les composants communs de page, d’erreur et de bouton;
 *   - `setOverlayTarget` pour créer ou consulter une permission.
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/access/permissions`.
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, Key01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useDeletePermission, usePermissions, useUpdatePermission } from '@/features/access/hooks';
import { PermissionsTable } from '@/features/access/permissions/table/table';
import type {
  PermissionTableRow,
  PermissionsTableQuery,
} from '@/features/access/permissions/table/types';
import { setOverlayTarget } from '@/lib/constants/routes';

/**
 * Page d’administration du catalogue des permissions.
 *
 * @returns En-tête, query serveur et table prop-driven du catalogue.
 */
export default function PermissionsListPage(): React.JSX.Element {
  const t = useTranslations('admin.accessControl.tables.permissions');
  const tDetails = useTranslations('admin.accessControl.resources.permissions.detail');
  const tActions = useTranslations('admin.accessControl.resources.permissions.actions');
  const tPage = useTranslations('navigation.sidebar.accessControlResources.permissions');
  const tNavigation = useTranslations('navigation.sidebar');
  const [query, setQuery] = React.useState<PermissionsTableQuery>({ limit: 50 });
  const list = usePermissions(query, { placeholderData: keepPreviousData });
  const updatePermission = useUpdatePermission();
  const deletePermission = useDeletePermission();
  const [deletingPermission, setDeletingPermission] = React.useState<PermissionTableRow | null>(
    null,
  );
  const rows = list.data?.items ?? [];
  const isRefreshing = list.isFetching;

  const handleRefresh = React.useCallback(() => {
    void list.refetch();
  }, [list]);

  const handleCreate = React.useCallback(() => {
    setOverlayTarget({ mode: 'create' });
  }, []);

  const handleUpdatePermission = React.useCallback(
    async (
      row: PermissionTableRow,
      body: Parameters<typeof updatePermission.mutateAsync>[0]['body'],
    ) => {
      await updatePermission.mutateAsync({ code: row.code, body });
    },
    [updatePermission],
  );

  const handleViewDetails = React.useCallback((row: PermissionTableRow) => {
    setOverlayTarget({ mode: 'view', id: row.code });
  }, []);

  const handleEdit = React.useCallback((row: PermissionTableRow) => {
    setOverlayTarget({ mode: 'edit', id: row.code });
  }, []);

  const handleDelete = React.useCallback(
    (row: PermissionTableRow) => {
      deletePermission.reset();
      setDeletingPermission(row);
    },
    [deletePermission],
  );
  const headerBadges = React.useMemo(
    () => [
      ...(list.data && !list.isError
        ? [{ label: t('currentPageCount', { count: rows.length }) }]
        : []),
      ...(query.q ? [{ label: `${t('filters.search')}: ${query.q}` }] : []),
      ...(query.scopeKind
        ? [
            {
              label: `${t('filters.scopeKind')}: ${
                query.scopeKind === 'organization'
                  ? t('values.organization')
                  : query.scopeKind === 'platform'
                    ? t('values.platform')
                    : query.scopeKind
              }`,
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
        eyebrowIcon={Key01Icon}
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
        <PermissionsTable
          data={rows}
          query={query}
          nextCursor={list.data?.nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          onUpdatePermission={handleUpdatePermission}
          onViewDetails={handleViewDetails}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      )}
      <ConfirmDialog
        open={Boolean(deletingPermission)}
        onOpenChange={(open) => {
          if (!open && !deletePermission.isPending) setDeletingPermission(null);
        }}
        onConfirm={() => {
          if (!deletingPermission) return;
          deletePermission.mutate(deletingPermission.code, {
            onSuccess: () => setDeletingPermission(null),
          });
        }}
        isPending={deletePermission.isPending}
        title={tDetails('deleteTitle')}
        description={tDetails('deleteDescription', { code: deletingPermission?.code ?? '' })}
        confirmLabel={tActions('delete')}
        cancelLabel={tActions('cancel')}
        variant="destructive"
      >
        {deletePermission.isError && (
          <ErrorState error={deletePermission.error} retryable={false} variant="compact" />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}
