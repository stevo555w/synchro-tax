'use client';

/**
 * Rôle : afficher les informations d’un pays dans l’overlay de référentiel.
 *
 * Fonctionnement :
 *   - reçoit le code ISO alpha-2 et charge le pays avec `useCountry`;
 *   - charge les langues activées pour résoudre le libellé de la langue
 *     par défaut;
 *   - présente l’identité, la configuration et les appartenances en
 *     sections verticales et en une seule colonne;
 *   - fournit les actions de modification, d’activation immédiate et de
 *     suppression confirmée.
 *
 * États :
 *   - pendant le chargement, rend `LoadingState` propre à la fiche;
 *   - pour une réponse 403 ou 404, indique que le pays est indisponible;
 *   - pour toute autre erreur de lecture ou mutation, affiche une erreur
 *     explicite avec reprise de la lecture lorsque celle-ci a échoué.
 *
 * Cycle des actions :
 *   - `onEdit` bascule l’overlay en mode édition sans navigation de page;
 *   - le changement d’activation est envoyé immédiatement via
 *     `useUpdateCountry`;
 *   - la suppression reste dans le dialogue en cas d’échec et ferme
 *     l’overlay seulement après succès.
 *
 * Contrat :
 *   - `id` est la clé pays ISO alpha-2; la fiche effectue sa propre lecture
 *     et n’attend pas de données préchargées par la liste;
 *   - `onClose` ferme l’overlay; `onEdit` est absent hors de ce contexte.
 *
 * Traductions utilisées : `admin.reference.countries.detail`,
 * `form.fields`, `table`, `values`, `actions` et `delete`.
 *
 * Dépend de :
 *   - React et `next-intl`;
 *   - les icônes Hugeicons et les composants Avatar, Badge et Button;
 *   - `ConfirmDialog`, `ErrorState` et `LoadingState`;
 *   - les hooks de pays et de langues activées;
 *   - `isApiError` pour distinguer l’absence de droit ou de ressource.
 *
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useState } from 'react';
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { ResolvedLogo } from '@/components/common/resolved-logo';
import { Button } from '@workspace/ui/components/button';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { Can } from '@/components/common/permission-gate';
import { LoadingState } from '@/components/layout/loading-state';
import { getTextInitials, LocaleLabel, ReferenceLink } from '@/components/tables/factory';
import {
  useCountry,
  useDeleteCountry,
  useEnabledLocales,
  useUpdateCountry,
} from '@/features/reference/hooks';
import { isApiError } from '@/lib/api/errors';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Contrat local du détail pays, compatible avec les propriétés de l’overlay.
 */
export interface CountriesDetailsProps {
  /** Code ISO alpha-2 (PK). */
  id: string;
  /** Ferme l'overlay. */
  onClose: () => void;
  /** Bascule l'overlay en mode édition (`?view=` → `?edit=`). */
  onEdit?: () => void;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge et rend la fiche pays, avec actions métier propres à cette ressource.
 *
 * @param props Clé ISO alpha-2, fermeture et callback d’édition optionnel.
 * @returns État de chargement, erreur ou détail pays sur une colonne.
 */
export function CountriesDetails({ id, onClose, onEdit }: CountriesDetailsProps) {
  const t = useTranslations('admin.reference.countries');
  const tReference = useTranslations('navigation.sidebar.referenceResources');
  const displayLocale = useLocale();
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const countryQuery = useCountry(id);
  const locales = useEnabledLocales();
  const updateCountry = useUpdateCountry();
  const deleteCountry = useDeleteCountry();

  const [confirmDelete, setConfirmDelete] = useState(false);

  // ── Loading ───────────────────────────────────────────────────────
  if (countryQuery.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loadingCountry')}
        description={t('detail.loadingCountryDescription')}
      />
    );
  }

  // ── Erreur (404 / 403 / 500) ─────────────────────────────────────
  if (countryQuery.isError || !countryQuery.data) {
    const isUnavailable =
      countryQuery.isError &&
      isApiError(countryQuery.error) &&
      (countryQuery.error.status === 403 || countryQuery.error.status === 404);
    return (
      <ErrorState
        error={countryQuery.error ?? new Error(t('detail.loadError'))}
        title={isUnavailable ? t('detail.notFound') : t('detail.loadError')}
        onRetry={() => void countryQuery.refetch()}
        isPending={countryQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  const country = countryQuery.data;

  // ── Erreurs mutations ─────────────────────────────────────────────
  const mutationError = updateCountry.error ?? deleteCountry.error;

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {/* ── Erreur mutation ──────────────────────────────────────── */}
      {mutationError && !confirmDelete && (
        <ErrorState error={mutationError} retryable={false} variant="compact" />
      )}

      {/* ═══ Hero — avatar + noms ══════════════════════════════════ */}
      <div className="bg-muted/30 rounded-xs flex items-center gap-4 p-4">
        <ImageLightbox src={country.logoUrl} alt={country.nameFr} className="size-14 shrink-0">
          <ResolvedLogo
            src={country.logoUrl}
            alt={country.nameFr}
            className="size-14"
            fallback={
              <span className="text-xl font-semibold">{getTextInitials(country.nameFr, '—')}</span>
            }
          />
        </ImageLightbox>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{country.nameFr}</p>
          <p className="text-muted-foreground truncate text-sm">{country.nameEn}</p>
          <p className="text-muted-foreground mt-0.5 font-mono text-xs">
            {country.code} · {country.phonePrefix}
          </p>
        </div>
      </div>

      {/* ═══ Section Identité & Configuration ══════════════════════ */}
      <DetailFieldSet title={t('detail.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('form.fields.code')} value={country.code} mono />
          <DetailField label={t('form.fields.phonePrefix')} value={country.phonePrefix} mono />
          <DetailField label={t('form.fields.nameFr')} value={country.nameFr} />
          <DetailField label={t('form.fields.nameEn')} value={country.nameEn} />
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.configuration')}>
        <dl className="space-y-4">
          <DetailField
            label={t('form.fields.defaultCurrency')}
            value={
              <ReferenceLink
                href={overlayPath(adminPaths.referenceCurrencies, {
                  mode: 'view',
                  id: country.defaultCurrency,
                })}
                className="font-mono"
              >
                {country.defaultCurrency}
              </ReferenceLink>
            }
            mono
          />
          <DetailField
            label={t('form.fields.defaultLocale')}
            value={
              <ReferenceLink
                href={overlayPath(adminPaths.referenceLocales, {
                  mode: 'view',
                  id: country.defaultLocale,
                })}
              >
                <LocaleLabel
                  code={country.defaultLocale}
                  displayLocale={displayLocale}
                  locales={locales.data}
                />
              </ReferenceLink>
            }
          />
          <DetailField label={t('form.fields.timezone')} value={country.timezone} mono />
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.relatedResources')}>
        <div className="flex flex-wrap gap-2">
          <ReferenceLink href={adminPaths.referenceTaxAuthoritiesForCountry(country.code)}>
            {tReference('taxAuthorities.title')}
          </ReferenceLink>
          <ReferenceLink href={adminPaths.referenceIdentifierSchemesForCountry(country.code)}>
            {tReference('identifierSchemes.title')}
          </ReferenceLink>
        </div>
      </DetailFieldSet>

      {/* ═══ Section Appartenances ═════════════════════════════════ */}
      <DetailFieldSet title={t('detail.memberships')}>
        <div className="flex flex-wrap gap-2">
          <BooleanBadge
            enabled={country.isCemac}
            label={t('table.cemac')}
            enabledLabel={t('values.member')}
            disabledLabel={t('values.notMember')}
          />
          <BooleanBadge
            enabled={country.isOhada}
            label={t('table.ohada')}
            enabledLabel={t('values.member')}
            disabledLabel={t('values.notMember')}
          />
          <BooleanBadge
            enabled={country.isEnabled}
            label={t('table.enabled')}
            enabledLabel={t('values.enabled')}
            disabledLabel={t('values.disabled')}
          />
        </div>
      </DetailFieldSet>

      {/* ═══ Actions persistantes ═══════════════════════════════════ */}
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
            variant="outline"
            disabled={updateCountry.isPending}
            aria-busy={updateCountry.isPending || undefined}
            onClick={() => {
              updateCountry.reset();
              updateCountry.mutate({
                code: country.code,
                body: { isEnabled: !country.isEnabled },
              });
            }}
            className="h-10 gap-2"
          >
            {updateCountry.isPending ? (
              <Spinner size="sm" />
            ) : (
              <HugeiconsIcon
                icon={country.isEnabled ? CancelCircleIcon : CheckmarkCircle02Icon}
                className="size-4"
                aria-hidden
              />
            )}
            {country.isEnabled ? t('actions.disable') : t('actions.enable')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleteCountry.isPending}
            onClick={() => {
              deleteCountry.reset();
              setConfirmDelete(true);
            }}
            className="h-10 gap-2"
          >
            <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
            {t('actions.delete')}
          </Button>
        </DetailActionBar>

        {/* ═══ ConfirmDelete ═════════════════════════════════════════ */}
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          onConfirm={async () => {
            try {
              await deleteCountry.mutateAsync(country.code);
              setConfirmDelete(false);
              onClose();
            } catch {
              // L'erreur est rendue dans le dialog ouvert.
            }
          }}
          isPending={deleteCountry.isPending}
          title={t('delete.title')}
          description={t('delete.description', { code: country.code })}
          confirmLabel={t('actions.delete')}
          cancelLabel={t('actions.cancel')}
          variant="destructive"
        >
          {deleteCountry.isError && (
            <ErrorState error={deleteCountry.error} retryable={false} variant="compact" />
          )}
        </ConfirmDialog>
      </Can>
    </div>
  );
}

CountriesDetails.displayName = 'CountriesDetails';
