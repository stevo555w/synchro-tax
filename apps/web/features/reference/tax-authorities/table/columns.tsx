'use client';

/**
 * Rôle : **Fabrique de colonnes pour la table d'administration des
 * administrations fiscales (`tax_authorities`)**. Retourne un
 * `ColumnDef<TaxAuthorityRow>[]` prêt à consommer par `<DataTable>`.
 *
 * **Structure** — 8 colonnes possibles, dans cet ordre :
 *
 *   1. `name`        — avatar (logo) + nom + site web (éditable en inline)
 *   2. `centres`     — lien vers les centres, libellé complet de l’administration
 *   3. `code`        — code technique global, chip monospace (éditable)
 *   4. `countryCode` — pays localisé avec drapeau (éditable)
 *   5. `logoUrl`     — URL du logo (éditable inline)
 *   6. `kind`        — badge coloré + icône (éditable via select)
 *   7. `createdAt`   — date de création, format local (lecture seule)
 *   8. `actions`     — menu contextuel (consulter / éditer /
 *                      supprimer)
 *
 * **Deux modes de rendu** (`variant`) :
 *
 *   - `'simple'` (défaut) — toutes colonnes en lecture seule. Badges
 *     via `createBadgeColumn`, codes via `createCodeColumn`, date via
 *     `Intl.DateTimeFormat`.
 *
 *   - `'editable'` — `name`, `logoUrl`, `websiteUrl`, `kind`, `code`
 *     et `countryCode` deviennent éditables inline. `createdAt` reste
 *     en lecture seule.
 *
 * **Séparation lecture/édition** — `renderRead` n'est JAMAIS appliqué
 * en édition : l'utilisateur ne voit que l'input. C'est la garantie UX
 * (pas de badge coloré collé à un `<select>`).
 *
 * **Kind — icônes et variants** :
 *   - `tax`             → `CalculatorIcon`,     `default`
 *   - `customs`         → `Globe02Icon`,        `secondary`
 *   - `social_security` → `Shield01Icon`,       `secondary`
 *   - `treasury`        → `Store01Icon`,        `secondary`
 *   - `other`           → `InformationCircleIcon`, `outline`
 *
 * **`countryCode` — tooltip nom pays** — la colonne n'affiche que
 * le code (`CM`, `GA`…) mais un tooltip natif (`title=`) donne le nom
 * complet (`Cameroun`, `Gabon`…) chargé via `useEnabledCountries()`.
 * Pas de dépendance bloquante : si la query est encore pending, le
 * tooltip dégrade vers le code seul.
 *
 * ⚠️ **Typage `ColumnDef<TaxAuthorityRow>`** — toutes les factories
 *    retournent `ColumnDef<TData>` (i.e. `ColumnDef<TData, unknown>`),
 *    compatible avec le tableau `ColumnDef<TaxAuthorityRow>[]` sans
 *    cast. Même garantie que `useCountryColumns` / `useCurrencyColumns`.
 *
 * ⚠️ **Fallback édition silencieux** — si `variant='editable'` mais
 *    `onUpdateTaxAuthority` absent, les colonnes basculent en lecture
 *    seule. Pas de crash, pas d'erreur — cohérent avec `countries`.
 *
 * ⚠️ **`websiteUrl` comme secondary de `name`** — pas de colonne
 *    dédiée. Raison : le site web est un sous-texte du nom (comme
 *    `nameEn` pour `countries`), pas une donnée autonome. Un user qui
 *    scanne la table veut voir « DGI — dgi.cm », pas deux colonnes
 *    séparées.
 *
 * ⚠️ **`logoUrl` — édition par URL** — le logo est rendu dans
 *    l'avatar de la colonne `name`, tandis que sa colonne dédiée
 *    permet de changer ou supprimer l'URL.
 *
 * ⚠️ **`actions` optionnelle** — rendue uniquement si `actions`
 *    fourni ET au moins un callback défini. Une page consultation
 *    seule (`showActions: false` ou aucun callback) ⇒ pas de colonne.
 *
 * Dépend de :
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `zod` (`z`)
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `@hugeicons/core-free-icons` (`CalculatorIcon`, `Globe02Icon`,
 *     `Shield01Icon`, `Store01Icon`, `InformationCircleIcon`,
 *     `PencilEdit01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *   - `@/components/common/unavailable-value` (`UnavailableValue`)
 *   - `@/components/tables/data-table-column-header` (`DataTableColumnHeader`)
 *   - `@/components/tables/data-table-row-actions` (`DataTableRowActions`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/lib/constants/routes` (`adminPaths`, `overlayPath`)
 *   - `@/components/tables/factory`
 *     (`createAvatarWithTextColumn`, `createBadgeColumn`,
 *     `createCodeColumn`, `createEditableColumn`, `getTextInitials`)
 *   - `@/features/reference/hooks` (`useEnabledCountries`)
 *   - `./types` (`TAX_AUTHORITY_KINDS`, `TaxAuthorityKind`,
 *     `TaxAuthorityColumnConfig`, `TaxAuthorityColumnsOptions`,
 *     `TaxAuthorityRow`)
 *
 * Utilisé par :
 *   - `apps/web/features/reference/tax-authorities/table/table.tsx`
 */

import * as React from 'react';
import {
  Building03Icon,
  CalculatorIcon,
  Calendar03Icon,
  CodeIcon,
  Flag02Icon,
  Globe02Icon,
  InformationCircleIcon,
  PencilEdit01Icon,
  Shield01Icon,
  Store01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import type { CountryResponse } from '@workspace/contracts';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { Link } from '@/i18n/navigation';
import {
  createAvatarWithTextColumn,
  createBadgeColumn,
  createCodeColumn,
  createEditableColumn,
  getTextInitials,
  ReferenceLink,
} from '@/components/tables/factory';
import { Badge } from '@workspace/ui/components/badge';

import { useEnabledCountries } from '@/features/reference/hooks';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import {
  TAX_AUTHORITY_KINDS,
  type TaxAuthorityColumnsOptions,
  type TaxAuthorityKind,
  type TaxAuthorityRow,
} from './types';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';

// ════════════════════════════════════════════════════════════════════════════
// MÉTADONNÉES `kind`
// ════════════════════════════════════════════════════════════════════════════

/**
 * Icône par `kind`. Utilisée dans le badge de la colonne ET dans les
 * options du `<select>` en édition.
 *
 * Les icônes sont définies localement pour chaque valeur de `kind`.
 */
const KIND_ICONS: Record<TaxAuthorityKind, IconSvgElement> = {
  tax: CalculatorIcon,
  customs: Globe02Icon,
  social_security: Shield01Icon,
  treasury: Store01Icon,
  other: InformationCircleIcon,
};

/**
 * Variant `Badge` par `kind` — différencie visuellement les 5 types
 * sans multiplier les classes Tailwind custom.
 */
const KIND_VARIANTS: Record<TaxAuthorityKind, 'default' | 'secondary' | 'outline'> = {
  tax: 'default',
  customs: 'secondary',
  social_security: 'secondary',
  treasury: 'secondary',
  other: 'outline',
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes de la table des administrations fiscales.
 *
 * @param options — actions + config + variant + onUpdate.
 * @returns Tableau `ColumnDef<TaxAuthorityRow>` prêt à consommer.
 *
 * @example Mode consultation seule
 *   ```tsx
 *   const columns = useTaxAuthorityColumns({
 *     actions: {
 *       onViewDetails: (ta) =>
 *         router.push(
 *           overlayPath(adminPaths.referenceTaxAuthorities, { mode: 'view', id: ta.id }),
 *         ),
 *     },
 *   });
 *   ```
 *
 * @example Mode édition inline (name + logo + website + kind)
 *   ```tsx
 *   const columns = useTaxAuthorityColumns({
 *     variant: 'editable',
 *     onUpdateTaxAuthority: async (ta, body) => update.mutateAsync({ id: ta.id, body }),
 *     actions: {
 *       onViewDetails: …,
 *       onEdit: …,
 *       onDelete: …,
 *     },
 *   });
 *   ```
 */
export function useTaxAuthorityColumns(
  options: TaxAuthorityColumnsOptions = {},
): ColumnDef<TaxAuthorityRow>[] {
  const t = useTranslations('admin.reference.taxAuthorities');
  const tTables = useTranslations('tables');
  const displayLocale = useLocale();
  const countries = useEnabledCountries();

  const config = options.columnConfig ?? {};
  const actions = options.actions;
  const isEditable = options.variant === 'editable' && options.onUpdateTaxAuthority !== undefined;
  const update = options.onUpdateTaxAuthority;

  // ── Map code → pays et nom localisé ────────────────────────────────
  const { countryByCode, countryNameByCode } = React.useMemo(() => {
    const countryByCode: Record<string, CountryResponse> = {};
    const countryNameByCode: Record<string, string> = {};
    for (const country of countries.data ?? []) {
      countryByCode[country.code] = country;
      const fallback = displayLocale.startsWith('fr') ? country.nameFr : country.nameEn;
      countryNameByCode[country.code] = getLocalizedCountryName(
        country.code,
        displayLocale,
        fallback,
      );
    }
    return { countryByCode, countryNameByCode };
  }, [countries.data, displayLocale]);

  const columns: ColumnDef<TaxAuthorityRow>[] = [];

  // ─────────────────────────────────────────────────────────────────────
  // 1. name — avatar (logo) + nom + site web (éditables inline)
  // ─────────────────────────────────────────────────────────────────────
  columns.push(
    createAvatarWithTextColumn<TaxAuthorityRow>({
      accessorKey: 'name',
      title: t('table.authority'),
      icon: Building03Icon,
      getAvatarUrl: (taxAuthority) => taxAuthority.logoUrl ?? undefined,
      getInitials: (taxAuthority) => getTextInitials(taxAuthority.name),
      getPrimaryText: (taxAuthority) => taxAuthority.name,
      avatarBackgroundClassName: 'bg-white',
      avatarShape: 'wide',
      primaryTextEdit:
        isEditable && update
          ? {
              schema: z.string().trim().min(1).max(200),
              onSave: (taxAuthority, name) => update(taxAuthority, { name }),
            }
          : undefined,
      getSecondaryText: (taxAuthority) => taxAuthority.websiteUrl ?? undefined,
      secondaryTextEdit:
        isEditable && update
          ? {
              schema: z.preprocess(
                (value) => value ?? '',
                z
                  .string()
                  .trim()
                  .refine((value) => {
                    if (!value) return true;
                    try {
                      return new URL(value).protocol === 'https:';
                    } catch {
                      return false;
                    }
                  }, t('validation.httpsUrl')),
              ),
              onSave: (taxAuthority, websiteUrl) =>
                update(taxAuthority, { websiteUrl: websiteUrl?.trim() || null }),
            }
          : undefined,
      enableSorting: true,
      size: 300,
    }),
  );

  columns.push({
    id: 'centres',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('actions.viewCentres')} icon={Store01Icon} />
    ),
    cell: ({ row }) => {
      const authority = row.original;
      const label = `${t('actions.viewCentres')}`;

      return (
        <Link
          href={adminPaths.referenceTaxCentresForAuthority(authority.id)}
          aria-label={label}
          title={label}
          className="text-primary inline-flex min-w-0 items-start gap-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          <HugeiconsIcon icon={Building03Icon} className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="wrap-break-word min-w-0 whitespace-normal">{label}</span>
        </Link>
      );
    },
    enableSorting: false,
    enableHiding: true,
    size: 260,
  });

  // ─────────────────────────────────────────────────────────────────────
  // 2. code — chip monospace
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCode !== false) {
    columns.push(
      isEditable && update
        ? createEditableColumn<TaxAuthorityRow, string>({
            accessorKey: 'code',
            title: t('table.code'),
            icon: CodeIcon,
            editType: 'text',
            schema: z
              .string()
              .trim()
              .min(1, t('validation.required'))
              .max(40)
              .regex(/^[a-z0-9_]+$/, t('validation.codeFormat')),
            renderRead: (code) => (
              <span className="font-mono text-sm" title={code}>
                {code}
              </span>
            ),
            onSave: (taxAuthority, code) => update(taxAuthority, { code: code.trim() }),
            enableSorting: true,
            size: 140,
          })
        : createCodeColumn<TaxAuthorityRow, string>({
            accessorKey: 'code',
            title: t('table.code'),
            icon: CodeIcon,
            textSize: 'sm',
            getTooltip: (code, taxAuthority) => `${code} — ${taxAuthority.name}`,
            enableSorting: true,
            size: 140,
          }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 3. countryCode — code pays localisé et modifiable
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCountryCode !== false) {
    columns.push(
      isEditable && update
        ? createEditableColumn<TaxAuthorityRow, string>({
            accessorKey: 'countryCode',
            title: t('table.country'),
            icon: Flag02Icon,
            editType: 'select',
            options: (countries.data ?? []).map((country) => ({
              value: country.code,
              label: `${countryNameByCode[country.code] ?? country.code} (${country.code})`,
              imageUrl: country.logoUrl,
              imageClassName: 'rounded-full',
              imageFit: 'cover' as const,
            })),
            schema: z.string().length(2),
            renderRead: (code) => (
              <ReferenceLink
                href={overlayPath(adminPaths.referenceCountries, { mode: 'view', id: code })}
                className="inline-flex"
              >
                <CountryCodeDisplay
                  code={code}
                  countryByCode={countryByCode}
                  displayLocale={displayLocale}
                  globalLabel={tTables('notProvided')}
                />
              </ReferenceLink>
            ),
            onSave: (taxAuthority, countryCode) => update(taxAuthority, { countryCode }),
            enableSorting: true,
            size: 150,
          })
        : {
            accessorKey: 'countryCode',
            header: ({ column }) => (
              <DataTableColumnHeader column={column} title={t('table.country')} icon={Flag02Icon} />
            ),
            cell: ({ row }) => {
              const code = row.original.countryCode;
              return (
                <ReferenceLink
                  href={overlayPath(adminPaths.referenceCountries, { mode: 'view', id: code })}
                  className="inline-flex"
                >
                  <CountryCodeDisplay
                    code={code}
                    countryByCode={countryByCode}
                    displayLocale={displayLocale}
                    globalLabel={tTables('notProvided')}
                  />
                </ReferenceLink>
              );
            },
            enableSorting: true,
            enableHiding: true,
            size: 120,
          },
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 4. kind — badge coloré + icône (éditable via select)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showKind !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<TaxAuthorityRow, TaxAuthorityKind>({
          accessorKey: 'kind',
          title: t('table.kind'),
          icon: CalculatorIcon,
          editType: 'select',
          options: TAX_AUTHORITY_KINDS.map((kind) => ({
            value: kind,
            label: t(`kinds.${kind}`),
          })),
          schema: z.enum(TAX_AUTHORITY_KINDS),
          renderRead: (kind) => <KindBadge kind={kind} label={t(`kinds.${kind}`)} />,
          onSave: (taxAuthority, kind) => update(taxAuthority, { kind }),
          enableSorting: true,
          size: 170,
        }),
      );
    } else {
      columns.push(
        createBadgeColumn<TaxAuthorityRow, TaxAuthorityKind>({
          accessorKey: 'kind',
          title: t('table.kind'),
          icon: CalculatorIcon,
          getColor: (kind) => KIND_VARIANTS[kind],
          getLabel: (kind) => t(`kinds.${kind}`),
          getIcon: (kind) => KIND_ICONS[kind],
          enableSorting: true,
          size: 170,
        }),
      );
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 5. createdAt — date localisée (lecture seule)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCreatedAt !== false) {
    const dateFormatter = new Intl.DateTimeFormat(displayLocale, {
      dateStyle: 'medium',
    });
    columns.push({
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.createdAt')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) => {
        const iso = row.original.createdAt;
        return iso ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {dateFormatter.format(new Date(iso))}
          </span>
        ) : (
          <UnavailableValue label={tTables('notProvided')} className="text-xs tabular-nums" />
        );
      },
      enableSorting: true,
      enableHiding: true,
      size: 130,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 6. actions — menu contextuel
  // ─────────────────────────────────────────────────────────────────────
  if (
    config.showActions !== false &&
    actions &&
    (actions.onViewDetails || actions.onViewCentres || actions.onEdit || actions.onDelete)
  ) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.actions')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) => {
        const taxAuthority = row.original;
        const customActions = [];

        if (actions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewDetails,
          });
        }
        if (actions.onViewCentres) {
          customActions.push({
            label: t('actions.viewCentres'),
            icon: <HugeiconsIcon icon={Building03Icon} className="size-4" aria-hidden />,
            onClick: actions.onViewCentres,
          });
        }
        if (actions.onEdit) {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: actions.onEdit,
          });
        }

        return (
          <DataTableRowActions
            row={taxAuthority}
            actions={{
              customActions,
              onDelete: actions.onDelete,
            }}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  return columns;
}

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANT — KindBadge
// ════════════════════════════════════════════════════════════════════════════

/**
 * Badge coloré + icône pour `kind`.
 *
 * Utilisé à la fois :
 *   - en lecture seule (via `createBadgeColumn.getIcon` + `getColor`),
 *   - en édition (via `createEditableColumn.renderRead`).
 *
 * Le composant est extrait pour garder le rendu identique dans les
 * deux modes — pas de duplication de markup, pas de risque de
 * divergence visuelle.
 */
function KindBadge({ kind, label }: { kind: TaxAuthorityKind; label: string }) {
  const icon = KIND_ICONS[kind];
  const variant = KIND_VARIANTS[kind];
  return (
    <Badge variant={variant}>
      <span className="inline-flex items-center gap-1">
        <HugeiconsIcon icon={icon} className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </span>
    </Badge>
  );
}
