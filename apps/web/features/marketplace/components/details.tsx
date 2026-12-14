'use client';

import Image from 'next/image';
import { ArrowUpRight01Icon, Award02Icon, Globe02Icon, StarIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { ReferenceLink, getTextInitials } from '@/components/tables/factory';
import { getOrganizationCountryLabel } from '@/features/organizations/components/table/columns';
import { useEnabledCountries } from '@/features/reference/hooks';
import { usePlatformOrganization } from '@/features/organizations/hooks/use-platform';
import { adminPaths, overlayPath, publicPaths } from '@/lib/constants/routes';
import type { Locale } from '@/i18n/routing';

/** Detailed published-marketplace profile with platform curation controls. */
export function PublishedMarketplaceDetails({ id, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.organizationAudits.organizations.detail');
  const auditT = useTranslations('admin.organizationAudits');
  const tableT = useTranslations('admin.organizations.table');
  const locale = useLocale() as Locale;
  const query = usePlatformOrganization(id);
  const countriesQuery = useEnabledCountries();

  if (query.isPending) {
    return (
      <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('loadError')}
        title={t('loadError')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={tableT('actions.retry')}
      />
    );
  }

  const organization = query.data;
  const displayName = organization.tradeName || organization.legalName;
  const unavailable = auditT('unavailable');
  const countries = countriesQuery.data ?? [];
  const countryName = organization.countryCode
    ? getOrganizationCountryLabel(organization.countryCode, countries, locale)
    : unavailable;

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-5">
      <section className="border-border/70 bg-card/30 overflow-hidden rounded-xl border">
        <div className="bg-muted relative aspect-[2.5/1] min-h-44 overflow-hidden">
          {organization.coverUrl ? (
            <Image
              src={organization.coverUrl}
              alt=""
              fill
              unoptimized
              sizes="(max-width: 768px) 100vw, 64rem"
              className="object-cover"
            />
          ) : (
            <div className="from-primary/25 via-muted to-accent/30 bg-linear-to-br size-full" />
          )}
          <div
            aria-hidden="true"
            className="bg-linear-to-t absolute inset-0 from-black/70 to-transparent"
          />
          <div className="absolute inset-x-4 top-4 flex flex-wrap items-start justify-between gap-2 sm:inset-x-6 sm:top-6">
            <Badge className="gap-1.5 rounded-full border-white/20 bg-black/50 text-white backdrop-blur-md">
              <span className="size-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
              {tableT(organization.isMarketplacePublic ? 'values.published' : 'values.unpublished')}
            </Badge>
            {organization.isFeatured && (
              <Badge className="gap-1.5 rounded-full border-amber-200/30 bg-amber-500/90 text-white">
                <HugeiconsIcon icon={Award02Icon} className="size-3.5" aria-hidden />
                {tableT('values.featured')}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4 px-4 pb-5 sm:flex-row sm:items-end sm:px-6">
          <Avatar className="bg-background ring-background -mt-11 size-24 shrink-0 rounded-full ring-4">
            <AvatarImage
              src={organization.logoUrl ?? undefined}
              alt=""
              className="rounded-full object-cover"
            />
            <AvatarFallback className="rounded-full text-lg font-semibold">
              {getTextInitials(displayName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 pb-1">
            <h2 className="wrap-break-word text-2xl font-semibold tracking-tight">{displayName}</h2>
            {organization.tradeName && organization.tradeName !== organization.legalName && (
              <p className="text-muted-foreground wrap-break-word mt-1 text-sm">
                {organization.legalName}
              </p>
            )}
            <p className="text-muted-foreground mt-2 flex min-w-0 items-center gap-1.5 text-sm">
              <HugeiconsIcon icon={Globe02Icon} className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{countryName}</span>
              {organization.countryCode && (
                <span className="font-mono text-xs">{organization.countryCode}</span>
              )}
            </p>
          </div>
          {organization.isMarketplacePublic && organization.slug && (
            <a
              href={publicPaths.marketplaceOrg(organization.slug)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary focus-visible:ring-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-4" aria-hidden />
              {tableT('actions.viewPublicPage')}
            </a>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={organization.isFeatured ? 'secondary' : 'outline'}
          onClick={() => onEdit?.('feature')}
          className="gap-2"
          aria-label={tableT('actions.updateFeature')}
        >
          <HugeiconsIcon
            icon={organization.isFeatured ? StarIcon : Award02Icon}
            className="size-4"
            aria-hidden
          />
          {tableT('actions.updateFeature')}
        </Button>
        {organization.isMarketplacePublic && (
          <Button
            type="button"
            variant="destructive"
            onClick={() => onEdit?.('unpublish')}
            className="gap-2"
          >
            <HugeiconsIcon icon={Globe02Icon} className="size-4" aria-hidden />
            {tableT('actions.forceUnpublish')}
          </Button>
        )}
      </div>

      <DetailFieldSet title={t('profile')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('columns.legalName')} value={organization.legalName} />
          <DetailField
            label={tableT('columns.tradeName')}
            value={organization.tradeName || unavailable}
          />
          <DetailField
            label={tableT('columns.kind')}
            value={tableT(`kinds.${organization.kind}`)}
          />
          <DetailField
            label={tableT('columns.sector')}
            value={organization.sector || unavailable}
          />
          <DetailField label={tableT('columns.countryCode')}>
            {organization.countryCode ? (
              <span className="inline-flex min-w-0 items-center gap-2">
                <Avatar className="size-7 shrink-0 rounded-full">
                  <AvatarImage
                    src={
                      countries.find((country) => country.code === organization.countryCode)
                        ?.logoUrl ?? undefined
                    }
                    alt=""
                    className="object-cover"
                  />
                  <AvatarFallback className="rounded-full">
                    <HugeiconsIcon icon={Globe02Icon} className="size-3.5" aria-hidden />
                  </AvatarFallback>
                </Avatar>
                <ReferenceLink
                  href={overlayPath(adminPaths.referenceCountries, {
                    mode: 'view',
                    id: organization.countryCode,
                  })}
                  className="text-primary min-w-0 truncate underline-offset-4 hover:underline"
                >
                  {countryName}
                </ReferenceLink>
                <Badge variant="outline" className="font-mono text-xs">
                  {organization.countryCode}
                </Badge>
              </span>
            ) : (
              unavailable
            )}
          </DetailField>
          <DetailField
            label={tableT('columns.region')}
            value={organization.region || unavailable}
          />
          <DetailField label={tableT('columns.city')} value={organization.city || unavailable} />
          <DetailField
            label={tableT('columns.address')}
            value={organization.address || unavailable}
          />
          <DetailField label={tableT('columns.verificationStatus')}>
            <Badge variant="outline">
              {tableT(`verificationStatuses.${organization.verificationStatus}`)}
            </Badge>
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('contact')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('columns.contactEmail')}>
            {organization.contactEmail ? (
              <a
                className="text-primary break-all underline-offset-4 hover:underline"
                href={`mailto:${organization.contactEmail}`}
              >
                {organization.contactEmail}
              </a>
            ) : (
              unavailable
            )}
          </DetailField>
          <DetailField
            label={tableT('columns.contactPhone')}
            value={organization.contactPhone || unavailable}
          />
          <DetailField label={tableT('columns.websiteUrl')}>
            {organization.websiteUrl ? (
              <a
                className="text-primary break-all underline-offset-4 hover:underline"
                href={organization.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {organization.websiteUrl}
              </a>
            ) : (
              unavailable
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('presentation')}>
        <dl className="grid gap-4">
          <DetailField
            label={tableT('columns.shortDescription')}
            value={organization.shortDescription || unavailable}
          />
          <DetailField
            label={tableT('columns.longDescription')}
            value={organization.longDescription || unavailable}
          />
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('marketplace')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('columns.marketplacePublic')}>
            <Badge variant={organization.isMarketplacePublic ? 'default' : 'outline'}>
              {tableT(organization.isMarketplacePublic ? 'values.published' : 'values.unpublished')}
            </Badge>
          </DetailField>
          <DetailField label={tableT('columns.featured')}>
            <Badge variant={organization.isFeatured ? 'secondary' : 'outline'}>
              {tableT(organization.isFeatured ? 'values.featured' : 'values.notFeatured')}
            </Badge>
          </DetailField>
          <DetailField label={tableT('columns.slug')}>
            {organization.slug ? (
              organization.isMarketplacePublic ? (
                <ReferenceLink
                  href={publicPaths.marketplaceOrg(organization.slug)}
                  className="text-primary inline-flex max-w-full items-center gap-1.5 underline-offset-4 hover:underline"
                >
                  <code className="break-all font-mono text-sm">{organization.slug}</code>
                  <HugeiconsIcon
                    icon={ArrowUpRight01Icon}
                    className="size-3.5 shrink-0"
                    aria-hidden
                  />
                </ReferenceLink>
              ) : (
                <code className="break-all font-mono text-sm">{organization.slug}</code>
              )
            ) : (
              unavailable
            )}
          </DetailField>
          <DetailField label={tableT('columns.sortOrder')} value={String(organization.sortOrder)} />
          <DetailField label={tableT('columns.marketplacePublishedAt')}>
            {organization.marketplacePublishedAt ? (
              <DateDisplay
                value={organization.marketplacePublishedAt}
                locale={locale}
                variant="datetime"
              />
            ) : (
              unavailable
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('metadata')}>
        <dl className="grid gap-4">
          <DetailField
            label={tableT('columns.rowVersion')}
            value={String(organization.rowVersion)}
            mono
          />
          <DetailField label={tableT('columns.createdAt')}>
            <DateDisplay value={organization.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={tableT('columns.updatedAt')}>
            <DateDisplay value={organization.updatedAt} locale={locale} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}

PublishedMarketplaceDetails.displayName = 'PublishedMarketplaceDetails';
