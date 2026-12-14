'use client';
/* eslint-disable @next/next/no-img-element -- marketplace images are public Storage URLs. */

import { use, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';
import { appListingsApi } from '@/features/app-platform/app-listings/api';
import { AppPlatformStatus, formatAppPlatformDate } from '@/features/app-platform/admin-components';

export default function AppListingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const client = useQueryClient();
  const listing = useQuery({
    queryKey: ['platform', 'app-platform', 'app-listings', id],
    queryFn: () => appListingsApi.get(id),
  });
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['platform', 'app-platform', 'app-listings'] }),
      client.invalidateQueries({ queryKey: ['platform', 'app-platform', 'app-listings', id] }),
    ]);
  };
  const review = useMutation({
    mutationFn: (decision: 'approve' | 'return_to_draft') => appListingsApi.review(id, decision),
    onSuccess: refresh,
  });
  const suspend = useMutation({ mutationFn: () => appListingsApi.suspend(id), onSuccess: refresh });

  return (
    <PageContainer size="wide">
      {listing.isPending ? (
        <p className="text-muted-foreground rounded-xl border p-6 text-sm">
          Chargement de la fiche…
        </p>
      ) : listing.isError ? (
        <section className="border-destructive/30 rounded-xl border p-6" role="alert">
          <p>{errorMessage(listing.error)}</p>
          <button className="mt-3 underline" onClick={() => void listing.refetch()} type="button">
            Réessayer
          </button>
        </section>
      ) : (
        <>
          <PageHeader
            eyebrow={`App Platform · ${listing.data.code}`}
            title={listing.data.name}
            description={listing.data.summary}
            actions={
              <Link
                className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                href={adminPaths.appPlatform}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Applications
              </Link>
            }
          />
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="bg-card rounded-xl border p-5">
              {listing.data.cover_url && (
                <img
                  alt="Couverture de l’application"
                  className="mb-4 h-36 w-full rounded-lg border object-cover"
                  src={listing.data.cover_url}
                />
              )}
              <div className="flex items-center gap-3">
                {listing.data.logo_url && (
                  <img
                    alt="Logo de l’application"
                    className="size-12 rounded-lg border object-cover"
                    src={listing.data.logo_url}
                  />
                )}
                <h2 className="font-semibold">Fiche catalogue</h2>
              </div>
              <p className="text-muted-foreground mt-3 whitespace-pre-wrap text-sm">
                {listing.data.description || 'Aucune description renseignée.'}
              </p>
              <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                <Info label="État" value={<AppPlatformStatus status={listing.data.status} />} />
                <Info label="Éditeur" value={listing.data.developer_name} />
                <Info
                  label="Type / visibilité"
                  value={`${listing.data.kind} · ${listing.data.visibility}`}
                />
                <Info
                  label="Revue enregistrée"
                  value={formatAppPlatformDate(listing.data.reviewed_at)}
                />
              </dl>
              <div className="mt-5 grid gap-2 border-t pt-4 text-sm">
                <SafeLink label="Site web" href={listing.data.homepage_url} />
                <SafeLink
                  label="Politique de confidentialité"
                  href={listing.data.privacy_policy_url}
                />
                <SafeLink label="Support" href={listing.data.support_url} />
              </div>
            </section>
            <section className="bg-card rounded-xl border p-5">
              <h2 className="font-semibold">Décision de publication</h2>
              {listing.data.status === 'in_review' ? (
                <>
                  <p className="text-muted-foreground mt-2 text-sm">
                    Une fiche publique en revue peut être publiée ou renvoyée au brouillon.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      className="bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm disabled:opacity-50"
                      disabled={review.isPending || !canApprove(listing.data)}
                      onClick={() => review.mutate('approve')}
                      title={
                        listing.data.privacy_policy_url
                          ? 'Au moins une version publiée ou en brouillon est requise.'
                          : 'La politique de confidentialité HTTPS est requise.'
                      }
                      type="button"
                    >
                      Approuver et publier
                    </button>
                    <button
                      className="rounded-md border px-3 py-2 text-sm disabled:opacity-50"
                      disabled={review.isPending}
                      onClick={() => review.mutate('return_to_draft')}
                      type="button"
                    >
                      Renvoyer au brouillon
                    </button>
                  </div>
                  {!canApprove(listing.data) && (
                    <p className="text-muted-foreground mt-3 text-xs">
                      Publication bloquée : ajoutez une politique de confidentialité HTTPS et une
                      version. Pour une fiche partenaire, la version brouillon sera publiée avec la
                      validation.
                    </p>
                  )}
                </>
              ) : listing.data.status === 'published' ? (
                <>
                  <p className="text-muted-foreground mt-2 text-sm">
                    La fiche est publiée dans le catalogue public.
                  </p>
                  <button
                    className="border-destructive/40 text-destructive mt-4 rounded-md border px-3 py-2 text-sm disabled:opacity-50"
                    disabled={suspend.isPending}
                    onClick={() => suspend.mutate()}
                    type="button"
                  >
                    Suspendre l’application
                  </button>
                </>
              ) : (
                <p className="text-muted-foreground mt-2 text-sm">
                  Aucune décision de publication n’est disponible pour cet état.
                </p>
              )}
              {(review.isError || suspend.isError) && (
                <p className="text-destructive mt-3 text-sm" role="alert">
                  {errorMessage(review.error ?? suspend.error)}
                </p>
              )}
              <p className="text-muted-foreground mt-4 text-xs">
                Le modèle ne prévoit pas de statut « refusé » ni de commentaire de revue. Le retour
                à l’éditeur remet la fiche en brouillon.
              </p>
            </section>
            {review.isSuccess && review.data.emailDelivery.status !== 'skipped' && (
              <p
                className={`mt-3 text-sm ${review.data.emailDelivery.status === 'failed' ? 'text-destructive' : 'text-emerald-700'}`}
                role={review.data.emailDelivery.status === 'failed' ? 'alert' : 'status'}
              >
                {review.data.emailDelivery.status === 'failed'
                  ? `Décision enregistrée, mais l’email au partenaire n’a pas été livré. Vérifiez le service email. Référence : ${review.data.emailDelivery.correlationId ?? 'indisponible'}`
                  : 'Décision enregistrée et email de statut transmis au fournisseur.'}
              </p>
            )}
            {suspend.isSuccess && suspend.data.emailDelivery.status !== 'skipped' && (
              <p
                className={`mt-3 text-sm ${suspend.data.emailDelivery.status === 'failed' ? 'text-destructive' : 'text-emerald-700'}`}
                role={suspend.data.emailDelivery.status === 'failed' ? 'alert' : 'status'}
              >
                {suspend.data.emailDelivery.status === 'failed'
                  ? `Application suspendue, mais l’email au partenaire n’a pas été livré. Référence : ${suspend.data.emailDelivery.correlationId ?? 'indisponible'}`
                  : 'Application suspendue et email de statut transmis au fournisseur.'}
              </p>
            )}
          </div>

          <section className="mt-8 space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Versions</h2>
                <p className="text-muted-foreground text-sm">Portées, webhooks et URL déclarés.</p>
              </div>
              <Link
                className="text-primary text-sm underline"
                href={adminPaths.appPlatformVersions}
              >
                Toutes les versions
              </Link>
            </div>
            {listing.data.versions.length ? (
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="p-3">Version</th>
                      <th className="p-3">État</th>
                      <th className="p-3">Portées</th>
                      <th className="p-3">Webhooks</th>
                      <th className="p-3">Créée le</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listing.data.versions.map((version) => (
                      <tr className="border-t" key={version.id}>
                        <td className="p-3">
                          <Link
                            className="text-primary underline"
                            href={adminPaths.appPlatformVersionDetail(version.id)}
                          >
                            {version.version}
                          </Link>
                        </td>
                        <td className="p-3">
                          <AppPlatformStatus status={version.status} />
                        </td>
                        <td className="max-w-sm p-3 text-xs">
                          {version.requested_scopes.length
                            ? version.requested_scopes.join(', ')
                            : 'Aucune'}
                        </td>
                        <td className="max-w-sm p-3 text-xs">
                          {version.webhook_topics.length
                            ? version.webhook_topics.join(', ')
                            : 'Aucun'}
                        </td>
                        <td className="p-3">{formatAppPlatformDate(version.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted-foreground rounded-xl border border-dashed p-5 text-sm">
                Aucune version enregistrée.
              </p>
            )}
          </section>

          <section className="mt-8 space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Identifiants OAuth</h2>
                <p className="text-muted-foreground text-sm">
                  Seules les métadonnées et le client ID sont accessibles.
                </p>
              </div>
              <Link
                className="text-primary text-sm underline"
                href={adminPaths.appPlatformCredentials}
              >
                Tous les identifiants
              </Link>
            </div>
            {listing.data.credentials.length ? (
              <ul className="grid gap-3 md:grid-cols-2">
                {listing.data.credentials.map((credential) => (
                  <li className="bg-card rounded-xl border p-4" key={credential.id}>
                    <p className="break-all font-mono text-sm">{credential.client_id}</p>
                    <p className="text-muted-foreground mt-2 text-xs">
                      {credential.revoked_at ? 'Révoqué' : 'Actif'} · créé le{' '}
                      {formatAppPlatformDate(credential.created_at)}
                    </p>
                    <Link
                      className="text-primary mt-3 inline-block text-sm underline"
                      href={adminPaths.appPlatformCredentialDetail(credential.id)}
                    >
                      Détails
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground rounded-xl border border-dashed p-5 text-sm">
                Aucun identifiant enregistré.
              </p>
            )}
            <p className="text-muted-foreground text-xs">
              Le secret OAuth n’est jamais renvoyé après sa création. La création et la rotation ne
              sont pas exposées par les routes admin actuelles.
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
function SafeLink({ label, href }: { label: string; href: string | null }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      {href ? (
        <a
          className="text-primary inline-flex items-center gap-1 truncate underline"
          href={href}
          target="_blank"
          rel="noreferrer"
        >
          Ouvrir
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      ) : (
        <span>—</span>
      )}
    </div>
  );
}
function canApprove(app: {
  partner_id: string | null;
  privacy_policy_url: string | null;
  versions: Array<{ status: string }>;
}): boolean {
  return Boolean(
    app.privacy_policy_url &&
    app.versions.some(
      (version) => version.status === 'published' || (app.partner_id && version.status === 'draft'),
    ),
  );
}
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}
