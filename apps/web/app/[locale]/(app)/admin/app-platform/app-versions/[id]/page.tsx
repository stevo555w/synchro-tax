'use client';

import { use, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { appVersionsApi } from '@/features/app-platform/app-versions/api';
import { AppPlatformStatus, formatAppPlatformDate } from '@/features/app-platform/admin-components';

export default function AppVersionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const query = useQuery({
    queryKey: ['platform', 'app-platform', 'app-versions', id],
    queryFn: () => appVersionsApi.get(id),
  });
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="App Platform · Version"
        title={query.data ? `${query.data.app_name} ${query.data.version}` : 'Détail de version'}
        description="Configuration enregistrée pour cette version."
        actions={
          <Link
            className="rounded-md border px-3 py-2 text-sm"
            href={adminPaths.appPlatformVersions}
          >
            Toutes les versions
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
          <div className="bg-card rounded-xl border p-5">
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
              <Info label="Version" value={query.data.version} />
              <Info label="État" value={<AppPlatformStatus status={query.data.status} />} />
              <Info label="Créée le" value={formatAppPlatformDate(query.data.created_at)} />
              <Info label="Publiée le" value={formatAppPlatformDate(query.data.published_at)} />
            </dl>
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <ArrayInfo title="Portées demandées" values={query.data.requested_scopes} />
            <ArrayInfo title="Événements webhook" values={query.data.webhook_topics} />
            <ArrayInfo title="URL de redirection" values={query.data.redirect_urls} />
            <section className="bg-card rounded-xl border p-5">
              <h2 className="font-semibold">URL embarquée</h2>
              <p className="text-muted-foreground mt-3 break-all text-sm">
                {query.data.embedded_url || 'Non renseignée'}
              </p>
            </section>
          </div>
          <p className="text-muted-foreground mt-5 rounded-lg border border-dashed p-4 text-sm">
            Cette fiche est consultable en lecture seule : aucune route admin de modification ou de
            publication de version n’est exposée.
          </p>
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
function ArrayInfo({ title, values }: { title: string; values: string[] }) {
  return (
    <section className="bg-card rounded-xl border p-5">
      <h2 className="font-semibold">{title}</h2>
      {values.length ? (
        <ul className="mt-3 space-y-2 text-sm">
          {values.map((value) => (
            <li
              className="bg-muted/50 break-all rounded-md px-3 py-2 font-mono text-xs"
              key={value}
            >
              {value}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground mt-3 text-sm">Aucune valeur.</p>
      )}
    </section>
  );
}
function message(error: unknown) {
  return error instanceof Error ? error.message : 'Impossible de charger cette version.';
}
