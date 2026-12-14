import { Suspense, type ReactNode } from 'react';

import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { marketplaceOrganizationRegistry } from '@/features/marketplace/overlay/registry';
import { orgPaths } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';

export default async function MarketplaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { organizationId } = await params;

  return (
    <OrganizationPermissionLayout permission={PERMISSION.MARKETPLACE_READ} params={params}>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={marketplaceOrganizationRegistry}
          basePath={orgPaths(organizationId).marketplace.root}
          strictResourceMatch
        />
      </Suspense>
    </OrganizationPermissionLayout>
  );
}
