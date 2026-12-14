'use client';

import { useQuery } from '@tanstack/react-query';
import { Blocks, KeyRound, Link2, ShieldAlert, Webhook } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { appPartnersApi } from '@/features/app-partners/api';

export default function PartnerIntegrationsPage() {
  const integrations = useQuery({
    queryKey: ['me', 'app-partner', 'integrations'],
    queryFn: () => appPartnersApi.getMyIntegrations(),
  });

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Espace éditeur"
        title="Intégrations"
        description="Identifiants publics, portées demandées, webhooks et extensions configurés pour vos applications."
      />
      <section className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
        <p className="font-medium">Informations en lecture seule</p>
        <p className="text-muted-foreground mt-1">
          Les identifiants, versions et extensions sont consultables. L’API ne propose pas encore la
          création ou la révocation d’identifiants, la modification des versions ni la gestion des
          webhooks depuis cet espace.
        </p>
      </section>
      {integrations.isPending ? (
        <p className="text-muted-foreground rounded-xl border p-6 text-sm">
          Chargement des intégrations…
        </p>
      ) : integrations.isError ? (
        <section className="border-destructive/30 rounded-xl border p-6" role="alert">
          <h2 className="font-semibold">Les intégrations n’ont pas pu être chargées</h2>
          <p className="text-muted-foreground mt-2 text-sm">{errorMessage(integrations.error)}</p>
          <button
            className="text-primary mt-4 text-sm font-medium underline"
            onClick={() => void integrations.refetch()}
            type="button"
          >
            Réessayer
          </button>
        </section>
      ) : integrations.data.applications.length === 0 ? (
        <section className="rounded-xl border border-dashed p-8 text-center">
          <Blocks className="text-muted-foreground mx-auto size-8" aria-hidden="true" />
          <h2 className="mt-3 font-semibold">Aucune application à configurer</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Les informations d’intégration apparaîtront ici lorsqu’une application éditeur sera
            rattachée à votre compte.
          </p>
        </section>
      ) : (
        <div className="space-y-5">
          {integrations.data.applications.map((app) => (
            <section key={app.id} className="bg-card rounded-xl border p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{app.name}</h2>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {app.code} · {app.status}
                  </p>
                </div>
                <span className="rounded-full border px-2.5 py-1 text-xs">
                  {app.versions.length} version(s)
                </span>
              </div>

              <div className="mt-6 grid gap-6 xl:grid-cols-2">
                <div>
                  <h3 className="flex items-center gap-2 font-medium">
                    <KeyRound className="size-4" aria-hidden="true" /> Identifiants OAuth
                  </h3>
                  {app.credentials.length ? (
                    <ul className="mt-3 space-y-3">
                      {app.credentials.map((credential) => (
                        <li key={credential.id} className="rounded-lg border p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <code className="break-all text-sm">
                              Client ID : {credential.client_id}
                            </code>
                            <span className="rounded-full border px-2 py-0.5 text-xs">
                              {credential.status === 'active' ? 'Actif' : 'Révoqué'}
                            </span>
                          </div>
                          <p className="text-muted-foreground mt-2 text-xs">
                            Créé le {formatDate(credential.created_at)}
                            {credential.rotated_at
                              ? ` · renouvelé le ${formatDate(credential.rotated_at)}`
                              : ''}
                          </p>
                          <p className="text-muted-foreground mt-3 flex items-start gap-2 text-xs">
                            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                            Le secret complet n’est jamais relu après sa création. L’API ne propose
                            pas encore d’action de création ou de renouvellement depuis cet espace.
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground mt-3 rounded-lg border border-dashed p-4 text-sm">
                      Aucun identifiant OAuth n’est enregistré pour cette application.
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="flex items-center gap-2 font-medium">
                    <Link2 className="size-4" aria-hidden="true" /> Versions et URL
                  </h3>
                  {app.versions.length ? (
                    <ul className="mt-3 space-y-3">
                      {app.versions.map((version) => (
                        <li key={version.id} className="rounded-lg border p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium">v{version.version}</span>
                            <span className="rounded-full border px-2 py-0.5 text-xs">
                              {version.status}
                            </span>
                          </div>
                          {version.redirect_urls.length > 0 && (
                            <p className="text-muted-foreground mt-3 break-all text-xs">
                              Redirections : {version.redirect_urls.join(' · ')}
                            </p>
                          )}
                          {version.embedded_url && (
                            <p className="text-muted-foreground mt-2 break-all text-xs">
                              URL embarquée : {version.embedded_url}
                            </p>
                          )}
                          <div className="mt-3">
                            <p className="text-xs font-medium">Portées demandées</p>
                            {version.requested_scopes.length ? (
                              <ul className="mt-1 space-y-1">
                                {version.requested_scopes.map((code) => {
                                  const scope = integrations.data.scope_catalog.find(
                                    (item) => item.code === code,
                                  );
                                  return (
                                    <li key={code} className="text-muted-foreground text-xs">
                                      {code}
                                      {scope ? ` — ${scope.description}` : ''}
                                      {scope?.is_sensitive ? ' · sensible' : ''}
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : (
                              <p className="text-muted-foreground mt-1 text-xs">
                                Aucune portée demandée.
                              </p>
                            )}
                          </div>
                          <div className="mt-3">
                            <p className="flex items-center gap-2 text-xs font-medium">
                              <Webhook className="size-3.5" aria-hidden="true" /> Webhooks
                            </p>
                            {version.webhook_topics.length ? (
                              <ul className="mt-1 space-y-1">
                                {version.webhook_topics.map((code) => {
                                  const topic = integrations.data.webhook_topic_catalog.find(
                                    (item) => item.code === code,
                                  );
                                  return (
                                    <li key={code} className="text-muted-foreground text-xs">
                                      {code}
                                      {topic ? ` — ${topic.description}` : ''}
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : (
                              <p className="text-muted-foreground mt-1 text-xs">
                                Aucun sujet webhook configuré.
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground mt-3 rounded-lg border border-dashed p-4 text-sm">
                      Aucune version d’application enregistrée.
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-6 border-t pt-5">
                <h3 className="font-medium">Extensions d’interface</h3>
                {app.extensions.length ? (
                  <ul className="mt-3 grid gap-3 md:grid-cols-2">
                    {app.extensions.map((extension) => (
                      <li key={extension.id} className="rounded-lg border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{extension.title}</span>
                          <span className="rounded-full border px-2 py-0.5 text-xs">
                            {extension.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <p className="text-muted-foreground mt-1 text-xs">
                          {extension.extension_point} · {extension.surface} · v{extension.version}
                        </p>
                        <p className="text-muted-foreground mt-2 text-sm">
                          {extension.extension_description}
                        </p>
                        <a
                          className="text-primary mt-2 block break-all text-xs underline"
                          href={extension.target_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {extension.target_url}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground mt-2 text-sm">
                    Aucune extension enregistrée.
                  </p>
                )}
                <p className="text-muted-foreground mt-4 text-xs">
                  Les paramètres internes des extensions ne sont pas exposés dans cette vue.
                </p>
              </div>
            </section>
          ))}
        </div>
      )}
    </PageContainer>
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(value),
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}
