import type { ReactNode } from 'react';
import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

export default function NewDocumentLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  return (
    <OrganizationPermissionLayout permission={PERMISSION.DOCUMENTS_WRITE} params={params}>
      {children}
    </OrganizationPermissionLayout>
  );
}
