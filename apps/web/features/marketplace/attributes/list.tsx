'use client';

/**
 * Page d'administration du catalogue global de définitions d'attributs.
 *
 * La page charge les définitions actives et désactivées de chaque domaine,
 * possède les mutations d'activation et de désactivation, et conserve le
 * contexte de création dans l'overlay. Les formulaires create/edit et les
 * fiches sont montés par le ResourceOverlay Marketplace.
 *
 * Dépend de :
 *   - `marketplaceApi` et `marketplaceKeys` pour charger les domaines;
 *   - les mutations Marketplace pour activer ou désactiver les définitions;
 *   - `AttributeDefinitionsTable` pour les facettes, la recherche, le tri,
 *     la pagination et l'ouverture de la fiche;
 *   - le ResourceOverlay pour créer, consulter et modifier une définition.
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/marketplace/attributes/page.tsx`.
 */

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Add01Icon,
  CheckmarkCircle02Icon,
  RefreshIcon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { AttributeDefinitionResponse, ProductTypeResponseScope } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { AttributeDefinitionsTable } from '@/features/marketplace/attributes/table/table';
import {
  useDeleteProductTypeAttributeDefinition,
  useUpdateProductTypeAttributeDefinition,
} from '@/features/marketplace/hooks';
import { marketplaceApi } from '@/features/marketplace/api';
import { createAttributeDefinitionOverlayId } from '@/features/marketplace/attributes/presentation';
import { PRODUCT_TYPE_SCOPES } from '@/features/marketplace/product-types/scopes';
import { setOverlayTarget } from '@/lib/constants/routes';
import { marketplaceKeys } from '@/lib/state/query-keys';

/** Requête non filtrée: l'API renvoie les définitions actives et désactivées. */
const ATTRIBUTE_DEFINITION_QUERY = { limit: 100 } as const;

/**
 * Récupère toutes les pages de définitions d'un domaine.
 *
 * @param productTypeScope Domaine dont le catalogue doit être chargé.
 * @returns Définitions actives et désactivées de toutes les pages.
 */
async function fetchAllAttributeDefinitions(
  productTypeScope: ProductTypeResponseScope,
): Promise<AttributeDefinitionResponse[]> {
  const definitions: AttributeDefinitionResponse[] = [];
  let cursor: string | undefined;

  do {
    const page = await marketplaceApi.platformProductTypeAttributeDefinitions.list(
      productTypeScope,
      { ...ATTRIBUTE_DEFINITION_QUERY, ...(cursor ? { cursor } : {}) },
    );
    definitions.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);

  return definitions;
}

export interface AttributesListProps {
  /** Scope initial fourni par l'URL ou la valeur par défaut. */
  initialScope: ProductTypeResponseScope;
}

/**
 * Présente le catalogue des attributs avec la gestion CRUD par domaine.
 *
 * @param props Scope initial dérivé de l'URL.
 * @returns Page avec le tableau filtrable et la confirmation de désactivation.
 */
export function AttributesList({ initialScope }: AttributesListProps) {
  const t = useTranslations('marketplace.attributes');
  const [selectedScope, setSelectedScope] = useState<ProductTypeResponseScope | null>(initialScope);
  const [selectedValueType, setSelectedValueType] = useState<
    AttributeDefinitionResponse['valueType'] | null
  >(null);
  const [pendingDisable, setPendingDisable] = useState<AttributeDefinitionResponse | null>(null);

  const definitionQuery = useQuery({
    queryKey: [
      ...marketplaceKeys.attributeDefinitions.all(),
      'all-scopes',
      ATTRIBUTE_DEFINITION_QUERY,
    ],
    queryFn: async () => {
      const definitionsByScope = await Promise.all(
        PRODUCT_TYPE_SCOPES.map(fetchAllAttributeDefinitions),
      );
      return definitionsByScope.flat();
    },
  });
  const updateDefinition = useUpdateProductTypeAttributeDefinition();
  const disableDefinition = useDeleteProductTypeAttributeDefinition();

  const error = definitionQuery.error ?? updateDefinition.error ?? disableDefinition.error;
  const items = useMemo(
    () =>
      [...(definitionQuery.data ?? [])].sort(
        (a, b) =>
          PRODUCT_TYPE_SCOPES.indexOf(a.productTypeScope) -
            PRODUCT_TYPE_SCOPES.indexOf(b.productTypeScope) ||
          a.sortOrder - b.sortOrder ||
          a.name.localeCompare(b.name),
      ),
    [definitionQuery.data],
  );
  const isPending = definitionQuery.isPending;
  const isFetching = definitionQuery.isFetching;
  const visibleItems = items.filter(
    (definition) =>
      (!selectedScope || definition.productTypeScope === selectedScope) &&
      (!selectedValueType || definition.valueType === selectedValueType),
  );
  const activeCount = items.filter((definition) => definition.isActive).length;
  const isMutating = updateDefinition.isPending || disableDefinition.isPending;

  function refreshDefinitions() {
    void definitionQuery.refetch();
  }

  function openCreateForm() {
    setOverlayTarget({ mode: 'create', formView: selectedScope ?? initialScope });
  }

  function openEditForm(definition: AttributeDefinitionResponse) {
    setOverlayTarget({
      mode: 'edit',
      id: createAttributeDefinitionOverlayId(definition),
    });
  }

  function enableDefinition(definition: AttributeDefinitionResponse) {
    updateDefinition.mutate({
      productTypeScope: definition.productTypeScope,
      id: definition.id,
      body: { isActive: true },
    });
  }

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
                  label: t('page.activeCount', { count: activeCount }),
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
              onClick={refreshDefinitions}
              disabled={isFetching}
              aria-label={t(isFetching ? 'actions.refreshing' : 'actions.refresh')}
              className="h-10 w-10 justify-center p-0 sm:w-auto sm:gap-2 sm:px-4"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isFetching ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">
                {t(isFetching ? 'actions.refreshing' : 'actions.refresh')}
              </span>
            </Button>
            <Button type="button" onClick={openCreateForm} className="h-10 gap-2 px-4">
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden="true" />
              {t('actions.create')}
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t('list.title')}</h2>
        {!isPending && !error && (
          <Badge variant="outline">{t('list.count', { count: visibleItems.length })}</Badge>
        )}
      </div>

      {error ? (
        <ErrorState
          error={error}
          onRetry={() => {
            updateDefinition.reset();
            disableDefinition.reset();
            refreshDefinitions();
          }}
          isPending={isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
        />
      ) : isPending ? (
        <LoadingState
          variant="centered"
          label={t('page.loading')}
          description={t('page.loadingDescription')}
        />
      ) : (
        <AttributeDefinitionsTable
          data={items}
          selectedScope={selectedScope}
          onScopeChange={setSelectedScope}
          selectedValueType={selectedValueType}
          onValueTypeChange={setSelectedValueType}
          isLoading={isFetching}
          isMutating={isMutating}
          actions={{
            onEdit: openEditForm,
            onRequestDisable: setPendingDisable,
            onEnable: enableDefinition,
          }}
          onRowClick={(definition) =>
            setOverlayTarget({
              mode: 'view',
              id: createAttributeDefinitionOverlayId(definition),
            })
          }
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDisable)}
        onOpenChange={(open) => {
          if (!open) setPendingDisable(null);
        }}
        onConfirm={() => {
          if (!pendingDisable) return;
          disableDefinition.mutate(
            { productTypeScope: pendingDisable.productTypeScope, id: pendingDisable.id },
            { onSuccess: () => setPendingDisable(null) },
          );
        }}
        isPending={disableDefinition.isPending}
        title={t('confirm.disableTitle')}
        description={t('confirm.disableDescription', {
          name: pendingDisable?.name ?? '',
        })}
        confirmLabel={t('actions.disable')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      />
    </PageContainer>
  );
}
