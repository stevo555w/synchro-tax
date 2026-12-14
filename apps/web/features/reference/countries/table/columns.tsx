'use client';

/**
 * Rôle : **Fabrique de colonnes pour la table d'administration des
 * pays**. Retourne un `ColumnDef<CountryRow>[]` prêt à consommer
 * par `<DataTable>`.
 *
 * **Structure** — 10 colonnes possibles, dans cet ordre :
 *
 *   1. `nameFr`  — avatar + nom FR + nom EN (éditable inline)
 *   2. `code`    — code ISO alpha-2, chip monospace (`createCodeColumn`)
 *   3. `phonePrefix` — indicatif téléphonique, monospace (éditable)
 *   4. `defaultCurrency` — devise ISO 4217, monospace (éditable select)
 *   5. `defaultLocale` — locale (LocaleLabel + drapeau, éditable select)
 *   6. `timezone` — fuseau IANA, monospace (éditable)
 *   7. `isCemac` — appartenance CEMAC (badge icône ou switch éditable)
 *   8. `isOhada` — appartenance OHADA (badge icône ou switch éditable)
 *   9. `isEnabled` — état d'activation (StatusBadge ou switch éditable)
 *  10. `actions` — menu contextuel (consulter / éditer / activer /
 *     supprimer)
 *
 * **Deux modes de rendu** (via `options.variant`) :
 *
 *   - `'simple'` (défaut) — toutes les colonnes sont **lecture
 *     seule**. Les champs booléens (`isCemac`, `isOhada`,
 *     `isEnabled`) sont rendus via `createBadgeColumn` /
 *     `createStatusColumn` — badges avec icône de vérification pour
 *     les membres, statuts sémantiques pour l'activation.
 *
 *   - `'editable'` — les champs éditables par l'API (`nameFr`,
 *     `nameEn`, `phonePrefix`, `defaultCurrency`, `defaultLocale`,
 *     `timezone`, `isCemac`, `isOhada`, `isEnabled`) utilisent
 *     `createEditableColumn` avec un `renderRead` séparé. En
 *     lecture : badge / icône / mono / LocaleLabel. En édition :
 *     input / select / switch **seul** (pas de décoration mixée).
 *
 * **Séparation lecture/édition** — c'est la garantie UX
 * fondamentale : un utilisateur qui tape dans un champ ne doit pas
 * voir de badge "CEMAC" collé à côté. Le `renderRead` n'est JAMAIS
 * appliqué en édition — voir `editable-cell.tsx`.
 *
 * **Icônes dans les badges** — `getIcon` (BadgeColumn) et `icon`
 * (BadgeListItem) sont utilisés :
 *   - `CheckmarkCircle02Icon` quand membre CEMAC / OHADA ;
 *   - pas d'icône quand non-membre (badge `outline` neutre).
 *
 * ⚠️ **Typage `ColumnDef<CountryRow>`** — toutes les factories
 *    retournent `ColumnDef<TData>` (i.e. `ColumnDef<TData, unknown>`),
 *    ce qui permet de pousser sans cast dans un tableau
 *    `ColumnDef<CountryRow>[]`. Les fallbacks non-éditables sont
 *    inférés structurellement compatibles par TypeScript.
 *
 * ⚠️ **Fallback édition silencieux** — si `variant='editable'` mais
 *    `onUpdateCountry` manquant, les colonnes basculent
 *    silencieusement en lecture seule. Aucun crash, aucune erreur
 *    d'exécution — l'utilisateur voit simplement les données.
 *
 * ⚠️ **`renderRead` prioritaire sur `format`** — `format` reste
 *    supporté pour la rétrocompatibilité mais `renderRead` est la
 *    voie recommandée. Toutes les nouvelles colonnes utilisent
 *    `renderRead`.
 *
 * ⚠️ **Actions conditionnelles** — la colonne `actions` n'est
 *    ajoutée que si (a) `config.showActions !== false`, (b) des
 *    `actions` sont fournies, et (c) AU MOINS un callback est
 *    défini. Un écran « lecture seule sans menu » = pas de colonne
 *    d'actions.
 *
 * Dépend de :
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `InformationCircleIcon`, `PencilEdit01Icon`,
 *     `ToggleOffIcon`, `ToggleOnIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `zod` (`z`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@/components/tables/data-table-column-header`
 *     (`DataTableColumnHeader`)
 *   - `@/components/tables/data-table-row-actions`
 *     (`DataTableRowActions`)
 *   - `@/components/tables/factory` (les 6 factories + helpers)
 *   - `@/features/reference/hooks` (`useEnabledLocales`)
 *   - `./types` (`CountryColumnConfig`, `CountryColumnsOptions`,
 *     `CountryRow`)
 *
 * Utilisé par :
 *   - `apps/web/features/reference/countries/table/table.tsx`
 */

import * as React from 'react';
import {
  Call02Icon,
  CheckmarkCircle02Icon,
  Flag02Icon,
  Globe02Icon,
  InformationCircleIcon,
  LanguageCircleIcon,
  Legal01Icon,
  Passport01Icon,
  PencilEdit01Icon,
  TimeZoneIcon,
  ToggleOffIcon,
  ToggleOnIcon,
  Wallet02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import { StatusBadge } from '@/components/common/status-badge';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createAvatarWithTextColumn,
  createBadgeColumn,
  createCodeColumn,
  createEditableColumn,
  createStatusColumn,
  getLocalePresentation,
  getTextInitials,
  LocaleLabel,
  ReferenceLink,
} from '@/components/tables/factory';
import { Badge } from '@workspace/ui/components/badge';

import { useEnabledLocales } from '@/features/reference/hooks';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import type { CountryColumnsOptions, CountryRow } from './types';

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes de la table des pays.
 *
 * @param options — actions de ligne + configuration des colonnes.
 * @returns Tableau `ColumnDef<CountryRow>` prêt à consommer.
 *
 * @example Mode consultation seule
 *   ```tsx
 *   const columns = useCountryColumns({
 *     actions: {
 *       onViewDetails: (c) =>
 *         router.push(overlayPath(adminPaths.referenceCountries, { mode: 'view', id: c.code })),
 *     },
 *   });
 *   ```
 *
 * @example Mode édition complète
 *   ```tsx
 *   const columns = useCountryColumns({
 *     variant: 'editable',
 *     currencyOptions: currencies.data,
 *     onUpdateCountry: async (c, body) => update.mutateAsync({ code: c.code, body }),
 *     actions: {
 *       onViewDetails: …,
 *       onEdit: …,
 *       onSetEnabled: …,
 *       onDelete: …,
 *     },
 *   });
 *   ```
 */
export function useCountryColumns(options: CountryColumnsOptions = {}): ColumnDef<CountryRow>[] {
  const t = useTranslations('admin.reference.countries');
  const displayLocale = useLocale();
  const locales = useEnabledLocales();

  const config = options.columnConfig ?? {};
  const actions = options.actions;
  const isEditable = options.variant === 'editable' && options.onUpdateCountry !== undefined;
  const update = options.onUpdateCountry;

  const columns: ColumnDef<CountryRow>[] = [];

  // ─────────────────────────────────────────────────────────────────────
  // 1. nameFr — avatar + nom FR + nom EN (éditable inline)
  // ─────────────────────────────────────────────────────────────────────
  columns.push(
    createAvatarWithTextColumn<CountryRow>({
      accessorKey: 'nameFr',
      title: t('table.country'),
      icon: Flag02Icon,
      getAvatarUrl: (country) => country.logoUrl ?? undefined,
      getInitials: (country) => getTextInitials(country.nameFr),
      getPrimaryText: (country) => country.nameFr,
      primaryTextEdit:
        isEditable && update
          ? {
              schema: z.string().trim().min(1).max(100),
              onSave: (country, nameFr) => update(country, { nameFr }),
            }
          : undefined,
      getSecondaryText: (country) => country.nameEn,
      secondaryTextEdit:
        isEditable && update
          ? {
              schema: z.string().trim().min(1).max(100),
              onSave: (country, nameEn) => update(country, { nameEn }),
            }
          : undefined,
      enableSorting: true,
      size: 260,
    }),
  );

  // ─────────────────────────────────────────────────────────────────────
  // 2. code — ISO 3166-1 alpha-2 (lecture seule, monospace)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCode !== false) {
    columns.push(
      createCodeColumn<CountryRow, string>({
        accessorKey: 'code',
        title: t('table.code'),
        icon: Passport01Icon,
        textSize: 'xs',
        getTooltip: (code, country) => `${code} — ${country.nameFr}`,
        enableSorting: true,
        size: 100,
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 3. phonePrefix — indicatif téléphonique E.164 (éditable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showPhonePrefix !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CountryRow, string>({
          accessorKey: 'phonePrefix',
          title: t('table.phonePrefix'),
          icon: Call02Icon,
          editType: 'text',
          schema: z.string().regex(/^\+[0-9]{1,4}$/),
          renderRead: (value) => <code className="text-foreground font-mono text-sm">{value}</code>,
          onSave: (country, value) => update(country, { phonePrefix: value }),
          enableSorting: true,
          size: 140,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'phonePrefix',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.phonePrefix')} icon={Call02Icon} />
        ),
        cell: ({ row }) => (
          <code className="text-foreground font-mono text-sm">{row.original.phonePrefix}</code>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 140,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 4. defaultCurrency — devise ISO 4217 (éditable select)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showDefaultCurrency !== false) {
    if (isEditable && update && options.currencyOptions !== undefined) {
      columns.push(
        createEditableColumn<CountryRow, string>({
          accessorKey: 'defaultCurrency',
          title: t('table.defaultCurrency'),
          icon: Wallet02Icon,
          editType: 'select',
          options: (options.currencyOptions ?? []).map(({ code, name }) => ({
            value: code,
            label: `${code} — ${name}`,
          })),
          schema: z.string().regex(/^[A-Z]{3}$/),
          renderRead: (code) => (
            <ReferenceLink
              href={overlayPath(adminPaths.referenceCurrencies, { mode: 'view', id: code })}
              className="inline-block"
            >
              <code className="text-foreground font-mono text-sm font-semibold">{code}</code>
            </ReferenceLink>
          ),
          onSave: (country, defaultCurrency) => update(country, { defaultCurrency }),
          size: 150,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'defaultCurrency',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('table.defaultCurrency')}
            icon={Wallet02Icon}
          />
        ),
        cell: ({ row }) => (
          <ReferenceLink
            href={overlayPath(adminPaths.referenceCurrencies, {
              mode: 'view',
              id: row.original.defaultCurrency,
            })}
            className="inline-block"
          >
            <code className="text-foreground font-mono text-sm font-semibold">
              {row.original.defaultCurrency}
            </code>
          </ReferenceLink>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 150,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 5. defaultLocale — locale ISO 639 (éditable select, LocaleLabel lecture)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showDefaultLocale !== false) {
    if (isEditable && update && locales.data !== undefined) {
      columns.push(
        createEditableColumn<CountryRow, string>({
          accessorKey: 'defaultLocale',
          title: t('table.defaultLocale'),
          icon: LanguageCircleIcon,
          editType: 'select',
          options: (locales.data ?? []).map((locale) => {
            const presentation = getLocalePresentation(locale.code, displayLocale, locales.data);
            return {
              value: locale.code,
              label: `${presentation.flag ?? ''} ${presentation.label}`.trim(),
            };
          }),
          schema: z.string().regex(/^[a-z]{2,3}$/),
          renderRead: (code) => (
            <ReferenceLink
              href={overlayPath(adminPaths.referenceLocales, { mode: 'view', id: code })}
              className="inline-flex"
            >
              <LocaleLabel code={code} displayLocale={displayLocale} locales={locales.data} />
            </ReferenceLink>
          ),
          onSave: (country, defaultLocale) => update(country, { defaultLocale }),
          size: 160,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'defaultLocale',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('table.defaultLocale')}
            icon={LanguageCircleIcon}
          />
        ),
        cell: ({ row }) => (
          <ReferenceLink
            href={overlayPath(adminPaths.referenceLocales, {
              mode: 'view',
              id: row.original.defaultLocale,
            })}
            className="inline-flex"
          >
            <LocaleLabel
              code={row.original.defaultLocale}
              displayLocale={displayLocale}
              locales={locales.data}
            />
          </ReferenceLink>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 160,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 6. timezone — fuseau IANA (éditable, monospace)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showTimezone !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CountryRow, string>({
          accessorKey: 'timezone',
          title: t('table.timezone'),
          icon: TimeZoneIcon,
          editType: 'text',
          schema: z.string().trim().min(1).max(64),
          renderRead: (value) => (
            <code className="text-muted-foreground font-mono text-xs">{value}</code>
          ),
          onSave: (country, value) => update(country, { timezone: value }),
          enableSorting: true,
          size: 190,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'timezone',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.timezone')} icon={TimeZoneIcon} />
        ),
        cell: ({ row }) => (
          <code className="text-muted-foreground font-mono text-xs">{row.original.timezone}</code>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 190,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 7. isCemac — appartenance CEMAC (badge icône ou switch éditable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCemac !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CountryRow, boolean>({
          accessorKey: 'isCemac',
          title: t('table.cemac'),
          icon: Globe02Icon,
          editType: 'switch',
          schema: z.boolean(),
          renderRead: (isCemac) => (
            <MembershipBadge
              member={isCemac}
              labelYes={t('values.member')}
              labelNo={t('values.notMember')}
            />
          ),
          onSave: (country, isCemac) => update(country, { isCemac }),
          size: 150,
        }),
      );
    } else {
      columns.push(
        createMembershipColumn<CountryRow>(
          'isCemac',
          t('table.cemac'),
          Globe02Icon,
          t('values.member'),
          t('values.notMember'),
        ),
      );
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 8. isOhada — appartenance OHADA (badge icône ou switch éditable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showOhada !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CountryRow, boolean>({
          accessorKey: 'isOhada',
          title: t('table.ohada'),
          icon: Legal01Icon,
          editType: 'switch',
          schema: z.boolean(),
          renderRead: (isOhada) => (
            <MembershipBadge
              member={isOhada}
              labelYes={t('values.member')}
              labelNo={t('values.notMember')}
            />
          ),
          onSave: (country, isOhada) => update(country, { isOhada }),
          size: 150,
        }),
      );
    } else {
      columns.push(
        createMembershipColumn<CountryRow>(
          'isOhada',
          t('table.ohada'),
          Legal01Icon,
          t('values.member'),
          t('values.notMember'),
        ),
      );
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 9. isEnabled — état d'activation (StatusBadge ou switch éditable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showEnabled !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CountryRow, boolean>({
          accessorKey: 'isEnabled',
          title: t('table.enabled'),
          icon: CheckmarkCircle02Icon,
          editType: 'switch',
          schema: z.boolean(),
          renderRead: (isEnabled) => <StatusBadge status={isEnabled ? 'active' : 'disabled'} />,
          onSave: (country, isEnabled) => update(country, { isEnabled }),
          size: 140,
        }),
      );
    } else {
      columns.push(
        createStatusColumn<CountryRow, boolean>({
          accessorKey: 'isEnabled',
          title: t('table.enabled'),
          icon: CheckmarkCircle02Icon,
          getStatus: (enabled) => (enabled ? 'active' : 'disabled'),
          size: 140,
        }),
      );
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 10. actions — menu contextuel
  // ─────────────────────────────────────────────────────────────────────
  if (
    config.showActions !== false &&
    actions &&
    (actions.onViewDetails ||
      actions.onViewTaxAuthorities ||
      actions.onViewIdentifierSchemes ||
      actions.onEdit ||
      actions.onSetEnabled ||
      actions.onDelete)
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
        const country = row.original;
        const customActions = [];

        if (actions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewDetails,
          });
        }
        if (actions.onViewTaxAuthorities) {
          customActions.push({
            label: t('actions.viewTaxAuthorities'),
            icon: <HugeiconsIcon icon={Legal01Icon} className="size-4" aria-hidden />,
            onClick: actions.onViewTaxAuthorities,
          });
        }
        if (actions.onViewIdentifierSchemes) {
          customActions.push({
            label: t('actions.viewIdentifierSchemes'),
            icon: <HugeiconsIcon icon={Passport01Icon} className="size-4" aria-hidden />,
            onClick: actions.onViewIdentifierSchemes,
          });
        }
        if (actions.onEdit) {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: actions.onEdit,
          });
        }
        if (actions.onSetEnabled) {
          const enabled = country.isEnabled;
          customActions.push({
            label: enabled ? t('actions.disable') : t('actions.enable'),
            icon: (
              <HugeiconsIcon
                icon={enabled ? ToggleOffIcon : ToggleOnIcon}
                className="size-4"
                aria-hidden
              />
            ),
            onClick: (selectedCountry: CountryRow) =>
              actions.onSetEnabled?.(selectedCountry, !selectedCountry.isEnabled),
          });
        }

        return (
          <DataTableRowActions
            row={country}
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
// SOUS-COMPOSANTS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Badge d'appartenance à un groupe régional.
 *
 * ⚠️ **Icône conditionnelle** — `CheckmarkCircle02Icon` quand membre
 *    (signal visuel positif), aucune icône quand non-membre (badge
 *    `outline` neutre). Évite de polluer visuellement les
 *    non-appartenances.
 */
function MembershipBadge({
  member,
  labelYes,
  labelNo,
}: {
  member: boolean;
  labelYes: string;
  labelNo: string;
}) {
  return (
    <Badge variant={member ? 'default' : 'outline'}>
      <span className="inline-flex items-center gap-1">
        {member && (
          <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3 shrink-0" aria-hidden />
        )}
        <span className="truncate">{member ? labelYes : labelNo}</span>
      </span>
    </Badge>
  );
}

/**
 * Colonne lecture seule pour une appartenance régionale.
 *
 * Utilise `createBadgeColumn` avec `getIcon` (icône conditionnelle
 * côté factory plutôt que dans un sous-composant — préféré pour les
 * colonnes purement lecture).
 */
function createMembershipColumn<TData>(
  accessorKey: 'isCemac' | 'isOhada',
  title: string,
  icon: IconSvgElement,
  yes: string,
  no: string,
): ColumnDef<TData> {
  return createBadgeColumn<TData, boolean>({
    accessorKey: accessorKey as keyof TData & string,
    title,
    icon,
    getColor: (member) => (member ? 'default' : 'outline'),
    getLabel: (member) => (member ? yes : no),
    getIcon: (member) => (member ? CheckmarkCircle02Icon : undefined),
    size: 150,
  });
}
