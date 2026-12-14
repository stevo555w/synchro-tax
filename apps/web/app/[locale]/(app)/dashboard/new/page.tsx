import type { Locale } from '@/i18n/routing';
import { CreateOrganizationFlow } from '@/features/organizations/flows/create-organization-flow';
import { OrganizationCreationSuccess } from '@/features/organizations/flows/organization-creation-success';
import { requireSession } from '@/lib/auth/session';

export default async function NewOrganizationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    success?: string;
    organizationId?: string;
    receipt?: string;
    selectionFailed?: string;
    ledgerSetupFailed?: string;
    publicationFailed?: string;
  }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const session = await requireSession(locale as Locale);
  const createdOrganization =
    query.success === '1' && query.organizationId
      ? session.organizations.find(
          (organization) =>
            organization.id === query.organizationId && organization.kind === 'staff',
        )
      : undefined;

  if (createdOrganization && query.receipt) {
    return (
      <OrganizationCreationSuccess
        organization={createdOrganization}
        userId={session.user.id}
        receipt={query.receipt}
        selectionFailed={query.selectionFailed === '1'}
        ledgerSetupFailed={query.ledgerSetupFailed === '1'}
        publicationFailed={query.publicationFailed === '1'}
        fallback={
          <div className="h-full min-h-0 w-full p-1 sm:p-2">
            <CreateOrganizationFlow />
          </div>
        }
      />
    );
  }

  return (
    <div className="h-full min-h-0 w-full p-1 sm:p-2">
      <CreateOrganizationFlow />
    </div>
  );
}
