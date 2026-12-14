'use client';

/**
 * Rôle : afficher la fiche d’une administration fiscale.
 *
 * Fonctionnement :
 *   - charge l’administration par UUID et recherche le pays associé;
 *   - localise le nom du pays tout en conservant son indicatif et son drapeau;
 *   - présente l’identité, les coordonnées et les centres fiscaux rattachés;
 *   - expose un aperçu paginé des centres avec un accès à leur liste complète;
 *   - permet l’édition et une suppression explicitement confirmée.
 *
 * Chargement et erreurs : l’administration possède des états de chargement
 * et de reprise dédiés. Si le pays lié ne peut être chargé, son code reste
 * affiché plutôt qu’une valeur vide.
 *
 * Dépend de :
 *   - `next-intl`, les hooks des administrations et pays;
 *   - les composants communs de chargement, erreur et confirmation;
 *   - les utilitaires de nom localisé et de drapeau.
 *
 * Utilisé par : `features/reference/overlay/registry.tsx`.
 */

import { useState } from 'react';
import { Building03Icon, Delete02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import type { Locale } from '@/i18n/routing';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { Can } from '@/components/common/permission-gate';
import { LoadingState } from '@/components/layout/loading-state';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { ReferenceLink } from '@/components/tables/factory';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import {
  useCountry,
  useDeleteTaxAuthority,
  useTaxAuthority,
  useTaxCentresByAuthority,
} from '@/features/reference/hooks';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { useAuth } from '@/providers/auth-provider';

/**
 * Détail autonome d’une administration fiscale.
 *
 * @param props UUID de l’administration, fermeture et édition facultative.
 * @returns Chargement, erreur ou fiche de l’administration en grille responsive.
 */
export function TaxAuthoritiesDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.reference.taxAuthorities');
  const tOverlay = useTranslations('admin.reference.overlay');
  const tRelated = useTranslations('navigation.sidebar.referenceResources.taxCentres');
  const tCentres = useTranslations('admin.reference.taxCentres');
  const locale = useLocale() as Locale;
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;
  const query = useTaxAuthority(id);
  const remove = useDeleteTaxAuthority();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);
  const authority = query.data;
  const countryQuery = useCountry(authority?.countryCode ?? '', {
    enabled: Boolean(authority?.countryCode),
  });
  const centresQuery = useTaxCentresByAuthority(
    authority?.id ?? '',
    { limit: 5 },
    { enabled: Boolean(authority?.id) },
  );

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !authority) {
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

  const countryName = countryQuery.data
    ? getLocalizedCountryName(
        authority.countryCode,
        locale,
        locale.startsWith('fr') ? countryQuery.data.nameFr : countryQuery.data.nameEn,
      )
    : authority.countryCode;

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
      <header className="bg-muted/30 rounded-xs flex min-w-0 items-center gap-4 p-4">
        <ImageLightbox
          src={authority.logoUrl}
          alt={authority.name}
          className="h-14 max-w-48 shrink-0"
          whiteBackground
        >
          <TaxAuthorityLogo
            src={authority.logoUrl}
            alt={authority.name}
            className="h-16 max-w-56"
            layout="intrinsic"
            fallback={
              <span className="text-sm font-semibold">
                {authority.code.slice(0, 2).toUpperCase()}
              </span>
            }
          />
        </ImageLightbox>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{authority.name}</h2>
          <p className="text-muted-foreground mt-1 font-mono text-sm">{authority.code}</p>
        </div>
      </header>

      <DetailFieldSet title={t('overlayForm.sections.identity')}>
        <dl className="space-y-4">
          <DetailField label={t('table.country')}>
            <ReferenceLink
              href={overlayPath(adminPaths.referenceCountries, {
                mode: 'view',
                id: authority.countryCode,
              })}
            >
              <span className="inline-flex items-center gap-2">
                <CountryLogo logoUrl={countryQuery.data?.logoUrl} className="size-6" />
                {countryName}
              </span>
            </ReferenceLink>
          </DetailField>
          <DetailField label={t('table.code')} mono>
            {authority.code}
          </DetailField>
          <DetailField label={t('table.authority')}>{authority.name}</DetailField>
          <DetailField label={t('table.kind')}>
            <Badge
              variant={
                authority.kind === 'tax'
                  ? 'default'
                  : authority.kind === 'other'
                    ? 'outline'
                    : 'secondary'
              }
            >
              {t(`kinds.${authority.kind}`)}
            </Badge>
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={tOverlay('details.sections.contact')}>
        <dl className="space-y-4">
          <DetailField label={t('form.websiteUrl')} breakAll>
            {authority.websiteUrl ? (
              <a
                href={authority.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline-offset-4 hover:underline"
              >
                {authority.websiteUrl}
              </a>
            ) : (
              <span className="text-muted-foreground">{t('table.noWebsite')}</span>
            )}
          </DetailField>
          <DetailField label={t('table.createdAt')}>
            <DateDisplay value={authority.createdAt} variant="long" locale={locale} />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={tRelated('title')}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm">{tRelated('description')}</p>
            <ReferenceLink href={adminPaths.referenceTaxCentresForAuthority(authority.id)}>
              {t('actions.viewCentres')}
            </ReferenceLink>
          </div>

          {centresQuery.isPending ? (
            <p className="text-muted-foreground text-sm">{tCentres('page.loading')}</p>
          ) : centresQuery.isError ? (
            <ErrorState
              error={centresQuery.error}
              onRetry={() => void centresQuery.refetch()}
              isPending={centresQuery.isFetching}
              retryLabel={t('actions.retry')}
              variant="compact"
              className="max-w-none"
            />
          ) : centresQuery.data.items.length === 0 ? (
            <div className="border-border/70 bg-muted/20 flex items-start gap-3 rounded-lg border p-4">
              <span className="bg-background text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-full">
                <HugeiconsIcon icon={Building03Icon} className="size-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{tCentres('sidebar.centresEmpty')}</p>
                <p className="text-muted-foreground mt-1 text-sm">{tRelated('description')}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs">
                {tCentres('page.resultCount', { count: centresQuery.data.items.length })}
              </p>
              <div className="border-border/70 overflow-x-auto rounded-lg border">
                <table className="min-w-xl w-full text-sm">
                  <caption className="sr-only">{tRelated('title')}</caption>
                  <thead className="bg-muted/50 text-muted-foreground text-start text-xs uppercase tracking-wide">
                    <tr>
                      <th scope="col" className="px-3 py-2.5 font-medium">
                        {tCentres('table.name')}
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-medium">
                        {tCentres('table.code')}
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-medium">
                        {tCentres('table.category')}
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-medium">
                        {tCentres('table.city')}
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-medium">
                        {tCentres('table.status')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-border/70 divide-y">
                    {centresQuery.data.items.map((centre) => (
                      <tr key={centre.id}>
                        <td className="px-3 py-2.5 font-medium">{centre.name}</td>
                        <td className="px-3 py-2.5 font-mono text-xs">{centre.code}</td>
                        <td className="text-muted-foreground px-3 py-2.5">
                          {centre.category ?? tCentres('table.notProvided')}
                        </td>
                        <td className="text-muted-foreground px-3 py-2.5">
                          {centre.city ?? tCentres('table.notProvided')}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={centre.isActive ? 'default' : 'secondary'}>
                            {tCentres(centre.isActive ? 'values.active' : 'values.inactive')}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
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
          description={t('delete.description', { name: authority.name })}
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
