'use client';

/**
 * @module reference/identifier-schemes/table/columns
 *
 * @description **Fabrique de colonnes pour la table d'administration
 * des schémas d'identifiant** (`identifier_schemes` — NIU, RCCM, CNI,
 * sécurité sociale, autres). Retourne un `ColumnDef<IdentifierSchemeRow>[]`
 * prêt à consommer par `<DataTable>`.
 *
 * **Structure** — 9 colonnes possibles, dans cet ordre :
 *
 *   1. `label`            — avatar (initiales) + libellé (éditable inline)
 *   2. `code`             — chip monospace (PK, **immuable**, lecture seule)
 *   3. `countryCode`      — chip pays ou globe + « Global » (**immuable**,
 *                           lecture seule) — tooltip enrichi avec le nom
 *                           du pays via `useEnabledCountries()`
 *   4. `kind`             — badge coloré + icône (éditable via select)
 *   5. `formatRegex`      — chip monospace (lecture seule; modification
 *                           via le formulaire complet)
 *   6. `exampleValue`    — exemple fictif de valeur (lecture seule)
 *   7. `formatConfirmed`  — badge de statut (lecture seule; modification
 *                           via le formulaire complet)
 *   8. `isEnabled`        — badge de statut (lecture seule; modification
 *                           via le formulaire complet)
 *   9. `actions`          — menu (consulter / éditer le formulaire complet /
 *                           supprimer)
 *
 * **Mode `'editable'`** — seuls `label` et `kind` sont éditables inline.
 * Les changements de format et d'activation passent par le formulaire
 * complet. **`code`, `countryCode`, `formatRegex`, `formatConfirmed`,
 * `isEnabled` et `exampleValue`** restent en lecture dans la table.
 *
 * **Mode `'simple'`** (défaut) — toutes les colonnes en lecture seule.
 * Badges/actions disponibles via le menu contextuel.
 *
 * **Factories locales** — 1 helper extrait dans CE fichier :
 *
 *   - **`createCountryCodeColumn`** — `createCodeColumn` ne gère pas
 *     `string | null`. Cette factory affiche un globe + « Global » quand
 *     `countryCode = null`, et enrichit le tooltip avec le nom du pays
 *     (via `countryNameByCode`) sinon.
 *
 * **Références externes — `useEnabledCountries()`** — chargé au niveau du
 * hook pour :
 *   1. Enrichir le tooltip `countryCode` (nom du pays au lieu du code).
 *   2. Fournir les options du `<select>` pays dans le formulaire
 *      (`<IdentifierSchemesForm>` — fetch indépendant, TanStack dédupe).
 *
 * **Icônes `kind`** :
 *   - `tax_id`             → `ReceiptTextIcon`
 *   - `company_registry`   → `Store01Icon`
 *   - `national_id`        → `UserIcon`
 *   - `social_security`    → `Shield01Icon`
 *   - `other`              → `InformationCircleIcon`
 *
 * **Icônes actions** :
 *   - `Consulter`              → `InformationCircleIcon`
 *   - `Modifier`               → `PencilEdit01Icon`
 * **Icônes `formatConfirmed`** :
 *   - Confirmé     → `CheckmarkCircle02Icon` (variant `default`)
 *   - Non confirmé → `InformationCircleIcon` (variant `outline`)
 *
 * ⚠️ **`code` — IMMUABLE (PK)** — la colonne `code` est la clé primaire
 *    de `identifier_schemes`. Le backend `UpdateIdentifierSchemeSchema`
 *    (`.strict()`) l'exclut. Toute tentative d'édition renvoie 400.
 *    **Ne PAS la rendre éditable inline.** Si un renommage est requis,
 *    c'est un DELETE + INSERT (cassant les FK `organization_identifiers`).
 *
 * ⚠️ **`countryCode` — IMMUABLE (backend)** — le backend
 *    `UpdateIdentifierSchemeSchema` l'exclut explicitement : changer le
 *    pays d'un schéma casserait la sémantique métier (identifiants déjà
 *    enregistrés sur les organisations, seed scripts). **Ne PAS la rendre
 *    éditable inline.**
 *
 * ⚠️ **`formatRegex` / `formatConfirmed` — formulaire complet** —
 *    Ces champs ne sont pas éditables depuis la table. Le formulaire
 *    complet les valide et les envoie ensemble conformément à l'invariant
 *    CHECK DB `identifier_schemes_regex_needs_confirmation` :
 *      - `formatRegex != null ⟹ formatConfirmed = true` ;
 *      - `formatConfirmed = false ⟹ formatRegex = null`.
 *
 *    Chaque modification est soumise et validée via le formulaire complet;
 *    les actions de confirmation ou d'activation ne déclenchent plus de
 *    mutation directe depuis le tableau.
 *
 * ⚠️ **Édition de format** — `formatRegex`, `formatConfirmed` et
 *    `isEnabled` sont en lecture seule dans la table; le formulaire complet
 *    valide les champs liés avant d'envoyer la mutation.
 *
 * ⚠️ **Séparation lecture/édition** — seuls `label` et `kind` sont
 *    éditables inline; le format et l'activation restent en lecture dans
 *    le tableau.
 *
 * ⚠️ **`actions` — conditionnelle** — la colonne menu n'est rendue que
 *    si `actions` est fourni ET qu'au moins un callback est défini.
 *
 * Dépend de :
 *   - **next-intl** : `useTranslations`
 *   - **zod** : `z`
 *   - **react** : `useMemo`
 *   - **@tanstack/react-table** : `ColumnDef`
 *   - **@hugeicons/core-free-icons** : `CheckmarkCircle02Icon`,
 *     `CodeIcon`, `FileValidationIcon`, `FingerprintScanIcon`,
 *     `Globe02Icon`, `IdentityCardIcon`, `InformationCircleIcon`,
 *     `PencilEdit01Icon`, `ReceiptTextIcon`, `Shield01Icon`,
 *     `Store01Icon`, `UserIcon`
 *   - **@hugeicons/react** : `HugeiconsIcon`, `IconSvgElement`
 *   - **@workspace/ui/components/badge** : `Badge`
 *   - **@/components/common/unavailable-value** : `UnavailableValue`
 *   - **@/components/tables/data-table-column-header** : `DataTableColumnHeader`
 *   - **@/components/tables/data-table-row-actions** : `DataTableRowActions`
 *   - **@/components/tables/factory** : `createAvatarWithTextColumn`,
 *     `createBadgeColumn`, `createCodeColumn`, `createEditableColumn`,
 *     `createStatusColumn`, `getTextInitials`
 *   - **@/features/reference/hooks** : `useEnabledCountries`
 *   - **./types** : `IdentifierSchemeColumnsOptions`,
 *     `IdentifierSchemeKind`, `IdentifierSchemeRow`,
 *     `IDENTIFIER_SCHEME_KINDS`
 *
 * Utilisé par :
 *   - `apps/web/features/reference/identifier-schemes/table/table.tsx`
 */

import * as React from 'react';

import {
  CheckmarkCircle02Icon,
  CodeIcon,
  FileValidationIcon,
  Globe02Icon,
  IdentityCardIcon,
  InformationCircleIcon,
  FingerprintScanIcon,
  Building03Icon,
  PencilEdit01Icon,
  ReceiptTextIcon,
  Shield01Icon,
  Store01Icon,
  UserIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { UnavailableValue } from '@/components/common/unavailable-value';
import {
  createAvatarWithTextColumn,
  createBadgeColumn,
  createCodeColumn,
  createEditableColumn,
  createStatusColumn,
  getTextInitials,
  ReferenceLink,
} from '@/components/tables/factory';
import { useEnabledCountries } from '@/features/reference/hooks';
import { Badge } from '@workspace/ui/components/badge';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import {
  IDENTIFIER_SCHEME_KINDS,
  type IdentifierSchemeColumnsOptions,
  type IdentifierSchemeKind,
  type IdentifierSchemeRow,
} from './types';
import type { CountryResponse } from '@workspace/contracts';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';

// ════════════════════════════════════════════════════════════════════════════
// MÉTADONNÉES `kind`
// ════════════════════════════════════════════════════════════════════════════

/** Icône par `kind`. */
const KIND_ICONS: Record<IdentifierSchemeKind, IconSvgElement> = {
  tax_id: ReceiptTextIcon,
  company_registry: Store01Icon,
  national_id: UserIcon,
  social_security: Shield01Icon,
  other: InformationCircleIcon,
};

/** Variant `Badge` par `kind`. */
const KIND_VARIANTS: Record<IdentifierSchemeKind, 'default' | 'secondary' | 'outline'> = {
  tax_id: 'default',
  company_registry: 'secondary',
  national_id: 'secondary',
  social_security: 'secondary',
  other: 'outline',
};

// ════════════════════════════════════════════════════════════════════════════
// HOOK PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes de la table des schémas d'identifiant.
 *
 * @param options — actions + config + variant + onUpdate.
 * @returns Tableau `ColumnDef<IdentifierSchemeRow>` prêt à consommer.
 *
 * @example Mode consultation seule (défaut)
 *   ```tsx
 *   const columns = useIdentifierSchemeColumns({
 *     actions: {
 *       onViewDetails: (s) =>
 *         router.push(
 *           overlayPath(adminPaths.referenceIdentifierSchemes, { mode: 'view', id: s.code }),
 *         ),
 *     },
 *   });
 *   ```
 *
 * @example Mode édition inline (champs indépendants)
 *   ```tsx
 *   const columns = useIdentifierSchemeColumns({
 *     variant: 'editable',
 *     onUpdateIdentifierScheme: async (s, body) =>
 *       update.mutateAsync({ code: s.code, body }),
 *     actions: {
 *       onViewDetails: …,
 *       onEdit: …,
 *       onDelete: …,
 *     },
 *   });
 *   ```
 */
export function useIdentifierSchemeColumns(
  options: IdentifierSchemeColumnsOptions = {},
): ColumnDef<IdentifierSchemeRow>[] {
  const t = useTranslations('admin.reference.identifierSchemes');
  const tTables = useTranslations('tables');
  const displayLocale = useLocale();

  const countries = useEnabledCountries();

  // ── Map code → nom pays pour le tooltip de `countryCode` ────────────
  // ⚠️ Si `countries` est pending, map vide → tooltip = code seul (dégradé).
  // ── Map code → CountryResponse (display résolu + logo) ─────────────
  // ⚠️ Si `countries` est pending, map vide → display dégradé (code seul).
  const countryByCode = React.useMemo<Record<string, CountryResponse>>(() => {
    const map: Record<string, CountryResponse> = {};
    for (const country of countries.data ?? []) {
      map[country.code] = country;
    }
    return map;
  }, [countries.data]);

  const config = options.columnConfig ?? {};
  const actions = options.actions;
  const isEditable =
    options.variant === 'editable' && options.onUpdateIdentifierScheme !== undefined;
  const update = options.onUpdateIdentifierScheme;

  const columns: ColumnDef<IdentifierSchemeRow>[] = [];

  // ─────────────────────────────────────────────────────────────────────
  // 1. label — avatar (initiales) + libellé (éditable inline)
  // ─────────────────────────────────────────────────────────────────────
  columns.push(
    createAvatarWithTextColumn<IdentifierSchemeRow>({
      accessorKey: 'label',
      title: t('table.scheme'),
      icon: IdentityCardIcon,
      getAvatarUrl: (scheme) => scheme.logoUrl ?? scheme.authority?.logoUrl ?? undefined,
      getInitials: (scheme) => getTextInitials(scheme.label),
      getPrimaryText: (scheme) => scheme.label,
      avatarShape: 'wide',
      avatarBackgroundClassName: 'bg-white',
      primaryTextEdit:
        isEditable && update
          ? {
              schema: z.string().trim().min(1).max(200),
              onSave: (scheme, label) => update(scheme, { label }),
            }
          : undefined,
      enableSorting: true,
      size: 280,
    }),
  );

  // ─────────────────────────────────────────────────────────────────────
  // 2. code — chip monospace (PK, IMMUABLE, lecture seule)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCode !== false) {
    columns.push(
      createCodeColumn<IdentifierSchemeRow, string>({
        accessorKey: 'code',
        title: t('table.code'),
        icon: FingerprintScanIcon,
        textSize: 'xs',
        getTooltip: (code, scheme) => `${code} — ${scheme.label}`,
        enableSorting: true,
        size: 130,
      }),
    );
  }

  if (config.showAuthority !== false) {
    columns.push(
      createAvatarWithTextColumn<IdentifierSchemeRow>({
        accessorKey: 'authorityId',
        title: t('table.authority'),
        icon: Building03Icon,
        getAvatarUrl: (scheme) => scheme.authority?.logoUrl ?? undefined,
        getInitials: (scheme) => getTextInitials(scheme.authority?.name ?? ''),
        getPrimaryText: (scheme) => scheme.authority?.name ?? t('values.notSpecified'),
        getPrimaryHref: (scheme) =>
          scheme.authority
            ? overlayPath(adminPaths.referenceTaxAuthorities, {
                mode: 'view',
                id: scheme.authority.id,
              })
            : undefined,
        getSecondaryText: (scheme) => scheme.authority?.code,
        avatarShape: 'wide',
        avatarBackgroundClassName: 'bg-white',
        enableSorting: false,
        size: 260,
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 3. countryCode — chip pays ou globe + "Global" (IMMUABLE, lecture)
  //    Tooltip enrichi avec le nom du pays (via `countryNameByCode`)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCountryCode !== false) {
    // ── Mode lecture seule — même rendu, non éditable ───────────
    columns.push({
      accessorKey: 'countryCode',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.country')} icon={Globe02Icon} />
      ),
      cell: ({ row }) => {
        const code = row.original.countryCode;
        const display = (
          <CountryCodeDisplay
            code={code!}
            countryByCode={countryByCode}
            displayLocale={displayLocale}
            globalLabel={t('values.global')}
          />
        );

        return code ? (
          <ReferenceLink
            href={overlayPath(adminPaths.referenceCountries, { mode: 'view', id: code })}
            className="inline-flex"
          >
            {display}
          </ReferenceLink>
        ) : (
          display
        );
      },
      enableSorting: true,
      enableHiding: true,
      size: 250,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 4. kind — badge avec icône (éditable via select)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showKind !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<IdentifierSchemeRow, IdentifierSchemeKind>({
          accessorKey: 'kind',
          title: t('table.kind'),
          icon: ReceiptTextIcon,
          editType: 'select',
          options: IDENTIFIER_SCHEME_KINDS.map((kind) => ({
            value: kind,
            label: t(`kinds.${kind}`),
          })),
          schema: z.enum(IDENTIFIER_SCHEME_KINDS),
          renderRead: (kind) => <KindBadge kind={kind} label={t(`kinds.${kind}`)} />,
          onSave: (scheme, kind) => update(scheme, { kind }),
          enableSorting: true,
          size: 190,
        }),
      );
    } else {
      columns.push(
        createBadgeColumn<IdentifierSchemeRow, IdentifierSchemeKind>({
          accessorKey: 'kind',
          title: t('table.kind'),
          icon: ReceiptTextIcon,
          getColor: (kind) => KIND_VARIANTS[kind],
          getLabel: (kind) => t(`kinds.${kind}`),
          getIcon: (kind) => KIND_ICONS[kind],
          enableSorting: true,
          size: 190,
        }),
      );
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 5. formatRegex — affichage uniquement; modifier via le formulaire complet
  // ─────────────────────────────────────────────────────────────────────
  if (config.showFormat !== false) {
    columns.push({
      accessorKey: 'formatRegex',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.formatRegex')} icon={CodeIcon} />
      ),
      cell: ({ row }) => (
        <FormatRegexCell
          value={row.original.formatRegex ?? null}
          unavailableLabel={tTables('notProvided')}
        />
      ),
      enableSorting: false,
      enableHiding: true,
      size: 240,
    });
  }

  if (config.showExampleValue !== false) {
    columns.push({
      accessorKey: 'exampleValue',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.exampleValue')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) =>
        row.original.exampleValue ? (
          <code className="break-all font-mono text-xs">{row.original.exampleValue}</code>
        ) : (
          <UnavailableValue label={tTables('notProvided')} className="text-xs" />
        ),
      enableSorting: false,
      enableHiding: true,
      size: 180,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 7. formatConfirmed — affichage uniquement; modifier via le formulaire complet
  // ─────────────────────────────────────────────────────────────────────
  if (config.showFormat !== false) {
    columns.push({
      accessorKey: 'formatConfirmed',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.formatConfirmed')}
          icon={FileValidationIcon}
        />
      ),
      cell: ({ row }) => (
        <FormatConfirmedBadge
          confirmed={row.original.formatConfirmed}
          labelConfirmed={t('values.confirmed')}
          labelUnconfirmed={t('values.unconfirmed')}
        />
      ),
      enableSorting: false,
      enableHiding: true,
      size: 160,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 8. isEnabled — affichage uniquement; modifier via le formulaire complet
  // ─────────────────────────────────────────────────────────────────────
  if (config.showEnabled !== false) {
    columns.push(
      createStatusColumn<IdentifierSchemeRow, boolean>({
        accessorKey: 'isEnabled',
        title: t('table.enabled'),
        icon: Shield01Icon,
        getStatus: (enabled) => (enabled ? 'active' : 'disabled'),
        size: 130,
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 9. actions — consulter, modifier via le formulaire complet, supprimer
  // ─────────────────────────────────────────────────────────────────────
  if (
    config.showActions !== false &&
    actions &&
    (actions.onViewDetails || actions.onEdit || actions.onDelete)
  ) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.actions')} icon={PencilEdit01Icon} />
      ),
      cell: ({ row }) => {
        const customActions = [];

        // ── Consulter ───────────────────────────────────────────────
        if (actions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewDetails,
          });
        }

        // ── Modifier ────────────────────────────────────────────────
        if (actions.onEdit) {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: actions.onEdit,
          });
        }

        return (
          <DataTableRowActions
            row={row.original}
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
// SOUS-COMPOSANTS — cellules partagées
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rendu partagé d'une regex (lecture seule ET `renderRead` en édition).
 *
 * - `null` / vide → libellé neutre localisé, fourni par l'appelant.
 * - Sinon → chip monospace tronquée, avec tooltip du texte complet.
 */
function FormatRegexCell({
  value,
  unavailableLabel,
}: {
  value: string | null;
  unavailableLabel: string;
}) {
  if (!value) {
    return <UnavailableValue label={unavailableLabel} className="text-xs" />;
  }
  return (
    <code className="text-muted-foreground max-w-55 truncate font-mono text-xs" title={value}>
      {value}
    </code>
  );
}

/**
 * Rendu partagé d'un statut `formatConfirmed` (lecture seule ET
 * `renderRead` en édition).
 *
 * - Confirmé     → badge `default` + `CheckmarkCircle02Icon`.
 * - Non confirmé → badge `outline` + `InformationCircleIcon`.
 */
function FormatConfirmedBadge({
  confirmed,
  labelConfirmed,
  labelUnconfirmed,
}: {
  confirmed: boolean;
  labelConfirmed: string;
  labelUnconfirmed: string;
}) {
  return (
    <Badge variant={confirmed ? 'default' : 'outline'} className="h-5 w-fit gap-1 px-2 text-[10px]">
      <HugeiconsIcon
        icon={confirmed ? CheckmarkCircle02Icon : InformationCircleIcon}
        className="size-3 shrink-0"
        aria-hidden
      />
      <span className="truncate">{confirmed ? labelConfirmed : labelUnconfirmed}</span>
    </Badge>
  );
}

/**
 * Badge coloré + icône pour `kind`.
 *
 * Extrait pour garantir un rendu identique en lecture seule
 * (`createBadgeColumn`) et en édition (`createEditableColumn`).
 */
function KindBadge({ kind, label }: { kind: IdentifierSchemeKind; label: string }) {
  return (
    <Badge variant={KIND_VARIANTS[kind]}>
      <span className="inline-flex items-center gap-1">
        <HugeiconsIcon icon={KIND_ICONS[kind]} className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </span>
    </Badge>
  );
}
