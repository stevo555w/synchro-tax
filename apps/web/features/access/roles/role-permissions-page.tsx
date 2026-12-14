'use client';

/**
 * Rôle : orchestre la page imbriquée des permissions d’un rôle.
 *
 * Le rôle, le catalogue complet, les associations, leurs erreurs et la
 * mutation sont tous gérés ici. La table reçoit uniquement des données
 * prêtes à afficher et un callback de remplacement atomique.
 *
 * Dépend de :
 *   - `useRole`, `usePermissionCatalog`, `useRolePermissions`,
 *     `useSetRolePermissions` et `useDeleteRole` pour l’état de la ressource;
 *   - `RolePermissionsTable` pour la recherche, la sélection et la pagination
 *     locale des associations;
 *   - `PageHeader`, `PageContainer`, `LoadingState` et `ErrorState`
 *     pour la structure et les états de page.
 *
 * Présentation partagée entre les routes plateforme et organisation.
 *
 * Utilisé par :
 *   - Routes de permissions des rôles sous Access et Platform Organizations.
 *
 * Les paramètres sont asynchrones selon Next.js 16 et sont lus dans ce
 * Client Component avec `React.use(params)`.
 */

import * as React from 'react';
import {
  ArrowLeft01Icon,
  Delete02Icon,
  PencilEdit01Icon,
  RefreshIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { Can } from '@/components/common/permission-gate';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import {
  useDeleteRole,
  usePermissionCatalog,
  useRole,
  useRolePermissions,
  useSetRolePermissions,
} from '@/features/access/hooks';
import { RolePermissionsTable } from '@/features/access/permissions/table/table';
import type { RolePermissionTableRow } from '@/features/access/permissions/table/types';
import { useAuth } from '@/providers/auth-provider';
import { toPermissionSet } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { adminPaths, orgPaths, setOverlayTarget } from '@/lib/constants/routes';

import {
  useOrganizationRole,
  useOrganizationRolePermissions,
  useReplaceOrganizationRolePermissions,
  useDeleteOrganizationRole,
} from '@/features/organizations/hooks';

interface RolePermissionsPageProps {
  /** UUID du rôle, déjà résolu par la route Next.js. */
  roleId: string;
  /** Présent pour les rôles personnalisés gérés dans l’organisation. */
  organizationId?: string;
}

/**
 * Affiche la page complète des permissions d’un rôle.
 *
 * @param props Paramètres asynchrones de la route; `id` est l’UUID du rôle.
 * @returns Page avec métadonnées et actions dans le header, états centrés et
 *   table relationnelle prop-driven.
 */
export function RolePermissionsPage({
  roleId: id,
  organizationId,
}: RolePermissionsPageProps): React.JSX.Element {
  const t = useTranslations('admin.accessControl.rolePermissions');
  const tAccess = useTranslations('admin.accessControl');
  const tPermissionTable = useTranslations('admin.accessControl.tables.permissions');
  const tRoleTable = useTranslations('admin.accessControl.tables.roles');
  const tRoleActions = useTranslations('admin.accessControl.resources.roles.actions');
  const tRoleDetail = useTranslations('admin.accessControl.resources.roles.detail');
  const router = useRouter();
  const pathname = usePathname();
  const { session } = useAuth();
  const isOrganizationContext = pathname.startsWith('/o/');
  const permissions = isOrganizationContext
    ? toPermissionSet(session?.organizationPermissions[organizationId ?? ''] ?? [])
    : (session?.platformPermissions ?? new Set());
  const permissionSession = { permissions };
  const managePermission = isOrganizationContext
    ? PERMISSION.MEMBERS_MANAGE
    : PERMISSION.PLATFORM_MANAGE_USERS;

  const systemRole = useRole(id, { enabled: !organizationId });
  const scopedOrganizationRole = useOrganizationRole(organizationId ?? '', id, {
    enabled: Boolean(organizationId) && isOrganizationContext,
  });
  const organizationRole = useOrganizationRole(organizationId ?? '', id, {
    enabled: Boolean(organizationId) && !isOrganizationContext,
  });
  const role = !organizationId
    ? systemRole
    : isOrganizationContext
      ? scopedOrganizationRole
      : organizationRole;
  const permissionCatalog = usePermissionCatalog();
  const systemPermissions = useRolePermissions(id, { enabled: !organizationId });
  const scopedOrganizationPermissions = useOrganizationRolePermissions(organizationId ?? '', id, {
    enabled: Boolean(organizationId) && isOrganizationContext,
  });
  const organizationPermissions = useOrganizationRolePermissions(organizationId ?? '', id, {
    enabled: Boolean(organizationId) && !isOrganizationContext,
  });
  const rolePermissions = !organizationId
    ? systemPermissions
    : isOrganizationContext
      ? scopedOrganizationPermissions
      : organizationPermissions;
  const setRolePermissions = useSetRolePermissions();
  const setScopedOrganizationRolePermissions = useReplaceOrganizationRolePermissions();
  const deleteRole = useDeleteRole();
  const deleteScopedOrganizationRole = useDeleteOrganizationRole();
  const isSaving =
    setRolePermissions.isPending ||
    (isOrganizationContext && setScopedOrganizationRolePermissions.isPending);
  const mutationError =
    setRolePermissions.error ??
    (isOrganizationContext ? setScopedOrganizationRolePermissions.error : null);
  const isDeleting =
    deleteRole.isPending || (isOrganizationContext && deleteScopedOrganizationRole.isPending);
  const deleteError =
    deleteRole.error ?? (isOrganizationContext ? deleteScopedOrganizationRole.error : null);
  const [confirmRoleDelete, setConfirmRoleDelete] = React.useState(false);

  const assignedCodes = React.useMemo(
    () => rolePermissions.data?.permissionCodes ?? [],
    [rolePermissions.data?.permissionCodes],
  );
  const rows = React.useMemo<RolePermissionTableRow[]>(() => {
    const catalogByCode = new Map(
      (permissionCatalog.data ?? []).map((permission) => [permission.code, permission]),
    );
    const unknownDescription = t('unknownPermissionDescription');

    return assignedCodes.map((code) => {
      const permission = catalogByCode.get(code);
      return permission && permission.scopeKind === role.data?.scopeKind
        ? { ...permission, searchText: `${permission.code} ${permission.description}` }
        : {
            code,
            scopeKind: 'unknown',
            description: unknownDescription,
            searchText: `${code} ${unknownDescription} ${t('unknownScope')}`,
          };
    });
  }, [assignedCodes, permissionCatalog.data, role.data?.scopeKind, t]);

  const isRefreshing =
    role.isFetching || permissionCatalog.isFetching || rolePermissions.isFetching;
  const isInitialLoading =
    role.isPending || permissionCatalog.isPending || rolePermissions.isPending;
  const isReady = Boolean(role.data && permissionCatalog.data && rolePermissions.data);
  const hasQueryError = role.isError || permissionCatalog.isError || rolePermissions.isError;

  const headerBadges = React.useMemo(
    () =>
      role.data
        ? [
            { label: `${tRoleTable('columns.code')}: ${role.data.code}` },
            {
              label: `${tPermissionTable('columns.scopeKind')}: ${tPermissionTable(
                role.data.scopeKind === 'platform' ? 'values.platform' : 'values.organization',
              )}`,
            },
            {
              label: tRoleTable(role.data.isSystem ? 'values.system' : 'values.custom'),
            },
            ...(rolePermissions.data && !rolePermissions.isError
              ? [{ label: t('assignedCount', { count: assignedCodes.length }) }]
              : []),
          ]
        : undefined,
    [
      assignedCodes.length,
      role.data,
      rolePermissions.data,
      rolePermissions.isError,
      t,
      tPermissionTable,
      tRoleTable,
    ],
  );

  const handleRefresh = React.useCallback(() => {
    void Promise.all([role.refetch(), permissionCatalog.refetch(), rolePermissions.refetch()]);
  }, [permissionCatalog, role, rolePermissions]);

  const handleSetRolePermissions = React.useCallback(
    async (permissionCodes: string[]) => {
      setRolePermissions.reset();
      setScopedOrganizationRolePermissions.reset();
      if (organizationId) {
        if (!isOrganizationContext) return;
        const variables = {
          organizationId,
          roleId: id,
          body: { permissionCodes },
        };
        await setScopedOrganizationRolePermissions.mutateAsync(variables);
      } else {
        await setRolePermissions.mutateAsync({ id, body: { permissionCodes } });
      }
    },
    [
      id,
      isOrganizationContext,
      organizationId,
      setRolePermissions,
      setScopedOrganizationRolePermissions,
    ],
  );

  const handleDeleteRole = React.useCallback(() => {
    const onSuccess = () => {
      setConfirmRoleDelete(false);
      router.push(
        organizationId
          ? isOrganizationContext
            ? orgPaths(organizationId).roles
            : adminPaths.organizationResourceForOrganization(organizationId, 'roles')
          : adminPaths.roles,
      );
    };
    if (organizationId) {
      if (!isOrganizationContext) return;
      const variables = { organizationId, roleId: id };
      deleteScopedOrganizationRole.mutate(variables, { onSuccess });
    } else {
      deleteRole.mutate(id, { onSuccess });
    }
  }, [deleteRole, deleteScopedOrganizationRole, id, isOrganizationContext, organizationId, router]);
  const renderPermissionsTable = (canEdit: boolean) => (
    <RolePermissionsTable
      key={id}
      data={rows}
      catalog={(permissionCatalog.data ?? []).filter(
        (permission) => role.data?.scopeKind === permission.scopeKind,
      )}
      canEdit={canEdit}
      isLoading={isRefreshing}
      isSaving={isSaving}
      mutationError={mutationError}
      onSetPermissions={handleSetRolePermissions}
    />
  );
  const roleTitle = role.data
    ? t.rich('titleWithRole', {
        role: (chunks) => <PageHeaderValue>{chunks}</PageHeaderValue>,
        roleName: role.data.label,
      })
    : t('title');
  const headerActions = (
    <div className="flex flex-wrap gap-2">
      <Can session={permissionSession} permission={managePermission}>
        {role.data &&
          (organizationId ? isOrganizationContext && !role.data.isSystem : role.data.isSystem) && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOverlayTarget({ mode: 'edit', id })}
                className="h-10 gap-2"
              >
                <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
                {tRoleActions('edit')}
              </Button>
              {organizationId && isOrganizationContext && !role.data.isSystem && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    deleteRole.reset();
                    deleteScopedOrganizationRole.reset();
                    setConfirmRoleDelete(true);
                  }}
                  disabled={isDeleting}
                  className="h-10 gap-2"
                >
                  <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
                  {tRoleActions('delete')}
                </Button>
              )}
            </>
          )}
      </Can>
      <Button
        type="button"
        variant="outline"
        onClick={handleRefresh}
        disabled={isRefreshing}
        className="h-10 gap-2"
      >
        <HugeiconsIcon
          icon={RefreshIcon}
          className={isRefreshing ? 'size-4 animate-spin' : 'size-4'}
          aria-hidden
        />
        {isRefreshing
          ? tPermissionTable('actions.refreshing')
          : tPermissionTable('actions.refresh')}
      </Button>
    </div>
  );

  return (
    <PageContainer as="main" size="wide">
      <Link
        href={
          organizationId
            ? isOrganizationContext
              ? orgPaths(organizationId).roles
              : adminPaths.organizationResourceForOrganization(organizationId, 'roles')
            : adminPaths.roles
        }
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-2 text-sm transition-colors hover:underline"
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
        {t('backToRoles')}
      </Link>
      <PageHeader
        title={roleTitle}
        description={t('description')}
        badges={headerBadges}
        actions={headerActions}
      />

      {hasQueryError ? (
        <div className="flex min-h-[50svh] flex-col items-center justify-center gap-8">
          {role.isError && (
            <ErrorState
              error={role.error}
              onRetry={() => void role.refetch()}
              isPending={role.isFetching}
              retryLabel={tPermissionTable('actions.retry')}
              className="max-w-none"
            />
          )}
          {permissionCatalog.isError && (
            <ErrorState
              error={permissionCatalog.error}
              onRetry={() => void permissionCatalog.refetch()}
              isPending={permissionCatalog.isFetching}
              retryLabel={tPermissionTable('actions.retry')}
              className="max-w-none"
            />
          )}
          {rolePermissions.isError && (
            <ErrorState
              error={rolePermissions.error}
              onRetry={() => void rolePermissions.refetch()}
              isPending={rolePermissions.isFetching}
              retryLabel={tPermissionTable('actions.retry')}
              className="max-w-none"
            />
          )}
        </div>
      ) : isInitialLoading || !isReady ? (
        <LoadingState
          variant="centered"
          label={tAccess('loading')}
          description={tAccess('loadingDescription')}
        />
      ) : (
        <>
          {role.data?.isSystem && (
            <p className="text-muted-foreground mb-4 text-sm">{t('systemRoleNotice')}</p>
          )}
          <Can
            session={permissionSession}
            permission={managePermission}
            fallback={renderPermissionsTable(false)}
          >
            {renderPermissionsTable(
              Boolean(
                role.data &&
                (organizationId
                  ? isOrganizationContext && !role.data.isSystem
                  : role.data.isSystem),
              ),
            )}
          </Can>
        </>
      )}

      <Can session={permissionSession} permission={managePermission}>
        <ConfirmDialog
          open={confirmRoleDelete}
          onOpenChange={(open) => {
            if (!open && !isDeleting) setConfirmRoleDelete(false);
          }}
          onConfirm={handleDeleteRole}
          isPending={isDeleting}
          title={tRoleDetail('deleteTitle')}
          description={tRoleDetail('deleteDescription', { label: role.data?.label ?? '' })}
          confirmLabel={tRoleActions('delete')}
          cancelLabel={tRoleActions('cancel')}
          variant="destructive"
        >
          {deleteError && <ErrorState error={deleteError} retryable={false} variant="compact" />}
        </ConfirmDialog>
      </Can>
    </PageContainer>
  );
}
