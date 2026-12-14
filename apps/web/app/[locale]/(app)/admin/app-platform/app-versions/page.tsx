'use client';

import { useQuery } from '@tanstack/react-query';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { appVersionsApi } from '@/features/app-platform/app-versions/api';
import { AppPlatformStatus, formatAppPlatformDate } from '@/features/app-platform/admin-components';

export default function AppVersionsPage() {
  const query = useQuery({
    queryKey: ['platform', 'app-platform', 'app-versions'],
    queryFn: () => appVersionsApi.list(),
  });
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="App Platform"
        title="Versions des applications"
        description="Versions déclarées par les éditeurs et état de publication."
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
      ) : query.data.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-6 text-sm">
          Aucune version enregistrée.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Application</th>
                <th className="p-3">Version</th>
                <th className="p-3">État</th>
                <th className="p-3">Portées</th>
                <th className="p-3">Publiée le</th>
              </tr>
            </thead>
            <tbody>
              {query.data.map((row) => (
                <tr className="border-t" key={row.id}>
                  <td className="p-3">
                    <Link
                      className="text-primary underline"
                      href={adminPaths.appPlatformDetail(row.app_id)}
                    >
                      {row.app_name} ({row.app_code})
                    </Link>
                  </td>
                  <td className="p-3">
                    <Link
                      className="text-primary font-medium underline"
                      href={adminPaths.appPlatformVersionDetail(row.id)}
                    >
                      {row.version}
                    </Link>
                  </td>
                  <td className="p-3">
                    <AppPlatformStatus status={row.status} />
                  </td>
                  <td className="max-w-md p-3 text-xs">
                    {row.requested_scopes.length ? row.requested_scopes.join(', ') : 'Aucune'}
                  </td>
                  <td className="p-3">{formatAppPlatformDate(row.published_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
function message(error: unknown) {
  return error instanceof Error ? error.message : 'Impossible de charger les versions.';
}
