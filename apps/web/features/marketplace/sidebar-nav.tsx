'use client';

/**
 * Rôle : sous-navigation des ressources globales du Marketplace plateforme.
 *
 * Le panneau regroupe les catégories et types de produits du catalogue,
 * ainsi que les suggestions à examiner. Chaque ressource reste sur sa route
 * de liste; ses fiches sont ouvertes par l'overlay déclaré dans le layout
 * Marketplace.
 *
 * Accessibilité et interaction :
 *   - libellés, descriptions et tooltips sont traduits ;
 *   - la route active est signalée par `aria-current="page"` ;
 *   - `onNavigate` ferme la sidebar mobile après le choix d'une destination.
 *
 * Dépend de :
 *   - `next-intl` pour les traductions `navigation.sidebar` ;
 *   - `@workspace/ui` pour les éléments de sidebar et les tooltips ;
 *   - `@/i18n/navigation` pour les liens localisés et la route courante ;
 *   - `adminPaths` pour les routes de ressources plateforme.
 *
 * Utilisé par :
 *   - `components/layout/app-sidebar.tsx` pour le groupe Marketplace admin.
 */

import {
  Activity01Icon,
  CubeIcon,
  Globe02Icon,
  Layers01Icon,
  Tag01Icon,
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

type MarketplaceResourceKey =
  'categories' | 'productTypes' | 'attributes' | 'suggestions' | 'published';
type MarketplaceGroupKey = 'catalog' | 'review' | 'published';
type MarketplaceTitleKey =
  | 'adminMarketplaceCategories'
  | 'adminMarketplaceProductTypes'
  | 'adminMarketplaceAttributes'
  | 'adminMarketplaceSuggestions'
  | 'adminMarketplacePublished';
type MarketplaceDescriptionKey =
  | 'adminMarketplaceCategoriesDescription'
  | 'adminMarketplaceProductTypesDescription'
  | 'adminMarketplaceAttributesDescription'
  | 'adminMarketplaceSuggestionsDescription'
  | 'adminMarketplacePublishedDescription';

const MARKETPLACE_RESOURCES = [
  {
    key: 'categories',
    group: 'catalog',
    icon: CubeIcon,
    href: adminPaths.adminMarketplaceCategories,
    titleKey: 'adminMarketplaceCategories',
    descriptionKey: 'adminMarketplaceCategoriesDescription',
  },
  {
    key: 'productTypes',
    group: 'catalog',
    icon: Layers01Icon,
    href: adminPaths.adminMarketplaceProductTypes,
    titleKey: 'adminMarketplaceProductTypes',
    descriptionKey: 'adminMarketplaceProductTypesDescription',
  },
  {
    key: 'attributes',
    group: 'catalog',
    icon: Tag01Icon,
    href: adminPaths.adminMarketplaceAttributes,
    titleKey: 'adminMarketplaceAttributes',
    descriptionKey: 'adminMarketplaceAttributesDescription',
  },
  {
    key: 'suggestions',
    group: 'review',
    icon: Activity01Icon,
    href: adminPaths.adminMarketplaceSuggestions,
    titleKey: 'adminMarketplaceSuggestions',
    descriptionKey: 'adminMarketplaceSuggestionsDescription',
  },
  {
    key: 'published',
    group: 'published',
    icon: Globe02Icon,
    href: adminPaths.adminMarketplacePublished,
    titleKey: 'adminMarketplacePublished',
    descriptionKey: 'adminMarketplacePublishedDescription',
  },
] as const satisfies ReadonlyArray<{
  key: MarketplaceResourceKey;
  group: MarketplaceGroupKey;
  icon: IconSvgElement;
  href: string;
  titleKey: MarketplaceTitleKey;
  descriptionKey: MarketplaceDescriptionKey;
}>;

const MARKETPLACE_GROUPS: readonly MarketplaceGroupKey[] = ['catalog', 'review', 'published'];

/** Props du panneau Marketplace, dont le callback de fermeture mobile. */
export interface MarketplaceSidebarNavProps {
  /** Ferme la sidebar mobile après une navigation. */
  onNavigate?: () => void;
}

/**
 * Affiche les listes d'administration Marketplace avec une description et
 * un tooltip par ressource.
 *
 * @param props Callback mobile facultatif appelé après le clic sur un lien.
 * @returns Groupes de liens correspondant au catalogue et à son examen.
 */
export function MarketplaceSidebarNav({ onNavigate }: MarketplaceSidebarNavProps) {
  const t = useTranslations('navigation.sidebar');
  const groupT = useTranslations('navigation.sidebar.marketplaceGroups');
  const pathname = usePathname();

  return (
    <div className="flex flex-col gap-1 px-1">
      {MARKETPLACE_GROUPS.map((group) => (
        <section key={group} className="space-y-1">
          <h3 className="text-muted-foreground border-b px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide">
            {groupT(group)}
          </h3>
          <SidebarMenu className="gap-1">
            {MARKETPLACE_RESOURCES.filter((resource) => resource.group === group).map(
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
