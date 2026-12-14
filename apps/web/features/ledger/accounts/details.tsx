'use client';

/**
 * @module features/ledger/ledger-accounts/details
 *
 * @description Fiche overlay des comptes du grand livre pour les portées
 * plateforme et organisation. Les références du compte parent, du plan et
 * du pays restent dans l'overlay courant. Les actions d'écriture suivent la
 * propriété du compte, les permissions et l'état de son plan.
 */

import * as React from 'react';
import { Cancel01Icon, Delete02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { UnavailableValue } from '@/components/common/unavailable-value';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import { useOrganizationAccountPlan } from '@/features/accounting/hooks';
import { useEnabledCountries } from '@/features/reference/hooks';
import {
  useDeletePlatformLedgerAccount,
  useDisableOrganizationLedgerAccount,
  useLedgerAccount,
  usePlatformLedgerAccount,
} from '@/features/ledger/hooks';
import type { Locale } from '@/i18n/routing';
import { resourceOverlayPath } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { useAuth } from '@/providers/auth-provider';

import { LedgerPlanScopeAvatar } from './plan-scope-avatar';
import { isPlatformLedgerAccount, type LedgerAccountRow } from './table/types';
import {
  getLedgerAccountClassPresentation,
  LEDGER_ACCOUNT_KIND_PRESENTATION,
} from './table/columns';

/** Props génériques du détail et portée API. */
export interface LedgerAccountDetailsProps extends ResourceDetailsProps {
  /** Distingue les endpoints et les permissions. */
  scope: 'platform' | 'organization';
}

/**
 * Charge un compte via l'endpoint de la portée courante.
 *
 * @param props Identifiant, callbacks d'overlay et portée.
 * @returns La fiche, son état de chargement ou son état d'erreur.
 */
export function LedgerAccountDetails({
  scope,
  id,
  onEdit,
  onClose,
}: LedgerAccountDetailsProps): React.JSX.Element {
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');
  const platformQuery = usePlatformLedgerAccount(id, { enabled: scope === 'platform' });
  const organizationQuery = useLedgerAccount(id, { enabled: scope === 'organization' });
  const query = scope === 'platform' ? platformQuery : organizationQuery;

  if (query.isPending) {
    return <LoadingState variant="centered" label={t('details.loading')} />;
  }
  if (query.error) {
    return (
      <ErrorState
        error={query.error}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
      />
    );
  }
  if (!query.data) return <ErrorState error={new Error(t('details.notFound'))} retryable={false} />;

  return (
    <LedgerAccountDetailsBody
      scope={scope}
      account={query.data as LedgerAccountRow}
      onEdit={onEdit}
      onClose={onClose}
    />
  );
}

function LedgerAccountDetailsBody({
  scope,
  account,
  onEdit,
  onClose,
}: {
  scope: 'platform' | 'organization';
  account: LedgerAccountRow;
  onEdit?: (formView?: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');
  const planT = useTranslations('admin.reference.accountPlans');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const { session } = useAuth();
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [mutationError, setMutationError] = React.useState<Error | null>(null);
  const deleteAccount = useDeletePlatformLedgerAccount();
  const disableAccount = useDisableOrganizationLedgerAccount();
  const organizationPlan = useOrganizationAccountPlan({ enabled: scope === 'organization' });
  const plan = scope === 'organization' ? organizationPlan.data?.accountPlan : null;
  const planCountryCode = isPlatformLedgerAccount(account)
    ? account.planCountryCode
    : (plan?.countryCode ?? null);
  const countries = useEnabledCountries({ enabled: Boolean(planCountryCode) });
  const country = (countries.data ?? []).find((item) => item.code === planCountryCode);
  const countryName = country
    ? getLocalizedCountryName(
        country.code,
        locale,
        locale.startsWith('fr') ? country.nameFr : country.nameEn,
      )
    : planCountryCode;
  const hasPlan = isPlatformLedgerAccount(account) || Boolean(plan);
  const platformPermission =
    session?.platformPermissions.has(PERMISSION.PLATFORM_MANAGE_REFERENCES) ?? false;
  const organizationId = session?.currentOrganizationId;
  const organizationPermission = organizationId
    ? (session?.organizationPermissions[organizationId] ?? []).includes(PERMISSION.ACCOUNTING_WRITE)
    : false;
  const platformMutable =
    isPlatformLedgerAccount(account) && account.planStatus === 'draft' && platformPermission;
  const organizationMutable = account.origin === 'custom' && organizationPermission;
  const canEdit =
    (scope === 'platform' && platformMutable) || (scope === 'organization' && organizationMutable);
  const canDelete = scope === 'platform' && platformMutable;
  const canDisable = scope === 'organization' && organizationMutable && account.isActive;
  const isPending = deleteAccount.isPending || disableAccount.isPending;
  const kindPresentation = LEDGER_ACCOUNT_KIND_PRESENTATION[account.kind];
  const classPresentation = getLedgerAccountClassPresentation(account.class);

  const confirmAction = async (): Promise<void> => {
    setMutationError(null);
    try {
      if (scope === 'platform') await deleteAccount.mutateAsync(account.id);
      else await disableAccount.mutateAsync(account.id);
      setConfirmOpen(false);
      onClose();
    } catch (error) {
      setMutationError(error instanceof Error ? error : new Error(t('actions.actionFailed')));
    }
  };
  const actionTitle =
    scope === 'platform' ? t('actions.deleteConfirmTitle') : t('actions.disableConfirmTitle');
  const actionDescription =
    scope === 'platform'
      ? t('actions.deleteConfirmDescription', { number: account.number, label: account.label })
      : t('actions.disableConfirmDescription', { number: account.number, label: account.label });
  const parentAccountHref =
    pathname.endsWith('/accounting/accounts') ||
    /\/accounting\/plans\/[^/]+\/accounts$/.test(pathname)
      ? `?view=${encodeURIComponent(account.parentId ?? '')}`
      : resourceOverlayPath(
          scope === 'platform' ? 'ledger.platform.accounts' : 'ledger.organization.accounts',
          { mode: 'view', id: account.parentId ?? '' },
        );

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {mutationError ? (
        <ErrorState error={mutationError} retryable={false} variant="inline" />
      ) : null}
      {countries.error ? (
        <ErrorState
          error={countries.error}
          onRetry={() => void countries.refetch()}
          isPending={countries.isFetching}
          variant="inline"
        />
      ) : null}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`inline-flex size-8 shrink-0 items-center justify-center rounded-sm border font-mono text-sm font-bold ${classPresentation.badgeClassName}`}
          >
            {account.class}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-xl font-semibold">{account.label}</h2>
            <code className="text-muted-foreground mt-1 block font-mono text-sm">
              {account.number}
            </code>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={`gap-1.5 rounded-full border ${kindPresentation.badgeClassName}`}>
            <HugeiconsIcon icon={kindPresentation.icon} className="size-3.5" aria-hidden />
            {t(`kinds.${account.kind}`)}
          </Badge>
          <BooleanBadge
            enabled={account.isActive}
            enabledLabel={t('values.active')}
            disabledLabel={t('values.inactive')}
          />
        </div>
      </header>

      <DetailFieldSet title={t('details.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('fields.number')} value={account.number} mono />
          <DetailField label={t('fields.label')} value={account.label} />
          <DetailField label={t('fields.class')}>
            <span
              className={`inline-flex size-7 items-center justify-center rounded-sm border font-mono text-xs ${classPresentation.badgeClassName}`}
            >
              {account.class}
            </span>
          </DetailField>
          <DetailField label={t('fields.kind')} value={t(`kinds.${account.kind}`)} />
          <DetailField label={t('fields.parent')}>
            {!account.parentId ? (
              <UnavailableValue label={t('values.noParent')} />
            ) : account.parentNumber && account.parentLabel ? (
              <ReferenceLink
                href={parentAccountHref}
                className="text-primary inline-flex min-w-0 max-w-full items-center gap-1 hover:underline"
              >
                <code className="shrink-0 font-mono">{account.parentNumber}</code>
                <span className="truncate"> — {account.parentLabel}</span>
              </ReferenceLink>
            ) : (
              <UnavailableValue label={t('values.parentUnavailable')} />
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('details.sections.references')}>
        <dl className="space-y-4">
          {isPlatformLedgerAccount(account) ? (
            <DetailField label={t('fields.plan')}>
              <ReferenceLink
                href={resourceOverlayPath('accounting.plans', { mode: 'view', id: account.planId })}
                className="inline-flex w-full min-w-0 max-w-full items-center gap-2"
              >
                <LedgerPlanScopeAvatar
                  countryCode={account.planCountryCode}
                  countryLogoUrl={country?.logoUrl}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <code className="font-mono text-xs">{account.planCode}</code>
                  <span className="truncate">{account.planName}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {countryName ?? planT('values.supranational')}
                  </span>
                </span>
                <Badge variant="outline" className="shrink-0">
                  {planT(`statuses.${account.planStatus}`)}
                </Badge>
              </ReferenceLink>
            </DetailField>
          ) : organizationPlan.isPending ? (
            <DetailField label={t('fields.plan')} value={t('details.planLoading')} />
          ) : plan ? (
            <DetailField label={t('fields.plan')}>
              <ReferenceLink
                href={resourceOverlayPath('accounting.organization.plans', {
                  mode: 'view',
                  id: plan.id,
                })}
                className="inline-flex w-full min-w-0 max-w-full items-center gap-2"
              >
                <LedgerPlanScopeAvatar
                  countryCode={plan.countryCode}
                  countryLogoUrl={country?.logoUrl}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{plan.name}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {countryName ?? planT('values.supranational')}
                  </span>
                </span>
              </ReferenceLink>
            </DetailField>
          ) : (
            <DetailField
              label={t('fields.plan')}
              value={<UnavailableValue label={t('values.planUnavailable')} />}
            />
          )}
          {planCountryCode ? (
            <DetailField label={t('fields.country')}>
              <ReferenceLink
                href={resourceOverlayPath('reference.countries', {
                  mode: 'view',
                  id: planCountryCode,
                })}
                className="inline-flex items-center gap-2"
              >
                <LedgerPlanScopeAvatar
                  countryCode={planCountryCode}
                  countryLogoUrl={country?.logoUrl}
                />
                <span className="min-w-0 truncate">{countryName}</span>
                <code className="text-muted-foreground text-xs">{planCountryCode}</code>
              </ReferenceLink>
            </DetailField>
          ) : hasPlan ? (
            <DetailField label={t('fields.country')}>
              <span className="inline-flex items-center gap-2">
                <LedgerPlanScopeAvatar countryCode={null} />
                <span>{planT('values.supranational')}</span>
              </span>
            </DetailField>
          ) : null}
          <DetailField label={t('fields.origin')} value={t(`values.origin.${account.origin}`)} />
          <DetailField label={t('fields.isPostable')}>
            <div className="space-y-1">
              <BooleanBadge
                enabled={account.isPostable}
                enabledLabel={t('postable')}
                disabledLabel={t('nonPostable')}
              />
              <p className="text-muted-foreground text-xs">{t('form.help.isPostable')}</p>
            </div>
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailActionBar>
        {canEdit && onEdit ? (
          <Button type="button" variant="outline" onClick={() => onEdit()} className="h-10 gap-2">
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
            {t('actions.edit')}
          </Button>
        ) : null}
        {canDelete || canDisable ? (
          <Button
            type="button"
            variant="destructive"
            onClick={() => setConfirmOpen(true)}
            disabled={isPending}
            className="h-10 gap-2"
          >
            <HugeiconsIcon
              icon={scope === 'platform' ? Delete02Icon : Cancel01Icon}
              className="size-4"
              aria-hidden
            />
            {t(scope === 'platform' ? 'actions.delete' : 'actions.disable')}
          </Button>
        ) : null}
      </DetailActionBar>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!isPending) setConfirmOpen(open);
        }}
        onConfirm={confirmAction}
        title={actionTitle}
        description={actionDescription}
        confirmLabel={t(scope === 'platform' ? 'actions.delete' : 'actions.disable')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
        isPending={isPending}
      />
    </div>
  );
}

LedgerAccountDetails.displayName = 'LedgerAccountDetails';
