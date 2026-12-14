import { Suspense, type ReactNode } from 'react';

import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { organizationsRegistry } from '@/features/organizations/overlay/registry';
import { PERMISSION } from '@/lib/constants/permissions';

export default function OrganizationsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <PlatformPermissionLayout
      permission={[PERMISSION.PLATFORM_MANAGE_USERS, PERMISSION.PLATFORM_MANAGE_MARKETPLACE]}
      params={params}
    >
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={organizationsRegistry}
          basePath="/admin/organizations"
          resourceAtBasePath="organizations"
          strictResourceMatch
        />
      </Suspense>
    </PlatformPermissionLayout>
  );
}
