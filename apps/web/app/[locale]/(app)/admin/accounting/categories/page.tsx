'use client';

/**
 * @module app/[locale]/(app)/admin/accounting/categories/page
 *
 * @description **Page d'administration plateforme des catégories
 * comptables** — route `/admin/accounting/categories`.
 *
 * **Portée** : `platform` — l'admin plateforme gère les catégories
 * **SYSTÈME** (partagées entre toutes les orgs) ET les catégories
 * propres à **N'IMPORTE QUELLE** organisation.
 *
 * **Architecture mono-fichier** — 4 niveaux :
 *
 *   1. **`AccountingCategoriesAdminPage`** (export default) — wrappe
 *      le contenu dans un `<Suspense>` boundary. Requirement Next.js 15
 *      pour `useSearchParams()` (build fail sinon : `Missing Suspense
 *      boundary with useSearchParams`).
 *
 *   2. **`AccountingCategoriesAdminPageInner`** — lit les
 *      `searchParams` URL, les parse en `initialQuery` validée, force
 *      un remount de la View via `key={queryKey}` quand l'URL change
 *      structurellement.
 *
 *   3. **`AccountingCategoriesAdminView`** — composant principal :
 *      state de la query, fetch via `usePlatformAccountingCategories`,
 *      mutations, `<PageHeader>` avec badges dynamiques, table
 *      `<CategoriesTable>`, dialog de suppression.
 *
 *   4. **`parseAdminQuery`** — helper pur, testable isolément, qui
 *      valide chaque paramètre URL (rejette silencieusement les
 *      valeurs malformées).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`useSearchParams()` + `<Suspense>`** — la lecture des paramètres
 *    URL est isolée dans un boundary avec un état de chargement localisé,
 *    afin d’éviter un écran vide pendant leur résolution.
 *
 * ⚠️ **`key={queryKey}` sur `<AccountingCategoriesAdminView>`** —
 *    quand `initialQuery` change structurellement (navigation vers une
 *    autre URL `/admin/accounting/categories?scopeKind=system`), le
 *    composant remonte avec un state frais. Sans `key`, le `useState`
 *    lazy init ne se redéclencherait pas et la table afficherait les
 *    résultats de l'ancienne URL.
 *
 *    ⚠️ Trade-off — le remount perd le scroll position et l'état UI
 *       transitoire. Acceptable car l'utilisateur qui change l'URL via
 *       un lien externe s'attend à une "nouvelle" page. Les
 *       changements de filtre DANS la table (`onQueryChange`) ne
 *       touchent PAS l'URL → pas de remount.
 *
 * ⚠️ **Validation stricte des filtres URL** — seules les valeurs
 *    reconnues sont appliquées :
 *      - `kind ∈ {income, expense}` ;
 *      - `isActive ∈ {'true', 'false'}` (string, forme HTTP) ;
 *      - `scopeKind ∈ {system, organization}` (platform only) ;
 *      - `organizationId` doit matcher `UUID_REGEX` ;
 *      - `limit ∈ [1, 200]`.
 *    Toute valeur invalide est silencieusement ignorée → défaut
 *    appliqué. Empêche `?limit=99999` ou `?kind=hacked` via
 *    manipulation d'URL.
 *
 * ⚠️ **`keepPreviousData`** — TanStack Query placeholderData :
 *    pendant le refetch (changement de page/filtre), la table garde
 *    les données précédentes affichées au lieu de flasher un état
 *    vide. UX pagination fluide.
 *
 * ⚠️ **`LoadingState` early return** — avant le premier render
 *    (`isPending && !data`), on affiche un état centré avec le titre et
 *    la description au lieu du `PageHeader` + table vide. Le
 *    `loading.tsx` sibling couvre aussi la navigation client.
 *
 * ⚠️ **Badges `<PageHeader>`** — 3 badges dynamiques reflétant les
 *    filtres ACTIFS :
 *      - count de la page courante (pas le total — le curseur keyset
 *        n'expose pas de total) ;
 *      - portée filtre (system/organization) ;
 *      - kind filtre (income/expense) ;
 *      - isActive filtre (enabled/disabled).
 *    L'admin voit d'un coup d'œil ce qui est filtré, sans lire l'URL.
 *
 * ⚠️ **`onRowClick` + `onViewDetails`** — double accès au détail :
 *    clic sur la ligne OU menu contextuel. Les deux appellent
 *    `setOverlayTarget({ mode: 'view', id })` qui pousse une query
 *    param (`?view=<id>`) sur l'URL courante. Le registre d'overlay
 *    (au niveau `admin/layout.tsx`) détecte ce param et rend
 *    `<CategoryDetails scope="platform" id={id} />`.
 *
 * ⚠️ **Delete flow** — 2 étapes :
 *      1. `startDelete(category)` — ouvre le dialog, stocke la
 *         catégorie dans `deletingCategory` state.
 *      2. `handleDelete()` — déclenche `remove.mutateAsync(id)`. En
 *         cas d'erreur backend (409 si référencée par une écriture),
 *         `deleteError` capture l'erreur et `<ErrorState>` l'affiche
 *         DANS le dialog (sans le fermer).
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`Suspense`, `useMemo`, `useState`, `useCallback`)
 *   - `next/navigation` (`useSearchParams`)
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
 *      `isAccountingCategoryKind`,
 *      `isAccountingCategoryScopeKind`)
 *   - `@/features/accounting/hooks`
 *     (`useDeletePlatformAccountingCategory`,
 *      `usePlatformAccountingCategories`)
 *   - `@/lib/constants/routes` (`setOverlayTarget`)
 *
 * Utilisé par :
 *   - Route `/[locale]/admin/accounting/categories`
 *   - Navigation depuis `/admin` (module index), sidebar admin,
 *     command menu
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountingCategories`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `page.{title,eyebrow,description,loading,loadingDescription,
 *            currentPageCount,emptyTitle,emptyDescription,
 *            loadErrorTitle,loadErrorDescription}`
 *   - `actions.{refresh,refreshing,retry,delete,cancel}`
 *   - `filters.{scope,kind,isActive}`
 *   - `scopes.{system,organization}`
 *   - `kinds.{income,expense}`
 *   - `values.{enabled,disabled}`
 *   - `delete.{title,description}`
 *   - (délégué à `<CategoriesTable>`) `table.*`, `pagination.*`,
 *     `searchPlaceholder`, `emptyTitle`, `emptyDescription`,
 *     `emptySearchTitle`, `emptySearchDescription`
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0046_accounting_category_posting_config`
 */

import * as React from 'react';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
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
  isAccountingCategoryScopeKind,
  type AccountingCategoriesTableQuery,
  type CategoryRow,
} from '@/features/accounting/categories/table/types';
import {
  useDeletePlatformAccountingCategory,
  usePlatformAccountingCategories,
} from '@/features/accounting/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';

// ════════════════════════════════════════════════════════════════════════════
// HELPERS — PARSING URL
// ════════════════════════════════════════════════════════════════════════════

/** Regex UUID v4 (accepte aussi v1-v5 pour la robustesse). */
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Parse les `searchParams` URL en `AccountingCategoriesTableQuery` validée.
 *
 * **Pure function** — aucun side-effect, aucun hook, aucun `window`.
 * Testable avec un `URLSearchParams` mock.
 *
 * **Validation stricte** — chaque paramètre est validé avant d'être
 * inclus dans la query (cf. JSDoc de fichier pour la liste complète).
 *
 * @param sp `URLSearchParams` de l'URL courante, ou `null` si non
 *           disponible (Suspense boundary en cours de résolution).
 * @returns Query object validée (vide si aucun filtre appliqué).
 */
function parseAdminQuery(sp: URLSearchParams | null): AccountingCategoriesTableQuery {
  if (!sp) return {};
  const query: AccountingCategoriesTableQuery = {};

  const q = sp.get('q') || undefined;
  const cursor = sp.get('cursor') || undefined;
  const limitStr = sp.get('limit');
  const kind = sp.get('kind') || undefined;
  const isActive = sp.get('isActive') || undefined;
  const scopeKind = sp.get('scopeKind') || undefined;
  const organizationId = sp.get('organizationId') || undefined;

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
  if (isAccountingCategoryScopeKind(scopeKind)) query.scopeKind = scopeKind;
  if (organizationId && UUID_REGEX.test(organizationId)) {
    query.organizationId = organizationId;
  }

  return query;
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE — export default
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page admin `/admin/accounting/categories`.
 *
 * Wrappe le contenu dans un `<Suspense>` pour supporter
 * `useSearchParams()` (Next.js 15).
 */
export default function AccountingCategoriesAdminPage() {
  return (
    <Suspense fallback={<AccountingCategoriesAdminLoadingFallback />}>
      <AccountingCategoriesAdminPageInner />
    </Suspense>
  );
}

/**
 * Fallback pendant la résolution des paramètres de recherche de la page.
 *
 * @returns État de chargement localisé pour les catégories plateforme.
 */
function AccountingCategoriesAdminLoadingFallback(): React.JSX.Element {
  const t = useTranslations('admin.reference.accountingCategories');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('page.loading')}
      description={t('page.loadingDescription')}
    />
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INNER — lecture params + parsing
// ════════════════════════════════════════════════════════════════════════════

/**
 * Composant interne — sépare la lecture de `useSearchParams()` (qui
 * doit être dans `<Suspense>`) du rendu principal.
 */
function AccountingCategoriesAdminPageInner() {
  const searchParams = useSearchParams();

  const initialQuery = React.useMemo(() => parseAdminQuery(searchParams), [searchParams]);

  // `key` structurel — remount propre quand les filtres URL changent.
  const queryKey = React.useMemo(() => JSON.stringify(initialQuery), [initialQuery]);

  return <AccountingCategoriesAdminView key={queryKey} initialQuery={initialQuery} />;
}

// ════════════════════════════════════════════════════════════════════════════
// VIEW — composant principal
// ════════════════════════════════════════════════════════════════════════════

interface AccountingCategoriesAdminViewProps {
  /** Filtres initiaux parsés depuis l'URL. */
  initialQuery: AccountingCategoriesTableQuery;
}

/**
 * Vue principale — orchestre fetch, mutations, header, table et dialog.
 *
 * @param props `initialQuery` parsé depuis l'URL.
 * @returns La page complète avec header, table et dialog de suppression.
 */
function AccountingCategoriesAdminView({ initialQuery }: AccountingCategoriesAdminViewProps) {
  const t = useTranslations('admin.reference.accountingCategories');

  // ── State ─────────────────────────────────────────────────────────
  const [query, setQuery] = React.useState<AccountingCategoriesTableQuery>(() => ({
    limit: 50,
    ...initialQuery,
  }));
  const [deletingCategory, setDeletingCategory] = React.useState<CategoryRow | null>(null);
  const [deleteError, setDeleteError] = React.useState<Error | null>(null);

  // ── Fetch + mutation ──────────────────────────────────────────────
  const list = usePlatformAccountingCategories(query, {
    placeholderData: keepPreviousData,
  });
  const remove = useDeletePlatformAccountingCategory();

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
        label={t('page.loading')}
        description={t('page.loadingDescription')}
      />
    );
  }

  // ── Badges header (dynamiques) ────────────────────────────────────
  const headerBadges = [
    ...(list.data && !list.isError
      ? [
          {
            label: t('page.currentPageCount', { count: rows.length }),
          },
        ]
      : []),
    ...(query.scopeKind
      ? [
          {
            label: `${t('filters.scope')}: ${t(`scopes.${query.scopeKind}`)}`,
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
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={CalculatorIcon}
        description={t('page.description')}
        badges={headerBadges}
        className="mb-6"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              className="h-10 gap-2"
              onClick={() => setOverlayTarget({ mode: 'create' })}
            >
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
            </Button>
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
          title={t('page.loadErrorTitle')}
          description={t('page.loadErrorDescription')}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {/* ── Table ────────────────────────────────────────────────── */}
      {!list.isError && list.data && (
        <CategoriesTable
          scope="platform"
          data={rows}
          query={query}
          nextCursor={list.data.nextCursor ?? null}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          onRowClick={openDetails}
          actions={{
            onViewDetails: openDetails,
            onEdit: editCategory,
            onDelete: startDelete,
          }}
          className="rounded-xl"
          emptyTitle={t('page.emptyTitle')}
          emptyDescription={t('page.emptyDescription')}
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
