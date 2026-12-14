/**
 * @module tables/factory/column-factory
 * @description **Usine à colonnes** TanStack Table — produit des
 * `ColumnDef<TData>` prêtes à composer en tableau :
 *
 *   - `createEditableColumn`   — éditable inline (input, select…) avec
 *     rendu lecture séparé (`renderRead` / `format`).
 *   - `createBadgeColumn`      — badge unique en lecture seule.
 *   - `createBadgeListColumn`  — liste de badges en lecture seule.
 *   - `createStatusColumn`     — statut sémantique via `<StatusBadge>`.
 *   - `createAvatarColumn`     — avatar seul.
 *   - `createAvatarWithTextColumn` — avatar + nom + rôle + badge.
 *
 * ⚠️ **Signature de retour unifiée** — TOUTES les factories retournent
 *    `ColumnDef<TData>` (i.e., `ColumnDef<TData, unknown>`). C'est ce
 *    qui permet de composer directement :
 *
 *    ```typescript
 *    const columns: ColumnDef<Country>[] = [
 *      createBadgeColumn<Country, boolean>({...}),
 *      createEditableColumn<Country, string>({...}),
 *    ];
 *    ```
 *
 *    Sans ce cast terminal, TypeScript infère `ColumnDef<TData, TValue>`
 *    (ex. `ColumnDef<Country, boolean>`) qui n'est PAS assignable à
 *    `ColumnDef<Country, unknown>` — d'où les erreurs TS2345
 *    `Argument of type 'ColumnDef<T, string>' is not assignable to
 *    parameter of type 'ColumnDef<T>'`.
 *
 *    Alternative refusée : changer `ColumnDef<TData>[]` en
 *    `ColumnDef<TData, unknown>[]` côté appelant — dupliquerait
 *    l'effort à chaque fichier columns.tsx de chaque module.
 *
 * ⚠️ **`createEditableColumn` — lecture ≠ édition** — la config
 *    expose deux renderers **indépendants** :
 *      - `renderRead` (recommandé) ou `format` (legacy) → lecture ;
 *      - `editType` → édition.
 *    Le badge / l'icône / le statut stylisé n'apparaît JAMAIS en
 *    mode édition : l'utilisateur voit uniquement l'input. Voir
 *    `editable-cell.tsx` pour la logique exacte.
 *
 * ⚠️ **Icônes dans les badges** — `BadgeColumnConfig.getIcon` et
 *    `BadgeListItem.icon` sont rendus **avant** le label, taille
 *    `size-3`, `aria-hidden="true"`. Signal visuel immédiat sans
 *    surcharger le texte.
 *
 * Dépend de :
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `@hugeicons/core-free-icons` (`Camera01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *   - `@workspace/ui/components/avatar` (`Avatar`, `AvatarFallback`,
 *     `AvatarImage`)
 *   - `@workspace/ui/components/skeleton` (`Skeleton`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@workspace/contracts` (`LocaleResponse`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@/lib/constants/config` (`LOCALES`)
 *   - `../data-table-column-header` (`DataTableColumnHeader`)
 *   - `./editable-cell` (`EditableCell`)
 *   - `./types` (toutes les configs)
 *
 * Utilisé par :
 *   - `features/reference/_/table/columns.tsx` (toutes les colonnes
 *     admin des référentiels)
 *   - `features/auth/users/table/columns.tsx`
 *   - `features/auth/sessions/table/columns.tsx`
 *   - `features/marketplace/_/table/columns.tsx`
 */

'use client';

import * as React from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Camera01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';
import type { LocaleResponse } from '@workspace/contracts';

import { StatusBadge } from '@/components/common/status-badge';
import { ResolvedLogo } from '@/components/common/resolved-logo';
import { LOCALES } from '@/lib/constants/config';
import { DataTableColumnHeader } from '../data-table-column-header';
import { EditableCell } from './editable-cell';
import { ReferenceLink } from './reference-link';
import type {
  AvatarColumnConfig,
  AvatarWithTextColumnConfig,
  BadgeColumnConfig,
  BadgeListColumnConfig,
  BadgeListItem,
  CodeColumnConfig,
  EditableColumnConfig,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rend un contenu de badge (label + icône optionnelle) avec un
 * espacement cohérent.
 *
 * @internal
 */
function BadgeContent({
  icon,
  label,
}: {
  icon?: IconSvgElement;
  label: React.ReactNode;
}): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-1">
      {icon && <HugeiconsIcon icon={icon} className="size-3 shrink-0" aria-hidden="true" />}
      <span className="truncate">{label}</span>
    </span>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// createEditableColumn
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une colonne éditable inline.
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur de la colonne (utilisé
 *                    uniquement par les callbacks de la config, le
 *                    retour est `ColumnDef<TData>`).
 *
 * @param config — config complète (voir `EditableColumnConfig`).
 * @returns `ColumnDef<TData>` prête à être utilisée dans un tableau.
 *
 * @example Édition texte simple
 *   ```tsx
 *   createEditableColumn<User, string>({
 *     accessorKey: 'email',
 *     title: t('columns.email'),
 *     editType: 'email',
 *     schema: z.string().email(),
 *     onSave: (row, value) => updateUser(row.id, { email: value }),
 *   })
 *   ```
 *
 * @example Édition booléenne avec badge CEMAC en lecture
 *   ```tsx
 *   createEditableColumn<Country, boolean>({
 *     accessorKey: 'isCemac',
 *     title: t('columns.isCemac'),
 *     editType: 'checkbox',
 *     onSave: (row, value) => updateCountry(row.code, { isCemac: value }),
 *     renderRead: (isCemac) =>
 *       isCemac
 *         ? <Badge variant="default">CEMAC</Badge>
 *         : <Badge variant="outline">—</Badge>,
 *   })
 *   // Read : badge CEMAC  |  Edit : checkbox  |  Pas de mélange
 *   ```
 */
export function createEditableColumn<TData, TValue = unknown>(
  config: EditableColumnConfig<TData, TValue>,
): ColumnDef<TData> {
  const {
    accessorKey,
    title,
    icon,
    editType,
    options = [],
    schema,
    validate,
    onSave,
    format,
    renderRead,
    placeholder,
    readOnly = false,
    isReadOnly,
    enableSorting = true,
    enableHiding = true,
    size,
    cellClassName,
    min,
    max,
    step,
    unit,
  } = config;

  const def: ColumnDef<TData> = {
    accessorKey: accessorKey as string,
    meta: { skeletonKind: 'avatar' },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
    cell: (context) => {
      const value = context.getValue() as TValue;
      return (
        <EditableCell
          value={value}
          row={context.row.original}
          editType={editType}
          options={options}
          schema={schema}
          validate={validate}
          onSave={onSave}
          format={format}
          renderRead={renderRead}
          placeholder={placeholder}
          readOnly={readOnly || isReadOnly?.(context.row.original) === true}
          cellClassName={cellClassName}
          min={min}
          max={max}
          step={step}
          unit={unit}
        />
      );
    },
    enableSorting,
    enableHiding,
    size,
  };

  return def;
}

// ════════════════════════════════════════════════════════════════════════════
// createBadgeColumn
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une colonne lecture seule rendant UN badge par ligne.
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur de la colonne.
 *
 * @param config — voir `BadgeColumnConfig`.
 * @returns `ColumnDef<TData>`.
 *
 * @example Badge simple
 *   ```tsx
 *   createBadgeColumn<User, string>({
 *     accessorKey: 'status',
 *     title: t('columns.status'),
 *     getColor: (status) => status === 'active' ? 'default' : 'secondary',
 *     getLabel: (status) => t(`statuses.${status}`),
 *   })
 *   ```
 *
 * @example Badge avec icône
 *   ```tsx
 *   createBadgeColumn<Country, boolean>({
 *     accessorKey: 'isCemac',
 *     title: t('columns.isCemac'),
 *     getColor: (value) => value ? 'default' : 'outline',
 *     getLabel: (value) => value ? 'CEMAC' : '—',
 *     getIcon: (value) => value ? CheckmarkCircle02Icon : undefined,
 *   })
 *   ```
 */
export function createBadgeColumn<TData, TValue = unknown>(
  config: BadgeColumnConfig<TData, TValue>,
): ColumnDef<TData> {
  const {
    accessorKey,
    title,
    icon,
    getColor,
    getLabel,
    getIcon,
    enableSorting = true,
    enableHiding = true,
    size,
  } = config;

  const def: ColumnDef<TData> = {
    accessorKey: accessorKey as string,
    meta: { skeletonKind: 'badge' },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
    cell: ({ row }) => {
      const value = row.getValue(accessorKey as string) as TValue;
      const color = getColor(value);
      const label = getLabel(value);
      const badgeIcon = getIcon?.(value);
      return (
        <Badge variant={color}>
          <BadgeContent icon={badgeIcon} label={label} />
        </Badge>
      );
    },
    enableSorting,
    enableHiding,
    size,
  };

  return def;
}

// ════════════════════════════════════════════════════════════════════════════
// createStatusColumn
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une colonne de statut sémantique (via `<StatusBadge>`).
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur de la colonne.
 *
 * @param config — accesseur, titre, dérivation du statut, entité.
 * @returns `ColumnDef<TData>`.
 *
 * @example
 *   ```tsx
 *   createStatusColumn<Organization, string>({
 *     accessorKey: 'verificationStatus',
 *     title: t('columns.verificationStatus'),
 *     getStatus: (value) => value,
 *     entity: 'organization_verification',
 *   })
 *   ```
 */
export function createStatusColumn<TData, TValue = unknown>(config: {
  accessorKey: keyof TData & string;
  title: string;
  icon?: IconSvgElement;
  getStatus: (value: TValue, row: TData) => string;
  entity?: string;
  enableSorting?: boolean;
  enableHiding?: boolean;
  size?: number;
}): ColumnDef<TData> {
  const {
    accessorKey,
    title,
    icon,
    getStatus,
    entity,
    enableSorting = true,
    enableHiding = true,
    size,
  } = config;

  const def: ColumnDef<TData> = {
    accessorKey: accessorKey as string,
    meta: { skeletonKind: 'badge' },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
    cell: ({ row }) => (
      <StatusBadge
        status={getStatus(row.getValue(accessorKey as string) as TValue, row.original)}
        entity={entity}
      />
    ),
    enableSorting,
    enableHiding,
    size,
  };

  return def;
}

// ════════════════════════════════════════════════════════════════════════════
// createBadgeListColumn
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une colonne lecture seule rendant N badges (relations 0..N).
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur (ex. tableau de rôles).
 *
 * @param config — voir `BadgeListColumnConfig`.
 * @returns `ColumnDef<TData>`.
 *
 * @example Rôles multiples avec icônes
 *   ```tsx
 *   createBadgeListColumn<User, UserRole[]>({
 *     accessorKey: 'roles',
 *     title: t('columns.roles'),
 *     getBadges: (roles) => roles.map((role) => ({
 *       label: t(`roles.${role.code}`),
 *       variant: role.code === 'admin' ? 'destructive' : 'secondary',
 *       icon: role.code === 'admin' ? Shield01Icon : undefined,
 *     })),
 *   })
 *   ```
 */
export function createBadgeListColumn<TData, TValue = unknown>(
  config: BadgeListColumnConfig<TData, TValue>,
): ColumnDef<TData> {
  const {
    accessorKey,
    title,
    icon,
    getBadges,
    enableSorting = true,
    enableHiding = true,
    size,
    cellClassName,
  } = config;

  const def: ColumnDef<TData> = {
    accessorKey: accessorKey as string,
    meta: { skeletonKind: 'badgeList' },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
    cell: ({ row }) => {
      const badges: readonly BadgeListItem[] = getBadges(
        row.getValue(accessorKey as string) as TValue,
        row.original,
      );
      return (
        <div className={cn('flex flex-wrap items-center gap-1.5', cellClassName)}>
          {badges.map(({ label, variant = 'secondary', icon: badgeIcon, className }, index) => (
            <Badge key={`${label}-${index}`} variant={variant} className={className}>
              <BadgeContent icon={badgeIcon} label={label} />
            </Badge>
          ))}
        </div>
      );
    },
    enableSorting,
    enableHiding,
    size,
  };

  return def;
}

/**
 * Crée une colonne lecture seule rendant un **chip monospace** pour
 * un code/identifiant (`XAF`, `CM`, `Europe/Paris`, `uuid`…).
 *
 * **Différence avec `createBadgeColumn`** :
 *   - `createBadgeColumn` → `<Badge>` (couleur sémantique : default,
 *     secondary, destructive…) ;
 *   - `createCodeColumn` → `<code>` (chip neutre `bg-muted`, monospace).
 *
 * ⚠️ **Pas de variante de couleur** — un code est un identifiant, pas
 *    un statut. Forcer une couleur sémantique (ex. `XAF` en vert)
 *    serait trompeur. Le chip reste neutre, seul le tri et la
 *    recherche distinguent les codes.
 *
 * ⚠️ **`textSize` — trois paliers** — voir `CodeColumnConfig.textSize`
 *    pour les valeurs et cas d'usage.
 *
 * **`wrapText`** — conserve les UUID et codes longs intégralement visibles
 * sur plusieurs lignes; par défaut, le contenu reste tronqué sur une ligne.
 *
 * @template TData — type des lignes.
 * @template TValue — type de la valeur (par défaut `string`).
 *
 * @param config — voir `CodeColumnConfig`.
 * @returns `ColumnDef<TData>`.
 *
 * @example Code devise en tête de ligne
 *   ```tsx
 *   createCodeColumn<CurrencyRow, string>({
 *     accessorKey: 'code',
 *     title: t('table.code'),
 *     textSize: 'md',
 *     getTooltip: (code, currency) => `${code} — ${currency.name}`,
 *     size: 100,
 *   })
 *   // Read : [XAF]  (chip monospace neutre, taille md)
 *   ```
 *
 * @example Code pays inline
 *   ```tsx
 *   createCodeColumn<CountryRow, string>({
 *     accessorKey: 'code',
 *     title: t('table.code'),
 *     textSize: 'xs',
 *     wrapText: true,
 *     size: 90,
 *   })
 *   ```
 */
export function createCodeColumn<TData, TValue = string>(
  config: CodeColumnConfig<TData, TValue>,
): ColumnDef<TData> {
  const {
    accessorKey,
    title,
    icon,
    textSize = 'xs',
    wrapText = false,
    getTooltip,
    getHref,
    enableSorting = true,
    enableHiding = true,
    size,
  } = config;

  const sizeClass =
    textSize === 'md'
      ? 'text-base font-semibold px-2.5 py-1.5'
      : textSize === 'sm'
        ? 'text-sm px-2 py-1'
        : 'text-xs px-1.5 py-0.5';

  const def: ColumnDef<TData> = {
    accessorKey: accessorKey as string,
    meta: { skeletonKind: 'code' },
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
    cell: ({ row }) => {
      const value = row.getValue(accessorKey as string) as TValue;
      const tooltip = getTooltip?.(value, row.original);
      const href = getHref?.(value, row.original);
      const code = (
        <code
          className={cn(
            'bg-muted text-foreground inline-block max-w-full rounded font-mono',
            wrapText ? 'whitespace-normal break-all' : 'truncate',
            sizeClass,
            href && 'group-hover:underline group-focus-visible:underline',
          )}
          title={tooltip}
        >
          {String(value)}
        </code>
      );
      return href ? (
        <ReferenceLink href={href} className="group inline-block max-w-full">
          {code}
        </ReferenceLink>
      ) : (
        code
      );
    },
    enableSorting,
    enableHiding,
    size,
  };

  return def;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS — initiales et locale
// ════════════════════════════════════════════════════════════════════════════

/**
 * Produit 1-2 initiales à partir d'un libellé, en ignorant les articles
 * élidés français (« d' », « l' »).
 *
 * @param value    — nom complet ou libellé.
 * @param fallback — initiales de repli (défaut `'U'`).
 * @returns Une ou deux initiales en majuscules.
 */
export function getTextInitials(value: string, fallback = 'U'): string {
  const words = value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/^(?:d|l)['']/i, ''));

  return (
    words
      .slice(0, 2)
      .map((word) => Array.from(word)[0]?.toLocaleUpperCase())
      .join('') || fallback
  );
}

/**
 * Résout le label et le drapeau d'une locale sans exposer le code
 * technique.
 *
 * @param code          — code ISO 639.
 * @param displayLocale — locale d'interface pour `Intl.DisplayNames`.
 * @param locales       — liste des locales disponibles (fallback).
 * @returns `{ label, flag? }`.
 */
export function getLocalePresentation(
  code: string,
  displayLocale: string,
  locales: readonly Pick<LocaleResponse, 'code' | 'name'>[] = [],
): { label: string; flag?: string } {
  const locale = locales.find((item) => item.code === code);
  const configuredLocale = Object.entries(LOCALES).find(([localeCode]) => localeCode === code)?.[1];
  const localizedName = configuredLocale
    ? new Intl.DisplayNames([displayLocale], { type: 'language' }).of(code)
    : undefined;

  return {
    label:
      localizedName && localizedName.toLowerCase() !== code.toLowerCase()
        ? localizedName
        : (locale?.name ?? configuredLocale?.nativeLabel ?? '—'),
    flag: configuredLocale?.flag,
  };
}

/**
 * Composant compact affichant une locale (drapeau + nom).
 */
export function LocaleLabel({
  code,
  displayLocale,
  locales,
}: {
  code: string;
  displayLocale: string;
  locales?: readonly Pick<LocaleResponse, 'code' | 'name'>[];
}): React.JSX.Element {
  const presentation = getLocalePresentation(code, displayLocale, locales);

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {presentation.flag && (
        <span className="shrink-0 text-base leading-none" aria-hidden="true">
          {presentation.flag}
        </span>
      )}
      <span className="truncate">{presentation.label}</span>
    </span>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// createAvatarColumn
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une colonne avatar en lecture seule.
 *
 * @template TData — type des lignes.
 * @param config — voir `AvatarColumnConfig`.
 * @returns `ColumnDef<TData>`.
 */
export function createAvatarColumn<TData>(config: AvatarColumnConfig<TData>): ColumnDef<TData> {
  const {
    accessorKey,
    title,
    icon,
    getInitials,
    getAvatarUrl,
    enableSorting = false,
    enableHiding = true,
    size = 40,
  } = config;

  const def: ColumnDef<TData> = {
    accessorKey: accessorKey as string,
    meta: { skeletonKind: 'avatarText' },
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={title} icon={icon ?? Camera01Icon} />
    ),
    cell: ({ row }) => {
      const avatarUrl = getAvatarUrl
        ? getAvatarUrl(row.original)
        : (row.getValue(accessorKey as string) as string | undefined);
      const initials = getInitials(row.original);
      return (
        <ResolvedLogo
          src={avatarUrl}
          alt=""
          className="size-8"
          fallback={<span className="text-xs font-semibold">{initials}</span>}
        />
      );
    },
    enableSorting,
    enableHiding,
    size,
  };

  return def;
}

// ════════════════════════════════════════════════════════════════════════════
// createAvatarWithTextColumn
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une colonne avatar + texte primaire + texte secondaire + badge.
 *
 * @template TData — type des lignes.
 * @param config — voir `AvatarWithTextColumnConfig`.
 * @returns `ColumnDef<TData>`.
 */
export function createAvatarWithTextColumn<TData>(
  config: AvatarWithTextColumnConfig<TData>,
): ColumnDef<TData> {
  const {
    accessorKey,
    title,
    icon,
    getAvatarUrl,
    getInitials,
    getPrimaryText,
    getPrimaryHref,
    primaryTextEdit,
    getSecondaryText,
    secondaryTextEdit,
    getSecondaryContent,
    getBadge,
    avatarSize = 'md',
    avatarShape = 'circle',
    avatarFit = 'contain',
    avatarBackgroundClassName,
    wrapText = false,
    enableSorting = true,
    enableHiding = true,
    size,
    cellClassName,
  } = config;

  const avatarClass =
    avatarShape === 'wide' ? 'h-8 max-w-24' : avatarSize === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  const fallbackClass = avatarSize === 'sm' ? 'text-[10px]' : 'text-xs';
  const primaryTextClassName = wrapText
    ? 'whitespace-normal wrap-break-word text-sm font-medium leading-tight'
    : 'truncate text-sm font-medium leading-tight';

  const def: ColumnDef<TData> = {
    accessorKey: accessorKey as string,
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
    cell: function AvatarCell({ row }) {
      const avatarUrl = getAvatarUrl(row.original);
      const primaryText = getPrimaryText(row.original);
      const secondaryText = getSecondaryText?.(row.original);
      const secondaryContent = getSecondaryContent?.(row.original);
      const badge = getBadge?.(row.original);
      const initials = row.original ? getInitials(row.original) : null;
      const primaryHref = getPrimaryHref?.(row.original);

      return (
        <div className={cn('flex min-w-0 items-center gap-2.5', cellClassName)}>
          <ResolvedLogo
            src={avatarUrl}
            alt={primaryText}
            className={cn(avatarClass, 'shrink-0', avatarBackgroundClassName)}
            layout={avatarShape === 'wide' ? 'intrinsic' : 'box'}
            fit={avatarFit}
            imageClassName={avatarShape === 'circle' ? 'rounded-full' : 'rounded-sm'}
            fallbackClassName={
              avatarShape === 'circle'
                ? 'rounded-full bg-primary/10 text-primary'
                : avatarShape === 'wide'
                  ? 'rounded-sm bg-primary/10 text-primary'
                  : 'rounded-none bg-transparent text-muted-foreground'
            }
            fallback={
              <span className={cn('font-semibold', fallbackClass)}>
                {initials && initials.trim().length > 0 ? initials.trim().toUpperCase() : 'U'}
              </span>
            }
          />

          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex min-w-0 items-center gap-1.5">
              {primaryTextEdit ? (
                <EditableCell
                  value={primaryText}
                  row={row.original}
                  editType="text"
                  schema={primaryTextEdit.schema}
                  validate={primaryTextEdit.validate}
                  onSave={primaryTextEdit.onSave}
                  readOnly={primaryTextEdit.isReadOnly?.(row.original)}
                  cellClassName={cn('min-w-0', primaryTextClassName)}
                />
              ) : primaryHref ? (
                <ReferenceLink href={primaryHref} className={cn('min-w-0', primaryTextClassName)}>
                  {primaryText}
                </ReferenceLink>
              ) : (
                <span className={primaryTextClassName}>{primaryText}</span>
              )}
              {badge && (
                <Badge
                  variant="outline"
                  className={cn(
                    'h-4 shrink-0 whitespace-nowrap border-0 px-1.5 py-0 text-[10px]',
                    badge.colorClass ?? 'bg-muted text-muted-foreground',
                  )}
                >
                  {badge.label}
                </Badge>
              )}
            </div>

            {secondaryContent ? (
              <div className="text-muted-foreground min-w-0 text-xs leading-tight">
                {secondaryContent}
              </div>
            ) : (
              secondaryText &&
              (secondaryTextEdit ? (
                <EditableCell
                  value={secondaryText}
                  row={row.original}
                  editType="text"
                  schema={secondaryTextEdit.schema}
                  validate={secondaryTextEdit.validate}
                  onSave={secondaryTextEdit.onSave}
                  readOnly={secondaryTextEdit.isReadOnly?.(row.original)}
                  cellClassName="text-muted-foreground min-w-0 truncate text-xs leading-tight"
                />
              ) : (
                <span className="text-muted-foreground truncate text-xs leading-tight">
                  {secondaryText}
                </span>
              ))
            )}
          </div>
        </div>
      );
    },
    enableSorting,
    enableHiding,
    size,
  };

  return def;
}
