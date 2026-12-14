'use client';

/**
 * Rôle : Construit les colonnes simples ou éditables de la table des utilisateurs plateforme.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`UserResponse`)
 *   - `@/components/common/date-display` (dates localisées)
 *   - `@/components/common/status-badge` (statut centralisé et traduit)
 *   - `@/components/tables/data-table-row-actions` (actions de ligne)
 *   - `@/components/tables/factory/column-factory` (édition inline validée)
 *   - `@/lib/state/status-tones` via `StatusBadge` (ton et libellé de statut)
 *   - `next-intl` (libellés et locale)
 *
 * Ressources DB touchées : users
 *
 * À respecter :
 *   - Les dates utilisent `DateDisplay` et les statuts `StatusBadge`.
 *   - Le tri est local à la page d'utilisateurs actuellement chargée.
 *   - Seuls `fullName` et `locale` sont éditables selon `UpdateUserRequest`.
 *   - Les comptes anonymisés ne peuvent pas être modifiés inline.
 *
 * Migrations d'origine : 0002_identity
 *
 * L'API liste les comptes par curseur opaque sans paramètre de tri. Les
 * colonnes proposent donc uniquement le tri TanStack des lignes chargées;
 * le tri ne prétend pas réordonner les autres pages serveur.
 */

import {
  Calendar03Icon,
  Call02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  FileValidationIcon,
  FingerprintScanIcon,
  InformationCircleIcon,
  Key01Icon,
  LaptopIcon,
  LanguageCircleIcon,
  Mail01Icon,
  PencilEdit01Icon,
  Shield01Icon,
  TextFontIcon,
  UserMultiple02Icon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import { DateDisplay } from '@/components/common/date-display';
import { StatusBadge } from '@/components/common/status-badge';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createAvatarWithTextColumn,
  createBadgeColumn,
  createBadgeListColumn,
  createEditableColumn,
  createStatusColumn,
  getLocalePresentation,
} from '@/components/tables/factory/column-factory';
import type { Locale } from '@/i18n/routing';
import { routing } from '@/i18n/routing';
import { getAccessRolePresentation } from '@/features/organizations/roles/role-presentation';
import type {
  PlatformUser,
  PlatformUserColumnsOptions,
  PlatformUserColumnConfig,
  PlatformUserRowActions,
} from './types';

/**
 * Produit les colonnes disponibles pour la table d'administration des comptes
 * plateforme.
 *
 * Toutes les dates sont rendues par `DateDisplay`, et le statut du compte par
 * `StatusBadge`. Les colonnes sont non triables localement : le contrat
 * d'OpenAPI ne propose pas de tri distant et les lignes ne constituent qu'une
 * seule page de curseur.
 *
 * @param options Actions de ligne et configuration d'inclusion des colonnes.
 * @returns Colonnes TanStack typées avec le DTO `UserResponse`.
 *
 * @example
 * ```tsx
 * const columns = usePlatformUserColumns({
 *   actions: {
 *     onViewDetails: (user) => openUser(user.id),
 *     onChangeStatus: (user) => openStatusDialog(user),
 *     onAnonymize: (user) => openAnonymizationDialog(user),
 *   },
 * });
 *
 * const editableColumns = usePlatformUserColumns({
 *   variant: 'editable',
 *   onUpdateUser: async (user, updates) => {
 *     await platformUsersApi.update(user.id, updates);
 *   },
 * });
 * ```
 */
export function usePlatformUserColumns(
  options: PlatformUserColumnsOptions = { variant: 'simple' },
): ColumnDef<PlatformUser>[] {
  const t = useTranslations('auth.platformUsers.table');
  const locale = useLocale() as Locale;
  const roleLabels = {
    platform_admin: t('roles.platform_admin'),
    rules_validator: t('roles.rules_validator'),
    support_agent: t('roles.support_agent'),
  } satisfies Record<PlatformUser['platformRoles'][number], string>;
  const { columnConfig = {} } = options;
  const actions = options.actions;
  const isEditable = options.variant === 'editable';

  const columns: ColumnDef<PlatformUser>[] = [];
  const addColumn = <TKey extends keyof PlatformUser>(
    key: TKey,
    title: string,
    icon: IconSvgElement,
    cell: (user: PlatformUser) => React.ReactNode,
    size?: number,
  ) => {
    columns.push({
      accessorKey: key,
      header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
      cell: ({ row }) => cell(row.original),
      enableSorting: true,
      enableHiding: true,
      size,
    });
  };

  if (columnConfig.showId !== false) {
    addColumn(
      'id',
      t('columns.id'),
      FingerprintScanIcon,
      (user) => (
        <span className="break-all font-mono text-xs" title={user.id}>
          {user.id}
        </span>
      ),
      240,
    );
  }

  if (columnConfig.showFullName !== false) {
    if (isEditable && options.onUpdateUser) {
      columns.push(
        createEditableColumn<PlatformUser, string>({
          accessorKey: 'fullName',
          title: t('columns.fullName'),
          icon: TextFontIcon,
          editType: 'text',
          schema: z
            .string()
            .trim()
            .min(2, t('validation.fullNameMin'))
            .max(200, t('validation.fullNameMax')),
          validate: (value) => {
            const length = value.trim().length;
            if (length < 2) return t('validation.fullNameMin');
            if (length > 200) return t('validation.fullNameMax');
            return null;
          },
          onSave: (user, fullName) => options.onUpdateUser(user, { fullName }),
          isReadOnly: (user) => user.status === 'anonymized',
          enableSorting: true,
          size: 200,
        }),
      );
    } else {
      columns.push(
        createAvatarWithTextColumn<PlatformUser>({
          accessorKey: 'fullName',
          title: t('columns.fullName'),
          icon: UserMultiple02Icon,
          getAvatarUrl: (user) => user.avatarUrl ?? undefined,
          avatarFit: 'cover',
          getInitials: getUserInitials,
          getPrimaryText: (user) => user.fullName,
          getSecondaryContent: (user) =>
            user.email
              ? renderContactCell({
                  kind: 'email',
                  value: user.email,
                  notAvailableLabel: t('values.notAvailable'),
                })
              : undefined,
          enableSorting: true,
          size: 250,
        }),
      );
    }
  }

  if (columnConfig.showEmail !== false) {
    addColumn(
      'email',
      t('columns.email'),
      Mail01Icon,
      (user) =>
        renderContactCell({
          kind: 'email',
          value: user.email,
          notAvailableLabel: t('values.notAvailable'),
        }),
      260,
    );
  }

  if (columnConfig.showEmailVerifiedAt !== false) {
    addColumn(
      'emailVerifiedAt',
      t('columns.emailVerifiedAt'),
      CheckmarkCircle02Icon,
      (user) =>
        user.emailVerifiedAt ? (
          <div className="flex items-center gap-2">
            <StatusBadge status="verified" />
            <DateDisplay value={user.emailVerifiedAt} variant="datetime" locale={locale} />
          </div>
        ) : user.email ? (
          <StatusBadge status="unverified" />
        ) : (
          <span className="text-muted-foreground">{t('values.notAvailable')}</span>
        ),
      230,
    );
  }

  if (columnConfig.showPhoneE164 !== false) {
    addColumn(
      'phoneE164',
      t('columns.phoneE164'),
      Call02Icon,
      (user) =>
        renderContactCell({
          kind: 'phone',
          value: user.phoneE164,
          notAvailableLabel: t('values.notAvailable'),
        }),
      240,
    );
  }

  if (columnConfig.showPhoneVerifiedAt !== false) {
    addColumn(
      'phoneVerifiedAt',
      t('columns.phoneVerifiedAt'),
      FileValidationIcon,
      (user) =>
        user.phoneVerifiedAt ? (
          <div className="flex items-center gap-2">
            <StatusBadge status="verified" />
            <DateDisplay value={user.phoneVerifiedAt} variant="datetime" locale={locale} />
          </div>
        ) : user.phoneE164 ? (
          <StatusBadge status="unverified" />
        ) : (
          <span className="text-muted-foreground">{t('values.notAvailable')}</span>
        ),
      230,
    );
  }

  if (columnConfig.showStatus !== false) {
    columns.push(
      createStatusColumn<PlatformUser, PlatformUser['status']>({
        accessorKey: 'status',
        title: t('columns.status'),
        icon: Shield01Icon,
        getStatus: (status) => status,
        enableSorting: true,
        size: 190,
      }),
    );
  }

  if (columnConfig.showRoles !== false) {
    columns.push(
      createBadgeListColumn<PlatformUser, PlatformUser['platformRoles']>({
        accessorKey: 'platformRoles',
        title: t('columns.roles'),
        icon: Key01Icon,
        getBadges: (platformRoles, user) => {
          const platformBadges = platformRoles.map((role) => ({
            label: t('roles.platform', { role: roleLabels[role] }),
            variant:
              role === 'platform_admin'
                ? ('destructive' as const)
                : role === 'rules_validator'
                  ? ('default' as const)
                  : ('secondary' as const),
            icon: Shield01Icon,
          }));
          const organizationBadges = user.organizationRoles.map((role) => {
            const presentation = getAccessRolePresentation(role.roleCode);
            return {
              label: t('roles.organization', {
                role: role.roleLabel,
                organization: role.organizationName,
              }),
              variant: 'outline' as const,
              icon: presentation.icon,
              className: `border-transparent ${presentation.toneClassName}`,
            };
          });
          const badges = [...platformBadges, ...organizationBadges];
          return badges.length > 0
            ? badges
            : [{ label: t('roles.none'), variant: 'outline' as const }];
        },
        enableSorting: true,
        size: 220,
      }),
    );
  }

  if (columnConfig.showLocale !== false) {
    if (isEditable && options.onUpdateUser) {
      columns.push(
        createEditableColumn<PlatformUser, string>({
          accessorKey: 'locale',
          title: t('columns.locale'),
          icon: LanguageCircleIcon,
          editType: 'select',
          options: routing.locales.map((supportedLocale) => {
            const presentation = getLocalePresentation(supportedLocale, locale);
            return {
              value: supportedLocale,
              label: `${presentation.flag ?? ''} ${presentation.label}`.trim(),
            };
          }),
          schema: z.string().min(2).max(3),
          validate: (value) =>
            routing.locales.includes(value as Locale) ? null : t('validation.locale'),
          onSave: (user, nextLocale) => options.onUpdateUser(user, { locale: nextLocale }),
          isReadOnly: (user) => user.status === 'anonymized',
          enableSorting: true,
          size: 100,
        }),
      );
    } else {
      addColumn(
        'locale',
        t('columns.locale'),
        LanguageCircleIcon,
        (user) => {
          const presentation = getLocalePresentation(user.locale, locale);
          return (
            <span className="inline-flex items-center gap-2">
              {presentation.flag && <span aria-hidden="true">{presentation.flag}</span>}
              <span>{presentation.label}</span>
            </span>
          );
        },
        160,
      );
    }
  }

  if (columnConfig.showLastLoginAt !== false) {
    addColumn(
      'lastLoginAt',
      t('columns.lastLoginAt'),
      Clock01Icon,
      (user) =>
        user.lastLoginAt ? (
          <DateDisplay value={user.lastLoginAt} variant="datetime" locale={locale} />
        ) : (
          <span className="text-muted-foreground">{t('values.notAvailable')}</span>
        ),
      200,
    );
  }

  if (columnConfig.showCreatedAt !== false) {
    addColumn(
      'createdAt',
      t('columns.createdAt'),
      Calendar03Icon,
      (user) => <DateDisplay value={user.createdAt} variant="datetime" locale={locale} />,
      200,
    );
  }

  if (columnConfig.showUpdatedAt !== false) {
    addColumn(
      'updatedAt',
      t('columns.updatedAt'),
      PencilEdit01Icon,
      (user) => <DateDisplay value={user.updatedAt} variant="datetime" locale={locale} />,
      200,
    );
  }

  if (columnConfig.showAnonymizedAt !== false) {
    addColumn(
      'anonymizedAt',
      t('columns.anonymizedAt'),
      UserRemove01Icon,
      (user) =>
        user.anonymizedAt ? (
          <DateDisplay value={user.anonymizedAt} variant="datetime" locale={locale} />
        ) : (
          <span className="text-muted-foreground">{t('values.notAvailable')}</span>
        ),
      200,
    );
  }

  if (columnConfig.showActions !== false && actions && hasRowActions(actions)) {
    const rowActions = actions;
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.actions')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) => {
        const user = row.original;
        const customActions = [];

        if (rowActions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewDetails,
          });
        }

        if (rowActions.onViewScopedResource) {
          customActions.push({
            label: t('actions.viewResources'),
            icon: <HugeiconsIcon icon={UserMultiple02Icon} className="size-4" aria-hidden />,
            submenu: [
              {
                label: t('actions.viewPermissions'),
                icon: <HugeiconsIcon icon={Key01Icon} className="size-4" aria-hidden />,
                onClick: (selectedUser: PlatformUser) =>
                  rowActions.onViewScopedResource?.(selectedUser, 'permissions'),
              },
              {
                label: t('actions.viewSessions'),
                icon: <HugeiconsIcon icon={LaptopIcon} className="size-4" aria-hidden />,
                onClick: (selectedUser: PlatformUser) =>
                  rowActions.onViewScopedResource?.(selectedUser, 'sessions'),
              },
              {
                label: t('actions.viewConsents'),
                icon: <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />,
                onClick: (selectedUser: PlatformUser) =>
                  rowActions.onViewScopedResource?.(selectedUser, 'consents'),
              },
              {
                label: t('actions.viewDevices'),
                icon: <HugeiconsIcon icon={LaptopIcon} className="size-4" aria-hidden />,
                onClick: (selectedUser: PlatformUser) =>
                  rowActions.onViewScopedResource?.(selectedUser, 'devices'),
              },
              {
                label: t('actions.viewMfaFactors'),
                icon: <HugeiconsIcon icon={Shield01Icon} className="size-4" aria-hidden />,
                onClick: (selectedUser: PlatformUser) =>
                  rowActions.onViewScopedResource?.(selectedUser, 'mfa-factors'),
              },
              {
                label: t('actions.viewOAuthIdentities'),
                icon: <HugeiconsIcon icon={UserMultiple02Icon} className="size-4" aria-hidden />,
                onClick: (selectedUser: PlatformUser) =>
                  rowActions.onViewScopedResource?.(selectedUser, 'oauth-identities'),
              },
            ],
          });
        } else if (rowActions.onViewPermissions) {
          customActions.push({
            label: t('actions.viewPermissions'),
            icon: <HugeiconsIcon icon={Key01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewPermissions,
          });
        }

        if (rowActions.onEdit && user.status !== 'anonymized') {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onEdit,
          });
        }

        if (rowActions.onChangeStatus && user.status !== 'anonymized') {
          customActions.push({
            label: t('actions.changeStatus'),
            icon: <HugeiconsIcon icon={Shield01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onChangeStatus,
          });
        }

        if (rowActions.onAnonymize && user.status !== 'anonymized') {
          customActions.push({
            label: t('actions.anonymize'),
            icon: <HugeiconsIcon icon={UserRemove01Icon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: rowActions.onAnonymize,
          });
        }

        return (
          <DataTableRowActions
            row={user}
            actions={{
              customActions,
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

/**
 * Indique si au moins un callback d'action est disponible.
 *
 * @param actions Callbacks optionnels du menu contextuel.
 * @returns `true` lorsqu'une action peut être affichée.
 */
function hasRowActions(actions: PlatformUserRowActions | undefined): boolean {
  return Boolean(
    actions?.onViewDetails ||
    actions?.onViewPermissions ||
    actions?.onViewScopedResource ||
    actions?.onEdit ||
    actions?.onChangeStatus ||
    actions?.onAnonymize,
  );
}

/**
 * Renders a contact link without a verification indicator.
 *
 * @param props Contact value and localized fallback label.
 * @returns The contact link, or the unavailable label.
 */
function renderContactCell({
  kind,
  value,
  notAvailableLabel,
}: {
  kind: 'email' | 'phone';
  value: string | null;
  notAvailableLabel: string;
}): React.ReactNode {
  if (!value) return <span className="text-muted-foreground">{notAvailableLabel}</span>;

  const contactHref = kind === 'email' ? `mailto:${value}` : `tel:${value}`;

  return (
    <a
      href={contactHref}
      className="block min-w-0 max-w-40 truncate text-sm underline-offset-4 hover:underline"
      title={value}
    >
      {value}
    </a>
  );
}

/**
 * Détermine la visibilité initiale des colonnes secondaires.
 *
 * @param columnConfig Configuration d'inclusion des colonnes.
 * @param hiddenColumns Identifiants additionnels à masquer au premier rendu.
 * @returns Visibilité TanStack initiale; les colonnes masquées restent activables.
 */
export function getPlatformUserInitialColumnVisibility(
  columnConfig: PlatformUserColumnConfig = {},
  hiddenColumns: Array<keyof PlatformUser | 'actions'> = [],
): Record<string, boolean> {
  const hidden = new Set<keyof PlatformUser | 'actions'>([
    'id',
    'updatedAt',
    'anonymizedAt',
    ...hiddenColumns,
  ]);
  const visibility: Record<string, boolean> = {};

  for (const columnId of hidden) {
    visibility[columnId] = false;
  }

  if (columnConfig.showId === false) visibility.id = false;
  if (columnConfig.showFullName === false) visibility.fullName = false;
  if (columnConfig.showEmail === false) visibility.email = false;
  if (columnConfig.showEmailVerifiedAt === false) visibility.emailVerifiedAt = false;
  if (columnConfig.showPhoneE164 === false) visibility.phoneE164 = false;
  if (columnConfig.showPhoneVerifiedAt === false) visibility.phoneVerifiedAt = false;
  if (columnConfig.showStatus === false) visibility.status = false;
  if (columnConfig.showRoles === false) visibility.platformRoles = false;
  if (columnConfig.showLocale === false) visibility.locale = false;
  if (columnConfig.showLastLoginAt === false) visibility.lastLoginAt = false;
  if (columnConfig.showCreatedAt === false) visibility.createdAt = false;
  if (columnConfig.showUpdatedAt === false) visibility.updatedAt = false;
  if (columnConfig.showAnonymizedAt === false) visibility.anonymizedAt = false;

  return visibility;
}

/**
 * Construit les initiales de repli d'un nom complet pour la colonne-avatar.
 *
 * @param user Ligne de compte dont le nom doit être résumé.
 * @returns Une ou deux initiales, ou `U` si le nom ne contient aucun mot.
 */
function getUserInitials(user: PlatformUser): string {
  const parts = user.fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  return parts
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toLocaleUpperCase();
}
