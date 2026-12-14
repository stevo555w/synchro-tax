'use client';

/**
 * Rôle : afficher la fiche d’une langue de l’interface dans l’overlay.
 *
 * Fonctionnement :
 *   - recherche la langue par son code ISO;
 *   - présente le logo avec un avatar, puis le code, la direction
 *     d’écriture et la disponibilité en grille responsive;
 *   - permet l’édition et demande une confirmation avant suppression.
 *
 * Chargement et erreurs : la lecture possède ses propres états visuels et
 * la suppression échouée reste expliquée dans le dialogue de confirmation.
 *
 * Dépend de :
 *   - `next-intl` pour les traductions;
 *   - les hooks de lecture et de suppression des langues;
 *   - les composants communs `ConfirmDialog`, `ErrorState` et
 *     `LoadingState`.
 *
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useState } from 'react';
import { Delete02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { Can } from '@/components/common/permission-gate';
import { LoadingState } from '@/components/layout/loading-state';
import { ResolvedLogo } from '@/components/common/resolved-logo';
import { StatusBadge } from '@/components/common/status-badge';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { useDeleteLocale, useLocale } from '@/features/reference/hooks';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

/**
 * Détail autonome d’une langue prise en charge.
 *
 * @param props Code ISO, fermeture de l’overlay et callback d’édition.
 * @returns Chargement, erreur ou informations de la langue en grille responsive.
 */
export function LocalesDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.reference.locales');
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const query = useLocale(id);
  const remove = useDeleteLocale();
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

  const locale = query.data;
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
        <ImageLightbox src={locale.logoUrl} alt={locale.name} className="size-14 shrink-0">
          <ResolvedLogo
            src={locale.logoUrl}
            alt={locale.name}
            className="size-14"
            fallback={<span className="text-sm font-semibold">{locale.code.toUpperCase()}</span>}
          />
        </ImageLightbox>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{locale.name}</h2>
          <p className="text-muted-foreground mt-1 font-mono text-sm">{locale.code}</p>
        </div>
      </header>

      <DetailFieldSet title={t('overlayForm.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('table.code')} mono>
            {locale.code}
          </DetailField>
          <DetailField label={t('table.name')}>{locale.name}</DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('overlayForm.sections.configuration')}>
        <dl className="space-y-4">
          <DetailField label={t('table.direction')}>
            <Badge variant={locale.isRtl ? 'secondary' : 'outline'}>
              {locale.isRtl ? t('values.rtl') : t('values.ltr')}
            </Badge>
          </DetailField>
          <DetailField label={t('table.enabled')}>
            <StatusBadge status={locale.isEnabled ? 'active' : 'disabled'} />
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
          description={t('delete.description', { code: locale.code })}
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
