import { Suspense, type ReactNode } from 'react';

import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { authRegistry } from '@/features/auth/overlay/registry';
import { PERMISSION } from '@/lib/constants/permissions';

export default function UsersLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_MANAGE_USERS} params={params}>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={authRegistry}
          basePath="/admin/users"
          resourceAtBasePath="users"
        />
      </Suspense>
    </PlatformPermissionLayout>
  );
}
