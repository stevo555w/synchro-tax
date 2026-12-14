'use client';

/**
 * Rôle : **Fiche détaillée d'un schéma d'identifiant** (`identifier_schemes`
 * — NIU, RCCM, CNI, sécurité sociale, autres) — overlay admin.
 *
 * **Structure (v2)** — 3 sections alignées sur le langage visuel de la
 * table (`columns.tsx`) :
 *
 *   1. **Header enrichi** — avatar coloré (icône `kind` dans une pastille
 *      `bg-primary/10`), titre `label`, sous-titre `code` monospace,
 *      badges `kind` + `isEnabled` inline.
 *   2. **Section Identité** — `code` (chip mono), `label`, `kind` (badge
 *      avec icône + variant), `countryCode` (image pays + nom localisé
 *      + code monospace, lien vers la fiche pays).
 *   3. **Section Validation** — `formatRegex` (chip mono), `formatConfirmed`
 *      (badge avec icône `CheckmarkCircle02Icon`/`InformationCircleIcon`),
 *      `exampleValue` (chip mono).
 *   4. **Section État** — `isEnabled` via `<StatusBadge>`.
 *   5. **Actions** — Modifier (ouvre le formulaire complet), Supprimer
 *      (ConfirmDialog → DELETE).
 *
 * ⚠️ **Icônes / variants `kind`** — dupliqués localement (mêmes valeurs
 *    que `columns.tsx`). La duplication évite un couplage import entre
 *    `details.tsx` et `columns.tsx` (le second n'exporte pas les
 *    constantes — préférable de garder la fiche auto-suffisante).
 *
 * ⚠️ **`CountryDisplay`** — reprend la logique de `CountryCodeDisplay`
 *    de `columns.tsx` (logo `country.logoUrl` si présent, sinon icône
 *    neutre + nom résolu via `Intl.DisplayNames` + code mono).
 *    Le nom est résolu via `countryQuery.data` (fetch dédié au country
 *    pour ne pas bloquer sur `useEnabledCountries`).
 *
 * ⚠️ **`countryCode = null`** — schémas globaux (IBAN, ISO 13616…).
 *    Affiche un globe + `t('overlayForm.globalScope')` — pas de lien.
 *
 * ⚠️ **Permission** — `<Can permission={PLATFORM_MANAGE_REFERENCES}>`
 *    protège la barre d'actions (édition / suppression). La lecture
 *    de la fiche reste publique aux admins plateforme (vérifiée en
 *    amont par le layout).
 *
 * ⚠️ **Delete flow** — la confirmation passe par `<ConfirmDialog>`,
 *    qui capture l'erreur et l'affiche inline (`deleteError`) au lieu
 *    de fermer. Sur succès, `onClose()` est appelé pour fermer
 *    l'overlay.
 *
 * Dépend de :
 *   - `react` (`useState`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `CodeIcon`, `Delete02Icon`, `FileValidationIcon`,
 *     `FingerprintScanIcon`, `Globe02Icon`, `IdentityCardIcon`,
 *     `InformationCircleIcon`, `PencilEdit01Icon`,
 *     `ReceiptTextIcon`, `Shield01Icon`, `Store01Icon`, `UserIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@/components/common/confirm-dialog` (`ConfirmDialog`)
 *   - `@/components/common/detail-action-bar` (`DetailActionBar`)
 *   - `@/components/common/detail-field` (`DetailField`)
 *   - `@/components/common/detail-fieldset` (`DetailFieldSet`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/common/permission-gate` (`Can`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@/components/common/unavailable-value` (`UnavailableValue`)
 *   - `@/components/layout/resource-overlay` (`ResourceDetailsProps`)
 *   - `@/components/layout/route-loading-state`
 *     (`LoadingState`)
 *   - `@/components/tables/factory` (`ReferenceLink`)
 *   - `@/features/reference/hooks`
 *     (`useCountry`, `useDeleteIdentifierScheme`,
 *      `useIdentifierScheme`)
 *   - `@/i18n/routing` (`Locale` — implicite via `useLocale`)
 *   - `@/lib/constants/permissions` (`PERMISSION`)
 *   - `@/lib/constants/routes` (`adminPaths`, `overlayPath`)
 *   - `@/lib/utils/country` (`getLocalizedCountryName`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *
 * Utilisé par :
 *   - `features/reference/overlay/registry.tsx`
 *
 * ════════════════════════════════════════════════════════════════════════
 * Clés i18n utilisées (namespace `admin.reference.identifierSchemes`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   detail.{loading, loadingDescription, notFound, loadError}
 *   actions.{retry, edit, delete, cancel}
 *   table.{scheme, code, country, kind, formatRegex, formatConfirmed,
 *          enabled, exampleValue}
 *   values.{confirmed, unconfirmed}
 *   kinds.{tax_id, company_registry, national_id, social_security, other}
 *   overlayForm.{globalScope, sections.identity, sections.validation}
 *   delete.{title, description}
 */

import { useState } from 'react';
import {
  Building03Icon,
  CheckmarkCircle02Icon,
  CodeIcon,
  Delete02Icon,
  FileValidationIcon,
  FingerprintScanIcon,
  Globe02Icon,
  IdentityCardIcon,
  InformationCircleIcon,
  PencilEdit01Icon,
  ReceiptTextIcon,
  Shield01Icon,
  Store01Icon,
  UserIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { Can } from '@/components/common/permission-gate';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import {
  useCountry,
  useDeleteIdentifierScheme,
  useIdentifierScheme,
} from '@/features/reference/hooks';
import { PERMISSION } from '@/lib/constants/permissions';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { useAuth } from '@/providers/auth-provider';

import type { IdentifierSchemeRow } from './table/types';

// ════════════════════════════════════════════════════════════════════════════
// MÉTADONNÉES `kind` — dupliquées depuis columns.tsx (auto-suffisance)
// ════════════════════════════════════════════════════════════════════════════

type IdentifierSchemeKind = IdentifierSchemeRow['kind'];

/** Icône affichée pour chaque `kind`. */
const KIND_ICONS: Record<IdentifierSchemeKind, IconSvgElement> = {
  tax_id: ReceiptTextIcon,
  company_registry: Store01Icon,
  national_id: UserIcon,
  social_security: Shield01Icon,
  other: InformationCircleIcon,
};

/** Variant `Badge` pour chaque `kind` (visuel aligné avec columns.tsx). */
const KIND_VARIANTS: Record<IdentifierSchemeKind, 'default' | 'secondary' | 'outline'> = {
  tax_id: 'default',
  company_registry: 'secondary',
  national_id: 'secondary',
  social_security: 'secondary',
  other: 'outline',
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Détail autonome d'un schéma d'identifiant.
 *
 * @param props Code du schéma, fermeture de l'overlay et édition facultative.
 * @returns Chargement, erreur ou fiche du schéma.
 */
export function IdentifierSchemesDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.reference.identifierSchemes');
  const tTables = useTranslations('tables');
  const locale = useLocale();
  const { session } = useAuth();
  const permissionSession = session ? { permissions: session.platformPermissions } : null;

  const query = useIdentifierScheme(id);
  const remove = useDeleteIdentifierScheme();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<Error | null>(null);

  const scheme = query.data;
  const countryQuery = useCountry(scheme?.countryCode ?? '', {
    enabled: Boolean(scheme?.countryCode),
  });

  // ── Loading ────────────────────────────────────────────────────────
  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  // ── Error ──────────────────────────────────────────────────────────
  if (query.isError || !scheme) {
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

  // ── Pays résolu (nom localisé + fallback) ──────────────────────────
  const countryName = scheme.countryCode
    ? countryQuery.data
      ? getLocalizedCountryName(
          scheme.countryCode,
          locale,
          locale.startsWith('fr') ? countryQuery.data.nameFr : countryQuery.data.nameEn,
        )
      : getLocalizedCountryName(scheme.countryCode, locale, scheme.countryCode)
    : null;

  // ── Delete flow ────────────────────────────────────────────────────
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

  const kindIcon = KIND_ICONS[scheme.kind];
  const kindVariant = KIND_VARIANTS[scheme.kind];
  const kindLabel = t(`kinds.${scheme.kind}`);

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {/* ═══ Header enrichi ═══════════════════════════════════════════ */}
      <header className="flex min-w-0 items-start gap-4">
        <ImageLightbox
          src={scheme.logoUrl ?? scheme.authority?.logoUrl}
          alt={scheme.label}
          className="h-14 max-w-48 shrink-0"
          whiteBackground
        >
          <TaxAuthorityLogo
            src={scheme.logoUrl ?? scheme.authority?.logoUrl}
            alt={scheme.label}
            className="h-14 max-w-48"
            layout="intrinsic"
            fallback={<HugeiconsIcon icon={kindIcon} className="size-6" aria-hidden />}
          />
        </ImageLightbox>

        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="wrap-break-word text-lg font-semibold tracking-tight">{scheme.label}</h2>
          <code className="text-muted-foreground block font-mono text-xs">{scheme.code}</code>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Badge variant={kindVariant} className="gap-1.5">
              <HugeiconsIcon icon={kindIcon} className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{kindLabel}</span>
            </Badge>
            <StatusBadge status={scheme.isEnabled ? 'active' : 'disabled'} />
            {scheme.formatConfirmed && (
              <Badge variant="default" className="gap-1.5">
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  className="size-3 shrink-0"
                  aria-hidden
                />
                <span className="truncate">{t('values.confirmed')}</span>
              </Badge>
            )}
          </div>
        </div>
      </header>

      {/* ═══ Section Identité ═════════════════════════════════════════ */}
      <DetailFieldSet title={t('overlayForm.sections.identity')}>
        <dl className="space-y-4">
          <DetailItem
            label={t('table.code')}
            icon={FingerprintScanIcon}
            value={
              <code className="text-foreground break-all font-mono text-sm" title={scheme.code}>
                {scheme.code}
              </code>
            }
          />

          <DetailItem
            label={t('table.scheme')}
            icon={IdentityCardIcon}
            value={<span className="text-sm">{scheme.label}</span>}
          />

          <DetailItem
            label={t('table.kind')}
            icon={kindIcon}
            value={
              <Badge variant={kindVariant} className="gap-1.5">
                <HugeiconsIcon icon={kindIcon} className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{kindLabel}</span>
              </Badge>
            }
          />

          <DetailItem
            label={t('table.country')}
            icon={Globe02Icon}
            value={
              scheme.countryCode ? (
                <ReferenceLink
                  href={overlayPath(adminPaths.referenceCountries, {
                    mode: 'view',
                    id: scheme.countryCode,
                  })}
                  className="inline-flex"
                >
                  <CountryDisplay
                    code={scheme.countryCode}
                    resolvedName={countryName ?? scheme.countryCode}
                    logoUrl={countryQuery.data?.logoUrl ?? null}
                  />
                </ReferenceLink>
              ) : (
                <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
                  <HugeiconsIcon icon={Globe02Icon} className="size-4 shrink-0" aria-hidden />
                  <span>{t('overlayForm.globalScope')}</span>
                </span>
              )
            }
          />

          <DetailItem
            label={t('table.authority')}
            icon={Building03Icon}
            value={
              scheme.authority ? (
                <ReferenceLink
                  href={overlayPath(adminPaths.referenceTaxAuthorities, {
                    mode: 'view',
                    id: scheme.authority.id,
                  })}
                  className="inline-flex max-w-full items-center gap-2"
                >
                  <TaxAuthorityLogo
                    src={scheme.authority.logoUrl}
                    alt={scheme.authority.name}
                    className="h-8 max-w-28"
                    layout="intrinsic"
                    fallback={
                      <span className="text-xs font-semibold">
                        {scheme.authority.code.slice(0, 2).toUpperCase()}
                      </span>
                    }
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {scheme.authority.name}
                    </span>
                    <code className="text-muted-foreground block font-mono text-xs">
                      {scheme.authority.code}
                    </code>
                  </span>
                </ReferenceLink>
              ) : (
                <UnavailableValue label={tTables('notProvided')} className="text-xs" />
              )
            }
          />
        </dl>
      </DetailFieldSet>

      {/* ═══ Section Validation ═══════════════════════════════════════ */}
      <DetailFieldSet title={t('overlayForm.sections.validation')}>
        <dl className="space-y-4">
          <DetailItem
            label={t('table.formatRegex')}
            icon={CodeIcon}
            value={
              scheme.formatRegex ? (
                <code
                  className="text-foreground break-all font-mono text-xs"
                  title={scheme.formatRegex}
                >
                  {scheme.formatRegex}
                </code>
              ) : (
                <UnavailableValue label={tTables('notProvided')} className="text-xs" />
              )
            }
          />

          <DetailItem
            label={t('table.formatConfirmed')}
            icon={FileValidationIcon}
            value={<FormatConfirmedBadge confirmed={scheme.formatConfirmed} t={t} />}
          />

          <DetailItem
            label={t('table.exampleValue')}
            icon={InformationCircleIcon}
            value={
              scheme.exampleValue ? (
                <code className="text-foreground break-all font-mono text-xs">
                  {scheme.exampleValue}
                </code>
              ) : (
                <UnavailableValue label={tTables('notProvided')} className="text-xs" />
              )
            }
          />

          <DetailItem
            label={t('table.enabled')}
            icon={Shield01Icon}
            value={<StatusBadge status={scheme.isEnabled ? 'active' : 'disabled'} />}
          />
        </dl>
      </DetailFieldSet>

      {/* ═══ Actions ══════════════════════════════════════════════════ */}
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
          description={t('delete.description', { code: scheme.code })}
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

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANTS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Item de détail — libellé (icône + texte) + valeur.
 *
 * Aligne libellé et valeur verticalement, avec icône optionnelle à
 * gauche du libellé pour un balayage visuel rapide.
 */
function DetailItem({
  label,
  icon,
  value,
}: {
  label: string;
  icon?: IconSvgElement;
  value: React.ReactNode;
}) {
  return (
    <DetailField
      label={
        <span className="flex min-w-0 items-center gap-1.5">
          {icon && <HugeiconsIcon icon={icon} className="size-3.5 shrink-0" aria-hidden />}
          <span className="min-w-0">{label}</span>
        </span>
      }
    >
      {value}
    </DetailField>
  );
}

/**
 * Badge de statut `formatConfirmed` — icône + label cohérents avec
 * la colonne `columns.tsx`.
 *
 * - Confirmé     → badge `default` + `CheckmarkCircle02Icon`.
 * - Non confirmé → badge `outline` + `InformationCircleIcon`.
 */
function FormatConfirmedBadge({
  confirmed,
  t,
}: {
  confirmed: boolean;
  t: (key: 'values.confirmed' | 'values.unconfirmed') => string;
}) {
  return (
    <Badge variant={confirmed ? 'default' : 'outline'} className="gap-1.5">
      <HugeiconsIcon
        icon={confirmed ? CheckmarkCircle02Icon : InformationCircleIcon}
        className="size-3 shrink-0"
        aria-hidden
      />
      <span className="truncate">
        {confirmed ? t('values.confirmed') : t('values.unconfirmed')}
      </span>
    </Badge>
  );
}

/**
 * Affichage du pays — logo (si présent) ou icône neutre + nom résolu +
 * code monospace.
 *
 * **Structure** :
 *   ```
 *   [logo / globe]  Cameroun
 *                cm
 *   ```
 *
 * Cohérent avec `CountryCodeDisplay` de `columns.tsx`, mais en version
 * plus compacte pour la fiche détail.
 */
function CountryDisplay({
  code,
  resolvedName,
  logoUrl,
}: {
  code: string;
  resolvedName: string;
  logoUrl: string | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <CountryLogo logoUrl={logoUrl} className="size-6" />
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{resolvedName}</span>
        <code className="text-muted-foreground font-mono text-[10px] leading-none">{code}</code>
      </div>
    </div>
  );
}
