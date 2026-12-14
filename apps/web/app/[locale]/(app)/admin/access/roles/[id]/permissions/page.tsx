'use client';

import * as React from 'react';

import { RolePermissionsPage } from '@/features/access/roles/role-permissions-page';

/** Route plateforme des permissions associées à un rôle système. */
export default function SystemRolePermissionsRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  return <RolePermissionsPage roleId={id} />;
}
