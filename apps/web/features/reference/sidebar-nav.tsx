'use client';

/**
 * Navigation des ressources de référence dans le panneau secondaire.
 *
 * Les listes scoppées restent accessibles depuis la fiche de leur parent;
 * la liste générale des centres fiscaux est aussi disponible ici.
 */

import {
  ArrowDataTransferHorizontalIcon,
  BookOpen01Icon,
  Building03Icon,
  Globe02Icon,
  QrCode01Icon,
  Wallet02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@workspace/ui/components/tooltip';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@workspace/ui/components/sidebar';

import { Link, usePathname } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

type ReferenceResourceKey =
  'countries' | 'currencies' | 'locales' | 'exchangeRates' | 'identifierSchemes' | 'taxAuthorities';

type ReferenceGroupKey = 'fiscal' | 'geography' | 'monetary' | 'identifiers';

const REFERENCE_RESOURCES = [
  { key: 'countries', group: 'geography', icon: Globe02Icon, href: adminPaths.referenceCountries },
  {
    key: 'currencies',
    group: 'monetary',
    icon: Wallet02Icon,
    href: adminPaths.referenceCurrencies,
  },
  { key: 'locales', group: 'geography', icon: BookOpen01Icon, href: adminPaths.referenceLocales },
  {
    key: 'exchangeRates',
    group: 'monetary',
    icon: ArrowDataTransferHorizontalIcon,
    href: adminPaths.referenceExchangeRates,
  },
  {
    key: 'identifierSchemes',
    group: 'identifiers',
    icon: QrCode01Icon,
    href: adminPaths.referenceIdentifierSchemes,
  },
  {
    key: 'taxAuthorities',
    group: 'fiscal',
    icon: Building03Icon,
    href: adminPaths.referenceTaxAuthorities,
  },
] as const satisfies ReadonlyArray<{
  key: ReferenceResourceKey;
  group: ReferenceGroupKey;
  icon: IconSvgElement;
  href: string;
}>;

const REFERENCE_GROUPS: readonly ReferenceGroupKey[] = [
  'fiscal',
  'geography',
  'monetary',
  'identifiers',
];

/** Ferme le panneau mobile après une navigation. */
export interface ReferenceSidebarNavProps {
  onNavigate?: () => void;
}

/**
 * Affiche les ressources de référence accessibles depuis l’espace admin.
 *
 * @param props Callback de navigation, utilisé pour fermer la sidebar mobile.
 * @returns Liste des ressources avec leur description.
 */
export function ReferenceSidebarNav({ onNavigate }: ReferenceSidebarNavProps): JSX.Element {
  const t = useTranslations('navigation.sidebar.referenceResources');
  const groupT = useTranslations('navigation.sidebar.referenceGroups');
  const pathname = usePathname();

  return (
    <div className="flex flex-col gap-1 px-1">
      {REFERENCE_GROUPS.map((group) => (
        <section key={group} className="space-y-1">
          <h3 className="text-muted-foreground border-b pb-1 pr-2 pt-2 text-[11px] font-semibold uppercase tracking-wide">
            {groupT(group)}
          </h3>
          <SidebarMenu className="gap-1">
            {REFERENCE_RESOURCES.filter((resource) => resource.group === group).map(
              ({ key, icon, href }) => {
                const isSelected = pathname === href;
                const title = t(`${key}.title`);
                const description = t(`${key}.description`);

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
