'use client';

/**
 * Navigation personnalisée des référentiels comptables plateforme.
 *
 * Le panneau fournit un accès direct aux catégories, aux plans système et
 * aux comptes du grand livre. Lorsqu'un compte de plan est ouvert, un lien
 * contextuel vers la liste de ses comptes est ajouté sans remplacer l'accès
 * à la liste globale.
 *
 * Les routes listées partagent la permission plateforme
 * `platform.manage_references`; l'autorisation réelle reste vérifiée par les
 * layouts et les contrôleurs API.
 *
 * Accessibilité et interaction :
 * - la destination courante est signalée par `aria-current="page"`;
 * - chaque entrée garde son libellé et sa description visibles, complétés
 *   par un tooltip;
 * - `onNavigate` permet de fermer le panneau sur mobile.
 *
 * Dépend de :
 * - `next-intl` pour les libellés et les groupes localisés;
 * - `@workspace/ui` pour les menus et tooltips de navigation;
 * - `@/i18n/navigation` pour les liens localisés et la route courante;
 * - `adminPaths` pour les destinations du référentiel;
 * - `useAuth` pour n'exposer que les ressources autorisées dans la session.
 *
 * Utilisé par `components/layout/app-sidebar.tsx` dans le groupe Accounting.
 *
 * @module features/accounting/admin-sidebar-nav
 */
import { BookOpen01Icon, CalculatorIcon, FileSpreadsheetIcon } from '@hugeicons/core-free-icons';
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
import { hasPermission } from '@/lib/auth/permissions';
import { adminPaths } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

type AccountingResourceKey = 'categories' | 'plans' | 'ledgerAccounts';
type AccountingGroupKey = 'references' | 'ledger';
type AccountingTitleKey = 'adminAccountingCategories' | 'accountPlans' | 'adminLedgerAccounts';
type AccountingDescriptionKey =
  | 'adminAccountingCategoriesDescription'
  | 'accountPlansDescription'
  | 'adminLedgerAccountsDescription';

interface AccountingResource {
  /** Identifiant stable de l'entrée utilisé comme clé React. */
  key: AccountingResourceKey;
  /** Groupe de navigation auquel appartient cette ressource. */
  group: AccountingGroupKey;
  /** Icône représentative de la ressource. */
  icon: IconSvgElement;
  /** Destination de la liste de la ressource. */
  href: string;
  /** Clé du libellé localisé dans `navigation.sidebar`. */
  titleKey: AccountingTitleKey;
  /** Clé de la description localisée dans `navigation.sidebar`. */
  descriptionKey: AccountingDescriptionKey;
}

const ACCOUNTING_RESOURCES: readonly AccountingResource[] = [
  {
    key: 'categories',
    group: 'references',
    icon: CalculatorIcon,
    href: adminPaths.accountingCategories,
    titleKey: 'adminAccountingCategories',
    descriptionKey: 'adminAccountingCategoriesDescription',
  },
  {
    key: 'plans',
    group: 'references',
    icon: FileSpreadsheetIcon,
    href: adminPaths.accountPlans,
    titleKey: 'accountPlans',
    descriptionKey: 'accountPlansDescription',
  },
  {
    key: 'ledgerAccounts',
    group: 'ledger',
    icon: BookOpen01Icon,
    href: adminPaths.ledgerAccounts,
    titleKey: 'adminLedgerAccounts',
    descriptionKey: 'adminLedgerAccountsDescription',
  },
];

const ACCOUNTING_GROUPS: readonly AccountingGroupKey[] = ['references', 'ledger'];

/** Options de rendu du panneau Accounting. */
export interface AccountingSidebarNavProps {
  /** Ferme la sidebar mobile après le choix d'une destination. */
  onNavigate?: () => void;
}

/**
 * Affiche les ressources comptables accessibles dans l'administration
 * plateforme, avec un lien contextuel pour les comptes du plan sélectionné.
 *
 * @param props Callback mobile facultatif appelé après le clic sur un lien.
 * @returns Groupes de liens vers catégories, plans et comptes du grand livre.
 */
export function AccountingSidebarNav({ onNavigate }: AccountingSidebarNavProps): React.JSX.Element {
  const t = useTranslations('navigation.sidebar');
  const groupT = useTranslations('navigation.sidebar.accountingGroups');
  const pathname = usePathname();
  const { session } = useAuth();
  const canManageReferences = Boolean(
    session && hasPermission(session.platformPermissions, PERMISSION.PLATFORM_MANAGE_REFERENCES),
  );
  const scopedPlanId = /^\/admin\/accounting\/plans\/([^/]+)\/accounts$/.exec(pathname)?.[1];

  const resources = canManageReferences
    ? ACCOUNTING_RESOURCES.map((resource) =>
        resource.key === 'ledgerAccounts' && scopedPlanId
          ? { ...resource, href: adminPaths.planLedgerAccounts(scopedPlanId) }
          : resource,
      )
    : [];

  return (
    <div className="flex flex-col gap-1 px-1">
      {ACCOUNTING_GROUPS.map((group) => {
        const groupResources = resources.filter((resource) => resource.group === group);
        if (groupResources.length === 0) return null;

        return (
          <section key={group} className="space-y-1">
            <h3 className="text-muted-foreground border-b px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide">
              {groupT(group)}
            </h3>
            <SidebarMenu className="gap-1">
              {groupResources.map(({ key, icon, href, titleKey, descriptionKey }) => {
                const title = t(titleKey);
                const description = t(descriptionKey);
                const isSelected = pathname === href;
                const entryKey = `${key}:${href}`;

                return (
                  <SidebarMenuItem key={entryKey}>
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
              })}
            </SidebarMenu>
          </section>
        );
      })}
    </div>
  );
}
