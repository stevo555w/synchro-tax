'use client';

/**
 * Page de gestion des catégories Marketplace.
 *
 * Une même interface consomme le référentiel global pour l'administration
 * et la sélection de l'organisation pour l'espace métier. La vue propose un
 * tableau filtrable et une grille de couvertures; l'organisation peut ajouter
 * plusieurs catégories globales disponibles depuis un dialogue paginé, puis
 * gérer les retraits multiples dans un mode de sélection hiérarchique. Les
 * ouvertures de détails et de formulaires restent pilotées par les paramètres
 * d'overlay.
 *
 * Dépend des hooks catégories Marketplace, de `CategoriesTable`,
 * `CategoryCard`, du système `ResourceOverlay`, de `PageHeader` et des
 * composants partagés d'états, dialogue et boutons.
 */

import { useMemo, useState } from 'react';
import {
  Add01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Image01Icon,
  Menu01Icon,
  RefreshIcon,
  Search01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { keepPreviousData } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { RowSelectionState } from '@tanstack/react-table';

import type { CategoryNode, CategoryResponse } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Checkbox } from '@workspace/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import { Input } from '@workspace/ui/components/input';

import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Skeleton } from '@/components/common/skeleton';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { useDebounce } from '@/hooks/use-debounce';
import { CategoryCard } from '@/features/marketplace/categories/card';
import {
  useAvailableCategories,
  useCategories,
  useCategoryTree,
  useGlobalCategories,
  useGlobalCategoryTree,
  useSelectGlobalCategory,
  useUnselectGlobalCategory,
} from '@/features/marketplace/hooks';
import type {
  CategoryParentFilterOption,
  CategoryRow,
  CategoriesListQuery,
  CategoryRowActions,
} from '@/features/marketplace/categories/table/types';
import { CategoriesTable } from '@/features/marketplace/categories/table/table';
import { adminPaths, orgPaths, overlayPath, setOverlayTarget } from '@/lib/constants/routes';
import { hasPermission } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';
import { useRouter } from '@/i18n/navigation';

type CategoryScope = 'global' | 'organization';
type CategoryView = 'cards' | 'table';

export interface CategoriesListProps {
  /** Portée globale admin ou catégories sélectionnées par une organisation. */
  scope: CategoryScope;
  /** Identifiant requis pour les routes et mutations organisationnelles. */
  organizationId?: string;
}

/**
 * Construit les index des catégories et leur fil d'ancêtres depuis un arbre.
 *
 * @param roots Racines renvoyées par l'API Marketplace.
 * @returns Index des catégories, des noms d'ancêtres et de leurs identifiants.
 */
function indexCategoryTree(roots: CategoryNode[]) {
  const categories = new Map<string, CategoryResponse>();
  const ancestors = new Map<string, string[]>();
  const ancestorIds = new Map<string, string[]>();
  const childrenCounts = new Map<string, number>();

  const visit = (nodes: CategoryNode[], parentNames: string[], parentIds: string[]) => {
    for (const node of nodes) {
      categories.set(node.id, node);
      ancestors.set(node.id, parentNames);
      ancestorIds.set(node.id, parentIds);
      childrenCounts.set(node.id, node.children.length);
      visit(node.children, [...parentNames, node.name], [...parentIds, node.id]);
    }
  };

  visit(roots, [], []);
  return { categories, ancestors, ancestorIds, childrenCounts };
}

/**
 * Résout les identifiants des ancêtres d'une catégorie en suivant ses parents.
 *
 * @param category Catégorie dont la hiérarchie doit être résolue.
 * @param categories Index des catégories sélectionnées ou chargées.
 * @returns Identifiants des ancêtres, du parent direct vers la racine.
 */
function getCategoryAncestorIds(
  category: CategoryResponse,
  categories: Map<string, CategoryResponse>,
): string[] {
  const ancestors: string[] = [];
  const visited = new Set([category.id]);
  let parentId = category.parentId;

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    ancestors.push(parentId);
    parentId = categories.get(parentId)?.parentId ?? null;
  }

  return ancestors;
}

/**
 * Vérifie que chaque ancêtre est déjà dans l'organisation ou choisi dans
 * la sélection en cours.
 *
 * @param category Catégorie candidate.
 * @param categories Index des catégories sélectionnées ou chargées.
 * @param organizationIds Identifiants déjà sélectionnés par l'organisation.
 * @param pendingIds Identifiants sélectionnés dans le dialogue courant.
 * @returns `true` si la catégorie peut être ajoutée sans rompre la hiérarchie.
 */
function hasSelectedCategoryAncestors(
  category: CategoryResponse,
  categories: Map<string, CategoryResponse>,
  organizationIds: ReadonlySet<string>,
  pendingIds: ReadonlySet<string>,
): boolean {
  return getCategoryAncestorIds(category, categories).every(
    (id) => organizationIds.has(id) || pendingIds.has(id),
  );
}

/**
 * Affiche la page Marketplace avec les vues grille/table et les actions
 * spécifiques au référentiel courant.
 *
 * @param props Portée et identifiant d'organisation facultatif.
 * @returns Page complète de catégories avec chargement, erreur et état vide.
 */
export function CategoriesList({ scope, organizationId }: CategoriesListProps) {
  const t = useTranslations('marketplace.categories');
  const tablesT = useTranslations('tables');
  const router = useRouter();
  const { session } = useAuth();
  const isGlobal = scope === 'global';
  const isOrganization = scope === 'organization';
  const canWriteOrganization =
    isOrganization &&
    Boolean(organizationId) &&
    hasPermission(
      new Set(session?.organizationPermissions[organizationId ?? ''] ?? []),
      PERMISSION.MARKETPLACE_WRITE,
    );
  const [query, setQuery] = useState<CategoriesListQuery>({ limit: 50 });
  const [view, setView] = useState<CategoryView>('cards');
  const [cardsSearch, setCardsSearch] = useState('');
  const debouncedCardsSearch = useDebounce(cardsSearch, 350);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [removeSelectionOpen, setRemoveSelectionOpen] = useState(false);
  const [removeSelectionError, setRemoveSelectionError] = useState<Error | null>(null);
  const [isRemovingSelected, setIsRemovingSelected] = useState(false);
  const unselectCategory = useUnselectGlobalCategory();

  const listQuery = useMemo<CategoriesListQuery>(
    () =>
      view === 'cards'
        ? ({
            ...query,
            search: debouncedCardsSearch || undefined,
            cursor: undefined,
          } as CategoriesListQuery)
        : query,
    [debouncedCardsSearch, query, view],
  );
  const globalList = useGlobalCategories(listQuery, {
    enabled: isGlobal,
    placeholderData: view === 'cards' ? keepPreviousData : undefined,
  });
  const organizationList = useCategories(listQuery, {
    enabled: isOrganization,
    placeholderData: view === 'cards' ? keepPreviousData : undefined,
  });
  const globalTree = useGlobalCategoryTree(
    { includeInactive: 'true', maxDepth: 10 },
    { enabled: isGlobal },
  );
  const organizationTree = useCategoryTree(
    { includeInactive: 'true', maxDepth: 10 },
    { enabled: isOrganization },
  );
  const list = isGlobal ? globalList : organizationList;
  const tree = isGlobal ? globalTree : organizationTree;
  const data = list.data?.items ?? [];
  const hasFilters =
    Boolean(listQuery.search?.trim()) ||
    query.isActive !== undefined ||
    query.parentId !== undefined;
  const headerBadges = [
    {
      label: t(isGlobal ? 'page.globalBadge' : 'page.organizationBadge'),
      icon: isGlobal ? Tag01Icon : Image01Icon,
    },
    ...(view === 'table' && list.data
      ? [{ label: t('page.currentPageCount', { count: data.length }), icon: Tag01Icon }]
      : []),
  ];
  const treeIndex = useMemo(() => indexCategoryTree(tree.data?.items ?? []), [tree.data]);
  const parentOptions = useMemo<CategoryParentFilterOption[]>(
    () =>
      [...treeIndex.categories.values()]
        .filter((category) => (treeIndex.childrenCounts.get(category.id) ?? 0) > 0)
        .map((category) => {
          const ancestors = treeIndex.ancestors.get(category.id)?.slice(0, -1) ?? [];
          return {
            id: category.id,
            label: [...ancestors, category.name].join(' / '),
          };
        })
        .sort((left, right) => left.label.localeCompare(right.label)),
    [treeIndex],
  );
  const selectedIds = useMemo(
    () => Object.keys(rowSelection).filter((id) => rowSelection[id]),
    [rowSelection],
  );
  const isRefreshing = list.isFetching || tree.isFetching;
  const refresh = () => {
    void Promise.all([list.refetch(), tree.refetch()]);
  };
  const refreshButton = (
    <Button
      type="button"
      variant="outline"
      onClick={refresh}
      disabled={isRefreshing}
      className="h-10 gap-2 px-4"
    >
      <HugeiconsIcon
        icon={RefreshIcon}
        className={isRefreshing ? 'size-4 animate-spin' : 'size-4'}
        aria-hidden
      />
      {t(isRefreshing ? 'actions.refreshing' : 'actions.refresh')}
    </Button>
  );

  const detailHref = (id: string) => {
    const basePath = isGlobal
      ? adminPaths.marketplaceCategories
      : orgPaths(organizationId ?? '').marketplace.categories;
    return overlayPath(basePath, { mode: 'view', id });
  };

  const openCategory = (category: CategoryResponse) => {
    router.push(detailHref(category.id));
  };

  const actions: CategoryRowActions = {
    onViewDetails: openCategory,
    ...(isGlobal
      ? {
          onEdit: (category: CategoryRow) => setOverlayTarget({ mode: 'edit', id: category.id }),
          onCreateChild: (category: CategoryRow) =>
            setOverlayTarget({ mode: 'create', parentId: category.id }),
          onDelete: (category: CategoryRow) => router.push(detailHref(category.id)),
        }
      : {}),
  };

  const toggleCategorySelection = (id: string, checked: boolean) => {
    setRowSelection((current) => setSubtreeSelection(current, id, checked));
  };

  const setSubtreeSelection = (
    selection: RowSelectionState,
    categoryId: string,
    checked: boolean,
  ): RowSelectionState => {
    const next = { ...selection };
    for (const [id, ancestors] of treeIndex.ancestorIds) {
      if (id !== categoryId && !ancestors.includes(categoryId)) continue;
      if (checked) next[id] = true;
      else delete next[id];
    }
    return next;
  };

  const handleRowSelectionChange = (nextSelection: RowSelectionState) => {
    setRowSelection((current) => {
      let normalized = { ...nextSelection };
      for (const id of Object.keys(nextSelection)) {
        if (nextSelection[id] && !current[id]) {
          normalized = setSubtreeSelection(normalized, id, true);
        }
      }
      for (const id of Object.keys(current)) {
        if (current[id] && !nextSelection[id]) {
          normalized = setSubtreeSelection(normalized, id, false);
        }
      }
      return normalized;
    });
  };

  const removeSelectedCategories = async () => {
    if (!canWriteOrganization || selectedIds.length === 0 || isRemovingSelected) return;

    setIsRemovingSelected(true);
    setRemoveSelectionError(null);
    unselectCategory.reset();
    const deepestFirst = [...selectedIds].sort(
      (left, right) =>
        (treeIndex.ancestorIds.get(right)?.length ?? 0) -
        (treeIndex.ancestorIds.get(left)?.length ?? 0),
    );

    try {
      for (const id of deepestFirst) {
        await unselectCategory.mutateAsync(id);
        setRowSelection((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
      }
      setRemoveSelectionOpen(false);
      setSelectionMode(false);
      setRowSelection({});
    } catch (error) {
      setRemoveSelectionError(error instanceof Error ? error : new Error(t('actions.removeError')));
    } finally {
      setIsRemovingSelected(false);
    }
  };

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={Tag01Icon}
        title={t('page.title')}
        description={t(isGlobal ? 'page.globalDescription' : 'page.organizationDescription')}
        badges={headerBadges}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {refreshButton}
            {isGlobal ? (
              <Button
                type="button"
                onClick={() => setOverlayTarget({ mode: 'create' })}
                className="h-10 gap-2 px-4"
              >
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                {t('actions.create')}
              </Button>
            ) : canWriteOrganization ? (
              <>
                <Button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="h-10 gap-2 px-4"
                >
                  <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                  {t('actions.addFromGlobal')}
                </Button>
                <Button
                  type="button"
                  variant={selectionMode ? 'outline' : 'secondary'}
                  className="h-10 gap-2 px-4"
                  disabled={isRemovingSelected}
                  onClick={() => {
                    setSelectionMode((current) => !current);
                    setRowSelection({});
                    setRemoveSelectionError(null);
                  }}
                  aria-pressed={selectionMode}
                >
                  <HugeiconsIcon
                    icon={selectionMode ? Cancel01Icon : CheckmarkCircle02Icon}
                    className="size-4"
                    aria-hidden
                  />
                  {t(selectionMode ? 'actions.cancelSelection' : 'actions.selectMode')}
                </Button>
                {selectionMode && selectedIds.length > 0 && (
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-10 gap-2 px-4"
                    disabled={isRemovingSelected}
                    onClick={() => {
                      setRemoveSelectionError(null);
                      setRemoveSelectionOpen(true);
                    }}
                  >
                    <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
                    {t('actions.removeSelected', { count: selectedIds.length })}
                  </Button>
                )}
              </>
            ) : null}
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
                onClick={() => {
                  setCardsSearch(query.search ?? '');
                  setView('cards');
                }}
              >
                <HugeiconsIcon icon={Image01Icon} className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant={view === 'table' ? 'secondary' : 'ghost'}
                className="h-9 min-w-10 px-2"
                aria-pressed={view === 'table'}
                aria-label={t('actions.tableView')}
                onClick={() => {
                  setQuery(
                    (current) =>
                      ({
                        ...current,
                        search: cardsSearch || undefined,
                        cursor: undefined,
                      }) as CategoriesListQuery,
                  );
                  setView('table');
                }}
              >
                <HugeiconsIcon icon={Menu01Icon} className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        }
      />

      {view === 'cards' && (
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
            <HugeiconsIcon
              icon={Search01Icon}
              className="text-muted-foreground absolute left-1 top-1/2 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              value={cardsSearch}
              onChange={(event) => setCardsSearch(event.target.value)}
              placeholder={t('table.searchPlaceholder')}
              aria-label={t('table.searchPlaceholder')}
              className="border-input focus-visible:border-primary h-10 w-full rounded-none border-x-0 border-b border-t-0 bg-transparent pl-8 pr-9 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
            />
            {cardsSearch && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tablesT('clearSearch')}
                className="absolute right-0 top-1 h-8 w-8 rounded-full"
                onClick={() => setCardsSearch('')}
              >
                <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
              </Button>
            )}
          </div>
          {!list.isPending && !list.isPlaceholderData && !list.isError && (
            <p className="text-muted-foreground text-sm">
              {t('page.currentPageCount', { count: data.length })}
            </p>
          )}
        </div>
      )}

      {list.isError && (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
        />
      )}
      {!list.isError && tree.isError && (
        <ErrorState
          error={tree.error}
          onRetry={() => void tree.refetch()}
          isPending={tree.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
        />
      )}

      {view === 'table' ? (
        <CategoriesTable
          data={data}
          query={query}
          nextCursor={list.data?.nextCursor}
          isLoading={
            !list.isError &&
            (list.isPending || list.isFetching || (!tree.isError && tree.isPending))
          }
          onQueryChange={(nextQuery) => setQuery(nextQuery)}
          actions={actions}
          onRowClick={openCategory}
          enableRowSelection={!isGlobal && selectionMode && !isRemovingSelected}
          rowSelection={rowSelection}
          onRowSelectionChange={handleRowSelectionChange}
          columnConfig={{ showProductCount: !isGlobal }}
          parentLookup={(id) => treeIndex.categories.get(id) ?? null}
          parentOptions={parentOptions}
          detailHref={detailHref}
          emptyTitle={t('empty.title')}
          emptyDescription={t('empty.filteredDescription')}
        />
      ) : list.isError ? null : isRefreshing ? (
        <CategoryCardsSkeleton label={t('page.loading')} />
      ) : data.length === 0 ? (
        <EmptyState
          icon={Tag01Icon}
          title={t('empty.title')}
          description={t(
            hasFilters
              ? 'empty.filteredDescription'
              : isGlobal
                ? 'empty.globalDescription'
                : 'empty.organizationDescription',
          )}
          actionLabel={
            hasFilters || (!isGlobal && !canWriteOrganization)
              ? undefined
              : t(isGlobal ? 'actions.create' : 'actions.addFromGlobal')
          }
          onAction={
            hasFilters || (!isGlobal && !canWriteOrganization)
              ? undefined
              : isGlobal
                ? () => setOverlayTarget({ mode: 'create' })
                : () => setPickerOpen(true)
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {data.map((category) => (
            <CategoryCard
              key={category.id}
              category={category}
              ancestorNames={treeIndex.ancestors.get(category.id)}
              childCount={treeIndex.childrenCounts.get(category.id) ?? 0}
              href={detailHref(category.id)}
              selection={
                !isGlobal && selectionMode
                  ? {
                      checked: Boolean(rowSelection[category.id]),
                      disabled: isRemovingSelected,
                      label: t('selection.selectCategory', { name: category.name }),
                      onCheckedChange: (checked) => toggleCategorySelection(category.id, checked),
                    }
                  : undefined
              }
            />
          ))}
        </div>
      )}

      {isOrganization && organizationId && canWriteOrganization && (
        <AvailableCategoryPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          selectedTree={tree.data?.items ?? []}
        />
      )}
      {!isGlobal && canWriteOrganization && (
        <ConfirmDialog
          open={removeSelectionOpen}
          onOpenChange={(open) => {
            setRemoveSelectionOpen(open);
            if (!open) setRemoveSelectionError(null);
          }}
          onConfirm={() => void removeSelectedCategories()}
          isPending={isRemovingSelected}
          title={t('selection.removeTitle', { count: selectedIds.length })}
          description={t('selection.removeDescription', { count: selectedIds.length })}
          confirmLabel={t('actions.removeSelected', { count: selectedIds.length })}
          cancelLabel={t('actions.cancel')}
          variant="destructive"
          size="comfortable"
        >
          {removeSelectionError && (
            <ErrorState error={removeSelectionError} retryable={false} variant="inline" />
          )}
        </ConfirmDialog>
      )}
    </PageContainer>
  );
}

/**
 * Squelette de grille qui reprend la couverture et les rangées d'une carte
 * de catégorie, au lieu de basculer vers des lignes de tableau pendant le
 * rafraîchissement.
 *
 * @param label Annonce accessible du chargement en arrière-plan.
 * @returns Une grille de cartes placeholder.
 */
function CategoryCardsSkeleton({ label }: { label: string }) {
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
          className="bg-card/20 border-border/70 overflow-hidden rounded-sm border shadow-sm"
        >
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="space-y-2.5 p-3">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-6 w-28 rounded-md" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
            <div className="border-border/70 flex items-center justify-between gap-2 border-t pt-2.5">
              <Skeleton className="size-8 rounded-sm" />
              <div className="flex gap-2">
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

interface AvailableCategoryPickerProps {
  /** Indique si le dialogue est ouvert. */
  open: boolean;
  /** Met à jour l'ouverture du dialogue. */
  onOpenChange: (open: boolean) => void;
  /** Arbre sélectionné, utile pour afficher les ancêtres des choix. */
  selectedTree: CategoryNode[];
}

/**
 * Dialogue de sélection de définitions globales non encore ajoutées
 * à l'organisation.
 *
 * @param props Ouverture, callback de fermeture et hiérarchie sélectionnée.
 * @returns Dialogue recherché, paginé et avec gestion d'erreur de sélection.
 */
function AvailableCategoryPicker({
  open,
  onOpenChange,
  selectedTree,
}: AvailableCategoryPickerProps) {
  const t = useTranslations('marketplace.categories');
  const [search, setSearch] = useState('');
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [selectedCategories, setSelectedCategories] = useState<Map<string, CategoryResponse>>(
    new Map(),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState<Error | null>(null);
  const [partialSuccessCount, setPartialSuccessCount] = useState(0);
  const available = useAvailableCategories(
    {
      search: search.trim() || undefined,
      limit: 50,
      cursor: cursorStack[cursorStack.length - 1],
    },
    { enabled: open },
  );
  const selectCategory = useSelectGlobalCategory();
  const selectedIndex = useMemo(() => indexCategoryTree(selectedTree), [selectedTree]);
  const pageItems = useMemo(() => available.data?.items ?? [], [available.data]);
  const hierarchyCategories = useMemo(() => {
    const categories = new Map(selectedIndex.categories);
    for (const category of selectedCategories.values()) categories.set(category.id, category);
    for (const category of pageItems) categories.set(category.id, category);
    return categories;
  }, [pageItems, selectedCategories, selectedIndex.categories]);
  const selectedOrganizationIds = useMemo(
    () => new Set(selectedIndex.categories.keys()),
    [selectedIndex.categories],
  );
  const currentPage = cursorStack.length;
  const selectablePageCategories = useMemo(() => {
    const candidates = [...pageItems].sort(
      (left, right) =>
        getCategoryAncestorIds(left, hierarchyCategories).length -
        getCategoryAncestorIds(right, hierarchyCategories).length,
    );
    const nextSelection = new Set(selectedCategories.keys());
    const selectable: CategoryResponse[] = [];

    for (const category of candidates) {
      if (
        !hasSelectedCategoryAncestors(
          category,
          hierarchyCategories,
          selectedOrganizationIds,
          nextSelection,
        )
      ) {
        continue;
      }
      nextSelection.add(category.id);
      selectable.push(category);
    }

    return selectable;
  }, [hierarchyCategories, pageItems, selectedCategories, selectedOrganizationIds]);
  const selectedPageCount = selectablePageCategories.filter((category) =>
    selectedCategories.has(category.id),
  ).length;
  const isPageFullySelected =
    selectablePageCategories.length > 0 && selectedPageCount === selectablePageCategories.length;
  const isPagePartiallySelected = selectedPageCount > 0 && !isPageFullySelected;

  const isCategorySelectable = (category: CategoryResponse) =>
    hasSelectedCategoryAncestors(
      category,
      hierarchyCategories,
      selectedOrganizationIds,
      new Set(selectedCategories.keys()),
    );

  const toggleCategory = (category: CategoryResponse, checked: boolean) => {
    setSelectedCategories((current) => {
      const next = new Map(current);
      if (checked) {
        if (
          !hasSelectedCategoryAncestors(
            category,
            hierarchyCategories,
            selectedOrganizationIds,
            new Set(current.keys()),
          )
        ) {
          return current;
        }
        next.set(category.id, category);
      } else {
        for (const [id, selectedCategory] of current) {
          if (
            id === category.id ||
            getCategoryAncestorIds(selectedCategory, hierarchyCategories).includes(category.id)
          ) {
            next.delete(id);
          }
        }
      }
      return next;
    });
  };

  const toggleCurrentPage = (checked: boolean) => {
    setSelectedCategories((current) => {
      const next = new Map(current);
      if (checked) {
        const candidates = [...pageItems].sort(
          (left, right) =>
            getCategoryAncestorIds(left, hierarchyCategories).length -
            getCategoryAncestorIds(right, hierarchyCategories).length,
        );
        for (const category of candidates) {
          if (
            hasSelectedCategoryAncestors(
              category,
              hierarchyCategories,
              selectedOrganizationIds,
              new Set(next.keys()),
            )
          ) {
            next.set(category.id, category);
          }
        }
      } else {
        const pageIds = new Set(pageItems.map((category) => category.id));
        for (const [id, category] of current) {
          if (
            pageIds.has(id) ||
            getCategoryAncestorIds(category, hierarchyCategories).some((ancestorId) =>
              pageIds.has(ancestorId),
            )
          ) {
            next.delete(id);
          }
        }
      }
      return next;
    });
  };

  const resetPicker = () => {
    setSearch('');
    setCursorStack([undefined]);
    setSelectedCategories(new Map());
    setMutationError(null);
    setPartialSuccessCount(0);
  };

  const handleSubmit = async () => {
    if (selectedCategories.size === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setMutationError(null);
    setPartialSuccessCount(0);
    selectCategory.reset();

    const categories = [...selectedCategories.values()].sort(
      (left, right) =>
        getCategoryAncestorIds(left, hierarchyCategories).length -
        getCategoryAncestorIds(right, hierarchyCategories).length,
    );
    let succeeded = 0;

    try {
      for (const category of categories) {
        await selectCategory.mutateAsync(category.id);
        succeeded += 1;
        setSelectedCategories((current) => {
          const next = new Map(current);
          next.delete(category.id);
          return next;
        });
      }
      resetPicker();
      onOpenChange(false);
    } catch (error) {
      setPartialSuccessCount(succeeded);
      setMutationError(error instanceof Error ? error : new Error(t('picker.selectError')));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isSubmitting) return;
        onOpenChange(nextOpen);
        if (!nextOpen) resetPicker();
      }}
    >
      <DialogContent className="max-h-[min(88vh,56rem)] w-[min(96vw,72rem)] overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="border-border border-b px-6 py-5">
          <DialogTitle>{t('picker.title')}</DialogTitle>
          <DialogDescription>{t('picker.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            <Input
              value={search}
              disabled={isSubmitting}
              onChange={(event) => {
                setSearch(event.target.value);
                setCursorStack([undefined]);
              }}
              placeholder={t('picker.searchPlaceholder')}
              aria-label={t('picker.searchPlaceholder')}
            />
            <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3">
              <label className="flex items-center gap-3 text-sm font-medium">
                <Checkbox
                  checked={isPageFullySelected || isPagePartiallySelected}
                  indeterminate={isPagePartiallySelected}
                  disabled={selectablePageCategories.length === 0 || isSubmitting}
                  aria-label={t('picker.selectVisible')}
                  onCheckedChange={(checked) => toggleCurrentPage(checked === true)}
                />
                {t('picker.selectVisible')}
              </label>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span aria-live="polite">
                  {t('picker.selectedCount', { count: selectedCategories.size })}
                </span>
                {selectedCategories.size > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-9 gap-2 px-3"
                    disabled={isSubmitting}
                    onClick={() => setSelectedCategories(new Map())}
                  >
                    <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
                    {t('picker.clearSelection')}
                  </Button>
                )}
              </div>
            </div>
            {partialSuccessCount > 0 && (
              <p role="status" className="text-muted-foreground text-sm">
                {t('picker.partialSuccess', { count: partialSuccessCount })}
              </p>
            )}
            {mutationError && (
              <ErrorState error={mutationError} retryable={false} variant="inline" />
            )}
            {available.isPending ? (
              <LoadingState
                variant="centered"
                label={t('picker.loading')}
                description={t('picker.loadingDescription')}
              />
            ) : available.isError ? (
              <ErrorState
                error={available.error}
                onRetry={() => void available.refetch()}
                isPending={available.isFetching}
                retryLabel={t('actions.retry')}
                variant="compact"
              />
            ) : pageItems.length === 0 ? (
              <EmptyState
                icon={Tag01Icon}
                title={t('picker.emptyTitle')}
                description={t(
                  search.trim() ? 'picker.noSearchResults' : 'picker.emptyDescription',
                )}
                variant="compact"
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pageItems.map((category) => {
                  const ancestorNames = getCategoryAncestorIds(category, hierarchyCategories)
                    .reverse()
                    .flatMap((id) => {
                      const name = hierarchyCategories.get(id)?.name;
                      return name ? [name] : [];
                    });
                  const selectable = isCategorySelectable(category);

                  return (
                    <CategoryCard
                      key={category.id}
                      category={category}
                      ancestorNames={ancestorNames}
                      selection={{
                        checked: selectedCategories.has(category.id),
                        disabled:
                          isSubmitting || (!selectable && !selectedCategories.has(category.id)),
                        label: t('selection.selectCategory', { name: category.name }),
                        hint: selectable ? undefined : t('picker.parentRequired'),
                        onCheckedChange: (checked) => toggleCategory(category, checked),
                      }}
                    />
                  );
                })}
              </div>
            )}
            {available.data && (
              <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <span className="text-muted-foreground text-sm">
                  {t('picker.page', { page: currentPage })}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 gap-2 px-4"
                    disabled={cursorStack.length <= 1 || isSubmitting}
                    onClick={() => setCursorStack((current) => current.slice(0, -1))}
                  >
                    <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
                    {t('picker.previous')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 gap-2 px-4"
                    disabled={!available.data.nextCursor || isSubmitting}
                    onClick={() => {
                      const nextCursor = available.data?.nextCursor;
                      if (nextCursor) setCursorStack((current) => [...current, nextCursor]);
                    }}
                  >
                    {t('picker.next')}
                    <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            )}
          </div>
          <div className="border-border bg-background/95 flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4">
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {t('picker.selectedCount', { count: selectedCategories.size })}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-10 gap-2 px-4"
                disabled={isSubmitting}
                onClick={() => {
                  resetPicker();
                  onOpenChange(false);
                }}
              >
                <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
                {t('actions.cancel')}
              </Button>
              <Button
                type="button"
                className="h-10 gap-2 px-4"
                disabled={selectedCategories.size === 0 || isSubmitting}
                onClick={() => void handleSubmit()}
              >
                <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
                {t('picker.addSelected', { count: selectedCategories.size })}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

CategoriesList.displayName = 'CategoriesList';
