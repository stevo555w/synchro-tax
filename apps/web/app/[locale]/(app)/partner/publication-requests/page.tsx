'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Clock3, PackageCheck } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { partnerPaths } from '@/lib/constants/routes';
import { appPartnersApi, type AppPartnerApplication } from '@/features/app-partners/api';

export default function PartnerPublicationRequestsPage() {
  const apps = useQuery({
    queryKey: ['me', 'app-partner', 'apps'],
    queryFn: () => appPartnersApi.listMyApps(),
  });

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Espace éditeur"
        title="Publication et revue"
        description="Suivez l’état réel des fiches éditeur et des décisions de publication disponibles dans le catalogue."
      />
      <section className="bg-card mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm">
        <div>
          <p className="font-medium">Soumission et suivi</p>
          <p className="text-muted-foreground mt-1">
            Créez une fiche ou soumettez un brouillon depuis vos applications. Les décisions et
            statuts ci-dessous viennent de l’API.
          </p>
        </div>
        <Link
          className="text-primary rounded-md border px-3 py-2 font-medium"
          href={partnerPaths.apps}
        >
          Gérer mes applications
        </Link>
      </section>

      {apps.isPending ? (
        <p className="text-muted-foreground rounded-xl border p-6 text-sm">
          Chargement des statuts de publication…
        </p>
      ) : apps.isError ? (
        <section className="border-destructive/30 rounded-xl border p-6" role="alert">
          <h2 className="font-semibold">Les statuts n’ont pas pu être chargés</h2>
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
          <PackageCheck className="text-muted-foreground mx-auto size-8" aria-hidden="true" />
          <h2 className="mt-3 font-semibold">Aucune fiche éditeur</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Les fiches qui seront rattachées à votre profil apparaîtront ici.
          </p>
        </section>
      ) : (
        <ul className="space-y-3">
          {apps.data.map((app) => (
            <PublicationRow key={app.id} app={app} />
          ))}
        </ul>
      )}
      <p className="text-muted-foreground mt-5 text-xs">
        Le backend ne prévoit pas d’état « refusé » ni de commentaire de revue. Une application
        publiée correspond à une revue approuvée ; les autres libellés reflètent directement les
        statuts enregistrés.
      </p>
    </PageContainer>
  );
}

function PublicationRow({ app }: { app: AppPartnerApplication }) {
  const status = publicationStatus(app.status);
  return (
    <li className="bg-card rounded-xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-semibold">{app.name}</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {app.code} · {app.kind}
          </p>
          <p className="text-muted-foreground mt-3 max-w-3xl text-sm">{app.summary}</p>
        </div>
        <span className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${status.className}`}>
          {status.label}
        </span>
      </div>
      <div className="text-muted-foreground mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="size-3.5" aria-hidden="true" />
          Mis à jour le {formatDate(app.updated_at)}
        </span>
        {app.reviewed_at && <span>Revue enregistrée le {formatDate(app.reviewed_at)}</span>}
        {app.homepage_url && (
          <a
            className="text-primary inline-flex items-center gap-1 underline"
            href={app.homepage_url}
            target="_blank"
            rel="noreferrer"
          >
            Site de l’application <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </a>
        )}
      </div>
    </li>
  );
}

function publicationStatus(status: AppPartnerApplication['status']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'draft':
      return { label: 'Brouillon', className: 'border-muted-foreground/30 text-muted-foreground' };
    case 'in_review':
      return {
        label: 'En revue',
        className: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      };
    case 'published':
      return {
        label: 'Approuvée · publiée',
        className: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300',
      };
    case 'suspended':
      return {
        label: 'Suspendue',
        className: 'border-destructive/30 bg-destructive/5 text-destructive',
      };
    case 'retired':
      return { label: 'Retirée', className: 'border-muted-foreground/30 text-muted-foreground' };
  }
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(value),
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}
