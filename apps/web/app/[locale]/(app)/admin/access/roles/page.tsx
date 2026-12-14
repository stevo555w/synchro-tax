'use client';

/**
 * Rôle : Orchestre la page d’administration des rôles : query serveur,
 * modification du libellé, actions de navigation et état de rafraîchissement.
 *
 * La table reste prop-driven; elle gère uniquement la saisie avec debounce,
 * les facettes et la navigation par curseur. Cette page possède la query
 * source de vérité et fournit les mutations/actions.
 *
 * Dépend de :
 *   - `useRoles` et `useUpdateRole` pour la lecture et la mise à jour autorisée;
 *   - `RolesTable` pour la recherche, les filtres et la pagination;
 *   - `PageHeader`, `PageContainer`, `ErrorState` et `Button` pour la page;
 *   - `setOverlayTarget` pour ouvrir les fiches et le formulaire de création.
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/access/roles`.
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, RefreshIcon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { Can } from '@/components/common/permission-gate';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useDeleteRole, useRoles, useUpdateRole } from '@/features/access/hooks';
import { RolesTable } from '@/features/access/roles/table/table';
import type { RolesTableQuery, RoleTableRow } from '@/features/access/roles/table/types';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/providers/auth-provider';
import { PERMISSION } from '@/lib/constants/permissions';
import { adminPaths, setOverlayTarget } from '@/lib/constants/routes';

/**
 * Page d’administration du catalogue des rôles.
 *
 * @returns En-tête d’administration, query paginée et table prop-driven.
 */
export default function RolesListPage(): React.JSX.Element {
  const t = useTranslations('admin.accessControl.tables.roles');
  const tDetails = useTranslations('admin.accessControl.resources.roles.detail');
  const tActions = useTranslations('admin.accessControl.resources.roles.actions');
  const tPage = useTranslations('navigation.sidebar.accessControlResources.roles');
  const tNavigation = useTranslations('navigation.sidebar');
  const router = useRouter();
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const [query, setQuery] = React.useState<RolesTableQuery>({ limit: 50, isSystem: 'true' });
  const list = useRoles(query, { placeholderData: keepPreviousData });
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const [deletingRole, setDeletingRole] = React.useState<RoleTableRow | null>(null);
  const rows = list.data?.items ?? [];
  const isRefreshing = list.isFetching;

  const handleRefresh = React.useCallback(() => {
    void list.refetch();
  }, [list]);

  const handleCreate = React.useCallback(() => {
    setOverlayTarget({ mode: 'create' });
  }, []);

  const handleUpdateRole = React.useCallback(
    async (row: RoleTableRow, body: Parameters<typeof updateRole.mutateAsync>[0]['body']) => {
      await updateRole.mutateAsync({ id: row.id, body });
    },
    [updateRole],
  );

  const handleViewDetails = React.useCallback((row: RoleTableRow) => {
    setOverlayTarget({ mode: 'view', id: row.id });
  }, []);

  const handleEdit = React.useCallback((row: RoleTableRow) => {
    setOverlayTarget({ mode: 'edit', id: row.id });
  }, []);

  const handleDelete = React.useCallback(
    (row: RoleTableRow) => {
      deleteRole.reset();
      setDeletingRole(row);
    },
    [deleteRole],
  );

  const handleViewPermissions = React.useCallback(
    (row: RoleTableRow) => {
      router.push(adminPaths.rolePermissionsForRole(row.id));
    },
    [router],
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
      ...(query.isSystem !== undefined
        ? [
            {
              label: `${t('filters.isSystem')}: ${t(
                query.isSystem === 'true' ? 'values.system' : 'values.custom',
              )}`,
            },
          ]
        : []),
    ],
    [list.data, list.isError, query, rows.length, t],
  );
  const renderRolesTable = (canManage: boolean) => (
    <RolesTable
      data={rows}
      query={query}
      nextCursor={list.data?.nextCursor}
      isLoading={list.isFetching}
      canManage={canManage}
      showSystemFilter={false}
      onQueryChange={(nextQuery) => setQuery({ ...nextQuery, isSystem: 'true' })}
      onUpdateRole={handleUpdateRole}
      onViewDetails={handleViewDetails}
      onEdit={handleEdit}
      onDelete={handleDelete}
      onViewPermissions={handleViewPermissions}
    />
  );

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={tNavigation('accessControl')}
        eyebrowIcon={Shield01Icon}
        title={tPage('title')}
        description={tPage('description')}
        badges={headerBadges}
        actions={
          <div className="flex flex-wrap gap-2">
            <Can session={permissionSession} permission={PERMISSION.PLATFORM_MANAGE_USERS}>
              <Button type="button" onClick={handleCreate} className="h-10 gap-2 rounded-lg">
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                {t('actions.create')}
              </Button>
            </Can>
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
        <Can
          session={permissionSession}
          permission={PERMISSION.PLATFORM_MANAGE_USERS}
          fallback={renderRolesTable(false)}
        >
          {renderRolesTable(true)}
        </Can>
      )}
      <Can session={permissionSession} permission={PERMISSION.PLATFORM_MANAGE_USERS}>
        <ConfirmDialog
          open={Boolean(deletingRole)}
          onOpenChange={(open) => {
            if (!open && !deleteRole.isPending) setDeletingRole(null);
          }}
          onConfirm={() => {
            if (!deletingRole) return;
            deleteRole.mutate(deletingRole.id, {
              onSuccess: () => setDeletingRole(null),
            });
          }}
          isPending={deleteRole.isPending}
          title={tDetails('deleteTitle')}
          description={tDetails('deleteDescription', { label: deletingRole?.label ?? '' })}
          confirmLabel={tActions('delete')}
          cancelLabel={tActions('cancel')}
          variant="destructive"
        >
          {deleteRole.isError && (
            <ErrorState error={deleteRole.error} retryable={false} variant="compact" />
          )}
        </ConfirmDialog>
      </Can>
    </PageContainer>
  );
}
