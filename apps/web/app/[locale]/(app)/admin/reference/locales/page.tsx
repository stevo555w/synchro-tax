'use client';

/**
 * Rôle : **page de liste et d’administration du référentiel des langues**.
 *
 * Orchestre la query de liste, les mutations, les filtres de la table,
 * le dialogue d’édition et la confirmation de suppression. La table reste
 * prop-driven et ne possède pas de logique d’accès aux données. La liste
 * transmet directement la query (dont `q`) au hook `useLocales`; les
 * données précédentes restent affichées pendant le changement de clé,
 * avec l’indicateur de chargement de la table.
 *
 * **Responsabilités et états**
 *
 * - maintenir les filtres serveur et le curseur de pagination;
 * - afficher le nombre de résultats de la page à côté de l’actualisation;
 * - relayer les mutations inline et l’activation rapide;
 * - ouvrir le formulaire d’édition et la confirmation de suppression;
 * - naviguer vers la création et la fiche détaillée;
 * - afficher les erreurs de liste/mise à jour et les erreurs de suppression
 *   dans leur surface correspondante.
 *
 * Les hooks de mutation invalident les queries locales concernées. Le
 * composant ne transforme pas les erreurs API en succès.
 *
 * Dépend de :
 *   - `react`
 *   - `@tanstack/react-query`
 *   - `next-intl`
 *   - `@hugeicons/core-free-icons` (`LanguageCircleIcon`)
 *   - `@hugeicons/core-free-icons` (`RefreshIcon`)
 *   - `@workspace/ui/components/button`
 *   - `@workspace/ui/components/dialog`
 *   - `@/components/common/confirm-dialog`
 *   - `@/components/layout/page-container`
 *   - `@/components/layout/page-header`
 *   - `@/features/reference/hooks`
 *   - `@/i18n/navigation`
 *   - `@/lib/constants/routes`
 *   - `@/features/reference/locales/locales-form`
 *   - `@/features/reference/locales/table`
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/reference/locales`
 *
 * Clés i18n consommées : `page.*`, `filters.*`, `values.*`, `actions.*`,
 * `table.*`, `form.*`, `delete.*`.
 *
 * Ressources DB touchées : `locales` via les hooks des endpoints de
 * référence (`GET`, `PATCH`, `DELETE`).
 * Migrations d'origine : `0004_reference_data`.
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, LanguageCircleIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useDeleteLocale, useLocales, useUpdateLocale } from '@/features/reference/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';

import { LocalesTable } from '@/features/reference/locales/table/table';
import type { LocaleRow, LocalesTableQuery } from '@/features/reference/locales/table/types';

/**
 * Liste interactive des langues avec filtres serveur et actions CRUD.
 *
 * @returns En-tête filtré, table paginée, dialogue d’édition et dialogue
 *   de confirmation de suppression.
 */
export default function LocalesListPage(): React.JSX.Element {
  const t = useTranslations('admin.reference.locales');
  const [query, setQuery] = React.useState<LocalesTableQuery>({ limit: 50 });
  const [deletingLocale, setDeletingLocale] = React.useState<LocaleRow | null>(null);

  const list = useLocales(query, { placeholderData: keepPreviousData });
  const updateLocale = useUpdateLocale();
  const deleteLocale = useDeleteLocale();

  const rows = list.data?.items ?? [];
  const nextCursor = list.data?.nextCursor ?? undefined;

  const handleSetEnabled = React.useCallback(
    (locale: LocaleRow, isEnabled: boolean) => {
      updateLocale.reset();
      updateLocale.mutate({ code: locale.code, body: { isEnabled } });
    },
    [updateLocale],
  );
  const handleEdit = React.useCallback(
    (locale: LocaleRow) =>
      setOverlayTarget({
        mode: 'edit',
        id: locale.code,
      }),
    [],
  );
  const handleDelete = React.useCallback(
    (locale: LocaleRow) => {
      deleteLocale.reset();
      setDeletingLocale(locale);
    },
    [deleteLocale],
  );
  const handleUpdateLocale = React.useCallback(
    async (locale: LocaleRow, body: Parameters<typeof updateLocale.mutateAsync>[0]['body']) => {
      await updateLocale.mutateAsync({ code: locale.code, body });
    },
    [updateLocale],
  );
  const handleViewDetails = React.useCallback(
    (locale: LocaleRow) =>
      setOverlayTarget({
        mode: 'view',
        id: locale.code,
      }),
    [],
  );
  const handleCreate = React.useCallback(() => setOverlayTarget({ mode: 'create' }), []);
  const handleRowClick = handleViewDetails;

  const pageError = list.error ?? updateLocale.error;

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={LanguageCircleIcon}
        description={t('page.description')}
        className="mb-6"
        badges={[
          ...(list.data && !list.isError
            ? [{ label: t('page.currentPageCount', { count: rows.length }) }]
            : []),
          ...(query.q ? [{ label: `${t('filters.search')}: ${query.q}` }] : []),
        ]}
        actions={
          <div className="flex gap-3">
            <Button type="button" className="h-10 gap-2" onClick={handleCreate}>
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full rounded-lg sm:w-auto"
              onClick={() => void list.refetch()}
              disabled={list.isFetching}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={list.isFetching ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden="true"
              />
              {list.isFetching ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
          </div>
        }
      />

      {pageError && (
        <ErrorState
          error={pageError}
          retryable={list.isError}
          onRetry={list.isError ? () => void list.refetch() : undefined}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {!list.isError && (
        <LocalesTable
          data={rows}
          query={query}
          nextCursor={nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          onUpdateLocale={handleUpdateLocale}
          onRowClick={handleRowClick}
          actions={{
            onViewDetails: handleViewDetails,
            onEdit: handleEdit,
            onSetEnabled: handleSetEnabled,
            onDelete: handleDelete,
          }}
          emptyTitle={t('table.emptyTitle')}
          emptyDescription={t('table.emptyDescription')}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingLocale)}
        onOpenChange={(open) => {
          if (!open) setDeletingLocale(null);
        }}
        onConfirm={async () => {
          if (!deletingLocale) return;
          try {
            await deleteLocale.mutateAsync(deletingLocale.code);
            setDeletingLocale(null);
          } catch {
            // L’erreur de mutation reste visible dans la confirmation.
          }
        }}
        isPending={deleteLocale.isPending}
        title={t('delete.title')}
        description={t('delete.description', { code: deletingLocale?.code ?? '' })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteLocale.isError && (
          <ErrorState
            error={deleteLocale.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}
