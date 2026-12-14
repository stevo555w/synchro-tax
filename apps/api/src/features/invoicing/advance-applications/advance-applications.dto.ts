/**
 * Rôle : Schémas Zod de `advance_applications` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/advance-applications/advance-applications.repository.ts
 *
 * Ressources DB touchées : advance_applications
 *
 * À implémenter :
 *   - export const CreateAdvanceApplicationsSchema: z.ZodObject<...>
 *   - export const UpdateAdvanceApplicationsSchema = CreateAdvanceApplicationsSchema.partial()
 *   - export const ListAdvanceApplicationsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAdvanceApplicationsDto = z.infer<typeof CreateAdvanceApplicationsSchema>
 *   - export type UpdateAdvanceApplicationsDto = z.infer<typeof UpdateAdvanceApplicationsSchema>
 *   - export type ListAdvanceApplicationsQuery = z.infer<typeof ListAdvanceApplicationsQuerySchema>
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

/** Schéma Zod pour la création d'un AdvanceApplications. */
export const CreateAdvanceApplicationsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAdvanceApplicationsSchema =
  CreateAdvanceApplicationsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAdvanceApplicationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAdvanceApplicationsDto = z.infer<
  typeof CreateAdvanceApplicationsSchema
>;
export type UpdateAdvanceApplicationsDto = z.infer<
  typeof UpdateAdvanceApplicationsSchema
>;
export type ListAdvanceApplicationsQuery = z.infer<
  typeof ListAdvanceApplicationsQuerySchema
>;
