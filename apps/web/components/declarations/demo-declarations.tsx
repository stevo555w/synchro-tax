import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileCheck2,
  FileClock,
  FileText,
  Search,
  Send,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Link } from '@/i18n/navigation';
import {
  demoDocuments,
  demoDocumentKinds,
  formatDocumentSize,
} from '@/features/documents/demo-data';
import {
  declarationStatusLabels,
  demoDeclarations,
  formatDeclarationAmount,
  type DemoDeclaration,
} from '@/features/declarations/demo-data';
import { demoObligations } from '@/features/tax/obligation-types/table/organization-obligations/demo-data';
import { demoCnpsPayrollRuns } from '@/features/payroll/demo-data';
import { orgPaths } from '@/lib/constants/routes';
import { DeclarationDemoAction } from './declaration-demo-action';
import { DeclarationCreateDialog } from './declaration-create-dialog';

type DeclarationStatus = DemoDeclaration['status'];

function getDeclarationStatusLabel(declaration: DemoDeclaration): string {
  if (declaration.cnpsDemo && declaration.status === 'submitted') return 'Transmise (simulation)';
  if (declaration.cnpsDemo && declaration.status === 'accepted') return 'Acceptée (simulation)';
  if (declaration.cnpsDemo && declaration.status === 'rejected')
    return 'Correction demandée (simulation)';
  return declarationStatusLabels[declaration.status];
}

const paymentStatusLabels = {
  not_started: 'Non commencé',
  pending_demo: 'En attente (simulation)',
  paid_demo: 'Payé (simulation)',
  blocked_demo: 'Bloqué — correction requise',
} as const;

const statusStyles: Record<DeclarationStatus, string> = {
  draft: 'bg-muted text-muted-foreground',
  prepared: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  awaiting_review: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  ready: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400',
  submitting: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  submitted: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
  accepted: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  rejected: 'bg-red-500/10 text-red-700 dark:text-red-400',
  error: 'bg-red-500/10 text-red-700 dark:text-red-400',
  cancelled: 'bg-muted text-muted-foreground',
};

const statusIcons: Record<DeclarationStatus, LucideIcon> = {
  draft: FileText,
  prepared: FileCheck2,
  awaiting_review: FileClock,
  ready: CheckCircle2,
  submitting: Send,
  submitted: Send,
  accepted: CheckCircle2,
  rejected: CircleAlert,
  error: CircleAlert,
  cancelled: CircleAlert,
};

const statusOptions: Array<{ value: 'all' | DeclarationStatus; label: string }> = [
  { value: 'all', label: 'Tous les statuts' },
  { value: 'draft', label: 'Brouillon' },
  { value: 'prepared', label: 'Préparée' },
  { value: 'awaiting_review', label: 'En révision' },
  { value: 'submitted', label: 'Transmise' },
  { value: 'accepted', label: 'Acceptée' },
  { value: 'rejected', label: 'À corriger' },
];

export function DemoDeclarationsPage({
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
  const isCnpsView = type === 'cnps';
  const isFiscalView = type === 'fiscal';
  const scopedDeclarations = isCnpsView
    ? demoDeclarations.filter((item) => item.cnpsDemo)
    : isFiscalView
      ? demoDeclarations.filter((item) => !item.cnpsDemo)
      : demoDeclarations;
  const query = search.trim().toLocaleLowerCase('fr');
  const filtered = scopedDeclarations.filter((item) => {
    const matchesQuery =
      !query ||
      `${item.reference} ${item.obligation} ${item.period}`.toLocaleLowerCase('fr').includes(query);
    return matchesQuery && (status === 'all' || item.status === status);
  });
  const draftCount = scopedDeclarations.filter((item) =>
    ['draft', 'prepared'].includes(item.status),
  ).length;
  const reviewCount = scopedDeclarations.filter((item) => item.status === 'awaiting_review').length;
  const submittedCount = scopedDeclarations.filter((item) =>
    ['submitting', 'submitted'].includes(item.status),
  ).length;
  const finalizedCount = scopedDeclarations.filter((item) =>
    ['accepted', 'cancelled'].includes(item.status),
  ).length;
  const correctionCount = scopedDeclarations.filter(
    (item) => item.correctionRequest && !item.correctionRequest.resolved,
  ).length;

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
        <span>Déclarations</span>
      </div>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-primary text-sm font-medium">SUIVI DES DOSSIERS</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {isCnpsView
              ? 'Déclarations CNPS'
              : isFiscalView
                ? 'Déclarations fiscales'
                : 'Déclarations'}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {isCnpsView
              ? 'Suivi des dossiers sociaux liés aux périodes de paie.'
              : isFiscalView
                ? 'Suivi des déclarations fiscales par période et statut.'
                : 'Préparez, révisez et suivez vos dossiers jusqu’à leur confirmation.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DeclarationCreateDialog kind="fiscal" />
          <DeclarationCreateDialog kind="cnps" />
          <Link
            href={paths.declarationCases}
            aria-current={!isCnpsView && !isFiscalView ? 'page' : undefined}
            className={`border-border inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium ${!isCnpsView && !isFiscalView ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-accent'}`}
          >
            Toutes
          </Link>
          <Link
            href={`${paths.declarationCases}?type=fiscal`}
            aria-current={isFiscalView ? 'page' : undefined}
            className={`border-border inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium ${isFiscalView ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-accent'}`}
          >
            Déclarations fiscales
          </Link>
          <Link
            href={`${paths.declarationCases}?type=cnps`}
            aria-current={isCnpsView ? 'page' : undefined}
            className={`border-border inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium ${isCnpsView ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-accent'}`}
          >
            Déclarations CNPS
          </Link>
          <Link
            href={paths.taxObligations}
            className="border-border bg-card hover:bg-accent inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium"
          >
            <FileText className="size-4" /> Voir les obligations
          </Link>
        </div>
      </header>

      <section
        aria-label="Résumé des déclarations"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Summary
          label="À préparer"
          value={draftCount}
          detail="Brouillons et dossiers préparés"
          icon={FileText}
        />
        <Summary
          label="En révision"
          value={reviewCount}
          detail="Approbation interne attendue"
          icon={FileClock}
          tone="amber"
        />
        <Summary
          label="Transmises"
          value={submittedCount}
          detail="Confirmation officielle attendue"
          icon={Send}
          tone="blue"
        />
        <Summary
          label="Finalisées"
          value={finalizedCount}
          detail="Acceptées ou annulées"
          icon={CheckCircle2}
          tone="green"
        />
      </section>

      {correctionCount > 0 && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/5 p-4">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-500/10 text-red-600">
            <CircleAlert className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {correctionCount} dossier nécessite une correction
            </p>
            <p className="text-muted-foreground mt-0.5 text-sm">
              Consultez la demande et ajoutez la pièce ou l’information manquante.
            </p>
          </div>
          <span className="rounded-full bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400">
            Action requise
          </span>
        </section>
      )}

      <section className="border-border bg-card text-card-foreground overflow-hidden rounded-xl border shadow-sm">
        <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-semibold">
              {isCnpsView
                ? 'Dossiers CNPS'
                : isFiscalView
                  ? 'Dossiers fiscaux'
                  : 'Tous les dossiers'}
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              {isCnpsView
                ? 'Périodes, paies associées et état de chaque dossier.'
                : 'État courant et dernière activité connue'}
            </p>
          </div>
          <span className="border-border text-muted-foreground rounded-md border px-2.5 py-1 text-xs">
            {filtered.length} dossier{filtered.length === 1 ? '' : 's'}
          </span>
        </div>
        <form
          method="get"
          className="border-border bg-muted/25 flex flex-col gap-3 border-b p-4 sm:flex-row"
        >
          {(isCnpsView || isFiscalView) && <input type="hidden" name="type" value={type} />}
          <label className="relative flex-1">
            <span className="sr-only">Rechercher un dossier</span>
            <Search className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
            <input
              name="search"
              defaultValue={search}
              placeholder="Rechercher par référence, déclaration ou période"
              className="border-border bg-background focus:border-primary h-10 w-full rounded-lg border pl-9 pr-3 text-sm outline-none"
            />
          </label>
          <label className="relative">
            <span className="sr-only">Filtrer par statut</span>
            <select
              name="status"
              defaultValue={status}
              className="border-border bg-background focus:border-primary h-10 min-w-48 rounded-lg border px-3 text-sm outline-none"
            >
              {statusOptions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button className="border-border bg-background hover:bg-accent h-10 rounded-lg border px-4 text-sm font-medium">
            Filtrer
          </button>
        </form>
        <div className="overflow-x-auto">
          <table
            className={`w-full text-left text-sm ${isCnpsView ? 'min-w-[920px]' : 'min-w-[820px]'}`}
          >
            <thead className="bg-muted/40 text-muted-foreground text-xs uppercase tracking-wide">
              <tr>
                {isCnpsView ? (
                  <>
                    <th className="px-5 py-3 font-medium">Référence</th>
                    <th className="px-4 py-3 font-medium">Période</th>
                    <th className="px-4 py-3 font-medium">Échéance démo</th>
                    <th className="px-4 py-3 font-medium">Effectif</th>
                    <th className="px-4 py-3 font-medium">Montant indicatif</th>
                    <th className="px-5 py-3 font-medium">Statut</th>
                  </>
                ) : (
                  <>
                    <th className="px-5 py-3 font-medium">Référence</th>
                    <th className="px-4 py-3 font-medium">Déclaration</th>
                    <th className="px-4 py-3 font-medium">Période</th>
                    <th className="px-4 py-3 font-medium">Montant estimé</th>
                    <th className="px-4 py-3 font-medium">Statut</th>
                    <th className="px-5 py-3 font-medium">Dernière activité</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {filtered.map((item) =>
                isCnpsView ? (
                  <CnpsDeclarationRow key={item.id} item={item} organizationId={organizationId} />
                ) : (
                  <DeclarationRow key={item.id} item={item} organizationId={organizationId} />
                ),
              )}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-muted-foreground px-5 py-12 text-center text-sm">
                    Aucun dossier ne correspond à ces filtres.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="border-border text-muted-foreground border-t px-5 py-3 text-xs">
          Le statut « Acceptée » n’est confirmé officiellement que lorsqu’une référence externe et
          une preuve de confirmation sont enregistrées.
        </div>
      </section>
      <p className="text-muted-foreground text-center text-xs">
        Données de démonstration · dossiers et références fictifs
      </p>
    </main>
  );
}

function DeclarationRow({
  item,
  organizationId,
}: {
  item: DemoDeclaration;
  organizationId: string;
}) {
  const Icon = statusIcons[item.status];
  const paths = orgPaths(organizationId);
  const updated = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Douala',
  }).format(new Date(item.updatedAt));
  return (
    <tr className="hover:bg-muted/25 transition-colors">
      <td className="px-5 py-4">
        <Link
          href={paths.declarationCaseDetail(item.id)}
          className="text-primary font-semibold hover:underline"
        >
          {item.reference}
        </Link>
        {item.correctionRequest && !item.correctionRequest.resolved && (
          <span className="mt-1 block text-xs font-medium text-red-600">Correction demandée</span>
        )}
      </td>
      <td className="px-4 py-4">
        <span className="font-medium">{item.obligation}</span>
        <span className="text-muted-foreground mt-1 block text-xs">{item.eventSummary}</span>
      </td>
      <td className="text-muted-foreground px-4 py-4">{item.period}</td>
      <td className="px-4 py-4 font-medium tabular-nums">
        {item.cnpsDemo ? 'À calculer' : formatDeclarationAmount(item.amount)}
      </td>
      <td className="px-4 py-4">
        <span
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[item.status]}`}
        >
          <Icon className="size-3.5" />
          {getDeclarationStatusLabel(item)}
        </span>
      </td>
      <td className="text-muted-foreground px-5 py-4">{updated}</td>
    </tr>
  );
}

function CnpsDeclarationRow({
  item,
  organizationId,
}: {
  item: DemoDeclaration;
  organizationId: string;
}) {
  const paths = orgPaths(organizationId);
  const Icon = statusIcons[item.status];
  const obligation = demoObligations.find((entry) => entry.id === item.obligationId);
  const payrollRun = item.cnpsDemo
    ? demoCnpsPayrollRuns.find((entry) => entry.id === item.cnpsDemo?.payrollRunId)
    : undefined;
  const dueDate = obligation?.dueDate
    ? new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Africa/Douala',
      }).format(new Date(`${obligation.dueDate}T12:00:00`))
    : 'À confirmer';

  return (
    <tr className="hover:bg-muted/25 transition-colors">
      <td className="px-5 py-4">
        <Link
          href={paths.declarationCaseDetail(item.id)}
          className="text-primary font-semibold hover:underline"
        >
          {item.reference}
        </Link>
        <span className="text-muted-foreground mt-1 block text-xs">{item.eventSummary}</span>
      </td>
      <td className="text-muted-foreground px-4 py-4">{item.period}</td>
      <td className="text-muted-foreground px-4 py-4">{dueDate}</td>
      <td className="px-4 py-4">
        {payrollRun ? (
          <>
            <span className="font-medium tabular-nums">{payrollRun.employeeCount}</span>
            <span className="text-muted-foreground ml-1 text-xs">employés</span>
          </>
        ) : (
          '—'
        )}
      </td>
      <td className="text-muted-foreground px-4 py-4 font-medium">À valider</td>
      <td className="px-5 py-4">
        <span
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[item.status]}`}
        >
          <Icon className="size-3.5" />
          {getDeclarationStatusLabel(item)}
        </span>
      </td>
    </tr>
  );
}

export function DemoDeclarationDetail({
  declaration,
  organizationId,
}: {
  declaration: DemoDeclaration;
  organizationId: string;
}) {
  const paths = orgPaths(organizationId);
  const obligation = demoObligations.find((item) => item.id === declaration.obligationId);
  const payrollRun = declaration.cnpsDemo
    ? demoCnpsPayrollRuns.find((item) => item.id === declaration.cnpsDemo?.payrollRunId)
    : undefined;
  const declarationDocuments = demoDocuments.filter(
    (item) => item.target.type === 'declaration' && item.target.id === declaration.id,
  );
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-6 lg:py-8">
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Link
          href={paths.declarationCases}
          className="hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="size-4" /> Déclarations
        </Link>
        <span>/</span>
        <span>{declaration.reference}</span>
      </div>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-primary text-sm font-medium">DOSSIER DE DÉCLARATION</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {declaration.reference}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {declaration.obligation} · {declaration.period}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DeclarationDemoAction declaration={declaration} />
        </div>
      </header>
      <section className="grid gap-4 sm:grid-cols-3">
        <Metric label="Période" value={declaration.period} />
        <Metric
          label={declaration.cnpsDemo ? 'Cotisations' : 'Montant calculé'}
          value={declaration.cnpsDemo ? 'À définir' : formatDeclarationAmount(declaration.amount)}
        />
        <Metric
          label="Dernière mise à jour"
          value={new Intl.DateTimeFormat('fr-FR', {
            day: 'numeric',
            month: 'long',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Africa/Douala',
          }).format(new Date(declaration.updatedAt))}
        />
      </section>
      {declaration.cnpsDemo && (
        <section className="space-y-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              Dossier CNPS de démonstration
            </p>
            <h2 className="mt-1 font-semibold">Employeur et période de paie</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Metric label="Organisation employeur" value={declaration.cnpsDemo.employerName} />
            <Metric
              label="Numéro employeur masqué"
              value={declaration.cnpsDemo.employerNumberMasked}
            />
            <Metric label="Organisme" value={declaration.cnpsDemo.authority} />
            <Metric label="Période de paie liée" value={declaration.cnpsDemo.payrollPeriod} />
            <Metric
              label="Référence CNPS fictive"
              value={declaration.cnpsDemo.declarationReference}
            />
            <Metric
              label="État du paiement"
              value={paymentStatusLabels[declaration.cnpsDemo.paymentStatus]}
            />
          </div>
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {declaration.cnpsDemo.dataLabel}
          </p>
        </section>
      )}
      {declaration.cnpsDemo && (
        <section className="border-border bg-card text-card-foreground space-y-4 rounded-xl border p-5 shadow-sm">
          <div>
            <p className="text-primary text-xs font-semibold uppercase tracking-wide">
              Cotisations · aperçu indicatif
            </p>
            <h2 className="mt-1 font-semibold">Détail à valider</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Les règles et les taux applicables ne sont pas encore validés.
            </p>
          </div>
          <dl className="divide-border border-border divide-y rounded-lg border">
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="text-sm">Part employeur</dt>
              <dd className="text-muted-foreground text-sm font-medium">À valider</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="text-sm">Part salarié</dt>
              <dd className="text-muted-foreground text-sm font-medium">À valider</dd>
            </div>
            <div className="bg-muted/30 flex items-center justify-between gap-4 px-4 py-3">
              <dt className="text-sm font-semibold">Total indicatif</dt>
              <dd className="text-muted-foreground text-sm font-semibold">
                À calculer après validation
              </dd>
            </div>
          </dl>
          <p className="text-muted-foreground text-xs">
            Aucun taux, montant de cotisation ou total CNPS n’est inventé dans cette maquette.
          </p>
        </section>
      )}
      {declaration.cnpsDemo && payrollRun && (
        <section className="border-border bg-card text-card-foreground space-y-4 rounded-xl border p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-primary text-xs font-semibold uppercase tracking-wide">
                Paie associée · démonstration
              </p>
              <h2 className="mt-1 font-semibold">Récapitulatif de la période</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                {payrollRun.reference} · {payrollRun.period}
              </p>
            </div>
            <Link
              href={paths.payrollRunDetail(payrollRun.id)}
              className="border-border hover:bg-accent inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium"
            >
              Ouvrir le lot de paie <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="Employés" value={String(payrollRun.employeeCount)} />
            <Metric label="Salaires bruts" value={formatDeclarationAmount(payrollRun.grossTotal)} />
            <Metric
              label="Retenues de paie"
              value={formatDeclarationAmount(payrollRun.deductionsTotal)}
            />
            <Metric label="Salaires nets" value={formatDeclarationAmount(payrollRun.netTotal)} />
          </div>
          <p className="text-muted-foreground text-sm">
            {payrollRun.dataLabel}. Les retenues de paie affichées ne sont pas un calcul des
            cotisations CNPS. Aucun taux ni montant CNPS n’est calculé ou présenté comme officiel.
          </p>
        </section>
      )}
      {declaration.cnpsDemo && declarationDocuments.length > 0 && (
        <section className="border-border bg-card text-card-foreground overflow-hidden rounded-xl border shadow-sm">
          <div className="border-border border-b px-5 py-4">
            <div className="flex items-center gap-2">
              <FileText className="text-primary size-4" />
              <h2 className="font-semibold">Justificatifs de démonstration</h2>
            </div>
            <p className="text-muted-foreground mt-1 text-sm">
              Pièces fictives rattachées à ce dossier; elles ne valent pas justificatifs officiels.
            </p>
          </div>
          <ul className="divide-border divide-y">
            {declarationDocuments.map((document) => (
              <li key={document.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <span className="bg-muted text-muted-foreground inline-flex size-9 shrink-0 items-center justify-center rounded-lg">
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`${paths.documents}/documents/${document.id}`}
                    className="text-primary break-all text-sm font-medium hover:underline"
                  >
                    {document.filename}
                  </Link>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {demoDocumentKinds[document.kind]} · {formatDocumentSize(document.sizeBytes)} ·
                    Fictif
                  </p>
                </div>
                <Link
                  href={`${paths.documents}/documents/${document.id}`}
                  className="border-border hover:bg-accent inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm font-medium"
                >
                  Voir la pièce <ArrowRight className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {declaration.correctionRequest && !declaration.correctionRequest.resolved && (
        <section className="rounded-xl border border-red-500/25 bg-red-500/5 p-5">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-500/10 text-red-600">
              <CircleAlert className="size-4" />
            </span>
            <div>
              <p className="font-semibold">{declaration.correctionRequest.title}</p>
              <p className="text-muted-foreground mt-1 text-sm">
                {declaration.correctionRequest.detail}
              </p>
              <p className="text-muted-foreground mt-3 text-xs">
                Motif : {declaration.rejectionReason}
              </p>
            </div>
          </div>
        </section>
      )}
      <section className="border-border bg-card text-card-foreground rounded-xl border shadow-sm">
        <div className="border-border border-b px-5 py-4">
          <h2 className="font-semibold">Historique du dossier</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Événements et échanges associés au dossier.
          </p>
        </div>
        <ol className="space-y-0 px-5 py-2">
          {declaration.events.map((event, index) => (
            <li key={`${event.at}-${event.title}`} className="relative flex gap-3 py-4">
              <span className="relative flex w-5 shrink-0 justify-center">
                {index < declaration.events.length - 1 && (
                  <span className="bg-border absolute top-5 h-full w-px" />
                )}
                <span className="bg-primary ring-card relative mt-1 size-2.5 rounded-full ring-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{event.title}</p>
                  <time className="text-muted-foreground text-xs">
                    {new Intl.DateTimeFormat('fr-FR', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'Africa/Douala',
                    }).format(new Date(event.at))}
                  </time>
                </div>
                <p className="text-muted-foreground mt-1 text-sm">{event.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="border-border bg-card text-card-foreground rounded-xl border shadow-sm">
        <div className="border-border border-b px-5 py-4">
          <h2 className="font-semibold">Obligation associée</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Chaque dossier est rattaché à une obligation de l’organisation.
          </p>
        </div>
        <div className="p-5">
          {obligation ? (
            <Link
              href={`${paths.taxObligations}/${obligation.id}`}
              className="border-border hover:bg-accent flex items-center gap-3 rounded-lg border p-4"
            >
              <span className="bg-primary/8 text-primary inline-flex size-9 items-center justify-center rounded-lg">
                <FileText className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{obligation.label}</span>
                <span className="text-muted-foreground mt-1 block text-xs">
                  Période {obligation.period}
                </span>
              </span>
              <ArrowRight className="text-muted-foreground size-4" />
            </Link>
          ) : (
            <p className="text-muted-foreground text-sm">Aucune obligation correspondante.</p>
          )}
        </div>
      </section>
      {declaration.externalReference && (
        <p className="text-muted-foreground rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm">
          Référence de confirmation de démonstration :{' '}
          <span className="text-foreground font-medium">{declaration.externalReference}</span>.
          Cette valeur est fictive et ne prouve aucun dépôt officiel.
        </p>
      )}
      <p className="text-muted-foreground text-center text-xs">
        Données de démonstration · aucune transmission ni correction réelle
      </p>
    </main>
  );
}

function Summary({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  detail: string;
  icon: LucideIcon;
  tone?: 'neutral' | 'amber' | 'blue' | 'green';
}) {
  const iconTone = {
    neutral: 'bg-muted text-muted-foreground',
    amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
    green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  };
  return (
    <article className="border-border bg-card text-card-foreground rounded-xl border p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-muted-foreground text-sm">{label}</p>
        <span
          className={`inline-flex size-9 items-center justify-center rounded-lg ${iconTone[tone]}`}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tabular-nums">{value}</p>
      <p className="text-muted-foreground mt-2 text-xs">{detail}</p>
    </article>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article className="border-border bg-card text-card-foreground rounded-xl border p-5 shadow-sm">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-2 font-semibold tabular-nums">{value}</p>
    </article>
  );
}
