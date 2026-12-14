'use client';

/**
 * Fiche complète d’un jeu versionné de règles fiscales.
 *
 * Les métadonnées sont lues par UUID; les références pays, administration
 * et validateur sont résolues par leurs composants partagés. Le nom du
 * créateur vient de la réponse fiscale afin que les validateurs puissent
 * l'identifier sans accès à la fiche utilisateur complète.
 * Les mutations restent soumises aux contrôles d’état du serveur et demandent
 * confirmation avant exécution.
 */
import { useState } from 'react';
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  BankIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { PlatformRuleSetsControllerPublishResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { UserReferenceCell } from '@/components/tables/factory/user-reference-cell';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { ReferenceLink } from '@/components/tables/factory';
import { TaxRuleSetStatusBadge } from '@/features/tax/rules/rule-badges';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { useCountry, useTaxAuthority } from '@/features/reference/hooks';
import {
  useDeleteTaxRuleSet,
  usePublishTaxRuleSet,
  useReturnTaxRuleSetToDraft,
  useRetireTaxRuleSet,
  useSubmitTaxRuleSetForValidation,
  useTaxRuleSet,
} from '@/features/tax/hooks';
import { resourceOverlayPath } from '@/lib/constants/routes';

type RuleSetAction = 'submit' | 'returnToDraft' | 'publish' | 'retire' | 'delete';

/**
 * Charge et présente les métadonnées, références et commandes du jeu.
 *
 * @param props Identifiant et callbacks fournis par le registre d’overlay.
 * @returns État de chargement, erreur de lecture ou fiche et actions disponibles.
 */
export function TaxRuleSetDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.tax.ruleSets');
  const locale = useLocale();
  const query = useTaxRuleSet(id);
  const submit = useSubmitTaxRuleSetForValidation();
  const returnToDraft = useReturnTaxRuleSetToDraft();
  const publish = usePublishTaxRuleSet();
  const retire = useRetireTaxRuleSet();
  const remove = useDeleteTaxRuleSet();
  const [confirmAction, setConfirmAction] = useState<RuleSetAction | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);
  const [publishResult, setPublishResult] =
    useState<PlatformRuleSetsControllerPublishResponse | null>(null);

  const record = query.data;
  const country = useCountry(record?.countryCode ?? '', {
    enabled: Boolean(record?.countryCode),
  });
  const authority = useTaxAuthority(record?.authorityId ?? '', {
    enabled: Boolean(record?.authorityId),
  });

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

  const isPending =
    submit.isPending ||
    returnToDraft.isPending ||
    publish.isPending ||
    retire.isPending ||
    remove.isPending;

  const openConfirmation = (action: RuleSetAction) => {
    setActionError(null);
    setConfirmAction(action);
  };

  const confirmMutation = async () => {
    if (!confirmAction) return;
    setActionError(null);
    try {
      if (confirmAction === 'submit') {
        await submit.mutateAsync({ id: record.id });
      } else if (confirmAction === 'returnToDraft') {
        await returnToDraft.mutateAsync({ id: record.id });
      } else if (confirmAction === 'publish') {
        setPublishResult(await publish.mutateAsync({ id: record.id }));
      } else if (confirmAction === 'retire') {
        await retire.mutateAsync({ id: record.id });
      } else {
        await remove.mutateAsync({ id: record.id });
        setConfirmAction(null);
        onClose();
        return;
      }
      setConfirmAction(null);
    } catch (error) {
      setActionError(error instanceof Error ? error : new Error(t('actions.unexpectedError')));
    }
  };

  const status = record.status;
  const countryByCode = country.data ? { [country.data.code]: country.data } : {};
  const confirmationIsDestructive = confirmAction === 'delete' || confirmAction === 'retire';

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {query.isFetching && (
        <p className="text-muted-foreground text-sm" role="status">
          {t('detail.refreshing')}
        </p>
      )}

      <header className="bg-muted/30 flex min-w-0 items-center gap-4 rounded-xl p-4">
        <TaxAuthorityLogo
          src={authority.data?.logoUrl}
          alt={authority.data?.name ?? record.name}
          className="h-14 max-w-56"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={BankIcon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('singular')}
          </p>
          <h2 className="wrap-break-word text-xl font-semibold">{record.name}</h2>
          <div className="mt-1">
            <CountryCodeDisplay
              code={record.countryCode}
              countryByCode={countryByCode}
              displayLocale={locale}
              globalLabel={t('values.global')}
            />
          </div>
          <code className="text-muted-foreground mt-1 block truncate font-mono text-sm">
            {record.code} · v{record.version}
          </code>
        </div>
        <TaxRuleSetStatusBadge status={status} label={t(`statuses.${status}`)} />
      </header>

      {actionError && (
        <ErrorState error={actionError} retryable={false} variant="inline" className="max-w-none" />
      )}

      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="grid gap-4">
          <DetailField label={t('table.name')} value={record.name} />
          <DetailField label={t('form.code')} mono value={record.code} />
          <DetailField label={t('table.version')} value={`v${record.version}`} />
          <DetailField label={t('table.kind')}>
            <Badge
              variant="outline"
              className={
                record.isDemonstration
                  ? 'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                  : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }
            >
              {t(record.isDemonstration ? 'values.demonstration' : 'values.production')}
            </Badge>
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.jurisdiction')}>
        <dl className="grid gap-4">
          <DetailField label={t('table.country')}>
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
          </DetailField>
          <DetailField label={t('table.authority')}>
            {authority.data ? (
              <ReferenceLink
                href={resourceOverlayPath('reference.tax-authorities', {
                  mode: 'view',
                  id: authority.data.id,
                })}
                className="flex min-w-0 items-center gap-3"
              >
                <TaxAuthorityLogo
                  src={authority.data.logoUrl}
                  alt={authority.data.name}
                  className="h-9 max-w-32"
                  layout="intrinsic"
                  fallback={<HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />}
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{authority.data.name}</span>
                  <code className="text-muted-foreground block truncate font-mono text-xs">
                    {authority.data.code}
                  </code>
                </span>
              </ReferenceLink>
            ) : authority.isPending && record.authorityId ? (
              <span className="text-muted-foreground">{t('detail.resolvingAuthority')}</span>
            ) : record.authorityId ? (
              <span className="text-destructive">{t('values.authorityUnavailable')}</span>
            ) : (
              <span className="text-muted-foreground">{t('values.notSpecified')}</span>
            )}
          </DetailField>
        </dl>
        {country.isError && (
          <ErrorState error={country.error} retryable={false} variant="compact" className="mt-4" />
        )}
        {authority.isError && (
          <ErrorState
            error={authority.error}
            retryable={false}
            variant="compact"
            className="mt-4"
          />
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.source')}>
        <dl className="grid gap-4">
          <DetailField label={t('form.sourceReference')}>
            {record.sourceReference || (
              <span className="text-muted-foreground">{t('values.notSpecified')}</span>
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
              <span className="text-muted-foreground">{t('values.notSpecified')}</span>
            )}
          </DetailField>
          <DetailField label={t('table.publishedOn')}>
            {record.publishedOn ? (
              <DateDisplay value={record.publishedOn} locale={locale} variant="long" />
            ) : (
              <span className="text-muted-foreground">{t('values.notSpecified')}</span>
            )}
          </DetailField>
          <DetailField label={t('table.validDuring')}>
            {record.validDuring ? (
              <span className="flex flex-wrap items-center gap-2">
                <DateDisplay value={record.validDuring.from} locale={locale} variant="long" />
                <span aria-hidden>→</span>
                {record.validDuring.to ? (
                  <>
                    <DateDisplay value={record.validDuring.to} locale={locale} variant="long" />
                    <span className="text-muted-foreground text-xs">
                      {t('detail.exclusiveEnd')}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">{t('values.openEnded')}</span>
                )}
              </span>
            ) : (
              <span className="text-muted-foreground">{t('values.notSpecified')}</span>
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.validation')}>
        <dl className="grid gap-4">
          <DetailField label={t('detail.createdBy')}>
            <span className="text-sm">{record.createdByName ?? t('detail.userUnavailable')}</span>
          </DetailField>
          <DetailField label={t('detail.createdAt')}>
            <DateDisplay value={record.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={t('detail.validatedBy')}>
            <UserReferenceCell
              userId={record.validatedBy}
              automatedLabel={t('detail.notValidated')}
              unavailableLabel={t('detail.userUnavailable')}
            />
          </DetailField>
          <DetailField label={t('detail.validatedAt')}>
            {record.validatedAt ? (
              <DateDisplay value={record.validatedAt} locale={locale} variant="datetime" />
            ) : (
              <span className="text-muted-foreground">{t('detail.notValidated')}</span>
            )}
          </DetailField>
          {record.retiredAt && (
            <DetailField label={t('detail.retiredAt')}>
              <DateDisplay value={record.retiredAt} locale={locale} variant="datetime" />
            </DetailField>
          )}
        </dl>
      </DetailFieldSet>

      {publishResult && (
        <DetailFieldSet title={t('detail.sections.publicationResult')}>
          <div className="mb-4 flex flex-wrap gap-2">
            <Badge variant="outline">
              {t('detail.validationTotal', { count: publishResult.validation.total })}
            </Badge>
            <Badge variant="outline" className="gap-1.5">
              <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3.5" aria-hidden />
              {t('detail.validationPassed', { count: publishResult.validation.passed })}
            </Badge>
            <Badge variant={publishResult.validation.failed > 0 ? 'destructive' : 'outline'}>
              {t('detail.validationFailed', { count: publishResult.validation.failed })}
            </Badge>
          </div>
          {publishResult.validation.results.length > 0 && (
            <ul className="space-y-2">
              {publishResult.validation.results.map((result) => (
                <li
                  key={`${result.ruleId}:${result.testCaseId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <span className="font-medium">{result.name}</span>
                  <span className="flex items-center gap-2">
                    <Badge variant={result.passed ? 'outline' : 'destructive'}>
                      {t(result.passed ? 'detail.testPassed' : 'detail.testFailed')}
                    </Badge>
                    <code className="text-muted-foreground">
                      {result.actualAmount} / {result.expectedAmount}
                    </code>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </DetailFieldSet>
      )}

      <DetailActionBar className="flex-col-reverse sm:flex-row">
        {status === 'draft' && onEdit && (
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onEdit()}
            className="h-10 w-full gap-2 sm:w-auto"
          >
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
            {t('actions.edit')}
          </Button>
        )}
        {status === 'draft' && (
          <>
            <Button
              type="button"
              disabled={isPending}
              onClick={() => openConfirmation('submit')}
              className="h-10 w-full gap-2 sm:w-auto"
            >
              <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
              {t('actions.submit')}
            </Button>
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
          </>
        )}
        {status === 'in_validation' && (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => openConfirmation('returnToDraft')}
              className="h-10 w-full gap-2 sm:w-auto"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
              {t('actions.returnToDraft')}
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={() => openConfirmation('publish')}
              className="h-10 w-full gap-2 sm:w-auto"
            >
              <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
              {t('actions.publish')}
            </Button>
          </>
        )}
        {status === 'validated' && (
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={() => openConfirmation('retire')}
            className="h-10 w-full gap-2 sm:w-auto"
          >
            <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />
            {t('actions.retire')}
          </Button>
        )}
      </DetailActionBar>

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) {
            setConfirmAction(null);
            setActionError(null);
          }
        }}
        onConfirm={confirmMutation}
        isPending={isPending}
        title={t(`confirmations.${confirmAction ?? 'submit'}.title`)}
        description={t(`confirmations.${confirmAction ?? 'submit'}.description`, {
          name: record.name,
          code: record.code,
          version: record.version,
        })}
        confirmLabel={t(`actions.${confirmAction ?? 'submit'}`)}
        cancelLabel={t('actions.cancel')}
        variant={confirmationIsDestructive ? 'destructive' : 'default'}
      >
        {actionError && (
          <ErrorState error={actionError} retryable={false} variant="compact" className="mt-4" />
        )}
      </ConfirmDialog>
    </div>
  );
}

TaxRuleSetDetails.displayName = 'TaxRuleSetDetails';
