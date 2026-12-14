'use client';

/**
 * @module features/ledger/ledger-accounts/list
 *
 * @description Page de liste unifiée pour les comptes du grand livre,
 * partagée par le catalogue plateforme, le catalogue d'une organisation
 * et la vue des comptes d'un plan système précis.
 *
 * La page orchestre les hooks de lecture selon la portée et garde les
 * contrats de query plateforme et organisation séparés. Le rendu des lignes,
 * des filtres et de la pagination reste délégué à `LedgerAccountsTable`.
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import {
  Add01Icon,
  Building03Icon,
  FileValidationIcon,
  RefreshIcon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import type {
  LedgerAccountsControllerListQuery,
  PlatformLedgerAccountsControllerListQuery,
} from '@workspace/contracts';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { ReferenceLink } from '@/components/tables/factory';
import { useAccountPlan, useOrganizationAccountPlan } from '@/features/accounting/hooks';
import { useEnabledCountries } from '@/features/reference/hooks';
import {
  useDeletePlatformLedgerAccount,
  useDisableOrganizationLedgerAccount,
  useLedgerAccounts,
  usePlatformLedgerAccounts,
} from '@/features/ledger/hooks';
import type { Locale } from '@/i18n/routing';
import { resourceOverlayPath, setOverlayTarget } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { useAuth } from '@/providers/auth-provider';

import { LedgerAccountsTable } from './table/table';
import type { LedgerAccountRow } from './table/types';

type LedgerAccountActionTarget = {
  action: 'delete' | 'disable';
  account: LedgerAccountRow;
};

/** Props de la liste de comptes du grand livre. */
export interface LedgerAccountsListProps {
  /** Catalogue plateforme ou comptes de l'organisation active. */
  scope: 'platform' | 'organization';
  /** Restreint le catalogue plateforme au plan parent indiqué. */
  planId?: string;
}

/**
 * Rend les comptes de la portée choisie avec recherche serveur et pagination.
 *
 * `planId` n'est pertinent qu'en portée plateforme : l'API organisationnelle
 * utilise le plan courant du tenant et n'accepte pas cet identifiant en query.
 *
 * @param props Portée de la liste et filtre optionnel du plan plateforme.
 * @returns Une page contextualisée, ses erreurs éventuelles et la table.
 */
export function LedgerAccountsList({ scope, planId }: LedgerAccountsListProps): React.JSX.Element {
  const ledgerT = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');
  const planT = useTranslations('admin.reference.accountPlans');
  const locale = useLocale() as Locale;
  const { session } = useAuth();

  const [platformQuery, setPlatformQuery] =
    React.useState<PlatformLedgerAccountsControllerListQuery>(() => ({
      limit: 50,
      ...(planId ? { planId } : {}),
    }));
  const [organizationQuery, setOrganizationQuery] =
    React.useState<LedgerAccountsControllerListQuery>({ limit: 50 });
  const [actionTarget, setActionTarget] = React.useState<LedgerAccountActionTarget | null>(null);
  const [actionError, setActionError] = React.useState<Error | null>(null);
  const deletePlatformAccount = useDeletePlatformLedgerAccount();
  const disableOrganizationAccount = useDisableOrganizationLedgerAccount();
  const countriesQuery = useEnabledCountries({
    enabled: scope === 'organization' || Boolean(planId),
  });
  const countryByCode = React.useMemo(
    () => new Map((countriesQuery.data ?? []).map((country) => [country.code, country])),
    [countriesQuery.data],
  );

  const platformRequestQuery = React.useMemo<PlatformLedgerAccountsControllerListQuery>(
    () => ({
      ...platformQuery,
      ...(planId ? { planId } : {}),
      ...(platformQuery.planId !== planId ? { cursor: undefined } : {}),
    }),
    [planId, platformQuery],
  );

  const platformPlan = useAccountPlan(planId ?? '', {
    enabled: scope === 'platform' && Boolean(planId),
  });
  const organizationPlan = useOrganizationAccountPlan({
    enabled: scope === 'organization',
  });
  const currentOrganizationPlan = organizationPlan.data?.accountPlan ?? null;
  const platformPlanReady = !planId || Boolean(platformPlan.data);
  const organizationPlanReady = Boolean(currentOrganizationPlan);

  const platformAccounts = usePlatformLedgerAccounts(platformRequestQuery, {
    enabled: scope === 'platform' && platformPlanReady,
    placeholderData: keepPreviousData,
  });
  const organizationAccounts = useLedgerAccounts(organizationQuery, {
    enabled: scope === 'organization' && organizationPlanReady,
    placeholderData: keepPreviousData,
  });

  const plan = scope === 'platform' ? (platformPlan.data ?? null) : currentOrganizationPlan;
  const planCountryCode = plan?.countryCode ?? null;
  const planCountry = planCountryCode ? countryByCode.get(planCountryCode) : undefined;
  const planCountryName = planCountryCode
    ? planCountry
      ? getLocalizedCountryName(
          planCountryCode,
          locale,
          locale.startsWith('fr') ? planCountry.nameFr : planCountry.nameEn,
        )
      : planCountryCode
    : null;
  const hasPlatformManageReferences =
    session?.platformPermissions.has(PERMISSION.PLATFORM_MANAGE_REFERENCES) ?? false;
  const currentOrganizationId = session?.currentOrganizationId;
  const hasOrganizationWrite = currentOrganizationId
    ? (session?.organizationPermissions[currentOrganizationId] ?? []).includes(
        PERMISSION.ACCOUNTING_WRITE,
      )
    : false;
  const canCreatePlatformAccounts =
    scope === 'platform' && hasPlatformManageReferences && (!planId || plan?.status === 'draft');
  const canDisableOrganizationAccounts = scope === 'organization' && hasOrganizationWrite;
  const canCreateOrganizationAccounts =
    scope === 'organization' && hasOrganizationWrite && Boolean(currentOrganizationPlan);
  const isPlanLoading =
    (scope === 'platform' && Boolean(planId) && platformPlan.isPending) ||
    (scope === 'organization' && organizationPlan.isPending);
  const planError =
    scope === 'platform' ? (planId ? platformPlan.error : null) : organizationPlan.error;
  const accountsError = scope === 'platform' ? platformAccounts.error : organizationAccounts.error;
  const activeAccountsQuery = scope === 'platform' ? platformAccounts : organizationAccounts;
  const hasAccountData = Boolean(activeAccountsQuery.data);
  const accountRequestReady = scope === 'platform' || organizationPlanReady;
  const isLoading =
    isPlanLoading ||
    (accountRequestReady && !accountsError && (!hasAccountData || activeAccountsQuery.isFetching));

  const handlePlatformQueryChange = React.useCallback(
    (nextQuery: PlatformLedgerAccountsControllerListQuery) => {
      setPlatformQuery({
        ...nextQuery,
        ...(planId ? { planId } : {}),
      });
    },
    [planId],
  );
  const handleOrganizationQueryChange = React.useCallback(
    (nextQuery: LedgerAccountsControllerListQuery) => {
      setOrganizationQuery(nextQuery);
    },
    [],
  );
  const isRefreshing = activeAccountsQuery.isFetching;
  const handleRefresh = (): void => {
    if (scope === 'platform') void platformAccounts.refetch();
    else void organizationAccounts.refetch();
  };
  const handleCreate = (): void => {
    if (scope === 'platform' && canCreatePlatformAccounts) {
      setOverlayTarget({ mode: 'create', ...(planId ? { parentId: planId } : {}) });
    } else if (scope === 'organization' && canCreateOrganizationAccounts) {
      setOverlayTarget({ mode: 'create' });
    }
  };
  const handleViewDetails = (account: LedgerAccountRow): void => {
    setOverlayTarget({ mode: 'view', id: account.id });
  };
  const handleEdit = (account: LedgerAccountRow): void => {
    setOverlayTarget({ mode: 'edit', id: account.id });
  };

  const headerTitle = plan ? (
    <span className="inline-flex flex-wrap items-baseline gap-2">
      {ledgerT('page.title')}
      <span className="text-muted-foreground" aria-hidden>
        ·
      </span>
      <ReferenceLink
        href={resourceOverlayPath(
          scope === 'platform' ? 'accounting.plans' : 'accounting.organization.plans',
          { mode: 'view', id: plan.id },
        )}
        title={plan.name}
      >
        <PageHeaderValue>{plan.name}</PageHeaderValue>
      </ReferenceLink>
    </span>
  ) : (
    <span className="inline-flex flex-wrap items-baseline gap-2">
      {ledgerT('page.title')}
      {isPlanLoading ? (
        <>
          <span className="text-muted-foreground" aria-hidden>
            ·
          </span>
          <PageHeaderValue>{ledgerT('page.planLoading')}</PageHeaderValue>
        </>
      ) : null}
    </span>
  );
  const headerDescription =
    scope === 'organization'
      ? currentOrganizationPlan
        ? ledgerT('page.organizationDescription', { name: currentOrganizationPlan.name })
        : ledgerT('page.organizationNoPlanDescription')
      : planId
        ? plan
          ? ledgerT('page.scopedDescription', { name: plan.name })
          : ledgerT('page.scopedLoadingDescription')
        : ledgerT('page.description');
  const headerBadges = plan
    ? [
        { label: `${plan.code}@${plan.version}`, icon: Tag01Icon },
        { label: planT(`statuses.${plan.status}`), icon: FileValidationIcon },
      ]
    : [];
  const isPlanLookupError = Boolean(planError);
  const handleConfirmAction = async (): Promise<void> => {
    if (!actionTarget) return;

    try {
      if (actionTarget.action === 'delete') {
        await deletePlatformAccount.mutateAsync(actionTarget.account.id);
      } else {
        await disableOrganizationAccount.mutateAsync(actionTarget.account.id);
      }
      setActionTarget(null);
      setActionError(null);
    } catch (error) {
      setActionError(error instanceof Error ? error : new Error(ledgerT('actions.actionFailed')));
    }
  };
  const isActionPending = deletePlatformAccount.isPending || disableOrganizationAccount.isPending;
  const actionTitle =
    actionTarget?.action === 'delete'
      ? ledgerT('actions.deleteConfirmTitle')
      : ledgerT('actions.disableConfirmTitle');
  const actionDescription = actionTarget
    ? ledgerT(
        actionTarget.action === 'delete'
          ? 'actions.deleteConfirmDescription'
          : 'actions.disableConfirmDescription',
        { number: actionTarget.account.number, label: actionTarget.account.label },
      )
    : undefined;

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={
          scope === 'platform'
            ? ledgerT('page.platformEyebrow')
            : ledgerT('page.organizationEyebrow')
        }
        eyebrowIcon={scope === 'platform' ? FileValidationIcon : Building03Icon}
        title={headerTitle}
        description={headerDescription}
        badges={headerBadges}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {planCountryCode && planCountryName ? (
              <ReferenceLink
                href={resourceOverlayPath('reference.countries', {
                  mode: 'view',
                  id: planCountryCode,
                })}
                className="bg-secondary/70 text-secondary-foreground inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-sm"
                title={planCountryName}
              >
                <Avatar className="size-6 shrink-0">
                  <AvatarImage src={planCountry?.logoUrl ?? undefined} alt="" />
                  <AvatarFallback className="text-[9px] font-semibold">
                    {planCountryCode}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate">{planCountryName}</span>
                <code className="text-muted-foreground font-mono text-xs">{planCountryCode}</code>
              </ReferenceLink>
            ) : null}
            {canCreatePlatformAccounts || canCreateOrganizationAccounts ? (
              <Button type="button" onClick={handleCreate} className="h-10 gap-2 px-4">
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                {ledgerT('actions.create')}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="h-10 gap-2 px-4"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 motion-safe:animate-spin' : 'size-4'}
                aria-hidden
              />
              {ledgerT(isRefreshing ? 'actions.refreshing' : 'actions.refresh')}
            </Button>
          </div>
        }
      />

      {countriesQuery.error ? (
        <ErrorState
          error={countriesQuery.error}
          onRetry={() => void countriesQuery.refetch()}
          isPending={countriesQuery.isFetching}
          retryLabel={ledgerT('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : null}
      {actionError ? (
        <ErrorState
          error={actionError}
          retryable={false}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : null}

      {isPlanLookupError ? (
        <ErrorState
          error={planError}
          onRetry={() => {
            if (scope === 'platform') void platformPlan.refetch();
            else void organizationPlan.refetch();
          }}
          isPending={scope === 'platform' ? platformPlan.isFetching : organizationPlan.isFetching}
          retryLabel={ledgerT('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : accountsError ? (
        <ErrorState
          error={accountsError}
          onRetry={() => {
            if (scope === 'platform') void platformAccounts.refetch();
            else void organizationAccounts.refetch();
          }}
          isPending={
            scope === 'platform' ? platformAccounts.isFetching : organizationAccounts.isFetching
          }
          variant="inline"
          className="mb-5 max-w-none"
          retryLabel={ledgerT('actions.retry')}
        />
      ) : null}

      {!isPlanLookupError && (!accountsError || hasAccountData) ? (
        scope === 'platform' ? (
          <LedgerAccountsTable
            scope="platform"
            data={platformAccounts.data?.items ?? []}
            query={platformRequestQuery}
            nextCursor={platformAccounts.data?.nextCursor ?? null}
            isLoading={isLoading}
            onQueryChange={handlePlatformQueryChange}
            planCountryCode={planCountryCode}
            onRowClick={handleViewDetails}
            actions={
              hasPlatformManageReferences
                ? {
                    onViewDetails: handleViewDetails,
                    onEdit: handleEdit,
                    onDelete: (account) => {
                      deletePlatformAccount.reset();
                      setActionError(null);
                      setActionTarget({ action: 'delete', account });
                    },
                  }
                : { onViewDetails: handleViewDetails }
            }
            emptyTitle={ledgerT('page.emptyTitle')}
            emptyDescription={ledgerT('page.emptyDescription')}
          />
        ) : (
          <LedgerAccountsTable
            scope="organization"
            data={organizationAccounts.data?.items ?? []}
            query={organizationQuery}
            nextCursor={organizationAccounts.data?.nextCursor ?? null}
            isLoading={isLoading}
            onQueryChange={handleOrganizationQueryChange}
            planCountryCode={planCountryCode}
            onRowClick={handleViewDetails}
            actions={
              canDisableOrganizationAccounts
                ? {
                    onViewDetails: handleViewDetails,
                    onEdit: (account) =>
                      account.origin === 'custom' ? handleEdit(account) : undefined,
                    onDisable: (account) => {
                      if (account.origin !== 'custom') return;
                      disableOrganizationAccount.reset();
                      setActionError(null);
                      setActionTarget({ action: 'disable', account });
                    },
                  }
                : { onViewDetails: handleViewDetails }
            }
            emptyTitle={
              organizationPlanReady
                ? ledgerT('page.emptyTitle')
                : ledgerT('page.organizationNoPlanTitle')
            }
            emptyDescription={
              organizationPlanReady
                ? ledgerT('page.emptyDescription')
                : ledgerT('page.organizationNoPlanDescription')
            }
          />
        )
      ) : null}
      <ConfirmDialog
        open={actionTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isActionPending) setActionTarget(null);
        }}
        onConfirm={handleConfirmAction}
        title={actionTitle}
        description={actionDescription}
        confirmLabel={
          actionTarget?.action === 'delete' ? ledgerT('actions.delete') : ledgerT('actions.disable')
        }
        cancelLabel={ledgerT('actions.cancel')}
        variant="destructive"
        isPending={isActionPending}
      />
    </PageContainer>
  );
}

LedgerAccountsList.displayName = 'LedgerAccountsList';
