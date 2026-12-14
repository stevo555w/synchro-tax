'use client';

/**
 * @module app/[locale]/(app)/o/[organizationId]/accounting/categories/page
 *
 * @description **Page org-scoped de gestion des catégories comptables**
 * — route `/o/[organizationId]/accounting/categories`.
 *
 * **Portée** : `organization` — l'org admin gère **ses propres**
 * catégories comptables (création, édition, suppression, désactivation)
 * lorsque l'utilisateur possède `accounting.write`.
 * Les catégories **système** (partagées) sont visibles en LECTURE dans
 * cette liste mais ne sont ni modifiables ni supprimables dans cette vue.
 *
 * **Architecture mono-fichier** — 4 niveaux (miroir de la page admin) :
 *
 *   1. **`AccountingCategoriesOrgPage`** (export default) — wrappe le
 *      contenu dans `<Suspense>` avec un état de chargement localisé
 *      pendant la résolution des paramètres URL.
 *
 *   2. **`AccountingCategoriesOrgPageInner`** — lit `searchParams` +
 *      `useParams()` (pour `organizationId`), parse en `initialQuery`,
 *      force un remount via `key={orgId}:{queryKey}` quand l'URL ou
 *      l'organisation changent.
 *
 *   3. **`AccountingCategoriesOrgView`** — composant principal :
 *      state de la query, fetch via `useAccountingCategories`,
 *      mutations, `<PageHeader>` avec badges dynamiques, table
 *      `<CategoriesTable scope="organization">`, dialog de suppression.
 *
 *   4. **`parseOrgQuery`** — helper pur, testable isolément, qui
 *      valide chaque paramètre URL (rejette silencieusement les
 *      valeurs malformées).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DIFFÉRENCES AVEC LA PAGE ADMIN
 * ════════════════════════════════════════════════════════════════════════
 *
 * | Aspect | Admin (platform) | Org (organization) |
 * |---|---|---|
 * | Hook fetch | `usePlatformAccountingCategories` | `useAccountingCategories` |
 * | Hook delete | `useDeletePlatformAccountingCategory` | `useDeleteAccountingCategory` |
 * | Scope table | `"platform"` | `"organization"` |
 * | Filtres URL | `scopeKind`, `organizationId` | ❌ exclus |
 * | Badges header | portée + nature + état | nature + état |
 * | Remount key | `{queryKey}` | `{orgId}:{queryKey}` |
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`useParams()` + `useSearchParams()`** — les deux hooks sont
 *    client-only; le boundary `<Suspense>` fournit un fallback visible.
 *    Le `key` du remount
 *    combine `orgId` ET `queryKey` : naviguer vers une autre org
 *    remonte le composant (nouveau contexte), changer les filtres
 *    aussi. Sans `orgId` dans la clé, un changement d'org garderait
 *    les données de l'ancienne org à l'écran pendant le refetch.
 *
 * ⚠️ **`parseOrgQuery` — pas de `scopeKind` ni `organizationId`** —
 *    ces filtres sont **platform-only** (l'org admin ne voit QUE ses
 *    propres catégories + les catégories système en lecture). Les
 *    accepter dans l'URL ouvrirait une surface d'attaque inutile
 *    (l'API rejetterait de toute façon).
 *
 * ⚠️ **`keepPreviousData`** — même raison que la page admin : UX
 *    pagination fluide pendant les refetch.
 *
 * ⚠️ **`LoadingState` early return** — premier render uniquement.
 *    Couvre le cas refetch après montage (le `loading.tsx` sibling
 *    couvre la navigation client).
 *
 * ⚠️ **Overlay URL (`setOverlayTarget`)** — le pattern est IDENTIQUE
 *    à la page admin (`?view=<id>`, `?edit=<id>`, `?create`). Le
 *    registre d'overlay au niveau
 *    `o/[organizationId]/accounting/layout.tsx` détecte ces paramètres
 *    et rend le
 *    composant approprié (`<CategoryDetails scope="organization">`,
 *    `<CategoryForm scope="organization">`). Les actions d'écriture
 *    sont masquées sans `accounting.write`; l'API reste l'autorité.
 *
 * ⚠️ **Delete flow — 409 possible** — si la catégorie est référencée
 *    par une écriture comptable, le backend renvoie **409 Conflict**.
 *    `deleteError` capture l'erreur et `<ErrorState>` l'affiche DANS
 *    le dialog (sans le fermer) — l'utilisateur peut annuler, puis
 *    désactiver la catégorie (`isActive: false`) via l'édition si
 *    l'utilisateur possède `accounting.write`.
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`Suspense`, `useMemo`, `useState`, `useCallback`)
 *   - `next/navigation` (`useParams`, `useSearchParams`)
 *   - `next-intl` (`useTranslations`)
 *   - `@tanstack/react-query` (`keepPreviousData`)
 *   - `@hugeicons/core-free-icons` (`CalculatorIcon`, `RefreshIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@/components/common/confirm-dialog` (`ConfirmDialog`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/common/loading` (`Spinner`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`)
 *   - `@/components/layout/route-loading-state` (`LoadingState`)
 *   - `@/features/accounting/categories/table/table` (`CategoriesTable`)
 *   - `@/features/accounting/categories/table/types`
 *     (`AccountingCategoriesTableQuery`, `CategoryRow`,
 *      `isAccountingCategoryKind`)
 *   - `@/features/accounting/hooks`
 *     (`useAccountingCategories`, `useDeleteAccountingCategory`)
 *   - `@/lib/constants/permissions` (`PERMISSION`)
 *   - `@/lib/constants/routes` (`setOverlayTarget`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *
 * Utilisé par :
 *   - Route `/[locale]/o/[organizationId]/accounting/categories`
 *   - Navigation depuis `o/[organizationId]/accounting` (section hub)
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountingCategories` — MÊME
 * namespace que l'admin, source unique)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `organizationPage.{title,eyebrow,description,loading,
 *            loadingDescription,emptyTitle,emptyDescription,
 *            loadErrorTitle,loadErrorDescription}`
 *   - `page.currentPageCount`
 *   - `actions.{refresh,refreshing,retry,delete,cancel,create}`
 *   - `filters.{kind,isActive}` (PAS de `filters.scope`)
 *   - `kinds.{income,expense}`
 *   - `values.{enabled,disabled}`
 *   - `delete.{title,description}`
 *   - (délégué à `<CategoriesTable>`) `table.*`, `pagination.*`,
 *     `searchPlaceholder`, `emptySearch*`, et `scopes.system` (affiché
 *     en badge de ligne mais pas en filtre)
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0046_accounting_category_posting_config`
 */

import * as React from 'react';
import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { keepPreviousData } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Add01Icon, CalculatorIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { CategoriesTable } from '@/features/accounting/categories/table/table';
import {
  isAccountingCategoryKind,
  type AccountingCategoriesTableQuery,
  type CategoryRow,
} from '@/features/accounting/categories/table/types';
import { useAccountingCategories, useDeleteAccountingCategory } from '@/features/accounting/hooks';
import { PERMISSION } from '@/lib/constants/permissions';
import { setOverlayTarget } from '@/lib/constants/routes';
import { useAuth } from '@/providers/auth-provider';

// ════════════════════════════════════════════════════════════════════════════
// HELPERS — PARSING URL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Parse les `searchParams` URL en `AccountingCategoriesTableQuery`
 * validée — **version org-scoped**.
 *
 * **Différences vs `parseAdminQuery`** :
 *   - `scopeKind` et `organizationId` NE SONT PAS parsés (filtres
 *     platform-only, exclus par sécurité).
 *   - Tous les autres filtres sont identiques.
 *
 * **Pure function** — testable isolément.
 *
 * @param sp `URLSearchParams` de l'URL courante, ou `null`.
 * @returns Query object validée (vide si aucun filtre appliqué).
 */
function parseOrgQuery(sp: URLSearchParams | null): AccountingCategoriesTableQuery {
  if (!sp) return {};
  const query: AccountingCategoriesTableQuery = {};

  const q = sp.get('q') || undefined;
  const cursor = sp.get('cursor') || undefined;
  const limitStr = sp.get('limit');
  const kind = sp.get('kind') || undefined;
  const isActive = sp.get('isActive') || undefined;

  if (q) query.q = q;
  if (cursor) query.cursor = cursor;
  if (limitStr) {
    const limitValue = Number(limitStr);
    if (Number.isInteger(limitValue) && limitValue >= 1 && limitValue <= 200) {
      query.limit = limitValue;
    }
  }
  if (isAccountingCategoryKind(kind)) query.kind = kind;
  if (isActive === 'true' || isActive === 'false') query.isActive = isActive;

  return query;
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE — export default
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page org-scoped `/o/[organizationId]/accounting/categories`.
 *
 * Wrappe le contenu dans un `<Suspense>` pour isoler `useSearchParams()`
 * et `useParams()` avec un état de chargement explicite.
 */
export default function AccountingCategoriesOrgPage() {
  return (
    <Suspense fallback={<AccountingCategoriesOrgLoadingFallback />}>
      <AccountingCategoriesOrgPageInner />
    </Suspense>
  );
}

/**
 * Fallback pendant la résolution des paramètres de recherche de la page.
 *
 * @returns État de chargement localisé pour les catégories de l’organisation.
 */
function AccountingCategoriesOrgLoadingFallback(): React.JSX.Element {
  const t = useTranslations('admin.reference.accountingCategories');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('organizationPage.loading')}
      description={t('organizationPage.loadingDescription')}
    />
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INNER — lecture params + parsing
// ════════════════════════════════════════════════════════════════════════════

/**
 * Composant interne — sépare la lecture des hooks client (params +
 * searchParams) du rendu principal.
 */
function AccountingCategoriesOrgPageInner() {
  const params = useParams<{ organizationId?: string }>();
  const searchParams = useSearchParams();

  const orgId = typeof params.organizationId === 'string' ? params.organizationId : '';

  const initialQuery = React.useMemo(() => parseOrgQuery(searchParams), [searchParams]);

  // `key` structurel — remount quand l'URL OU l'organisation changent.
  const queryKey = React.useMemo(() => JSON.stringify(initialQuery), [initialQuery]);
  const remountKey = `${orgId}:${queryKey}`;

  return (
    <AccountingCategoriesOrgView
      key={remountKey}
      organizationId={orgId}
      initialQuery={initialQuery}
    />
  );
}

// ════════════════════════════════════════════════════════════════════════════
// VIEW — composant principal
// ════════════════════════════════════════════════════════════════════════════

interface AccountingCategoriesOrgViewProps {
  /** Organisation propriétaire de la route courante. */
  organizationId: string;
  /** Filtres initiaux parsés depuis l'URL. */
  initialQuery: AccountingCategoriesTableQuery;
}

/**
 * Vue principale — orchestre fetch, mutations, header, table et dialog.
 *
 * @param props `initialQuery` parsé depuis l'URL.
 * @returns La page complète avec header, table et dialog de suppression.
 */
function AccountingCategoriesOrgView({
  organizationId,
  initialQuery,
}: AccountingCategoriesOrgViewProps) {
  const t = useTranslations('admin.reference.accountingCategories');
  const { session } = useAuth();
  const canWriteCategories =
    session?.organizationPermissions[organizationId]?.includes(PERMISSION.ACCOUNTING_WRITE) ??
    false;

  // ── State ─────────────────────────────────────────────────────────
  const [query, setQuery] = React.useState<AccountingCategoriesTableQuery>(() => ({
    limit: 50,
    ...initialQuery,
  }));
  const [deletingCategory, setDeletingCategory] = React.useState<CategoryRow | null>(null);
  const [deleteError, setDeleteError] = React.useState<Error | null>(null);

  // ── Fetch + mutation (org-scoped) ─────────────────────────────────
  const list = useAccountingCategories(query, {
    placeholderData: keepPreviousData,
  });
  const remove = useDeleteAccountingCategory();

  const rows = list.data?.items ?? [];

  // ── Handlers ──────────────────────────────────────────────────────
  const openDetails = React.useCallback(
    (category: CategoryRow) => setOverlayTarget({ mode: 'view', id: category.id }),
    [],
  );

  const editCategory = React.useCallback(
    (category: CategoryRow) => setOverlayTarget({ mode: 'edit', id: category.id }),
    [],
  );

  const startDelete = React.useCallback((category: CategoryRow) => {
    setDeleteError(null);
    setDeletingCategory(category);
  }, []);

  const handleRefresh = React.useCallback(() => {
    void list.refetch();
  }, [list]);

  const handleDelete = async () => {
    if (!deletingCategory) return;
    setDeleteError(null);
    try {
      await remove.mutateAsync(deletingCategory.id);
      setDeletingCategory(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  // ── Loading (premier render) ──────────────────────────────────────
  if (list.isPending && !list.data) {
    return (
      <LoadingState
        variant="centered"
        className="min-h-full flex-1"
        label={t('organizationPage.loading')}
        description={t('organizationPage.loadingDescription')}
      />
    );
  }

  // ── Badges header (dynamiques — PAS de scope badge) ───────────────
  const headerBadges = [
    ...(list.data && !list.isError
      ? [
          {
            label: t('page.currentPageCount', { count: rows.length }),
          },
        ]
      : []),
    ...(query.kind ? [{ label: `${t('filters.kind')}: ${t(`kinds.${query.kind}`)}` }] : []),
    ...(query.isActive !== undefined
      ? [
          {
            label: `${t('filters.isActive')}: ${
              query.isActive === 'true' ? t('values.enabled') : t('values.disabled')
            }`,
          },
        ]
      : []),
  ];

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('organizationPage.title')}
        eyebrow={t('organizationPage.eyebrow')}
        eyebrowIcon={CalculatorIcon}
        description={t('organizationPage.description')}
        badges={headerBadges}
        className="mb-6"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWriteCategories ? (
              <Button
                type="button"
                className="h-10 gap-2"
                onClick={() => setOverlayTarget({ mode: 'create' })}
              >
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                {t('actions.create')}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full rounded-lg sm:w-auto"
              onClick={handleRefresh}
              disabled={list.isFetching}
            >
              {list.isFetching ? (
                <Spinner size="sm" ariaLabel={t('actions.refreshing')} />
              ) : (
                <HugeiconsIcon icon={RefreshIcon} className="size-4" aria-hidden />
              )}
              {list.isFetching ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
          </div>
        }
      />

      {/* ── Erreur de chargement ────────────────────────────────── */}
      {list.isError && (
        <ErrorState
          error={list.error}
          title={t('organizationPage.loadErrorTitle')}
          description={t('organizationPage.loadErrorDescription')}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {/* ── Table (scope="organization") ─────────────────────────── */}
      {!list.isError && list.data && (
        <CategoriesTable
          scope="organization"
          data={rows}
          query={query}
          nextCursor={list.data.nextCursor ?? null}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          onRowClick={openDetails}
          actions={{
            onViewDetails: openDetails,
            ...(canWriteCategories ? { onEdit: editCategory, onDelete: startDelete } : {}),
          }}
          className="rounded-xl"
          emptyTitle={t('organizationPage.emptyTitle')}
          emptyDescription={t('organizationPage.emptyDescription')}
          skeletonRows={8}
        />
      )}

      {/* ── Dialog de suppression ───────────────────────────────── */}
      <ConfirmDialog
        open={Boolean(deletingCategory)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingCategory(null);
            setDeleteError(null);
          }
        }}
        onConfirm={handleDelete}
        isPending={remove.isPending}
        title={t('delete.title')}
        description={
          deletingCategory ? t('delete.description', { label: deletingCategory.label }) : undefined
        }
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteError && <ErrorState error={deleteError} retryable={false} variant="compact" />}
      </ConfirmDialog>
    </PageContainer>
  );
}
