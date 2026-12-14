'use client';

/**
 * Sous-navigation du catalogue fiscal de la plateforme.
 *
 * Les liens sont regroupés entre catalogue et validation des scénarios.
 * Ils restent réservés aux sessions possédant `platform.validate_rules`;
 * les rôles d'administration plateforme qui ne détiennent pas cette
 * permission ne voient pas ces destinations.
 *
 * Dépend de :
 * - `next-intl` pour les libellés, descriptions et intitulés de groupe;
 * - `@workspace/ui` pour les liens de sidebar et les tooltips;
 * - `@/features/tax/scope` pour respecter le pays fiscal actif;
 * - `@/i18n/navigation` pour les routes localisées.
 *
 * Utilisé par `components/layout/app-sidebar.tsx` dans le groupe Fiscalité.
 *
 * @module features/tax/admin-sidebar-nav
 */

import {
  FileCheckIcon,
  FileVerifiedIcon,
  Globe02Icon,
  Layers01Icon,
  TestTubeIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@workspace/ui/components/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@workspace/ui/components/tooltip';

import { useTaxScope } from '@/features/tax/scope/hooks';
import { getTaxScopedResourcePath } from '@/features/tax/scope/routes';
import { Link, usePathname } from '@/i18n/navigation';
import { getAdminCountryCodeFromPathname } from '@/lib/constants/routes';

type TaxResourceKey =
  'taxRules' | 'taxRegimes' | 'taxRuleSets' | 'taxObligationTypes' | 'taxRuleTestCases';
type TaxGroupKey = 'catalog' | 'validation';
type TaxDescriptionKey =
  | 'taxRulesDescription'
  | 'taxRegimesDescription'
  | 'taxRuleSetsDescription'
  | 'taxObligationTypesDescription'
  | 'taxRuleTestCasesDescription';

interface TaxResource {
  /** Clé stable et clé de traduction du nom de la ressource. */
  key: TaxResourceKey;
  /** Groupe de navigation auquel appartient la ressource. */
  group: TaxGroupKey;
  /** Icône représentative de la ressource. */
  icon: IconSvgElement;
  /** Segment de route sous l'espace fiscal. */
  path: string;
  /** Clé de traduction de la description de la ressource. */
  descriptionKey: TaxDescriptionKey;
}

const TAX_RESOURCES: readonly TaxResource[] = [
  {
    key: 'taxRules',
    group: 'catalog',
    icon: FileVerifiedIcon,
    path: 'rules',
    descriptionKey: 'taxRulesDescription',
  },
  {
    key: 'taxRegimes',
    group: 'catalog',
    icon: Globe02Icon,
    path: 'regimes',
    descriptionKey: 'taxRegimesDescription',
  },
  {
    key: 'taxRuleSets',
    group: 'catalog',
    icon: Layers01Icon,
    path: 'rule-sets',
    descriptionKey: 'taxRuleSetsDescription',
  },
  {
    key: 'taxObligationTypes',
    group: 'catalog',
    icon: FileCheckIcon,
    path: 'obligation-types',
    descriptionKey: 'taxObligationTypesDescription',
  },
  {
    key: 'taxRuleTestCases',
    group: 'validation',
    icon: TestTubeIcon,
    path: 'rule-test-cases',
    descriptionKey: 'taxRuleTestCasesDescription',
  },
];

const TAX_GROUPS: readonly TaxGroupKey[] = ['catalog', 'validation'];

/** Options de rendu de la sous-navigation fiscale plateforme. */
export interface TaxSidebarNavProps {
  /** Ferme la sidebar mobile après le choix d'une destination. */
  onNavigate?: () => void;
}

/**
 * Affiche le catalogue fiscal et les scénarios de validation dans des groupes
 * dédiés, avec des routes adaptées au pays fiscal actif.
 *
 * @param props Callback mobile facultatif appelé après le clic sur un lien.
 * @returns Groupes de liens fiscaux localisés et adaptés au périmètre actif.
 */
export function TaxSidebarNav({ onNavigate }: TaxSidebarNavProps): React.JSX.Element | null {
  const t = useTranslations('navigation.sidebar');
  const groupT = useTranslations('navigation.sidebar.taxGroups');
  const pathname = usePathname();
  const taxScope = useTaxScope();
  const countryCode =
    getAdminCountryCodeFromPathname(pathname) ?? taxScope.data?.countryCode ?? null;

  if (taxScope.data?.roleCode !== 'rules_validator') return null;

  return (
    <div className="flex flex-col gap-1 px-1">
      {TAX_GROUPS.map((group) => (
        <section key={group} className="space-y-1">
          <h3 className="text-muted-foreground border-b px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide group-data-[collapsible=icon]:hidden">
            {groupT(group)}
          </h3>
          <SidebarMenu className="gap-1">
            {TAX_RESOURCES.filter((resource) => resource.group === group).map(
              ({ key, icon, path, descriptionKey }) => {
                const title = t(key);
                const description = t(descriptionKey);
                const href = getTaxScopedResourcePath(countryCode, path);
                const isSelected = pathname === href || pathname.startsWith(`${href}/`);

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
                              className="data-active:bg-background data-active:text-foreground h-auto min-h-12 items-start whitespace-normal px-2 py-2 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:min-h-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
                            >
                              <HugeiconsIcon
                                icon={icon}
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 whitespace-normal group-data-[collapsible=icon]:hidden">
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
