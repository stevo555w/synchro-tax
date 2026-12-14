'use client';

/**
 * Rôle : afficher les détails d’un centre fiscal dans l’overlay.
 *
 * Fonctionnement :
 *   - charge le centre par UUID et l’administration fiscale de rattachement;
 *   - présente identité, juridiction, catégorie, ville et état d’activité
 *     en grille responsive;
 *   - propose l’édition et la suppression après confirmation.
 *
 * Chargement et erreurs : le chargement du centre est dédié à cette
 * ressource. Une erreur sur l’administration liée est affichée dans sa
 * propre ligne et peut être relancée sans masquer le centre.
 *
 * Dépend de :
 *   - `next-intl` et les hooks de centres et d’administrations fiscales;
 *   - `LoadingState`, `ErrorState` et `ConfirmDialog`;
 *   - le contrat de props des détails d’overlay.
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
import { ImageLightbox } from '@/components/common/image-lightbox';
import { Can } from '@/components/common/permission-gate';
import { LoadingState } from '@/components/layout/loading-state';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { getTextInitials, ReferenceLink } from '@/components/tables/factory';
import { StatusBadge } from '@/components/common/status-badge';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { useDeleteTaxCentre, useTaxAuthority, useTaxCentre } from '@/features/reference/hooks';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

/**
 * Détail autonome d’un centre fiscal.
 *
 * @param props UUID du centre, fermeture et callback d’édition facultatif.
 * @returns Chargement, erreur ou fiche de centre fiscal en grille responsive.
 */
export function TaxCentresDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.reference.taxCentres');
  const tOverlay = useTranslations('admin.reference.overlay');
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const query = useTaxCentre(id);
  const remove = useDeleteTaxCentre();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  const centre = query.data;
  const authorityQuery = useTaxAuthority(centre?.authorityId ?? '', {
    enabled: Boolean(centre?.authorityId),
  });

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !centre) {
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
      <header className="bg-muted/30 flex min-w-0 items-center gap-3 rounded-xl border p-4">
        <ImageLightbox
          src={authorityQuery.data?.logoUrl}
          alt={authorityQuery.data?.name ?? centre.name}
          className="h-14 max-w-48 shrink-0"
          whiteBackground
        >
          <TaxAuthorityLogo
            src={authorityQuery.data?.logoUrl}
            alt={authorityQuery.data?.name ?? centre.name}
            className="h-14 max-w-48"
            layout="intrinsic"
            fallback={
              <span className="text-sm font-semibold">
                {getTextInitials(authorityQuery.data?.name ?? '', '—')}
              </span>
            }
          />
        </ImageLightbox>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{centre.name}</h2>
          <p className="text-muted-foreground mt-1 font-mono text-sm">{centre.code}</p>
        </div>
      </header>

      <DetailFieldSet title={tOverlay('details.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('table.code')} mono>
            {centre.code}
          </DetailField>
          <DetailField label={t('table.name')}>{centre.name}</DetailField>
          <DetailField label={t('table.authority')}>
            {authorityQuery.isPending ? (
              tOverlay('details.loading')
            ) : authorityQuery.isError ? (
              <ErrorState
                error={authorityQuery.error}
                onRetry={() => void authorityQuery.refetch()}
                isPending={authorityQuery.isFetching}
                retryLabel={t('actions.retry')}
                variant="compact"
              />
            ) : authorityQuery.data ? (
              <ReferenceLink
                href={overlayPath(adminPaths.referenceTaxAuthorities, {
                  mode: 'view',
                  id: centre.authorityId,
                })}
              >
                {authorityQuery.data.name}
              </ReferenceLink>
            ) : (
              t('table.notProvided')
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={tOverlay('details.sections.location')}>
        <dl className="space-y-4">
          <DetailField label={t('table.category')}>{centre.category}</DetailField>
          <DetailField label={t('table.city')}>{centre.city}</DetailField>
          <DetailField label={t('table.status')}>
            <StatusBadge status={centre.isActive ? 'active' : 'inactive'} />
          </DetailField>
        </dl>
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
          description={t('delete.description', { name: centre.name })}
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
