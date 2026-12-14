import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/lib/auth/session';
import { listMyOrganizations } from '@/features/auth/api/server-api';
import type { Locale } from '@/i18n/routing';
import { organizationPath } from '@/lib/utils/organization-path';

export default async function MyOrganizationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireSession(locale);
  const [t, response] = await Promise.all([
    getTranslations('navigation.sidebar'),
    listMyOrganizations(locale as Locale),
  ]);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-5 sm:p-8">
      <header>
        <p className="text-muted-foreground text-sm">{t('account')}</p>
        <h1 className="text-2xl font-semibold">{t('organizations')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">Vos accès actifs aux organisations.</p>
      </header>
      {response.items.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border p-5 text-sm">
          Aucune organisation n’est encore associée à votre compte.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {response.items.map((organization) => (
            <li key={`${organization.id}:${organization.kind}`}>
              <article className="bg-card h-full rounded-xl border p-5">
                <div className="flex items-start gap-3">
                  {organization.logoUrl ? (
                    <Image
                      src={organization.logoUrl}
                      alt=""
                      width={44}
                      height={44}
                      sizes="44px"
                      unoptimized
                      className="size-11 rounded-lg border object-contain"
                    />
                  ) : (
                    <span
                      className="bg-muted grid size-11 place-items-center rounded-lg font-semibold"
                      aria-hidden="true"
                    >
                      {organization.displayName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold">{organization.displayName}</h2>
                    <p className="text-muted-foreground mt-1 text-sm">
                      {organization.kind === 'staff'
                        ? (organization.roleCode ?? 'Membre')
                        : organization.kind === 'customer'
                          ? 'Client'
                          : 'Fournisseur'}{' '}
                      · {organization.countryCode}
                    </p>
                  </div>
                </div>
                <p className="text-muted-foreground mt-4 text-xs">
                  Accès actif depuis {new Date(organization.joinedAt).toLocaleDateString(locale)}
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link
                    className="bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm font-medium"
                    href={organizationPath(organization)}
                  >
                    Ouvrir l’espace
                  </Link>
                  <Link
                    className="rounded-md border px-3 py-2 text-sm"
                    href={`/me/organizations/${organization.id}?kind=${organization.kind}`}
                  >
                    Détails de l’accès
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm">
        <Link className="text-primary underline-offset-4 hover:underline" href="/dashboard">
          Choisir une organisation
        </Link>
      </p>
    </main>
  );
}
