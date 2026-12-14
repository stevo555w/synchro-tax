/**
 * Rôle : Appels API pour `payroll_runs` : liste, détail, création, modification.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : payroll_runs
 *
 * À implémenter :
 *   - export async function listPayrollRuns()
 *   - export async function getPayrollRuns(id: string)
 *   - export async function createPayrollRuns(dto)
 *   - export async function updatePayrollRuns(id, dto)
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import { http } from '@/lib/api/client';

export type PayrollRunRecord = {
  id: string;
  organization_id: string;
  period_start: string;
  period_end: string;
  status: string;
  currency: string;
  employee_count: number;
  gross_total: string;
  deductions_total: string;
  created_at: string;
  finalized_at: string | null;
};

export const payrollRunsApi = {
  list: (organizationId: string, limit = 50) =>
    http.get<PayrollRunRecord[]>(`/v1/organizations/${organizationId}/payroll/payroll-runs`, {
      query: { limit },
    }),
  get: (organizationId: string, id: string) =>
    http.get<PayrollRunRecord>(`/v1/organizations/${organizationId}/payroll/payroll-runs/${id}`),
  finalize: (organizationId: string, id: string) =>
    http.post<PayrollRunRecord>(
      `/v1/organizations/${organizationId}/payroll/payroll-runs/${id}/finalize`,
    ),
};
