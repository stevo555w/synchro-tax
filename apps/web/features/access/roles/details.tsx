'use client';

/**
 * @description **Fiche de détail d’un rôle** dans l’overlay Access.
 *
 * **Lecture** — charge le rôle et ses codes de permissions associés. Le
 * catalogue complet enrichit chaque code avec sa description et sa portée;
 * les codes devenus absents du catalogue restent visibles et ne sont pas
 * supprimés implicitement.
 *
 * **Présentation et actions** — présente la portée, le type (système ou
 * personnalisé), l’organisation propriétaire et la date de création. Les
 * rôles système restent gérés par l’administration plateforme; les rôles
 * personnalisés sont gérés depuis leur organisation ou par un admin plateforme.
 *
 * **États** — la lecture du rôle a un état de chargement et une reprise
 * dédiée. Les erreurs des associations, du catalogue et de suppression
 * sont affichées séparément afin de garder visibles les autres données
 * disponibles; un code de permission sans entrée catalogue reste lisible.
 *
 * **Contrat et sécurité** — `id` est l’UUID du rôle. Le backend permet aux
 * administrateurs plateforme de changer le libellé et les permissions des
 * rôles système, sans modifier leur identité ni les supprimer. Les rôles
 * personnalisés requièrent `members.manage` dans leur organisation ou
 * `platform.manage_users` côté plateforme. Le backend refuse aussi la
 * suppression des rôles encore référencés.
 *
 * **Traductions** — `admin.accessControl.resources.roles.detail`,
 * `admin.accessControl.resources.roles.actions`,
 * `admin.accessControl.tables.roles`,
 * `admin.accessControl.tables.permissions` et
 * `admin.accessControl.rolePermissions`.
 *
 * **Dépend de** : React, `next-intl`, Hugeicons, `Badge`, `Button`,
 * `ConfirmDialog`, `DateDisplay`, `ErrorState`, `LoadingState`,
 * `ResourceDetailsProps`, la navigation localisée, `adminPaths` et les
 * hooks Roles/Permissions.
 *
 * **Utilisé par** : `features/access/overlay/registry.tsx` en mode `view`.
 */

import { useState } from 'react';
import {
  Building03Icon,
  Delete02Icon,
  Key01Icon,
  PencilEdit01Icon,
  Shield01Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Can } from '@/components/common/permission-gate';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import { Link, usePathname } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { adminPaths, orgPaths, overlayPath } from '@/lib/constants/routes';
import { toPermissionSet } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';
import { isApiError } from '@/lib/api/errors';
import {
  useDeleteRole,
  usePermissionCatalog,
  useRole,
  useRolePermissions,
} from '@/features/access/hooks';
import {
  useDeleteOrganizationRole,
  useOrganizationRole,
  useOrganizationRolePermissions,
} from '@/features/organizations/hooks';
import { getAccessRolePresentation } from '@/features/organizations/roles/role-presentation';

/**
 * Charge et rend les métadonnées d’un rôle, ses permissions et ses actions.
 *
 * @param props UUID de rôle, fermeture de l’overlay et callback d’édition.
 * @returns État de chargement, erreur récupérable ou fiche complète du rôle
 *   avec distinctions entre modèle système et rôle personnalisé.
 */
export function RolesDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.accessControl.resources.roles.detail');
  const tActions = useTranslations('admin.accessControl.resources.roles.actions');
  const tRoles = useTranslations('admin.accessControl.tables.roles');
  const tPermissions = useTranslations('admin.accessControl.tables.permissions');
  const tRelation = useTranslations('admin.accessControl.rolePermissions');
  const { session } = useAuth();
  const pathname = usePathname();
  const organizationId =
    pathname.match(/^\/o\/([^/]+)\/settings\/roles(?:\/|$)/)?.[1] ??
    pathname.match(/^\/admin\/organizations\/([^/]+)\/roles(?:\/|$)/)?.[1];
  const isOrganizationContext = pathname.startsWith('/o/');
  const permissions = isOrganizationContext
    ? toPermissionSet(session?.organizationPermissions[organizationId ?? ''] ?? [])
    : (session?.platformPermissions ?? new Set());
  const permissionSession = { permissions };
  const managePermission = isOrganizationContext
    ? PERMISSION.MEMBERS_MANAGE
    : PERMISSION.PLATFORM_MANAGE_USERS;
  const locale = useLocale() as Locale;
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
  const permissionCatalog = usePermissionCatalog();
  const deleteRole = useDeleteRole();
  const deleteScopedOrganizationRole = useDeleteOrganizationRole();
  const isDeleting =
    deleteRole.isPending || (isOrganizationContext && deleteScopedOrganizationRole.isPending);
  const deleteError =
    deleteRole.error ?? (isOrganizationContext ? deleteScopedOrganizationRole.error : null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (role.isError || (!role.isPending && !role.data)) {
    const isUnavailable =
      role.isError &&
      isApiError(role.error) &&
      (role.error.status === 403 || role.error.status === 404);

    return (
      <ErrorState
        error={role.error ?? new Error(t('loadError'))}
        title={isUnavailable ? t('notFound') : t('loadError')}
        onRetry={() => void role.refetch()}
        isPending={role.isFetching}
        retryLabel={t('retry')}
      />
    );
  }

  if (rolePermissions.isError || permissionCatalog.isError) {
    return (
      <div className="flex min-h-full min-w-0 flex-col justify-center gap-4">
        {rolePermissions.isError && (
          <ErrorState
            error={rolePermissions.error}
            onRetry={() => void rolePermissions.refetch()}
            isPending={rolePermissions.isFetching}
            retryLabel={t('retry')}
          />
        )}
        {permissionCatalog.isError && (
          <ErrorState
            error={permissionCatalog.error}
            onRetry={() => void permissionCatalog.refetch()}
            isPending={permissionCatalog.isFetching}
            retryLabel={t('retry')}
          />
        )}
      </div>
    );
  }

  if (
    role.isPending ||
    rolePermissions.isPending ||
    permissionCatalog.isPending ||
    !role.data ||
    !rolePermissions.data ||
    !permissionCatalog.data
  ) {
    return (
      <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
    );
  }

  const item = role.data;
  const assignedCodes = rolePermissions.data.permissionCodes;
  const catalog = permissionCatalog.data;
  const permissionsByCode = new Map(catalog.map((permission) => [permission.code, permission]));
  const scopeIcon = item.scopeKind === 'platform' ? Shield01Icon : Building03Icon;
  const rolePresentation = getAccessRolePresentation(item.code);
  const ownerOrganization = item.organizationId
    ? session?.organizations.find((organization) => organization.id === item.organizationId)
    : undefined;
  const organizationHref = item.organizationId
    ? isOrganizationContext
      ? orgPaths(item.organizationId).settings
      : adminPaths.organizationDetail(item.organizationId)
    : undefined;

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {deleteRole.isError && !confirmDelete && (
        <ErrorState error={deleteError} retryable={false} variant="compact" />
      )}
      {deleteScopedOrganizationRole.isError && !confirmDelete && (
        <ErrorState error={deleteError} retryable={false} variant="compact" />
      )}

      <header className="flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <div
            className={`flex size-14 shrink-0 items-center justify-center rounded-xl ${rolePresentation.toneClassName}`}
            aria-hidden
          >
            <HugeiconsIcon icon={rolePresentation.icon} className="size-7" />
          </div>
          <div className="min-w-0 space-y-2">
            <h2 className="wrap-break-word whitespace-normal text-lg font-semibold">
              {item.label}
            </h2>
            <Badge variant="outline" className={`gap-1.5 ${rolePresentation.toneClassName}`}>
              <HugeiconsIcon icon={rolePresentation.icon} className="size-3 shrink-0" aria-hidden />
              <span className="break-all font-mono">{item.code}</span>
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={item.scopeKind === 'platform' ? 'default' : 'secondary'}>
            <HugeiconsIcon icon={scopeIcon} className="size-3 shrink-0" aria-hidden />
            {tPermissions(`values.${item.scopeKind}`)}
          </Badge>
          <Badge variant={item.isSystem ? 'outline' : 'secondary'}>
            <HugeiconsIcon
              icon={item.isSystem ? Shield01Icon : UserGroupIcon}
              className="size-3 shrink-0"
              aria-hidden
            />
            {tRoles(item.isSystem ? 'values.system' : 'values.custom')}
          </Badge>
        </div>
      </header>

      <DetailFieldSet title={t('identity')}>
        <dl className="space-y-4">
          <DetailField label={t('label')} value={item.label} />
          <DetailField
            label={t('scopeKind')}
            value={
              <Badge
                variant={item.scopeKind === 'platform' ? 'default' : 'secondary'}
                className="gap-1.5"
              >
                <HugeiconsIcon icon={scopeIcon} className="size-3 shrink-0" aria-hidden />
                {tPermissions(`values.${item.scopeKind}`)}
              </Badge>
            }
          />
          <DetailField
            label={t('type')}
            value={
              <Badge variant={item.isSystem ? 'outline' : 'secondary'} className="gap-1.5">
                <HugeiconsIcon
                  icon={item.isSystem ? Shield01Icon : UserGroupIcon}
                  className="size-3 shrink-0"
                  aria-hidden
                />
                {tRoles(item.isSystem ? 'values.system' : 'values.custom')}
              </Badge>
            }
          />
          <DetailField
            label={t('ownerOrganization')}
            value={
              item.organizationId && organizationHref ? (
                <ReferenceLink href={organizationHref} className="inline-flex items-center gap-1.5">
                  <HugeiconsIcon icon={Building03Icon} className="size-4 shrink-0" aria-hidden />
                  {ownerOrganization?.displayName ?? item.organizationId}
                </ReferenceLink>
              ) : !item.organizationId ? (
                <Badge variant="outline" className="gap-1.5">
                  <HugeiconsIcon icon={Shield01Icon} className="size-3 shrink-0" aria-hidden />
                  {t('global')}
                </Badge>
              ) : (
                <span className="text-muted-foreground inline-flex items-center gap-1.5">
                  <HugeiconsIcon icon={Building03Icon} className="size-4 shrink-0" aria-hidden />
                  {item.organizationId}
                </span>
              )
            }
          />
          <DetailField
            label={t('createdAt')}
            value={
              <DateDisplay
                value={item.createdAt}
                locale={locale}
                variant="datetime"
                className="text-sm"
              />
            }
          />
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('permissions')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="outline">{t('permissionCount', { count: assignedCodes.length })}</Badge>
        </div>
        {assignedCodes.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('noPermissions')}</p>
        ) : (
          <ul className="space-y-2">
            {assignedCodes.map((code) => {
              const permission = permissionsByCode.get(code);
              const permissionScopeIcon =
                permission?.scopeKind === 'platform' ? Shield01Icon : Building03Icon;
              return (
                <li
                  key={code}
                  className="grid min-w-0 gap-2 rounded-lg border p-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)] md:items-center"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge variant="outline" className="max-w-full gap-1.5">
                      <HugeiconsIcon icon={Key01Icon} className="size-3 shrink-0" aria-hidden />
                      {permission && !isOrganizationContext ? (
                        <ReferenceLink
                          href={overlayPath(adminPaths.permissions, { mode: 'view', id: code })}
                          className="break-all font-mono text-xs"
                        >
                          {code}
                        </ReferenceLink>
                      ) : (
                        <code className="break-all font-mono text-xs">{code}</code>
                      )}
                    </Badge>
                    {permission && (
                      <Badge
                        variant={permission.scopeKind === 'platform' ? 'default' : 'secondary'}
                        className="gap-1.5"
                      >
                        <HugeiconsIcon
                          icon={permissionScopeIcon}
                          className="size-3 shrink-0"
                          aria-hidden
                        />
                        {tPermissions(`values.${permission.scopeKind}`)}
                      </Badge>
                    )}
                  </div>
                  {permission ? (
                    <p className="text-muted-foreground wrap-break-word whitespace-pre-wrap text-sm">
                      {permission.description}
                    </p>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {tRelation('unknownPermissionDescription')}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DetailFieldSet>

      {item.isSystem && <p className="text-muted-foreground text-sm">{t('systemRoleNotice')}</p>}

      <DetailActionBar>
        <Button
          type="button"
          variant="outline"
          render={
            <Link
              href={
                organizationId
                  ? isOrganizationContext
                    ? orgPaths(organizationId).rolePermissionsForRole(id)
                    : adminPaths.organizationRolePermissionsForRole(organizationId, id)
                  : adminPaths.rolePermissionsForRole(id)
              }
            />
          }
          className="h-10 gap-2"
        >
          <HugeiconsIcon icon={Key01Icon} className="size-4" aria-hidden />
          {t('managePermissions')}
        </Button>
        <Can session={permissionSession} permission={managePermission}>
          {onEdit && (organizationId ? !item.isSystem : item.isSystem) && (
            <Button type="button" onClick={() => onEdit()} className="h-10 gap-2">
              <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
              {tActions('edit')}
            </Button>
          )}
          {!item.isSystem && organizationId && isOrganizationContext && (
            <Button
              type="button"
              variant="destructive"
              className="h-10 gap-2"
              disabled={isDeleting}
              onClick={() => {
                deleteRole.reset();
                deleteScopedOrganizationRole.reset();
                setConfirmDelete(true);
              }}
            >
              <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
              {tActions('delete')}
            </Button>
          )}
        </Can>
      </DetailActionBar>

      <Can session={permissionSession} permission={managePermission}>
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          onConfirm={() => {
            const onSuccess = () => {
              setConfirmDelete(false);
              onClose();
            };
            if (organizationId) {
              if (!isOrganizationContext) return;
              const variables = { organizationId, roleId: id };
              deleteScopedOrganizationRole.mutate(variables, { onSuccess });
            } else {
              deleteRole.mutate(id, { onSuccess });
            }
          }}
          isPending={isDeleting}
          title={t('deleteTitle')}
          description={t('deleteDescription', { label: item.label })}
          confirmLabel={tActions('delete')}
          cancelLabel={tActions('cancel')}
          variant="destructive"
        >
          {deleteError && <ErrorState error={deleteError} retryable={false} variant="compact" />}
        </ConfirmDialog>
      </Can>
    </div>
  );
}
