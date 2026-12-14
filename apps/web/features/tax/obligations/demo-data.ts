export type DemoObligation = {
  id: string;
  label: string;
  period: string;
  periodStart: string;
  dueDate: string;
  amount: number | null;
  status: 'open' | 'completed' | 'waived';
  declarationReference?: string;
  declarationId?: string;
  declarationStatus?: string;
  trackingLabel?: string;
  note?: string;
};

export const demoObligations: DemoObligation[] = [
  {
    id: '10000000-0000-4000-8000-000000000011',
    label: 'Cotisations sociales CNPS — démonstration',
    period: 'Octobre 2026',
    periodStart: '2026-10-01',
    dueDate: '2026-11-30',
    amount: null,
    status: 'open',
    declarationReference: 'DECL-CNPS-DEMO-2026-10-001',
    declarationId: '20000000-0000-4000-8000-000000000006',
    declarationStatus: 'Brouillon',
    note: 'Obligation fictive de démonstration. Périodicité et échéance à valider.',
  },
  {
    id: '10000000-0000-4000-8000-000000000012',
    label: 'Cotisations sociales CNPS — démonstration',
    period: 'Septembre 2026',
    periodStart: '2026-09-01',
    dueDate: '2026-10-31',
    amount: null,
    status: 'open',
    declarationReference: 'DECL-CNPS-DEMO-2026-09-001',
    declarationId: '20000000-0000-4000-8000-000000000007',
    declarationStatus: 'En révision',
    note: 'Obligation fictive de démonstration. Périodicité et échéance à valider.',
  },
  {
    id: '10000000-0000-4000-8000-000000000013',
    label: 'Cotisations sociales CNPS — démonstration',
    period: 'Août 2026',
    periodStart: '2026-08-01',
    dueDate: '2026-09-30',
    amount: null,
    status: 'open',
    declarationReference: 'DECL-CNPS-DEMO-2026-08-001',
    declarationId: '20000000-0000-4000-8000-000000000008',
    declarationStatus: 'Transmise (simulation)',
    note: 'Obligation fictive de démonstration. Aucun dépôt CNPS réel.',
  },
  {
    id: '10000000-0000-4000-8000-000000000014',
    label: 'Cotisations sociales CNPS — démonstration',
    period: 'Juillet 2026',
    periodStart: '2026-07-01',
    dueDate: '2026-08-31',
    amount: null,
    status: 'completed',
    declarationReference: 'DECL-CNPS-DEMO-2026-07-001',
    declarationId: '20000000-0000-4000-8000-000000000009',
    declarationStatus: 'Acceptée (simulation)',
    note: 'Statut de démonstration uniquement; aucune confirmation officielle.',
  },
  {
    id: '10000000-0000-4000-8000-000000000015',
    label: 'Cotisations sociales CNPS — démonstration',
    period: 'Juin 2026',
    periodStart: '2026-06-01',
    dueDate: '2026-07-31',
    amount: null,
    status: 'open',
    declarationReference: 'DECL-CNPS-DEMO-2026-06-001',
    declarationId: '20000000-0000-4000-8000-000000000010',
    declarationStatus: 'Correction demandée (simulation)',
    note: 'Correction interne fictive; échéance et règles à valider.',
  },
  {
    id: '10000000-0000-4000-8000-000000000001',
    label: 'TVA — déclaration mensuelle',
    period: 'Octobre 2026',
    periodStart: '2026-10-01',
    dueDate: '2026-11-18',
    amount: 245000,
    status: 'open',
    declarationReference: 'DECL-2026-0042',
    declarationId: '20000000-0000-4000-8000-000000000001',
    declarationStatus: 'Brouillon',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    label: 'Retenue à la source',
    period: 'Octobre 2026',
    periodStart: '2026-10-01',
    dueDate: '2026-11-20',
    amount: 120000,
    status: 'open',
    declarationReference: 'DECL-2026-0043',
    declarationId: '20000000-0000-4000-8000-000000000002',
    declarationStatus: 'En révision',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    label: 'Acompte d’impôt sur les sociétés',
    period: '4ᵉ trimestre 2026',
    periodStart: '2026-10-01',
    dueDate: '2026-11-30',
    amount: 390000,
    status: 'open',
    declarationReference: 'DECL-2026-0044',
    declarationId: '20000000-0000-4000-8000-000000000005',
    declarationStatus: 'Transmise',
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    label: 'TVA — déclaration mensuelle',
    period: 'Septembre 2026',
    periodStart: '2026-09-01',
    dueDate: '2026-10-20',
    amount: 215000,
    status: 'completed',
    declarationReference: 'DECL-2026-0031',
    declarationId: '20000000-0000-4000-8000-000000000003',
    declarationStatus: 'Acceptée',
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    label: 'Contribution des patentes',
    period: 'Exercice 2026',
    periodStart: '2026-01-01',
    dueDate: '2026-10-15',
    amount: 175000,
    status: 'open',
    declarationReference: 'DECL-2026-0028',
    declarationId: '20000000-0000-4000-8000-000000000004',
    declarationStatus: 'Correction demandée',
  },
  {
    id: '10000000-0000-4000-8000-000000000006',
    label: 'Déclaration annuelle de synthèse',
    period: 'Exercice 2025',
    periodStart: '2025-01-01',
    dueDate: '2026-03-31',
    amount: null,
    status: 'waived',
    note: 'Dispense accordée pour cette période.',
  },
  {
    id: '10000000-0000-4000-8000-000000000016',
    label: 'Droit d’abattage bovin — démonstration',
    period: 'Opération démo · décembre 2026',
    periodStart: '2026-12-01',
    dueDate: '2026-12-10',
    amount: null,
    status: 'open',
    trackingLabel: 'Suivi fictif · date non légale',
    note: 'Cas fictif de suivi d’un abattage. La date est simulée et ne constitue pas une échéance légale.',
  },
];

export function getObligationDisplayStatus(
  obligation: DemoObligation,
): 'overdue' | 'due-soon' | DemoObligation['status'] {
  if (obligation.status !== 'open') return obligation.status;
  const today = '2026-11-18';
  if (obligation.dueDate < today) return 'overdue';
  if (obligation.dueDate <= '2026-11-25') return 'due-soon';
  return 'open';
}

export function formatDemoAmount(amount: number | null): string {
  if (amount === null) return '—';
  return `${new Intl.NumberFormat('fr-FR').format(amount)} XAF`;
}
