import { Suspense, type ReactNode } from 'react';

import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { accessControlRegistry } from '@/features/access/overlay/registry';

/** Monte les fiches et formulaires des rôles au-dessus de leur liste. */
export default async function OrganizationRolesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  return (
    <>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={accessControlRegistry}
          basePath={`/o/${encodeURIComponent(organizationId)}`}
        />
      </Suspense>
    </>
  );
}
