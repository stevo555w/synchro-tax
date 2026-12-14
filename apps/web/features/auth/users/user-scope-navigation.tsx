'use client';

/**
 * @module features/auth/users/user-scope-navigation
 * @description En-tête scoppé d'un compte dans l'administration plateforme.
 *
 * À gauche, l'identité du compte est affichée avec son avatar et son nom.
 * À droite, un sélecteur compact permet de changer de ressource scoppée
 * (`permissions`, `sessions`, `consents`, `devices`, `mfa-factors`,
 * `oauth-identities`) sans perdre l'identifiant du compte courant.
 *
 * Le composant reflète la forme du fil d'Ariane :
 * « utilisateur → ressource » avec des contrôles de même hauteur.
 *
 * Dépend de :
 * - `usePlatformUser` pour charger l'identité du compte;
 * - `@workspace/ui/components/{avatar,select}` pour l'identité et le menu;
 * - `@/i18n/navigation` pour conserver la locale courante;
 * - `@/lib/constants/routes` pour les chemins scoppés et les ressources.
 *
 * Utilisé uniquement par le layout
 * `app/[locale]/(app)/admin/users/[id]/layout.tsx`.
 */

import {
  CheckmarkCircle02Icon,
  Key01Icon,
  LaptopIcon,
  Shield01Icon,
  UserMultiple02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';

import { StatusBadge } from '@/components/common/status-badge';
import { Spinner } from '@/components/common/loading';
import { usePlatformUser } from '@/features/auth/hooks/platform/use-users';
import { useRouter, usePathname } from '@/i18n/navigation';
import {
  ADMIN_USER_SCOPED_RESOURCES,
  adminPaths,
  type AdminUserScopedResource,
} from '@/lib/constants/routes';

const RESOURCE_ICONS: Record<AdminUserScopedResource, IconSvgElement> = {
  permissions: Key01Icon,
  sessions: LaptopIcon,
  consents: CheckmarkCircle02Icon,
  devices: LaptopIcon,
  'mfa-factors': Shield01Icon,
  'oauth-identities': UserMultiple02Icon,
};

const RESOURCE_LABELS = {
  permissions: 'permissions',
  sessions: 'sessions',
  consents: 'consents',
  devices: 'devices',
  'mfa-factors': 'mfaFactors',
  'oauth-identities': 'oauthIdentities',
} as const satisfies Record<
  AdminUserScopedResource,
  'permissions' | 'sessions' | 'consents' | 'devices' | 'mfaFactors' | 'oauthIdentities'
>;

/**
 * Affiche l'identité du compte puis le sélecteur de ressource scoppée.
 *
 * @param props Identifiant utilisateur courant.
 * @returns Une barre horizontale avatar/utilisateur + sélecteur de ressource.
 */
export function UserScopeNavigation({ userId }: { userId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations('auth.userAdministration');
  const tSidebar = useTranslations('auth.userAdministration.sidebar');
  const tableT = useTranslations('auth.platformUsers.table');
  const user = usePlatformUser(userId);

  const currentResource =
    ADMIN_USER_SCOPED_RESOURCES.find((resource) => {
      const href = adminPaths.userResourceForUser(userId, resource);
      const currentPath = pathname.replace(/\/$/, '');
      return currentPath === href || currentPath.startsWith(`${href}/`);
    }) ?? 'permissions';

  const selectedUserName =
    user.data?.fullName ?? (user.isPending ? t('picker.selectedLoading') : t('picker.noContact'));
  const initials =
    selectedUserName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'U';

  return (
    <nav
      aria-label={tSidebar('resourceNavigation')}
      className="flex min-h-14 w-full flex-col items-stretch justify-between gap-3 border-b py-3 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar className="size-10 shrink-0 rounded-full">
          <AvatarImage src={user.data?.avatarUrl ?? undefined} alt="" className="rounded-full" />
          <AvatarFallback className="rounded-full text-xs font-semibold">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">{tSidebar('users')}</p>
          <p className="truncate text-sm font-semibold">
            {user.isPending ? (
              <span className="inline-flex items-center gap-2">
                <Spinner size="sm" ariaLabel={selectedUserName} />
                {selectedUserName}
              </span>
            ) : (
              selectedUserName
            )}
          </p>
          {user.data && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              <StatusBadge status={user.data.status} />
              {user.data.platformRoles.length + user.data.organizationRoles.length > 0 && (
                <Badge variant="outline">
                  {tableT('detail.summaries.permissions', {
                    count: user.data.platformRoles.length + user.data.organizationRoles.length,
                  })}
                </Badge>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="w-full shrink-0 sm:w-auto">
        <Select
          value={currentResource}
          onValueChange={(resource) => {
            if (!resource) return;
            router.push(
              adminPaths.userResourceForUser(userId, resource as AdminUserScopedResource),
            );
          }}
        >
          <SelectTrigger
            className="h-10 w-full justify-between border-0 sm:w-56"
            aria-label={tSidebar('resourceNavigation')}
          >
            <SelectValue>
              <span className="flex min-w-0 items-center gap-2">
                <HugeiconsIcon
                  icon={RESOURCE_ICONS[currentResource]}
                  className="size-4 shrink-0"
                  aria-hidden
                />
                <span className="truncate">{tSidebar(RESOURCE_LABELS[currentResource])}</span>
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="end" className="w-56">
            {ADMIN_USER_SCOPED_RESOURCES.map((resource) => (
              <SelectItem key={resource} value={resource} className="gap-2">
                <span className="flex items-center gap-2">
                  <HugeiconsIcon
                    icon={RESOURCE_ICONS[resource]}
                    className="size-4 shrink-0"
                    aria-hidden
                  />
                  <span>{tSidebar(RESOURCE_LABELS[resource])}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </nav>
  );
}
