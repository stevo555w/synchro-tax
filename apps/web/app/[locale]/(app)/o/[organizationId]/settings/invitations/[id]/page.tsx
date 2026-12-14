import type { InvitationsControllerFindByIdResponse } from '@workspace/contracts';
import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';
import { revokeOrganizationInvitation } from '../actions';

export default async function OrganizationInvitationDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  let invitation: InvitationsControllerFindByIdResponse;
  try {
    invitation = await serverHttp.get<InvitationsControllerFindByIdResponse>(
      `/v1/organizations/${organizationId}/invitations/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'status' in error && error.status === 404)
      notFound();
    throw error;
  }
  const status = invitation.acceptedAt
    ? 'Acceptée'
    : invitation.revokedAt
      ? 'Révoquée'
      : new Date(invitation.expiresAt).getTime() <= Date.now()
        ? 'Expirée'
        : 'En attente';

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-5 sm:p-8">
      <header>
        <Link
          className="text-primary text-sm underline-offset-4 hover:underline"
          href={`/o/${organizationId}/settings/invitations`}
        >
          Invitations
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">
          {invitation.inviteeEmail ?? invitation.inviteePhone ?? 'Destinataire'}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Invitation {invitation.invitationKind} · {status}
        </p>
      </header>
      <section className="bg-card space-y-3 rounded-xl border p-5">
        <p className="text-sm">Rôle : {invitation.roleCode ?? 'Aucun rôle organisationnel'}</p>
        <p className="text-sm">
          Créée le : {new Date(invitation.createdAt).toLocaleString(locale)}
        </p>
        <p className="text-sm">
          Expire le : {new Date(invitation.expiresAt).toLocaleString(locale)}
        </p>
        {invitation.acceptedAt && (
          <p className="text-sm">
            Acceptée le : {new Date(invitation.acceptedAt).toLocaleString(locale)}
          </p>
        )}
        {status === 'En attente' && (
          <form action={revokeOrganizationInvitation}>
            <input type="hidden" name="organizationId" value={organizationId} />
            <input type="hidden" name="invitationId" value={invitation.id} />
            <input type="hidden" name="locale" value={locale} />
            <button className="hover:bg-muted rounded-md border px-3 py-2 text-sm" type="submit">
              Révoquer l’invitation
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
