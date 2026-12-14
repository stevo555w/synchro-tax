import type { OrganizationMembershipsControllerFindByIdResponse } from '@workspace/contracts';
import { notFound } from 'next/navigation';

import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { serverHttp } from '@/lib/api/server';

export default async function OrganizationMembershipDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  let membership: OrganizationMembershipsControllerFindByIdResponse;

  try {
    membership = await serverHttp.get<OrganizationMembershipsControllerFindByIdResponse>(
      `/v1/organizations/${organizationId}/memberships/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'status' in error && error.status === 404) {
      notFound();
    }
    throw error;
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-5 sm:p-8">
      <header>
        <Link
          className="text-primary text-sm underline-offset-4 hover:underline"
          href={`/o/${organizationId}/settings/memberships`}
        >
          Adhésions
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">Détail de l’adhésion</h1>
      </header>
      <section className="bg-card rounded-xl border p-5">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Membre</dt>
            <dd className="break-all">{membership.userId}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Statut</dt>
            <dd>{membership.status}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Depuis</dt>
            <dd>{new Date(membership.joinedAt).toLocaleDateString(locale)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Créée le</dt>
            <dd>{new Date(membership.createdAt).toLocaleDateString(locale)}</dd>
          </div>
          {membership.revokedAt && (
            <div>
              <dt className="text-muted-foreground">Révoquée le</dt>
              <dd>{new Date(membership.revokedAt).toLocaleDateString(locale)}</dd>
            </div>
          )}
          {membership.revokedBy && (
            <div>
              <dt className="text-muted-foreground">Révoquée par</dt>
              <dd className="break-all">{membership.revokedBy}</dd>
            </div>
          )}
        </dl>
      </section>
    </main>
  );
}
