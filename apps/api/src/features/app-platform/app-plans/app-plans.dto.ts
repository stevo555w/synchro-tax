/**
 * Rôle : Schémas Zod de `app_plans` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-plans/app-plans.repository.ts
 *
 * Ressources DB touchées : app_plans
 *
 * À implémenter :
 *   - export const CreateAppPlansSchema: z.ZodObject<...>
 *   - export const UpdateAppPlansSchema = CreateAppPlansSchema.partial()
 *   - export const ListAppPlansQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppPlansDto = z.infer<typeof CreateAppPlansSchema>
 *   - export type UpdateAppPlansDto = z.infer<typeof UpdateAppPlansSchema>
 *   - export type ListAppPlansQuery = z.infer<typeof ListAppPlansQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0020_app_platform
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un AppPlans. */
export const CreateAppPlansSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppPlansSchema = CreateAppPlansSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppPlansQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppPlansDto = z.infer<typeof CreateAppPlansSchema>;
export type UpdateAppPlansDto = z.infer<typeof UpdateAppPlansSchema>;
export type ListAppPlansQuery = z.infer<typeof ListAppPlansQuerySchema>;
