/**
 * Rôle : Schémas Zod de `app_extensions` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-extensions/app-extensions.repository.ts
 *
 * Ressources DB touchées : app_extensions
 *
 * À implémenter :
 *   - export const CreateAppExtensionsSchema: z.ZodObject<...>
 *   - export const UpdateAppExtensionsSchema = CreateAppExtensionsSchema.partial()
 *   - export const ListAppExtensionsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppExtensionsDto = z.infer<typeof CreateAppExtensionsSchema>
 *   - export type UpdateAppExtensionsDto = z.infer<typeof UpdateAppExtensionsSchema>
 *   - export type ListAppExtensionsQuery = z.infer<typeof ListAppExtensionsQuerySchema>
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

/** Schéma Zod pour la création d'un AppExtensions. */
export const CreateAppExtensionsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppExtensionsSchema = CreateAppExtensionsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppExtensionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppExtensionsDto = z.infer<typeof CreateAppExtensionsSchema>;
export type UpdateAppExtensionsDto = z.infer<typeof UpdateAppExtensionsSchema>;
export type ListAppExtensionsQuery = z.infer<
  typeof ListAppExtensionsQuerySchema
>;
