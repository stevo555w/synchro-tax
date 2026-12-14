'use client';

/**
 * Error boundary du segment authentifié. Réutilise l'écran d'erreur localisé
 * tout en restant sous le layout de session qui fournit son contexte.
 */
import LocaleError, { type LocaleErrorProps } from '../error';
import { usePathname } from '@/i18n/navigation';
import {
  adminPaths,
  dashboardPaths,
  getAdminCountryCodeFromPathname,
} from '@/lib/constants/routes';
import { currentOrganizationPath } from '@/lib/utils/organization-path';
import { useAuth } from '@/providers/auth-provider';
import { PERMISSION } from '@/lib/constants/permissions';
import { useTaxScope } from '@/features/tax/scope/hooks';

/** Affiche le fallback commun pour les erreurs des pages authentifiées. */
export default function AuthenticatedAppError(props: LocaleErrorProps) {
  const { session } = useAuth();
  const pathname = usePathname();
  const hasTaxValidation =
    session?.platformPermissions.has(PERMISSION.PLATFORM_VALIDATE_RULES) ?? false;
  const taxScope = useTaxScope({ enabled: hasTaxValidation });
  const countryCode =
    getAdminCountryCodeFromPathname(pathname) ?? taxScope.data?.countryCode ?? null;
  const platformHomePath = session?.platformPermissions.size
    ? countryCode
      ? adminPaths.countryHome(countryCode)
      : taxScope.data?.roleCode === 'rules_validator'
        ? adminPaths.tax
        : adminPaths.home
    : null;
  const routeOrganizationId = pathname.match(/^\/o\/([^/]+)/)?.[1];
  const routeOrganization = routeOrganizationId
    ? session?.organizations.find((organization) => organization.id === routeOrganizationId)
    : undefined;
  const homeHref =
    platformHomePath ??
    (routeOrganization
      ? currentOrganizationPath(session?.organizations ?? [], routeOrganization.id)
      : null) ??
    currentOrganizationPath(session?.organizations ?? [], session?.currentOrganizationId) ??
    dashboardPaths.home;

  return <LocaleError {...props} homeHref={homeHref} />;
}
