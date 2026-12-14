/**
 * Rôle : Appels API pour `employees` : liste, détail, création, modification.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : employees
 *
 * À implémenter :
 *   - export async function listEmployees()
 *   - export async function getEmployees(id: string)
 *   - export async function createEmployees(dto)
 *   - export async function updateEmployees(id, dto)
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import { http } from '@/lib/api/client';

export type EmployeeRecord = {
  id: string;
  organization_id: string;
  employee_number: string;
  full_name: string;
  position_title: string | null;
  hire_date: string;
  end_date: string | null;
  created_at: string;
};

export const employeesApi = {
  list: (organizationId: string, limit = 50) =>
    http.get<EmployeeRecord[]>(`/v1/organizations/${organizationId}/payroll/employees`, {
      query: { limit },
    }),
  get: (organizationId: string, id: string) =>
    http.get<EmployeeRecord>(`/v1/organizations/${organizationId}/payroll/employees/${id}`),
};
