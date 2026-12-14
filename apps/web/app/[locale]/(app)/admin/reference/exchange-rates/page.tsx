'use client';

/**
 * @module admin/reference/exchange-rates/page
 *
 * @description **Page d'administration des taux de change** — vue admin
 * sur `/admin/reference/exchange-rates`.
 *
 * **Nouveauté** — le convertisseur n'est **plus visible par défaut**.
 * Un bouton toggle (icône `CalculatorIcon` + chevron rotatif) est
 * ajouté à côté du bouton Refresh. Cliquer ouvre le convertisseur
 * avec une animation framer-motion fluide (`opacity` + `height`).
 *
 * **Structure** :
 *   1. `<PageHeader>` — eyebrow + title + description + 2 boutons
 *      (Convertisseur toggle / Refresh).
 *   2. `<AnimatePresence>` + `<motion.section>` — convertisseur animé
 *      (masqué par défaut, apparition fluide à l'ouverture).
 *   3. `<ExchangeRatesTable>` — prop-driven, filtres + pagination.
 *   4. `<Dialog>` de détail — lecture seule (append-only).
 *
 * **Pourquoi masquer le convertisseur ?** — L'utilisateur principal
 * de cette page consulte des taux. Le convertisseur est un outil
 * secondaire — le masquer libère de l'espace vertical et donne la
 * priorité à la table. Un seul clic suffit pour l'ouvrir.
 *
 * ⚠️ **State `converterOpen`** — `false` par défaut. Pas de persistance
 *    (sessionStorage / URL). À chaque visite, le convertisseur est
 *    masqué.
 *
 * ⚠️ **Animation** — `height: 0 → auto` + `opacity` sur le wrapper.
 *    `AnimatePresence` + `initial={false}` pour éviter l'animation
 *    d'entrée initiale (uniquement à l'ouverture/fermeture par clic).
 *
 * ⚠️ **A11y** — bouton toggle avec `aria-expanded={converterOpen}`
 *    + `aria-controls`. Le chevron tourne pour indiquer l'état.
 *
 * Dépend de :
 *   - **React** : `useState`, `useCallback`
 *   - **framer-motion** : `AnimatePresence`, `motion`
 *   - **next-intl** : `useLocale`, `useTranslations`
 *   - **@tanstack/react-query** : `keepPreviousData`
 *   - **@hugeicons/core-free-icons** : `CalculatorIcon`,
 *     `ChevronDownIcon`, `CoinsDollarIcon`, `RefreshIcon`
 *   - **@hugeicons/react** : `HugeiconsIcon`
 *   - **@workspace/ui/components/badge** : `Badge`
 *   - **@workspace/ui/components/button** : `Button`
 *   - **@workspace/ui/components/dialog** : `Dialog`, `DialogContent`,
 *     `DialogDescription`, `DialogHeader`, `DialogTitle`
 *   - **@workspace/ui/lib/utils** : `cn`
 *   - **@/components/common/date-display** : `DateDisplay`
 *   - **@/components/common/error-state** : `ErrorState`
 *   - **@/components/common/loading** : `Spinner`
 *   - **@/components/layout/page-container** : `PageContainer`
 *   - **@/components/layout/page-header** : `PageHeader`
 *   - **@/components/layout/route-loading-state** : `LoadingState`
 *   - **@/features/reference/flows/convert-amount-flow** : `ConvertAmountFlow`
 *   - **@/features/reference/hooks** : `useEnabledCurrencies`, `useExchangeRates`
 *   - **@/features/reference/exchange-rates/table/table** : `ExchangeRatesTable`
 *   - **@/features/reference/exchange-rates/table/types** :
 *     `ExchangeRateRow`, `ExchangeRatesTableQuery`
 *   - **@/i18n/routing** : `Locale` (type)
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/reference/exchange-rates`
 *
 * Migrations d'origine :
 *   - `0004_reference_data` (exchange_rates + rates seed CEMAC)
 *   - `0011_row_level_security` (RLS — read authenticated)
 *   - `0014_multicurrency` (FX worker + convert endpoint)
 */

import * as React from 'react';

import {
  CalculatorIcon,
  ChevronDownIcon,
  CoinsDollarIcon,
  RefreshIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { keepPreviousData } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { ConvertAmountFlow } from '@/features/reference/flows/convert-amount-flow';
import { useEnabledCurrencies, useExchangeRates } from '@/features/reference/hooks';
import { ExchangeRatesTable } from '@/features/reference/exchange-rates/table/table';
import type {
  ExchangeRateRow,
  ExchangeRatesTableQuery,
} from '@/features/reference/exchange-rates/table/types';
import { setOverlayTarget } from '@/lib/constants/routes';

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page d'administration des taux de change — table + convertisseur
 * toggle.
 *
 * @returns La page complète avec header, toggle convertisseur, table
 *          filtrée et dialog de détail.
 */
export default function ExchangeRatesListPage(): React.JSX.Element {
  const t = useTranslations('admin.reference.exchangeRates');

  // ── State de la query ──────────────────────────────────────────────
  const [query, setQuery] = React.useState<ExchangeRatesTableQuery>({
    limit: 50,
  });

  // ── State du convertisseur (masqué par défaut) ────────────────────
  const [converterOpen, setConverterOpen] = React.useState(false);

  // ── Queries ────────────────────────────────────────────────────────
  const list = useExchangeRates(query, {
    placeholderData: keepPreviousData,
  });
  const currencies = useEnabledCurrencies();

  // ── Données dérivées ───────────────────────────────────────────────
  const rows = list.data?.items ?? [];
  const nextCursor = list.data?.nextCursor ?? null;
  const loadedCount = rows.length;
  const isRefreshing = list.isFetching || currencies.isFetching;
  const isInitialLoading =
    (!list.data && list.isPending) || (!currencies.data && currencies.isPending);

  // ── Callbacks ──────────────────────────────────────────────────────
  const handleRefresh = React.useCallback(() => {
    void Promise.all([list.refetch(), currencies.refetch()]);
  }, [currencies, list]);

  const handleToggleConverter = React.useCallback(() => {
    setConverterOpen((open) => !open);
  }, []);

  const handleViewDetails = React.useCallback(
    (rate: ExchangeRateRow) =>
      setOverlayTarget({
        mode: 'view',
        id: rate.id,
      }),
    [],
  );
  const handleRowClick = handleViewDetails;

  // ── Erreur prioritaire (list > currencies) ─────────────────────────
  const pageError = list.error ?? currencies.error;

  // ── Écran de chargement initial ────────────────────────────────────
  if (isInitialLoading) {
    return <LoadingState variant="centered" label={t('page.loadingRates')} />;
  }

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={CoinsDollarIcon}
        description={t('page.description')}
        className="mb-6"
        badges={list.data ? [{ label: t('page.currentPageCount', { count: loadedCount }) }] : []}
        actions={
          <div className="flex flex-wrap gap-2">
            {/* ── Toggle convertisseur ──────────────────────────── */}
            <Button
              type="button"
              variant={converterOpen ? 'secondary' : 'outline'}
              className="h-10 gap-2"
              onClick={handleToggleConverter}
              aria-label={t('convert.title')}
              aria-expanded={converterOpen}
              aria-controls="exchange-rates-converter"
            >
              <HugeiconsIcon icon={CalculatorIcon} className="size-4 shrink-0" aria-hidden />
              <span className="hidden sm:inline">{t('convert.title')}</span>
              <HugeiconsIcon
                icon={ChevronDownIcon}
                className={cn(
                  'size-4 shrink-0 transition-transform',
                  converterOpen && 'rotate-180',
                )}
                aria-hidden
              />
            </Button>

            {/* ── Refresh ───────────────────────────────────────── */}
            <Button
              type="button"
              variant="outline"
              className="h-10"
              onClick={handleRefresh}
              disabled={isRefreshing}
            >
              {isRefreshing ? (
                <Spinner size="sm" ariaLabel={t('actions.refreshing')} />
              ) : (
                <HugeiconsIcon icon={RefreshIcon} className="size-4" aria-hidden />
              )}
              <span className="hidden sm:inline">
                {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
              </span>
            </Button>
          </div>
        }
      />

      {/* ═══ Convertisseur — toggle animé ══════════════════════════ */}
      <AnimatePresence initial={false}>
        {converterOpen && (
          <motion.section
            id="exchange-rates-converter"
            key="converter"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="border-border mb-6 border-b pb-6">
              <div className="mb-3">
                <h2 className="text-foreground text-base font-semibold">{t('convert.title')}</h2>
                <p className="text-muted-foreground mt-0.5 text-sm">{t('convert.description')}</p>
              </div>
              <ConvertAmountFlow
                currencies={currencies.data ?? []}
                defaultFrom="XAF"
                defaultTo="EUR"
              />
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* ═══ Bannière d'erreur ══════════════════════════════════════ */}
      {pageError && (
        <ErrorState
          error={pageError}
          retryable
          onRetry={handleRefresh}
          isPending={isRefreshing}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {/* ═══ Table ══════════════════════════════════════════════════ */}
      <ExchangeRatesTable
        data={rows}
        query={query}
        nextCursor={nextCursor}
        isLoading={list.isFetching}
        onQueryChange={setQuery}
        currencies={currencies.data ?? []}
        actions={{ onViewDetails: handleViewDetails }}
        onRowClick={handleRowClick}
        emptyTitle={t('empty.title')}
        emptyDescription={t('empty.description')}
        skeletonRows={8}
      />
    </PageContainer>
  );
}
