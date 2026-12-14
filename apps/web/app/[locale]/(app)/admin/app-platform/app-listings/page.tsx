'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { appListingsApi, type PlatformAppListing } from '@/features/app-platform/app-listings/api';
import { AppPlatformStatus, formatAppPlatformDate } from '@/features/app-platform/admin-components';

export default function AppListingsAdminPage() {
  const listings = useQuery({
    queryKey: ['platform', 'app-platform', 'app-listings'],
    queryFn: () => appListingsApi.list(),
  });
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Administration · App Platform"
        title="Applications"
        description="Fiches du catalogue, versions, identifiants et revue de publication."
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <Link className="rounded-md border px-3 py-2 text-sm" href={adminPaths.appPlatformVersions}>
          Versions
        </Link>
        <Link
          className="rounded-md border px-3 py-2 text-sm"
          href={adminPaths.appPlatformCredentials}
        >
          Identifiants OAuth
        </Link>
      </div>
      {listings.isPending ? (
        <p className="text-muted-foreground rounded-xl border p-6 text-sm">
          Chargement des applications…
        </p>
      ) : listings.isError ? (
        <section className="border-destructive/30 rounded-xl border p-6" role="alert">
          <p>{errorMessage(listings.error)}</p>
          <button className="mt-3 underline" onClick={() => void listings.refetch()} type="button">
            Réessayer
          </button>
        </section>
      ) : listings.data.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
          Aucune fiche application n’est enregistrée.
        </p>
      ) : (
        <div className="bg-card overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Application</th>
                <th className="p-3">Éditeur</th>
                <th className="p-3">Type</th>
                <th className="p-3">Visibilité</th>
                <th className="p-3">État</th>
                <th className="p-3">Mis à jour</th>
                <th className="p-3">
                  <span className="sr-only">Détail</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {listings.data.map((app) => (
                <ListingRow app={app} key={app.id} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}

function ListingRow({ app }: { app: PlatformAppListing }) {
  return (
    <tr className="border-t">
      <td className="p-3">
        <Link
          className="text-primary font-medium hover:underline"
          href={`${adminPaths.appPlatform}/${encodeURIComponent(app.id)}`}
        >
          {app.name}
        </Link>
        <span className="text-muted-foreground block text-xs">{app.code}</span>
      </td>
      <td className="p-3">{app.developer_name}</td>
      <td className="p-3">{app.kind}</td>
      <td className="p-3">{app.visibility}</td>
      <td className="p-3">
        <AppPlatformStatus status={app.status} />
      </td>
      <td className="p-3">{formatAppPlatformDate(app.updated_at)}</td>
      <td className="p-3">
        <Link
          aria-label={`Détails de ${app.name}`}
          href={`${adminPaths.appPlatform}/${encodeURIComponent(app.id)}`}
        >
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </td>
    </tr>
  );
}
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}
