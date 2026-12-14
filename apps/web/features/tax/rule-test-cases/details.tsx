'use client';

/**
 * Fiche complète d’un scénario de test de règle fiscale.
 *
 * @module features/tax/rule-test-cases/details
 */
import { useState } from 'react';
import {
  BankIcon,
  Calendar03Icon,
  Delete02Icon,
  File02Icon,
  PencilEdit01Icon,
  Settings02Icon,
  TestTubeIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { MoneyAmount } from '@/components/common/money-amount';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { ReferenceLink } from '@/components/tables/factory';
import { useCountry } from '@/features/reference/hooks';
import {
  useDeleteTaxRuleTestCase,
  useTaxObligationType,
  useTaxRule,
  useTaxRuleSet,
  useTaxRuleTestCase,
} from '@/features/tax/hooks';
import { resourceOverlayPath } from '@/lib/constants/routes';

import { getExpectedTaxAmount, getSupportedTaxCurrency } from './presentation';
import { TaxRuleTestCaseRuleReference } from './rule-reference';
import { toJsonPreviewValue } from '@/components/common/json-value-preview';
import { TaxJsonValuePreview } from '../tax-json-value-preview';

/**
 * Charge un scénario, résout ses relations et présente les données testées.
 *
 * @param props Identifiant et callbacks transmis par le registre d’overlay.
 * @returns État de lecture, erreur explicite ou fiche et actions disponibles.
 */
export function TaxRuleTestCaseDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.tax.ruleTestCases');
  const locale = useLocale();
  const testCaseQuery = useTaxRuleTestCase(id);
  const record = testCaseQuery.data;
  const ruleQuery = useTaxRule(record?.ruleId ?? '', {
    enabled: Boolean(record?.ruleId),
  });
  const obligationTypeQuery = useTaxObligationType(ruleQuery.data?.obligationTypeId ?? '', {
    enabled: Boolean(ruleQuery.data?.obligationTypeId),
  });
  const ruleSetQuery = useTaxRuleSet(record?.ruleSetId ?? '', {
    enabled: Boolean(record?.ruleSetId),
  });
  const countryQuery = useCountry(ruleSetQuery.data?.countryCode ?? '', {
    enabled: Boolean(ruleSetQuery.data?.countryCode),
  });
  const remove = useDeleteTaxRuleTestCase();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (testCaseQuery.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (testCaseQuery.isError || !record) {
    return (
      <ErrorState
        error={testCaseQuery.error ?? t('detail.notFound')}
        title={t('detail.notFound')}
        onRetry={() => void testCaseQuery.refetch()}
        isPending={testCaseQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const canManage = ruleSetQuery.data?.status === 'draft';
  const amount = getExpectedTaxAmount(record.expected);
  const currency =
    getSupportedTaxCurrency(
      typeof ruleQuery.data?.formula.currency === 'string'
        ? ruleQuery.data.formula.currency
        : undefined,
    ) ?? getSupportedTaxCurrency(countryQuery.data?.defaultCurrency);
  const obligationType = obligationTypeQuery.data;
  const authority = obligationType?.authority;
  const confirmRemoval = async () => {
    try {
      await remove.mutateAsync({ id: record.id, idempotencyKey: crypto.randomUUID() });
      setConfirmDelete(false);
      onClose();
    } catch {
      // L’erreur reste affichée dans la confirmation ouverte.
    }
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {testCaseQuery.isFetching && (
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
          alt={obligationType?.label ?? record.name}
          className="h-14 max-w-56"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={File02Icon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('singular')}
          </p>
          <h2 className="wrap-break-word text-xl font-semibold">{record.name}</h2>
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant={canManage ? 'secondary' : 'outline'}>
              {t(canManage ? 'values.draft' : 'values.readOnly')}
            </Badge>
            <Badge variant="outline" className="gap-1.5">
              <HugeiconsIcon icon={Settings02Icon} className="size-3.5" aria-hidden />
              {t('values.inputCount', { count: Object.keys(record.inputs).length })}
            </Badge>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        {amount && (
          <Badge variant="outline" className="gap-1.5">
            <HugeiconsIcon icon={Settings02Icon} className="size-3.5" aria-hidden />
            {t('values.expectedAmount')}
          </Badge>
        )}
      </div>

      <DetailFieldSet title={t('detail.sections.references')}>
        <dl className="space-y-4">
          <DetailField label={t('table.rule')}>
            <TaxRuleTestCaseRuleReference id={record.ruleId} ruleSetRecord={ruleSetQuery.data} />
          </DetailField>
          {authority && (
            <DetailField label={t('table.authority')}>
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
            </DetailField>
          )}
          <DetailField label={t('table.createdAt')}>
            <span className="flex items-center gap-2">
              <HugeiconsIcon
                icon={Calendar03Icon}
                className="text-muted-foreground size-4"
                aria-hidden
              />
              <DateDisplay value={record.createdAt} locale={locale} />
            </span>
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
        {ruleQuery.isError && (
          <ErrorState
            error={ruleQuery.error}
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

      <DetailFieldSet title={t('detail.sections.inputs')}>
        {Object.keys(record.inputs).length > 0 ? (
          <TaxJsonValuePreview
            label={t('table.inputs')}
            value={toJsonPreviewValue(record.inputs)}
            currencyCode={
              typeof ruleQuery.data?.formula.currency === 'string'
                ? ruleQuery.data.formula.currency
                : countryQuery.data?.defaultCurrency
            }
            countries={countryQuery.data ? [countryQuery.data] : []}
          />
        ) : (
          <p className="text-muted-foreground text-sm">{t('values.emptyInputs')}</p>
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.expected')}>
        <div className="space-y-4">
          {amount && (
            <DetailField label={t('table.expectedAmount')}>
              {currency ? (
                <MoneyAmount amount={amount} currency={currency} locale={locale} size="lg" />
              ) : (
                <data value={amount} className="font-mono text-lg font-semibold tabular-nums">
                  {amount}
                </data>
              )}
            </DetailField>
          )}
          {Object.keys(record.expected).length > 0 && (
            <TaxJsonValuePreview
              label={t('table.expected')}
              value={toJsonPreviewValue(record.expected)}
              currencyCode={
                typeof ruleQuery.data?.formula.currency === 'string'
                  ? ruleQuery.data.formula.currency
                  : countryQuery.data?.defaultCurrency
              }
              countries={countryQuery.data ? [countryQuery.data] : []}
            />
          )}
        </div>
      </DetailFieldSet>

      {countryQuery.isError && (
        <ErrorState
          error={countryQuery.error}
          retryable={false}
          variant="compact"
          className="max-w-none"
        />
      )}

      {onEdit && (
        <DetailActionBar className="flex-col-reverse sm:flex-row">
          <Button
            type="button"
            variant="outline"
            onClick={() => onEdit('test')}
            disabled={remove.isPending}
            className="h-10 w-full gap-2 sm:w-auto"
          >
            <HugeiconsIcon icon={TestTubeIcon} className="size-4" aria-hidden />
            {t('actions.test')}
          </Button>
          {canManage && (
            <>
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
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  remove.reset();
                  setConfirmDelete(true);
                }}
                disabled={remove.isPending}
                className="h-10 w-full gap-2 sm:w-auto"
              >
                <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
                {t('actions.delete')}
              </Button>
            </>
          )}
        </DetailActionBar>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setConfirmDelete(false);
        }}
        onConfirm={confirmRemoval}
        title={t('confirmations.delete.title')}
        description={t('confirmations.delete.description', { label: record.name })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
        isPending={remove.isPending}
      >
        {remove.isError && (
          <ErrorState
            error={remove.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </div>
  );
}

TaxRuleTestCaseDetails.displayName = 'TaxRuleTestCaseDetails';
