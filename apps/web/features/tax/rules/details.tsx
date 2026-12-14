'use client';

/**
 * Fiche complète d’une règle fiscale.
 *
 * Les relations vers le jeu de règles, le pays et le type d’obligation sont
 * résolues par leurs queries de référence. Les expressions métier restent
 * des objets JSON déclaratifs et sont présentées dans leur structure.
 *
 * @module features/tax/rules/details
 */
import { useMemo, useState } from 'react';
import { BankIcon, Delete02Icon, File02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Can } from '@/components/common/permission-gate';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { toJsonPreviewValue } from '@/components/common/json-value-preview';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { ReferenceLink } from '@/components/tables/factory';
import { useCountry } from '@/features/reference/hooks';
import {
  useDeleteTaxRule,
  useTaxObligationType,
  useTaxRule,
  useTaxRuleSet,
} from '@/features/tax/hooks';
import { PERMISSION } from '@/lib/constants/permissions';
import { resourceOverlayPath } from '@/lib/constants/routes';
import { useAuth } from '@/providers/auth-provider';

import { TaxJsonValuePreview } from '../tax-json-value-preview';
import { TaxRuleApplicabilityBadges, TaxRuleScheduleBadge } from './rule-badges';
import { TaxRuleSetReference } from './rule-set-reference';

/**
 * Charge une règle et présente ses références, expressions et actions.
 *
 * @param props Identifiant et callbacks transmis par le registre d’overlay.
 * @returns État de lecture, erreur explicite ou fiche détaillée et actions.
 */
export function TaxRuleDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.tax.rules');
  const locale = useLocale();
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const ruleQuery = useTaxRule(id);
  const record = ruleQuery.data;
  const ruleSetQuery = useTaxRuleSet(record?.ruleSetId ?? '', {
    enabled: Boolean(record?.ruleSetId),
  });
  const obligationTypeQuery = useTaxObligationType(record?.obligationTypeId ?? '', {
    enabled: Boolean(record?.obligationTypeId),
  });
  const countryQuery = useCountry(ruleSetQuery.data?.countryCode ?? '', {
    enabled: Boolean(ruleSetQuery.data?.countryCode),
  });
  const remove = useDeleteTaxRule();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  const countryByCode = useMemo(
    () => (countryQuery.data ? { [countryQuery.data.code]: countryQuery.data } : {}),
    [countryQuery.data],
  );

  if (ruleQuery.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (ruleQuery.isError || !record) {
    return (
      <ErrorState
        error={ruleQuery.error ?? t('detail.notFound')}
        title={t('detail.notFound')}
        onRetry={() => void ruleQuery.refetch()}
        isPending={ruleQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const canManage = ruleSetQuery.data?.status === 'draft';
  const obligationType = obligationTypeQuery.data;
  const authority = obligationType?.authority;
  const confirmRemoval = async () => {
    setDeleteError(null);
    try {
      await remove.mutateAsync({ id: record.id });
      setConfirmDelete(false);
      onClose();
    } catch (error) {
      setDeleteError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {ruleQuery.isFetching && (
        <p className="text-muted-foreground text-sm" role="status">
          {t('detail.refreshing')}
        </p>
      )}
      {remove.isError && !confirmDelete && (
        <ErrorState error={remove.error} retryable={false} variant="compact" />
      )}

      <header className="bg-muted/30 flex min-w-0 flex-wrap items-center gap-3 rounded-xl p-4">
        <TaxAuthorityLogo
          src={obligationType?.logoUrl}
          fallbackSrcs={[authority?.logoUrl]}
          alt={obligationType?.label ?? record.obligationLabel}
          className="h-14 max-w-64"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={File02Icon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('singular')}
          </p>
          <h2 className="wrap-break-word text-xl font-semibold">{record.obligationLabel}</h2>
          <code className="text-muted-foreground mt-1 block truncate font-mono text-sm">
            {record.obligationCode}
          </code>
        </div>
      </header>

      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('table.obligationType')}>
            {obligationTypeQuery.data ? (
              <ReferenceLink
                href={resourceOverlayPath('tax.obligation-types', {
                  mode: 'view',
                  id: obligationTypeQuery.data.id,
                })}
                className="inline-flex flex-col"
              >
                <span className="font-medium">{obligationTypeQuery.data.label}</span>
                <code className="text-muted-foreground font-mono text-xs">
                  {obligationTypeQuery.data.code}
                </code>
              </ReferenceLink>
            ) : obligationTypeQuery.isPending ? (
              <span className="text-muted-foreground">{t('values.resolvingObligationType')}</span>
            ) : (
              <span>
                {record.obligationLabel} · {record.obligationCode}
              </span>
            )}
          </DetailField>
          <DetailField label={t('table.ruleSet')}>
            {ruleSetQuery.data ? (
              <TaxRuleSetReference id={record.ruleSetId} record={ruleSetQuery.data} />
            ) : ruleSetQuery.isPending ? (
              <span className="text-muted-foreground">{t('values.resolvingRuleSet')}</span>
            ) : (
              <span className="text-destructive">{t('values.ruleSetUnavailable')}</span>
            )}
          </DetailField>
          <DetailField label={t('table.createdAt')}>
            <DateDisplay value={record.createdAt} locale={locale} />
          </DetailField>
        </dl>
        {ruleSetQuery.isError && (
          <ErrorState
            error={ruleSetQuery.error}
            retryable={false}
            variant="compact"
            className="mt-4"
          />
        )}
        {obligationTypeQuery.isError && (
          <ErrorState
            error={obligationTypeQuery.error}
            retryable={false}
            variant="compact"
            className="mt-4"
          />
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.jurisdiction')}>
        <dl className="space-y-4">
          <DetailField label={t('table.country')}>
            {ruleSetQuery.data ? (
              <ReferenceLink
                href={resourceOverlayPath('reference.countries', {
                  mode: 'view',
                  id: ruleSetQuery.data.countryCode,
                })}
                className="inline-flex"
              >
                <CountryCodeDisplay
                  code={ruleSetQuery.data.countryCode}
                  countryByCode={countryByCode}
                  displayLocale={locale}
                  globalLabel={t('values.supranational')}
                />
              </ReferenceLink>
            ) : (
              <span className="text-muted-foreground">{t('values.notSpecified')}</span>
            )}
          </DetailField>
          <DetailField label={t('table.authority')}>
            {authority ? (
              <ReferenceLink
                href={resourceOverlayPath('reference.tax-authorities', {
                  mode: 'view',
                  id: authority.id,
                })}
                className="flex min-w-0 items-center gap-3"
              >
                <TaxAuthorityLogo
                  src={authority.logoUrl}
                  alt={authority.name}
                  className="h-10 max-w-48"
                  layout="intrinsic"
                  fallback={<HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />}
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{authority.name}</span>
                  <code className="text-muted-foreground block truncate font-mono text-xs">
                    {authority.code}
                  </code>
                </span>
              </ReferenceLink>
            ) : obligationTypeQuery.isPending ? (
              <span className="text-muted-foreground">{t('values.resolvingObligationType')}</span>
            ) : (
              <span className="text-muted-foreground">{t('values.notSpecified')}</span>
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

      <DetailFieldSet title={t('detail.sections.periodicity')}>
        <DetailField label={t('detail.obligationFrequency')}>
          <TaxRuleScheduleBadge
            dueDateRule={record.dueDateRule}
            frequency={obligationType?.frequency}
          />
        </DetailField>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.applicability')}>
        <div className="space-y-4">
          <TaxRuleApplicabilityBadges
            applicability={record.applicability}
            countries={countryQuery.data ? [countryQuery.data] : []}
          />
          <DetailField label={t('detail.applicabilityExpression')}>
            <TaxJsonValuePreview
              label={t('table.applicability')}
              value={toJsonPreviewValue(record.applicability)}
              countries={countryQuery.data ? [countryQuery.data] : []}
            />
          </DetailField>
        </div>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.calculation')}>
        <div className="space-y-5">
          <DetailField label={t('table.formula')}>
            <TaxJsonValuePreview
              label={t('table.formula')}
              value={toJsonPreviewValue(record.formula)}
              currencyCode={countryQuery.data?.defaultCurrency}
              countries={countryQuery.data ? [countryQuery.data] : []}
            />
          </DetailField>
          <DetailField label={t('table.dueDate')}>
            <TaxJsonValuePreview
              label={t('table.dueDate')}
              value={toJsonPreviewValue(record.dueDateRule)}
              countries={countryQuery.data ? [countryQuery.data] : []}
            />
          </DetailField>
        </div>
      </DetailFieldSet>

      <Can session={permissionSession} permission={PERMISSION.PLATFORM_VALIDATE_RULES}>
        {canManage && (
          <DetailActionBar className="flex-col-reverse sm:flex-row">
            {onEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onEdit()}
                disabled={remove.isPending}
                className="h-10 w-full gap-2 sm:w-auto"
              >
                <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
                {t('actions.edit')}
              </Button>
            )}
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                remove.reset();
                setDeleteError(null);
                setConfirmDelete(true);
              }}
              disabled={remove.isPending}
              className="h-10 w-full gap-2 sm:w-auto"
            >
              <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
              {t('actions.delete')}
            </Button>
          </DetailActionBar>
        )}
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={(open) => {
            if (!open && !remove.isPending) setConfirmDelete(false);
          }}
          onConfirm={confirmRemoval}
          title={t('confirmations.delete.title')}
          description={t('confirmations.delete.description', {
            label: record.obligationLabel,
          })}
          confirmLabel={t('actions.delete')}
          cancelLabel={t('actions.cancel')}
          variant="destructive"
          isPending={remove.isPending}
        >
          {deleteError && <ErrorState error={deleteError} retryable={false} variant="compact" />}
        </ConfirmDialog>
      </Can>
    </div>
  );
}

TaxRuleDetails.displayName = 'TaxRuleDetails';
