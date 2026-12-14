import type { ReactNode } from 'react';

import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

export default function DeclarationsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  return (
    <OrganizationPermissionLayout permission={PERMISSION.DECLARATIONS_READ} params={params}>
      {children}
    </OrganizationPermissionLayout>
  );
}
