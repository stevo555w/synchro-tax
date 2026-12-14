'use client';

import { useQuery } from '@tanstack/react-query';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { appCredentialsApi } from '@/features/app-platform/app-credentials/api';
import { AppPlatformStatus, formatAppPlatformDate } from '@/features/app-platform/admin-components';

export default function AppCredentialsPage() {
  const query = useQuery({
    queryKey: ['platform', 'app-platform', 'app-credentials'],
    queryFn: () => appCredentialsApi.list(),
  });
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="App Platform"
        title="Identifiants des applications"
        description="Inventaire des identifiants OAuth. Les secrets ne sont jamais lisibles."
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
          Aucun identifiant enregistré.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Application</th>
                <th className="p-3">Client ID</th>
                <th className="p-3">État</th>
                <th className="p-3">Créé le</th>
                <th className="p-3">Dernière rotation</th>
                <th className="p-3">Révoqué le</th>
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
                      className="text-primary break-all font-mono text-xs underline"
                      href={adminPaths.appPlatformCredentialDetail(row.id)}
                    >
                      {row.client_id}
                    </Link>
                  </td>
                  <td className="p-3">
                    <AppPlatformStatus status={row.revoked_at ? 'revoked' : 'active'} />
                  </td>
                  <td className="p-3">{formatAppPlatformDate(row.created_at)}</td>
                  <td className="p-3">{formatAppPlatformDate(row.rotated_at)}</td>
                  <td className="p-3">{formatAppPlatformDate(row.revoked_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-muted-foreground mt-4 rounded-lg border border-dashed p-4 text-sm">
        L’API conserve uniquement l’empreinte du secret. Création, rotation et révocation ne
        disposent pas encore de routes admin.
      </p>
    </PageContainer>
  );
}
function message(error: unknown) {
  return error instanceof Error ? error.message : 'Impossible de charger les identifiants.';
}
