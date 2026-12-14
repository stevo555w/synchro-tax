'use client';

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
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { RolesTable } from '@/features/access/roles/table/table';
import type { RolesTableQuery, RoleTableRow } from '@/features/access/roles/table/types';
import {
  useDeleteOrganizationRole,
  useOrganizationRoles,
  useUpdateOrganizationRole,
} from '@/features/organizations/hooks';
import {
  usePlatformOrganization,
  usePlatformOrganizationRoles,
} from '@/features/organizations/hooks/use-platform';
import { useRouter } from '@/i18n/navigation';
import { adminPaths, orgPaths, setOverlayTarget } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { hasPermission } from '@/lib/auth/permissions';
import { useAuth } from '@/providers/auth-provider';

/**
 * Liste les rôles organisationnels dans les deux contextes.
 *
 * La vue plateforme utilise l'endpoint de lecture dédié, sans exiger une
 * adhésion active; la vue propriétaire conserve l'endpoint organisationnel.
 */
export function OrganizationRolesManager({
  organizationId,
  context = 'platform',
}: {
  organizationId: string;
  context?: 'organization' | 'platform';
}): React.JSX.Element {
  const t = useTranslations('admin.accessControl.tables.roles');
  const tDetail = useTranslations('admin.accessControl.resources.roles.detail');
  const tForm = useTranslations('admin.accessControl.resources.roles.form');
  const tActions = useTranslations('admin.accessControl.resources.roles.actions');
  const tPage = useTranslations('navigation.sidebar.accessControlResources.roles');
  const router = useRouter();
  const { session } = useAuth();
  const isPlatformContext = context === 'platform';
  const permissions = isPlatformContext
    ? (session?.platformPermissions ?? new Set())
    : new Set(session?.organizationPermissions[organizationId] ?? []);
  const managePermission = isPlatformContext
    ? PERMISSION.PLATFORM_MANAGE_USERS
    : PERMISSION.MEMBERS_MANAGE;
  const canRead = hasPermission(
    permissions,
    isPlatformContext ? PERMISSION.PLATFORM_MANAGE_USERS : PERMISSION.MEMBERS_MANAGE,
  );
  const permissionSession = { permissions };
  const [query, setQuery] = React.useState<RolesTableQuery>({
    limit: 50,
    isSystem: 'false',
  });
  const organizationList = useOrganizationRoles(organizationId, query, {
    enabled: canRead && !isPlatformContext,
    placeholderData: keepPreviousData,
  });
  const platformList = usePlatformOrganizationRoles(organizationId, query, {
    enabled: canRead && isPlatformContext,
    placeholderData: keepPreviousData,
  });
  const list = isPlatformContext ? platformList : organizationList;
  const platformOrganization = usePlatformOrganization(organizationId, {
    enabled: isPlatformContext,
  });
  const updateOrganizationRole = useUpdateOrganizationRole();
  const deleteOrganizationRole = useDeleteOrganizationRole();
  const deleteRole = deleteOrganizationRole;
  const [deletingRole, setDeletingRole] = React.useState<RoleTableRow | null>(null);
  const rows = list.data?.items ?? [];
  const isRefreshing = list.isFetching;
  const platformOrganizationName =
    platformOrganization.data?.tradeName || platformOrganization.data?.legalName;

  const headerBadges = React.useMemo(
    () =>
      list.data && !list.isError
        ? [{ label: t('currentPageCount', { count: rows.length }) }]
        : undefined,
    [list.data, list.isError, rows.length, t],
  );
  const handleRefresh = React.useCallback(() => void list.refetch(), [list]);
  const handleUpdateRole = React.useCallback(
    async (
      row: RoleTableRow,
      body: Parameters<typeof updateOrganizationRole.mutateAsync>[0]['body'],
    ) => {
      if (isPlatformContext) return;
      await updateOrganizationRole.mutateAsync({
        organizationId,
        roleId: row.id,
        body,
      });
    },
    [organizationId, isPlatformContext, updateOrganizationRole],
  );
  const handleDeleteRole = React.useCallback(
    (row: RoleTableRow) => {
      deleteRole.reset();
      setDeletingRole(row);
    },
    [deleteRole],
  );
  const handleViewPermissions = React.useCallback(
    (row: RoleTableRow) => {
      router.push(
        isPlatformContext
          ? adminPaths.organizationRolePermissionsForRole(organizationId, row.id)
          : orgPaths(organizationId).rolePermissionsForRole(row.id),
      );
    },
    [isPlatformContext, organizationId, router],
  );
  const renderTable = (editable: boolean) => (
    <RolesTable
      data={rows}
      query={query}
      nextCursor={list.data?.nextCursor ?? null}
      isLoading={list.isFetching}
      canManage={editable}
      isOrganizationContext
      showSystemFilter={false}
      onQueryChange={(nextQuery) => setQuery({ ...nextQuery, isSystem: 'false' })}
      onUpdateRole={handleUpdateRole}
      onViewDetails={(row) => setOverlayTarget({ mode: 'view', id: row.id })}
      onEdit={(row) => setOverlayTarget({ mode: 'edit', id: row.id })}
      onDelete={handleDeleteRole}
      onViewPermissions={handleViewPermissions}
    />
  );
  const headerActions = (
    <div className="flex flex-wrap gap-2">
      {canRead ? (
        <Button
          type="button"
          onClick={() => setOverlayTarget({ mode: 'create' })}
          className="h-10 gap-2 rounded-lg"
        >
          <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
          {t('actions.create')}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        onClick={handleRefresh}
        disabled={!canRead || isRefreshing}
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
  );

  return (
    <PageContainer as="main" size="wide">
      {isPlatformContext ? (
        <PageHeader
          eyebrow={tPage('title')}
          eyebrowIcon={Shield01Icon}
          title={
            platformOrganizationName ? (
              <span className="inline-flex flex-wrap items-baseline gap-2">
                {tPage('title')}
                <span className="text-muted-foreground" aria-hidden>
                  ·
                </span>
                <PageHeaderValue>{platformOrganizationName}</PageHeaderValue>
              </span>
            ) : (
              tPage('title')
            )
          }
          description={tPage('description')}
          badges={headerBadges}
          actions={headerActions}
        />
      ) : (
        <PageHeader
          eyebrow={tPage('title')}
          eyebrowIcon={Shield01Icon}
          title={tPage('title')}
          description={tPage('description')}
          badges={headerBadges}
          actions={headerActions}
        />
      )}

      {!canRead ? (
        <ErrorState error={tForm('permissionDenied')} retryable={false} />
      ) : list.isError ? (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <Can
          session={permissionSession}
          permission={managePermission}
          fallback={renderTable(false)}
        >
          {renderTable(true)}
        </Can>
      )}

      <Can session={permissionSession} permission={managePermission}>
        <ConfirmDialog
          open={Boolean(deletingRole)}
          onOpenChange={(open) => {
            if (!open && !deleteRole.isPending) setDeletingRole(null);
          }}
          onConfirm={() => {
            if (!deletingRole) return;
            deleteRole.mutate(
              { organizationId, roleId: deletingRole.id },
              { onSuccess: () => setDeletingRole(null) },
            );
          }}
          isPending={deleteRole.isPending}
          title={tDetail('deleteTitle')}
          description={tDetail('deleteDescription', { label: deletingRole?.label ?? '' })}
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
