'use client';

import * as React from 'react';

import { OrganizationRolesManager } from '@/features/organizations/roles/organization-manager';

export default function OrganizationRolesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}): React.JSX.Element {
  const { organizationId } = React.use(params);
  return <OrganizationRolesManager organizationId={organizationId} context="organization" />;
}
