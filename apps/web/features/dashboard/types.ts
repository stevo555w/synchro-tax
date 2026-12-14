export type AccountingDashboardResponse = {
  cashflow: Array<{
    month: string;
    income: string;
    expenses: string;
    net: string;
    entries: number;
  }>;
  trialBalance: Array<{
    ledgerAccountId: string;
    number: string;
    label: string;
    totalDebit: string;
    totalCredit: string;
    balance: string;
  }>;
  totals: {
    totalIncome: string;
    totalExpenses: string;
    totalNet: string;
  };
};

export type DashboardObligation = {
  id: string;
  obligation_type_id: string;
  period_start: string;
  period_end: string;
  due_date: string;
  status: string;
};

export function currentDoualaDate(now = new Date()) {
  const values = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Douala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => values.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function formatReportAmount(value: string) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number(value));
}
