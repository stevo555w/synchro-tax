import { Suspense, type ReactNode } from 'react';

import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { accessControlRegistry } from '@/features/access/overlay/registry';

export default async function PlatformOrganizationRolesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={accessControlRegistry}
          basePath={`/admin/organizations/${encodeURIComponent(id)}/roles`}
          resourceAtBasePath="roles"
        />
      </Suspense>
    </>
  );
}
