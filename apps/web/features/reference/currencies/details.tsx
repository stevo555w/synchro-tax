'use client';

/**
 * Rôle : afficher les détails d’une devise dans l’overlay des référentiels.
 *
 * Fonctionnement :
 *   - charge la devise à partir de son code ISO immuable;
 *   - présente identité et précision en grille responsive;
 *   - propose les actions de modification et de suppression confirmée.
 *
 * Chargement et erreurs : le composant possède son état de chargement,
 * permet de relancer une lecture échouée et conserve le dialogue ouvert si
 * la suppression est refusée par l’API.
 *
 * Dépend de :
 *   - `next-intl` pour les libellés localisés;
 *   - `@/features/reference/hooks` pour les lectures et mutations;
 *   - `@/components/common/confirm-dialog` et `ErrorState`;
 *   - `@/components/layout/route-loading-state`.
 *
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useState } from 'react';
import { Delete02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Can } from '@/components/common/permission-gate';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import { StatusBadge } from '@/components/common/status-badge';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { useCurrency, useDeleteCurrency } from '@/features/reference/hooks';
import { adminPaths } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

/**
 * Détail autonome d’une devise.
 *
 * @param props Code de la devise, fermeture de l’overlay et édition facultative.
 * @returns État de chargement, erreur ou fiche de devise en grille responsive.
 */
export function CurrenciesDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.reference.currencies');
  const tOverlay = useTranslations('admin.reference.overlay');
  const tRelated = useTranslations('admin.reference.currencies.detail');
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const query = useCurrency(id);
  const remove = useDeleteCurrency();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);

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
        error={query.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const currency = query.data;
  const handleDelete = async () => {
    setDeleteError(null);
    try {
      await remove.mutateAsync(id);
      setConfirmDelete(false);
      onClose();
    } catch (error) {
      setDeleteError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      <header className="bg-muted/30 rounded-xs flex items-center gap-4 p-4">
        <h2 className="text-lg font-semibold">{currency.name}</h2>
        <p className="text-muted-foreground mt-1 font-mono text-sm">{currency.code}</p>
      </header>

      <DetailFieldSet title={tOverlay('details.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('table.code')} mono>
            {currency.code}
          </DetailField>
          <DetailField label={t('table.name')}>{currency.name}</DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={tOverlay('details.sections.configuration')}>
        <dl className="space-y-4">
          <DetailField label={t('table.minorUnit')}>{currency.minorUnit}</DetailField>
          <DetailField label={t('table.enabled')}>
            <StatusBadge status={currency.isEnabled ? 'active' : 'disabled'} />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={tRelated('relatedResources')}>
        <div className="flex flex-wrap gap-2">
          <ReferenceLink href={adminPaths.referenceExchangeRatesForCurrency(currency.code, 'base')}>
            {tRelated('baseExchangeRates')}
          </ReferenceLink>
          <ReferenceLink
            href={adminPaths.referenceExchangeRatesForCurrency(currency.code, 'quote')}
          >
            {tRelated('quoteExchangeRates')}
          </ReferenceLink>
        </div>
      </DetailFieldSet>

      <Can session={permissionSession} permission={PERMISSION.PLATFORM_MANAGE_REFERENCES}>
        <DetailActionBar>
          {onEdit && (
            <Button type="button" onClick={() => onEdit()} className="h-10 gap-2">
              <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
              {t('actions.edit')}
            </Button>
          )}
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => {
              setDeleteError(null);
              setConfirmDelete(true);
            }}
            className="h-10 gap-2"
          >
            <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
            {t('actions.delete')}
          </Button>
        </DetailActionBar>

        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          onConfirm={handleDelete}
          isPending={remove.isPending}
          title={t('delete.title')}
          description={t('delete.description', { code: currency.code })}
          confirmLabel={t('actions.delete')}
          cancelLabel={t('actions.cancel')}
          variant="destructive"
        >
          {deleteError && <ErrorState error={deleteError} retryable={false} variant="compact" />}
        </ConfirmDialog>
      </Can>
    </div>
  );
}
