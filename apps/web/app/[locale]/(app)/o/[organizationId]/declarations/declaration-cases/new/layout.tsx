import type { ReactNode } from 'react';
import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

export default function NewDeclarationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  return (
    <OrganizationPermissionLayout permission={PERMISSION.DECLARATIONS_PREPARE} params={params}>
      {children}
    </OrganizationPermissionLayout>
  );
}
