'use client';

import * as React from 'react';
import { Add01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Building03Icon, File02Icon } from '@hugeicons/core-free-icons';
import { keepPreviousData } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { notFound } from 'next/navigation';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import {
  useDeleteTaxCentre,
  useTaxAuthority,
  useTaxCentresByAuthority,
  useUpdateTaxCentre,
} from '@/features/reference/hooks';
import { TaxCentresTable } from '@/features/reference/tax-centres/table/table';
import type {
  TaxCentreRow,
  TaxCentresTableQuery,
} from '@/features/reference/tax-centres/table/types';
import type { UpdateTaxCentreRequest } from '@workspace/contracts';
import { setOverlayTarget } from '@/lib/constants/routes';

export default function TaxCentresAuthorityPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): React.JSX.Element {
  const { id: authorityId } = React.use(params);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(authorityId)
  ) {
    notFound();
  }

  const t = useTranslations('admin.reference.taxCentres');
  const authority = useTaxAuthority(authorityId);
  const [query, setQuery] = React.useState<TaxCentresTableQuery>({ limit: 25 });
  const [deletingCentre, setDeletingCentre] = React.useState<TaxCentreRow | null>(null);
  const centres = useTaxCentresByAuthority(authorityId, query, {
    enabled: authority.isSuccess,
    placeholderData: keepPreviousData,
  });
  const updateTaxCentre = useUpdateTaxCentre();
  const deleteTaxCentre = useDeleteTaxCentre();

  const handleUpdateTaxCentre = React.useCallback(
    async (centre: TaxCentreRow, body: UpdateTaxCentreRequest) => {
      updateTaxCentre.reset();
      await updateTaxCentre.mutateAsync({ id: centre.id, body });
    },
    [updateTaxCentre],
  );

  const handleRetry = React.useCallback(() => {
    void Promise.all([authority.refetch(), centres.refetch()]);
  }, [authority, centres]);

  const handleDelete = React.useCallback(async () => {
    if (!deletingCentre) return;
    await deleteTaxCentre.mutateAsync(deletingCentre.id);
    setDeletingCentre(null);
  }, [deleteTaxCentre, deletingCentre]);
  const handleViewDetails = React.useCallback(
    (centre: TaxCentreRow) =>
      setOverlayTarget({
        mode: 'view',
        id: centre.id,
      }),
    [],
  );
  const handleEdit = React.useCallback(
    (centre: TaxCentreRow) =>
      setOverlayTarget({
        mode: 'edit',
        id: centre.id,
      }),
    [],
  );

  const rows = centres.data?.items ?? [];
  const nextCursor = centres.data?.nextCursor ?? null;
  const isRefreshing = authority.isFetching || centres.isFetching;
  if (authority.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={authority.error}
          onRetry={handleRetry}
          isPending={authority.isFetching || centres.isFetching}
          retryLabel={t('actions.retry')}
        />
      </PageContainer>
    );
  }

  if (!authority.data) {
    return <LoadingState variant="centered" label={t('page.loading')} />;
  }

  const isCentresLoading = centres.isFetching && !centres.isError;
  if (isCentresLoading && !centres.data) {
    return <LoadingState variant="centered" label={t('page.loading')} />;
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={authority.data.name}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={File02Icon}
        description={t('page.authorityDescription')}
        className="mb-6"
        badges={[
          {
            label: `${authority.data.countryCode} · ${authority.data.kind}`,
            icon: Building03Icon,
          },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              className="h-10 gap-2"
              onClick={() =>
                setOverlayTarget({
                  mode: 'create',
                  parentId: authority.data.id,
                })
              }
            >
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.add')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full rounded-lg sm:w-auto"
              onClick={handleRetry}
              disabled={isRefreshing}
            >
              {isRefreshing ? (
                <Spinner size="sm" ariaLabel={t('actions.refreshing')} />
              ) : (
                <HugeiconsIcon icon={RefreshIcon} className="size-4" aria-hidden="true" />
              )}
              {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
          </div>
        }
      />
      {updateTaxCentre.isError && !centres.isError && (
        <ErrorState
          error={updateTaxCentre.error}
          retryable={false}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {centres.isError ? (
        <ErrorState
          error={centres.error}
          onRetry={handleRetry}
          isPending={authority.isFetching || centres.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <TaxCentresTable
          data={rows}
          query={query}
          nextCursor={nextCursor}
          onQueryChange={setQuery}
          authority={authority.data}
          onUpdateTaxCentre={handleUpdateTaxCentre}
          actions={{
            onViewDetails: handleViewDetails,
            onEdit: handleEdit,
            onDelete: setDeletingCentre,
          }}
          onRowClick={handleViewDetails}
          isLoading={isCentresLoading}
          skeletonRows={8}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingCentre)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingCentre(null);
            deleteTaxCentre.reset();
          }
        }}
        onConfirm={async () => {
          try {
            await handleDelete();
          } catch {
            // Keep the dialog open; the mutation error is rendered below.
          }
        }}
        isPending={deleteTaxCentre.isPending}
        title={t('delete.title')}
        description={t('delete.description', { name: deletingCentre?.name ?? '' })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteTaxCentre.isError && (
          <ErrorState
            error={deleteTaxCentre.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}
