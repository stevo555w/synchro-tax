'use client';

/**
 * Rôle : **définition des colonnes du référentiel des langues**.
 *
 * Le code ISO reste un identifiant immuable et utilise le chip
 * monospace partagé. Le nom garde son avatar/logo et son éditeur
 * dédié; si le logo manque, l’avatar affiche une icône neutre de la
 * langue, comme la colonne de locale des utilisateurs. Les indicateurs
 * RTL et d’activation conservent leurs badges en lecture et passent à un
 * switch isolé en édition. Les colonnes de code et d’actions ne deviennent
 * pas éditables : le code est un
 * identifiant immuable et les opérations complètes appartiennent au menu
 * ou au formulaire de la page.
 *
 * La validation des cellules inline est locale (nom non vide, 100
 * caractères maximum; booléens stricts pour les switches). La page
 * transmet `onUpdateLocale`, qui se charge de la mutation et de la
 * remontée des erreurs. Sans cette callback, les colonnes utilisent leur
 * rendu en lecture seule.
 *
 * Dépend de :
 *   - `@/components/common/status-badge`
 *   - `@/components/tables/data-table-row-actions`
 *   - `@/components/tables/factory`
 *   - `@workspace/ui/components/badge`
 *   - `next-intl` (`admin.reference.locales.*`)
 *   - `zod` (validation des éditeurs inline)
 *   - `./types`
 *
 * Utilisé par :
 *   - `./table.tsx`
 *
 * Clés i18n consommées : `table.*`, `actions.*`, `values.*`.
 *
 * Ressources DB touchées : `locales` uniquement via `onUpdateLocale`;
 * ce module ne déclenche pas directement de requête.
 * Migrations d'origine : `0004_reference_data`.
 */

import {
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  LanguageCircleIcon,
  PencilEdit01Icon,
  TextFontIcon,
  ToggleOffIcon,
  ToggleOnIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import { StatusBadge } from '@/components/common/status-badge';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createAvatarWithTextColumn,
  createCodeColumn,
  createEditableColumn,
  createStatusColumn,
  getLocalePresentation,
  getTextInitials,
} from '@/components/tables/factory';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { Badge } from '@workspace/ui/components/badge';

import type { LocaleColumnsOptions, LocaleRow } from './types';

/**
 * Construit les colonnes affichables et modifiables du référentiel
 * des langues. Les colonnes désactivées par la configuration sont
 * omises; les actions sont omises si aucun callback n’est fourni.
 *
 * @param options Callbacks de ligne, variante simple/éditable et choix
 *   explicites de visibilité des colonnes.
 * @returns Définitions TanStack, ordonnées code, nom, direction, statut,
 *   puis actions selon les colonnes activées.
 */
export function useLocaleColumns(options: LocaleColumnsOptions = {}): ColumnDef<LocaleRow>[] {
  const t = useTranslations('admin.reference.locales');
  const displayLocale = useLocale();
  const actions = options.actions;
  const config = options.columnConfig ?? {};
  const update = options.onUpdateLocale;
  const editable = options.variant === 'editable' && update !== undefined;
  const columns: ColumnDef<LocaleRow>[] = [];

  if (config.showCode !== false) {
    columns.push(
      createCodeColumn<LocaleRow, string>({
        accessorKey: 'code',
        title: t('table.code'),
        icon: TextFontIcon,
        textSize: 'md',
        getTooltip: (code, locale) => `${code} — ${locale.name}`,
        size: 100,
      }),
    );
  }

  if (config.showName !== false) {
    columns.push(
      createAvatarWithTextColumn<LocaleRow>({
        accessorKey: 'name',
        title: t('table.name'),
        icon: LanguageCircleIcon,
        getAvatarUrl: (locale) => locale.logoUrl ?? undefined,
        getInitials: (locale) =>
          getLocalePresentation(locale.code, displayLocale).flag ??
          getTextInitials(locale.name, locale.code.toUpperCase()),
        getPrimaryText: (locale) => locale.name,
        primaryTextEdit:
          editable && update
            ? {
                schema: z.string().trim().min(1).max(100),
                onSave: (locale, name) => update(locale, { name }),
              }
            : undefined,
        getSecondaryText: (locale) => locale.code,
        avatarSize: 'sm',
        enableSorting: true,
        size: 260,
      }),
    );
  }

  if (config.showDirection !== false) {
    if (editable && update) {
      columns.push(
        createEditableColumn<LocaleRow, boolean>({
          accessorKey: 'isRtl',
          title: t('table.direction'),
          icon: InformationCircleIcon,
          editType: 'switch',
          schema: z.boolean(),
          renderRead: (isRtl) => (
            <Badge variant={isRtl ? 'secondary' : 'outline'}>
              {isRtl ? t('values.rtl') : t('values.ltr')}
            </Badge>
          ),
          onSave: (locale, isRtl) => update(locale, { isRtl }),
          size: 140,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'isRtl',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('table.direction')}
            icon={InformationCircleIcon}
          />
        ),
        cell: ({ row }) => (
          <Badge variant={row.original.isRtl ? 'secondary' : 'outline'}>
            {row.original.isRtl ? t('values.rtl') : t('values.ltr')}
          </Badge>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 140,
      });
    }
  }

  if (config.showEnabled !== false) {
    if (editable && update) {
      columns.push(
        createEditableColumn<LocaleRow, boolean>({
          accessorKey: 'isEnabled',
          title: t('table.enabled'),
          icon: CheckmarkCircle02Icon,
          editType: 'switch',
          schema: z.boolean(),
          renderRead: (isEnabled) => <StatusBadge status={isEnabled ? 'active' : 'disabled'} />,
          onSave: (locale, isEnabled) => update(locale, { isEnabled }),
          size: 140,
        }),
      );
    } else {
      columns.push(
        createStatusColumn<LocaleRow, boolean>({
          accessorKey: 'isEnabled',
          title: t('table.enabled'),
          icon: CheckmarkCircle02Icon,
          getStatus: (isEnabled) => (isEnabled ? 'active' : 'disabled'),
          size: 140,
        }),
      );
    }
  }

  if (
    config.showActions !== false &&
    actions &&
    (actions.onViewDetails || actions.onEdit || actions.onSetEnabled || actions.onDelete)
  ) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.actions')} icon={PencilEdit01Icon} />
      ),
      cell: ({ row }) => {
        const locale = row.original;
        const customActions = [];

        if (actions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewDetails,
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
          customActions.push({
            label: locale.isEnabled ? t('actions.disable') : t('actions.enable'),
            icon: (
              <HugeiconsIcon
                icon={locale.isEnabled ? ToggleOffIcon : ToggleOnIcon}
                className="size-4"
                aria-hidden
              />
            ),
            onClick: (selected: LocaleRow) => actions.onSetEnabled?.(selected, !selected.isEnabled),
          });
        }

        return (
          <DataTableRowActions
            row={locale}
            actions={{ customActions, onDelete: actions.onDelete }}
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
