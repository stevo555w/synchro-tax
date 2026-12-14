import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileText,
  Filter,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Link } from '@/i18n/navigation';
import {
  formatDemoAmount,
  getObligationDisplayStatus,
  type DemoObligation,
  demoObligations,
} from '@/features/tax/obligation-types/table/organization-obligations/demo-data';
import { orgPaths } from '@/lib/constants/routes';

type DisplayStatus = ReturnType<typeof getObligationDisplayStatus>;

const statusLabels: Record<DisplayStatus, string> = {
  overdue: 'En retard',
  'due-soon': 'Échéance proche',
  open: 'À venir',
  completed: 'Terminée',
  waived: 'Dispensée',
};

const statusClasses: Record<DisplayStatus, string> = {
  overdue: 'bg-red-500/10 text-red-700 dark:text-red-400',
  'due-soon': 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  open: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  completed: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  waived: 'bg-muted text-muted-foreground',
};

const statusIcons = {
  overdue: CircleAlert,
  'due-soon': Clock3,
  open: CalendarClock,
  completed: CheckCircle2,
  waived: ShieldCheck,
};

export function DemoObligationsPage({
  organizationId,
  search = '',
  status = 'all',
  type = 'all',
}: {
  organizationId: string;
  search?: string;
  status?: string;
  type?: string;
}) {
  const paths = orgPaths(organizationId);
  const fiscalObligations = demoObligations.filter((item) => !isCnpsObligation(item));
  const cnpsObligations = demoObligations.filter(isCnpsObligation);
  const query = search.trim().toLocaleLowerCase('fr');
  const filtered = demoObligations.filter((item) => {
    const state = getObligationDisplayStatus(item);
    const matchesSearch =
      !query ||
      `${item.label} ${item.period} ${item.declarationReference ?? ''}`
        .toLocaleLowerCase('fr')
        .includes(query);
    const matchesStatus = status === 'all' || state === status;
    const matchesType =
      type === 'all' || (type === 'cnps' ? isCnpsObligation(item) : !isCnpsObligation(item));
    return matchesSearch && matchesStatus && matchesType;
  });
  const overdueCount = demoObligations.filter(
    (item) => getObligationDisplayStatus(item) === 'overdue',
  ).length;
  const dueSoonCount = demoObligations.filter(
    (item) => getObligationDisplayStatus(item) === 'due-soon',
  ).length;
  const openCount = demoObligations.filter((item) =>
    ['overdue', 'due-soon', 'open'].includes(getObligationDisplayStatus(item)),
  ).length;
  const completedCount = demoObligations.filter((item) => item.status === 'completed').length;

  return (
    <main className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 md:px-6 lg:py-8">
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Link
          href={paths.dashboard}
          className="hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="size-4" /> Tableau de bord
        </Link>
        <span>/</span>
        <span>Obligations fiscales</span>
      </div>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-primary text-sm font-medium">SUIVI FISCAL ET SOCIAL</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Obligations</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Retrouvez les échéances fiscales et les cotisations sociales CNPS, avec leur période et
            leur dossier associé.
          </p>
        </div>
        <Link
          href={paths.declarationCases}
          className="bg-primary text-primary-foreground inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium hover:opacity-90"
        >
          <FileText className="size-4" /> Voir les déclarations
        </Link>
      </header>

      <section
        aria-label="Résumé des obligations fiscales et CNPS"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"
      >
        <SummaryCard
          label="Total des obligations"
          value={String(demoObligations.length)}
          detail="Fiscal et social"
          icon={CalendarClock}
        />
        <SummaryCard
          label="Obligations fiscales"
          value={String(fiscalObligations.length)}
          detail="Impôts et taxes"
          icon={FileText}
        />
        <SummaryCard
          label="Obligations CNPS"
          value={String(cnpsObligations.length)}
          detail="Cotisations sociales"
          icon={ShieldCheck}
          tone="violet"
        />
        <SummaryCard
          label="En retard"
          value={String(overdueCount)}
          detail="Échéance dépassée"
          icon={CircleAlert}
          tone="red"
        />
        <SummaryCard
          label="À traiter"
          value={String(openCount)}
          detail={`${dueSoonCount} échéance${dueSoonCount === 1 ? '' : 's'} proche${dueSoonCount === 1 ? '' : 's'} · ${completedCount} terminée${completedCount === 1 ? '' : 's'}`}
          icon={CheckCircle2}
          tone="green"
        />
      </section>

      <ActivityTaxGuide />

      <section className="border-border bg-card text-card-foreground overflow-hidden rounded-xl border shadow-sm">
        <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-semibold">Échéances fiscales et sociales</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Période, échéance, montant indicatif et déclaration liée
            </p>
          </div>
          <span className="border-border text-muted-foreground rounded-md border px-2.5 py-1 text-xs">
            {filtered.length} résultat{filtered.length === 1 ? '' : 's'}
          </span>
        </div>
        <form
          method="get"
          className="border-border bg-muted/25 flex flex-col gap-3 border-b p-4 sm:flex-row"
        >
          <label className="relative flex-1">
            <span className="sr-only">Rechercher une obligation</span>
            <Search className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
            <input
              name="search"
              defaultValue={search}
              placeholder="Rechercher par obligation, période ou dossier"
              className="border-border bg-background focus:border-primary h-10 w-full rounded-lg border pl-9 pr-3 text-sm outline-none"
            />
          </label>
          <label className="sr-only" htmlFor="obligation-type">
            Type d’obligation
          </label>
          <select
            id="obligation-type"
            name="type"
            defaultValue={type}
            className="border-border bg-background focus:border-primary h-10 min-w-48 rounded-lg border px-3 text-sm outline-none"
          >
            <option value="all">Fiscal et CNPS</option>
            <option value="fiscal">Obligations fiscales</option>
            <option value="cnps">Obligations CNPS</option>
          </select>
          <label className="relative">
            <span className="sr-only">Filtrer par statut</span>
            <Filter className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
            <select
              name="status"
              defaultValue={status}
              className="border-border bg-background focus:border-primary h-10 min-w-48 appearance-none rounded-lg border pl-9 pr-8 text-sm outline-none"
            >
              <option value="all">Tous les statuts</option>
              <option value="overdue">En retard</option>
              <option value="due-soon">Échéance proche</option>
              <option value="open">À venir</option>
              <option value="completed">Terminée</option>
              <option value="waived">Dispensée</option>
            </select>
          </label>
          <button className="border-border bg-background hover:bg-accent h-10 rounded-lg border px-4 text-sm font-medium">
            Filtrer
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs uppercase tracking-wide">
              <tr>
                <th className="px-5 py-3 font-medium">Obligation</th>
                <th className="px-4 py-3 font-medium">Nature</th>
                <th className="px-4 py-3 font-medium">Période</th>
                <th className="px-4 py-3 font-medium">Échéance / suivi</th>
                <th className="px-4 py-3 font-medium">Montant estimé</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-5 py-3 font-medium">Dossier associé</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {filtered.map((item) => (
                <ObligationRow key={item.id} item={item} organizationId={organizationId} />
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-muted-foreground px-5 py-12 text-center text-sm">
                    Aucune obligation ne correspond à ces filtres.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="border-border text-muted-foreground flex flex-wrap items-start gap-2 border-t px-5 py-3 text-xs">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
          <p>
            Les montants et dates de cette liste sont fictifs. Le statut « En retard » est dérivé de
            la date d’échéance de démonstration. Les échéances légales dépendent du régime et
            doivent être validées avant usage.
          </p>
        </div>
      </section>
      <p className="text-muted-foreground text-center text-xs">
        Données de démonstration · valeurs fictives au 18 novembre 2026
      </p>
    </main>
  );
}

function ActivityTaxGuide() {
  const references = [
    {
      title: 'IGS · activité d’élevage',
      trigger:
        'À examiner pour une personne physique agropastorale hors régime du réel, avec un chiffre d’affaires annuel HT inférieur à 50 millions FCFA, selon le classeur.',
      rate: 'Barème annuel par tranches : 20 000 à 2 000 000 FCFA; réduction de moitié indiquée en cas d’adhésion à un CGA.',
      reference: 'Fiscalité locale 2025, art. C38–C40 · CGI 2025, art. 122',
    },
    {
      title: 'TVA et impôts de l’activité',
      trigger:
        'Les opérations de vente et les prestations se vérifient selon le régime de l’entreprise et la nature précise du bien ou du service.',
      rate: 'Aucun taux unique attribué à l’élevage dans le classeur; certaines exonérations dépendent du produit ou de l’équipement.',
      reference: 'CGI 2025 · régime d’imposition et annexes TVA',
    },
    {
      title: 'Droit d’abattage',
      trigger:
        'Concerne le boucher et l’abattage dans les conditions prévues; payable avant l’abattage selon le classeur.',
      rate: 'Bovins / équins : plafond indicatif de 2 500 FCFA par tête.',
      reference: 'Loi n° 2024/020, art. C92–C94',
    },
    {
      title: 'Transit / transhumance',
      trigger:
        'À vérifier lorsque le bétail provient d’un État limitrophe et traverse une commune.',
      rate: 'Bovins / équins : fourchette indicative de 1 000 à 2 000 FCFA par tête et par commune.',
      reference: 'Loi n° 2024/020, art. C111–C112',
    },
  ];
  return (
    <section
      aria-labelledby="activity-tax-title"
      className="border-border bg-card text-card-foreground overflow-hidden rounded-xl border shadow-sm"
    >
      <div className="border-border flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
        <div>
          <p className="text-primary text-xs font-semibold uppercase tracking-wide">
            Repères liés à l’activité
          </p>
          <h2 id="activity-tax-title" className="mt-1 font-semibold">
            Élevage, marché et transformation
          </h2>
          <p className="text-muted-foreground mt-1 max-w-3xl text-sm">
            Le classeur « Tama Legrand » distingue les taxes liées à certaines opérations des impôts
            généraux. Une obligation ne s’applique pas automatiquement à toute entreprise du
            secteur.
          </p>
        </div>
        <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
          À confirmer selon l’activité
        </span>
      </div>
      <div className="divide-border grid divide-y md:grid-cols-2 md:divide-x md:divide-y-0 xl:grid-cols-4">
        {references.map((item) => (
          <article key={item.title} className="space-y-3 p-5">
            <div className="flex items-start gap-2">
              <span className="bg-primary/8 text-primary mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg">
                <FileText className="size-4" />
              </span>
              <h3 className="font-semibold">{item.title}</h3>
            </div>
            <p className="text-muted-foreground text-sm leading-relaxed">{item.trigger}</p>
            <p className="bg-muted/50 rounded-lg p-3 text-sm font-medium">{item.rate}</p>
            <p className="text-muted-foreground text-xs">{item.reference}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ObligationRow({ item, organizationId }: { item: DemoObligation; organizationId: string }) {
  const paths = orgPaths(organizationId);
  const state = getObligationDisplayStatus(item);
  const isCnps = isCnpsObligation(item);
  const Icon = statusIcons[state];
  const dueDate = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Douala',
  }).format(new Date(`${item.dueDate}T12:00:00`));
  return (
    <tr className="hover:bg-muted/25 transition-colors">
      <td className="px-5 py-4">
        <Link
          href={`${paths.taxObligations}/${item.id}`}
          className="hover:text-primary font-medium hover:underline"
        >
          {item.label}
        </Link>
        <span className="text-muted-foreground mt-1 block text-xs">
          {item.trackingLabel ?? (isCnps ? 'Cotisations sociales' : 'Échéance fiscale')}
        </span>
      </td>
      <td className="px-4 py-4">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${isCnps ? 'bg-violet-500/10 text-violet-700 dark:text-violet-400' : 'bg-blue-500/10 text-blue-700 dark:text-blue-400'}`}
        >
          {isCnps ? <ShieldCheck className="size-3.5" /> : <FileText className="size-3.5" />}
          {isCnps ? 'CNPS' : 'Fiscal'}
        </span>
      </td>
      <td className="text-muted-foreground px-4 py-4">{item.period}</td>
      <td className="px-4 py-4 tabular-nums">{dueDate}</td>
      <td className="px-4 py-4 font-medium tabular-nums">{formatDemoAmount(item.amount)}</td>
      <td className="px-4 py-4">
        <span
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusClasses[state]}`}
        >
          <Icon className="size-3.5" />
          {statusLabels[state]}
        </span>
      </td>
      <td className="px-5 py-4">
        {item.declarationId && item.declarationReference ? (
          <Link
            href={paths.declarationCaseDetail(item.declarationId)}
            className="text-primary inline-flex items-center gap-1.5 font-medium hover:underline"
          >
            {item.declarationReference}
            <ArrowRight className="size-3.5" />
            <span className="sr-only">({item.declarationStatus})</span>
          </Link>
        ) : (
          <span className="text-muted-foreground text-xs">Aucun dossier lié</span>
        )}
      </td>
    </tr>
  );
}

function isCnpsObligation(item: DemoObligation): boolean {
  return item.label.toLocaleLowerCase('fr').includes('cnps');
}

export function DemoObligationDetail({
  obligation,
  organizationId,
}: {
  obligation: DemoObligation;
  organizationId: string;
}) {
  const paths = orgPaths(organizationId);
  const state = getObligationDisplayStatus(obligation);
  const Icon = statusIcons[state];
  const dueDate = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Douala',
  }).format(new Date(`${obligation.dueDate}T12:00:00`));
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-6 lg:py-8">
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Link
          href={paths.taxObligations}
          className="hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="size-4" /> Obligations fiscales
        </Link>
        <span>/</span>
        <span>Détail</span>
      </div>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-primary text-sm font-medium">FICHE D’OBLIGATION</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {obligation.label}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Période concernée : {obligation.period}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${statusClasses[state]}`}
        >
          <Icon className="size-4" />
          {statusLabels[state]}
        </span>
      </header>
      <section className="grid gap-4 sm:grid-cols-3">
        <DetailMetric label="Période" value={obligation.period} />
        <DetailMetric label="Date d’échéance" value={dueDate} />
        <DetailMetric label="Montant estimé" value={formatDemoAmount(obligation.amount)} />
      </section>
      <section className="border-border bg-card text-card-foreground rounded-xl border shadow-sm">
        <div className="border-border border-b px-5 py-4">
          <h2 className="font-semibold">Dossier de déclaration</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Dossier lié à cette obligation, s’il a été créé.
          </p>
        </div>
        <div className="p-5">
          {obligation.declarationId && obligation.declarationReference ? (
            <Link
              href={paths.declarationCaseDetail(obligation.declarationId)}
              className="border-border hover:bg-accent flex flex-wrap items-center gap-3 rounded-lg border p-4 transition-colors"
            >
              <span className="bg-primary/8 text-primary inline-flex size-10 items-center justify-center rounded-lg">
                <FileText className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {obligation.declarationReference}
                </span>
                <span className="text-muted-foreground mt-1 block text-xs">
                  Déclaration · {obligation.declarationStatus}
                </span>
              </span>
              <ArrowRight className="text-muted-foreground size-4" />
            </Link>
          ) : (
            <p className="border-border text-muted-foreground rounded-lg border border-dashed p-5 text-sm">
              {obligation.note ??
                'Aucun dossier de déclaration n’est encore associé à cette obligation.'}
            </p>
          )}
        </div>
      </section>
      <section className="border-border bg-muted/30 text-muted-foreground rounded-xl border p-4 text-sm">
        <p className="text-foreground font-medium">À propos du montant et du statut</p>
        <p className="mt-1">
          Le montant affiché est une estimation fictive provenant du calcul fiscal associé. Le
          statut « En retard » est déterminé à partir de la date d’échéance lorsque l’obligation est
          encore ouverte.
        </p>
      </section>
      <p className="text-muted-foreground text-center text-xs">
        Donnée de démonstration · aucune transmission officielle
      </p>
    </main>
  );
}

export function DemoDeclarationCaseDetail({
  obligation,
  organizationId,
}: {
  obligation: DemoObligation;
  organizationId: string;
}) {
  const paths = orgPaths(organizationId);
  if (!obligation.declarationReference) return null;
  const state = getObligationDisplayStatus(obligation);
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-6 lg:py-8">
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Link
          href={`${paths.taxObligations}/${obligation.id}`}
          className="hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="size-4" /> Obligation associée
        </Link>
        <span>/</span>
        <span>Dossier</span>
      </div>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-primary text-sm font-medium">DOSSIER DE DÉCLARATION</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {obligation.declarationReference}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {obligation.label} · {obligation.period}
          </p>
        </div>
        <span className="bg-muted text-foreground rounded-full px-3 py-1.5 text-sm font-medium">
          {obligation.declarationStatus}
        </span>
      </header>
      <section className="grid gap-4 sm:grid-cols-3">
        <DetailMetric label="Obligation" value={obligation.label} />
        <DetailMetric
          label="Échéance"
          value={new Intl.DateTimeFormat('fr-FR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Africa/Douala',
          }).format(new Date(`${obligation.dueDate}T12:00:00`))}
        />
        <DetailMetric label="Montant estimé" value={formatDemoAmount(obligation.amount)} />
      </section>
      <section className="border-border bg-card text-card-foreground rounded-xl border shadow-sm">
        <div className="border-border border-b px-5 py-4">
          <h2 className="font-semibold">État du dossier</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Aperçu des informations liées à l’obligation.
          </p>
        </div>
        <div className="grid gap-5 p-5 sm:grid-cols-2">
          <Field label="Référence du dossier" value={obligation.declarationReference} />
          <Field label="État de l’obligation" value={statusLabels[state]} />
          <Field label="Période déclarée" value={obligation.period} />
          <Field
            label="Transmission officielle"
            value="Aperçu fictif · aucune transmission réelle"
          />
        </div>
      </section>
      <p className="text-muted-foreground text-center text-xs">
        Dossier de démonstration · aucune donnée officielle ni transmission réelle
      </p>
    </main>
  );
}

function SummaryCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'blue',
}: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: 'blue' | 'red' | 'amber' | 'green' | 'violet';
}) {
  const colors = {
    blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
    red: 'bg-red-500/10 text-red-700 dark:text-red-400',
    amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
  };
  return (
    <article className="border-border bg-card text-card-foreground rounded-xl border p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-muted-foreground text-sm">{label}</p>
        <span
          className={`inline-flex size-9 items-center justify-center rounded-lg ${colors[tone]}`}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tabular-nums">{value}</p>
      <p className="text-muted-foreground mt-2 text-xs">{detail}</p>
    </article>
  );
}

function DetailMetric({ label, value }: { label: string; value: string }) {
  return (
    <article className="border-border bg-card text-card-foreground rounded-xl border p-5 shadow-sm">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-2 font-semibold tabular-nums">{value}</p>
    </article>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground text-xs font-medium">{label}</p>
      <p className="mt-1 break-words text-sm font-medium">{value}</p>
    </div>
  );
}
