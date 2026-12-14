'use client';

/**
 * Rôle : Redirige les utilisateurs disposant de droits plateforme vers
 * l'administration sans produire un redirect RSC intermédiaire. Le layout
 * `(app)` reste monté pendant cette navigation et conserve sa session déjà
 * chargée.
 *
 * Dépend de :
 *   - `useAuth()` pour les permissions hydratées par le layout parent ;
 *   - le routeur next-intl pour garder la locale courante ;
 *   - `LoadingState` pour masquer le dashboard pendant la transition.
 */

import { useEffect, type ReactNode } from 'react';

import { LoadingState } from '@/components/layout/loading-state';
import { adminPaths } from '@/lib/constants/routes';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/providers/auth-provider';
import { ErrorState } from '@/components/common/error-state';
import { useTaxScope } from '@/features/tax/scope/hooks';
import { getTaxScopeBasePath } from '@/features/tax/scope/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useTranslations } from 'next-intl';

/**
 * Gate d'accès au dashboard de sélection.
 *
 * @param props.children - Contenu destiné aux comptes non plateforme.
 * @returns Les enfants ou un indicateur de transition vers l'administration.
 */
export function PlatformDashboardRouteGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { session } = useAuth();
  const hasPlatformAccess = (session?.platformPermissions.size ?? 0) > 0;
  const hasTaxValidation =
    session?.platformPermissions.has(PERMISSION.PLATFORM_VALIDATE_RULES) ?? false;
  const t = useTranslations('admin.tax.scope');
  const taxScope = useTaxScope({ enabled: hasPlatformAccess && hasTaxValidation });

  useEffect(() => {
    if (!hasPlatformAccess || (hasTaxValidation && !taxScope.data)) return;
    const target =
      taxScope.data?.roleCode === 'rules_validator'
        ? getTaxScopeBasePath(taxScope.data.countryCode)
        : taxScope.data?.countryCode
          ? adminPaths.countryHome(taxScope.data.countryCode)
          : adminPaths.home;
    router.replace(target);
  }, [hasPlatformAccess, hasTaxValidation, router, taxScope.data]);

  if (hasPlatformAccess && hasTaxValidation && taxScope.isError) {
    return (
      <ErrorState
        error={taxScope.error ?? t('loadError')}
        onRetry={() => void taxScope.refetch()}
        isPending={taxScope.isFetching}
        retryLabel={t('retry')}
        variant="hero"
      />
    );
  }

  if (hasPlatformAccess && (!hasTaxValidation || taxScope.isPending || taxScope.data)) {
    return <LoadingState variant="centered" className="min-h-[50svh]" />;
  }

  return children;
}
