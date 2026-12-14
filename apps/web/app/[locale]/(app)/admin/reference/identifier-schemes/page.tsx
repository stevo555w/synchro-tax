'use client';

/**
 * Rôle : **Page d'administration des schémas d'identifiant** — vue
 * admin affichée sur `/admin/reference/identifier-schemes`. Combine
 * dans UN SEUL fichier Client Component :
 *
 *   1. **State de la query** — `query` (`IdentifierSchemesTableQuery` :
 *      `limit`, `q`, `cursor`, `countryCode`, `kind`, `isEnabled`)
 *      conservé en `useState`. Source unique pour la clé TanStack
 *      Query et les facettes actives.
 *   2. **Queries & mutations** — `useIdentifierSchemes(query)` (liste)
 *      + `useUpdateIdentifierScheme()` / `useDeleteIdentifierScheme()`
 *      (mutations). Pas de référentiel externe chargé par la page :
 *      la table gère elle-même `useEnabledCountries()` pour le filtre,
 *      et le dialog gère ses propres dépendances.
 *   3. **UI admin** — `<PageHeader>` (icône, compteur, bouton refresh,
 *      badges de filtres actifs), bannière d'erreur partagée,
 *      `<IdentifierSchemesTable>` (prop-driven), `<Dialog>` d'édition
 *      complète (`<IdentifierSchemesForm>` batch — gère l'invariant
 *      `formatRegex`/`formatConfirmed`), `<ConfirmDialog>` de
 *      suppression.
 *   4. **Callbacks** — `onViewDetails` (route détail), `onEdit` (ouvre
 *      le formulaire complet), `onDelete` (ouvre
 *      la confirmation), `onUpdateIdentifierScheme` (édition inline de
 *      `label`/`kind` uniquement),
 *      `onRefresh` (refetch de la query).
 *
 * **Architecture** — 2 composants, responsabilités séparées (identique
 * à `CountriesListPage`) :
 *
 *   - **`IdentifierSchemesListPage`** (ce fichier) — orchestre les
 *     données, mutations, header, dialogs, bannière d'erreur.
 *   - **`<IdentifierSchemesTable>`** (`./table/table.tsx`) — composant
 *     prop-driven qui gère uniquement son UI interne (debounce,
 *     keyset, faceted filters, rendu `<DataTable>`).
 *
 * **Flux de données** — unidirectionnel :
 *
 *   ```
 *   User tape dans search → IdentifierSchemesTable (debounce 350ms)
 *     → emitQueryChange({ q: 'foo' })
 *     → onQueryChange(nextQuery)
 *     → page setQuery(nextQuery)
 *     → useIdentifierSchemes(nextQuery) refetch
 *     → page re-render avec list.data à jour
 *     → table re-render avec nouvelles data
 *   ```
 *
 * ⚠️ **`'use client'` obligatoire** — `useState`, `useTranslations`,
 *    `useRouter`, `useMutation`, `useQuery` — tous client-only.
 *
 * ⚠️ **Pas de parsing searchParams URL** — la query initiale est
 *    `{ limit: 50 }`. Si le partage d'URL avec filtres devient
 *    nécessaire, ajouter `useSearchParams` + `<Suspense>`. Aujourd'hui
 *    la query est éphémère (perdue au refresh navigateur) — acceptable
 *    car les filtres sont légers.
 *
 * ⚠️ **`updateIdentifierScheme.reset()` avant chaque action** —
 *    évite qu'une erreur d'une mutation précédente (autre schéma)
 *    s'affiche sur le nouveau dialog. Chaque mutation démarre avec un
 *    état d'erreur propre. Même pattern que `CountriesListPage`.
 *
 * ⚠️ **Bannière d'erreur — priorité `list > updateIdentifierScheme`** —
 *    affiche la première erreur. Le bouton « Réessayer » refetch `list`
 *    uniquement (les mutations n'ont pas de stale state à refetch).
 *
 * ⚠️ **`deleteIdentifierScheme` — par `code` (PK), pas `id`** —
 *    cette table n'a pas d'UUID. La mutation prend le `code` en
 *    argument. La confirmation affiche le `code` du schéma dans la
 *    description (`delete.description` avec `{code}` interpolé).
 *
 * Les changements d'activation et de format passent exclusivement par le
 * formulaire complet. Il valide ensemble `formatRegex` et `formatConfirmed`
 * et prend en charge les changements d'activation; le tableau n'envoie
 * aucun PATCH direct pour confirmer un format ou activer/désactiver.
 *
 * ⚠️ **`loadedCount` — count de la page courante** — `list.data.items.length`
 *    ≤ `limit`. Le label i18n `page.currentPageCount` doit préciser
 *    « sur cette page ».
 *
 * ⚠️ **Route détail** — `/admin/reference/identifier-schemes/{code}`.
 *    Le `code` est la PK et est URL-safe (regex `^[a-z0-9_]+$`), donc
 *    pas besoin d'`encodeURIComponent` mais on le garde par
 *    robustesse.
 *
 * ⚠️ **i18n — `admin.reference.identifierSchemes.*`** — clés utilisées :
 *      - `page.{eyebrow,title,description,currentPageCount,loadingSchemes}`
 *      - `actions.{refresh,refreshing,retry}`
 *      - `filters.{search,kind,country,enabled}`
 *      - `values.{global,confirmed,unconfirmed,enabled,disabled}`
 *      - `form.{editTitle,editDescription}`
 *      - `delete.{title,description}`
 *      - `actions.{delete,cancel}`
 *
 * Dépend de :
 *   - `react` (`useState`, `useCallback`)
 *   - `next-intl` (`useTranslations`)
 *   - `@tanstack/react-query` (`keepPreviousData`)
 *   - `@hugeicons/core-free-icons` (`IdIcon`)
 *   - `@hugeicons/core-free-icons` (`RefreshIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/dialog` (`Dialog`, `DialogContent`,
 *     `DialogDescription`, `DialogHeader`, `DialogTitle`)
 *   - `@/components/common/confirm-dialog` (`ConfirmDialog`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/common/loading` (`Spinner`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`)
 *   - `@/features/reference/hooks`
 *     (`useIdentifierSchemes`, `useUpdateIdentifierScheme`,
 *     `useDeleteIdentifierScheme`)
 *   - `@/i18n/navigation` (`useRouter`)
 *   - `@/lib/constants/routes` (`adminPaths`)
 *   - le formulaire de schéma d'identifiant (`formatRegex` /
 *     `formatConfirmed` validés ensemble)
 *   - `@/features/reference/identifier-schemes/table/table`
 *     (`IdentifierSchemesTable`)
 *   - `@/features/reference/identifier-schemes/table/types`
 *     (`IdentifierSchemeRow`, `IdentifierSchemesTableQuery`)
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/reference/identifier-schemes`
 *
 * Migrations d'origine :
 *   - `0004_reference_data` (identifier_schemes + seed 6 schémas CEMAC)
 *   - `0011_row_level_security` (RLS)
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, IdIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import {
  useDeleteIdentifierScheme,
  useIdentifierSchemes,
  useUpdateIdentifierScheme,
} from '@/features/reference/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';

import { IdentifierSchemesTable } from '@/features/reference/identifier-schemes/table/table';
import type {
  IdentifierSchemeRow,
  IdentifierSchemesTableQuery,
} from '@/features/reference/identifier-schemes/table/types';

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page d'administration des schémas d'identifiant — orchestre
 * queries, mutations, header, dialogs et bannière d'erreur.
 *
 * @returns Page complète avec header, table, dialog d'édition et
 *          confirmation de suppression.
 */
export default function IdentifierSchemesListPage(): React.JSX.Element {
  const t = useTranslations('admin.reference.identifierSchemes');

  const getKindLabel = (kind: string): string => {
    switch (kind) {
      case 'tax_id':
        return t('kinds.tax_id');
      case 'company_registry':
        return t('kinds.company_registry');
      case 'national_id':
        return t('kinds.national_id');
      case 'social_security':
        return t('kinds.social_security');
      case 'other':
        return t('kinds.other');
      default:
        return kind;
    }
  };

  // ── State de la query ──────────────────────────────────────────────
  const [query, setQuery] = React.useState<IdentifierSchemesTableQuery>({
    limit: 50,
  });

  // ── State des dialogs ──────────────────────────────────────────────
  const [deletingScheme, setDeletingScheme] = React.useState<IdentifierSchemeRow | null>(null);

  // ── Queries & mutations ────────────────────────────────────────────
  const list = useIdentifierSchemes(query, {
    placeholderData: keepPreviousData,
  });
  const updateScheme = useUpdateIdentifierScheme();
  const deleteScheme = useDeleteIdentifierScheme();

  // ── Données dérivées ───────────────────────────────────────────────
  const rows = list.data?.items ?? [];
  const nextCursor = list.data?.nextCursor ?? null;
  const loadedCount = rows.length;
  const isRefreshing = list.isFetching;

  // ── Callbacks ──────────────────────────────────────────────────────
  const handleRefresh = React.useCallback(() => {
    void list.refetch();
  }, [list]);

  const handleEdit = React.useCallback(
    (scheme: IdentifierSchemeRow) =>
      setOverlayTarget({
        mode: 'edit',
        id: scheme.code,
      }),
    [],
  );

  const handleDelete = React.useCallback(
    (scheme: IdentifierSchemeRow) => {
      deleteScheme.reset();
      setDeletingScheme(scheme);
    },
    [deleteScheme],
  );

  const handleUpdateScheme = React.useCallback(
    async (
      scheme: IdentifierSchemeRow,
      body: Parameters<typeof updateScheme.mutateAsync>[0]['body'],
    ) => {
      await updateScheme.mutateAsync({ code: scheme.code, body });
    },
    [updateScheme],
  );

  const handleViewDetails = React.useCallback(
    (scheme: IdentifierSchemeRow) =>
      setOverlayTarget({
        mode: 'view',
        id: scheme.code,
      }),
    [],
  );

  const handleCreate = React.useCallback(
    () =>
      setOverlayTarget({
        mode: 'create',
        ...(query.countryCode ? { parentId: query.countryCode } : {}),
      }),
    [query.countryCode],
  );

  const handleRowClick = handleViewDetails;

  // ── Erreurs ────────────────────────────────────────────────────────
  const queryError = list.error;
  const pageError = queryError ?? updateScheme.error;

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={IdIcon}
        description={t('page.description')}
        className="mb-6"
        badges={[
          ...(list.data && !list.isError
            ? [{ label: t('page.currentPageCount', { count: loadedCount }) }]
            : []),
          ...(query.q ? [{ label: `${t('filters.search')}: ${query.q}` }] : []),
          ...(query.kind ? [{ label: `${t('filters.kind')}: ${getKindLabel(query.kind)}` }] : []),
          ...(query.countryCode
            ? [
                {
                  label: `${t('filters.country')}: ${query.countryCode}`,
                },
              ]
            : []),
          ...(query.isEnabled !== undefined
            ? [
                {
                  label: `${t('filters.enabled')}: ${
                    String(query.isEnabled) === 'true' ? t('values.enabled') : t('values.disabled')
                  }`,
                },
              ]
            : []),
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
              onClick={handleRefresh}
              disabled={isRefreshing}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden="true"
              />
              {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
          </div>
        }
      />

      {list.isFetching && !list.isError && (
        <div
          aria-busy="true"
          className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
        >
          <LoadingResource label={t('page.loadingSchemes')} />
        </div>
      )}

      {/* ── Bannière d'erreur ─────────────────────────────────────── */}
      {pageError && (
        <ErrorState
          error={pageError}
          retryable={Boolean(queryError)}
          onRetry={
            queryError
              ? () => {
                  if (list.isError) void list.refetch();
                }
              : undefined
          }
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {/* ── Table ────────────────────────────────────────────────── */}
      {!list.isError && (
        <IdentifierSchemesTable
          data={rows}
          query={query}
          nextCursor={nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          onUpdateIdentifierScheme={handleUpdateScheme}
          onRowClick={handleRowClick}
          actions={{
            onViewDetails: handleViewDetails,
            onEdit: handleEdit,
            onDelete: handleDelete,
          }}
          emptyTitle={t('table.emptyTitle')}
          emptyDescription={t('table.emptyDescription')}
          skeletonRows={8}
        />
      )}

      {/* ── Confirmation de suppression ───────────────────────────── */}
      <ConfirmDialog
        open={Boolean(deletingScheme)}
        onOpenChange={(open) => {
          if (!open) setDeletingScheme(null);
        }}
        onConfirm={async () => {
          if (!deletingScheme) return;
          try {
            await deleteScheme.mutateAsync(deletingScheme.code);
            setDeletingScheme(null);
          } catch {
            // L'erreur est rendue dans le dialog ouvert.
          }
        }}
        isPending={deleteScheme.isPending}
        title={t('delete.title')}
        description={t('delete.description', {
          code: deletingScheme?.code ?? '',
        })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteScheme.isError && (
          <ErrorState
            error={deleteScheme.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// HELPER
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ligne de statut "chargement en cours" — icône dots + label.
 *
 * Extrait pour rester identique au pattern utilisé dans
 * `CountriesListPage` (aucun style ad-hoc dupliqué).
 */
function LoadingResource({ label }: { label: string }): React.JSX.Element {
  return (
    <span className="inline-flex flex-row items-center gap-2">
      <Spinner size="sm" ariaLabel={label} />
      {label}
    </span>
  );
}
