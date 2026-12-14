import { Suspense, type ReactNode } from 'react';

import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { OrganizationAccountingResourceOverlay } from '@/features/accounting/overlay/resource-overlays';
import { PERMISSION } from '@/lib/constants/permissions';
import { orgPaths } from '@/lib/constants/routes';

export default async function AccountingLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { organizationId } = await params;

  return (
    <OrganizationPermissionLayout permission={PERMISSION.ACCOUNTING_READ} params={params}>
      {children}
      <Suspense fallback={null}>
        <OrganizationAccountingResourceOverlay basePath={orgPaths(organizationId).accounting} />
      </Suspense>
    </OrganizationPermissionLayout>
  );
}
