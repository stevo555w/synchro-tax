'use client';

import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { RouteLoadingState } from '@/components/layout/route-loading-state';
import { useAccountingEntriesDashboard } from '@/features/accounting/hooks';
import { currentDoualaDate } from '@/features/dashboard/types';

type Props = { organizationId: string };

function formatAmount(value: string | number) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number(value));
}

function monthLabel(month: string) {
  const [yearPart, monthPart] = month.split('-');
  const year = Number(yearPart);
  const monthNumber = Number(monthPart);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(monthNumber) ||
    monthNumber < 1 ||
    monthNumber > 12
  ) {
    return month;
  }
  return new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(
    new Date(year, monthNumber - 1, 1),
  );
}

export function AccountingSummaryReport({ organizationId }: Props) {
  const today = currentDoualaDate();
  const [periodFrom, setPeriodFrom] = useState(`${today.slice(0, 4)}-01-01`);
  const [periodTo, setPeriodTo] = useState(today);
  const query = useAccountingEntriesDashboard(organizationId, {
    periodFrom,
    periodTo,
  });

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow="Rapports"
        title="Rapports et synthèses"
        description="Synthèse calculée à partir des écritures et de la balance de cette organisation."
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
        <RouteLoadingState variant="centered" label="Chargement de la synthèse comptable…" />
      ) : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} variant="inline" />
      ) : null}

      {query.data ? (
        <>
          <section className="mb-6 grid gap-4 sm:grid-cols-3" aria-label="Totaux de la période">
            <Metric label="Recettes" value={query.data.totals.totalIncome} />
            <Metric label="Dépenses" value={query.data.totals.totalExpenses} />
            <Metric label="Solde net" value={query.data.totals.totalNet} />
          </section>

          <section className="bg-card mb-6 rounded-xl border p-5">
            <div className="mb-4">
              <h2 className="font-semibold">Recettes et dépenses par mois</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Valeurs issues du journal comptable, en XAF.
              </p>
            </div>
            {query.data.cashflow.length === 0 ? (
              <EmptyState text="Aucune écriture comptable pour la période sélectionnée." />
            ) : (
              <div
                role="img"
                aria-label="Graphique des recettes et dépenses mensuelles"
                className="h-[320px] w-full"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={query.data.cashflow.map((row) => ({
                      ...row,
                      monthLabel: monthLabel(row.month),
                      incomeValue: Number(row.income),
                      expensesValue: Number(row.expenses),
                    }))}
                    margin={{ top: 8, right: 12, bottom: 4, left: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="monthLabel" tickLine={false} axisLine={false} />
                    <YAxis
                      tickFormatter={(value: number) => formatAmount(value)}
                      tickLine={false}
                      axisLine={false}
                      width={86}
                    />
                    <Tooltip formatter={(value) => `${formatAmount(Number(value))} XAF`} />
                    <Legend />
                    <Bar
                      dataKey="incomeValue"
                      name="Recettes"
                      fill="var(--chart-2)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="expensesValue"
                      name="Dépenses"
                      fill="var(--chart-1)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="bg-card mb-6 rounded-xl border p-5">
            <div className="mb-4">
              <h2 className="font-semibold">Soldes des principaux comptes</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Balance courante renvoyée par l’API comptable.
              </p>
            </div>
            {query.data.trialBalance.length === 0 ? (
              <EmptyState text="Aucun solde de compte à représenter." />
            ) : (
              <div
                role="img"
                aria-label="Graphique des soldes des principaux comptes"
                className="h-[320px] w-full"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={[...query.data.trialBalance]
                      .sort(
                        (left, right) =>
                          Math.abs(Number(right.balance)) - Math.abs(Number(left.balance)),
                      )
                      .slice(0, 8)
                      .map((row) => ({
                        account: `${row.number} · ${row.label}`,
                        balanceValue: Number(row.balance),
                      }))}
                    margin={{ top: 8, right: 20, bottom: 4, left: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={(value: number) => formatAmount(value)}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="account"
                      tickLine={false}
                      axisLine={false}
                      width={190}
                    />
                    <Tooltip formatter={(value) => `${formatAmount(Number(value))} XAF`} />
                    <Bar
                      dataKey="balanceValue"
                      name="Solde"
                      fill="var(--chart-1)"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="bg-card overflow-hidden rounded-xl border">
            <div className="border-b px-5 py-4">
              <h2 className="font-semibold">Balance des comptes</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                État courant des comptes associés à l’organisation.
              </p>
            </div>
            {query.data.trialBalance.length === 0 ? (
              <EmptyState text="Aucune ligne de balance disponible." />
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
                          {formatAmount(row.totalDebit)}
                        </td>
                        <td className="px-4 py-4 text-right tabular-nums">
                          {formatAmount(row.totalCredit)}
                        </td>
                        <td className="px-5 py-4 text-right font-medium tabular-nums">
                          {formatAmount(row.balance)} XAF
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="mt-6 rounded-xl border border-dashed p-5">
            <h2 className="font-semibold">Autres rapports</h2>
            <p className="text-muted-foreground mt-2 text-sm">
              Les exports dédiés aux paiements, factures, fiscalité et paie ne disposent pas encore
              de routes de rapport actives.
            </p>
          </section>
        </>
      ) : null}
    </PageContainer>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article className="bg-card rounded-xl border p-5">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{formatAmount(value)}</p>
      <p className="text-muted-foreground mt-1 text-xs">XAF · période sélectionnée</p>
    </article>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <p className="text-muted-foreground rounded-md border border-dashed p-6 text-sm">{text}</p>
  );
}
