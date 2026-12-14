'use client';

/**
 * Références liées à la fiche d’organisation.
 *
 * Les résumés fournis par l’API sont affichés immédiatement. Les détails de
 * référentiel ne sont chargés qu’en l’absence des libellés nécessaires; les
 * erreurs de résolution restent visibles sans masquer les données disponibles.
 *
 * @module features/organizations/components/organization-references
 */
import { File02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';

import type { CountryResponse } from '@workspace/contracts';

import { ErrorState } from '@/components/common/error-state';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { getTextInitials, ReferenceLink } from '@/components/tables/factory';
import { useAccountPlan } from '@/features/accounting/hooks';
import { useCountry, useTaxAuthority, useTaxCentre } from '@/features/reference/hooks';
import { adminPaths, overlayPath, resourceOverlayPath } from '@/lib/constants/routes';

interface ResolutionFeedbackProps {
  /** État de la résolution de la référence. */
  isPending: boolean;
  /** Erreur de la requête, si la résolution a échoué. */
  error: Error | null;
  /** Relance la résolution après un échec. */
  onRetry: () => void;
  /** Libellé accessible pendant le chargement. */
  loadingLabel: string;
  /** Titre localisé affiché en cas d’erreur. */
  errorLabel: string;
}

/**
 * Signale le chargement ou l’échec d’une résolution sans remplacer le résumé
 * déjà présent dans le DTO de l’organisation.
 *
 * @param props État de requête et libellés localisés.
 * @returns Feedback compact, ou `null` lorsque la résolution est terminée.
 */
function ResolutionFeedback({
  isPending,
  error,
  onRetry,
  loadingLabel,
  errorLabel,
}: ResolutionFeedbackProps) {
  if (error) {
    return (
      <ErrorState
        error={error}
        title={errorLabel}
        onRetry={onRetry}
        isPending={isPending}
        variant="compact"
      />
    );
  }

  if (isPending) {
    return (
      <span className="text-muted-foreground text-xs" role="status">
        {loadingLabel}
      </span>
    );
  }

  return null;
}

/** Props de la référence pays affichée dans le profil d’organisation. */
export interface OrganizationCountryReferenceProps {
  /** Code ISO 3166-1 alpha-2 du pays de l’organisation. */
  code: string;
  /** Pays déjà chargés par le catalogue de références de la fiche. */
  countries: CountryResponse[];
}

/**
 * Affiche le drapeau, le nom localisé et le code du pays, liés à sa fiche de
 * référence. Charge le pays par code s’il est absent du catalogue préchargé.
 *
 * @param props Code du pays et catalogue déjà disponible.
 * @returns Référence pays ou résumé du code accompagné d’un état de résolution.
 */
export function OrganizationCountryReference({
  code,
  countries,
}: OrganizationCountryReferenceProps) {
  const locale = useLocale();
  const t = useTranslations('admin.organizationAudits.organizations.detail');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const unavailableT = useTranslations('admin.organizationAudits');
  const countryByCode = useMemo(
    () => Object.fromEntries(countries.map((country) => [country.code, country])),
    [countries],
  );
  const countryQuery = useCountry(code, {
    enabled: !countryByCode[code],
  });
  const resolvedCountries = useMemo(
    () =>
      countryQuery.data
        ? { ...countryByCode, [countryQuery.data.code]: countryQuery.data }
        : countryByCode,
    [countryByCode, countryQuery.data],
  );

  return (
    <div className="min-w-0">
      <ReferenceLink
        href={overlayPath(adminPaths.referenceCountries, { mode: 'view', id: code })}
        className="inline-flex min-w-0"
      >
        <CountryCodeDisplay
          code={code}
          countryByCode={resolvedCountries}
          displayLocale={locale}
          globalLabel={unavailableT('unavailable')}
        />
      </ReferenceLink>
      <ResolutionFeedback
        isPending={countryQuery.isFetching}
        error={countryQuery.error}
        onRetry={() => void countryQuery.refetch()}
        loadingLabel={t('loading')}
        errorLabel={detailsT('loadError')}
      />
    </div>
  );
}

/** Données résumées de l’administration fiscale fournies avec l’organisation. */
export interface OrganizationTaxAuthorityReferenceProps {
  /** UUID de l’administration fiscale. */
  id: string;
  /** Nom officiel déjà fourni par l’API de l’organisation. */
  name: string | null;
  /** Code technique déjà fourni par l’API de l’organisation. */
  code: string | null;
  /** Logo déjà fourni par l’API de l’organisation. */
  logoUrl: string | null;
}

/**
 * Présente l’administration fiscale avec son logo, son nom et son code.
 * Complète les champs manquants depuis le référentiel fiscal.
 *
 * @param props Identifiant et résumé de l’administration.
 * @returns Référence cliquable, avec feedback explicite si le détail échoue.
 */
export function OrganizationTaxAuthorityReference({
  id,
  name,
  code,
  logoUrl,
}: OrganizationTaxAuthorityReferenceProps) {
  const t = useTranslations('admin.organizationAudits.organizations.detail');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const unavailableT = useTranslations('admin.organizationAudits');
  const query = useTaxAuthority(id, { enabled: !name || !code });
  const resolvedName = query.data?.name ?? name ?? code ?? unavailableT('unavailable');
  const resolvedCode = query.data?.code ?? code;
  const resolvedLogo = query.data?.logoUrl ?? logoUrl;

  return (
    <div className="min-w-0">
      <ReferenceLink
        href={overlayPath(adminPaths.referenceTaxAuthorities, { mode: 'view', id })}
        className="flex min-w-0 items-center gap-2"
      >
        <TaxAuthorityLogo
          src={resolvedLogo}
          alt=""
          className="rounded-xs size-8 shrink-0"
          fallback={
            <span className="text-muted-foreground text-[10px]">
              {getTextInitials(resolvedName)}
            </span>
          }
        />
        <span className="min-w-0">
          <span className="block truncate">{resolvedName}</span>
          {resolvedCode ? (
            <code className="text-muted-foreground block truncate font-mono text-xs">
              {resolvedCode}
            </code>
          ) : null}
        </span>
      </ReferenceLink>
      <ResolutionFeedback
        isPending={query.isFetching}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('loading')}
        errorLabel={detailsT('loadError')}
      />
    </div>
  );
}

/** Données résumées du centre fiscal fournies avec l’organisation. */
export interface OrganizationTaxCentreReferenceProps {
  /** UUID du centre fiscal. */
  id: string;
  /** UUID de l’administration parente, requis pour ouvrir la fiche scoped. */
  authorityId: string | null;
  /** Nom officiel déjà fourni par l’API de l’organisation. */
  name: string | null;
  /** Code technique déjà fourni par l’API de l’organisation. */
  code: string | null;
  /** Logo de l’administration parente, lorsqu’il est disponible. */
  authorityLogoUrl: string | null;
}

/**
 * Affiche le centre fiscal et le relie à sa fiche scoped lorsqu’une
 * administration parente est connue.
 *
 * @param props Identifiants, résumé du centre et logo parent éventuel.
 * @returns Référence du centre et état explicite d’une résolution incomplète.
 */
export function OrganizationTaxCentreReference({
  id,
  authorityId,
  name,
  code,
  authorityLogoUrl,
}: OrganizationTaxCentreReferenceProps) {
  const t = useTranslations('admin.organizationAudits.organizations.detail');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const unavailableT = useTranslations('admin.organizationAudits');
  const query = useTaxCentre(id, { enabled: !name || !code });
  const resolvedName = query.data?.name ?? name ?? code ?? unavailableT('unavailable');
  const resolvedCode = query.data?.code ?? code;
  const content = (
    <span className="flex min-w-0 items-center gap-2">
      <TaxAuthorityLogo
        src={authorityLogoUrl}
        alt=""
        className="rounded-xs size-8 shrink-0"
        fallback={
          <span className="text-muted-foreground text-[10px]">{getTextInitials(resolvedName)}</span>
        }
      />
      <span className="min-w-0">
        <span className="block truncate">{resolvedName}</span>
        {resolvedCode ? (
          <code className="text-muted-foreground block truncate font-mono text-xs">
            {resolvedCode}
          </code>
        ) : null}
      </span>
    </span>
  );

  return (
    <div className="min-w-0">
      {authorityId ? (
        <ReferenceLink
          href={resourceOverlayPath('reference.tax-centres', { mode: 'view', id }, authorityId)}
          className="flex min-w-0"
        >
          {content}
        </ReferenceLink>
      ) : (
        content
      )}
      <ResolutionFeedback
        isPending={query.isFetching}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('loading')}
        errorLabel={detailsT('loadError')}
      />
    </div>
  );
}

/** Résumé du plan comptable transmis par l’API de l’organisation. */
export interface OrganizationAccountPlanReferenceProps {
  /** UUID du plan comptable. */
  id: string;
  /** Nom lisible déjà fourni par l’API de l’organisation. */
  name: string | null;
  /** Code stable déjà fourni par l’API de l’organisation. */
  code: string | null;
  /** Version du plan déjà fournie par l’API de l’organisation. */
  version: string | null;
}

/**
 * Affiche le plan comptable lié à l’organisation, avec son code et sa version,
 * et résout les métadonnées manquantes depuis le catalogue de plans.
 *
 * @param props Identifiant et résumé du plan comptable.
 * @returns Référence cliquable du plan, ou feedback de résolution.
 */
export function OrganizationAccountPlanReference({
  id,
  name,
  code,
  version,
}: OrganizationAccountPlanReferenceProps) {
  const t = useTranslations('admin.organizationAudits.organizations.detail');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const unavailableT = useTranslations('admin.organizationAudits');
  const query = useAccountPlan(id, { enabled: !name || !code || !version });
  const resolvedName = query.data?.name ?? name ?? code ?? unavailableT('unavailable');
  const resolvedCode = query.data?.code ?? code;
  const resolvedVersion = query.data?.version ?? version;

  return (
    <div className="min-w-0">
      <ReferenceLink
        href={adminPaths.accountPlanDetail(id)}
        className="flex min-w-0 items-center gap-2"
      >
        <span className="bg-muted rounded-xs flex size-8 shrink-0 items-center justify-center">
          <HugeiconsIcon icon={File02Icon} className="size-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block truncate">{resolvedName}</span>
          {resolvedCode ? (
            <code className="text-muted-foreground block truncate font-mono text-xs">
              {resolvedCode}
              {resolvedVersion ? ` · v${resolvedVersion}` : ''}
            </code>
          ) : null}
        </span>
      </ReferenceLink>
      <ResolutionFeedback
        isPending={query.isFetching}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('loading')}
        errorLabel={detailsT('loadError')}
      />
    </div>
  );
}

/** Props d’une référence utilisateur dans les métadonnées de l’organisation. */
export interface OrganizationUserReferenceProps {
  /** UUID de l’utilisateur. */
  id: string;
  /** Nom affichable renvoyé avec la fiche d’organisation. */
  label: string;
  /** URL de l’avatar, si le profil en possède un. */
  avatarUrl?: string | null;
  /** Information secondaire facultative, distincte du nom principal. */
  secondary?: string | null;
}

/**
 * Affiche une référence utilisateur avec avatar, initiales de repli et lien
 * vers la fiche plateforme.
 *
 * @param props Identité de l’utilisateur déjà résolue par l’API d’organisation.
 * @returns Référence utilisateur compacte.
 */
export function OrganizationUserReference({
  id,
  label,
  avatarUrl,
  secondary,
}: OrganizationUserReferenceProps) {
  return (
    <ReferenceLink
      href={overlayPath(adminPaths.users, { mode: 'view', id })}
      className="flex min-w-0 items-center gap-2"
    >
      <Avatar className="rounded-xs! size-7 shrink-0">
        <AvatarImage src={avatarUrl ?? undefined} alt="" className="rounded-xs! object-cover" />
        <AvatarFallback className="rounded-full text-[10px]">
          {getTextInitials(label)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span className="block truncate">{label}</span>
        {secondary && secondary !== label ? (
          <span className="text-muted-foreground block truncate text-xs">{secondary}</span>
        ) : null}
      </span>
    </ReferenceLink>
  );
}
