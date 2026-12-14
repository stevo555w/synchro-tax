'use client';

/**
 * @description **Fiche de détail d’une permission** affichée dans
 * l’overlay Access. Le code est l’identifiant stable de la ressource et
 * sert directement à relire l’enregistrement.
 *
 * **Lecture et affichage** — `usePermission(id)` recharge le code, la
 * portée et la description depuis le backend. Les portées sont présentées
 * par badge et la description conserve les retours à la ligne.
 *
 * **Actions** — `onEdit` ouvre le formulaire dédié, qui ne modifie que la
 * description. La suppression passe par une confirmation; si la permission
 * est encore associée à un rôle, le conflit API reste visible dans le
 * dialogue et l’overlay ne se ferme qu’après une suppression réussie.
 *
 * **États** — la fiche distingue le chargement, les erreurs de lecture
 * récupérables, les réponses 403/404 (ressource indisponible), l’erreur de
 * suppression hors dialogue et l’erreur de suppression dans le dialogue.
 * Le bouton de reprise relance uniquement la lecture; une erreur métier
 * n’est jamais convertie en succès.
 *
 * **Contrat** — `id` est un code `domaine.verbe` (et non un UUID).
 * Le code et `scopeKind` sont immuables après création. La convention
 * `platform.*` est validée par l’API; l’autorisation serveur reste la
 * source de vérité pour toutes les actions.
 *
 * **Traductions** — `admin.accessControl.resources.permissions.detail`,
 * `admin.accessControl.resources.permissions.actions` et
 * `admin.accessControl.tables.permissions.values`.
 *
 * **Dépend de** :
 *   - React (`useState`) et `next-intl` (`useTranslations`);
 *   - Hugeicons (`Shield01Icon`, `Building03Icon`, `PencilEdit01Icon`,
 *     `Delete02Icon`);
 *   - `Badge`, `Button`, `ConfirmDialog`, `ErrorState` et
 *     `LoadingState`;
 *   - `ResourceDetailsProps` et les hooks `usePermission` /
 *     `useDeletePermission`;
 *   - `isApiError` pour différencier une ressource indisponible d’une
 *     erreur de service.
 *
 * **Utilisé par** : `features/access/overlay/registry.tsx` en mode `view`.
 */

import { useState } from 'react';
import {
  Building03Icon,
  Delete02Icon,
  Key01Icon,
  PencilEdit01Icon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { useDeletePermission, usePermission } from '@/features/access/hooks';
import { isApiError } from '@/lib/api/errors';

/**
 * Rend la fiche actuelle d’une permission et ses actions de gestion.
 *
 * @param props Code de permission, fermeture de l’overlay et callback
 *   facultatif vers le formulaire d’édition.
 * @returns État de chargement, erreur récupérable ou fiche en lecture seule
 *   avec les actions correspondant au cycle de vie de la permission.
 */
export function PermissionsDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.accessControl.resources.permissions.detail');
  const tScope = useTranslations('admin.accessControl.tables.permissions.values');
  const tActions = useTranslations('admin.accessControl.resources.permissions.actions');
  const query = usePermission(id);
  const deletePermission = useDeletePermission();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (query.isPending) {
    return (
      <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
    );
  }

  if (query.isError || !query.data) {
    const isUnavailable =
      query.isError &&
      isApiError(query.error) &&
      (query.error.status === 403 || query.error.status === 404);

    return (
      <ErrorState
        error={query.error ?? new Error(t('loadError'))}
        title={isUnavailable ? t('notFound') : t('loadError')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={tActions('retry')}
      />
    );
  }

  const permission = query.data;
  const isPlatformPermission = permission.scopeKind === 'platform';
  const scopeIcon = isPlatformPermission ? Shield01Icon : Building03Icon;

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      <header className="flex min-w-0 items-center gap-3 rounded-md border p-4">
        <span className="bg-primary/10 flex size-12 shrink-0 items-center justify-center rounded-full">
          <HugeiconsIcon icon={Key01Icon} className="text-primary size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word font-mono text-base font-semibold">{permission.code}</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge variant={isPlatformPermission ? 'default' : 'secondary'} className="gap-1.5">
              <HugeiconsIcon icon={scopeIcon} className="size-3 shrink-0" aria-hidden />
              {tScope(permission.scopeKind)}
            </Badge>
          </div>
        </div>
      </header>

      <DetailFieldSet title={t('identity')}>
        <dl className="space-y-4">
          <DetailField label={t('code')} value={permission.code} mono />
          <DetailField label={t('scopeKind')} value={tScope(permission.scopeKind)} />
          <DetailField label={t('description')} value={permission.description} />
        </dl>
      </DetailFieldSet>

      {deletePermission.isError && !confirmDelete && (
        <ErrorState error={deletePermission.error} retryable={false} variant="compact" />
      )}

      <DetailActionBar>
        {onEdit && (
          <Button type="button" onClick={() => onEdit()} className="h-10 gap-2">
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
            {tActions('edit')}
          </Button>
        )}
        <Button
          type="button"
          variant="destructive"
          className="h-10 gap-2"
          disabled={deletePermission.isPending}
          onClick={() => {
            deletePermission.reset();
            setConfirmDelete(true);
          }}
        >
          <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
          {tActions('delete')}
        </Button>
      </DetailActionBar>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={() =>
          deletePermission.mutate(id, {
            onSuccess: () => {
              setConfirmDelete(false);
              onClose();
            },
          })
        }
        isPending={deletePermission.isPending}
        title={t('deleteTitle')}
        description={t('deleteDescription', { code: permission.code })}
        confirmLabel={tActions('delete')}
        cancelLabel={tActions('cancel')}
        variant="destructive"
      >
        {deletePermission.isError && (
          <ErrorState error={deletePermission.error} retryable={false} variant="compact" />
        )}
      </ConfirmDialog>
    </div>
  );
}
