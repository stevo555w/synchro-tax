'use client';

/**
 * Fiche en lecture seule d’un type d’obligation applicable à l’organisation.
 *
 * Le détail est chargé par l’endpoint organisationnel dédié : l’UUID de
 * l’organisation ne sert qu’à isoler le cache client, et le serveur continue
 * de déterminer la portée depuis la session. Cette fiche n’expose aucune
 * mutation du catalogue plateforme.
 */
import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { LoadingState } from '@/components/layout/loading-state';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useCountry } from '@/features/reference/hooks';
import type { Locale } from '@/i18n/routing';
import { useOrganizationTaxObligationType } from '@/features/tax/hooks';

/** Identifiants nécessaires à la lecture organisationnelle, et callback de fermeture. */
export interface OrganizationTaxObligationTypeDetailsDialogProps {
  /** UUID de l’organisation, utilisé uniquement pour partitionner le cache Query. */
  organizationId: string;
  /** UUID du type dont le détail applicable doit être relu côté serveur. */
  id: string;
  /** Ferme la fiche et réinitialise la sélection dans la liste hôte. */
  onClose: () => void;
}

/**
 * Charge puis affiche les métadonnées complètes visibles par l’organisation.
 *
 * @param props Organisation pour le cache, type ciblé et fermeture du dialogue.
 * @returns Dialogue en lecture seule avec états de chargement, erreur et détail.
 */
export function OrganizationTaxObligationTypeDetailsDialog({
  organizationId,
  id,
  onClose,
}: OrganizationTaxObligationTypeDetailsDialogProps) {
  const t = useTranslations('admin.tax.obligationTypes');
  const locale = useLocale() as Locale;
  const query = useOrganizationTaxObligationType(organizationId, id);
  const record = query.data;
  const countryQuery = useCountry(record?.countryCode ?? '', {
    enabled: Boolean(record?.countryCode),
  });
  const countryByCode = useMemo(
    () => (countryQuery.data ? { [countryQuery.data.code]: countryQuery.data } : {}),
    [countryQuery.data],
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[min(90dvh,52rem)] gap-5 overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle className="wrap-break-word">
            {record?.label ?? t('detail.loading')}
          </DialogTitle>
          <DialogDescription>
            {record?.code ??
              (query.isError ? t('detail.notFound') : t('detail.loadingDescription'))}
          </DialogDescription>
        </DialogHeader>

        {query.isPending ? (
          <LoadingState
            variant="centered"
            label={t('detail.loading')}
            description={t('detail.loadingDescription')}
          />
        ) : query.isError || !record ? (
          <ErrorState
            error={query.error ?? t('detail.notFound')}
            title={t('detail.notFound')}
            onRetry={() => void query.refetch()}
            isPending={query.isFetching}
            retryLabel={t('actions.retry')}
          />
        ) : (
          <div className="flex min-w-0 flex-col gap-5">
            <header className="bg-muted/30 flex min-w-0 items-center gap-4 rounded-xl p-4">
              <div className="min-w-0 flex-1">
                <code className="text-muted-foreground block truncate font-mono text-sm">
                  {record.code}
                </code>
              </div>
              <BooleanBadge
                enabled={record.isActive}
                enabledLabel={t('values.active')}
                disabledLabel={t('values.inactive')}
              />
            </header>

            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{t(`frequencies.${record.frequency}`)}</Badge>
            </div>

            <DetailFieldSet title={t('detail.sections.identity')}>
              <dl className="space-y-4">
                <DetailField label={t('table.code')} mono value={record.code} />
                <DetailField label={t('table.label')} value={record.label} />
                <DetailField label={t('table.frequency')}>
                  <Badge variant="secondary">{t(`frequencies.${record.frequency}`)}</Badge>
                </DetailField>
                <DetailField label={t('table.description')}>
                  {record.description || (
                    <span className="text-muted-foreground">{t('detail.noDescription')}</span>
                  )}
                </DetailField>
              </dl>
            </DetailFieldSet>

            <DetailFieldSet title={t('detail.sections.jurisdiction')}>
              <dl className="space-y-4">
                <DetailField label={t('form.country')}>
                  <CountryCodeDisplay
                    code={record.countryCode}
                    countryByCode={countryByCode}
                    displayLocale={locale}
                    globalLabel={t('values.global')}
                  />
                </DetailField>
                <DetailField label={t('table.authority')}>
                  {record.authority ? (
                    <div className="flex min-w-0 items-center gap-3">
                      <ImageLightbox
                        src={record.authority.logoUrl}
                        alt={record.authority.name}
                        className="h-10 max-w-36 shrink-0"
                        whiteBackground
                      >
                        <TaxAuthorityLogo
                          src={record.authority.logoUrl}
                          alt={record.authority.name}
                          className="h-10 max-w-36"
                          layout="intrinsic"
                          fallback={
                            <span className="text-muted-foreground text-xs font-semibold">
                              {record.authority.code.slice(0, 2).toUpperCase()}
                            </span>
                          }
                        />
                      </ImageLightbox>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{record.authority.name}</span>
                        <code className="text-muted-foreground block truncate font-mono text-xs">
                          {record.authority.code}
                        </code>
                      </span>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">{t('values.notSpecified')}</span>
                  )}
                </DetailField>
                {record.authority?.websiteUrl && (
                  <DetailField label={t('detail.authorityWebsite')} breakAll>
                    <a
                      href={record.authority.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {record.authority.websiteUrl}
                    </a>
                  </DetailField>
                )}
              </dl>
              {countryQuery.isError && (
                <ErrorState
                  error={countryQuery.error}
                  retryable={false}
                  variant="compact"
                  className="mt-4"
                />
              )}
            </DetailFieldSet>

            <DetailFieldSet title={t('detail.sections.source')}>
              <dl className="space-y-4">
                <DetailField label={t('form.sourceReference')}>
                  {record.sourceReference || (
                    <span className="text-muted-foreground">{t('detail.noSourceReference')}</span>
                  )}
                </DetailField>
                <DetailField label={t('form.sourceUrl')} breakAll>
                  {record.sourceUrl ? (
                    <a
                      href={record.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {record.sourceUrl}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">{t('detail.noSourceUrl')}</span>
                  )}
                </DetailField>
              </dl>
            </DetailFieldSet>

            <DetailFieldSet title={t('detail.sections.metadata')}>
              <dl className="space-y-4">
                <DetailField label={t('detail.createdAt')}>
                  <DateDisplay value={record.createdAt} variant="datetime" locale={locale} />
                </DetailField>
                <DetailField label={t('detail.updatedAt')}>
                  <DateDisplay value={record.updatedAt} variant="datetime" locale={locale} />
                </DetailField>
              </dl>
            </DetailFieldSet>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

OrganizationTaxObligationTypeDetailsDialog.displayName =
  'OrganizationTaxObligationTypeDetailsDialog';
