/**
 * Rôle : Schémas Zod de `payroll_lines` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/payroll/payroll-lines/payroll-lines.repository.ts
 *
 * Ressources DB touchées : payroll_lines
 *
 * À implémenter :
 *   - export const CreatePayrollLinesSchema: z.ZodObject<...>
 *   - export const UpdatePayrollLinesSchema = CreatePayrollLinesSchema.partial()
 *   - export const ListPayrollLinesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreatePayrollLinesDto = z.infer<typeof CreatePayrollLinesSchema>
 *   - export type UpdatePayrollLinesDto = z.infer<typeof UpdatePayrollLinesSchema>
 *   - export type ListPayrollLinesQuery = z.infer<typeof ListPayrollLinesQuerySchema>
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

/** Schéma Zod pour la création d'un PayrollLines. */
export const CreatePayrollLinesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdatePayrollLinesSchema = CreatePayrollLinesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListPayrollLinesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreatePayrollLinesDto = z.infer<typeof CreatePayrollLinesSchema>;
export type UpdatePayrollLinesDto = z.infer<typeof UpdatePayrollLinesSchema>;
export type ListPayrollLinesQuery = z.infer<typeof ListPayrollLinesQuerySchema>;
