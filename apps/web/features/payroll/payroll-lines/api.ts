/**
 * Rôle : Appels API pour `payroll_lines` : liste, détail, création, modification.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : payroll_lines
 *
 * À implémenter :
 *   - export async function listPayrollLines()
 *   - export async function getPayrollLines(id: string)
 *   - export async function createPayrollLines(dto)
 *   - export async function updatePayrollLines(id, dto)
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import { http } from '@/lib/api/client';

export type PayrollLineRecord = {
  id: string;
  organization_id: string;
  payroll_run_id: string;
  employee_id: string;
  gross_amount: string;
  deductions_total: string;
  net_amount: string;
  deductions_detail: Record<string, unknown>;
};

export const payrollLinesApi = {
  list: (organizationId: string, limit = 50) =>
    http.get<PayrollLineRecord[]>(`/v1/organizations/${organizationId}/payroll/payroll-lines`, {
      query: { limit },
    }),
  get: (organizationId: string, id: string) =>
    http.get<PayrollLineRecord>(`/v1/organizations/${organizationId}/payroll/payroll-lines/${id}`),
};
