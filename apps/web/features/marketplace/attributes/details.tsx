'use client';

/**
 * Fiche responsive overlay d'une définition d'attribut globale.
 *
 * L'identifiant de ressource inclut le scope, car les définitions sont
 * administrées à cette portée. Les valeurs de choix sont présentées comme
 * des badges repliables, sans tableau JSON indexé.
 */

import { Cancel01Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { AttributeAllowedValuesPreview } from '@/features/marketplace/attributes/allowed-values-preview';
import {
  ATTRIBUTE_SCOPE_PRESENTATION,
  ATTRIBUTE_VALUE_TYPE_PRESENTATION,
  parseAttributeDefinitionOverlayId,
} from '@/features/marketplace/attributes/presentation';
import { usePlatformProductTypeAttributeDefinition } from '@/features/marketplace/hooks';

/**
 * Charge et présente une définition dans la fiche responsive du Marketplace.
 *
 * @param props Identifiant composite, callbacks de fermeture et d'édition.
 * @returns Fiche détaillée avec actions, métadonnées et valeurs de choix.
 */
export function AttributeDefinitionDetails({ id, onEdit, onClose }: ResourceDetailsProps) {
  const t = useTranslations('marketplace.attributes');
  const tablesT = useTranslations('tables');
  const productTypeT = useTranslations('marketplace.productTypes');
  const parsedId = parseAttributeDefinitionOverlayId(id);
  const definitionQuery = usePlatformProductTypeAttributeDefinition(
    parsedId?.productTypeScope ?? '',
    parsedId?.id ?? '',
    { enabled: Boolean(parsedId) },
  );

  if (!parsedId) {
    return (
      <ErrorState
        error={new Error(t('detail.notFound'))}
        title={t('detail.notFound')}
        retryable={false}
      />
    );
  }

  if (definitionQuery.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (definitionQuery.isError || !definitionQuery.data) {
    return (
      <ErrorState
        error={definitionQuery.error ?? new Error(t('detail.notFound'))}
        title={t('detail.notFound')}
        onRetry={() => void definitionQuery.refetch()}
        isPending={definitionQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const definition = definitionQuery.data;
  const scopePresentation = ATTRIBUTE_SCOPE_PRESENTATION[definition.productTypeScope];
  const valueTypePresentation = ATTRIBUTE_VALUE_TYPE_PRESENTATION[definition.valueType];
  const possibleValues = definition.possibleValues ?? [];
  return (
    <div className="flex min-h-full min-w-0 flex-col gap-5">
      <header className="flex min-w-0 items-start gap-3">
        <div
          className={`flex size-11 shrink-0 items-center justify-center rounded-xl border ${scopePresentation.badgeClassName}`}
        >
          <HugeiconsIcon icon={scopePresentation.icon} className="size-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('singular')}
          </p>
          <h2 className="wrap-break-word text-xl font-semibold">{definition.name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={`gap-1.5 rounded-full ${scopePresentation.badgeClassName}`}
            >
              <HugeiconsIcon icon={scopePresentation.icon} className="size-3.5" aria-hidden />
              {productTypeT(`scopes.${definition.productTypeScope}`)}
            </Badge>
            <Badge
              variant="outline"
              className={`gap-1.5 rounded-full ${valueTypePresentation.badgeClassName}`}
            >
              <HugeiconsIcon icon={valueTypePresentation.icon} className="size-3.5" aria-hidden />
              {t(`valueTypes.${definition.valueType}`)}
            </Badge>
            <Badge variant={definition.isActive ? 'default' : 'secondary'}>
              {t(definition.isActive ? 'status.active' : 'status.inactive')}
            </Badge>
            <Badge variant="outline">
              {t(definition.isRequired ? 'status.required' : 'status.optional')}
            </Badge>
          </div>
        </div>
      </header>

      <DetailFieldSet title={t('detail.sections.definition')}>
        <dl className="space-y-4">
          <DetailField label={t('detail.fields.name')} value={definition.name} />
          <DetailField label={t('detail.fields.code')} value={definition.code} mono />
          <DetailField
            label={t('detail.fields.scope')}
            value={productTypeT(`scopes.${definition.productTypeScope}`)}
          />
          <DetailField
            label={t('detail.fields.valueType')}
            value={t(`valueTypes.${definition.valueType}`)}
          />
          <DetailField
            label={t('detail.fields.status')}
            value={t(definition.isActive ? 'status.active' : 'status.inactive')}
          />
          <DetailField
            label={t('detail.fields.required')}
            value={t(definition.isRequired ? 'status.required' : 'status.optional')}
          />
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.configuration')}>
        <dl className="space-y-4">
          <DetailField label={t('fields.sortOrder')} value={String(definition.sortOrder)} mono />
          <DetailField label={t('detail.fields.createdAt')}>
            <DateDisplay value={definition.createdAt} variant="datetime" />
          </DetailField>
          <DetailField label={t('fields.updatedAt')}>
            <DateDisplay value={definition.updatedAt} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>

      {possibleValues.length > 0 && (
        <DetailFieldSet title={t('fields.possibleValues')}>
          <AttributeAllowedValuesPreview
            values={possibleValues}
            label={t('fields.possibleValues')}
            valueClassName={valueTypePresentation.badgeClassName}
            collapsedCount={8}
            moreLabel={(count) => t('table.moreValues', { count })}
          />
        </DetailFieldSet>
      )}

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
        <Button type="button" variant="outline" onClick={onClose} className="h-10 gap-2 px-4">
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {tablesT('close')}
        </Button>
      </DetailActionBar>
    </div>
  );
}
