'use client';

/**
 * Sous-formulaire de configuration des définitions d'attributs d'un type.
 *
 * Les définitions restent partagées au niveau du domaine; ce composant ne
 * modifie que leur association au type, l'ordre local et l'override requis.
 * La création d'une définition ouvre l'overlay de ressource étrangère sur la
 * route courante, avec le type parent et son scope dans l'URL.
 * La valeur requise hérite de la définition tant qu'aucun override distinct
 * n'est nécessaire.
 *
 * Dépend des hooks Marketplace de définitions et d'associations, des
 * composants de formulaire partagés et des présentations d'attributs.
 *
 * Utilisé par `./form.tsx` dans la sous-vue `form=attributes`.
 */

import { useState } from 'react';
import {
  Add01Icon,
  CheckmarkCircle02Icon,
  Delete01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import type { AttributeDefinitionResponse, ProductTypeResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@workspace/ui/components/accordion';

import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormField } from '@/components/form/form-field';
import { NumberInput } from '@/components/form/number-input';
import { Spinner } from '@/components/common/loading';
import { LoadingState } from '@/components/layout/loading-state';
import {
  useDeletePlatformProductTypeAttributeLink,
  usePlatformProductTypeAttributeDefinitions,
  usePlatformProductTypeAttributeLinks,
  useSetPlatformProductTypeAttributeLink,
} from '@/features/marketplace/hooks';
import {
  ATTRIBUTE_SCOPE_PRESENTATION,
  ATTRIBUTE_VALUE_TYPE_PRESENTATION,
} from '@/features/marketplace/attributes/presentation';
import { setOverlayTarget } from '@/lib/constants/routes';

/** Props de la sous-vue d'association des attributs. */
export interface ProductTypeAttributeLinksFormProps {
  /** Type dont les associations sont administrées. */
  productType: ProductTypeResponse;
  /** Ferme l'overlay sans quitter la sous-vue par une mutation. */
  onCancel: () => void;
}

/**
 * Sépare les associations existantes des définitions disponibles et permet
 * de configurer l'ordre et le caractère obligatoire des attributs associés.
 *
 * @param props Type et callback de fermeture transmis par `ProductTypeForm`.
 * @returns Formulaire spécialisé avec état de chargement, erreur ou liste.
 */
export function ProductTypeAttributeLinksForm({
  productType,
  onCancel,
}: ProductTypeAttributeLinksFormProps) {
  const t = useTranslations('marketplace.productTypes');
  const attributeT = useTranslations('marketplace.attributes');
  const definitionsQuery = usePlatformProductTypeAttributeDefinitions(productType.scope, {
    limit: 100,
  });
  const linksQuery = usePlatformProductTypeAttributeLinks(productType.code);
  const setLink = useSetPlatformProductTypeAttributeLink();
  const deleteLink = useDeletePlatformProductTypeAttributeLink();
  const [sortOrders, setSortOrders] = useState<Record<string, number | null>>({});
  const [pendingAction, setPendingAction] = useState<{
    definitionId: string;
    kind: 'add' | 'remove' | 'required' | 'sort';
  } | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const isLoading = definitionsQuery.isPending || linksQuery.isPending;
  const isMutating = setLink.isPending || deleteLink.isPending;
  const mutationError = setLink.error ?? deleteLink.error;
  if (isLoading) {
    return (
      <LoadingState
        variant="centered"
        label={t('attributeManager.loading')}
        description={t('attributeManager.loadingDescription')}
      />
    );
  }

  if (definitionsQuery.isError || linksQuery.isError) {
    const error = definitionsQuery.error ?? linksQuery.error ?? new Error('Request failed');
    return (
      <div className="space-y-4">
        <p role="alert" className="text-destructive text-sm">
          {t('attributeManager.loadError', { message: error.message })}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void definitionsQuery.refetch();
            void linksQuery.refetch();
          }}
          disabled={definitionsQuery.isFetching || linksQuery.isFetching}
        >
          {t('actions.retry')}
        </Button>
      </div>
    );
  }

  const definitions = definitionsQuery.data?.items ?? [];
  const links = linksQuery.data?.items ?? [];
  const linksByDefinitionId = new Map(links.map((link) => [link.attributeDefinitionId, link]));
  const linkedDefinitions = definitions.filter((definition) =>
    linksByDefinitionId.has(definition.id),
  );
  const availableDefinitions = definitions.filter(
    (definition) => !linksByDefinitionId.has(definition.id),
  );
  const pendingDefinition = pendingAction
    ? definitions.find((definition) => definition.id === pendingAction.definitionId)
    : undefined;

  const refreshLinks = async () => {
    try {
      await linksQuery.refetch();
    } finally {
      setPendingAction(null);
    }
  };

  const isActionPending = (definitionId: string, kind: NonNullable<typeof pendingAction>['kind']) =>
    pendingAction?.definitionId === definitionId && pendingAction.kind === kind;

  const clearPendingAction = () => setPendingAction(null);

  const renderAttributeSummary = (
    definition: AttributeDefinitionResponse,
    link?: (typeof links)[number],
  ) => {
    const scopePresentation = ATTRIBUTE_SCOPE_PRESENTATION[definition.productTypeScope];
    const valuePresentation = ATTRIBUTE_VALUE_TYPE_PRESENTATION[definition.valueType];
    const effectiveRequired = link
      ? (link.isRequiredOverride ?? definition.isRequired)
      : definition.isRequired;

    return (
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-primary bg-primary/10 flex size-8 shrink-0 items-center justify-center rounded-md">
            <HugeiconsIcon icon={valuePresentation.icon} className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{definition.name}</span>
          <Badge variant="outline" className={`shrink-0 gap-1 ${scopePresentation.badgeClassName}`}>
            <HugeiconsIcon icon={scopePresentation.icon} className="size-3.5" aria-hidden />
            {t(`scopes.${definition.productTypeScope}`)}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pl-10">
          <code className="text-muted-foreground mr-1 font-mono text-xs">{definition.code}</code>
          <Badge variant="outline" className={`gap-1 ${valuePresentation.badgeClassName}`}>
            <HugeiconsIcon icon={valuePresentation.icon} className="size-3" aria-hidden />
            {attributeT(`valueTypes.${definition.valueType}`)}
          </Badge>
          <Badge
            variant={definition.isActive ? 'outline' : 'secondary'}
            className={
              definition.isActive
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : undefined
            }
          >
            {t(definition.isActive ? 'status.active' : 'status.inactive')}
          </Badge>
          {link && (
            <Badge variant={effectiveRequired ? 'default' : 'outline'}>
              {t(effectiveRequired ? 'detail.required' : 'detail.optional')}
            </Badge>
          )}
          {definition.possibleValues?.length ? (
            <Badge variant="outline">
              {t('attributeManager.valuesCount', { count: definition.possibleValues.length })}
            </Badge>
          ) : null}
        </div>
      </div>
    );
  };

  const handleRequiredChange = (definition: AttributeDefinitionResponse, checked: boolean) => {
    const link = linksByDefinitionId.get(definition.id);
    if (!link) return;

    setLink.reset();
    setPendingAction({ definitionId: definition.id, kind: 'required' });
    setLink.mutate(
      {
        productTypeCode: productType.code,
        definitionId: definition.id,
        body: {
          isRequiredOverride: checked === definition.isRequired ? null : checked,
          sortOrder: link.sortOrder,
        },
      },
      {
        onSuccess: refreshLinks,
        onError: clearPendingAction,
      },
    );
  };

  const handleLinkToggle = (definition: AttributeDefinitionResponse) => {
    const link = linksByDefinitionId.get(definition.id);
    if (link) {
      deleteLink.reset();
      setPendingAction({ definitionId: definition.id, kind: 'remove' });
      setSortOrders((current) => {
        const next = { ...current };
        delete next[definition.id];
        return next;
      });
      deleteLink.mutate(
        {
          productTypeCode: productType.code,
          definitionId: definition.id,
        },
        {
          onSuccess: refreshLinks,
          onError: clearPendingAction,
        },
      );
      return;
    }

    setLink.reset();
    setPendingAction({ definitionId: definition.id, kind: 'add' });
    setLink.mutate(
      {
        productTypeCode: productType.code,
        definitionId: definition.id,
        body: {},
      },
      {
        onSuccess: refreshLinks,
        onError: clearPendingAction,
      },
    );
  };

  const handleSortOrderSave = (definition: AttributeDefinitionResponse) => {
    const link = linksByDefinitionId.get(definition.id);
    const sortOrder = sortOrders[definition.id];
    if (!link || sortOrder === undefined || sortOrder === null || sortOrder === link.sortOrder) {
      return;
    }

    setLink.reset();
    setPendingAction({ definitionId: definition.id, kind: 'sort' });
    setLink.mutate(
      {
        productTypeCode: productType.code,
        definitionId: definition.id,
        body: {
          isRequiredOverride: link.isRequiredOverride,
          sortOrder,
        },
      },
      {
        onSuccess: async () => {
          setSortOrders((current) => {
            const next = { ...current };
            delete next[definition.id];
            return next;
          });
          await refreshLinks();
        },
        onError: clearPendingAction,
      },
    );
  };

  return (
    <div className="flex min-h-full flex-col gap-6">
      <header className="space-y-4">
        <div className="border-border/70 bg-muted/20 flex min-w-0 items-center gap-3 rounded-sm border p-3">
          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-sm">
            <HugeiconsIcon icon={Tag01Icon} className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{productType.label}</p>
            <code className="text-muted-foreground font-mono text-xs">{productType.code}</code>
          </div>
          <Badge variant="outline" className="shrink-0 rounded-full">
            {t(`scopes.${productType.scope}`)}
          </Badge>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-foreground text-base font-semibold">
              {t('attributeManager.title')}
            </h2>
            <p className="text-muted-foreground text-sm">
              {t('attributeManager.description', { name: productType.label })}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="shrink-0 gap-2"
            onClick={() =>
              setOverlayTarget({
                mode: 'foreign-create',
                resource: 'marketplace.attributes',
                parentId: productType.code,
                formView: productType.scope,
              })
            }
            disabled={isMutating}
          >
            <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
            {attributeT('actions.create')}
          </Button>
        </div>
      </header>

      {pendingAction?.kind === 'remove' && (
        <div
          role="status"
          aria-live="polite"
          className="text-muted-foreground flex items-center gap-2 text-sm"
        >
          <Spinner size="sm" ariaLabel={t('attributeManager.removing')} />
          <span>
            {t('attributeManager.removing')}
            {pendingDefinition ? ` ${pendingDefinition.name}` : ''}
          </span>
        </div>
      )}

      {definitions.length === 0 ? (
        <div className="space-y-1 py-2">
          <p className="font-medium">{t('attributeManager.noDefinitions')}</p>
          <p className="text-muted-foreground text-sm">
            {t('attributeManager.noDefinitionsDescription')}
          </p>
        </div>
      ) : (
        <LayoutGroup id={`product-type-attributes-${productType.code}`}>
          <div className="space-y-8">
            <section aria-labelledby="linked-attributes-heading" className="space-y-3">
              <div className="flex items-center gap-2">
                <h3 id="linked-attributes-heading" className="text-sm font-semibold">
                  {t('attributeManager.groups.linked')}
                </h3>
                <Badge variant="secondary">{linkedDefinitions.length}</Badge>
              </div>

              {linkedDefinitions.length === 0 ? (
                <div className="space-y-1 py-2">
                  <p className="text-muted-foreground text-sm">{t('attributeManager.noLinked')}</p>
                  <p className="text-muted-foreground text-xs">
                    {t('attributeManager.noLinkedDescription')}
                  </p>
                </div>
              ) : (
                <Accordion multiple={false} className="overflow-visible rounded-none border-0">
                  <AnimatePresence initial={false} mode="popLayout">
                    {linkedDefinitions.map((definition) => {
                      const link = linksByDefinitionId.get(definition.id);
                      if (!link) return null;

                      const effectiveRequired = link.isRequiredOverride ?? definition.isRequired;
                      const editedSortOrder = sortOrders[definition.id];
                      const sortOrder =
                        editedSortOrder === undefined ? link.sortOrder : editedSortOrder;
                      const requiredIsPending = isActionPending(definition.id, 'required');
                      const sortIsPending = isActionPending(definition.id, 'sort');
                      const removeIsPending = isActionPending(definition.id, 'remove');

                      return (
                        <motion.div
                          key={definition.id}
                          layout
                          layoutId={`attribute-${definition.id}`}
                          initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                          transition={
                            shouldReduceMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 360, damping: 32 }
                          }
                          className="not-last:border-b not-last:border-border/60"
                        >
                          <AccordionItem
                            value={definition.id}
                            className="data-open:bg-muted/20 rounded-none border-0"
                          >
                            <AccordionTrigger className="items-center gap-3 rounded-md p-3 hover:no-underline focus-visible:no-underline sm:p-4">
                              {renderAttributeSummary(definition, link)}
                            </AccordionTrigger>
                            <AccordionContent className="px-3 sm:px-4">
                              <div className="space-y-5 pb-4 pl-10 pt-2">
                                {definition.possibleValues?.length ? (
                                  <div className="space-y-2">
                                    <h4 className="text-sm font-medium">
                                      {t('attributeManager.allowedValues')}
                                    </h4>
                                    <div className="flex flex-wrap gap-1.5">
                                      {definition.possibleValues.map((value) => (
                                        <Badge key={value} variant="outline" className="font-mono">
                                          {value}
                                        </Badge>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}

                                <div className="grid gap-4 md:grid-cols-2">
                                  <div className="space-y-2">
                                    <BooleanSetting
                                      id={`product-type-attribute-required-${definition.id}`}
                                      label={t('attributeManager.required')}
                                      description={
                                        link.isRequiredOverride === null
                                          ? t('attributeManager.inheritedDescription', {
                                              value: t(
                                                definition.isRequired
                                                  ? 'detail.required'
                                                  : 'detail.optional',
                                              ),
                                            })
                                          : t('attributeManager.overrideDescription')
                                      }
                                      control="checkbox"
                                      checked={effectiveRequired}
                                      onCheckedChange={(checked) =>
                                        handleRequiredChange(definition, checked)
                                      }
                                      disabled={isMutating}
                                      className="border-0 bg-transparent p-0"
                                    />
                                    {requiredIsPending && (
                                      <div className="text-muted-foreground flex items-center gap-2 pl-1 text-xs">
                                        <Spinner
                                          size="sm"
                                          ariaLabel={t('attributeManager.updating')}
                                        />
                                        {t('attributeManager.updating')}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex items-end gap-2">
                                    <FormField
                                      id={`product-type-attribute-sort-${definition.id}`}
                                      label={t('attributeManager.sortOrder')}
                                      description={t('attributeManager.sortOrderDescription')}
                                      className="min-w-0 flex-1"
                                    >
                                      <NumberInput
                                        id={`product-type-attribute-sort-${definition.id}`}
                                        value={sortOrder ?? null}
                                        onChange={(value) =>
                                          setSortOrders((current) => ({
                                            ...current,
                                            [definition.id]: value,
                                          }))
                                        }
                                        min={0}
                                        max={32767}
                                        disabled={isMutating}
                                      />
                                    </FormField>
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      aria-label={t('attributeManager.saveOrder')}
                                      title={t('attributeManager.saveOrder')}
                                      onClick={() => handleSortOrderSave(definition)}
                                      disabled={
                                        isMutating ||
                                        sortOrder === null ||
                                        sortOrder === link.sortOrder
                                      }
                                      className="mb-1 shrink-0"
                                    >
                                      {sortIsPending ? (
                                        <Spinner
                                          size="sm"
                                          ariaLabel={t('attributeManager.saving')}
                                        />
                                      ) : (
                                        <HugeiconsIcon
                                          icon={CheckmarkCircle02Icon}
                                          className="size-4"
                                          aria-hidden
                                        />
                                      )}
                                    </Button>
                                  </div>
                                </div>

                                <div className="flex justify-end pt-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isMutating}
                                    onClick={() => handleLinkToggle(definition)}
                                    className="gap-2"
                                  >
                                    {removeIsPending ? (
                                      <Spinner
                                        size="sm"
                                        ariaLabel={t('attributeManager.removing')}
                                      />
                                    ) : (
                                      <HugeiconsIcon
                                        icon={Delete01Icon}
                                        className="size-4"
                                        aria-hidden
                                      />
                                    )}
                                    {t('detail.unlinkAttribute')}
                                  </Button>
                                </div>
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </Accordion>
              )}
            </section>

            <section aria-labelledby="available-attributes-heading" className="space-y-3">
              <div className="flex items-center gap-2">
                <h3 id="available-attributes-heading" className="text-sm font-semibold">
                  {t('attributeManager.groups.available')}
                </h3>
                <Badge variant="secondary">{availableDefinitions.length}</Badge>
              </div>

              {availableDefinitions.length === 0 ? (
                <p className="text-muted-foreground py-2 text-sm">
                  {t('attributeManager.noAvailable')}
                </p>
              ) : (
                <div className="divide-border/60 divide-y">
                  <AnimatePresence initial={false} mode="popLayout">
                    {availableDefinitions.map((definition) => {
                      const addIsPending = isActionPending(definition.id, 'add');
                      return (
                        <motion.div
                          key={definition.id}
                          layout
                          layoutId={`attribute-${definition.id}`}
                          initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                          transition={
                            shouldReduceMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 360, damping: 32 }
                          }
                          className="flex items-center gap-3 py-4 first:pt-1"
                        >
                          {renderAttributeSummary(definition)}
                          <Button
                            type="button"
                            size="sm"
                            disabled={isMutating || !definition.isActive}
                            onClick={() => handleLinkToggle(definition)}
                            className="shrink-0 gap-2"
                          >
                            {addIsPending ? (
                              <Spinner size="sm" ariaLabel={t('attributeManager.adding')} />
                            ) : (
                              <HugeiconsIcon icon={Tag01Icon} className="size-4" aria-hidden />
                            )}
                            {t('detail.linkAttribute')}
                          </Button>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </section>
          </div>
        </LayoutGroup>
      )}

      {mutationError && (
        <p role="alert" className="text-destructive text-sm">
          {mutationError.message}
        </p>
      )}

      <div className="border-border bg-background sticky bottom-0 isolate z-20 -mx-5 mt-auto flex shrink-0 justify-end border-t px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 md:-mx-3">
        <Button type="button" variant="outline" onClick={onCancel} className="h-11 px-5">
          {t('actions.close')}
        </Button>
      </div>
    </div>
  );
}
