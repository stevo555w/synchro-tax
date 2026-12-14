'use client';

/**
 * @module features/accounting/account-plans/validation-form
 *
 * @description Sous-formulaire d'overlay réservé à la validation des
 * brouillons de plans comptables. Il expose les conséquences de la
 * publication, contrôle les prérequis visibles par l'administrateur et
 * soumet la mutation dédiée sans mélanger ce flux au formulaire d'édition.
 */

import * as React from 'react';
import { useTranslations } from 'next-intl';

import {
  ArrowUpRight01Icon,
  CheckmarkCircle02Icon,
  FileValidationIcon,
  InformationCircleIcon,
  Loading03Icon,
  Shield01Icon,
  UserCheck01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { useAccountPlan, useValidateAccountPlan } from '@/features/accounting/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

/**
 * Formulaire dédié au changement d'état `draft` → `validated`.
 *
 * @param props Props standard du formulaire d'overlay; exige le mode
 *   `edit` et l'identifiant du plan à valider.
 * @returns Formulaire de confirmation, état de chargement ou erreur explicite.
 */
export function AccountPlanValidationForm(props: ResourceFormProps): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');
  const id = props.id ?? '';
  const isEdit = props.mode === 'edit' && Boolean(id);
  const { session } = useAuth();
  const canManagePlans =
    session?.platformPermissions.has(PERMISSION.PLATFORM_MANAGE_REFERENCES) ?? false;
  const planQuery = useAccountPlan(id, { enabled: isEdit && canManagePlans });
  const validateMutation = useValidateAccountPlan();
  const [submitError, setSubmitError] = React.useState<Error | null>(null);

  if (!isEdit) {
    return <ErrorState error={t('form.missingId')} retryable={false} variant="compact" />;
  }

  if (!canManagePlans) {
    return (
      <ErrorState
        error={t('detail.validationForm.permissionDenied')}
        retryable={false}
        variant="compact"
      />
    );
  }

  if (planQuery.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (planQuery.isError || !planQuery.data) {
    return (
      <ErrorState
        error={planQuery.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void planQuery.refetch()}
        isPending={planQuery.isFetching}
        retryLabel={t('detail.retry')}
      />
    );
  }

  const plan = planQuery.data;
  const hasSourceReference = Boolean(plan.sourceReference?.trim());
  const hasHttpsSourceUrl = isHttpsUrl(plan.sourceUrl);
  const hasCompleteSource = hasSourceReference && hasHttpsSourceUrl;
  const isDraft = plan.status === 'draft';
  const isCreator = session?.user.id === plan.createdBy;
  const canValidate = isDraft && hasCompleteSource && !isCreator;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    if (!canValidate || validateMutation.isPending) return;

    try {
      await validateMutation.mutateAsync(plan.id);
      props.onSuccess();
    } catch (error) {
      setSubmitError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-h-full min-w-0 flex-col gap-5">
      <header className="space-y-1">
        <p className="text-muted-foreground text-sm">
          {t('detail.validationForm.description', { name: plan.name })}
        </p>
        <code className="text-muted-foreground block font-mono text-xs">
          {plan.code}@{plan.version}
        </code>
      </header>

      <section className="border-border bg-muted/30 space-y-3 rounded-lg border p-4">
        <h3 className="text-sm font-semibold">{t('detail.validationForm.effectsTitle')}</h3>
        <ul className="space-y-3 text-sm">
          {(['effectPublished', 'effectImmutable', 'effectSelectable'] as const).map((key) => (
            <li key={key} className="flex items-start gap-2.5">
              <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                className="text-primary mt-0.5 size-4 shrink-0"
                aria-hidden
              />
              <span className="text-muted-foreground">{t(`detail.validationForm.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">{t('detail.validationForm.sourceTitle')}</h3>
        {hasCompleteSource ? (
          <div className="border-border space-y-2 rounded-lg border p-3 text-sm">
            <p>
              <span className="text-muted-foreground">{t('detail.fields.sourceReference')}: </span>
              <span className="font-medium">{plan.sourceReference}</span>
            </p>
            <a
              href={plan.sourceUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex max-w-full items-center gap-1 break-all underline underline-offset-4"
            >
              {plan.sourceUrl}
              <HugeiconsIcon icon={ArrowUpRight01Icon} className="size-3.5 shrink-0" aria-hidden />
            </a>
          </div>
        ) : (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3">
            <p className="text-sm text-amber-700 dark:text-amber-300">
              <HugeiconsIcon
                icon={Shield01Icon}
                className="mr-1.5 inline size-4 shrink-0"
                aria-hidden
              />
              {t('detail.validation.requiresSource')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => setOverlayTarget({ mode: 'edit', id: plan.id }, true)}
              disabled={validateMutation.isPending}
            >
              {t('detail.validationForm.editSource')}
            </Button>
          </div>
        )}
      </section>

      {!isDraft ? (
        <div className="text-destructive border-destructive/25 bg-destructive/10 rounded-lg border p-3 text-sm">
          <HugeiconsIcon
            icon={InformationCircleIcon}
            className="mr-1.5 inline size-4 shrink-0"
            aria-hidden
          />
          {t('detail.validationForm.notDraft')}
        </div>
      ) : null}

      {isCreator ? (
        <div className="text-destructive border-destructive/25 bg-destructive/10 rounded-lg border p-3 text-sm">
          <HugeiconsIcon
            icon={UserCheck01Icon}
            className="mr-1.5 inline size-4 shrink-0"
            aria-hidden
          />
          {t('detail.validation.sameCreator')}
        </div>
      ) : null}

      {submitError ? <ErrorState error={submitError} retryable={false} variant="compact" /> : null}

      <DetailActionBar className="mt-auto">
        <Button
          type="button"
          variant="outline"
          onClick={props.onCancel}
          disabled={validateMutation.isPending}
        >
          {t('detail.actions.cancel')}
        </Button>
        <Button type="submit" disabled={!canValidate || validateMutation.isPending}>
          <HugeiconsIcon
            icon={validateMutation.isPending ? Loading03Icon : FileValidationIcon}
            className={validateMutation.isPending ? 'size-4 animate-spin' : 'size-4'}
            aria-hidden
          />
          {validateMutation.isPending
            ? t('detail.validationForm.submitting')
            : t('detail.actions.confirmValidate')}
        </Button>
      </DetailActionBar>
    </form>
  );
}

AccountPlanValidationForm.displayName = 'AccountPlanValidationForm';

/**
 * Accepte une URL source seulement si elle est bien formée et HTTPS.
 */
function isHttpsUrl(value: string | null): boolean {
  if (!value?.trim()) return false;

  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
