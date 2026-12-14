'use client';

import { Suspense, type ReactNode, useEffect } from 'react';
import { useTranslations } from 'next-intl';

import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { usePathname, useRouter } from '@/i18n/navigation';

import { taxRegistry } from '../overlay/registry';
import { useTaxScope } from './hooks';
import { getTaxScopeBasePath, getTaxScopePath, isTaxScopePathname } from './routes';

/**
 * Loads the authoritative session scope, canonicalizes tax URLs, and mounts
 * the resource overlay under the matching global or country-specific prefix.
 *
 * @param props Tax route contents.
 * @returns Protected tax content, a loading state, or an actionable error.
 */
export function TaxScopeWorkspaceLayout({ children }: { children: ReactNode }): React.JSX.Element {
  const t = useTranslations('admin.tax.scope');
  const pathname = usePathname();
  const router = useRouter();
  const isTaxPath = isTaxScopePathname(pathname);
  const scope = useTaxScope({ enabled: isTaxPath });
  const canonicalPath = scope.data ? getTaxScopePath(pathname, scope.data.countryCode) : undefined;

  useEffect(() => {
    if (!canonicalPath || canonicalPath === pathname) return;
    router.replace(`${canonicalPath}${window.location.search}`);
  }, [canonicalPath, pathname, router]);

  if (!isTaxPath) return <>{children}</>;

  if (scope.isPending || (scope.data && canonicalPath !== pathname)) {
    return (
      <PageContainer as="main" size="wide" className="flex min-h-full flex-col">
        <LoadingState variant="centered" label={t('loading')} description={t('saving')} />
      </PageContainer>
    );
  }

  if (scope.isError || !scope.data) {
    return (
      <PageContainer as="main" size="wide" className="flex min-h-full flex-col">
        <ErrorState
          error={scope.error ?? t('loadError')}
          onRetry={() => void scope.refetch()}
          isPending={scope.isFetching}
          retryLabel={t('retry')}
        />
      </PageContainer>
    );
  }

  return (
    <>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={taxRegistry}
          basePath={getTaxScopeBasePath(scope.data.countryCode)}
          strictResourceMatch
        />
      </Suspense>
    </>
  );
}
