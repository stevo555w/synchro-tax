'use client';

import * as React from 'react';
import type { PlatformOrganizationsControllerFindByIdResponse } from '@workspace/contracts';
import { Award02Icon, Cancel01Icon, Globe02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { Textarea } from '@workspace/ui/components/textarea';
import { useTranslations } from 'next-intl';

import { ErrorState } from '@/components/common/error-state';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormAlert } from '@/components/form/form-alert';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { Spinner } from '@/components/common/loading';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceFormProps } from '@/components/layout/resource-overlay';
import {
  usePlatformOrganization,
  usePlatformOrganizationForceUnpublish,
  usePlatformOrganizationUpdateFeature,
} from '@/features/organizations/hooks/use-platform';
import { toApiError } from '@/lib/api/errors';

type OrganizationFormView = 'feature' | 'unpublish';

/** Formulaires de curation Marketplace intégrés à l'overlay organisation. */
export function OrganizationForm({
  mode,
  id,
  formView,
  onCancel,
  onSuccess,
}: ResourceFormProps): React.JSX.Element {
  const tableT = useTranslations('admin.organizations.table');
  const detailT = useTranslations('admin.organizationAudits.organizations.detail');
  const authT = useTranslations('auth');
  const query = usePlatformOrganization(id ?? '');

  if (mode !== 'edit' || !id) {
    return <ErrorState error={tableT('dialogs.actionUnavailable')} retryable={false} />;
  }

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={detailT('loading')}
        description={detailT('loadingDescription')}
      />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? detailT('loadError')}
        title={authT('organizationNotFound.title')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={tableT('actions.retry')}
      />
    );
  }

  return (
    <OrganizationFormBody
      key={`${query.data.id}:${formView ?? 'feature'}`}
      organization={query.data}
      formView={formView}
      onCancel={onCancel}
      onSuccess={onSuccess}
    />
  );
}

function OrganizationFormBody({
  organization,
  formView,
  onCancel,
  onSuccess,
}: {
  organization: PlatformOrganizationsControllerFindByIdResponse;
  formView?: string;
  onCancel: () => void;
  onSuccess: () => void;
}): React.JSX.Element {
  const tableT = useTranslations('admin.organizations.table');
  const view: OrganizationFormView = formView === 'unpublish' ? 'unpublish' : 'feature';
  const [isFeatured, setIsFeatured] = React.useState(organization.isFeatured);
  const [sortOrder, setSortOrder] = React.useState(String(organization.sortOrder));
  const [reason, setReason] = React.useState('');
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const hasAttemptedSubmit = React.useRef(false);
  const updateFeature = usePlatformOrganizationUpdateFeature({ onSuccess });
  const forceUnpublish = usePlatformOrganizationForceUnpublish({ onSuccess });
  const isPending = updateFeature.isPending || forceUnpublish.isPending;
  const parsedSortOrder = Number(sortOrder);
  const trimmedReason = reason.trim();
  const isFeatureForm = view === 'feature';
  const title = isFeatureForm ? tableT('dialogs.feature.title') : tableT('dialogs.unpublish.title');
  const description = isFeatureForm
    ? tableT('dialogs.feature.description', { organization: organization.legalName })
    : tableT('dialogs.unpublish.description', { organization: organization.legalName });
  const submitLabel = isFeatureForm
    ? tableT('dialogs.feature.submit')
    : tableT('dialogs.unpublish.submit');
  const pendingLabel = isFeatureForm
    ? tableT('dialogs.feature.saving')
    : tableT('dialogs.unpublish.submitting');
  const mutationError = isFeatureForm ? updateFeature.error : forceUnpublish.error;

  const getValidationError = (nextSortOrder: string, nextReason: string) => {
    if (isFeatureForm) {
      const parsed = Number(nextSortOrder);
      return nextSortOrder.trim() === '' ||
        !Number.isInteger(parsed) ||
        parsed < 0 ||
        parsed > 32767
        ? tableT('dialogs.feature.sortOrderInvalid')
        : null;
    }
    const trimmed = nextReason.trim();
    return trimmed.length < 3 || trimmed.length > 500
      ? tableT('dialogs.unpublish.reasonInvalid')
      : null;
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;

    const nextValidationError = getValidationError(sortOrder, reason);
    setValidationError(nextValidationError);
    if (nextValidationError) {
      hasAttemptedSubmit.current = true;
      return;
    }

    if (isFeatureForm) {
      updateFeature.mutate({
        id: organization.id,
        body: { isFeatured, sortOrder: parsedSortOrder },
      });
      return;
    }

    forceUnpublish.mutate({
      id: organization.id,
      body: { reason: trimmedReason },
    });
  };

  return (
    <form className="flex min-h-full min-w-0 flex-col gap-6" noValidate onSubmit={submit}>
      <header className="min-w-0 border-b pb-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-muted-foreground mt-1 text-sm">{description}</p>
      </header>

      {isFeatureForm ? (
        <>
          <BooleanSetting
            id="organization-featured"
            label={tableT('dialogs.feature.featured')}
            description={tableT('dialogs.feature.featuredDescription')}
            checked={isFeatured}
            onCheckedChange={setIsFeatured}
            disabled={isPending}
          />
          <FormField
            id="organization-sort-order"
            label={tableT('dialogs.feature.sortOrder')}
            description={tableT('dialogs.feature.sortOrderDescription')}
            error={validationError ?? undefined}
            variant="underline"
          >
            <Input
              id="organization-sort-order"
              type="number"
              min={0}
              max={32767}
              step={1}
              value={sortOrder}
              onChange={(event) => {
                const value = event.target.value;
                setSortOrder(value);
                if (hasAttemptedSubmit.current) {
                  setValidationError(getValidationError(value, reason));
                }
              }}
              disabled={isPending}
              className="h-10"
              required
            />
          </FormField>
        </>
      ) : (
        <FormField
          id="organization-unpublish-reason"
          label={tableT('dialogs.unpublish.reason')}
          description={tableT('dialogs.unpublish.reasonHint')}
          error={validationError ?? undefined}
          required
          variant="underline"
        >
          <Textarea
            id="organization-unpublish-reason"
            value={reason}
            onChange={(event) => {
              const value = event.target.value;
              setReason(value);
              if (hasAttemptedSubmit.current) {
                setValidationError(getValidationError(sortOrder, value));
              }
            }}
            placeholder={tableT('dialogs.unpublish.reasonPlaceholder')}
            minLength={3}
            maxLength={500}
            rows={4}
            disabled={isPending}
            required
          />
        </FormField>
      )}

      {mutationError ? <FormAlert alert={toApiError(mutationError)} /> : null}

      <div className="border-border/70 bg-background/95 sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
          className="h-10 min-w-28 gap-2"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {tableT('dialogs.feature.cancel')}
        </Button>
        <Button
          type="submit"
          variant={isFeatureForm ? 'default' : 'destructive'}
          disabled={isPending}
          className="h-10 min-w-28 gap-2"
          aria-busy={isPending}
        >
          {isPending ? (
            <Spinner size="sm" ariaLabel={pendingLabel} />
          ) : (
            <HugeiconsIcon
              icon={isFeatureForm ? Award02Icon : Globe02Icon}
              className="size-4"
              aria-hidden
            />
          )}
          {isPending ? pendingLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}
