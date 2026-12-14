/**
 * Rôle : Schémas Zod de `app_versions` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-versions/app-versions.repository.ts
 *
 * Ressources DB touchées : app_versions
 *
 * À implémenter :
 *   - export const CreateAppVersionsSchema: z.ZodObject<...>
 *   - export const UpdateAppVersionsSchema = CreateAppVersionsSchema.partial()
 *   - export const ListAppVersionsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppVersionsDto = z.infer<typeof CreateAppVersionsSchema>
 *   - export type UpdateAppVersionsDto = z.infer<typeof UpdateAppVersionsSchema>
 *   - export type ListAppVersionsQuery = z.infer<typeof ListAppVersionsQuerySchema>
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

/** Schéma Zod pour la création d'un AppVersions. */
export const CreateAppVersionsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppVersionsSchema = CreateAppVersionsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppVersionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppVersionsDto = z.infer<typeof CreateAppVersionsSchema>;
export type UpdateAppVersionsDto = z.infer<typeof UpdateAppVersionsSchema>;
export type ListAppVersionsQuery = z.infer<typeof ListAppVersionsQuerySchema>;
