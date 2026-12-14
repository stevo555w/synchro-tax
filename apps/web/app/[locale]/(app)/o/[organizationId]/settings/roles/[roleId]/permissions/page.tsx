'use client';

import * as React from 'react';

import { RolePermissionsPage } from '@/features/access/roles/role-permissions-page';

/** Route de gestion des permissions d’un rôle personnalisé d’organisation. */
export default function OrganizationRolePermissionsRoute({
  params,
}: {
  params: Promise<{ organizationId: string; roleId: string }>;
}): React.JSX.Element {
  const { organizationId, roleId } = React.use(params);
  return <RolePermissionsPage roleId={roleId} organizationId={organizationId} />;
}
