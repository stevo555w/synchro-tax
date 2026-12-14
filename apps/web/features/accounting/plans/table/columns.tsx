'use client';

/**
 * @module features/accounting/account-plans/table/columns
 *
 * @description Colonnes de la table des **plans comptables** — vue
 * **tri-portée** (`platform` / `organization` / `selectable`).
 *
 * **Cycle de vie `status`** (palette dédiée) :
 *   - **`draft`** — ambre/orange (rédaction en cours). Modifiable et
 *     supprimable par la plateforme. Non visible hors platform.
 *   - **`validated`** — emerald/vert (approuvé). Immuable. Sélectionnable
 *     par une organisation.
 *   - **`retired`** — muted/gris (archivé). Conservé pour l'historique,
 *     non sélectionnable.
 *
 * ════════════════════════════════════════════════════════════════════════
 * COLONNES AFFICHÉES
 * ════════════════════════════════════════════════════════════════════════
 *
 *   1. **`identity`** — avatar coloré (icône par statut) + nom + `code@version`
 *      monospace. Toujours visible (`enableHiding: false`). Affiche un badge
 *      « Courant » si le plan est actuellement sélectionné (`selectedPlanId`).
 *   2. **`countryCode`** — logo pays + nom localisé + code monospace
 *      (résolu via `useEnabledCountries`). Badge « Supranational » + globe
 *      si `countryCode === null`. Toujours visible.
 *   3. **`status`** — badge coloré (ambre/emerald/gris) avec icône.
 *      **Platform uniquement** (tous les plans org/selectable sont
 *      `validated`).
 *   4. **`sourceReference`** — texte tronqué + tooltip. **Masquée par défaut**
 *      (activée via `columnConfig.showSourceReference` ou column selector).
 *   5. **`sourceUrl`** — lien externe cliquable. **Masquée par défaut**.
 *   6. **`validatedBy`** — avatar + nom du validateur (résolu via `userLookup`).
 *      **Platform uniquement** + masquée par défaut.
 *   7. **`validatedAt`** — date de validation. **Platform uniquement** +
 *      masquée par défaut.
 *   8. **`createdAt`** — date de création. Visible par défaut.
 *   9. **`actions`** — menu contextuel, comprenant l'accès aux comptes
 *      (platform) et les actions conditionnelles par scope + status.
 *
 * ════════════════════════════════════════════════════════════════════════
 * ACTIONS CONDITIONNELLES (par scope + status)
 * ════════════════════════════════════════════════════════════════════════
 *
 * | Action | platform+draft | platform+valid/ret | org/selectable |
 * |---|:---:|:---:|:---:|
 * | `onViewDetails` | ✅ | ✅ | ✅ |
 * | `onEdit` | ✅ | ❌ (immuable) | ❌ |
 * | `onValidate` | ✅ | ❌ (déjà validé/retiré) | ❌ |
 * | `onDelete` | ✅ | ❌ (immuable) | ❌ |
 * | `onSelect` | ❌ | ❌ | ✅ (sauf si plan déjà sélectionné) |
 *
 * ⚠️ **Le consumer définit TOUS les callbacks qu'il supporte** — la table
 *    filtre par ligne et par scope. Aucun callback n'a à être conditionné
 *    côté consumer.
 *
 * ════════════════════════════════════════════════════════════════════════
 * RÉSOLUTION DES UTILISATEURS (createdBy / validatedBy)
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`userLookup` optionnel** — le DTO `AccountPlanResponse` expose
 *    `validatedBy` et `createdBy` comme UUIDs bruts. La colonne
 *    `validatedBy` résout le nom via le resolver fourni par le consumer.
 *    La vue de détail utilise le composant partagé `UserReferenceCell`
 *    pour résoudre le créateur et le validateur.
 *
 *    Le consumer construit un `Record<userId, UserSummary>` à partir
 *    des UUIDs uniques de la page courante (batch fetch via
 *    `useUsers`), puis fournit `userLookup = (userId) => map[userId] ?? null`.
 *
 *    Si le resolver retourne `null` (non résolu ou pas de resolver fourni),
 *    la cellule affiche `UnavailableValue` (jamais un UUID brut). Le lien
 *    vers le nom ouvre le détail Auth dans l'overlay de la page courante.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉPENDANCES
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (icônes par statut + actions)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/{avatar,badge}`
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/common/{date-display,unavailable-value}`
 *   - `@/components/tables/{data-table-column-header,data-table-row-actions}`
 *   - `@/components/tables/factory` (`ReferenceLink`, `getTextInitials`)
 *   - `@/features/reference/hooks` (`useEnabledCountries`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/lib/constants/routes` (`adminPaths`, `overlayPath`)
 *   - `@/lib/utils/country` (`getLocalizedCountryName`)
 *   - `./types` (`AccountPlanScope`, `AccountPlanStatus`, `AccountPlanRow`,
 *     `AccountPlanRowActions`, `AccountPlanColumnConfig`)
 *
 * Utilisé par :
 *   - `./table.tsx` (`<AccountPlansTable>`)
 *   - `../details.tsx` (via `ACCOUNT_PLAN_STATUS_PRESENTATION` exporté)
 *   - `../form.tsx` (via `ACCOUNT_PLAN_STATUS_PRESENTATION` exporté)
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0034_account_plan_validation` (cycle draft/validated/retired)
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  Archive03Icon,
  ArrowUpRight01Icon,
  BookOpen01Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  CheckmarkSquare02Icon,
  EyeIcon,
  FileValidationIcon,
  Globe02Icon,
  InformationCircleIcon,
  PencilEdit01Icon,
  Shield01Icon,
  Tick02Icon,
  UserCheck01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { ReferenceLink, getTextInitials } from '@/components/tables/factory';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { useEnabledCountries } from '@/features/reference/hooks';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';

import type {
  AccountPlanColumnConfig,
  AccountPlanRow,
  AccountPlanRowActions,
  AccountPlanScope,
  AccountPlanStatus,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// TYPE — RÉSOLUTION UTILISATEUR
// ════════════════════════════════════════════════════════════════════════════

/**
 * Résumé d'un utilisateur pour la résolution des UUIDs `createdBy` /
 * `validatedBy` dans la table.
 *
 * ⚠️ **Doit être fourni via `userLookup`** — le DTO `AccountPlanResponse`
 *    expose des UUIDs bruts. Le consumer batch-fetch les utilisateurs
 *    via `useUsers` et construit un resolver.
 */
export interface AccountPlanUserSummary {
  /** Nom complet. */
  fullName: string;
  /** Email (optionnel — peut être null après anonymisation). */
  email: string | null;
  /** Avatar (optionnel). */
  avatarUrl: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// PRÉSENTATION `status` — palette ambre/emerald/gris
// ════════════════════════════════════════════════════════════════════════════

/**
 * Palette de présentation par statut de plan comptable.
 *
 * **Couleurs** :
 *   - `draft` → **ambre** (rédaction en cours, attention).
 *   - `validated` → **emerald** (approuvé, sélectionnable).
 *   - `retired` → **muted** (archivé, grisé).
 *
 * ⚠️ **Exporté** — réutilisé par `details.tsx` (header) et `form.tsx`
 *    (badge de statut en lecture seule). Garantit un rendu IDENTIQUE
 *    entre les 3 vues.
 */
export const ACCOUNT_PLAN_STATUS_PRESENTATION: Record<
  AccountPlanStatus,
  {
    icon: IconSvgElement;
    iconBg: string;
    iconText: string;
    badgeClassName: string;
    headerClassName: string;
  }
> = {
  draft: {
    icon: PencilEdit01Icon,
    iconBg: 'bg-amber-500/10',
    iconText: 'text-amber-600 dark:text-amber-400',
    badgeClassName: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    headerClassName: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 ring-amber-500/20',
  },
  validated: {
    icon: CheckmarkCircle02Icon,
    iconBg: 'bg-emerald-500/10',
    iconText: 'text-emerald-600 dark:text-emerald-400',
    badgeClassName:
      'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    headerClassName: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 ring-emerald-500/20',
  },
  retired: {
    icon: Archive03Icon,
    iconBg: 'bg-muted',
    iconText: 'text-muted-foreground',
    badgeClassName: 'border-muted-foreground/25 bg-muted text-muted-foreground',
    headerClassName: 'bg-muted text-muted-foreground ring-muted-foreground/20',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// OPTIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options du hook `useAccountPlanColumns`.
 *
 * ⚠️ **`scope` a un défaut `'platform'`** — rétro-compatibilité avec
 *    les consumers v1 qui appelaient `useAccountPlanColumns()` sans
 *    arguments.
 */
export interface AccountPlanColumnsOptions {
  /** Portée de la vue. Défaut `'platform'` (rétro-compat). */
  scope?: AccountPlanScope;
  /** Callbacks du menu contextuel. */
  actions?: AccountPlanRowActions;
  /** Inclusions/exclusions de colonnes. */
  columnConfig?: AccountPlanColumnConfig;
  /**
   * Résolveur `userId → AccountPlanUserSummary | null`.
   *
   * ⚠️ **Optionnel** — si absent, les cellules `validatedBy` affichent
   *    `UnavailableValue` (jamais d'UUID brut). Le consumer est
   *    responsable de fournir ce resolver en batch-fetchant les
   *    utilisateurs référencés.
   */
  userLookup?: (userId: string) => AccountPlanUserSummary | null;
  /**
   * UUID du plan actuellement sélectionné (org/selectable uniquement).
   *
   * Affiche un badge « Courant » dans la colonne `identity` et masque
   * l'action `onSelect` sur cette ligne.
   */
  selectedPlanId?: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes TanStack de la table plans comptables.
 *
 * @param options Voir `AccountPlanColumnsOptions`.
 * @returns `ColumnDef<AccountPlanRow>[]`.
 *
 * @example Portée plateforme (admin)
 *   ```tsx
 *   const columns = useAccountPlanColumns({
 *     scope: 'platform',
 *     actions: {
 *       onViewDetails: (plan) => openDetail(plan.id),
 *       onEdit: (plan) => openEdit(plan.id),
 *       onValidate: (plan) => openValidate(plan.id),
 *       onDelete: (plan) => openDelete(plan.id),
 *     },
 *     userLookup: (id) => userMap[id] ?? null,
 *   });
 *   ```
 *
 * @example Portée organisation (sélection)
 *   ```tsx
 *   const columns = useAccountPlanColumns({
 *     scope: 'organization',
 *     actions: { onViewDetails, onSelect },
 *     selectedPlanId: currentPlan?.id ?? null,
 *   });
 *   ```
 *
 * @example Portée selectable (onboarding)
 *   ```tsx
 *   const columns = useAccountPlanColumns({
 *     scope: 'selectable',
 *     actions: { onSelect },
 *     selectedPlanId: localSelection,
 *   });
 *   ```
 */
export function useAccountPlanColumns(
  options: AccountPlanColumnsOptions = {},
): ColumnDef<AccountPlanRow>[] {
  const {
    scope = 'platform',
    actions,
    columnConfig = {},
    userLookup,
    selectedPlanId = null,
  } = options;

  const t = useTranslations('admin.reference.accountPlans');
  const tTables = useTranslations('tables');
  const locale = useLocale() as Locale;

  // Résolution pays via le référentiel partagé (cache TanStack).
  const countriesQuery = useEnabledCountries();
  const countryByCode = new Map((countriesQuery.data ?? []).map((c) => [c.code, c]));

  const columns: ColumnDef<AccountPlanRow>[] = [];

  // ─────────────────────────────────────────────────────────────────────
  // 1. identity — logo pays arrondi + nom + code@version
  //    ⚠️ Toujours visible (identifiant primaire de la ligne).
  // ─────────────────────────────────────────────────────────────────────
  columns.push({
    id: 'identity',
    accessorFn: (row) => `${row.code}@${row.version}`,
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('table.columns.identity')}
        icon={FileValidationIcon}
      />
    ),
    cell: ({ row }) => {
      const plan = row.original;
      const isCurrent = selectedPlanId === plan.id;
      return (
        <div className="flex min-w-56 items-center gap-3">
          {plan.countryCode ? (
            <CountryLogo
              logoUrl={countryByCode.get(plan.countryCode)?.logoUrl}
              className="size-9"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-medium">{plan.name}</span>
              {isCurrent ? (
                <Badge variant="default" className="gap-1 text-[10px]">
                  <HugeiconsIcon icon={Tick02Icon} className="size-3 shrink-0" aria-hidden />
                  {t('values.current')}
                </Badge>
              ) : null}
            </div>
            <code
              className="text-muted-foreground font-mono text-xs"
              title={`${plan.code}@${plan.version}`}
            >
              {plan.code}@{plan.version}
            </code>
          </div>
        </div>
      );
    },
    enableSorting: true,
    enableHiding: false,
    size: 280,
  });

  // ─────────────────────────────────────────────────────────────────────
  // 2. countryCode — flag + nom localisé + code (ou « Supranational »)
  // ─────────────────────────────────────────────────────────────────────
  if (columnConfig.showCountry !== false) {
    columns.push({
      accessorKey: 'countryCode',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.country')}
          icon={Globe02Icon}
        />
      ),
      cell: ({ row }) => {
        const code = row.original.countryCode;
        if (!code) {
          return (
            <Badge variant="outline" className="gap-1.5">
              <HugeiconsIcon icon={Globe02Icon} className="size-3 shrink-0" aria-hidden />
              {t('values.supranational')}
            </Badge>
          );
        }
        const country = countryByCode.get(code);
        const fallbackName = country
          ? locale.startsWith('fr')
            ? country.nameFr
            : country.nameEn
          : code;
        const resolvedName = country ? getLocalizedCountryName(code, locale, fallbackName) : code;
        return (
          <div className="flex min-w-0 items-center gap-2">
            <CountryLogo logoUrl={country?.logoUrl} className="size-6" />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm">{resolvedName}</span>
              <code className="text-muted-foreground font-mono text-[10px] leading-none">
                {code}
              </code>
            </div>
          </div>
        );
      },
      enableSorting: false,
      size: 190,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 3. status — badge coloré (platform uniquement)
  // ─────────────────────────────────────────────────────────────────────
  if (scope === 'platform' && columnConfig.showStatus !== false) {
    columns.push({
      accessorKey: 'status',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.status')}
          icon={Shield01Icon}
        />
      ),
      cell: ({ row }) => {
        const status = row.original.status;
        const presentation = ACCOUNT_PLAN_STATUS_PRESENTATION[status];
        return (
          <Badge variant="outline" className={cn('gap-1.5', presentation.badgeClassName)}>
            <HugeiconsIcon icon={presentation.icon} className="size-3 shrink-0" aria-hidden />
            {t(`statuses.${status}`)}
          </Badge>
        );
      },
      enableSorting: true,
      size: 140,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 4. sourceReference — texte tronqué + tooltip (optionnelle)
  // ─────────────────────────────────────────────────────────────────────
  if (columnConfig.showSourceReference === true) {
    columns.push({
      accessorKey: 'sourceReference',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.sourceReference')}
          icon={FileValidationIcon}
        />
      ),
      cell: ({ row }) => {
        const value = row.original.sourceReference;
        return value ? (
          <p className="text-muted-foreground max-w-72 truncate text-sm" title={value}>
            {value}
          </p>
        ) : (
          <UnavailableValue label={tTables('notProvided')} className="text-xs" />
        );
      },
      enableSorting: false,
      size: 240,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 5. sourceUrl — lien externe (optionnelle)
  // ─────────────────────────────────────────────────────────────────────
  if (columnConfig.showSourceUrl === true) {
    columns.push({
      accessorKey: 'sourceUrl',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.sourceUrl')}
          icon={ArrowUpRight01Icon}
        />
      ),
      cell: ({ row }) => {
        const value = row.original.sourceUrl;
        return value ? (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
          >
            <span className="max-w-56 truncate">{value}</span>
            <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-3 shrink-0" aria-hidden />
          </a>
        ) : (
          <UnavailableValue label={tTables('notProvided')} className="text-xs" />
        );
      },
      enableSorting: false,
      size: 220,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 6. validatedBy — avatar + nom (platform + optionnelle)
  //    ⚠️ Résolution via userLookup, fallback UnavailableValue.
  // ─────────────────────────────────────────────────────────────────────
  if (scope === 'platform' && columnConfig.showValidatedBy === true) {
    columns.push({
      accessorKey: 'validatedBy',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.validatedBy')}
          icon={UserCheck01Icon}
        />
      ),
      cell: ({ row }) => {
        const userId = row.original.validatedBy;
        if (!userId) {
          return (
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <HugeiconsIcon icon={CancelCircleIcon} className="size-3.5 shrink-0" aria-hidden />
              {t('values.notValidatedYet')}
            </span>
          );
        }
        const summary = userLookup?.(userId) ?? null;
        if (!summary) {
          return (
            <ReferenceLink
              href={overlayPath(adminPaths.users, { mode: 'view', id: userId })}
              title={userId}
              className="inline-flex items-center gap-1.5"
            >
              <HugeiconsIcon
                icon={UserCheck01Icon}
                className="text-muted-foreground size-3.5 shrink-0"
                aria-hidden
              />
              <UnavailableValue label={t('values.nameUnavailable')} className="text-xs" />
            </ReferenceLink>
          );
        }
        return (
          <ReferenceLink
            href={overlayPath(adminPaths.users, { mode: 'view', id: userId })}
            className="inline-flex items-center gap-2"
          >
            <Avatar className="size-7 shrink-0 rounded-full">
              <AvatarImage
                src={summary.avatarUrl ?? undefined}
                alt=""
                className="rounded-full object-cover"
              />
              <AvatarFallback className="rounded-full text-[10px]">
                {getTextInitials(summary.fullName)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate text-sm">{summary.fullName}</span>
          </ReferenceLink>
        );
      },
      enableSorting: false,
      size: 200,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 7. validatedAt — date (platform + optionnelle)
  // ─────────────────────────────────────────────────────────────────────
  if (scope === 'platform' && columnConfig.showValidatedAt === true) {
    columns.push({
      accessorKey: 'validatedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.validatedAt')}
          icon={CheckmarkSquare02Icon}
        />
      ),
      cell: ({ row }) => {
        const value = row.original.validatedAt;
        return value ? (
          <DateDisplay
            value={value}
            locale={locale}
            variant="datetime"
            className="whitespace-nowrap text-sm"
          />
        ) : (
          <UnavailableValue label={t('values.notValidatedYet')} className="text-xs" />
        );
      },
      enableSorting: false,
      size: 185,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 8. createdAt — date de création
  // ─────────────────────────────────────────────────────────────────────
  if (columnConfig.showCreatedAt !== false) {
    columns.push({
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.createdAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay
          value={row.original.createdAt}
          locale={locale}
          variant="datetime"
          className="whitespace-nowrap text-sm"
        />
      ),
      enableSorting: true,
      size: 185,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 9. actions — menu conditionnel
  // ─────────────────────────────────────────────────────────────────────
  if (columnConfig.showActions !== false && actions && hasRowActions(actions)) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tTables('rowActions')}
          icon={InformationCircleIcon}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 56,
      cell: ({ row }) => {
        const plan = row.original;
        const isDraft = plan.status === 'draft';
        const isCurrentlySelected = selectedPlanId === plan.id;
        const customActions: Array<{
          label: string;
          icon: React.ReactNode;
          onClick?: (row: AccountPlanRow) => void;
          className?: string;
        }> = [];

        // ── Voir le détail — toujours disponible
        if (actions.onViewDetails) {
          customActions.push({
            label: t('table.actions.viewDetails'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewDetails,
          });
        }

        if (scope === 'platform' && actions.onViewAccounts) {
          customActions.push({
            label: t('table.actions.viewAccounts'),
            icon: <HugeiconsIcon icon={BookOpen01Icon} className="size-4" aria-hidden />,
            onClick: actions.onViewAccounts,
          });
        }

        // ── Éditer — platform + draft
        if (scope === 'platform' && isDraft && actions.onEdit) {
          customActions.push({
            label: t('table.actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: actions.onEdit,
          });
        }

        // ── Valider — platform + draft
        if (scope === 'platform' && isDraft && actions.onValidate) {
          customActions.push({
            label: t('table.actions.validate'),
            icon: <HugeiconsIcon icon={FileValidationIcon} className="size-4" aria-hidden />,
            onClick: actions.onValidate,
          });
        }

        // ── Sélectionner — org/selectable + pas déjà sélectionné
        const canSelect =
          (scope === 'selectable' || (scope === 'organization' && !selectedPlanId)) &&
          !isCurrentlySelected;
        if (canSelect && actions.onSelect) {
          customActions.push({
            label: t('table.actions.select'),
            icon: <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />,
            onClick: actions.onSelect,
          });
        }

        // ── Supprimer — platform + draft
        if (scope === 'platform' && isDraft && actions.onDelete) {
          customActions.push({
            label: t('table.actions.delete'),
            icon: <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: actions.onDelete,
          });
        }

        if (customActions.length === 0) return null;

        return <DataTableRowActions row={plan} actions={{ customActions }} />;
      },
    });
  }

  return columns;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Indique si au moins un callback d'action est disponible.
 *
 * Évite de rendre la colonne `actions` si le consumer n'a fourni AUCUN
 * callback — la colonne serait vide.
 */
function hasRowActions(actions: AccountPlanRowActions | undefined): boolean {
  return Boolean(
    actions?.onViewDetails ||
    actions?.onViewAccounts ||
    actions?.onEdit ||
    actions?.onValidate ||
    actions?.onDelete ||
    actions?.onSelect,
  );
}

/**
 * Calcule la visibilité initiale des colonnes.
 *
 * **Règles** :
 *   1. Colonnes listées dans `hiddenColumns` → masquées.
 *   2. Portée `organization` ou `selectable` → `status`, `validatedBy`,
 *      `validatedAt` forcés à `false` (indisponibles ou peu
 *      informatifs).
 *   3. Flags `config.show*: false` → masqués.
 *
 * ⚠️ **Colonnes non masquables** (`enableHiding: false`) :
 *    `identity` (identifiant primaire), `actions` (menu contextuel).
 *    Cette fonction ne les inclut PAS dans le retour.
 *
 * @param scope         Portée de la vue.
 * @param config        Configuration d'inclusion.
 * @param hiddenColumns Colonnes masquées par le consumer.
 * @returns `Record<string, boolean>` à passer à
 *          `<DataTable initialColumnVisibility>`.
 */
export function getAccountPlansInitialColumnVisibility(
  scope: AccountPlanScope,
  config: AccountPlanColumnConfig = {},
  hiddenColumns: string[] = [],
): Record<string, boolean> {
  const hidden = new Set<string>(hiddenColumns);
  const visibility: Record<string, boolean> = {};
  for (const columnId of hidden) visibility[columnId] = false;

  // Colonnes forcées masquées hors platform
  if (scope !== 'platform') {
    visibility.status = false;
    visibility.validatedBy = false;
    visibility.validatedAt = false;
  }

  // Flags config
  if (config.showCountry === false) visibility.countryCode = false;
  if (scope === 'platform' && config.showStatus === false) visibility.status = false;
  if (config.showSourceReference !== true) visibility.sourceReference = false;
  if (config.showSourceUrl !== true) visibility.sourceUrl = false;
  if (scope === 'platform' && config.showValidatedBy !== true) visibility.validatedBy = false;
  if (scope === 'platform' && config.showValidatedAt !== true) visibility.validatedAt = false;
  if (config.showCreatedAt === false) visibility.createdAt = false;
  return visibility;
}
