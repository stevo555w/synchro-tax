import { OrganizationRolesManager } from '@/features/organizations/roles/organization-manager';

export default async function PlatformOrganizationRolesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrganizationRolesManager organizationId={id} context="platform" />;
}
