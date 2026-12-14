'use client';

/**
 * Rôle : **Page d'administration des pays de référence** — vue admin
 * affichée sur `/admin/reference/countries`. Combine dans UN SEUL
 * fichier Client Component :
 *
 *   1. **State de la query** — `query` (`CountriesTableQuery` :
 *      `limit`, `q`, `cursor`, `isCemac`, `isOhada`, `isEnabled`)
 *      conservé en `useState`. Sert de source pour la clé TanStack
 *      Query et les facettes actives.
 *   2. **Queries & mutations** — `useCountries(query)` (query list)
 *      + `useEnabledCurrencies()` / `useEnabledLocales()`
 *      (référentiels pour les selects éditables) +
 *      `useUpdateCountry()` / `useDeleteCountry()` (mutations).
 *   3. **UI admin** — `<PageHeader>` avec icône, compteur de résultats
 *      sans badge et bouton Refresh ; état d'erreur partagé (`ErrorState`)
 *      si une query échoue ; `<CountriesTable>` (data-table paginée) reçoit
 *      toutes les props ; `<Dialog>` d'édition complète
 *      (`<CountriesForm>` batch) ; `<ConfirmDialog>` de suppression.
 *   4. **Callbacks** — `onViewDetails` (fiche overlay),
 *      `onViewTaxAuthorities` et `onViewIdentifierSchemes` (routes enfants), `onEdit`
 *      (ouvre le dialog), `onSetEnabled` (toggle rapide), `onDelete`
 *      (ouvre la confirmation), `onUpdateCountry` (édition inline),
 *      `onRefresh` (refetch de toutes les queries).
 *
 * **Architecture** — 2 composants, responsabilités séparées :
 *
 *   - **`CountriesListPage`** (ce fichier) — orchestre les données,
 *     les mutations, le header, les dialogs, la bannière d'erreur.
 *   - **`<CountriesTable>`** (`./table/table.tsx`) — composant
 *     prop-driven (comme `<PlatformUsersTable>`) qui gère uniquement
 *     son UI interne : debounce de recherche, pagination keyset,
 *     facetted filters, rendu de `<DataTable>`.
 *
 * **Flux de données** :
 *
 *   ```
 *   User tape dans search → CountriesTable (debounce 350ms)
 *     → emitQueryChange({ q: 'foo' })
 *     → onQueryChange(nextQuery)
 *     → page setQuery(nextQuery)
 *     → useCountries(nextQuery) refetch
 *     → page re-render avec list.data à jour
 *     → CountriesTable re-render avec nouvelles data
 *   ```
 *
 *   Le flux est **unidirectionnel** : la page est la seule source de
 *   vérité pour `query`. La table émet des intentions via
 *   `onQueryChange`, la page décide de les appliquer.
 *
 * ⚠️ **`'use client'` obligatoire** — le fichier utilise `useState`,
 *    `useTranslations`, `useRouter`, `useMutation` (via les hooks
 *    `useUpdateCountry` / `useDeleteCountry`), `useQuery` (via
 *    `useCountries`), tous client-only. La page devient responsable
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
 * ⚠️ **`useCountryColumns` — configuration déléguée à la table** —
 *    la page ne construit PAS les colonnes. Elle fournit les
 *    dépendances à la table via props :
 *      - `currencyOptions` (`currencies.data`) — pour le select
 *        `defaultCurrency` ;
 *      - `onUpdateCountry` (mutation inline) — pour `onSave` des
 *        cellules éditables ;
 *      - `actions` — callbacks du menu contextuel.
 *        Les actions de rattachement ouvrent les listes d’administrations
 *        fiscales et de schémas d’identification du pays.
 *    La table appelle `useCountryColumns(...)` en interne avec ces
 *    props fusionnées. Si `currencyOptions` est `undefined`
 *    (chargement), la colonne devise reste en lecture seule —
 *    dégradation gracieuse.
 *
 * ⚠️ **`updateCountry.reset()` avant chaque action** — évite qu'une
 *    erreur d'une mutation précédente (autre pays) s'affiche sur le
 *    nouveau dialog. Chaque mutation démarre avec un état d'erreur
 *    propre.
 *
 * ⚠️ **Bannière d'erreur — priorité `list > currencies > locales >
 *    updateCountry`** — affiche le message de la PREMIÈRE query en
 *    erreur. Évite d'afficher 4 erreurs empilées si tout échoue
 *    (réseau, backend down). Le bouton « Réessayer » refetch les 3
 *    queries en parallèle (`list`, `currencies`, `locales`) — la
 *    mutation `updateCountry` n'est PAS refetchée (c'est une
 *    mutation, pas une query, elle n'a pas de stale state).
 *
 * ⚠️ **En-tête sans chips** — le compteur de la page courante est rendu
 *    comme texte secondaire près du bouton Refresh. Les filtres actifs
 *    restent visibles dans les contrôles de la barre d'outils; ils ne
 *    sont pas dupliqués en badges sous le titre.
 *
 * ⚠️ **`onSetEnabled` — toggle rapide vs `onEdit`** — deux actions
 *    distinctes :
 *      - `onSetEnabled` : mutation `PATCH isEnabled` immédiate
 *        (réversible en un clic inverse). Pas de dialog.
 *      - `onEdit` : ouvre le `<Dialog>` avec `<CountriesForm>` pour
 *        une édition complète (batch — plusieurs champs d'un coup).
 *
 * ⚠️ **`loadedCount` — count de la page courante, pas le total** —
 *    `list.data?.items?.length` renvoie le nombre d'items chargés
 *    sur CETTE page (≤ limit), pas le total global. Le label i18n
 *    `page.currentPageCount` doit préciser "sur cette page".
 *
 * ⚠️ **i18n — `admin.reference.countries.*`** — clés utilisées dans
 *    CE fichier :
 *      - `page.{eyebrow,title,description,currentPageCount,loadingCountries}`
 *      - `actions.{refresh,refreshing,retry}`
 *      - `filters.{search,cemac,ohada,enabled}`
 *      - `values.{member,notMember,enabled,disabled}`
 *      - `form.{editTitle,editDescription,loadingCurrencies,loadingLocales}`
 *      - `delete.{title,description}`
 *      - `actions.{delete,cancel}`
 *
 * Dépend de :
 *   - `react` (`useState`, `useCallback`, `useMemo`)
 *   - `next-intl` (`useTranslations`)
 *   - `@tanstack/react-query` (`keepPreviousData`)
 *   - `@hugeicons/core-free-icons` (`RefreshIcon`)
 *   - `@hugeicons/core-free-icons` (`Globe02Icon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/dialog` (`Dialog`, `DialogContent`,
 *     `DialogDescription`, `DialogHeader`, `DialogTitle`)
 *   - `@/components/common/confirm-dialog` (`ConfirmDialog`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`)
 *   - `@/features/reference/hooks`
 *     (`useCountries`, `useDeleteCountry`, `useEnabledCurrencies`,
 *     `useEnabledLocales`, `useUpdateCountry`)
 *   - `@/i18n/navigation` (`useRouter`)
 *   - `@/lib/constants/routes` (`adminPaths`)
 *   - `../../countries-form` (`CountriesForm`)
 *   - `../../table/table` (`CountriesTable`)
 *   - `../../table/types` (`CountriesTableQuery`, `CountryRow`)
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/reference/countries`
 *
 * Migrations d'origine :
 *   - `0001_foundation` (countries, currencies, locales)
 *   - `0002_identity` (users — audit createdBy)
 *   - `0011_row_level_security` (RLS)
 *   - `0021_rls_supabase_hardening` (RLS Supabase)
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, Globe02Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import {
  useCountries,
  useDeleteCountry,
  useEnabledCurrencies,
  useEnabledLocales,
  useUpdateCountry,
} from '@/features/reference/hooks';
import { useRouter } from '@/i18n/navigation';
import { adminPaths, setOverlayTarget } from '@/lib/constants/routes';

import { CountriesTable } from '@/features/reference/countries/table/table';
import type { CountriesTableQuery, CountryRow } from '@/features/reference/countries/table/types';

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page d'administration des pays — orchestre queries, mutations,
 * header, dialogs et bannière d'erreur.
 *
 * @returns Page complète avec header, table, dialog d'édition et
 *          confirmation de suppression.
 *
 * @example Route
 *   ```txt
 *   GET /fr/admin/reference/countries
 *   → liste paginée + actions CRUD + filtres CEMAC/OHADA/Enabled
 *   ```
 */
export default function CountriesListPage(): React.JSX.Element {
  const t = useTranslations('admin.reference.countries');
  const router = useRouter();

  // ── State de la query ──────────────────────────────────────────────
  const [query, setQuery] = React.useState<CountriesTableQuery>({ limit: 50 });

  // ── State des dialogs ──────────────────────────────────────────────
  const [deletingCountry, setDeletingCountry] = React.useState<CountryRow | null>(null);

  // ── Queries & mutations ────────────────────────────────────────────
  const list = useCountries(query, { placeholderData: keepPreviousData });
  const currencies = useEnabledCurrencies();
  const locales = useEnabledLocales();
  const updateCountry = useUpdateCountry();
  const deleteCountry = useDeleteCountry();

  // ── Données dérivées ───────────────────────────────────────────────
  const rows = list.data?.items ?? [];
  const nextCursor = list.data?.nextCursor ?? undefined;
  const loadedCount = rows.length;
  const isRefreshing = list.isFetching || currencies.isFetching || locales.isFetching;

  // ── Callbacks ──────────────────────────────────────────────────────
  const handleRefresh = React.useCallback(() => {
    void list.refetch();
    void currencies.refetch();
    void locales.refetch();
  }, [list, currencies, locales]);

  const handleSetEnabled = React.useCallback(
    (country: CountryRow, isEnabled: boolean) => {
      updateCountry.reset();
      updateCountry.mutate({ code: country.code, body: { isEnabled } });
    },
    [updateCountry],
  );

  const handleDelete = React.useCallback(
    (country: CountryRow) => {
      deleteCountry.reset();
      setDeletingCountry(country);
    },
    [deleteCountry],
  );

  const handleUpdateCountry = React.useCallback(
    async (country: CountryRow, body: Parameters<typeof updateCountry.mutateAsync>[0]['body']) => {
      await updateCountry.mutateAsync({ code: country.code, body });
    },
    [updateCountry],
  );

  /**
   * Ouvre le détail d'un pays dans l'overlay (`?view=<code>`).
   */
  const handleViewDetails = React.useCallback(
    (country: CountryRow) => setOverlayTarget({ mode: 'view', id: country.code }),
    [],
  );

  /**
   * Ouvre le formulaire d'édition dans l'overlay (`?edit=<code>`).
   */
  const handleEdit = React.useCallback(
    (country: CountryRow) => setOverlayTarget({ mode: 'edit', id: country.code }),
    [],
  );

  /**
   * Ouvre le formulaire de création dans l'overlay (`?create`).
   */
  const handleCreate = React.useCallback(() => setOverlayTarget({ mode: 'create' }), []);

  /**
   * Clic sur une row → ouvre le détail (raccourci UX).
   */
  const handleRowClick = React.useCallback(
    (country: CountryRow) => setOverlayTarget({ mode: 'view', id: country.code }),
    [],
  );

  // ── Badges header ──────────────────────────────────────────────────
  // ── Erreurs ────────────────────────────────────────────────────────
  const queryError = list.error ?? currencies.error ?? locales.error;
  const pageError = queryError;

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={Globe02Icon}
        description={t('page.description')}
        className="mb-6"
        badges={[
          ...(list.data && !queryError
            ? [{ label: t('page.currentPageCount', { count: loadedCount }) }]
            : []),
          ...(query.q ? [{ label: `${t('filters.search')}: ${query.q}` }] : []),
          ...(query.isCemac ? [{ label: `${t('filters.cemac')}: ${t('values.member')}` }] : []),
          ...(query.isOhada ? [{ label: `${t('filters.ohada')}: ${t('values.member')}` }] : []),
          ...(query.isEnabled
            ? [
                {
                  label: `${t('filters.enabled')}: ${query.isEnabled === 'true' ? t('values.enabled') : t('values.disabled')}`,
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

      {!queryError && (list.isFetching || currencies.isFetching || locales.isFetching) && (
        <div
          aria-busy="true"
          className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
        >
          {list.isFetching && <LoadingResource label={t('page.loadingCountries')} />}
          {currencies.isFetching && <LoadingResource label={t('form.loadingCurrencies')} />}
          {locales.isFetching && <LoadingResource label={t('form.loadingLocales')} />}
        </div>
      )}

      {pageError && (
        <ErrorState
          error={pageError}
          retryable={Boolean(queryError)}
          onRetry={
            queryError
              ? () => {
                  if (list.isError) void list.refetch();
                  if (currencies.isError) void currencies.refetch();
                  if (locales.isError) void locales.refetch();
                }
              : undefined
          }
          isPending={list.isFetching || currencies.isFetching || locales.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {/* ── Table ────────────────────────────────────────────────── */}
      {!queryError && (
        <CountriesTable
          data={rows}
          query={query}
          nextCursor={nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          currencyOptions={currencies.data}
          onUpdateCountry={handleUpdateCountry}
          onRowClick={handleRowClick}
          actions={{
            onViewDetails: handleViewDetails,
            onViewTaxAuthorities: (country) =>
              router.push(adminPaths.referenceTaxAuthoritiesForCountry(country.code)),
            onViewIdentifierSchemes: (country) =>
              router.push(adminPaths.referenceIdentifierSchemesForCountry(country.code)),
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
        open={Boolean(deletingCountry)}
        onOpenChange={(open) => {
          if (!open) setDeletingCountry(null);
        }}
        onConfirm={async () => {
          if (!deletingCountry) return;
          try {
            await deleteCountry.mutateAsync(deletingCountry.code);
            setDeletingCountry(null);
          } catch {
            // L'erreur est rendue dans le dialog ouvert.
          }
        }}
        isPending={deleteCountry.isPending}
        title={t('delete.title')}
        description={t('delete.description', {
          code: deletingCountry?.code ?? '',
        })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {deleteCountry.isError && (
          <ErrorState
            error={deleteCountry.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}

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
