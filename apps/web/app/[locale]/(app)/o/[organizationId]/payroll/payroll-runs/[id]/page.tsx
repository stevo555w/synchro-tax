import { notFound } from 'next/navigation';

import { Link } from '@/i18n/navigation';
import { demoCnpsEmployer, demoDeclarations } from '@/features/declarations/demo-data';
import { demoCnpsPayrollRuns } from '@/features/payroll/demo-data';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';
import { orgPaths } from '@/lib/constants/routes';

/**
 * Rôle : Page détail de `payroll_runs`. Affiche la ligne, son historique (audit_timeline) et les actions autorisées selon les permissions.
 *
 * Dépend de :
 *   - apps/web/features/payroll/payroll-runs/api.ts
 *   - apps/web/components/common/audit-timeline.tsx
 *
 * Ressources DB touchées : payroll_runs
 *
 * À implémenter :
 *   - export default async function PayrollRunsDetailPage({ params })
 *
 * À respecter :
 *   - Vérifier côté serveur que l'utilisateur a bien accès à cette ressource.
 *   - Afficher Not Found si la ressource n'existe pas OU n'est pas accessible (ne jamais révéler l'existence).
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
/**
 * Page détail — squelette.
 * À compléter avec les sections réelles + audit timeline.
 */
export default async function DetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId?: string; id: string }>;
}) {
  const { id, organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    const payrollRun = demoCnpsPayrollRuns.find((item) => item.id === id);
    if (!payrollRun) notFound();
    const declaration = demoDeclarations.find(
      (item) => item.cnpsDemo?.payrollRunId === payrollRun.id,
    );
    const paths = orgPaths(organizationId);
    const amount = (value: number) =>
      `${new Intl.NumberFormat('fr-FR').format(value)} ${payrollRun.currency}`;

    return (
      <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 md:px-6 lg:py-8">
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <Link href={paths.payrollRuns} className="hover:text-foreground">
            Paie
          </Link>
          <span>/</span>
          <span>{payrollRun.reference}</span>
        </div>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-primary text-sm font-medium">LOT DE PAIE · DÉMONSTRATION</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {payrollRun.reference}
            </h1>
            <p className="text-muted-foreground mt-2 text-sm">
              {payrollRun.period} · {demoCnpsEmployer.name}
            </p>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            Clôturé (fictif)
          </span>
        </header>
        <section className="grid gap-4 sm:grid-cols-2">
          <Metric label="Période" value={payrollRun.period} />
          <Metric label="Effectif" value={`${payrollRun.employeeCount} employés`} />
          <Metric label="Salaires bruts" value={amount(payrollRun.grossTotal)} />
          <Metric label="Retenues de paie" value={amount(payrollRun.deductionsTotal)} />
          <Metric label="Salaires nets" value={amount(payrollRun.netTotal)} />
        </section>
        <section className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-5">
          <h2 className="font-semibold">Données fictives</h2>
          <p className="text-muted-foreground mt-2 text-sm">
            {payrollRun.dataLabel}. Les retenues de paie ne correspondent pas à un calcul de
            cotisations CNPS.
          </p>
        </section>
        {declaration && (
          <section className="border-border bg-card text-card-foreground rounded-xl border p-5 shadow-sm">
            <h2 className="font-semibold">Déclaration CNPS associée</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Dossier de démonstration lié à cette période de paie.
            </p>
            <Link
              href={paths.declarationCaseDetail(declaration.id)}
              className="border-border hover:bg-accent mt-4 inline-flex items-center rounded-lg border px-3 py-2 text-sm font-medium"
            >
              Ouvrir {declaration.reference}
            </Link>
          </section>
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Détail</h1>
      <p className="text-muted-foreground text-sm">ID : {id} — À implémenter.</p>
    </main>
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
