'use client';
/* eslint-disable @next/next/no-img-element -- SaaS images use public Storage URLs. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Blocks, Send } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { partnerPaths } from '@/lib/constants/routes';
import { appPartnersApi } from '@/features/app-partners/api';
import { PartnerApplicationCreateForm } from '@/features/app-partners/application-create-form';

const appsKey = ['me', 'app-partner', 'apps'] as const;

export default function PartnerAppsPage() {
  const client = useQueryClient();
  const apps = useQuery({ queryKey: appsKey, queryFn: () => appPartnersApi.listMyApps() });
  const submitForReview = useMutation({
    mutationFn: appPartnersApi.submitMyAppForReview,
    onSuccess: () => client.invalidateQueries({ queryKey: appsKey }),
  });

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Espace éditeur"
        title="Mes applications"
        description="Créez vos fiches SaaS, préparez leurs informations d’intégration et suivez leur publication dans le catalogue GUC."
      />
      <PartnerApplicationCreateForm />
      {submitForReview.isError && (
        <p
          className="border-destructive/30 text-destructive mb-4 rounded-lg border p-3 text-sm"
          role="alert"
        >
          {errorMessage(submitForReview.error)}
        </p>
      )}
      {submitForReview.isSuccess && (
        <p
          className="mb-4 rounded-lg border border-emerald-600/30 bg-emerald-600/5 p-3 text-sm text-emerald-700"
          role="status"
        >
          La fiche est en revue. Après décision, un email sera envoyé à l’adresse de votre compte
          partenaire.
        </p>
      )}

      {apps.isPending ? (
        <p className="text-muted-foreground rounded-xl border p-6 text-sm">
          Chargement du catalogue…
        </p>
      ) : apps.isError ? (
        <section className="border-destructive/30 rounded-xl border p-6" role="alert">
          <h2 className="font-semibold">Le catalogue n’a pas pu être chargé</h2>
          <p className="text-muted-foreground mt-2 text-sm">{errorMessage(apps.error)}</p>
          <button
            className="text-primary mt-4 text-sm font-medium underline"
            onClick={() => void apps.refetch()}
            type="button"
          >
            Réessayer
          </button>
        </section>
      ) : apps.data.length === 0 ? (
        <section className="rounded-xl border border-dashed p-8 text-center">
          <Blocks className="text-muted-foreground mx-auto size-8" aria-hidden="true" />
          <h2 className="mt-3 font-semibold">Aucune application enregistrée</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Votre première fiche apparaîtra ici. Elle ne sera publique qu’après validation par
            l’équipe GUC.
          </p>
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {apps.data.map((app) => (
            <article
              key={app.id}
              className="bg-card hover:border-primary/50 rounded-xl border p-5 transition-colors"
            >
              {app.cover_url && (
                <img
                  alt=""
                  className="mb-4 h-28 w-full rounded-lg border object-cover"
                  src={app.cover_url}
                />
              )}
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {app.logo_url ? (
                    <img
                      className="size-11 rounded-lg border object-cover"
                      src={app.logo_url}
                      alt=""
                    />
                  ) : (
                    <span className="bg-primary/10 text-primary grid size-11 place-items-center rounded-lg">
                      <Blocks className="size-5" aria-hidden="true" />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{app.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">{app.code}</span>
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-1 text-xs ${app.status === 'published' ? 'border-emerald-600/40 text-emerald-700' : app.status === 'in_review' ? 'border-amber-600/40 text-amber-700' : 'border-muted-foreground/30 text-muted-foreground'}`}
                >
                  {appStatus(app.status)}
                </span>
              </div>
              <p className="text-muted-foreground mt-4 line-clamp-3 text-sm">{app.summary}</p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <Link
                  className="text-primary inline-flex items-center gap-2 text-sm font-medium"
                  href={`${partnerPaths.apps}/${app.id}`}
                >
                  Voir le détail <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                {app.status === 'draft' && (
                  <button
                    className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium disabled:opacity-50"
                    disabled={submitForReview.isPending}
                    onClick={() => submitForReview.mutate(app.id)}
                    type="button"
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    Soumettre à l’admin
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </PageContainer>
  );
}

function appStatus(status: string): string {
  return (
    (
      {
        draft: 'Brouillon',
        in_review: 'En revue',
        published: 'Publié',
        suspended: 'Suspendu',
        retired: 'Retiré',
      } as Record<string, string>
    )[status] ?? status
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}
