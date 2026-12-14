'use client';

import * as React from 'react';

import { RolePermissionsPage } from '@/features/access/roles/role-permissions-page';

export default function PlatformOrganizationRolePermissionsRoute({
  params,
}: {
  params: Promise<{ id: string; roleId: string }>;
}): React.JSX.Element {
  const { id, roleId } = React.use(params);
  return <RolePermissionsPage roleId={roleId} organizationId={id} />;
}
