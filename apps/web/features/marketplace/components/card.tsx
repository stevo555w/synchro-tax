'use client';

import Image from 'next/image';
import { ArrowUpRight01Icon, Award02Icon, Globe02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { CountryResponse } from '@workspace/contracts';
import type { OrganizationRow } from '@/features/organizations/components/table/types';
import { DateDisplay } from '@/components/common/date-display';
import { ReferenceLink, getTextInitials } from '@/components/tables/factory';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';
import { getOrganizationCountryLabel } from '@/features/organizations/components/table/columns';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

export interface PublishedMarketplaceCardProps {
  /** Published organization represented by this card. */
  organization: OrganizationRow;
  /** Localized detail or overlay URL for this organization. */
  href: string;
  /** Enabled countries used for the localized flag reference. */
  countries: CountryResponse[];
  /** Active application locale. */
  locale: Locale;
  className?: string;
}

/**
 * Renders a compact, image-led preview of a published marketplace organization.
 *
 * @param props Organization, detail URL, country references, locale, and
 *   optional layout classes.
 * @returns A card with linked cover, circular logo, localized country flag,
 *   publication state, and summary.
 */
export function PublishedMarketplaceCard({
  organization,
  href,
  countries,
  locale,
  className,
}: PublishedMarketplaceCardProps) {
  const t = useTranslations('admin.organizations.table');
  const displayName = organization.tradeName || organization.legalName;
  const countryName = organization.countryCode
    ? getOrganizationCountryLabel(organization.countryCode, countries, locale)
    : t('values.notAvailable');
  const country = countries.find((item) => item.code === organization.countryCode);
  const countryHref = organization.countryCode
    ? overlayPath(adminPaths.referenceCountries, {
        mode: 'view',
        id: organization.countryCode,
      })
    : undefined;

  return (
    <div className="group min-w-0">
      <article
        className={cn(
          'bg-card/40 border-border/70 group-hover:border-primary/40 group-hover:bg-card/70 min-w-0 overflow-hidden rounded-sm border shadow-sm transition duration-200 group-hover:-translate-y-0.5 group-hover:shadow-lg',
          className,
        )}
      >
        <ReferenceLink
          href={href}
          aria-label={`${t('actions.viewDetails')}: ${displayName}`}
          className="focus-visible:ring-ring block min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset"
        >
          <div className="bg-muted relative aspect-[2/1] overflow-hidden">
            {organization.coverUrl ? (
              <Image
                src={organization.coverUrl}
                alt=""
                fill
                unoptimized
                sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="from-primary/25 via-muted to-accent/30 bg-linear-to-br size-full" />
            )}
            <div
              aria-hidden="true"
              className="bg-linear-to-t absolute inset-0 from-black/75 via-black/10 to-black/20"
            />
            <div className="absolute inset-x-4 top-4 flex items-start justify-between gap-2">
              <Badge className="gap-1.5 rounded-full border-white/20 bg-black/50 text-white backdrop-blur-md">
                <span className="size-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
                {t(organization.isMarketplacePublic ? 'values.published' : 'values.unpublished')}
              </Badge>
              {organization.isFeatured && (
                <Badge className="gap-1.5 rounded-full border-amber-200/30 bg-amber-500/90 text-white">
                  <HugeiconsIcon icon={Award02Icon} className="size-3.5" aria-hidden />
                  {t('values.featured')}
                </Badge>
              )}
            </div>
            <div className="absolute inset-x-4 bottom-4">
              <h2 className="line-clamp-1 text-xl font-semibold tracking-tight text-white drop-shadow-sm">
                {displayName}
              </h2>
              {organization.tradeName && organization.tradeName !== organization.legalName && (
                <p className="mt-1 line-clamp-1 text-sm text-white/80">{organization.legalName}</p>
              )}
            </div>
          </div>
        </ReferenceLink>

        <div className="space-y-3 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="bg-background ring-border size-14 shrink-0 rounded-full ring-1 ring-inset">
              <AvatarImage
                src={organization.logoUrl ?? undefined}
                alt=""
                className="rounded-full object-cover"
              />
              <AvatarFallback className="rounded-full text-sm font-semibold">
                {getTextInitials(displayName)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
                <Avatar className="size-5 shrink-0 rounded-full">
                  <AvatarImage
                    src={country?.logoUrl ?? undefined}
                    alt=""
                    className="object-cover"
                  />
                  <AvatarFallback className="rounded-full">
                    <HugeiconsIcon icon={Globe02Icon} className="size-3" aria-hidden />
                  </AvatarFallback>
                </Avatar>
                {countryHref ? (
                  <ReferenceLink
                    href={countryHref}
                    className="text-primary min-w-0 truncate underline-offset-4 hover:underline"
                  >
                    {countryName}
                  </ReferenceLink>
                ) : (
                  <span className="truncate">{countryName}</span>
                )}
                {organization.countryCode && (
                  <span className="text-muted-foreground/70 shrink-0 font-mono text-xs">
                    {organization.countryCode}
                  </span>
                )}
              </div>
              {organization.marketplacePublishedAt && (
                <p className="text-muted-foreground mt-1 flex min-w-0 items-center gap-1.5 text-xs">
                  <span className="shrink-0">{t('columns.marketplacePublishedAt')}</span>
                  <DateDisplay
                    value={organization.marketplacePublishedAt}
                    locale={locale}
                    className="truncate"
                  />
                </p>
              )}
            </div>
            <HugeiconsIcon
              icon={ArrowUpRight01Icon}
              className="text-muted-foreground group-hover:text-primary ms-auto size-4 shrink-0 transition-colors"
              aria-hidden
            />
          </div>

          <p className="text-muted-foreground line-clamp-3 min-h-[3.75rem] text-sm leading-relaxed">
            {organization.shortDescription || t('values.notAvailable')}
          </p>
        </div>
      </article>
    </div>
  );
}

PublishedMarketplaceCard.displayName = 'PublishedMarketplaceCard';
