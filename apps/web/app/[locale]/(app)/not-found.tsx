'use client';

/**
 * État introuvable du segment authentifié. Réutilise l'écran localisé sous
 * le layout qui fournit le contexte de session et le footer partagé.
 */
import { useAuth } from '@/providers/auth-provider';
import { currentOrganizationPath } from '@/lib/utils/organization-path';
import {
  adminPaths,
  dashboardPaths,
  getAdminCountryCodeFromPathname,
} from '@/lib/constants/routes';
import { usePathname } from '@/i18n/navigation';
import { PERMISSION } from '@/lib/constants/permissions';
import { useTaxScope } from '@/features/tax/scope/hooks';

import LocaleNotFound from '../not-found';

/** Affiche le fallback commun lorsqu'une ressource authentifiée est absente. */
export default function AuthenticatedAppNotFound() {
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
  const homeHref = platformHomePath
    ? platformHomePath
    : (currentOrganizationPath(session?.organizations ?? [], session?.currentOrganizationId) ??
      dashboardPaths.home);

  return <LocaleNotFound homeHref={homeHref} />;
}
