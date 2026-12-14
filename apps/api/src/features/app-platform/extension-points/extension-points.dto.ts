/**
 * Rôle : Schémas Zod de `extension_points` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/extension-points/extension-points.repository.ts
 *
 * Ressources DB touchées : extension_points
 *
 * À implémenter :
 *   - export const CreateExtensionPointsSchema: z.ZodObject<...>
 *   - export const UpdateExtensionPointsSchema = CreateExtensionPointsSchema.partial()
 *   - export const ListExtensionPointsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateExtensionPointsDto = z.infer<typeof CreateExtensionPointsSchema>
 *   - export type UpdateExtensionPointsDto = z.infer<typeof UpdateExtensionPointsSchema>
 *   - export type ListExtensionPointsQuery = z.infer<typeof ListExtensionPointsQuerySchema>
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

/** Schéma Zod pour la création d'un ExtensionPoints. */
export const CreateExtensionPointsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateExtensionPointsSchema =
  CreateExtensionPointsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListExtensionPointsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateExtensionPointsDto = z.infer<
  typeof CreateExtensionPointsSchema
>;
export type UpdateExtensionPointsDto = z.infer<
  typeof UpdateExtensionPointsSchema
>;
export type ListExtensionPointsQuery = z.infer<
  typeof ListExtensionPointsQuerySchema
>;
