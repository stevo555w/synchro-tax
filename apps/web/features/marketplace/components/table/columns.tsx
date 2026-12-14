'use client';

/**
 * Localized column factory for the platform's published marketplace
 * organizations. It presents organization branding, public identity,
 * publication state, and optional curation actions.
 */

import type { ColumnDef } from '@tanstack/react-table';
import Image from 'next/image';
import {
  ArrowUpRight01Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  EyeIcon,
  Globe02Icon,
  Image01Icon,
  StarIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';

import type { CountryResponse } from '@workspace/contracts';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { ReferenceLink, createBadgeColumn, getTextInitials } from '@/components/tables/factory';
import { getOrganizationCountryLabel } from '@/features/organizations/components/table/columns';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import type {
  PublishedMarketplaceColumnId,
  PublishedMarketplaceRow,
  PublishedMarketplaceRowActions,
  PublishedMarketplacesColumnConfig,
} from './types';

/** Builds localized table columns for published marketplace organizations. */
export function usePublishedMarketplaceColumns(
  actions?: PublishedMarketplaceRowActions,
  config: PublishedMarketplacesColumnConfig = {},
  countries: CountryResponse[] = [],
  detailLocale = 'en',
): ColumnDef<PublishedMarketplaceRow>[] {
  const t = useTranslations('admin.organizations.table');
  const locale = useLocale();
  const columns: ColumnDef<PublishedMarketplaceRow>[] = [];

  if (config.showName !== false) {
    columns.push({
      accessorKey: 'legalName',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.legalName')} icon={Image01Icon} />
      ),
      cell: ({ row }) => {
        const organization = row.original;
        const coverUrl = config.showCover === false ? undefined : organization.coverUrl;
        const logoUrl = config.showLogo === false ? undefined : organization.logoUrl;
        const name = organization.legalName;

        return (
          <div className="flex min-w-64 items-center gap-3">
            <div className="bg-muted ring-border relative h-14 w-20 shrink-0 overflow-hidden rounded-md ring-1">
              {coverUrl ? (
                <Image
                  src={coverUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="80px"
                  className="object-cover"
                />
              ) : (
                <div className="from-primary/10 via-muted to-accent/15 flex size-full items-center justify-center bg-gradient-to-br">
                  <HugeiconsIcon
                    icon={Image01Icon}
                    className="text-primary/50 size-5"
                    aria-hidden
                  />
                </div>
              )}
              {logoUrl && (
                <Avatar className="border-background absolute -bottom-1 -left-1 size-8 rounded-md border-2 shadow-sm">
                  <AvatarImage src={logoUrl} alt="" />
                  <AvatarFallback className="bg-background text-foreground rounded-md text-[10px] font-semibold">
                    {getTextInitials(name)}
                  </AvatarFallback>
                </Avatar>
              )}
            </div>
            <div className="min-w-0">
              {actions?.onViewDetails ? (
                <button
                  type="button"
                  className="text-primary block max-w-64 truncate text-left text-sm font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                  onClick={(event) => {
                    event.stopPropagation();
                    actions.onViewDetails?.(organization);
                  }}
                >
                  {name}
                </button>
              ) : (
                <span className="block max-w-64 truncate text-sm font-medium" title={name}>
                  {name}
                </span>
              )}
              {organization.tradeName ? (
                <span className="text-muted-foreground block max-w-64 truncate text-xs">
                  {organization.tradeName}
                </span>
              ) : null}
            </div>
          </div>
        );
      },
      enableSorting: true,
      size: 330,
    });
  }

  if (config.showCountryCode !== false) {
    columns.push({
      accessorKey: 'countryCode',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.countryCode')}
          icon={Globe02Icon}
        />
      ),
      cell: ({ row }) => {
        const code = row.original.countryCode;
        const country = countries.find((candidate) => candidate.code === code);
        if (!code) return <UnavailableValue label={t('values.notAvailable')} />;

        return (
          <span className="inline-flex min-w-0 items-center gap-2">
            <Avatar className="size-7 shrink-0 rounded-full">
              <AvatarImage src={country?.logoUrl ?? undefined} alt="" className="object-cover" />
              <AvatarFallback className="rounded-full">
                <HugeiconsIcon icon={Globe02Icon} className="size-3.5" aria-hidden />
              </AvatarFallback>
            </Avatar>
            <ReferenceLink
              href={overlayPath(adminPaths.referenceCountries, {
                mode: 'view',
                id: code,
              })}
              className="text-primary min-w-0 truncate text-sm"
              title={getOrganizationCountryLabel(code, countries, detailLocale)}
            >
              {getOrganizationCountryLabel(code, countries, detailLocale)}
            </ReferenceLink>
            <Badge variant="outline" className="font-mono text-xs">
              {code}
            </Badge>
          </span>
        );
      },
      enableSorting: true,
      size: 160,
    });
  }

  if (config.showSlug !== false) {
    columns.push({
      accessorKey: 'slug',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.slug')} icon={Globe02Icon} />
      ),
      cell: ({ row }) => {
        const { slug, isMarketplacePublic } = row.original;
        if (!slug) return <UnavailableValue label={t('values.notAvailable')} />;
        if (!isMarketplacePublic) {
          return <code className="font-mono text-xs">{slug}</code>;
        }

        return (
          <a
            href={`https://${slug}.guc.cm`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary inline-flex max-w-48 items-center gap-1 text-sm underline-offset-4 hover:underline"
            aria-label={t('actions.viewPublicPage')}
            onClick={(event) => event.stopPropagation()}
          >
            <code className="truncate font-mono text-xs">{slug}</code>
            <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-3 shrink-0" aria-hidden />
          </a>
        );
      },
      enableSorting: false,
      size: 190,
    });
  }

  if (config.showStatus !== false) {
    columns.push(
      createBadgeColumn<PublishedMarketplaceRow, boolean>({
        accessorKey: 'isMarketplacePublic',
        title: t('columns.marketplacePublic'),
        icon: Globe02Icon,
        getColor: (isPublished) => (isPublished ? 'default' : 'outline'),
        getLabel: (isPublished) => (isPublished ? t('values.published') : t('values.unpublished')),
        getIcon: (isPublished) => (isPublished ? CheckmarkCircle02Icon : CancelCircleIcon),
        enableSorting: true,
        size: 145,
      }),
    );
  }

  if (config.showFeatured !== false) {
    columns.push(
      createBadgeColumn<PublishedMarketplaceRow, boolean>({
        accessorKey: 'isFeatured',
        title: t('columns.featured'),
        icon: StarIcon,
        getColor: (isFeatured) => (isFeatured ? 'secondary' : 'outline'),
        getLabel: (isFeatured) => (isFeatured ? t('values.featured') : t('values.notFeatured')),
        getIcon: (isFeatured) => (isFeatured ? StarIcon : CancelCircleIcon),
        enableSorting: true,
        size: 130,
      }),
    );
  }

  if (config.showPublishedAt !== false) {
    columns.push({
      accessorKey: 'marketplacePublishedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.marketplacePublishedAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay
          value={row.original.marketplacePublishedAt}
          locale={locale}
          variant="datetime"
        />
      ),
      enableSorting: true,
      size: 190,
    });
  }

  if (config.showActions !== false && actions && hasRowActions(actions)) {
    const rowActions = actions;
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => {
        const organization = row.original;
        const customActions = [];

        if (rowActions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewDetails,
          });
        }
        if (rowActions.onUpdateFeature) {
          customActions.push({
            label: t('actions.updateFeature'),
            icon: <HugeiconsIcon icon={StarIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onUpdateFeature,
          });
        }
        if (rowActions.onForceUnpublish && organization.isMarketplacePublic) {
          customActions.push({
            label: t('actions.forceUnpublish'),
            icon: <HugeiconsIcon icon={Globe02Icon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: rowActions.onForceUnpublish,
          });
        }
        if (rowActions.onViewPublicPage && organization.isMarketplacePublic && organization.slug) {
          customActions.push({
            label: t('actions.viewPublicPage'),
            icon: <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewPublicPage,
          });
        }

        return <DataTableRowActions row={organization} actions={{ customActions }} />;
      },
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  return columns;
}

/** Returns whether any row callback can be exposed in the action menu. */
function hasRowActions(actions: PublishedMarketplaceRowActions | undefined): boolean {
  return Boolean(
    actions?.onViewDetails ||
    actions?.onUpdateFeature ||
    actions?.onForceUnpublish ||
    actions?.onViewPublicPage,
  );
}

/**
 * Computes initial TanStack visibility, keeping publication-focused columns
 * visible while allowing optional columns to be hidden by callers.
 */
export function getPublishedMarketplaceInitialColumnVisibility(
  config: PublishedMarketplacesColumnConfig = {},
  hiddenColumns: PublishedMarketplaceColumnId[] = [],
): Record<string, boolean> {
  const visibility: Record<string, boolean> = {};
  for (const columnId of hiddenColumns) visibility[columnId] = false;

  if (config.showName === false) visibility.legalName = false;
  if (config.showCountryCode === false) visibility.countryCode = false;
  if (config.showSlug === false) visibility.slug = false;
  if (config.showStatus === false) visibility.isMarketplacePublic = false;
  if (config.showFeatured === false) visibility.isFeatured = false;
  if (config.showPublishedAt === false) visibility.marketplacePublishedAt = false;
  if (config.showActions === false) visibility.actions = false;

  return visibility;
}
