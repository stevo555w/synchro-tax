/**
 * Rôle : Schémas Zod de `payroll_runs` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/payroll/payroll-runs/payroll-runs.repository.ts
 *
 * Ressources DB touchées : payroll_runs
 *
 * À implémenter :
 *   - export const CreatePayrollRunsSchema: z.ZodObject<...>
 *   - export const UpdatePayrollRunsSchema = CreatePayrollRunsSchema.partial()
 *   - export const ListPayrollRunsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreatePayrollRunsDto = z.infer<typeof CreatePayrollRunsSchema>
 *   - export type UpdatePayrollRunsDto = z.infer<typeof UpdatePayrollRunsSchema>
 *   - export type ListPayrollRunsQuery = z.infer<typeof ListPayrollRunsQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un PayrollRuns. */
export const CreatePayrollRunsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdatePayrollRunsSchema = CreatePayrollRunsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListPayrollRunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreatePayrollRunsDto = z.infer<typeof CreatePayrollRunsSchema>;
export type UpdatePayrollRunsDto = z.infer<typeof UpdatePayrollRunsSchema>;
export type ListPayrollRunsQuery = z.infer<typeof ListPayrollRunsQuerySchema>;
