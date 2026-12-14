'use client';

/**
 * Fiche en lecture seule d'un rattachement administratif, comprenant son
 * centre local, ses identifiants et l'historique de ses régimes.
 *
 * @module features/organizations/authorities/details
 */

import { useLocale, useTranslations } from 'next-intl';
import { Building03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Badge } from '@workspace/ui/components/badge';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { StatusBadge } from '@/components/common/status-badge';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { UserReferenceCell } from '@/components/tables/factory/user-reference-cell';
import { useOrganizationAuthority } from '@/features/organizations/hooks';
import type { Locale } from '@/i18n/routing';

/**
 * Charge et présente la fiche d'un rattachement dans le contexte de son
 * organisation propriétaire.
 *
 * @param props UUID du rattachement et UUID parent fourni par l'overlay.
 * @returns État de chargement, erreur récupérable ou fiche complète.
 */
export function OrganizationAuthorityDetails({
  id,
  parentId,
}: ResourceDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.authorities');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const organizationId = parentId ?? '';
  const query = useOrganizationAuthority(organizationId, id, {
    enabled: Boolean(parentId),
  });
  const unavailable = auditT('unavailable');

  if (!parentId) {
    return <ErrorState error={t('loadError')} title={t('loadError')} />;
  }
  if (query.isPending) {
    return <LoadingState variant="centered" label={t('loading')} />;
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

  const authority = query.data;
  const reference = authority.authority;

  return (
    <div className="space-y-5">
      <header className="flex min-w-0 flex-wrap items-center gap-4 rounded-xl p-4">
        <TaxAuthorityLogo
          src={reference.logoUrl}
          alt=""
          className="bg-background size-14 p-1"
          fallback={<HugeiconsIcon icon={Building03Icon} className="size-6" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word text-lg font-semibold">{reference.name}</h2>
          <p className="text-muted-foreground mt-1 break-all font-mono text-xs">
            {reference.code} · {reference.countryCode}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{t(`kinds.${reference.kind}`)}</Badge>
          <StatusBadge status={authority.status} />
          {authority.isPrimary && <Badge>{t('primary')}</Badge>}
        </div>
      </header>

      <DetailFieldSet title={t('title')}>
        <dl className="grid gap-4">
          <DetailField label={t('columns.kind')}>
            <Badge variant="outline">{t(`kinds.${reference.kind}`)}</Badge>
          </DetailField>
          <DetailField label={t('columns.primary')}>
            <BooleanBadge
              enabled={authority.isPrimary}
              enabledLabel={t('primary')}
              disabledLabel={auditT('no')}
            />
          </DetailField>
          <DetailField label={t('details.registeredAt')}>
            {authority.registeredAt ? (
              <DateDisplay value={authority.registeredAt} locale={locale} variant="short" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={t('details.createdAt')}>
            <DateDisplay value={authority.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={t('details.updatedAt')}>
            <DateDisplay value={authority.updatedAt} locale={locale} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('details.centre')}>
        {authority.centre ? (
          <dl className="grid gap-4">
            <DetailField label={t('columns.centre')} value={authority.centre.name} />
            <DetailField label={t('columns.authority')} value={reference.name} />
            <DetailField
              label={t('details.centreCode')}
              value={[authority.centre.code, authority.centre.city].filter(Boolean).join(' · ')}
              mono
            />
          </dl>
        ) : (
          <p className="text-muted-foreground text-sm">{t('noCentre')}</p>
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('details.identifiers')}>
        {authority.identifiers.length ? (
          <div className="space-y-3">
            {authority.identifiers.map((identifier) => (
              <article
                key={identifier.id}
                className="bg-card border-border/70 grid min-w-0 gap-4 rounded-lg border p-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{identifier.schemeCode}</Badge>
                    {identifier.isPrimary && <Badge>{t('primary')}</Badge>}
                  </div>
                  <p className="mt-2 break-all font-mono text-sm font-medium">{identifier.value}</p>
                </div>
                <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <DetailField label={t('columns.status')}>
                    <StatusBadge status={identifier.verificationResult} />
                  </DetailField>
                  <DetailField label={t('details.active')}>
                    <BooleanBadge
                      enabled={identifier.active}
                      enabledLabel={auditT('yes')}
                      disabledLabel={auditT('no')}
                    />
                  </DetailField>
                  <DetailField
                    label={t('details.verificationSource')}
                    value={identifier.verificationSource ?? unavailable}
                  />
                  <DetailField label={t('details.verifiedAt')}>
                    {identifier.verifiedAt ? (
                      <DateDisplay
                        value={identifier.verifiedAt}
                        locale={locale}
                        variant="datetime"
                      />
                    ) : (
                      <UnavailableValue label={unavailable} />
                    )}
                  </DetailField>
                  <DetailField label={t('details.createdAt')}>
                    <DateDisplay value={identifier.createdAt} locale={locale} variant="datetime" />
                  </DetailField>
                </dl>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t('details.emptyIdentifiers')}</p>
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('details.regimes')}>
        {authority.regimeAssignments.length ? (
          <div className="space-y-3">
            {authority.regimeAssignments.map((assignment) => (
              <article
                key={assignment.id}
                className="bg-card border-border/70 min-w-0 rounded-lg border p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="wrap-break-word font-medium">{assignment.regime.label}</h3>
                    <p className="text-muted-foreground mt-1 font-mono text-xs">
                      {assignment.regime.code}
                      {assignment.regime.countryCode ? ` · ${assignment.regime.countryCode}` : ''}
                    </p>
                  </div>
                  <Badge variant="outline">{t(`sources.${assignment.source}`)}</Badge>
                </div>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  <DetailField label={t('details.validity')}>
                    <span className="text-sm">
                      {formatValidity(
                        assignment.validDuring.from,
                        assignment.validDuring.to,
                        unavailable,
                        t('details.ongoing'),
                        locale,
                      )}
                    </span>
                  </DetailField>
                  <DetailField label={t('details.createdAt')}>
                    <DateDisplay value={assignment.createdAt} locale={locale} variant="datetime" />
                  </DetailField>
                  <DetailField label={t('details.assignedBy')}>
                    <UserReferenceCell
                      userId={assignment.assignedBy}
                      automatedLabel={unavailable}
                      unavailableLabel={unavailable}
                    />
                  </DetailField>
                </dl>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t('details.emptyRegimes')}</p>
        )}
      </DetailFieldSet>
    </div>
  );
}

/** Formate une période semi-ouverte sans présenter une borne absente comme un tiret. */
function formatValidity(
  from: string | undefined,
  to: string | null | undefined,
  unavailable: string,
  ongoing: string,
  locale: Locale,
): string {
  const formatDate = (value: string | null | undefined) =>
    value ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value)) : null;
  const start = formatDate(from) ?? unavailable;
  const end = formatDate(to) ?? (from ? ongoing : unavailable);
  return `${start} – ${end}`;
}
