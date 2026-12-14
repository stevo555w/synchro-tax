import type { ReactNode } from 'react';
import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

export default function NewRegimeAssignmentLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  return (
    <OrganizationPermissionLayout permission={PERMISSION.TAX_CALCULATE} params={params}>
      {children}
    </OrganizationPermissionLayout>
  );
}
