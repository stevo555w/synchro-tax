import { getTranslations } from 'next-intl/server';

import { ModuleIndex } from '@/components/layout/module-index';
import { DemoTeamAccessPage } from '@/components/organizations/demo-team-access';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function OrganizationsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoTeamAccessPage organizationId={organizationId} />;
  }

  const organizationsPath = `/o/${organizationId}/organizations`;
  const t = await getTranslations('navigation.sidebar');

  return (
    <ModuleIndex
      title={t('organizations')}
      links={[
        { label: t('members'), href: `${organizationsPath}/organization-memberships` },
        { label: t('members'), href: `${organizationsPath}/invitations` },
        { label: t('roles'), href: `${organizationsPath}/access-grants` },
        { label: t('identifiers'), href: `${organizationsPath}/organization-identifiers` },
        { label: t('overview'), href: `${organizationsPath}/fiscal-years` },
        { label: t('overview'), href: `${organizationsPath}/organization-verifications` },
      ]}
    />
  );
}
