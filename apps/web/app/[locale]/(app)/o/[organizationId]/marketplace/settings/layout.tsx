import type { ReactNode } from 'react';

import { OrganizationPermissionLayout } from '@/components/layout/organization-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

export default function MarketplaceSettingsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  return (
    <OrganizationPermissionLayout
      permission={[
        PERMISSION.ORGANIZATION_READ,
        PERMISSION.MARKETPLACE_READ,
        PERMISSION.MARKETPLACE_PUBLISH,
      ]}
      params={params}
    >
      {children}
    </OrganizationPermissionLayout>
  );
}
