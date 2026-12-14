import type { ReactNode } from 'react';

import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

export default function DocumentsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  return (
    <OrganizationPermissionLayout permission={PERMISSION.DOCUMENTS_READ} params={params}>
      {children}
    </OrganizationPermissionLayout>
  );
}
