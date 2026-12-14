import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/lib/auth/session';
import { listMyOrganizations } from '@/features/auth/api/server-api';
import type { Locale } from '@/i18n/routing';
import { organizationPath } from '@/lib/utils/organization-path';

export default async function MyOrganizationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const [{ locale, id }, query] = await Promise.all([params, searchParams]);
  await requireSession(locale);
  const { items } = await listMyOrganizations(locale as Locale);
  const accesses = items.filter(
    (item) => item.id === id && (!query.kind || item.kind === query.kind),
  );
  if (accesses.length === 0) notFound();
  const organization = accesses[0]!;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-5 sm:p-8">
      <header>
        <Link
          className="text-primary text-sm underline-offset-4 hover:underline"
          href="/me/organizations"
        >
          Mes organisations
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">{organization.displayName}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Accès et adhésions associés à votre compte.
        </p>
      </header>
      {accesses.map((access) => (
        <section
          key={`${access.id}:${access.kind}`}
          className="bg-card space-y-3 rounded-xl border p-5"
        >
          <h2 className="font-semibold">
            {access.kind === 'staff'
              ? 'Membre de l’équipe'
              : access.kind === 'customer'
                ? 'Accès client'
                : 'Accès fournisseur'}
          </h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Statut</dt>
              <dd>{access.status}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Depuis</dt>
              <dd>{new Date(access.joinedAt).toLocaleDateString(locale)}</dd>
            </div>
            {access.roleCode && (
              <div>
                <dt className="text-muted-foreground">Rôle</dt>
                <dd>{access.roleCode}</dd>
              </div>
            )}
            {access.details?.legalName && (
              <div>
                <dt className="text-muted-foreground">Dénomination</dt>
                <dd>{access.details.legalName}</dd>
              </div>
            )}
          </dl>
          <Link
            className="bg-primary text-primary-foreground inline-flex rounded-md px-3 py-2 text-sm font-medium"
            href={organizationPath(access)}
          >
            Ouvrir cet espace
          </Link>
        </section>
      ))}
    </main>
  );
}
