'use client';

/**
 * Rôle : sous-navigation des ressources d'intégration de la plateforme.
 *
 * Les référentiels (vue d'ensemble, fournisseurs, types de capacités et
 * offres) sont séparés des opérations (connexions, capacités actives, santé,
 * échanges et événements entrants). Les liens pointent vers les routes de
 * liste existantes; les détails et formulaires restent gérés par leurs
 * fonctionnalités respectives.
 *
 * Accessibilité et interaction :
 *   - chaque lien expose son état actif par `aria-current` ;
 *   - les descriptions visibles sont aussi disponibles dans un tooltip ;
 *   - `onNavigate` permet de fermer le panneau sur mobile.
 *
 * Dépend de :
 *   - `next-intl` pour les traductions `navigation.sidebar` ;
 *   - `@workspace/ui` pour les contrôles de sidebar et les tooltips ;
 *   - `@/i18n/navigation` pour les liens localisés et la route courante ;
 *   - `adminPaths` pour les destinations d'intégration plateforme.
 *
 * Utilisé par :
 *   - `components/layout/app-sidebar.tsx` pour le groupe Intégrations admin.
 */

import {
  Activity01Icon,
  ArrowDataTransferHorizontalIcon,
  InboxIcon,
  Plug01Icon,
  PuzzleIcon,
  Store01Icon,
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

import { Link, usePathname } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

type IntegrationResourceKey =
  | 'providers'
  | 'capabilityTypes'
  | 'plans'
  | 'connections'
  | 'capabilities'
  | 'health'
  | 'exchanges'
  | 'inboundEvents';
type IntegrationGroupKey = 'configuration' | 'operations';
type IntegrationTranslationKey =
  | 'integrationProviders'
  | 'integrationCapabilityTypes'
  | 'integrationPlans'
  | 'integrationConnections'
  | 'integrationCapabilities'
  | 'integrationHealth'
  | 'integrationExchanges'
  | 'integrationInboundEvents';
type IntegrationDescriptionKey =
  | 'integrationProvidersDescription'
  | 'integrationCapabilityTypesDescription'
  | 'integrationPlansDescription'
  | 'integrationConnectionsDescription'
  | 'integrationCapabilitiesDescription'
  | 'integrationHealthDescription'
  | 'integrationExchangesDescription'
  | 'integrationInboundEventsDescription';

const INTEGRATION_RESOURCES = [
  {
    key: 'providers',
    group: 'configuration',
    icon: Plug01Icon,
    href: adminPaths.integrationProviders,
    titleKey: 'integrationProviders',
    descriptionKey: 'integrationProvidersDescription',
  },
  {
    key: 'capabilityTypes',
    group: 'configuration',
    icon: PuzzleIcon,
    href: adminPaths.integrationCapabilityTypes,
    titleKey: 'integrationCapabilityTypes',
    descriptionKey: 'integrationCapabilityTypesDescription',
  },
  {
    key: 'plans',
    group: 'configuration',
    icon: Store01Icon,
    href: adminPaths.integrationPlans,
    titleKey: 'integrationPlans',
    descriptionKey: 'integrationPlansDescription',
  },
  {
    key: 'connections',
    group: 'operations',
    icon: Plug01Icon,
    href: adminPaths.integrationConnections,
    titleKey: 'integrationConnections',
    descriptionKey: 'integrationConnectionsDescription',
  },
  {
    key: 'capabilities',
    group: 'operations',
    icon: PuzzleIcon,
    href: adminPaths.integrationCapabilities,
    titleKey: 'integrationCapabilities',
    descriptionKey: 'integrationCapabilitiesDescription',
  },
  {
    key: 'health',
    group: 'operations',
    icon: Activity01Icon,
    href: adminPaths.integrationHealth,
    titleKey: 'integrationHealth',
    descriptionKey: 'integrationHealthDescription',
  },
  {
    key: 'exchanges',
    group: 'operations',
    icon: ArrowDataTransferHorizontalIcon,
    href: adminPaths.integrationExchanges,
    titleKey: 'integrationExchanges',
    descriptionKey: 'integrationExchangesDescription',
  },
  {
    key: 'inboundEvents',
    group: 'operations',
    icon: InboxIcon,
    href: adminPaths.integrationInboundEvents,
    titleKey: 'integrationInboundEvents',
    descriptionKey: 'integrationInboundEventsDescription',
  },
] as const satisfies ReadonlyArray<{
  key: IntegrationResourceKey;
  group: IntegrationGroupKey;
  icon: IconSvgElement;
  href: string;
  titleKey: IntegrationTranslationKey;
  descriptionKey: IntegrationDescriptionKey;
}>;

const INTEGRATION_GROUPS: readonly IntegrationGroupKey[] = ['configuration', 'operations'];

/** Props du panneau Intégrations, dont le callback de fermeture mobile. */
export interface IntegrationsSidebarNavProps {
  /** Ferme la sidebar mobile après une navigation. */
  onNavigate?: () => void;
}

/**
 * Affiche les destinations d'intégration avec leurs descriptions traduites.
 *
 * @param props Callback mobile facultatif appelé après le clic sur un lien.
 * @returns Groupes de liens de configuration et d'exploitation.
 */
export function IntegrationsSidebarNav({ onNavigate }: IntegrationsSidebarNavProps) {
  const t = useTranslations('navigation.sidebar');
  const groupT = useTranslations('navigation.sidebar.integrationGroups');
  const pathname = usePathname();

  return (
    <div className="flex flex-col gap-1 px-1">
      {INTEGRATION_GROUPS.map((group) => (
        <section key={group} className="space-y-1">
          <h3 className="text-muted-foreground border-b px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide">
            {groupT(group)}
          </h3>
          <SidebarMenu className="gap-1">
            {INTEGRATION_RESOURCES.filter((resource) => resource.group === group).map(
              ({ key, icon, href, titleKey, descriptionKey }) => {
                const title = t(titleKey);
                const description = t(descriptionKey);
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
                                aria-hidden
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
