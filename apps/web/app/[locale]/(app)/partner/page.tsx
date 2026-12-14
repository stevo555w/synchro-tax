'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Blocks,
  CreditCard,
  Download,
  PlugZap,
  Send,
  type LucideIcon,
} from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { partnerPaths } from '@/lib/constants/routes';
import { appPartnersApi, type AppPartnerActivityApplication } from '@/features/app-partners/api';

const areas = [
  {
    href: partnerPaths.apps,
    title: 'Applications SaaS',
    description: 'Consultez les fiches éditeur et leurs versions.',
    icon: Blocks,
  },
  {
    href: partnerPaths.integrations,
    title: 'Intégrations',
    description: 'Retrouvez les identifiants publics et paramètres techniques.',
    icon: PlugZap,
  },
  {
    href: partnerPaths.publicationRequests,
    title: 'Publication et revue',
    description: 'Suivez les états réellement enregistrés pour vos fiches.',
    icon: Send,
  },
];

export default function PartnerHomePage() {
  const activity = useQuery({
    queryKey: ['me', 'app-partner', 'activity'],
    queryFn: () => appPartnersApi.getMyActivity(),
  });
  const apps = activity.data?.applications ?? [];
  const activeInstallations = sum(apps, (app) => app.installations.active);
  const pendingInstallations = sum(apps, (app) => app.installations.pending);
  const activeSubscriptions = sum(apps, (app) => app.subscriptions.active);
  const recentEvents = sum(apps, (app) => app.events_last_30_days);

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Espace éditeur"
        title="Bienvenue dans votre espace partenaire"
        description="Suivez l’activité de vos applications éditeur et accédez à leurs informations de publication et d’intégration."
      />

      {activity.isPending ? (
        <p className="text-muted-foreground mb-6 rounded-xl border p-5 text-sm">
          Chargement des indicateurs…
        </p>
      ) : activity.isError ? (
        <section className="border-destructive/30 mb-6 rounded-xl border p-5" role="alert">
          <h2 className="font-semibold">L’activité n’a pas pu être chargée</h2>
          <p className="text-muted-foreground mt-1 text-sm">{errorMessage(activity.error)}</p>
          <button
            className="text-primary mt-3 text-sm font-medium underline"
            onClick={() => void activity.refetch()}
            type="button"
          >
            Réessayer
          </button>
        </section>
      ) : (
        <section aria-label="Indicateurs d’activité" className="mb-8">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric icon={Download} label="Installations actives" value={activeInstallations} />
            <Metric icon={Activity} label="Installations en attente" value={pendingInstallations} />
            <Metric icon={CreditCard} label="Abonnements actifs" value={activeSubscriptions} />
            <Metric icon={Activity} label="Événements · 30 jours" value={recentEvents} />
          </div>
          <p className="text-muted-foreground mt-2 text-xs">
            Données agrégées depuis les installations et événements enregistrés dans GUC. Les
            revenus, commissions et utilisateurs actifs ne sont pas fournis par une route
            disponible.
          </p>
          <div className="bg-card mt-5 rounded-xl border p-5">
            <h2 className="font-semibold">Activité par application</h2>
            {apps.length === 0 ? (
              <p className="text-muted-foreground mt-3 text-sm">
                Aucune application éditeur n’est encore rattachée à ce compte.
              </p>
            ) : (
              <ul className="mt-3 divide-y">
                {apps.map((app) => (
                  <AppActivity key={app.app_id} app={app} />
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {areas.map(({ href, title, description, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="bg-card hover:border-primary/50 hover:bg-muted/30 group rounded-xl border p-5 transition-colors"
          >
            <Icon className="text-primary size-5" aria-hidden="true" />
            <h2 className="mt-4 flex items-center gap-2 font-semibold">
              {title}
              <ArrowRight
                className="size-4 opacity-0 transition-opacity group-hover:opacity-100"
                aria-hidden="true"
              />
            </h2>
            <p className="text-muted-foreground mt-2 text-sm">{description}</p>
          </Link>
        ))}
      </div>
    </PageContainer>
  );
}

function Metric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number }) {
  return (
    <article className="bg-card rounded-xl border p-4">
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Icon className="text-primary size-4" aria-hidden="true" />
        {label}
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{value.toLocaleString('fr-FR')}</p>
    </article>
  );
}

function AppActivity({ app }: { app: AppPartnerActivityApplication }) {
  const latest = app.recent_activity.slice(0, 4);
  return (
    <li className="grid gap-3 py-4 lg:grid-cols-[minmax(12rem,1fr)_repeat(3,minmax(8rem,auto))_minmax(15rem,1.5fr)] lg:items-start">
      <div className="min-w-0">
        <p className="truncate font-medium">{app.app_name}</p>
        <p className="text-muted-foreground text-xs">{app.app_code}</p>
      </div>
      <SmallStat
        label="Installations"
        value={`${app.installations.active} actives · ${app.installations.pending} en attente · ${app.installations.suspended} suspendues`}
      />
      <SmallStat
        label="Abonnements"
        value={`${app.subscriptions.active} actifs · ${app.subscriptions.pending} en attente · ${app.subscriptions.cancelled} annulés · ${app.subscriptions.expired} expirés`}
      />
      <SmallStat label="Historique" value={`${app.installations.uninstalled} désinstallées`} />
      <div>
        <p className="text-muted-foreground text-xs font-medium">Événements récents</p>
        {latest.length ? (
          <ul className="mt-1 space-y-1">
            {latest.map((event) => (
              <li
                key={`${event.event_type}-${event.activity_day}`}
                className="text-muted-foreground text-xs"
              >
                {eventLabel(event.event_type)} · {event.event_count} ·{' '}
                {formatDate(event.activity_day)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground mt-1 text-xs">Aucun événement sur 30 jours.</p>
        )}
      </div>
    </li>
  );
}

function SmallStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-sm">{value}</p>
    </div>
  );
}

function eventLabel(event: string): string {
  const labels: Record<string, string> = {
    installed: 'Installation créée',
    scopes_updated: 'Portées modifiées',
    activated: 'Activation',
    suspended: 'Suspendue',
    resumed: 'Reprise',
    uninstalled: 'Désinstallation',
    token_created: 'Jeton créé',
    token_revoked: 'Jeton révoqué',
    webhook_disabled: 'Webhook désactivé',
  };
  return labels[event] ?? event;
}

function sum(
  apps: AppPartnerActivityApplication[],
  getValue: (app: AppPartnerActivityApplication) => number,
): number {
  return apps.reduce((total, app) => total + getValue(app), 0);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(value),
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur est survenue. Réessayez.';
}
