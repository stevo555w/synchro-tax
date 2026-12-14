import { notFound } from 'next/navigation';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { isNotFound } from '@/lib/api/errors';
import { serverRequest } from '@/lib/api/server';
import type { AppPartnerApplicationDetail } from '@/features/app-partners/api';
import { PartnerApplicationEditor } from '@/features/app-partners/application-editor';

export default async function PartnerAppDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let app: AppPartnerApplicationDetail;
  try {
    app = await serverRequest<AppPartnerApplicationDetail>(
      `/v1/me/app-partner/apps/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow={`Application éditeur · ${app.code}`}
        title={app.name}
        description={app.summary}
      />
      <PartnerApplicationEditor app={app} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
        <section className="bg-card rounded-xl border p-5">
          <h2 className="font-semibold">Description publique</h2>
          <p className="text-muted-foreground mt-3 whitespace-pre-wrap text-sm">
            {app.description || 'Aucune description renseignée.'}
          </p>
          <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
            <Info label="État" value={app.status} />
            <Info label="Type" value={app.kind} />
            <Info label="Visibilité" value={app.visibility} />
            <Info label="Éditeur" value={app.developer_name} />
          </dl>
        </section>
        <section className="bg-card rounded-xl border p-5">
          <h2 className="font-semibold">Liens de l’application</h2>
          <div className="mt-3 grid gap-2 text-sm">
            <SafeLink label="Site web" href={app.homepage_url} />
            <SafeLink label="Politique de confidentialité" href={app.privacy_policy_url} />
            <SafeLink label="Support" href={app.support_url} />
          </div>
        </section>
      </div>
      <section className="mt-8 space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Versions</h2>
          <p className="text-muted-foreground text-sm">
            Versions et permissions techniques déclarées pour l’application.
          </p>
        </div>
        {app.versions.length === 0 ? (
          <p className="text-muted-foreground rounded-xl border border-dashed p-6 text-sm">
            Aucune version enregistrée.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="p-3">Version</th>
                  <th className="p-3">État</th>
                  <th className="p-3">Portées</th>
                  <th className="p-3">Webhooks</th>
                  <th className="p-3">Redirections</th>
                  <th className="p-3">Créée le</th>
                </tr>
              </thead>
              <tbody>
                {app.versions.map((version) => (
                  <tr className="border-t" key={version.id}>
                    <td className="p-3 font-medium">{version.version}</td>
                    <td className="p-3">{version.status}</td>
                    <td className="p-3">
                      {version.requested_scopes.length
                        ? version.requested_scopes.join(', ')
                        : 'Aucune'}
                    </td>
                    <td className="p-3">
                      {version.webhook_topics.length ? version.webhook_topics.join(', ') : 'Aucun'}
                    </td>
                    <td className="p-3">
                      {version.redirect_urls.length ? version.redirect_urls.join(', ') : 'Aucune'}
                    </td>
                    <td className="p-3">{formatDate(version.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PageContainer>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
function SafeLink({ label, href }: { label: string; href: string | null }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      {href ? (
        <a className="text-primary truncate underline" href={href} rel="noreferrer" target="_blank">
          Ouvrir
        </a>
      ) : (
        <span>—</span>
      )}
    </div>
  );
}
function formatDate(value: string): string {
  return new Date(value).toLocaleDateString();
}
