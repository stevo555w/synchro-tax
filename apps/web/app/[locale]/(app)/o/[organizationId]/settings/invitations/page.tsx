import type { InvitationsControllerListResponse } from '@workspace/contracts';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';

export default async function OrganizationInvitationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<{ limit?: string; cursor?: string }>;
}) {
  const [{ locale, organizationId }, search] = await Promise.all([params, searchParams]);
  const requestedLimit = Number(search.limit ?? 25);
  const limit = Number.isInteger(requestedLimit) ? Math.min(200, Math.max(1, requestedLimit)) : 25;
  const [t, response] = await Promise.all([
    getTranslations('admin.organizationAudits.invitations'),
    serverHttp.get<InvitationsControllerListResponse>(
      `/v1/organizations/${organizationId}/invitations`,
      {
        locale: locale as Locale,
        query: { limit, cursor: search.cursor },
      },
    ),
  ]);
  const now = Date.now();

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Link
            className="bg-primary text-primary-foreground inline-flex h-10 items-center rounded-md px-4 text-sm font-medium"
            href={`/o/${organizationId}/settings/invitations/new`}
          >
            Créer une invitation
          </Link>
        }
      />
      {response.items.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border p-5 text-sm">
          Aucune invitation ne correspond à cette organisation.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="p-3">Destinataire</th>
                <th className="p-3">Type</th>
                <th className="p-3">Rôle</th>
                <th className="p-3">Statut</th>
                <th className="p-3">Expire le</th>
              </tr>
            </thead>
            <tbody>
              {response.items.map((invitation) => (
                <tr key={invitation.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary font-medium underline-offset-4 hover:underline"
                      href={`/o/${organizationId}/settings/invitations/${invitation.id}`}
                    >
                      {invitation.inviteeEmail ?? invitation.inviteePhone ?? '—'}
                    </Link>
                  </td>
                  <td className="p-3">{invitation.invitationKind}</td>
                  <td className="p-3">{invitation.roleCode ?? '—'}</td>
                  <td className="p-3">
                    {invitation.acceptedAt
                      ? 'Acceptée'
                      : invitation.revokedAt
                        ? 'Révoquée'
                        : new Date(invitation.expiresAt).getTime() <= now
                          ? 'Expirée'
                          : 'En attente'}
                  </td>
                  <td className="p-3">
                    {new Date(invitation.expiresAt).toLocaleDateString(locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {response.nextCursor && (
        <nav className="flex justify-end" aria-label="Pagination">
          <Link
            className="rounded-md border px-3 py-2 text-sm"
            href={`/o/${organizationId}/settings/invitations?limit=${limit}&cursor=${encodeURIComponent(response.nextCursor)}`}
          >
            Page suivante
          </Link>
        </nav>
      )}
    </PageContainer>
  );
}
