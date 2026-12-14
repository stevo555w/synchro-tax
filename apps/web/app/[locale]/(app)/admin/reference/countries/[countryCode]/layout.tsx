import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

import { ScopedReferenceResourceLayout } from '@/features/reference/layouts/scoped-resource-layout';
import { adminPaths } from '@/lib/constants/routes';

export default async function CountryResourcesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ countryCode: string }>;
}) {
  const { countryCode } = await params;
  const t = await getTranslations('navigation.sidebar.referenceResources.countries');

  return (
    <ScopedReferenceResourceLayout
      backHref={adminPaths.referenceCountries}
      backLabel={t('title')}
      basePath={`${adminPaths.referenceCountries}/${encodeURIComponent(countryCode)}`}
      parentIdAtBasePath={countryCode}
    >
      {children}
    </ScopedReferenceResourceLayout>
  );
}
