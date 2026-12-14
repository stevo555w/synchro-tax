'use client';

/**
 * Fiche de catégorie Marketplace rendue dans un overlay.
 *
 * Le même rendu sert au référentiel global (admin) et à une catégorie
 * sélectionnée par l'organisation. L'admin peut créer un enfant, modifier,
 * désactiver ou réactiver une définition; l'organisation consulte son
 * compteur d'articles actifs et peut retirer sa sélection. La fiche inclut
 * le chemin complet des ancêtres et l'arbre des sous-catégories.
 *
 * Dépend des hooks catégories Marketplace, des composants de fiche partagés,
 * de `ImageLightbox` et des contrats `ResourceDetailsProps`.
 */

import { useState } from 'react';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Delete02Icon,
  PencilEdit01Icon,
  PlusSignCircleIcon,
  StructureIcon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { CategoryNode } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { Icon } from '@/components/common/icon';
import { Spinner } from '@/components/common/loading';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { ReferenceLink } from '@/components/tables/factory';
import {
  useCategory,
  useCategoryTree,
  useDeleteGlobalCategory,
  useGlobalCategory,
  useGlobalCategoryTree,
  useUnselectGlobalCategory,
  useUpdateGlobalCategory,
} from '@/features/marketplace/hooks';
import { adminPaths, orgPaths, overlayPath, setOverlayTarget } from '@/lib/constants/routes';
import { hasPermission } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

export interface CategoryDetailsProps extends ResourceDetailsProps {
  /** `global` pour le référentiel admin, `organization` pour une sélection. */
  scope?: 'global' | 'organization';
  /** Organisation courante pour vérifier les actions d'écriture. */
  organizationId?: string;
}

/**
 * Charge et présente la catégorie dans son périmètre courant.
 *
 * @param props Identifiant, callbacks overlay et portée de la ressource.
 * @returns Fiche détaillée avec actions autorisées pour cette portée.
 */
export function CategoryDetails({
  id,
  onEdit,
  onClose,
  scope = 'global',
  organizationId,
}: CategoryDetailsProps) {
  const t = useTranslations('marketplace.categories');
  const { session } = useAuth();
  const globalCategory = useGlobalCategory(id, { enabled: scope === 'global' });
  const organizationCategory = useCategory(id, { enabled: scope === 'organization' });
  const query = scope === 'global' ? globalCategory : organizationCategory;
  const globalTree = useGlobalCategoryTree(
    { includeInactive: 'true', maxDepth: 10 },
    { enabled: scope === 'global' },
  );
  const organizationTree = useCategoryTree(
    { includeInactive: 'true', maxDepth: 10 },
    { enabled: scope === 'organization' },
  );
  const categoryTree = scope === 'global' ? globalTree : organizationTree;

  const deleteCategory = useDeleteGlobalCategory();
  const updateCategory = useUpdateGlobalCategory();
  const unselectCategory = useUnselectGlobalCategory();
  const [confirmAction, setConfirmAction] = useState<'disable' | 'remove' | null>(null);

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? new Error(t('detail.loadError'))}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const category = query.data;
  const hierarchyPath = findCategoryPath(categoryTree.data?.items ?? [], category.id);
  const categoryNode = hierarchyPath?.at(-1);
  const parentCategoryHref = (nodeId: string) =>
    scope === 'global'
      ? overlayPath(adminPaths.marketplaceCategories, { mode: 'view', id: nodeId })
      : organizationId
        ? overlayPath(orgPaths(organizationId).marketplace.categories, {
            mode: 'view',
            id: nodeId,
          })
        : null;
  const mutationError = deleteCategory.error ?? updateCategory.error ?? unselectCategory.error;
  const canEditGlobally = scope === 'global';
  const canManageOrganization =
    scope === 'organization' &&
    Boolean(organizationId) &&
    hasPermission(
      new Set(session?.organizationPermissions[organizationId ?? ''] ?? []),
      PERMISSION.MARKETPLACE_WRITE,
    );
  const isPending =
    deleteCategory.isPending || updateCategory.isPending || unselectCategory.isPending;

  const confirmMutation = async () => {
    try {
      if (confirmAction === 'disable' && canEditGlobally) {
        await deleteCategory.mutateAsync(category.id);
      } else if (confirmAction === 'remove' && !canEditGlobally) {
        await unselectCategory.mutateAsync(category.id);
      }
      setConfirmAction(null);
      onClose();
    } catch {
      // L'erreur de mutation reste visible dans la confirmation ouverte.
    }
  };

  const reactivate = async () => {
    try {
      await updateCategory.mutateAsync({
        id: category.id,
        body: { isActive: true },
      });
    } catch {
      // L'erreur est rendue dans la fiche.
    }
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {mutationError && !confirmAction && (
        <ErrorState error={mutationError} retryable={false} variant="compact" />
      )}

      <header className="space-y-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-xl">
            <Icon name={category.iconName ?? 'tag'} size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              {t('singular')}
            </p>
            <h2 className="wrap-break-word text-xl font-semibold">{category.name}</h2>
          </div>
          <BooleanBadge
            enabled={category.isActive}
            enabledLabel={t('table.values.active')}
            disabledLabel={t('table.values.inactive')}
          />
        </div>

        {category.imageUrl ? (
          <ImageLightbox src={category.imageUrl} alt={category.name} className="block w-full">
            <div className="bg-muted ring-border relative aspect-video w-full overflow-hidden rounded-xl ring-1">
              <Image
                src={category.imageUrl}
                alt=""
                fill
                unoptimized
                sizes="(max-width: 640px) 100vw, 42rem"
                className="object-cover"
              />
              <div className="bg-linear-to-t absolute inset-0 from-black/50 via-transparent to-transparent" />
              <p className="absolute bottom-4 left-4 right-4 text-lg font-semibold text-white">
                {category.name}
              </p>
            </div>
          </ImageLightbox>
        ) : (
          <div className="from-primary/15 via-muted to-accent/20 ring-border bg-linear-to-br flex aspect-video w-full items-center justify-center rounded-xl ring-1">
            <Icon name={category.iconName ?? 'tag'} size={48} className="text-primary/50" />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {category.code}
          </Badge>
          <Badge variant="secondary" className="gap-1.5">
            <HugeiconsIcon icon={StructureIcon} className="size-3.5" aria-hidden />
            {category.parentId ? t('detail.childCategory') : t('detail.rootCategory')}
          </Badge>
          {categoryNode && (
            <Badge variant="outline" className="gap-1.5 rounded-sm tabular-nums">
              <HugeiconsIcon icon={StructureIcon} className="size-3.5" aria-hidden />
              {t('cards.subcategoryCount', { count: categoryNode.children.length })}
            </Badge>
          )}
          <Badge variant="outline" className="gap-1.5 rounded-sm tabular-nums">
            <HugeiconsIcon icon={Clock01Icon} className="size-3.5" aria-hidden />
            {t('detail.sortOrder', { order: category.sortOrder })}
          </Badge>
          {typeof category.productCount === 'number' && (
            <Badge variant="secondary" className="gap-1.5 rounded-sm tabular-nums">
              <HugeiconsIcon icon={Tag01Icon} className="size-3.5" aria-hidden />
              {t('cards.productCount', { count: category.productCount })}
            </Badge>
          )}
        </div>
      </header>

      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('table.columns.code')}>
            <code className="font-mono text-sm">{category.code}</code>
          </DetailField>
          <DetailField label={t('table.columns.name')} value={category.name} />
          <DetailField label={t('table.columns.sortOrder')} value={String(category.sortOrder)} />
          <DetailField label={t('table.columns.description')}>
            {category.description ? (
              <p className="whitespace-pre-line text-sm">{category.description}</p>
            ) : (
              <span className="text-muted-foreground text-sm">{t('detail.noDescription')}</span>
            )}
          </DetailField>
          <DetailField label={t('table.columns.icon')}>
            <span className="inline-flex items-center gap-2">
              <span className="bg-muted text-primary flex size-8 items-center justify-center rounded-sm">
                <Icon name={category.iconName ?? 'tag'} size={16} />
              </span>
              {category.iconName ? (
                <code className="font-mono text-xs">{category.iconName}</code>
              ) : (
                <span className="text-muted-foreground text-sm">{t('detail.noIcon')}</span>
              )}
            </span>
          </DetailField>
          {typeof category.productCount === 'number' && (
            <DetailField
              label={t('detail.activeProducts')}
              value={t('cards.productCount', { count: category.productCount })}
            />
          )}
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.hierarchy')}>
        {categoryTree.isPending ? (
          <p className="text-muted-foreground text-sm">{t('detail.loadingParent')}</p>
        ) : categoryTree.isError || !hierarchyPath || !categoryNode ? (
          <p className="text-muted-foreground text-sm">{t('detail.parentUnavailable')}</p>
        ) : (
          <div className="space-y-4">
            <ol className="space-y-2" aria-label={t('detail.hierarchy.parents')}>
              {hierarchyPath.map((node, index) => {
                const href = parentCategoryHref(node.id);
                return (
                  <li
                    key={node.id}
                    className="flex min-w-0 items-center gap-2"
                    style={{ paddingInlineStart: `${index * 1.25}rem` }}
                  >
                    <Icon
                      name={node.iconName ?? 'tag'}
                      size={16}
                      className="text-muted-foreground"
                    />
                    {node.id === category.id ? (
                      <span className="min-w-0 truncate font-semibold">{node.name}</span>
                    ) : href ? (
                      <ReferenceLink href={href} className="min-w-0 truncate">
                        {node.name}
                      </ReferenceLink>
                    ) : (
                      <span className="min-w-0 truncate">{node.name}</span>
                    )}
                    {node.id === category.id && (
                      <Badge variant="secondary">{t('detail.hierarchy.current')}</Badge>
                    )}
                    <code className="text-muted-foreground ms-auto shrink-0 font-mono text-xs">
                      {node.code}
                    </code>
                  </li>
                );
              })}
            </ol>
            <div className="border-border/70 border-t pt-4">
              <p className="text-muted-foreground mb-3 text-xs font-semibold uppercase tracking-wider">
                {t('detail.hierarchy.children')}
              </p>
              {categoryNode.children.length > 0 ? (
                <CategoryDescendantList
                  nodes={categoryNode.children}
                  getHref={parentCategoryHref}
                />
              ) : (
                <p className="text-muted-foreground text-sm">{t('detail.hierarchy.noChildren')}</p>
              )}
            </div>
          </div>
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.metadata')}>
        <dl className="space-y-4">
          <DetailField label={t('table.columns.createdAt')}>
            <DateDisplay value={category.createdAt} variant="datetime" />
          </DetailField>
          <DetailField label={t('table.columns.updatedAt')}>
            <DateDisplay value={category.updatedAt} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>

      {canEditGlobally && (
        <DetailActionBar>
          {onEdit && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onEdit()}
              className="h-10 gap-2 px-4"
            >
              <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
              {t('actions.edit')}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setOverlayTarget({ mode: 'create', parentId: category.id })}
            className="h-10 gap-2 px-4"
          >
            <HugeiconsIcon icon={PlusSignCircleIcon} className="size-4" aria-hidden />
            {t('actions.createChild')}
          </Button>
          {category.isActive ? (
            <Button
              type="button"
              variant="destructive"
              disabled={isPending}
              onClick={() => {
                deleteCategory.reset();
                setConfirmAction('disable');
              }}
              className="h-10 gap-2 px-4"
            >
              <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />
              {t('actions.disable')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              aria-busy={updateCategory.isPending || undefined}
              onClick={() => void reactivate()}
              className="h-10 gap-2 px-4"
            >
              {updateCategory.isPending ? (
                <Spinner size="sm" />
              ) : (
                <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
              )}
              {t('actions.enable')}
            </Button>
          )}
        </DetailActionBar>
      )}

      {!canEditGlobally && canManageOrganization && (
        <DetailActionBar>
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={() => {
              unselectCategory.reset();
              setConfirmAction('remove');
            }}
            className="h-10 gap-2 px-4"
          >
            <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
            {t('actions.removeFromOrganization')}
          </Button>
        </DetailActionBar>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) setConfirmAction(null);
        }}
        onConfirm={confirmMutation}
        isPending={isPending}
        title={t(confirmAction === 'remove' ? 'confirmRemove.title' : 'confirmDisable.title')}
        description={t(
          confirmAction === 'remove' ? 'confirmRemove.description' : 'confirmDisable.description',
          { name: category.name },
        )}
        confirmLabel={t(confirmAction === 'remove' ? 'actions.remove' : 'actions.disable')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {mutationError && <ErrorState error={mutationError} retryable={false} variant="compact" />}
      </ConfirmDialog>
    </div>
  );
}

/**
 * Présente les descendants dans un arbre indenté, sans exposer leurs UUID.
 *
 * @param nodes Sous-arbre à présenter.
 * @returns Liste imbriquée des catégories enfants et petits-enfants.
 */
function CategoryDescendantList({
  nodes,
  getHref,
}: {
  /** Sous-arbre à présenter. */
  nodes: CategoryNode[];
  /** Construit l'URL de détail correspondant au périmètre courant. */
  getHref: (nodeId: string) => string | null;
}) {
  return (
    <ul className="border-border/70 ms-2 space-y-3 border-s ps-4">
      {nodes.map((node) => {
        const href = getHref(node.id);
        return (
          <li key={node.id} className="min-w-0 space-y-2">
            <div className="flex min-w-0 items-center gap-2">
              <Icon name={node.iconName ?? 'tag'} size={16} className="text-muted-foreground" />
              {href ? (
                <ReferenceLink href={href} className="min-w-0 flex-1 truncate">
                  {node.name}
                </ReferenceLink>
              ) : (
                <span className="min-w-0 flex-1 truncate">{node.name}</span>
              )}
              <code className="text-muted-foreground ms-auto shrink-0 font-mono text-xs">
                {node.code}
              </code>
            </div>
            {node.children.length > 0 && (
              <CategoryDescendantList nodes={node.children} getHref={getHref} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Retrouve le chemin complet racine → nœud dans un arbre imbriqué.
 *
 * @param nodes Racines de l'arbre chargé par l'API.
 * @param targetId UUID du nœud à localiser.
 * @param ancestors Ancêtres accumulés pendant la récursion.
 * @returns Chemin ordonné ou `null` si le nœud n'est pas présent.
 */
function findCategoryPath(
  nodes: CategoryNode[],
  targetId: string,
  ancestors: CategoryNode[] = [],
): CategoryNode[] | null {
  for (const node of nodes) {
    const path = [...ancestors, node];
    if (node.id === targetId) return path;
    const descendantPath = findCategoryPath(node.children, targetId, path);
    if (descendantPath) return descendantPath;
  }
  return null;
}

/**
 * Adaptateur utilisé par le registry de la section organisationnelle.
 *
 * @param props Props standard de l'overlay.
 * @returns Fiche configurée sur la sélection de l'organisation.
 */
export function OrganizationCategoryDetails(props: ResourceDetailsProps) {
  const params = useParams<{ organizationId?: string }>();
  const organizationId =
    typeof params.organizationId === 'string' ? params.organizationId : undefined;

  return <CategoryDetails {...props} scope="organization" organizationId={organizationId} />;
}

CategoryDetails.displayName = 'CategoryDetails';
OrganizationCategoryDetails.displayName = 'OrganizationCategoryDetails';
