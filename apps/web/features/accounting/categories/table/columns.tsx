'use client';

/**
 * @module features/accounting/categories/table/columns
 *
 * @description Colonnes de la table des **catégories comptables** — vue
 * **bi-portée** (`organization` / `platform`).
 *
 * **Fusion** — cette version reprend l'intégralité de la version
 * `reference/accounting-categories/table/columns` (portée plateforme
 * seule) ET de la version `accounting/categories/table/columns`
 * (bi-portée). Tous les symboles exportés sont conservés. Les ajouts
 * notables :
 *
 *   - **`enableHiding: false` sur la colonne label** — la catégorie est
 *     l'identifiant primaire de la ligne, elle ne doit JAMAIS pouvoir
 *     être masquée via le column selector. Sinon la table devient
 *     illisible (colonnes restantes : kind, scope, dates — aucune ne
 *     permet de reconnaître la catégorie).
 *
 *   - **Fallback `organization` sans UUID brut** — quand
 *     `organizationName` est vide (edge case du backend), on affiche un
 *     placeholder « — » cliquable (title = UUID pour l'inspection)
 *     au lieu de dumper l'UUID nu. Respecte la règle « pas d'UUID
 *     bruts affichés » du module.
 *
 *   - **`title` sur les troncatures** — les libellés tronqués (nom
 *     d'organisation long) exposent leur valeur complète via l'attribut
 *     natif `title` pour l'a11y.
 *
 * ════════════════════════════════════════════════════════════════════════
 * PALETTES `kind` ET `ledgerKind`
 * ════════════════════════════════════════════════════════════════════════
 *
 * `LEDGER_KIND_PRESENTATION` donne à chacun des six types de grand livre
 * une icône et une palette dédiées. Le badge de nature conserve son icône
 * income/expense, mais adopte la couleur et l'intensité du type de grand
 * livre associé. Sans `ledgerKind`, il utilise la palette de base de la
 * nature (income vert, expense rouge).
 *
 * Les présentations sont centralisées pour garantir un rendu cohérent entre :
 *   - les cellules de la table (`useCategoriesColumns`) ;
 *   - le header de la fiche détail (`CategoryDetails` dans `details.tsx`) ;
 *   - les badges inline du formulaire (`CategoryForm` dans `form.tsx`).
 *
 * ════════════════════════════════════════════════════════════════════════
 * COMPORTEMENT PAR PORTÉE
 * ════════════════════════════════════════════════════════════════════════
 *
 * **`scope === 'organization'`** :
 *   - La colonne `scope` reste visible : la liste combine catégories
 *     système partagées et catégories de l'organisation.
 *   - La colonne `organization` et le filtre `organizationId` restent
 *     réservés à l'administration plateforme.
 *   - La facette `scopeKind` permet de distinguer les deux portées.
 *
 * **`scope === 'platform'`** :
 *   - Toutes les colonnes disponibles (sauf exclusion via `columnConfig`).
 *   - Facettes `scopeKind` disponibles (filtre system vs org).
 *
 * ════════════════════════════════════════════════════════════════════════
 * ACTIONS — suppression conditionnelle
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Suppression masquée pour les catégories système** — `isSystem =
 *    true` → `onDelete` n'est jamais proposé (les catégories système
 *    sont gérées par le seed plateforme, jamais par l'admin). Le
 *    predicate `canDelete` filtre l'action au niveau du menu.
 *
 * ⚠️ **Suppression NON forcée** — même pour une catégorie org, le
 *    backend refuse (409) si la catégorie est référencée par une
 *    écriture comptable (`accounting_entries_category_id_organization_id_fkey`,
 *    NO ACTION). Le dialog de confirmation doit mentionner cette
 *    contrainte (cf. `details.tsx` + `form.tsx`).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉPENDANCES
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (icônes colonnes + actions)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/{avatar,badge}`
 *   - `@/components/common/{boolean-badge,date-display,unavailable-value}`
 *   - `@/components/tables/{data-table-column-header,data-table-row-actions}`
 *   - `@/components/tables/factory` (`createCodeColumn`, `ReferenceLink`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/lib/constants/routes` (`adminPaths`)
 *   - `./types` (contrats locaux)
 *
 * Utilisé par :
 *   - `./table.tsx` (`<CategoriesTable>`)
 *   - `../details.tsx` (`CategoryDetails` utilise les présentations de
 *     nature et de grand livre)
 *   - `../form.tsx` (`CategoryForm` adapte les choix visuels au type de
 *     grand livre sélectionné)
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N UTILISÉES
 * ════════════════════════════════════════════════════════════════════════
 *
 * Namespace `admin.reference.accountingCategories` :
 *   - `table.{label,code,kind,defaultAccountNumber,accountClass,
 *     counterpartyAccountNumber,ledgerKind,description,scope,organization,
 *     status,createdAt}`
 *   - `kinds.{income,expense}`
 *   - `scopes.{system,organization}`
 *   - `values.{enabled,disabled,systemShared,nameUnavailable}`
 *   - `actions.{viewDetails,edit,delete}`
 *   - `rowActions` (namespace `tables`)
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0046_accounting_category_posting_config`
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  BankIcon,
  Building03Icon,
  Calendar03Icon,
  CalculatorIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Coins01Icon,
  CreditCardIcon,
  CrownIcon,
  EyeIcon,
  InformationCircleIcon,
  PencilEdit01Icon,
  ReceiptTextIcon,
  Shield01Icon,
  Tag01Icon,
  Wallet02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Avatar, AvatarFallback } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { createCodeColumn, ReferenceLink } from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import { adminPaths } from '@/lib/constants/routes';

import type {
  CategoryColumnConfig,
  CategoryColumnId,
  CategoryKind,
  CategoryLedgerKind,
  CategoryRow,
  CategoryRowActions,
  CategoryScope,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// PRÉSENTATION DES NATURES ET TYPES DE GRAND LIVRE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Présentation visuelle de la nature d'une catégorie comptable.
 *
 * La palette est utilisée par défaut lorsque la catégorie ne possède pas
 * encore de `ledgerKind`. Sinon, `getCategoryKindPresentation` applique
 * la couleur correspondant au type de grand livre, tout en conservant
 * l'icône income/expense.
 *
 * **Champs** :
 *   - `icon` — icône Lucide/Hugeicons utilisée partout (avatar, badge,
 *     header détail, formulaire).
 *   - `iconBg` — classe Tailwind du fond de la pastille avatar (10%
 *     d'opacité de la couleur principale).
 *   - `iconText` — classe Tailwind du glyphe (variante adaptée
 *     light/dark via `dark:`).
 *   - `badgeClassName` — classes complètes du `<Badge>` (bordure +
 *     fond + texte) pour un contraste suffisant.
 *   - `headerClassName` — classes du conteneur circulaire du header de
 *     détail (fond + texte + ring).
 *   - `activeClassName` / `ringClassName` — état actif et focus visible
 *     des choix de nature dans le formulaire.
 *
 * ⚠️ **Exporté** — la même palette est réutilisée dans `details.tsx`
 *    (header) et `form.tsx` (choix radio `kind`) pour garantir un
 *    rendu identique entre les 3 vues.
 */
export const KIND_PRESENTATION: Record<
  CategoryKind,
  {
    icon: IconSvgElement;
    iconBg: string;
    iconText: string;
    badgeClassName: string;
    headerClassName: string;
    activeClassName: string;
    ringClassName: string;
  }
> = {
  income: {
    icon: Wallet02Icon,
    iconBg: 'bg-emerald-500/10',
    iconText: 'text-emerald-600 dark:text-emerald-400',
    badgeClassName:
      'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    headerClassName: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 ring-emerald-500/20',
    activeClassName: 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    ringClassName: 'focus-visible:ring-emerald-500/50',
  },
  expense: {
    icon: ReceiptTextIcon,
    iconBg: 'bg-destructive/10',
    iconText: 'text-destructive',
    badgeClassName: 'border-destructive/25 bg-destructive/10 text-destructive',
    headerClassName: 'bg-destructive/10 text-destructive ring-destructive/20',
    activeClassName: 'border-destructive bg-destructive/10 text-destructive',
    ringClassName: 'focus-visible:ring-destructive/50',
  },
};

/**
 * Présentation sémantique complète des six types de compte du grand livre.
 *
 * Les niveaux d'opacité du fond et de la bordure varient selon le type,
 * pour distinguer visuellement actifs, passifs, capitaux propres, produits,
 * charges et autres comptes. Ces classes sont également appliquées au
 * badge de nature lorsqu'un type de grand livre est renseigné.
 */
export const LEDGER_KIND_PRESENTATION: Record<
  CategoryLedgerKind,
  {
    icon: IconSvgElement;
    iconBg: string;
    iconText: string;
    badgeClassName: string;
    headerClassName: string;
    activeClassName: string;
    ringClassName: string;
  }
> = {
  asset: {
    icon: BankIcon,
    iconBg: 'bg-blue-500/10',
    iconText: 'text-blue-700 dark:text-blue-300',
    badgeClassName: 'border-blue-500/20 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    headerClassName: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 ring-blue-500/20',
    activeClassName: 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    ringClassName: 'focus-visible:ring-blue-500/50',
  },
  liability: {
    icon: CreditCardIcon,
    iconBg: 'bg-amber-500/10',
    iconText: 'text-amber-700 dark:text-amber-300',
    badgeClassName: 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200',
    headerClassName: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/25',
    activeClassName: 'border-amber-500 bg-amber-500/10 text-amber-800 dark:text-amber-200',
    ringClassName: 'focus-visible:ring-amber-500/50',
  },
  equity: {
    icon: CrownIcon,
    iconBg: 'bg-violet-500/10',
    iconText: 'text-violet-700 dark:text-violet-300',
    badgeClassName: 'border-violet-500/25 bg-violet-500/15 text-violet-700 dark:text-violet-300',
    headerClassName: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 ring-violet-500/20',
    activeClassName: 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300',
    ringClassName: 'focus-visible:ring-violet-500/50',
  },
  income: {
    icon: Coins01Icon,
    iconBg: 'bg-emerald-500/10',
    iconText: 'text-emerald-700 dark:text-emerald-300',
    badgeClassName:
      'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    headerClassName: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20',
    activeClassName: 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    ringClassName: 'focus-visible:ring-emerald-500/50',
  },
  expense: {
    icon: ReceiptTextIcon,
    iconBg: 'bg-rose-500/15',
    iconText: 'text-rose-800 dark:text-rose-200',
    badgeClassName: 'border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-200',
    headerClassName: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 ring-rose-500/30',
    activeClassName: 'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200',
    ringClassName: 'focus-visible:ring-rose-500/50',
  },
  other: {
    icon: Tag01Icon,
    iconBg: 'bg-slate-500/5',
    iconText: 'text-slate-700 dark:text-slate-300',
    badgeClassName: 'border-slate-500/20 bg-slate-500/5 text-slate-700 dark:text-slate-300',
    headerClassName: 'bg-slate-500/5 text-slate-700 dark:text-slate-300 ring-slate-500/15',
    activeClassName: 'border-slate-500 bg-slate-500/5 text-slate-700 dark:text-slate-300',
    ringClassName: 'focus-visible:ring-slate-500/50',
  },
};

/** Classes comptables configurables par les catégories. */
export const ACCOUNT_CLASS_VALUES = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Palette partagée entre la facette, la colonne et la fiche des catégories. */
const ACCOUNT_CLASS_PRESENTATION: Record<
  number,
  { badgeClassName: string; iconClassName: string }
> = {
  1: {
    badgeClassName: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    iconClassName: 'text-blue-700 dark:text-blue-300',
  },
  2: {
    badgeClassName: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
    iconClassName: 'text-violet-700 dark:text-violet-300',
  },
  3: {
    badgeClassName: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    iconClassName: 'text-amber-700 dark:text-amber-300',
  },
  4: {
    badgeClassName: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    iconClassName: 'text-cyan-700 dark:text-cyan-300',
  },
  5: {
    badgeClassName: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
    iconClassName: 'text-sky-700 dark:text-sky-300',
  },
  6: {
    badgeClassName: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    iconClassName: 'text-rose-700 dark:text-rose-300',
  },
  7: {
    badgeClassName:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    iconClassName: 'text-emerald-700 dark:text-emerald-300',
  },
  8: {
    badgeClassName: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
    iconClassName: 'text-slate-700 dark:text-slate-300',
  },
};

const FALLBACK_ACCOUNT_CLASS_PRESENTATION = {
  badgeClassName: 'border-border bg-muted/50 text-muted-foreground',
  iconClassName: 'text-muted-foreground',
};

/**
 * Retourne la présentation colorée d'une classe comptable.
 *
 * @param accountClass Classe provenant du contrat de catégorie.
 * @returns Palette dédiée, avec un fallback neutre pour une valeur inconnue.
 */
export function getAccountClassPresentation(accountClass: number): {
  badgeClassName: string;
  iconClassName: string;
} {
  return ACCOUNT_CLASS_PRESENTATION[accountClass] ?? FALLBACK_ACCOUNT_CLASS_PRESENTATION;
}

/**
 * Retourne la palette de nature adaptée au type de grand livre éventuel.
 *
 * @param kind Nature métier de la catégorie (`income` ou `expense`).
 * @param ledgerKind Type de compte associé, ou `null`/`undefined` si non configuré.
 * @returns Présentation avec icône de nature et couleurs du grand livre
 *          lorsqu'il est renseigné.
 */
export function getCategoryKindPresentation(
  kind: CategoryKind,
  ledgerKind: CategoryLedgerKind | null | undefined,
): (typeof KIND_PRESENTATION)[CategoryKind] {
  const kindPresentation = KIND_PRESENTATION[kind];
  if (!ledgerKind) return kindPresentation;

  const ledgerPresentation = LEDGER_KIND_PRESENTATION[ledgerKind];
  return {
    ...kindPresentation,
    iconBg: ledgerPresentation.iconBg,
    iconText: ledgerPresentation.iconText,
    badgeClassName: ledgerPresentation.badgeClassName,
    headerClassName: ledgerPresentation.headerClassName,
    activeClassName: ledgerPresentation.activeClassName,
    ringClassName: ledgerPresentation.ringClassName,
  };
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes TanStack de la table catégories comptables.
 *
 * **Colonnes retournées** (dans l'ordre) :
 *   1. `label` — avatar coloré (kind) + libellé. Toujours visible
 *      (`enableHiding: false`).
 *   2. `code` — identifiant technique distinct, rendu par
 *      `createCodeColumn` sous forme de chip monospace.
 *   3. `kind` — badge nature avec icône dédiée et palette coordonnée au
 *      `ledgerKind` lorsqu'il est renseigné.
 *   4. `defaultAccountNumber`, `accountClass`,
 *      `counterpartyAccountNumber`, `ledgerKind`, `description` —
 *      paramètres comptables facultatifs.
 *   5. `scope` — badge system/organization.
 *   6. `organization` — nom résolu + lien vers la fiche. **Platform
 *      uniquement.**
 *   7. `isActive` — badge booléen actif/désactivé.
 *   8. `createdAt` — date de création (via `<DateDisplay>`).
 *   9. `actions` — menu contextuel (voir/éditer/supprimer).
 *
 * **Actions disponibles** :
 *   - `onViewDetails` → toujours proposé si fourni.
 *   - `onEdit` → toujours proposé si fourni (édition autorisée sur les
 *     catégories système — seuls `code` et `kind` sont immuables, pas
 *     le libellé ni les comptes).
 *   - `onDelete` → proposé UNIQUEMENT si `!row.isSystem` (predicate
 *     `canDelete`). Les catégories système ne sont jamais supprimables.
 *
 * @param scope   Portée de la vue :
 *                  - `organization` → masque `organization`.
 *                  - `platform` → affiche toutes les colonnes autorisées.
 * @param actions Callbacks du menu contextuel (voir/éditer/supprimer).
 * @param config  Inclusion/exclusion par colonne (défaut : tout inclus).
 *                `showCode: false` masque le code technique séparé.
 *                ⚠️ `showOrganization` est ignoré en portée
 *                `organization` (forcé à `false`).
 *
 * @returns `ColumnDef<CategoryRow>[]` — tableau prêt à passer à
 *          `<DataTable columns={...} />`.
 *
 * @example
 *   ```tsx
 *   // Portée org — seule la colonne organization est automatiquement masquée
 *   const columns = useCategoriesColumns(
 *     'organization',
 *     { onViewDetails, onEdit, onDelete },
 *   );
 *
 *   // Portée plateforme — toutes les colonnes disponibles
 *   const columns = useCategoriesColumns(
 *     'platform',
 *     { onViewDetails, onEdit, onDelete },
 *     { showCode: true, showCreatedAt: false }, // code visible, date masquée
 *   );
 *   ```
 */
export function useCategoriesColumns(
  scope: CategoryScope,
  actions?: CategoryRowActions,
  config: CategoryColumnConfig = {},
): ColumnDef<CategoryRow>[] {
  const t = useTranslations('admin.reference.accountingCategories');
  const tTables = useTranslations('tables');
  const locale = useLocale() as Locale;

  const columns: ColumnDef<CategoryRow>[] = [];

  // ─────────────────────────────────────────────────────────────────────
  // 1. label — avatar coloré + libellé
  //    ⚠️ Toujours visible : identifiant primaire de la ligne.
  // ─────────────────────────────────────────────────────────────────────
  columns.push({
    accessorKey: 'label',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('table.label')} icon={ReceiptTextIcon} />
    ),
    cell: ({ row }) => {
      const kind = row.original.kind;
      const presentation = getCategoryKindPresentation(kind, row.original.ledgerKind);
      return (
        <div className="flex min-w-56 items-center gap-3">
          <Avatar className="size-9">
            <AvatarFallback
              className={cn(presentation.iconBg, presentation.iconText, 'font-medium')}
            >
              <HugeiconsIcon icon={presentation.icon} className="size-4" aria-hidden />
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{row.original.label}</div>
          </div>
        </div>
      );
    },
    enableSorting: true,
    enableHiding: false, // ← identifiant primaire, jamais masquable
    size: 260,
  });

  // ─────────────────────────────────────────────────────────────────────
  // 2. code — identifiant technique, distinct du libellé et des comptes
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCode !== false) {
    columns.push(
      createCodeColumn<CategoryRow, string>({
        accessorKey: 'code',
        title: t('table.code'),
        icon: Tag01Icon,
        textSize: 'xs',
        getTooltip: (code) => code,
        enableSorting: true,
        size: 140,
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 3. kind — badge nature coloré selon le type de grand livre
  // ─────────────────────────────────────────────────────────────────────
  if (config.showKind !== false) {
    columns.push({
      accessorKey: 'kind',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.kind')} icon={CalculatorIcon} />
      ),
      cell: ({ row }) => {
        const kind = row.original.kind;
        const presentation = getCategoryKindPresentation(kind, row.original.ledgerKind);
        return (
          <Badge variant="outline" className={cn('gap-1.5', presentation.badgeClassName)}>
            <HugeiconsIcon icon={presentation.icon} className="size-3.5 shrink-0" aria-hidden />
            {t(`kinds.${kind}`)}
          </Badge>
        );
      },
      enableSorting: true,
      size: 140,
    });
  }

  if (config.showDefaultAccountNumber !== false) {
    columns.push({
      accessorKey: 'defaultAccountNumber',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.defaultAccountNumber')}
          icon={Wallet02Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.defaultAccountNumber ? (
          <code className="font-mono text-sm">{row.original.defaultAccountNumber}</code>
        ) : (
          <UnavailableValue label={t('values.unavailable')} className="text-xs" />
        ),
      enableSorting: false,
      size: 130,
    });
  }

  if (config.showAccountClass !== false) {
    columns.push({
      accessorKey: 'accountClass',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.accountClass')}
          icon={CalculatorIcon}
        />
      ),
      cell: ({ row }) =>
        row.original.accountClass !== null ? (
          <Badge
            variant="outline"
            className={cn(
              'rounded-sm font-mono tabular-nums',
              getAccountClassPresentation(row.original.accountClass).badgeClassName,
            )}
          >
            {row.original.accountClass}
          </Badge>
        ) : (
          <UnavailableValue label={t('values.unavailable')} className="text-xs" />
        ),
      enableSorting: false,
      size: 120,
    });
  }

  if (config.showCounterpartyAccountNumber !== false) {
    columns.push({
      accessorKey: 'counterpartyAccountNumber',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.counterpartyAccountNumber')}
          icon={Wallet02Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.counterpartyAccountNumber ? (
          <code className="font-mono text-sm">{row.original.counterpartyAccountNumber}</code>
        ) : (
          <UnavailableValue label={t('values.unavailable')} className="text-xs" />
        ),
      enableSorting: false,
      size: 190,
    });
  }

  if (config.showLedgerKind !== false) {
    columns.push({
      accessorKey: 'ledgerKind',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.ledgerKind')}
          icon={CalculatorIcon}
        />
      ),
      cell: ({ row }) =>
        row.original.ledgerKind ? (
          <Badge
            variant="outline"
            className={cn(
              'gap-1.5',
              LEDGER_KIND_PRESENTATION[row.original.ledgerKind].badgeClassName,
            )}
          >
            <HugeiconsIcon
              icon={LEDGER_KIND_PRESENTATION[row.original.ledgerKind].icon}
              className="size-3.5 shrink-0"
              aria-hidden
            />
            {t(`ledgerKinds.${row.original.ledgerKind}`)}
          </Badge>
        ) : (
          <UnavailableValue label={t('values.unavailable')} className="text-xs" />
        ),
      enableSorting: false,
      size: 175,
    });
  }

  if (config.showDescription !== false) {
    columns.push({
      accessorKey: 'description',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.description')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) => {
        const description = row.original.description?.trim();
        return description ? (
          <span className="block max-w-64 truncate text-sm" title={description}>
            {description}
          </span>
        ) : (
          <UnavailableValue label={t('values.unavailable')} className="text-xs" />
        );
      },
      enableSorting: false,
      size: 240,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 4. scope — catégorie système partagée ou catégorie d'organisation
  // ─────────────────────────────────────────────────────────────────────
  if (config.showScope !== false) {
    columns.push({
      id: 'scope',
      accessorFn: (row) => (row.isSystem ? 'system' : 'organization'),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.scope')} icon={Shield01Icon} />
      ),
      cell: ({ row }) => (
        <Badge variant={row.original.isSystem ? 'default' : 'secondary'} className="gap-1.5">
          <HugeiconsIcon
            icon={row.original.isSystem ? Shield01Icon : Building03Icon}
            className="size-3 shrink-0"
            aria-hidden
          />
          {t(`scopes.${row.original.isSystem ? 'system' : 'organization'}`)}
        </Badge>
      ),
      enableSorting: false, // valeur dérivée de `isSystem`, non triable
      size: 140,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 5. organization — nom résolu + lien (PLATFORM UNIQUEMENT)
  //    ⚠️ Pas d'UUID brut : fallback « — » cliquable si nom absent.
  // ─────────────────────────────────────────────────────────────────────
  if (scope === 'platform' && config.showOrganization !== false) {
    columns.push({
      id: 'organization',
      accessorFn: (row) => row.organizationName ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.organization')}
          icon={Building03Icon}
        />
      ),
      cell: ({ row }) => {
        const { organizationId, organizationName } = row.original;

        // Catégorie système : pas d'organisation propriétaire.
        if (!organizationId) {
          return (
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <HugeiconsIcon icon={Shield01Icon} className="size-3.5 shrink-0" aria-hidden />
              {t('values.systemShared')}
            </span>
          );
        }

        // Nom résolu par l'API plateforme — cas normal.
        const trimmed = organizationName?.trim();
        if (trimmed) {
          return (
            <ReferenceLink
              href={adminPaths.organizationDetail(organizationId)}
              className="inline-flex items-center gap-1.5 text-sm"
              title={trimmed}
            >
              <HugeiconsIcon
                icon={Building03Icon}
                className="text-muted-foreground size-3.5 shrink-0"
                aria-hidden
              />
              <span className="truncate">{trimmed}</span>
            </ReferenceLink>
          );
        }

        // Edge case : nom non fourni par l'API — fallback « — ».
        // ⚠️ Ne JAMAIS afficher l'UUID nu (règle du module).
        return (
          <ReferenceLink
            href={adminPaths.organizationDetail(organizationId)}
            className="inline-flex items-center gap-1.5"
            title={organizationId}
          >
            <HugeiconsIcon
              icon={Building03Icon}
              className="text-muted-foreground size-3.5 shrink-0"
              aria-hidden
            />
            <UnavailableValue label={t('values.nameUnavailable')} className="text-xs" />
          </ReferenceLink>
        );
      },
      enableSorting: false,
      size: 220,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 6. isActive — badge booléen
  // ─────────────────────────────────────────────────────────────────────
  if (config.showStatus !== false) {
    columns.push({
      accessorKey: 'isActive',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.status')}
          icon={CheckmarkCircle02Icon}
        />
      ),
      cell: ({ row }) => (
        <BooleanBadge
          enabled={row.original.isActive}
          enabledLabel={t('values.enabled')}
          disabledLabel={t('values.disabled')}
        />
      ),
      enableSorting: true,
      size: 130,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 7. createdAt — date localisée (via <DateDisplay>)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCreatedAt !== false) {
    columns.push({
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.createdAt')} icon={Calendar03Icon} />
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
  // 8. actions — menu contextuel
  //    ⚠️ `onDelete` masqué pour `isSystem = true` (voir `canDelete`)
  // ─────────────────────────────────────────────────────────────────────
  if (
    config.showActions !== false &&
    actions &&
    (actions.onViewDetails || actions.onEdit || actions.onDelete)
  ) {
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
        const category = row.original;
        const customActions: Array<{
          label: string;
          icon: React.ReactNode;
          onClick?: (row: CategoryRow) => void;
          className?: string;
        }> = [];

        if (actions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewDetails,
          });
        }

        if (actions.onEdit && (scope !== 'organization' || !category.isSystem)) {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: actions.onEdit,
          });
        }

        // Suppression : masquée pour les catégories système.
        // (isSystem = catégorie partagée gérée par le seed plateforme)
        const canDelete = !category.isSystem;
        if (actions.onDelete && canDelete) {
          customActions.push({
            label: t('actions.delete'),
            icon: <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: actions.onDelete,
          });
        }

        return <DataTableRowActions row={category} actions={{ customActions }} />;
      },
    });
  }

  return columns;
}

// ════════════════════════════════════════════════════════════════════════════
// VISIBILITÉ INITIALE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Calcule la visibilité initiale des colonnes.
 *
 * **Règles** :
 *   1. Les colonnes listées dans `hiddenColumns` sont masquées.
 *   2. En portée `organization`, la colonne `organization` est TOUJOURS
 *      masquée (indépendamment de `config` et `hiddenColumns`) ; la
 *      portée système/organisation reste pertinente et visible.
 *   3. Les flags `config.show<Column>: false` masquent la colonne
 *      correspondante.
 *
 * ⚠️ **`label` et `actions`** — ces 2 colonnes ne sont jamais masquées
 *    (elles ont `enableHiding: false` dans la définition TanStack). Le
 *    column selector les ignore. Cette fonction ne les inclut donc PAS
 *    dans le `Record` retourné.
 *
 * @param scope         Portée de la vue (`organization` masque l'organisation).
 * @param config        Inclusion/exclusion par flag.
 * @param hiddenColumns Colonnes masquées par le consumer (via
 *                      `hiddenColumns` prop de la table).
 * @returns `Record<string, boolean>` — map `columnId → visible`
 *          initiale à passer à `<DataTable initialColumnVisibility>`.
 *
 * @example
 *   ```tsx
 *   // Portée plateforme : masquer la date de création par défaut
 *   const visibility = getCategoriesInitialColumnVisibility(
 *     'platform',
 *     { showCreatedAt: false },
 *   );
 *   // → { createdAt: false }
 *
 *   // Portée org : seule la colonne organization est forcée à false
 *   const visibility = getCategoriesInitialColumnVisibility('organization');
 *   // → { organization: false }
 *   ```
 */
export function getCategoriesInitialColumnVisibility(
  scope: CategoryScope,
  config: CategoryColumnConfig = {},
  hiddenColumns: CategoryColumnId[] = [],
): Record<string, boolean> {
  const hidden = new Set<string>(hiddenColumns);
  const visibility: Record<string, boolean> = {};
  for (const columnId of hidden) visibility[columnId] = false;

  // ── Règle 2 : la colonne organisation est réservée à la plateforme ─
  if (scope === 'organization') {
    visibility.organization = false;
  }

  // ── Règle 3 : flags `config` ──────────────────────────────────────
  if (config.showCode === false) visibility.code = false;
  if (config.showKind === false) visibility.kind = false;
  if (config.showDefaultAccountNumber === false) visibility.defaultAccountNumber = false;
  if (config.showAccountClass === false) visibility.accountClass = false;
  if (config.showCounterpartyAccountNumber === false) {
    visibility.counterpartyAccountNumber = false;
  }
  if (config.showLedgerKind === false) visibility.ledgerKind = false;
  if (config.showDescription === false) visibility.description = false;
  if (config.showScope === false) visibility.scope = false;
  if (config.showOrganization === false) visibility.organization = false;
  if (config.showStatus === false) visibility.isActive = false;
  if (config.showCreatedAt === false) visibility.createdAt = false;

  return visibility;
}
