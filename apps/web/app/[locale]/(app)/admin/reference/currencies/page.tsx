'use client';

/**
 * Rôle : **Page d'administration des devises de référence** — vue
 * admin affichée sur `/admin/reference/currencies`. Combine dans UN
 * SEUL fichier Client Component :
 *
 *   1. **State de la query** — `query` (`CurrenciesTableQuery` :
 *      `limit`, `q`, `cursor`, `isEnabled`) conservé en `useState`.
 *      Sert de source pour la clé TanStack Query et les facettes
 *      actives.
 *   2. **Queries & mutations** — `useCurrencies(query)` (query list)
 *      + `useUpdateCurrency()` (édition inline + toggle statut) +
 *      `useDeleteCurrency()` (suppression confirmée).
 *   3. **UI admin** — `<PageHeader>` avec icône, compteur de résultats
 *      sans badge et bouton Refresh ; état d'erreur partagé (`ErrorState`)
 *      si une query échoue ; `<CurrenciesTable>` (data-table paginée) reçoit
 *      toutes les props ; `<Dialog>` d'édition complète
 *      (`<CurrenciesForm>` batch) ; `<ConfirmDialog>` de suppression.
 *   4. **Callbacks** — `onViewDetails` (fiche overlay),
 *      `onViewExchangeRatesAsBase` et `onViewExchangeRatesAsQuote`
 *      (routes enfants), `onEdit`
 *      (ouvre le dialog), `onSetEnabled` (toggle rapide), `onDelete`
 *      (ouvre la confirmation), `onUpdateCurrency` (édition inline),
 *      `onRefresh` (refetch de toutes les queries).
 *
 * **Architecture** — 2 composants, responsabilités séparées :
 *
 *   - **`CurrenciesListPage`** (ce fichier) — orchestre les données,
 *     les mutations, le header, les dialogs, la bannière d'erreur.
 *   - **`<CurrenciesTable>`** (`../../table/table.tsx`) — composant
 *     prop-driven (comme `<CountriesTable>`) qui gère uniquement
 *     son UI interne : debounce de recherche, pagination keyset,
 *     facetted filter, rendu de `<DataTable>`.
 *
 * **Flux de données** :
 *
 *   ```
 *   User tape dans search → CurrenciesTable (debounce 350ms)
 *     → emitQueryChange({ q: 'XAF' })
 *     → onQueryChange(nextQuery)
 *     → page setQuery(nextQuery)
 *     → useCurrencies(nextQuery) refetch
 *     → page re-render avec list.data à jour
 *     → CurrenciesTable re-render avec nouvelles data
 *   ```
 *
 *   Le flux est **unidirectionnel** : la page est la seule source de
 *   vérité pour `query`. La table émet des intentions via
 *   `onQueryChange`, la page décide de les appliquer.
 *
 * ⚠️ **`'use client'` obligatoire** — le fichier utilise `useState`,
 *    `useTranslations`, `useRouter`, `useMutation` (via les hooks
 *    `useUpdateCurrency` / `useDeleteCurrency`), `useQuery` (via
 *    `useCurrencies`), tous client-only. La page devient responsable
 *    du rendu complet (pas de Server Component wrapper).
 *
 * ⚠️ **Pas de parsing searchParams URL** — la query initiale est
 *    `{ limit: 50 }` (pas de lecture d'URL). Si le besoin de
 *    partage d'URL avec filtres émerge, on pourra ajouter un
 *    `useSearchParams` + `<Suspense>` (comme `<UsersPage>`).
 *    Aujourd'hui, la query est éphémère (perdue au refresh du
 *    navigateur) — comportement acceptable car les filtres sont
 *    légers.
 *
 * ⚠️ **`useCurrencyColumns` — configuration déléguée à la table** —
 *    la page ne construit PAS les colonnes. Elle fournit les
 *    dépendances à la table via props :
 *      - `onUpdateCurrency` (mutation inline) — pour `onSave` des
 *        cellules éditables ;
 *      - `actions` — callbacks du menu contextuel.
 *    La table appelle `useCurrencyColumns(...)` en interne avec ces
 *    props fusionnées.
 *
 * ⚠️ **`updateCurrency.reset()` avant chaque action** — évite
 *    qu'une erreur d'une mutation précédente (autre devise)
 *    s'affiche sur le nouveau dialog. Chaque mutation démarre avec
 *    un état d'erreur propre.
 *
 * ⚠️ **Bannière d'erreur — priorité `list > updateCurrency`** —
 *    affiche le message de la PREMIÈRE query en erreur. Évite
 *    d'afficher 2 erreurs empilées si tout échoue (réseau, backend
 *    down). Le bouton « Réessayer » refetch `list` uniquement — la
 *    mutation `updateCurrency` n'est PAS refetchée (c'est une
 *    mutation, pas une query, elle n'a pas de stale state).
 *
 * ⚠️ **En-tête sans chips** — le compteur de la page courante est rendu
 *    en texte secondaire près de Refresh. La recherche et le statut
 *    restent visibles dans les contrôles de la table.
 *
 * ⚠️ **`onSetEnabled` — toggle rapide vs `onEdit`** — deux actions
 *    distinctes :
 *      - `onSetEnabled` : mutation `PATCH isEnabled` immédiate
 *        (réversible en un clic inverse). Pas de dialog.
 *      - `onEdit` : ouvre le `<Dialog>` avec `<CurrenciesForm>`
 *        pour une édition complète (batch — plusieurs champs d'un
 *        coup).
 *
 * ⚠️ **`loadedCount` — count de la page courante, pas le total** —
 *    `list.data?.items?.length` renvoie le nombre d'items chargés
 *    sur CETTE page (≤ limit), pas le total global. Le label i18n
 *    `page.currentPageCount` précise "sur cette page".
 *
 * ⚠️ **i18n — `admin.reference.currencies.*`** — clés utilisées dans
 *    CE fichier :
 *      - `page.{eyebrow,title,description,currentPageCount}`
 *      - `actions.{refresh,refreshing,retry}`
 *      - `filters.{search,enabled}`
 *      - `values.{enabled,disabled}`
 *      - `form.{editTitle,editDescription}`
 *      - `delete.{title,description}`
 *      - `actions.{delete,cancel}`
 *
 * Dépend de :
 *   - `react` (`useState`, `useCallback`, `useMemo`)
 *   - `next-intl` (`useTranslations`)
 *   - `@tanstack/react-query` (`keepPreviousData`)
 *   - `@hugeicons/core-free-icons` (`RefreshIcon`)
 *   - `@hugeicons/core-free-icons` (`CoinsDollarIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/dialog` (`Dialog`, `DialogContent`,
 *     `DialogDescription`, `DialogHeader`, `DialogTitle`)
 *   - `@/components/common/confirm-dialog` (`ConfirmDialog`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`)
 *   - `@/features/reference/hooks`
 *     (`useCurrencies`, `useDeleteCurrency`, `useUpdateCurrency`)
 *   - `@/i18n/navigation` (`useRouter`)
 *   - `@/lib/constants/routes` (`adminPaths`)
 *   - `../../currencies-form` (`CurrenciesForm`)
 *   - `../../table/table` (`CurrenciesTable`)
 *   - `../../table/types` (`CurrenciesTableQuery`, `CurrencyRow`)
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/reference/currencies`
 *
 * Migrations d'origine :
 *   - `0001_foundation` (currencies)
 *   - `0002_identity` (users — audit createdBy)
 *   - `0011_row_level_security` (RLS)
 *   - `0021_rls_supabase_hardening` (RLS Supabase)
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, CoinsDollarIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useCurrencies, useDeleteCurrency, useUpdateCurrency } from '@/features/reference/hooks';
import { useRouter } from '@/i18n/navigation';
import { adminPaths, setOverlayTarget } from '@/lib/constants/routes';

import { CurrenciesTable } from '@/features/reference/currencies/table/table';
import type {
  CurrenciesTableQuery,
  CurrencyRow,
} from '@/features/reference/currencies/table/types';

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page d'administration des devises — orchestre queries, mutations,
 * header, dialogs et bannière d'erreur.
 *
 * @returns Page complète avec header, table, dialog d'édition et
 *          confirmation de suppression.
 *
 * @example Route
 *   ```txt
 *   GET /fr/admin/reference/currencies
 *   → liste paginée + actions CRUD + filtre Activée/Désactivée
 *   ```
 */
export default function CurrenciesListPage(): React.JSX.Element {
  const t = useTranslations('admin.reference.currencies');
  const router = useRouter();

  // ── State de la query ──────────────────────────────────────────────
  const [query, setQuery] = React.useState<CurrenciesTableQuery>({ limit: 50 });

  // ── State des dialogs ──────────────────────────────────────────────
  const [deletingCurrency, setDeletingCurrency] = React.useState<CurrencyRow | null>(null);

  // ── Queries & mutations ────────────────────────────────────────────
  const list = useCurrencies(query, { placeholderData: keepPreviousData });
  const updateCurrency = useUpdateCurrency();
  const deleteCurrency = useDeleteCurrency();

  // ── Données dérivées ───────────────────────────────────────────────
  const rows = list.data?.items ?? [];
  const nextCursor = list.data?.nextCursor ?? undefined;
  const loadedCount = rows.length;

  // ── Callbacks ──────────────────────────────────────────────────────
  const handleRefresh = React.useCallback(() => {
    void list.refetch();
  }, [list]);

  const handleSetEnabled = React.useCallback(
    (currency: CurrencyRow, isEnabled: boolean) => {
      updateCurrency.reset();
      updateCurrency.mutate({ code: currency.code, body: { isEnabled } });
    },
    [updateCurrency],
  );

  const handleEdit = React.useCallback(
    (currency: CurrencyRow) =>
      setOverlayTarget({
        mode: 'edit',
        id: currency.code,
      }),
    [],
  );

  const handleDelete = React.useCallback(
    (currency: CurrencyRow) => {
      deleteCurrency.reset();
      setDeletingCurrency(currency);
    },
    [deleteCurrency],
  );

  const handleUpdateCurrency = React.useCallback(
    async (
      currency: CurrencyRow,
      body: Parameters<typeof updateCurrency.mutateAsync>[0]['body'],
    ) => {
      await updateCurrency.mutateAsync({ code: currency.code, body });
    },
    [updateCurrency],
  );

  const handleViewDetails = React.useCallback(
    (currency: CurrencyRow) =>
      setOverlayTarget({
        mode: 'view',
        id: currency.code,
      }),
    [],
  );

  const handleCreate = React.useCallback(() => setOverlayTarget({ mode: 'create' }), []);

  const handleRowClick = handleViewDetails;

  // ── Badges header ──────────────────────────────────────────────────
  const headerBadges = React.useMemo(
    () => [
      ...(list.data && !list.isError
        ? [{ label: t('page.currentPageCount', { count: loadedCount }) }]
        : []),
      ...(query.q ? [{ label: `${t('filters.search')}: ${query.q}` }] : []),
      ...(query.isEnabled
        ? [
            {
              label: `${t('filters.enabled')}: ${
                query.isEnabled === 'true' ? t('values.enabled') : t('values.disabled')
              }`,
            },
          ]
        : []),
    ],
    [list.data, list.isError, loadedCount, query, t],
  );

  // ── Erreurs ────────────────────────────────────────────────────────
  const pageError = list.error ?? updateCurrency.error;

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={CoinsDollarIcon}
        description={t('page.description')}
        className="mb-6"
        badges={headerBadges}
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

      {/* ── Table ────────────────────────────────────────────────── */}
      {!list.isError && (
        <CurrenciesTable
          data={rows}
          query={query}
          nextCursor={nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          onUpdateCurrency={handleUpdateCurrency}
          onRowClick={handleRowClick}
          actions={{
            onViewDetails: handleViewDetails,
            onViewExchangeRatesAsBase: (currency) =>
              router.push(adminPaths.referenceExchangeRatesForCurrency(currency.code, 'base')),
            onViewExchangeRatesAsQuote: (currency) =>
              router.push(adminPaths.referenceExchangeRatesForCurrency(currency.code, 'quote')),
            onEdit: handleEdit,
            onSetEnabled: handleSetEnabled,
            onDelete: handleDelete,
          }}
          emptyTitle={t('table.emptyTitle')}
          emptyDescription={t('table.emptyDescription')}
          skeletonRows={8}
        />
      )}

      {/* ── Confirmation de suppression ───────────────────────────── */}
      <ConfirmDialog
        open={Boolean(deletingCurrency)}
        onOpenChange={(open) => {
          if (!open) setDeletingCurrency(null);
        }}
        onConfirm={async () => {
          if (!deletingCurrency) return;
          try {
            await deleteCurrency.mutateAsync(deletingCurrency.code);
            setDeletingCurrency(null);
          } catch {
            // L'erreur est rendue dans le dialog ouvert.
          }
        }}
        isPending={deleteCurrency.isPending}
        title={t('delete.title')}
        description={t('delete.description', {
          code: deletingCurrency?.code ?? '',
        })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteCurrency.isError && (
          <ErrorState
            error={deleteCurrency.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}
