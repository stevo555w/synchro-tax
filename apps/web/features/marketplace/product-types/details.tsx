'use client';

/**
 * Fiche overlay du référentiel global d'un type de produit.
 *
 * La gestion des associations d'attributs se fait dans la sous-vue dédiée du
 * formulaire d'édition; cette fiche présente l'identité et le lien d'accès.
 *
 * @remarks
 * Le composant est enregistré comme `Details` dans
 * `features/marketplace/overlay/registry.tsx`. Il reçoit le code via le
 * paramètre `id` de `ResourceDetailsProps`; aucune route de détail dédiée
 * n'est nécessaire.
 *
 * @see {@link ResourceDetailsProps}
 */

import {
  CheckmarkCircle02Icon,
  Delete01Icon,
  Edit01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { CopyButton } from '@/components/common/copy-button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Icon } from '@/components/common/icon';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { Link } from '@/i18n/navigation';
import {
  useDeleteProductType,
  useProductType,
  useUpdateProductType,
} from '@/features/marketplace/hooks';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

/**
 * Présente les propriétés du type et permet d'accéder à sa gestion d'attributs.
 *
 * @param props Contrat overlay : code stable dans `id` et fermeture via `onClose`.
 * @returns Fiche synthétique du type avec des actions de gestion.
 */
export function ProductTypeDetails({ id: code, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('marketplace.productTypes');
  const [isDisableDialogOpen, setDisableDialogOpen] = useState(false);
  const productTypeQuery = useProductType(code);
  const disableProductType = useDeleteProductType();
  const updateProductType = useUpdateProductType();

  if (productTypeQuery.isPending) {
    return (
      <div className="p-3 md:p-4">
        <LoadingState
          variant="centered"
          label={t('detail.loading')}
          description={t('detail.loadingDescription')}
        />
      </div>
    );
  }

  if (productTypeQuery.isError || !productTypeQuery.data) {
    return (
      <div className="p-3 md:p-4">
        <ErrorState
          error={productTypeQuery.error ?? new Error(t('detail.notFound'))}
          title={t('detail.notFound')}
          onRetry={() => void productTypeQuery.refetch()}
          isPending={productTypeQuery.isFetching}
          retryLabel={t('actions.retry')}
        />
      </div>
    );
  }

  const productType = productTypeQuery.data;
  const statusMutationPending = disableProductType.isPending || updateProductType.isPending;
  const attributesFormHref = overlayPath(adminPaths.marketplaceProductTypes, {
    mode: 'edit',
    id: productType.code,
    formView: 'attributes',
  });

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-4">
      <header className="flex min-w-0 items-start gap-3">
        <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
          <Icon name={productType.iconName ?? productType.code} size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-foreground truncate text-lg font-semibold">{productType.label}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <CopyButton
              value={productType.code}
              label={productType.code}
              variant="default"
              size="sm"
              className="h-7 max-w-full font-mono text-xs"
            />
            <Badge variant="outline">{t(`scopes.${productType.scope}`)}</Badge>
            <Badge
              variant={productType.isActive ? 'outline' : 'secondary'}
              className={
                productType.isActive
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : undefined
              }
            >
              {t(productType.isActive ? 'status.active' : 'status.inactive')}
            </Badge>
          </div>
        </div>
      </header>

      <DetailFieldSet title={t('detail.sections.identity')} className="border-0 p-0">
        <dl className="space-y-3">
          <DetailField label={t('detail.fields.name')} value={productType.label} />
          <DetailField label={t('detail.fields.code')} value={productType.code} mono />
          <DetailField label={t('detail.fields.scope')} value={t(`scopes.${productType.scope}`)} />
          <DetailField label={t('detail.fields.sortOrder')} value={String(productType.sortOrder)} />
          <DetailField
            label={t('detail.fields.attributes')}
            value={t('page.attributeCount', {
              count: productType.attributeDefinitionCount,
            })}
          />
          <DetailField
            label={t('detail.fields.status')}
            value={t(productType.isActive ? 'status.active' : 'status.inactive')}
          />
        </dl>
      </DetailFieldSet>

      <DetailActionBar>
        <Button
          type="button"
          variant="outline"
          render={<Link href={attributesFormHref} />}
          className="h-10 gap-2 px-4"
        >
          <HugeiconsIcon icon={Tag01Icon} className="size-4" aria-hidden="true" />
          {t('detail.manageAttributes')}
        </Button>
        {onEdit && (
          <Button
            type="button"
            variant="outline"
            onClick={() => onEdit()}
            className="h-10 gap-2 px-4"
          >
            <HugeiconsIcon icon={Edit01Icon} className="size-4" aria-hidden="true" />
            {t('actions.edit')}
          </Button>
        )}
        {productType.isActive ? (
          <Button
            type="button"
            variant="destructive"
            onClick={() => setDisableDialogOpen(true)}
            disabled={statusMutationPending}
            className="h-10 gap-2 px-4"
          >
            <HugeiconsIcon icon={Delete01Icon} className="size-4" aria-hidden="true" />
            {t('actions.disable')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              updateProductType.mutate({
                code: productType.code,
                body: { isActive: true },
              })
            }
            disabled={statusMutationPending}
            className="h-10 gap-2 px-4"
          >
            <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden="true" />
            {t('actions.enable')}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose} className="h-10 gap-2 px-4">
          {t('actions.close')}
        </Button>
      </DetailActionBar>
      {updateProductType.isError && (
        <p role="alert" className="text-destructive text-sm">
          {updateProductType.error.message}
        </p>
      )}
      <ConfirmDialog
        open={isDisableDialogOpen}
        onOpenChange={setDisableDialogOpen}
        onConfirm={() =>
          disableProductType.mutate(productType.code, {
            onSuccess: () => {
              setDisableDialogOpen(false);
              onClose();
            },
          })
        }
        isPending={disableProductType.isPending}
        title={t('typeConfirm.disableTitle')}
        description={t('typeConfirm.disableDescription', {
          name: productType.label,
        })}
        confirmLabel={t('actions.disable')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
      >
        {disableProductType.isError && (
          <p role="alert" className="text-destructive text-sm">
            {disableProductType.error.message}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
