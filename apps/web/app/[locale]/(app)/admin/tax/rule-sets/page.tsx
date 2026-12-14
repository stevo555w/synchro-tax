'use client';

/**
 * Page d’entrée de l’administration plateforme des jeux versionnés de règles.
 *
 * Le tableau est intégré directement à cette page (sans composant `list.tsx`),
 * tandis que sa configuration des colonnes et sa pagination curseur restent
 * dans le sous-dossier `table`. Le layout parent impose la permission de
 * validation; les mutations serveur vérifient à nouveau chaque autorisation.
 */
import { useCallback, useMemo, useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, BankIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { PlatformRuleSetsControllerListQuery, RuleSetResponse } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { toast } from '@workspace/ui/components/toast';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useEnabledCountries } from '@/features/reference/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';
import {
  useDeleteTaxRuleSet,
  usePublishTaxRuleSet,
  useReturnTaxRuleSetToDraft,
  useRetireTaxRuleSet,
  useSubmitTaxRuleSetForValidation,
  useTaxRuleSets,
} from '@/features/tax/hooks';

import { RuleSetsTable } from '@/features/tax/rule-sets/table/table';
import type { RuleSetWorkflowAction } from '@/features/tax/rule-sets/table/types';

type ConfirmableRuleSetAction = RuleSetWorkflowAction | 'delete';

interface PendingRuleSetAction {
  /** Jeu ciblé par la commande qui attend une confirmation. */
  record: RuleSetResponse;
  /** Transition ou suppression à exécuter. */
  action: ConfirmableRuleSetAction;
}

const INITIAL_QUERY: PlatformRuleSetsControllerListQuery = { limit: 25 };

/**
 * Affiche le catalogue global avec chargement, références, filtres et actions.
 *
 * @returns Page plateforme intégrant le tableau, ses commandes et confirmations.
 */
export default function TaxRuleSetsPage() {
  const t = useTranslations('admin.tax.ruleSets');
  const [query, setQuery] = useState<PlatformRuleSetsControllerListQuery>(INITIAL_QUERY);
  const [pendingAction, setPendingAction] = useState<PendingRuleSetAction | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);

  const list = useTaxRuleSets(query, { placeholderData: keepPreviousData });
  const countries = useEnabledCountries();
  const submit = useSubmitTaxRuleSetForValidation();
  const returnToDraft = useReturnTaxRuleSetToDraft();
  const publish = usePublishTaxRuleSet();
  const retire = useRetireTaxRuleSet();
  const remove = useDeleteTaxRuleSet();

  const records = useMemo(() => list.data?.items ?? [], [list.data?.items]);
  const isPending =
    submit.isPending ||
    returnToDraft.isPending ||
    publish.isPending ||
    retire.isPending ||
    remove.isPending;
  const countryOptions = countries.data ?? [];
  const statusCounts = useMemo(
    () => ({
      drafts: records.filter((record) => record.status === 'draft').length,
      inValidation: records.filter((record) => record.status === 'in_validation').length,
      validated: records.filter((record) => record.status === 'validated').length,
    }),
    [records],
  );

  const openView = useCallback((id: string) => {
    setOverlayTarget({ mode: 'view', id });
  }, []);
  const openEdit = useCallback((id: string) => {
    setOverlayTarget({ mode: 'edit', id });
  }, []);
  const confirmWorkflow = useCallback(
    (id: string, action: RuleSetWorkflowAction) => {
      const record = records.find((item) => item.id === id);
      if (!record) return;
      setActionError(null);
      setPendingAction({ record, action });
    },
    [records],
  );
  const confirmDelete = useCallback((record: RuleSetResponse) => {
    setActionError(null);
    setPendingAction({ record, action: 'delete' });
  }, []);

  const executeAction = async () => {
    if (!pendingAction) return;
    setActionError(null);

    try {
      let successMessage: string;
      switch (pendingAction.action) {
        case 'submit':
          await submit.mutateAsync({ id: pendingAction.record.id });
          successMessage = t('notifications.submitted');
          break;
        case 'returnToDraft':
          await returnToDraft.mutateAsync({ id: pendingAction.record.id });
          successMessage = t('notifications.returnedToDraft');
          break;
        case 'publish': {
          const result = await publish.mutateAsync({ id: pendingAction.record.id });
          successMessage = t('notifications.published', {
            passed: result.validation.passed,
            total: result.validation.total,
          });
          break;
        }
        case 'retire':
          await retire.mutateAsync({ id: pendingAction.record.id });
          successMessage = t('notifications.retired');
          break;
        case 'delete':
          await remove.mutateAsync({ id: pendingAction.record.id });
          successMessage = t('notifications.deleted');
          break;
      }

      toast.add({ type: 'success', description: successMessage });
      setPendingAction(null);
    } catch (error) {
      setActionError(error instanceof Error ? error : new Error(t('actions.unexpectedError')));
    }
  };

  const isRefreshing = list.isFetching || countries.isFetching;

  if (list.isPending && !list.data) {
    return (
      <PageContainer as="main" size="wide" className="flex min-h-full flex-col">
        <LoadingState
          variant="centered"
          label={t('page.loading')}
          description={t('page.loadingDescription')}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={BankIcon}
        description={t('page.description')}
        badges={[
          { label: t('page.currentPageCount', { count: records.length }) },
          { label: t('page.draftCount', { count: statusCounts.drafts }) },
          { label: t('page.validationCount', { count: statusCounts.inValidation }) },
          { label: t('page.validatedCount', { count: statusCounts.validated }) },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2"
              onClick={() => {
                void list.refetch();
                void countries.refetch();
              }}
              disabled={isRefreshing}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 motion-safe:animate-spin' : 'size-4'}
                aria-hidden
              />
              {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
            <Button
              type="button"
              className="h-10 gap-2"
              onClick={() => setOverlayTarget({ mode: 'create' })}
            >
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
            </Button>
          </div>
        }
      />

      {list.isError && (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {countries.isError && (
        <ErrorState
          error={countries.error}
          onRetry={() => void countries.refetch()}
          isPending={countries.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {!list.data && list.isError ? null : (
        <RuleSetsTable
          data={records}
          query={query}
          nextCursor={list.data?.nextCursor ?? null}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          countries={countryOptions}
          isCountriesLoading={countries.isFetching}
          actions={{
            onView: openView,
            onEdit: openEdit,
            onWorkflow: confirmWorkflow,
            onDelete: confirmDelete,
            isPending,
          }}
        />
      )}

      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) {
            setPendingAction(null);
            setActionError(null);
          }
        }}
        onConfirm={executeAction}
        isPending={isPending}
        title={t(`confirmations.${pendingAction?.action ?? 'submit'}.title`)}
        description={t(`confirmations.${pendingAction?.action ?? 'submit'}.description`, {
          name: pendingAction?.record.name ?? '',
          code: pendingAction?.record.code ?? '',
          version: pendingAction?.record.version ?? 1,
        })}
        confirmLabel={t(`actions.${pendingAction?.action ?? 'submit'}`)}
        cancelLabel={t('actions.cancel')}
        variant={
          pendingAction?.action === 'delete' || pendingAction?.action === 'retire'
            ? 'destructive'
            : 'default'
        }
      >
        {actionError && (
          <ErrorState error={actionError} retryable={false} variant="compact" className="mt-4" />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}
