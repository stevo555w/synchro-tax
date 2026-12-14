'use client';

/**
 * Navigation horizontale des ressources d'une organisation dans
 * l'administration plateforme.
 *
 * @remarks Chaque destination conserve l'identifiant de l'organisation
 * propriétaire et l'état actif correspond uniquement à la ressource courante.
 */

import { Award02Icon, CancelCircleIcon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';

import { StatusBadge } from '@/components/common/status-badge';
import { Spinner } from '@/components/common/loading';
import { usePlatformOrganization } from '@/features/organizations/hooks/use-platform';
import { usePathname } from '@/i18n/navigation';
import {
  ORGANIZATION_RESOURCE_GROUPS,
  organizationScopedResourceHref,
} from './scoped-resource-catalog';
import { OrganizationScopedResourceMenu } from './scoped-resource-menu';

/**
 * Rend les ressources de consultation associées à une organisation.
 *
 * @param props Identifiant de l'organisation propriétaire des ressources.
 * @returns Une navigation horizontale avec un seul lien actif.
 */
export function OrganizationScopeNavigation({ organizationId }: { organizationId: string }) {
  const pathname = usePathname();
  const t = useTranslations('admin.organizationAudits');
  const tableT = useTranslations('admin.organizations.table');
  const detailT = useTranslations('admin.organizationAudits.organizations.detail');
  const organization = usePlatformOrganization(organizationId);
  const currentPath = pathname.replace(/\/$/, '');
  const selectedOrganization =
    organization.data?.tradeName ||
    organization.data?.legalName ||
    (organization.isPending ? detailT('loading') : t('unavailable'));
  const initials =
    selectedOrganization
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'O';
  const currentResourceId =
    ORGANIZATION_RESOURCE_GROUPS.flatMap((group) => group.resources).find((resourceId) => {
      const href = organizationScopedResourceHref(organizationId, resourceId);
      return currentPath === href || currentPath.startsWith(`${href}/`);
    }) ?? 'memberships';

  return (
    <nav
      aria-label={t('resourceNavigation')}
      className="flex min-w-0 flex-col gap-3 border-b py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar className="size-10 shrink-0 rounded-full">
          <AvatarImage
            src={organization.data?.logoUrl ?? undefined}
            alt=""
            className="rounded-full"
          />
          <AvatarFallback className="rounded-full text-xs font-semibold">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">{t('organizations.singular')}</p>
          <p className="truncate text-sm font-semibold" title={selectedOrganization}>
            {organization.isPending ? (
              <span className="inline-flex items-center gap-2">
                <Spinner size="sm" ariaLabel={selectedOrganization} />
                {selectedOrganization}
              </span>
            ) : (
              selectedOrganization
            )}
          </p>
          {organization.data && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              <StatusBadge status={organization.data.verificationStatus} />
              <Badge
                variant="outline"
                className={
                  organization.data.closedAt
                    ? 'bg-destructive/10 text-destructive gap-1.5 border-transparent'
                    : 'gap-1.5 border-transparent bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }
              >
                <HugeiconsIcon
                  icon={organization.data.closedAt ? CancelCircleIcon : CheckmarkCircle02Icon}
                  className="size-3"
                  aria-hidden
                />
                {organization.data.closedAt ? detailT('closed') : detailT('active')}
              </Badge>
              <Badge
                variant="outline"
                className={
                  organization.data.isMarketplacePublic
                    ? 'bg-primary/10 text-primary gap-1.5 border-transparent'
                    : 'bg-muted text-muted-foreground gap-1.5 border-transparent'
                }
              >
                <HugeiconsIcon
                  icon={
                    organization.data.isMarketplacePublic ? CheckmarkCircle02Icon : CancelCircleIcon
                  }
                  className="size-3"
                  aria-hidden
                />
                {organization.data.isMarketplacePublic
                  ? tableT('values.published')
                  : tableT('values.unpublished')}
              </Badge>
              {organization.data.isFeatured && (
                <Badge
                  variant="outline"
                  className="gap-1.5 border-transparent bg-amber-500/10 text-amber-700 dark:text-amber-300"
                >
                  <HugeiconsIcon icon={Award02Icon} className="size-3" aria-hidden />
                  {tableT('values.featured')}
                </Badge>
              )}
            </div>
          )}
        </div>
      </div>

      <OrganizationScopedResourceMenu
        organizationId={organizationId}
        variant="scope"
        currentResourceId={currentResourceId}
      />
    </nav>
  );
}
