/**
 * Rôle : Schémas Zod de `employees` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/payroll/employees/employees.repository.ts
 *
 * Ressources DB touchées : employees
 *
 * À implémenter :
 *   - export const CreateEmployeesSchema: z.ZodObject<...>
 *   - export const UpdateEmployeesSchema = CreateEmployeesSchema.partial()
 *   - export const ListEmployeesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateEmployeesDto = z.infer<typeof CreateEmployeesSchema>
 *   - export type UpdateEmployeesDto = z.infer<typeof UpdateEmployeesSchema>
 *   - export type ListEmployeesQuery = z.infer<typeof ListEmployeesQuerySchema>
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

/** Schéma Zod pour la création d'un Employees. */
export const CreateEmployeesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateEmployeesSchema = CreateEmployeesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListEmployeesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateEmployeesDto = z.infer<typeof CreateEmployeesSchema>;
export type UpdateEmployeesDto = z.infer<typeof UpdateEmployeesSchema>;
export type ListEmployeesQuery = z.infer<typeof ListEmployeesQuerySchema>;
