'use client';

/**
 * Fiche d’administration d’un régime fiscal.
 *
 * Le catalogue décrit uniquement une référence d’assujettissement. Les
 * règles, taux, sources juridiques et dates d’application appartiennent aux
 * jeux de règles versionnés. Le code et le pays restent immuables après
 * création; l’activation contrôle uniquement la disponibilité de nouvelles
 * affectations.
 */
import { useMemo, useState } from 'react';
import {
  CheckmarkCircle02Icon,
  Flag02Icon,
  PencilEdit01Icon,
  RefreshIcon,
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
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { ReferenceLink } from '@/components/tables/factory';
import { useCountry } from '@/features/reference/hooks';
import { useTaxRegime, useUpdateTaxRegime } from '@/features/tax/hooks';
import type { Locale } from '@/i18n/routing';
import { resourceOverlayPath } from '@/lib/constants/routes';

/**
 * Charge et présente la fiche plateforme d’un régime fiscal.
 *
 * @param props Identifiant et callbacks du registre d’overlay.
 * @returns État de chargement, erreur ou fiche avec actions d’administration.
 */
export function TaxRegimeDetails({ id, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.tax.regimes');
  const locale = useLocale() as Locale;
  const query = useTaxRegime(id);
  const update = useUpdateTaxRegime();
  const [confirmActivation, setConfirmActivation] = useState<boolean | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);
  const regime = query.data;
  const countryQuery = useCountry(regime?.countryCode ?? '', {
    enabled: Boolean(regime?.countryCode),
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

  if (query.isError || !regime) {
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

  const toggleActivation = async () => {
    if (confirmActivation === null) return;
    setActionError(null);
    try {
      await update.mutateAsync({
        id: regime.id,
        body: { isActive: confirmActivation },
        idempotencyKey: crypto.randomUUID(),
      });
      setConfirmActivation(null);
    } catch (error) {
      setActionError(error instanceof Error ? error : new Error(t('actions.unexpectedError')));
    }
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {query.isFetching && (
        <p className="text-muted-foreground text-sm" role="status">
          {t('detail.refreshing')}
        </p>
      )}
      {actionError && (
        <ErrorState error={actionError} retryable={false} variant="inline" className="max-w-none" />
      )}

      <header className="bg-muted/30 flex min-w-0 items-center gap-4 rounded-xl p-4">
        <div className="bg-primary/10 text-primary flex size-14 shrink-0 items-center justify-center rounded-full">
          <HugeiconsIcon icon={Flag02Icon} className="size-6" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('singular')}
          </p>
          <h2 className="wrap-break-word text-xl font-semibold">{regime.label}</h2>
          <code className="text-muted-foreground mt-1 block truncate font-mono text-sm">
            {regime.code}
          </code>
        </div>
        <BooleanBadge
          enabled={regime.isActive}
          enabledLabel={t('values.active')}
          disabledLabel={t('values.inactive')}
        />
      </header>

      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="grid gap-4">
          <DetailField label={t('table.code')} mono value={regime.code} />
          <DetailField label={t('table.label')} value={regime.label} />
          <DetailField label={t('table.status')}>
            <BooleanBadge
              enabled={regime.isActive}
              enabledLabel={t('values.active')}
              disabledLabel={t('values.inactive')}
            />
          </DetailField>
          <DetailField label={t('table.description')}>
            {regime.description ? (
              <p className="whitespace-pre-line text-sm">{regime.description}</p>
            ) : (
              <span className="text-muted-foreground text-sm">{t('values.noDescription')}</span>
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.jurisdiction')}>
        <dl className="grid gap-4">
          <DetailField label={t('table.country')}>
            {regime.countryCode ? (
              <ReferenceLink
                href={resourceOverlayPath('reference.countries', {
                  mode: 'view',
                  id: regime.countryCode,
                })}
                className="inline-flex"
              >
                <CountryCodeDisplay
                  code={regime.countryCode}
                  countryByCode={countryByCode}
                  displayLocale={locale}
                  globalLabel={t('values.global')}
                />
              </ReferenceLink>
            ) : (
              <Badge variant="outline">{t('values.global')}</Badge>
            )}
          </DetailField>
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

      <DetailFieldSet title={t('detail.sections.history')}>
        <dl className="grid gap-4">
          <DetailField label={t('table.createdAt')}>
            <DateDisplay value={regime.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={t('table.updatedAt')}>
            <DateDisplay value={regime.updatedAt} locale={locale} variant="datetime" />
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
        <Button
          type="button"
          variant={regime.isActive ? 'destructive' : 'default'}
          disabled={update.isPending}
          onClick={() => {
            update.reset();
            setActionError(null);
            setConfirmActivation(!regime.isActive);
          }}
          className="h-10 w-full gap-2 sm:w-auto"
        >
          <HugeiconsIcon
            icon={regime.isActive ? CheckmarkCircle02Icon : RefreshIcon}
            className="size-4"
            aria-hidden
          />
          {t(regime.isActive ? 'actions.deactivate' : 'actions.activate')}
        </Button>
      </DetailActionBar>

      <ConfirmDialog
        open={confirmActivation !== null}
        onOpenChange={(open) => {
          if (!open && !update.isPending) setConfirmActivation(null);
        }}
        onConfirm={toggleActivation}
        isPending={update.isPending}
        title={t(
          confirmActivation ? 'confirmations.activate.title' : 'confirmations.deactivate.title',
        )}
        description={t(
          confirmActivation
            ? 'confirmations.activate.description'
            : 'confirmations.deactivate.description',
          { label: regime.label },
        )}
        confirmLabel={t(confirmActivation ? 'actions.activate' : 'actions.deactivate')}
        cancelLabel={t('actions.cancel')}
        variant={confirmActivation ? 'default' : 'destructive'}
      >
        {update.error && (
          <ErrorState error={update.error} retryable={false} variant="compact" className="mt-4" />
        )}
      </ConfirmDialog>
    </div>
  );
}

TaxRegimeDetails.displayName = 'TaxRegimeDetails';
