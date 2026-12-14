import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

import { ScopedReferenceResourceLayout } from '@/features/reference/layouts/scoped-resource-layout';
import { adminPaths } from '@/lib/constants/routes';

export default async function TaxAuthorityResourcesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations('navigation.sidebar.referenceResources.taxAuthorities');

  return (
    <ScopedReferenceResourceLayout
      backHref={adminPaths.referenceTaxAuthorities}
      backLabel={t('title')}
      basePath={adminPaths.referenceTaxAuthorities}
      parentIdAtBasePath={id}
    >
      {children}
    </ScopedReferenceResourceLayout>
  );
}
