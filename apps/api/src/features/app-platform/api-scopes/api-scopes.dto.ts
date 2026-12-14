/**
 * Rôle : Schémas Zod de `api_scopes` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/api-scopes/api-scopes.repository.ts
 *
 * Ressources DB touchées : api_scopes
 *
 * À implémenter :
 *   - export const CreateApiScopesSchema: z.ZodObject<...>
 *   - export const UpdateApiScopesSchema = CreateApiScopesSchema.partial()
 *   - export const ListApiScopesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateApiScopesDto = z.infer<typeof CreateApiScopesSchema>
 *   - export type UpdateApiScopesDto = z.infer<typeof UpdateApiScopesSchema>
 *   - export type ListApiScopesQuery = z.infer<typeof ListApiScopesQuerySchema>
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

/** Schéma Zod pour la création d'un ApiScopes. */
export const CreateApiScopesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateApiScopesSchema = CreateApiScopesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListApiScopesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateApiScopesDto = z.infer<typeof CreateApiScopesSchema>;
export type UpdateApiScopesDto = z.infer<typeof UpdateApiScopesSchema>;
export type ListApiScopesQuery = z.infer<typeof ListApiScopesQuerySchema>;
