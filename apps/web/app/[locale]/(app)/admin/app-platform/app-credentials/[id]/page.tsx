'use client';

import { use, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { appCredentialsApi } from '@/features/app-platform/app-credentials/api';
import { AppPlatformStatus, formatAppPlatformDate } from '@/features/app-platform/admin-components';

export default function AppCredentialDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const query = useQuery({
    queryKey: ['platform', 'app-platform', 'app-credentials', id],
    queryFn: () => appCredentialsApi.get(id),
  });
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="App Platform · Identifiant OAuth"
        title="Détail de l’identifiant"
        description="Métadonnées de sécurité accessibles à l’administration."
        actions={
          <Link
            className="rounded-md border px-3 py-2 text-sm"
            href={adminPaths.appPlatformCredentials}
          >
            Tous les identifiants
          </Link>
        }
      />
      {query.isPending ? (
        <p className="text-muted-foreground rounded-xl border p-6 text-sm">Chargement…</p>
      ) : query.isError ? (
        <section className="border-destructive/30 rounded-xl border p-6" role="alert">
          <p>{message(query.error)}</p>
          <button className="mt-3 underline" onClick={() => void query.refetch()} type="button">
            Réessayer
          </button>
        </section>
      ) : (
        <>
          <section className="bg-card rounded-xl border p-5">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <Info
                label="Application"
                value={
                  <Link
                    className="text-primary underline"
                    href={adminPaths.appPlatformDetail(query.data.app_id)}
                  >
                    {query.data.app_name} ({query.data.app_code})
                  </Link>
                }
              />
              <Info
                label="Client ID"
                value={<code className="break-all">{query.data.client_id}</code>}
              />
              <Info
                label="État"
                value={
                  <AppPlatformStatus
                    status={query.data.status ?? (query.data.revoked_at ? 'revoked' : 'active')}
                  />
                }
              />
              <Info label="Créé le" value={formatAppPlatformDate(query.data.created_at)} />
              <Info
                label="Dernière rotation"
                value={formatAppPlatformDate(query.data.rotated_at)}
              />
              <Info label="Révoqué le" value={formatAppPlatformDate(query.data.revoked_at)} />
            </dl>
          </section>
          <section className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-5">
            <h2 className="font-semibold">Secret client</h2>
            <p className="text-muted-foreground mt-2 text-sm">
              Le secret n’est pas récupérable : le backend ne conserve que son empreinte. Sa
              création, sa rotation et sa révocation ne sont pas proposées par une route admin
              active.
            </p>
          </section>
        </>
      )}
    </PageContainer>
  );
}
function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
function message(error: unknown) {
  return error instanceof Error ? error.message : 'Impossible de charger cet identifiant.';
}
