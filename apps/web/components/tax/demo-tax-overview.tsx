import {
  ArrowRight,
  BadgeCheck,
  BookOpenCheck,
  CalendarClock,
  CircleAlert,
  FileCheck2,
  FileText,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

import { Link } from '@/i18n/navigation';
import { orgPaths } from '@/lib/constants/routes';
import {
  demoObligations,
  formatDemoAmount,
  DemoObligation,
  getObligationDisplayStatus,
} from '@/features/tax/obligations/demo-data';

const demoToday = '2026-11-18';

export function DemoTaxOverview({ organizationId }: { organizationId: string }) {
  const paths = orgPaths(organizationId);
  const openItems = demoObligations.filter((item) => item.status === 'open');
  const fiscalItems = demoObligations.filter((item) => !isCnps(item));
  const cnpsItems = demoObligations.filter(isCnps);
  const overdueCount = openItems.filter((item) => item.dueDate < demoToday).length;
  const upcoming = [...openItems].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4);
  const indicativeTotal = fiscalItems
    .filter((item) => item.status === 'open')
    .reduce((total, item) => total + (item.amount ?? 0), 0);

  return (
    <main className="max-w-360 mx-auto w-full space-y-6 px-4 py-6 md:px-6 lg:py-8">
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Link href={paths.dashboard} className="hover:text-foreground">
          Tableau de bord
        </Link>
        <span>/</span>
        <span>Fiscalité</span>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-primary text-sm font-medium">ESPACE FISCAL</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Situation fiscale
          </h1>
          <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
            Retrouvez vos obligations, dossiers de déclaration et estimations dans un seul espace.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={paths.taxObligationTypes}
            className="border-border bg-card hover:bg-muted inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium"
          >
            Types applicables <ArrowRight className="size-4" />
          </Link>
          <Link
            href={paths.taxObligations}
            className="bg-primary text-primary-foreground inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium hover:opacity-90"
          >
            Voir les obligations <ArrowRight className="size-4" />
          </Link>
        </div>
      </header>

      <section aria-label="Résumé fiscal" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={CalendarClock}
          label="Obligations ouvertes"
          value={String(openItems.length)}
          detail="Fiscal et social"
        />
        <Metric
          icon={CircleAlert}
          label="Échéances dépassées"
          value={String(overdueCount)}
          detail="À examiner"
          tone="amber"
        />
        <Metric
          icon={Wallet}
          label="Montants fiscaux indicatifs"
          value={formatDemoAmount(indicativeTotal)}
          detail="Somme des exemples ouverts · hors CNPS"
        />
        <Metric
          icon={ShieldCheck}
          label="Suivis CNPS"
          value={String(cnpsItems.length)}
          detail="Exemples sans montant officiel"
          tone="violet"
        />
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <article className="border-border bg-card text-card-foreground overflow-hidden rounded-xl border shadow-sm">
          <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
            <div>
              <h2 className="font-semibold">Prochaines échéances de démonstration</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Période, date prévue et dossier associé
              </p>
            </div>
            <Link
              href={paths.taxObligations}
              className="text-primary text-sm font-medium hover:underline"
            >
              Toutes les obligations
            </Link>
          </div>
          <div className="divide-border divide-y">
            {upcoming.map((item) => (
              <UpcomingObligation key={item.id} item={item} organizationId={organizationId} />
            ))}
          </div>
          <div className="border-border text-muted-foreground border-t bg-amber-500/5 px-5 py-3 text-xs leading-5">
            Les périodes, dates et montants affichés sont fictifs. Les règles et échéances
            applicables doivent être confirmées avant tout usage réel.
          </div>
        </article>

        <article className="border-border bg-card text-card-foreground rounded-xl border p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="bg-muted text-muted-foreground inline-flex size-10 shrink-0 items-center justify-center rounded-xl">
              <BadgeCheck className="size-5" />
            </span>
            <div>
              <h2 className="font-semibold">Régime fiscal</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Aucun régime n’est prérempli dans cette démonstration.
              </p>
            </div>
          </div>
          <p className="border-border bg-muted/20 text-muted-foreground mt-5 rounded-lg border border-dashed p-4 text-sm leading-6">
            Le dictionnaire prévoit un référentiel de régimes et une affectation datée à
            l’organisation. Le régime doit être confirmé avant de calculer ou présenter une
            obligation comme applicable.
          </p>
          <Link
            href={`${paths.tax}/organization-regime-assignments`}
            className="text-primary mt-4 inline-flex items-center gap-2 text-sm font-medium hover:underline"
          >
            Consulter les affectations <ArrowRight className="size-4" />
          </Link>
        </article>
      </section>

      <section aria-label="Modules fiscaux" className="grid gap-4 md:grid-cols-3">
        <ModuleCard
          href={paths.taxObligations}
          icon={CalendarClock}
          title="Obligations fiscales et CNPS"
          description={`${fiscalItems.length} exemples fiscaux et ${cnpsItems.length} suivis CNPS, avec périodes et échéances.`}
        />
        <ModuleCard
          href={paths.declarationCases}
          icon={FileCheck2}
          title="Déclarations"
          description="Accéder aux dossiers à préparer, en révision, transmis en simulation ou finalisés."
        />
        <ModuleCard
          href={paths.taxCalculations}
          icon={BookOpenCheck}
          title="Calculs fiscaux"
          description="Consulter les estimations, leurs périodes, leurs entrées et leur caractère de démonstration."
        />
      </section>

      <p className="text-muted-foreground text-center text-xs">
        Données de démonstration · aucune transmission à une administration
      </p>
    </main>
  );
}

function UpcomingObligation({
  item,
  organizationId,
}: {
  item: DemoObligation;
  organizationId: string;
}) {
  const paths = orgPaths(organizationId);
  const status = getObligationDisplayStatus(item);
  const date = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Douala',
  }).format(new Date(`${item.dueDate}T12:00:00`));
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-4">
      <span
        className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg ${isCnps(item) ? 'bg-violet-500/10 text-violet-700 dark:text-violet-400' : 'bg-primary/10 text-primary'}`}
      >
        {isCnps(item) ? <ShieldCheck className="size-4" /> : <FileText className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={`${paths.taxObligations}/${item.id}`}
          className="hover:text-primary block truncate text-sm font-medium"
        >
          {item.label}
        </Link>
        <p className="text-muted-foreground mt-1 text-xs">
          {item.period} · {isCnps(item) ? 'CNPS · suivi fictif' : 'Fiscal'}
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-medium tabular-nums">{date}</p>
        <p
          className={`mt-1 text-xs ${status === 'overdue' ? 'text-red-600 dark:text-red-400' : status === 'due-soon' ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}
        >
          {status === 'overdue'
            ? 'Date dépassée (simulation)'
            : status === 'due-soon'
              ? 'Échéance proche (simulation)'
              : 'Date de démonstration'}
        </p>
      </div>
      {item.declarationId && (
        <Link
          href={paths.declarationCaseDetail(item.declarationId)}
          aria-label={`Ouvrir le dossier ${item.declarationReference ?? ''}`}
          className="border-border hover:bg-accent inline-flex size-9 items-center justify-center rounded-lg border"
        >
          <ArrowRight className="size-4" />
        </Link>
      )}
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  detail,
  tone = 'neutral',
}: {
  icon: typeof CalendarClock;
  label: string;
  value: string;
  detail: string;
  tone?: 'neutral' | 'amber' | 'violet';
}) {
  const tones = {
    neutral: 'bg-muted text-muted-foreground',
    amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
  };
  return (
    <article className="border-border bg-card text-card-foreground rounded-xl border p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">{label}</p>
        <span
          className={`inline-flex size-9 items-center justify-center rounded-lg ${tones[tone]}`}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-4 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-muted-foreground mt-2 text-xs">{detail}</p>
    </article>
  );
}

function ModuleCard({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: typeof CalendarClock;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="border-border bg-card text-card-foreground hover:bg-accent/40 group rounded-xl border p-5 shadow-sm transition-colors"
    >
      <div className="flex items-center justify-between">
        <span className="bg-primary/10 text-primary inline-flex size-10 items-center justify-center rounded-lg">
          <Icon className="size-5" />
        </span>
        <ArrowRight className="text-muted-foreground size-4 transition-transform group-hover:translate-x-1" />
      </div>
      <h2 className="mt-4 font-semibold">{title}</h2>
      <p className="text-muted-foreground mt-2 text-sm leading-6">{description}</p>
    </Link>
  );
}

function isCnps(item: DemoObligation): boolean {
  return item.label.toLocaleLowerCase('fr').includes('cnps');
}
