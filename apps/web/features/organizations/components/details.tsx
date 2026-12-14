'use client';

import {
  Award02Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  Calendar03Icon,
  FileValidationIcon,
  FingerprintScanIcon,
  Globe02Icon,
  Key01Icon,
  Mail01Icon,
  PodiumIcon,
  Shield01Icon,
  UserMultiple02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import * as React from 'react';
import type { ReactNode } from 'react';
import { Button } from '@workspace/ui/components/button';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import type {
  PlatformOrganizationsControllerListGrantsResponse,
  ThemeRequest,
} from '@workspace/contracts';
import { cn } from '@workspace/ui/lib/utils';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { Spinner } from '@/components/common/loading';
import { StatusBadge } from '@/components/common/status-badge';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { ReferenceLink, getTextInitials } from '@/components/tables/factory';
import { useEnabledCountries } from '@/features/reference/hooks';
import {
  OrganizationAccountPlanReference,
  OrganizationCountryReference,
  OrganizationTaxAuthorityReference,
  OrganizationTaxCentreReference,
  OrganizationUserReference,
} from '@/features/organizations/components/organization-references';
import { Link } from '@/i18n/navigation';
import {
  usePlatformOrganizationFiscalYears,
  usePlatformOrganizationIdentifiers,
  usePlatformOrganizationInvitations,
  usePlatformOrganizationMemberships,
  usePlatformOrganizationVerifications,
} from '@/features/organizations/hooks';
import {
  usePlatformOrganization,
  usePlatformOrganizationGrants,
  usePlatformOrganizationRoles,
} from '@/features/organizations/hooks/use-platform';
import { getAccessRolePresentation } from '@/features/organizations/roles/role-presentation';
import type { Locale } from '@/i18n/routing';
import {
  adminPaths,
  overlayPath,
  publicPaths,
  type AdminOrganizationScopedResource,
} from '@/lib/constants/routes';

const THEME_FONT_FAMILY_LABELS: Record<NonNullable<ThemeRequest['fontFamily']>, string> = {
  inter: 'Inter',
  manrope: 'Manrope',
  geist: 'Geist',
  'system-ui': 'System UI',
};
const THEME_BORDER_RADIUS_LABEL_KEYS = {
  none: 'borderRadiusNone',
  sm: 'borderRadiusSmall',
  md: 'borderRadiusMedium',
  lg: 'borderRadiusLarge',
  full: 'borderRadiusFull',
} as const satisfies Record<
  NonNullable<ThemeRequest['borderRadius']>,
  | 'borderRadiusNone'
  | 'borderRadiusSmall'
  | 'borderRadiusMedium'
  | 'borderRadiusLarge'
  | 'borderRadiusFull'
>;

type OrganizationGrant = PlatformOrganizationsControllerListGrantsResponse['items'][number];

/**
 * Affiche les informations d'une organisation et des aperçus adaptés à
 * chaque ressource associée.
 *
 * @param props Identifiant de l'organisation résolu par le registre d'overlay.
 * @returns État de chargement, erreur récupérable ou fiche détaillée.
 */
export function OrganizationDetails({ id, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.organizationAudits.organizations.detail');
  const auditT = useTranslations('admin.organizationAudits');
  const tableT = useTranslations('admin.organizations.table');
  const onboardingT = useTranslations('organizations.onboarding');
  const locale = useLocale() as Locale;
  const [expandedResource, setExpandedResource] =
    React.useState<AdminOrganizationScopedResource | null>(null);
  const query = usePlatformOrganization(id);
  const countriesQuery = useEnabledCountries();
  const verifications = usePlatformOrganizationVerifications(
    id,
    { limit: 5 },
    { enabled: expandedResource === 'verifications' },
  );
  const identifiers = usePlatformOrganizationIdentifiers(
    id,
    { limit: 5 },
    { enabled: expandedResource === 'identifiers' },
  );
  const memberships = usePlatformOrganizationMemberships(
    id,
    { limit: 5 },
    { enabled: expandedResource === 'memberships' },
  );
  const invitations = usePlatformOrganizationInvitations(
    id,
    { limit: 5 },
    { enabled: expandedResource === 'invitations' },
  );
  const fiscalYears = usePlatformOrganizationFiscalYears(
    id,
    { limit: 5 },
    { enabled: expandedResource === 'fiscal-years' },
  );
  const grants = usePlatformOrganizationGrants(
    id,
    { limit: 5 },
    { enabled: expandedResource === 'grants' },
  );
  const roles = usePlatformOrganizationRoles(
    id,
    { limit: 200 },
    { enabled: expandedResource === 'roles' },
  );
  const countries = countriesQuery.data ?? [];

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
      />
    );
  }

  const organization = query.data;
  const organizationName = organization.tradeName || organization.legalName;
  const unavailable = auditT('unavailable');
  const membershipItems = memberships.data?.items ?? [];
  const identifierItems = identifiers.data?.items ?? [];
  const invitationItems = invitations.data?.items ?? [];
  const roleItems = roles.data?.items ?? [];
  const fiscalYearItems = fiscalYears.data?.items ?? [];
  const grantItems = grants.data?.items ?? [];
  const verificationItems = verifications.data?.items ?? [];
  const toggleResource = (resource: AdminOrganizationScopedResource) => {
    setExpandedResource((current) => (current === resource ? null : resource));
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-5">
      <header className="min-w-0 p-2">
        <div className="flex min-w-0 items-center gap-4">
          {organization.logoUrl ? (
            <ImageLightbox
              src={organization.logoUrl}
              alt={organizationName}
              className="size-14 shrink-0 rounded-full"
            >
              <Avatar className="bg-background size-14 rounded-full">
                <AvatarImage
                  src={organization.logoUrl}
                  alt=""
                  className="rounded-full object-cover"
                />
                <AvatarFallback className="rounded-full text-sm font-semibold">
                  {getTextInitials(organization.legalName)}
                </AvatarFallback>
              </Avatar>
            </ImageLightbox>
          ) : (
            <Avatar className="bg-background size-14 shrink-0 rounded-full">
              <AvatarFallback className="rounded-full text-sm font-semibold">
                {getTextInitials(organization.legalName)}
              </AvatarFallback>
            </Avatar>
          )}
          <div className="min-w-0">
            <h2 className="wrap-break-word text-xl font-semibold">{organizationName}</h2>
            {organization.tradeName && organization.tradeName !== organization.legalName ? (
              <p className="text-muted-foreground wrap-break-word mt-0.5 text-sm">
                {organization.legalName}
              </p>
            ) : null}
          </div>
        </div>
      </header>

      <DetailFieldSet title={t('profile')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('columns.legalName')} value={organization.legalName} />
          <DetailField
            label={tableT('columns.tradeName')}
            value={organization.tradeName || unavailable}
          />
          <DetailField
            label={tableT('columns.kind')}
            value={auditT(`organizationKinds.${organization.kind}`)}
          />
          <DetailField
            label={tableT('columns.sector')}
            value={organization.sector || unavailable}
          />
          <DetailField label={tableT('columns.countryCode')}>
            <OrganizationCountryReference code={organization.countryCode} countries={countries} />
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
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('status')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('columns.verificationStatus')}>
            <StatusBadge status={organization.verificationStatus} />
          </DetailField>
          <DetailField label={tableT('columns.verifiedAt')}>
            <DateOrUnavailable
              value={organization.verifiedAt}
              locale={locale}
              unavailable={unavailable}
            />
          </DetailField>
          <DetailField label={tableT('columns.requireDeclarationReview')}>
            <BooleanBadge
              enabled={organization.requireDeclarationReview}
              enabledLabel={auditT('yes')}
              disabledLabel={auditT('no')}
            />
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
            <ExternalLinkOrUnavailable value={organization.websiteUrl} unavailable={unavailable} />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('fiscal')}>
        <dl className="grid gap-4">
          <DetailField
            label={tableT('columns.baseCurrency')}
            value={organization.baseCurrency}
            mono
          />
          <DetailField
            label={tableT('columns.fiscalYearStartMonth')}
            value={formatFiscalMonth(organization.fiscalYearStartMonth, locale) ?? unavailable}
          />
          <DetailField label={auditT('authorities.title')}>
            {organization.authorities.length > 0 ? (
              <div className="space-y-3">
                {organization.authorities.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex min-w-0 flex-col gap-2 rounded-lg border p-3"
                  >
                    <OrganizationTaxAuthorityReference
                      id={assignment.authority.id}
                      name={assignment.authority.name}
                      code={assignment.authority.code}
                      logoUrl={assignment.authority.logoUrl ?? null}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">
                        {auditT(`authorities.kinds.${assignment.authority.kind}`)}
                      </Badge>
                      {assignment.isPrimary ? <Badge>{auditT('authorities.primary')}</Badge> : null}
                      <StatusBadge status={assignment.status} />
                    </div>
                    {assignment.centre ? (
                      <OrganizationTaxCentreReference
                        id={assignment.centre.id}
                        authorityId={assignment.authority.id}
                        name={assignment.centre.name}
                        code={assignment.centre.code}
                        authorityLogoUrl={assignment.authority.logoUrl ?? null}
                      />
                    ) : (
                      <p className="text-muted-foreground text-xs">
                        {auditT('authorities.noCentre')}
                      </p>
                    )}
                  </div>
                ))}
                <Link
                  href={adminPaths.organizationResourceForOrganization(
                    organization.id,
                    'authorities',
                  )}
                  className="text-primary inline-flex text-sm font-medium underline-offset-4 hover:underline"
                >
                  {auditT('authorities.viewAll')}
                </Link>
              </div>
            ) : (
              <span className="text-muted-foreground">{unavailable}</span>
            )}
          </DetailField>
          <DetailField label={tableT('columns.accountPlan')}>
            {organization.accountPlanId ? (
              <OrganizationAccountPlanReference
                id={organization.accountPlanId}
                name={organization.accountPlanName}
                code={organization.accountPlanCode}
                version={organization.accountPlanVersion}
              />
            ) : (
              unavailable
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('presentation')}>
        <dl className="grid gap-4">
          <DetailField label={onboardingT('logoUrlLabel')}>
            <ImagePreviewOrUnavailable
              value={organization.logoUrl}
              alt={organizationName}
              unavailable={unavailable}
              aspect="square"
            />
          </DetailField>
          <DetailField label={onboardingT('coverUrlLabel')}>
            <ImagePreviewOrUnavailable
              value={organization.coverUrl}
              alt={organizationName}
              unavailable={unavailable}
            />
          </DetailField>
          <DetailField
            label={tableT('columns.shortDescription')}
            value={organization.shortDescription || unavailable}
          />
          <DetailField
            label={tableT('columns.longDescription')}
            value={organization.longDescription || unavailable}
          />
          <DetailField
            label={onboardingT('loginHeroTextLabel')}
            value={organization.loginHeroText || unavailable}
          />
          <DetailField label={onboardingT('loginBackgroundUrlLabel')}>
            <ImagePreviewOrUnavailable
              value={organization.loginBackgroundUrl}
              alt={onboardingT('loginBackgroundUrlLabel')}
              unavailable={unavailable}
            />
          </DetailField>
          <DetailField label={onboardingT('primaryColorLabel')}>
            <ThemeColorValue
              value={organization.theme?.primaryColor}
              defaultLabel={onboardingT('themeDefaultLabel')}
            />
          </DetailField>
          <DetailField label={onboardingT('secondaryColorLabel')}>
            <ThemeColorValue
              value={organization.theme?.secondaryColor}
              defaultLabel={onboardingT('themeDefaultLabel')}
            />
          </DetailField>
          <DetailField label={onboardingT('accentColorLabel')}>
            <ThemeColorValue
              value={organization.theme?.accentColor}
              defaultLabel={onboardingT('themeDefaultLabel')}
            />
          </DetailField>
          <DetailField
            label={onboardingT('fontFamilyLabel')}
            value={
              organization.theme?.fontFamily
                ? THEME_FONT_FAMILY_LABELS[organization.theme.fontFamily]
                : onboardingT('themeDefaultLabel')
            }
          />
          <DetailField
            label={onboardingT('borderRadiusLabel')}
            value={
              organization.theme?.borderRadius
                ? onboardingT(THEME_BORDER_RADIUS_LABEL_KEYS[organization.theme.borderRadius])
                : onboardingT('themeDefaultLabel')
            }
          />
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('marketplace')}>
        <div className="space-y-3">
          <section className="bg-muted/20 border-border rounded-xl border p-4">
            <header className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">{t('marketplace')}</p>
              <Badge variant={organization.isMarketplacePublic ? 'default' : 'outline'}>
                {organization.isMarketplacePublic
                  ? tableT('values.published')
                  : tableT('values.unpublished')}
              </Badge>
            </header>
            <div className="border-border/70 mt-4 space-y-4 border-t pt-3">
              <div className="min-w-0">
                <p className="text-muted-foreground text-xs font-medium">
                  {tableT('columns.slug')}
                </p>
                {organization.slug ? (
                  organization.isMarketplacePublic ? (
                    <a
                      href={`https://${organization.slug}.guc.cm`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary mt-1 inline-flex max-w-full items-center gap-1.5 underline-offset-4 hover:underline"
                    >
                      <code className="break-all font-mono text-sm">{organization.slug}</code>
                      <HugeiconsIcon
                        icon={ArrowUpRight01Icon}
                        className="size-3.5 shrink-0"
                        aria-hidden
                      />
                    </a>
                  ) : (
                    <code className="mt-1 block break-all font-mono text-sm">
                      {organization.slug}
                    </code>
                  )
                ) : (
                  <p className="mt-1 text-sm">{unavailable}</p>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-muted-foreground text-xs font-medium">
                  {tableT('columns.marketplacePublishedAt')}
                </p>
                <p className="mt-1 text-sm">
                  <DateOrUnavailable
                    value={organization.marketplacePublishedAt}
                    locale={locale}
                    unavailable={unavailable}
                  />
                </p>
              </div>
            </div>
          </section>
          <section className="bg-muted/20 border-border rounded-xl border p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl',
                    organization.isFeatured
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'bg-primary/10 text-primary',
                  )}
                >
                  <HugeiconsIcon
                    icon={organization.isFeatured ? Award02Icon : PodiumIcon}
                    className="size-5"
                    aria-hidden
                  />
                </div>
                <div>
                  <p className="text-muted-foreground text-xs font-medium">{t('marketPosition')}</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums">
                    {new Intl.NumberFormat(locale).format(organization.sortOrder)}
                  </p>
                </div>
              </div>
              <div className="flex h-12 shrink-0 items-end gap-1" aria-hidden="true">
                <span className="bg-muted-foreground/25 h-5 w-3 rounded-t-sm" />
                <span
                  className={cn(
                    'h-10 w-4 rounded-t-sm',
                    organization.isFeatured ? 'bg-amber-500' : 'bg-primary/35',
                  )}
                />
                <span className="bg-muted-foreground/25 h-7 w-3 rounded-t-sm" />
              </div>
            </div>
            <div className="border-border/70 mt-4 border-t pt-3">
              <Badge variant={organization.isFeatured ? 'secondary' : 'outline'}>
                {organization.isFeatured ? tableT('values.featured') : tableT('values.notFeatured')}
              </Badge>
            </div>
          </section>
        </div>
      </DetailFieldSet>

      <DetailFieldSet title={t('metadata')}>
        <dl className="grid gap-4">
          <DetailField label={tableT('columns.createdBy')}>
            <OrganizationUserReference
              id={organization.createdBy}
              avatarUrl={organization.createdByAvatarUrl}
              label={organization.createdByName ?? unavailable}
            />
          </DetailField>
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
          <DetailField label={tableT('columns.closedAt')}>
            <DateOrUnavailable
              value={organization.closedAt}
              locale={locale}
              unavailable={unavailable}
            />
          </DetailField>
          <DetailField label={tableT('columns.closedBy')}>
            {organization.closedBy ? (
              <OrganizationUserReference
                id={organization.closedBy}
                avatarUrl={organization.closedByAvatarUrl}
                label={organization.closedByName ?? unavailable}
              />
            ) : (
              unavailable
            )}
          </DetailField>
          <DetailField
            label={tableT('columns.closedReason')}
            value={organization.closedReason || unavailable}
          />
        </dl>
      </DetailFieldSet>

      <OrganizationResourcePanel
        organizationId={organization.id}
        resource="memberships"
        title={auditT('memberships.title')}
        description={auditT('organizations.detail.resources.membershipsDescription')}
        icon={UserMultiple02Icon}
        isExpanded={expandedResource === 'memberships'}
        onToggle={() => toggleResource('memberships')}
      >
        {memberships.isPending ? (
          <ResourceFeedback icon={UserMultiple02Icon} message={t('resources.loading')} isLoading />
        ) : memberships.isError ? (
          <ResourceFeedback
            icon={UserMultiple02Icon}
            message={t('resources.memberships.error')}
            tone="error"
            error={memberships.error}
            onRetry={() => void memberships.refetch()}
            isRetrying={memberships.isFetching}
          />
        ) : membershipItems.length === 0 ? (
          <ResourceFeedback icon={UserMultiple02Icon} message={t('resources.memberships.empty')} />
        ) : (
          <OrganizationTimeline>
            {membershipItems.slice(0, 5).map((membership) => (
              <OrganizationTimelineItem key={membership.id}>
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <div className="min-w-0">
                    <ReferenceLink
                      href={overlayPath(adminPaths.users, {
                        mode: 'view',
                        id: membership.userId,
                      })}
                      className="text-primary block truncate text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {membership.userFullName || membership.userEmail || unavailable}
                    </ReferenceLink>
                    {membership.userEmail && membership.userFullName ? (
                      <p className="text-muted-foreground mt-0.5 truncate text-xs">
                        {membership.userEmail}
                      </p>
                    ) : null}
                  </div>
                  <StatusBadge status={membership.status} />
                </div>
              </OrganizationTimelineItem>
            ))}
          </OrganizationTimeline>
        )}
      </OrganizationResourcePanel>

      <OrganizationResourcePanel
        organizationId={organization.id}
        resource="identifiers"
        title={auditT('identifiers.title')}
        description={auditT('organizations.detail.resources.identifiersDescription')}
        icon={FingerprintScanIcon}
        isExpanded={expandedResource === 'identifiers'}
        onToggle={() => toggleResource('identifiers')}
      >
        {identifiers.isPending ? (
          <ResourceFeedback icon={FingerprintScanIcon} message={t('resources.loading')} isLoading />
        ) : identifiers.isError ? (
          <ResourceFeedback
            icon={FingerprintScanIcon}
            message={t('resources.identifiers.error')}
            tone="error"
            error={identifiers.error}
            onRetry={() => void identifiers.refetch()}
            isRetrying={identifiers.isFetching}
          />
        ) : identifierItems.length === 0 ? (
          <ResourceFeedback icon={FingerprintScanIcon} message={t('resources.identifiers.empty')} />
        ) : (
          <OrganizationTimeline>
            {identifierItems.slice(0, 5).map((identifier) => (
              <OrganizationTimelineItem key={identifier.id}>
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Badge variant="outline">{identifier.schemeCode}</Badge>
                    <p className="mt-2 break-all font-mono text-sm font-semibold">
                      {identifier.value}
                    </p>
                    <p className="text-muted-foreground mt-2 text-xs">
                      {identifier.active ? auditT('yes') : auditT('no')}
                    </p>
                  </div>
                  <StatusBadge status={identifier.verificationResult} />
                </div>
              </OrganizationTimelineItem>
            ))}
          </OrganizationTimeline>
        )}
      </OrganizationResourcePanel>

      <OrganizationResourcePanel
        organizationId={organization.id}
        resource="invitations"
        title={auditT('invitations.title')}
        description={auditT('organizations.detail.resources.invitationsDescription')}
        icon={Mail01Icon}
        isExpanded={expandedResource === 'invitations'}
        onToggle={() => toggleResource('invitations')}
      >
        {invitations.isPending ? (
          <ResourceFeedback icon={Mail01Icon} message={t('resources.loading')} isLoading />
        ) : invitations.isError ? (
          <ResourceFeedback
            icon={Mail01Icon}
            message={t('resources.invitations.error')}
            tone="error"
            error={invitations.error}
            onRetry={() => void invitations.refetch()}
            isRetrying={invitations.isFetching}
          />
        ) : invitationItems.length === 0 ? (
          <ResourceFeedback icon={Mail01Icon} message={t('resources.invitations.empty')} />
        ) : (
          <OrganizationTimeline>
            {invitationItems.slice(0, 5).map((invitation) => (
              <OrganizationTimelineItem key={invitation.id}>
                <div className="flex min-w-0 flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="break-all text-sm font-medium">
                      {invitation.inviteeEmail ?? invitation.inviteePhone ?? unavailable}
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {invitation.invitationKind}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end">
                    <StatusBadge status={invitation.status} />
                    <DateDisplay value={invitation.createdAt} locale={locale} variant="datetime" />
                  </div>
                </div>
              </OrganizationTimelineItem>
            ))}
          </OrganizationTimeline>
        )}
      </OrganizationResourcePanel>

      <OrganizationResourcePanel
        organizationId={organization.id}
        resource="roles"
        title={auditT('roles.title')}
        description={auditT('organizations.detail.resources.rolesDescription')}
        icon={Key01Icon}
        isExpanded={expandedResource === 'roles'}
        onToggle={() => toggleResource('roles')}
      >
        {roles.isPending ? (
          <ResourceFeedback icon={Key01Icon} message={t('resources.loading')} isLoading />
        ) : roles.isError ? (
          <ResourceFeedback
            icon={Key01Icon}
            message={t('resources.roles.error')}
            tone="error"
            error={roles.error}
            onRetry={() => void roles.refetch()}
            isRetrying={roles.isFetching}
          />
        ) : roleItems.length === 0 ? (
          <ResourceFeedback icon={Key01Icon} message={t('resources.roles.empty')} />
        ) : (
          <OrganizationTimeline>
            {roleItems.slice(0, 5).map((role) => {
              const rolePresentation = getAccessRolePresentation(role.code);
              return (
                <OrganizationTimelineItem key={role.id}>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <Badge
                        variant="outline"
                        className={`gap-1.5 border-transparent ${rolePresentation.toneClassName}`}
                      >
                        <HugeiconsIcon
                          icon={rolePresentation.icon}
                          className="size-3.5"
                          aria-hidden
                        />
                        <span className="truncate">{role.label}</span>
                      </Badge>
                      <code className="text-muted-foreground font-mono text-xs">{role.code}</code>
                    </div>
                    <Badge variant="outline">{role.scopeKind}</Badge>
                  </div>
                </OrganizationTimelineItem>
              );
            })}
          </OrganizationTimeline>
        )}
      </OrganizationResourcePanel>

      <OrganizationResourcePanel
        organizationId={organization.id}
        resource="fiscal-years"
        title={auditT('fiscalYears.title')}
        description={auditT('organizations.detail.resources.fiscalYearsDescription')}
        icon={Calendar03Icon}
        isExpanded={expandedResource === 'fiscal-years'}
        onToggle={() => toggleResource('fiscal-years')}
      >
        {fiscalYears.isPending ? (
          <ResourceFeedback icon={Calendar03Icon} message={t('resources.loading')} isLoading />
        ) : fiscalYears.isError ? (
          <ResourceFeedback
            icon={Calendar03Icon}
            message={t('resources.fiscalYears.error')}
            tone="error"
            error={fiscalYears.error}
            onRetry={() => void fiscalYears.refetch()}
            isRetrying={fiscalYears.isFetching}
          />
        ) : fiscalYearItems.length === 0 ? (
          <ResourceFeedback icon={Calendar03Icon} message={t('resources.fiscalYears.empty')} />
        ) : (
          <OrganizationTimeline>
            {fiscalYearItems.slice(0, 5).map((fiscalYear) => (
              <OrganizationTimelineItem key={fiscalYear.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{fiscalYear.label}</p>
                  <StatusBadge status={fiscalYear.status} />
                </div>
                <p className="text-muted-foreground mt-1 text-sm tabular-nums">
                  {fiscalYear.period.from} – {fiscalYear.period.to}
                </p>
              </OrganizationTimelineItem>
            ))}
          </OrganizationTimeline>
        )}
      </OrganizationResourcePanel>

      <OrganizationResourcePanel
        organizationId={organization.id}
        resource="grants"
        title={auditT('grants.title')}
        description={auditT('organizations.detail.resources.grantsDescription')}
        icon={Shield01Icon}
        isExpanded={expandedResource === 'grants'}
        onToggle={() => toggleResource('grants')}
      >
        {grants.isPending ? (
          <ResourceFeedback icon={Shield01Icon} message={t('resources.loading')} isLoading />
        ) : grants.isError ? (
          <ResourceFeedback
            icon={Shield01Icon}
            message={t('resources.grants.error')}
            tone="error"
            error={grants.error}
            onRetry={() => void grants.refetch()}
            isRetrying={grants.isFetching}
          />
        ) : grantItems.length === 0 ? (
          <ResourceFeedback icon={Shield01Icon} message={t('resources.grants.empty')} />
        ) : (
          <OrganizationTimeline>
            {grantItems.slice(0, 5).map((grant) => (
              <OrganizationGrantRow
                key={grant.id}
                grant={grant}
                locale={locale}
                unavailable={unavailable}
              />
            ))}
          </OrganizationTimeline>
        )}
      </OrganizationResourcePanel>

      <OrganizationResourcePanel
        organizationId={organization.id}
        resource="verifications"
        title={auditT('verifications.title')}
        description={auditT('organizations.detail.resources.verificationsDescription')}
        icon={FileValidationIcon}
        isExpanded={expandedResource === 'verifications'}
        onToggle={() => toggleResource('verifications')}
      >
        {verifications.isPending ? (
          <ResourceFeedback icon={FileValidationIcon} message={t('resources.loading')} isLoading />
        ) : verifications.isError ? (
          <ResourceFeedback
            icon={FileValidationIcon}
            message={t('resources.verifications.error')}
            tone="error"
            error={verifications.error}
            onRetry={() => void verifications.refetch()}
            isRetrying={verifications.isFetching}
          />
        ) : verificationItems.length === 0 ? (
          <ResourceFeedback
            icon={FileValidationIcon}
            message={t('resources.verifications.empty')}
          />
        ) : (
          <OrganizationTimeline>
            {verificationItems.slice(0, 5).map((verification) => (
              <OrganizationTimelineItem key={verification.id}>
                <div className="min-w-0 space-y-2">
                  <p className="wrap-break-word text-sm font-medium">{verification.checkType}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <StatusBadge status={verification.result} />
                    <DateDisplay
                      value={verification.checkedAt}
                      locale={locale}
                      variant="datetime"
                    />
                  </div>
                </div>
              </OrganizationTimelineItem>
            ))}
          </OrganizationTimeline>
        )}
      </OrganizationResourcePanel>

      <DetailActionBar>
        <Button
          type="button"
          variant="outline"
          onClick={() => onEdit?.('feature')}
          className="h-10 min-w-28 gap-2"
        >
          <HugeiconsIcon icon={Award02Icon} className="size-4" aria-hidden />
          {tableT('actions.updateFeature')}
        </Button>
        {organization.isMarketplacePublic ? (
          <Button
            type="button"
            variant="destructive"
            onClick={() => onEdit?.('unpublish')}
            className="h-10 min-w-28 gap-2"
          >
            <HugeiconsIcon icon={Globe02Icon} className="size-4" aria-hidden />
            {tableT('actions.forceUnpublish')}
          </Button>
        ) : null}
        {organization.isMarketplacePublic && organization.slug ? (
          <Button
            type="button"
            variant="outline"
            render={
              <a
                href={publicPaths.marketplaceOrg(organization.slug)}
                target="_blank"
                rel="noopener noreferrer"
              />
            }
            className="h-10 min-w-28 gap-2"
          >
            <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-4" aria-hidden />
            {tableT('actions.viewPublicPage')}
          </Button>
        ) : null}
      </DetailActionBar>
    </div>
  );
}

function OrganizationResourcePanel({
  organizationId,
  resource,
  title,
  description,
  icon,
  isExpanded,
  onToggle,
  children,
}: {
  organizationId: string;
  resource: AdminOrganizationScopedResource;
  title: string;
  description: string;
  icon: IconSvgElement;
  isExpanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('admin.organizationAudits.organizations.detail');

  return (
    <section className="min-w-0 rounded-sm border p-4">
      <header className="flex min-w-0 items-start justify-between gap-3">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={`organization-${resource}-${organizationId}`}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
        >
          <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
            <HugeiconsIcon icon={icon} className="size-4" aria-hidden />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">{title}</h3>
            <p className="text-muted-foreground mt-1 text-xs">{description}</p>
          </div>
          <HugeiconsIcon
            icon={ArrowRight01Icon}
            className={cn(
              'text-muted-foreground mt-1 size-4 shrink-0 transition-transform',
              isExpanded && 'rotate-90',
            )}
            aria-hidden
          />
        </button>
        <ReferenceLink
          href={adminPaths.organizationResourceForOrganization(organizationId, resource)}
          className="text-primary inline-flex shrink-0 items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
        >
          {t('resources.seeMore')}
          <HugeiconsIcon icon={ArrowRight01Icon} className="size-3" aria-hidden />
        </ReferenceLink>
      </header>
      {isExpanded ? (
        <div id={`organization-${resource}-${organizationId}`} className="mt-4">
          {children}
        </div>
      ) : null}
    </section>
  );
}

function ResourceFeedback({
  icon,
  message,
  tone = 'empty',
  error,
  onRetry,
  isRetrying = false,
  isLoading = false,
}: {
  icon: IconSvgElement;
  message: string;
  tone?: 'empty' | 'error';
  error?: Error | null;
  onRetry?: () => void;
  isRetrying?: boolean;
  isLoading?: boolean;
}) {
  const commonT = useTranslations('common');

  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      aria-live="polite"
      className={cn(
        'flex min-h-16 flex-wrap items-center gap-3 rounded-sm border border-dashed px-4 py-3 text-sm',
        tone === 'error'
          ? 'border-destructive/40 bg-destructive/5 text-destructive'
          : 'border-border text-muted-foreground',
      )}
    >
      <HugeiconsIcon icon={icon} className="size-4 shrink-0" aria-hidden />
      {isLoading ? <Spinner size="sm" ariaLabel={message} /> : null}
      <p className="min-w-0 flex-1">
        <span className="block">{message}</span>
        {error?.message ? (
          <span className="text-muted-foreground wrap-break-word mt-1 block text-xs">
            {error.message}
          </span>
        ) : null}
      </p>
      {onRetry ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isRetrying}
          onClick={onRetry}
          className="ml-auto shrink-0"
        >
          {isRetrying ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size="sm" ariaLabel={commonT('backendUnavailable.retrying')} />
              {commonT('backendUnavailable.retrying')}
            </span>
          ) : (
            commonT('retry')
          )}
        </Button>
      ) : null}
    </div>
  );
}

function OrganizationTimeline({ children }: { children: ReactNode }) {
  return <ol className="border-primary/20 ml-2 space-y-3 border-l pl-5">{children}</ol>;
}

function OrganizationTimelineItem({ children }: { children: ReactNode }) {
  return (
    <li className="relative min-w-0">
      <span
        aria-hidden="true"
        className="bg-primary ring-background absolute left-[-1.65rem] top-1.5 size-2.5 rounded-full ring-4"
      />
      {children}
    </li>
  );
}

function OrganizationGrantRow({
  grant,
  locale,
  unavailable,
}: {
  grant: OrganizationGrant;
  locale: Locale;
  unavailable: string;
}) {
  const member = grant.membership;
  const role = grant.role;
  const memberName = member.userFullName || member.userEmail || unavailable;
  const rolePresentation = getAccessRolePresentation(role.code);

  return (
    <OrganizationTimelineItem>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {member.userFullName || member.userEmail ? (
          <ReferenceLink
            href={overlayPath(adminPaths.users, { mode: 'view', id: member.userId })}
            className="text-primary flex min-w-0 flex-1 items-center gap-2 underline-offset-4 hover:underline"
          >
            <Avatar className="size-9 shrink-0 rounded-full">
              <AvatarImage
                src={member.userAvatarUrl ?? undefined}
                alt=""
                className="rounded-full object-cover"
              />
              <AvatarFallback className="rounded-full text-xs">
                {getTextInitials(memberName)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{memberName}</span>
              {member.userEmail && member.userFullName ? (
                <span className="text-muted-foreground block truncate text-xs">
                  {member.userEmail}
                </span>
              ) : null}
            </span>
          </ReferenceLink>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Avatar className="size-9 shrink-0 rounded-full">
              <AvatarFallback className="rounded-full text-xs">
                {getTextInitials(memberName)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 truncate text-sm font-medium">{memberName}</span>
          </div>
        )}
        <Badge
          variant="outline"
          title={role.label}
          className={cn(
            'h-auto max-w-56 shrink-0 gap-1.5 border-transparent px-2 py-1 text-[10px] font-medium',
            rolePresentation.toneClassName,
          )}
        >
          <HugeiconsIcon icon={rolePresentation.icon} className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{role.label}</span>
        </Badge>
        <StatusBadge status={grant.status} />
      </div>
      <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 pl-11 text-xs">
        <span className="tabular-nums">
          {grant.periodFrom ? <DateDisplay value={grant.periodFrom} locale={locale} /> : '…'}
          {' – '}
          {grant.periodTo ? <DateDisplay value={grant.periodTo} locale={locale} /> : '…'}
        </span>
        <span aria-hidden="true">·</span>
        <DateDisplay value={grant.grantedAt} locale={locale} variant="datetime" />
      </div>
    </OrganizationTimelineItem>
  );
}

function DateOrUnavailable({
  value,
  locale,
  unavailable,
}: {
  value: string | null | undefined;
  locale: Locale;
  unavailable: string;
}) {
  return value ? <DateDisplay value={value} locale={locale} variant="datetime" /> : unavailable;
}

function ExternalLinkOrUnavailable({
  value,
  unavailable,
}: {
  value: string | null | undefined;
  unavailable: string;
}) {
  return value ? (
    <a
      href={value}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary block break-all underline-offset-4 hover:underline"
    >
      {value}
    </a>
  ) : (
    unavailable
  );
}

function ImagePreviewOrUnavailable({
  value,
  alt,
  unavailable,
  aspect = 'video',
}: {
  value: string | null | undefined;
  alt: string;
  unavailable: string;
  aspect?: 'square' | 'video';
}) {
  if (!value) return unavailable;

  return (
    <ImageLightbox
      src={value}
      alt={alt}
      className={cn('block text-left', aspect === 'square' ? 'w-48' : 'w-full max-w-2xl')}
    >
      <div
        className={cn(
          'bg-muted relative w-full overflow-hidden',
          aspect === 'square' ? 'aspect-square rounded-full' : 'aspect-video rounded-md',
        )}
      >
        <Image
          src={value}
          alt=""
          fill
          unoptimized
          sizes={aspect === 'square' ? '12rem' : '(max-width: 640px) 100vw, 42rem'}
          className="object-cover"
        />
      </div>
    </ImageLightbox>
  );
}

function formatFiscalMonth(month: number, locale: Locale): string | null {
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;

  const intlLocale = locale === 'sg' ? 'en' : locale;
  return new Intl.DateTimeFormat(intlLocale, {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2020, month - 1, 1)));
}

function ThemeColorValue({
  value,
  defaultLabel,
}: {
  value: string | undefined;
  defaultLabel: string;
}) {
  const color = value?.trim();
  if (!color) return defaultLabel;

  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className="border-border size-5 shrink-0 rounded-full border"
        style={/^#[\da-f]{6}$/i.test(color) ? { backgroundColor: color } : undefined}
      />
      <code className="font-mono text-sm">{color}</code>
    </span>
  );
}
