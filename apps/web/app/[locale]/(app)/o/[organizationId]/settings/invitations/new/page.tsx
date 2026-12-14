import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { InvitationCreateForm } from '@/features/organizations/invitations/invitation-create-form';

export default async function NewOrganizationInvitationPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const t = await getTranslations('admin.organizationAudits.invitations');

  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title="Créer une invitation"
        description={t('description')}
        actions={
          <Link
            className="inline-flex h-10 items-center rounded-md border px-4 text-sm"
            href={`/o/${organizationId}/settings/invitations`}
          >
            Retour aux invitations
          </Link>
        }
      />
      <InvitationCreateForm organizationId={organizationId} />
    </PageContainer>
  );
}
