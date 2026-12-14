'use client';

/**
 * Fiche d’administration d’un type d’obligation fiscale.
 *
 * La fiche relit le catalogue plateforme, affiche les informations de
 * juridiction et d’administration avec leurs liens de référence, puis
 * expose l’édition, l’activation/désactivation et la suppression. La
 * suppression reste définitive et peut être refusée par l’API si des règles
 * ou des obligations historiques référencent encore le type.
 */
import { useMemo, useState } from 'react';
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { LoadingState } from '@/components/layout/loading-state';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { ReferenceLink } from '@/components/tables/factory';
import { useCountry } from '@/features/reference/hooks';
import {
  useDeleteTaxObligationType,
  useTaxObligationType,
  useUpdateTaxObligationType,
} from '@/features/tax/hooks';
import { resourceOverlayPath } from '@/lib/constants/routes';
import type { Locale } from '@/i18n/routing';

/**
 * Charge et présente les informations complètes d’un type du catalogue.
 *
 * @param props Identifiant et callbacks fournis par l’overlay de ressource.
 * @returns État de chargement, erreur de lecture ou fiche détaillée.
 */
export function TaxObligationTypesDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.tax.obligationTypes');
  const tAuthorities = useTranslations('admin.reference.taxAuthorities');
  const locale = useLocale() as Locale;
  const query = useTaxObligationType(id);
  const update = useUpdateTaxObligationType();
  const remove = useDeleteTaxObligationType();
  const [confirmAction, setConfirmAction] = useState<'deactivate' | 'delete' | null>(null);

  const record = query.data;
  const countryQuery = useCountry(record?.countryCode ?? '', {
    enabled: Boolean(record?.countryCode),
  });
  const countryByCode = useMemo(
    () => (countryQuery.data ? { [countryQuery.data.code]: countryQuery.data } : {}),
    [countryQuery.data],
  );

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !record) {
    return (
      <ErrorState
        error={query.error ?? t('detail.notFound')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const mutationError = confirmAction === 'delete' ? remove.error : update.error;
  const isPending = update.isPending || remove.isPending;

  const confirmMutation = async () => {
    try {
      if (confirmAction === 'deactivate') {
        await update.mutateAsync({ id: record.id, body: { isActive: false } });
        setConfirmAction(null);
      } else if (confirmAction === 'delete') {
        await remove.mutateAsync({ id: record.id });
        setConfirmAction(null);
        onClose();
      }
    } catch {
      // L'erreur de mutation est présentée dans la boîte de confirmation.
    }
  };

  const reactivate = async () => {
    update.reset();
    try {
      await update.mutateAsync({ id: record.id, body: { isActive: true } });
    } catch {
      // L'erreur reste visible dans la fiche via l'état de la mutation.
    }
  };

  const openConfirmation = (action: 'deactivate' | 'delete') => {
    if (action === 'delete') remove.reset();
    else update.reset();
    setConfirmAction(action);
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {mutationError && !confirmAction && (
        <ErrorState error={mutationError} retryable={false} variant="compact" />
      )}

      <header className="bg-muted/30 flex min-w-0 items-center gap-4 rounded-xl p-4">
        <TaxAuthorityLogo
          src={record.logoUrl}
          fallbackSrcs={[record.authority?.logoUrl]}
          alt={record.label}
          className="h-14 max-w-56"
          layout="intrinsic"
          fallback={
            <span className="text-muted-foreground text-xs font-semibold">
              {record.authority?.code.slice(0, 2).toUpperCase() ?? '—'}
            </span>
          }
        />
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('singular')}
          </p>
          <h2 className="wrap-break-word text-xl font-semibold">{record.label}</h2>
          <code className="text-muted-foreground mt-1 block truncate font-mono text-sm">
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
        {record.authority && (
          <Badge variant="outline" className="max-w-full">
            {record.authority.name}
          </Badge>
        )}
      </div>

      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('table.code')} mono>
            {record.code}
          </DetailField>
          <DetailField label={t('table.label')} value={record.label} />
          <DetailField label={t('table.frequency')}>
            <Badge variant="secondary">{t(`frequencies.${record.frequency}`)}</Badge>
          </DetailField>
          <DetailField label={t('table.status')}>
            <BooleanBadge
              enabled={record.isActive}
              enabledLabel={t('values.active')}
              disabledLabel={t('values.inactive')}
            />
          </DetailField>
          <DetailField label={t('table.description')}>
            {record.description ? (
              <p className="whitespace-pre-line text-sm">{record.description}</p>
            ) : (
              <span className="text-muted-foreground text-sm">{t('detail.noDescription')}</span>
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.jurisdiction')}>
        <dl className="space-y-4">
          <DetailField label={t('form.country')}>
            {record.countryCode ? (
              <ReferenceLink
                href={resourceOverlayPath('reference.countries', {
                  mode: 'view',
                  id: record.countryCode,
                })}
                className="inline-flex"
              >
                <CountryCodeDisplay
                  code={record.countryCode}
                  countryByCode={countryByCode}
                  displayLocale={locale}
                  globalLabel={t('values.global')}
                />
              </ReferenceLink>
            ) : (
              <CountryCodeDisplay
                code={null}
                countryByCode={countryByCode}
                displayLocale={locale}
                globalLabel={t('values.global')}
              />
            )}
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
                <div className="min-w-0">
                  <ReferenceLink
                    href={resourceOverlayPath('reference.tax-authorities', {
                      mode: 'view',
                      id: record.authority.id,
                    })}
                    className="block truncate font-medium"
                  >
                    {record.authority.name}
                  </ReferenceLink>
                  <code className="text-muted-foreground block truncate font-mono text-xs">
                    {record.authority.code} · {tAuthorities(`kinds.${record.authority.kind}`)}
                  </code>
                </div>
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

      <DetailActionBar className="flex-col-reverse sm:flex-row">
        {onEdit && (
          <Button
            type="button"
            variant="outline"
            onClick={() => onEdit()}
            className="h-10 w-full gap-2 sm:w-auto"
          >
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
            {t('actions.edit')}
          </Button>
        )}
        {record.isActive ? (
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={() => openConfirmation('deactivate')}
            className="h-10 w-full gap-2 sm:w-auto"
          >
            <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />
            {t('actions.deactivate')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            aria-busy={update.isPending || undefined}
            onClick={() => void reactivate()}
            className="h-10 w-full gap-2 sm:w-auto"
          >
            {update.isPending ? (
              <Spinner size="sm" />
            ) : (
              <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
            )}
            {t('actions.activate')}
          </Button>
        )}
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          onClick={() => openConfirmation('delete')}
          className="h-10 w-full gap-2 sm:w-auto"
        >
          <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
          {t('actions.delete')}
        </Button>
      </DetailActionBar>

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) setConfirmAction(null);
        }}
        onConfirm={confirmMutation}
        isPending={isPending}
        title={t(confirmAction === 'delete' ? 'confirmDelete.title' : 'confirmDeactivate.title')}
        description={t(
          confirmAction === 'delete'
            ? 'confirmDelete.description'
            : 'confirmDeactivate.description',
          { label: record.label },
        )}
        confirmLabel={t(confirmAction === 'delete' ? 'actions.delete' : 'actions.deactivate')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {mutationError && <ErrorState error={mutationError} retryable={false} variant="compact" />}
      </ConfirmDialog>
    </div>
  );
}

TaxObligationTypesDetails.displayName = 'TaxObligationTypesDetails';
