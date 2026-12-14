'use client';

/**
 * Rôle : Sous-navigation des ressources de contrôle d’accès affichée dans
 * le panneau latéral d’administration. Les liens restent sur leurs routes
 * de liste; les détails et formulaires seront ouverts par l’overlay de la
 * section.
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `@workspace/ui/components/sidebar`
 *   - `@workspace/ui/components/tooltip`
 *   - `@/i18n/navigation` (`Link`, `usePathname`)
 *   - `@/lib/constants/routes` (`adminPaths`)
 *
 * Utilisé par :
 *   - `components/layout/app-sidebar.tsx` pour le groupe Access Control.
 */

import { Key01Icon, ShieldCheckIcon, UserMultiple02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@workspace/ui/components/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@workspace/ui/components/tooltip';

type AccessControlResourceKey = 'roles' | 'permissions' | 'grants';
type AccessControlGroupKey = 'definitions' | 'assignments';

const ACCESS_CONTROL_RESOURCES = [
  { key: 'roles', group: 'definitions', icon: ShieldCheckIcon, href: adminPaths.roles },
  { key: 'permissions', group: 'definitions', icon: Key01Icon, href: adminPaths.permissions },
  { key: 'grants', group: 'assignments', icon: UserMultiple02Icon, href: adminPaths.grants },
] as const satisfies ReadonlyArray<{
  key: AccessControlResourceKey;
  group: AccessControlGroupKey;
  icon: IconSvgElement;
  href: string;
}>;

const ACCESS_CONTROL_GROUPS: readonly AccessControlGroupKey[] = ['definitions', 'assignments'];

/** Props du panneau de navigation Access Control. */
export interface AccessControlSidebarNavProps {
  /** Ferme le panneau mobile après une navigation. */
  onNavigate?: () => void;
}

/**
 * Affiche les ressources Access Control avec leurs descriptions traduites
 * et indique la route de liste actuellement sélectionnée.
 *
 * @param props Callback mobile facultatif après navigation.
 * @returns Liste de liens de navigation avec libellés et descriptions.
 */
export function AccessControlSidebarNav({ onNavigate }: AccessControlSidebarNavProps) {
  const t = useTranslations('navigation.sidebar.accessControlResources');
  const groupT = useTranslations('navigation.sidebar.accessControlGroups');
  const pathname = usePathname();

  return (
    <div className="flex flex-col gap-1">
      {ACCESS_CONTROL_GROUPS.map((group) => (
        <section key={group} className="space-y-1">
          <h3 className="text-muted-foreground border-b px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide">
            {groupT(group)}
          </h3>
          <SidebarMenu className="gap-1">
            {ACCESS_CONTROL_RESOURCES.filter((resource) => resource.group === group).map(
              ({ key, icon, href }) => {
                const title = t(`${key}.title`);
                const description = t(`${key}.description`);
                const isSelected = pathname === href;

                return (
                  <SidebarMenuItem key={key}>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <SidebarMenuButton
                              isActive={isSelected}
                              aria-current={isSelected ? 'page' : undefined}
                              render={<Link href={href} />}
                              onClick={onNavigate}
                              className="data-active:bg-background data-active:text-foreground h-auto min-h-12 items-start whitespace-normal px-2 py-2"
                            >
                              <HugeiconsIcon
                                icon={icon}
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 whitespace-normal">
                                <span className="block truncate text-sm font-medium">{title}</span>
                                <span className="text-muted-foreground mt-0.5 block truncate text-xs leading-4">
                                  {description}
                                </span>
                              </span>
                            </SidebarMenuButton>
                          }
                        />
                        <TooltipContent
                          side="right"
                          className="flex max-w-72 flex-col items-start whitespace-normal text-pretty"
                        >
                          <p className="font-medium">{title}</p>
                          <p className="mt-1">{description}</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </SidebarMenuItem>
                );
              },
            )}
          </SidebarMenu>
        </section>
      ))}
    </div>
  );
}
