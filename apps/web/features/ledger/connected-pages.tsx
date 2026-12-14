'use client';

import * as React from 'react';
import { BookOpen, CircleAlert } from 'lucide-react';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { RouteLoadingState } from '@/components/layout/route-loading-state';
import { ErrorState } from '@/components/common/error-state';
import { useAccountingEntriesDashboard } from '@/features/accounting/hooks';
import { Link } from '@/i18n/navigation';

type RouteProps = { params: Promise<{ organizationId: string }> };

function localDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function money(value: string) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number(value));
}

export function LedgerOverviewPage({ params }: RouteProps) {
  const { organizationId } = React.use(params);
  const today = localDate(new Date());
  const [periodFrom, setPeriodFrom] = React.useState(`${new Date().getFullYear()}-01-01`);
  const [periodTo, setPeriodTo] = React.useState(today);
  const query = useAccountingEntriesDashboard(organizationId, { periodFrom, periodTo });

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow="Comptabilité générale"
        title="Grand livre"
        description="Balance agrégée calculée par l’API comptable pour la période sélectionnée. Les mouvements détaillés par journal ne sont pas encore exposés par le backend Ledger."
        actions={
          <Link
            className="inline-flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm"
            href={`/o/${organizationId}/ledger/journal-entries`}
          >
            <BookOpen className="size-4" />
            Écritures comptables
          </Link>
        }
      />

      <section className="bg-card mb-6 grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">
          Du
          <input
            className="bg-background rounded-md border px-3 py-2"
            type="date"
            value={periodFrom}
            max={periodTo}
            onChange={(event) => setPeriodFrom(event.target.value)}
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          Au
          <input
            className="bg-background rounded-md border px-3 py-2"
            type="date"
            value={periodTo}
            min={periodFrom}
            max={today}
            onChange={(event) => setPeriodTo(event.target.value)}
          />
        </label>
      </section>

      {query.isPending ? (
        <RouteLoadingState variant="centered" label="Chargement de la balance…" />
      ) : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} variant="inline" />
      ) : null}
      {query.data ? (
        <>
          <section className="mb-6 grid gap-4 sm:grid-cols-3">
            <Summary label="Total recettes" value={query.data.totals.totalIncome} />
            <Summary label="Total dépenses" value={query.data.totals.totalExpenses} />
            <Summary label="Net" value={query.data.totals.totalNet} />
          </section>
          <section className="bg-card overflow-hidden rounded-xl border">
            <div className="border-b px-5 py-4">
              <h2 className="font-semibold">Balance des comptes</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Du {periodFrom} au {periodTo}
              </p>
            </div>
            {query.data.trialBalance.length === 0 ? (
              <p className="text-muted-foreground p-6 text-sm">
                Aucune ligne de balance pour cette période.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-muted/40 text-muted-foreground text-xs uppercase">
                    <tr>
                      <th className="px-5 py-3">Compte</th>
                      <th className="px-4 py-3 text-right">Débit</th>
                      <th className="px-4 py-3 text-right">Crédit</th>
                      <th className="px-5 py-3 text-right">Solde</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {query.data.trialBalance.map((row) => (
                      <tr key={row.ledgerAccountId}>
                        <td className="px-5 py-4">
                          <span className="font-mono font-medium">{row.number}</span>
                          <span className="ml-3">{row.label}</span>
                        </td>
                        <td className="px-4 py-4 text-right tabular-nums">
                          {money(row.totalDebit)}
                        </td>
                        <td className="px-4 py-4 text-right tabular-nums">
                          {money(row.totalCredit)}
                        </td>
                        <td className="px-5 py-4 text-right font-medium tabular-nums">
                          {money(row.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </PageContainer>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <article className="bg-card rounded-xl border p-5">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-2 text-xl font-semibold tabular-nums">{money(value)}</p>
      <p className="text-muted-foreground text-xs">XAF · période sélectionnée</p>
    </article>
  );
}

export function LedgerUnavailablePage({
  title,
  params: _params,
}: {
  title: string;
  params?: RouteProps['params'];
}) {
  return (
    <PageContainer as="main" size="default">
      <PageHeader
        eyebrow="Comptabilité générale"
        title={title}
        description="Cette vue attend un endpoint organisationnel Ledger actif. Les fichiers de contrôleur présents dans le dépôt ne sont pas enregistrés dans LedgerModule."
      />
      <section className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 text-sm">
        <CircleAlert className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <div>
          <h2 className="font-medium">Opération indisponible côté API</h2>
          <p className="text-muted-foreground mt-1">
            Aucune lecture détaillée ni création, modification, comptabilisation ou extourne
            d’écriture n’est proposée par une route Ledger organisationnelle active. La balance
            agrégée reste accessible depuis la page Grand livre.
          </p>
        </div>
      </section>
    </PageContainer>
  );
}
