import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

import { ScopedReferenceResourceLayout } from '@/features/reference/layouts/scoped-resource-layout';
import { adminPaths } from '@/lib/constants/routes';

export default async function CurrencyResourcesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ currencyCode: string }>;
}) {
  const { currencyCode } = await params;
  const t = await getTranslations('navigation.sidebar.referenceResources.currencies');

  return (
    <ScopedReferenceResourceLayout
      backHref={adminPaths.referenceCurrencies}
      backLabel={t('title')}
      basePath={`${adminPaths.referenceCurrencies}/${encodeURIComponent(currencyCode)}`}
      parentIdAtBasePath={currencyCode}
    >
      {children}
    </ScopedReferenceResourceLayout>
  );
}
