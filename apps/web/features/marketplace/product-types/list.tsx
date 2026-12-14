'use client';

/**
 * Liste administrative du référentiel global des types de produits.
 *
 * Responsabilités :
 *   - charger séparément les types actifs et désactivés pour administrer tout
 *     le référentiel, et non uniquement les types actuellement publiés ;
 *   - appliquer la recherche côté API en vue cartes; la vue tableau charge
 *     le référentiel complet et gère sa recherche localement ;
 *   - conserver l'ordre métier (`sortOrder`, puis libellé) ;
 *   - présenter le statut, le scope et le nombre de définitions associées ;
 *   - ouvrir la fiche et la configuration des attributs dans l'overlay
 *     partagé en utilisant le code stable comme identifiant.
 *
 * Dépend de :
 *   - `useProductTypes` et `ProductTypesControllerListQuery` pour les listes ;
 *   - `overlayPath` et les routes admin pour l'URL de fiche ;
 *   - `ProductTypesTable` pour la recherche, les filtres et la pagination
 *     propres au tableau;
 *   - les composants communs de chargement, erreur et liste vide.
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/marketplace/product-types/page.tsx`.
 */

import { useMemo, useState } from 'react';
import {
  Add01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Image01Icon,
  Menu01Icon,
  RefreshIcon,
  Search01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { ProductTypesControllerListQuery } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Skeleton } from '@/components/common/skeleton';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useDebounce } from '@/hooks/use-debounce';
import { Link } from '@/i18n/navigation';
import { adminPaths, overlayPath, setOverlayTarget } from '@/lib/constants/routes';
import { useProductTypes } from '@/features/marketplace/hooks';
import { ProductTypeCard } from '@/features/marketplace/product-types/card';
import { ProductTypesTable } from '@/features/marketplace/product-types/table/table';

type ProductTypeView = 'cards' | 'table';

/**
 * Présente les types globaux, leur portée et l'état de configuration des
 * attributs suggérés.
 *
 * @returns Liste filtrable avec les états de chargement, erreur et vide.
 */
export function ProductTypesList() {
  const t = useTranslations('marketplace.productTypes');
  const tablesT = useTranslations('tables');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<ProductTypeView>('cards');
  const debouncedSearch = useDebounce(search, 300);
  const cardsSearch = view === 'cards' ? debouncedSearch.trim() : '';
  const baseQuery = useMemo<ProductTypesControllerListQuery>(
    () => ({ limit: 100, ...(cardsSearch ? { search: cardsSearch } : {}) }),
    [cardsSearch],
  );
  const activeTypes = useProductTypes({ ...baseQuery, isActive: 'true' });
  const inactiveTypes = useProductTypes({ ...baseQuery, isActive: 'false' });

  const isPending = activeTypes.isPending || inactiveTypes.isPending;
  const error = activeTypes.error ?? inactiveTypes.error;
  const isRefreshing = activeTypes.isFetching || inactiveTypes.isFetching;
  const items = useMemo(
    () =>
      [...(activeTypes.data?.items ?? []), ...(inactiveTypes.data?.items ?? [])].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label),
      ),
    [activeTypes.data?.items, inactiveTypes.data?.items],
  );

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={Tag01Icon}
        title={t('page.title')}
        description={t('page.description')}
        badges={[
          { label: t('page.globalBadge') },
          ...(!isPending && !error
            ? [
                {
                  label: t('page.activeCount', {
                    count: activeTypes.data?.total ?? 0,
                  }),
                  icon: CheckmarkCircle02Icon,
                },
              ]
            : []),
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void Promise.all([activeTypes.refetch(), inactiveTypes.refetch()]);
              }}
              disabled={isRefreshing}
              aria-label={t(isRefreshing ? 'actions.refreshing' : 'actions.refresh')}
              className="h-10 w-10 justify-center p-0 sm:w-auto sm:gap-2 sm:px-4"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">
                {t(isRefreshing ? 'actions.refreshing' : 'actions.refresh')}
              </span>
            </Button>
            <div
              className="border-border flex items-center rounded-lg border"
              role="group"
              aria-label={t('actions.viewMode')}
            >
              <Button
                type="button"
                variant={view === 'cards' ? 'secondary' : 'ghost'}
                className="h-9 min-w-10 px-2"
                aria-pressed={view === 'cards'}
                aria-label={t('actions.cardsView')}
                onClick={() => setView('cards')}
              >
                <HugeiconsIcon icon={Image01Icon} className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant={view === 'table' ? 'secondary' : 'ghost'}
                className="h-9 min-w-10 px-2"
                aria-pressed={view === 'table'}
                aria-label={t('actions.tableView')}
                onClick={() => setView('table')}
              >
                <HugeiconsIcon icon={Menu01Icon} className="size-4" aria-hidden />
              </Button>
            </div>
            <Button
              render={
                <Link
                  href={overlayPath(adminPaths.marketplaceProductTypes, {
                    mode: 'create',
                  })}
                />
              }
              className="h-10 gap-2 px-4"
            >
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden="true" />
              {t('actions.create')}
            </Button>
          </div>
        }
      />

      {view === 'cards' && (
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
            <HugeiconsIcon
              icon={Search01Icon}
              className="text-muted-foreground absolute left-1 top-1/2 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('page.searchPlaceholder')}
              aria-label={t('page.searchPlaceholder')}
              className="border-input focus-visible:border-primary h-10 w-full rounded-none border-x-0 border-b border-t-0 bg-transparent pl-8 pr-9 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
            />
            {search && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tablesT('clearSearch')}
                className="absolute right-0 top-1 h-8 w-8 rounded-full"
                onClick={() => setSearch('')}
              >
                <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
          {!isPending && !error && (
            <p className="text-muted-foreground text-sm">
              {t('page.count', { count: items.length })}
            </p>
          )}
        </div>
      )}

      {view === 'table' ? (
        <>
          {error && (
            <ErrorState
              error={error}
              onRetry={() => {
                void activeTypes.refetch();
                void inactiveTypes.refetch();
              }}
              isPending={isRefreshing}
              retryLabel={t('actions.retry')}
              variant="inline"
            />
          )}
          <ProductTypesTable
            data={items}
            isLoading={!error && (isPending || isRefreshing)}
            actions={{
              onViewDetails: (code) => setOverlayTarget({ mode: 'view', id: code }),
              onEdit: (code) => setOverlayTarget({ mode: 'edit', id: code }),
              onManageAttributes: (code) =>
                setOverlayTarget({ mode: 'edit', id: code, formView: 'attributes' }),
            }}
            onRowClick={(productType) => setOverlayTarget({ mode: 'view', id: productType.code })}
          />
        </>
      ) : error ? (
        <ErrorState
          error={error}
          onRetry={() => {
            void activeTypes.refetch();
            void inactiveTypes.refetch();
          }}
          isPending={isRefreshing}
          retryLabel={t('actions.retry')}
        />
      ) : isPending || isRefreshing ? (
        <ProductTypeCardsSkeleton label={t('page.loading')} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Tag01Icon}
          title={t(cardsSearch ? 'empty.searchTitle' : 'empty.title')}
          description={t(cardsSearch ? 'empty.searchDescription' : 'empty.description')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((productType) => (
            <ProductTypeCard
              key={productType.code}
              productType={productType}
              href={overlayPath(adminPaths.marketplaceProductTypes, {
                mode: 'view',
                id: productType.code,
              })}
              manageAttributesHref={overlayPath(adminPaths.marketplaceProductTypes, {
                mode: 'edit',
                id: productType.code,
                formView: 'attributes',
              })}
              onEdit={() => setOverlayTarget({ mode: 'edit', id: productType.code })}
            />
          ))}
        </div>
      )}
    </PageContainer>
  );
}

/**
 * Squelette de grille adapté à la structure des cartes de types de produit.
 *
 * @param label Annonce accessible du chargement en arrière-plan.
 * @returns Une grille de cartes placeholder.
 */
function ProductTypeCardsSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {Array.from({ length: 8 }, (_, index) => (
        <article
          key={index}
          aria-hidden="true"
          className="border-border/70 bg-card/60 flex min-h-40 flex-col rounded-sm border p-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <Skeleton className="size-9 rounded-sm" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <div className="mt-3 flex-1 space-y-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-4 w-20" />
          </div>
        </article>
      ))}
    </div>
  );
}
