/**
 * Rôle : Schémas Zod de `app_access_tokens` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-access-tokens/app-access-tokens.repository.ts
 *
 * Ressources DB touchées : app_access_tokens
 *
 * À implémenter :
 *   - export const CreateAppAccessTokensSchema: z.ZodObject<...>
 *   - export const UpdateAppAccessTokensSchema = CreateAppAccessTokensSchema.partial()
 *   - export const ListAppAccessTokensQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppAccessTokensDto = z.infer<typeof CreateAppAccessTokensSchema>
 *   - export type UpdateAppAccessTokensDto = z.infer<typeof UpdateAppAccessTokensSchema>
 *   - export type ListAppAccessTokensQuery = z.infer<typeof ListAppAccessTokensQuerySchema>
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

/** Schéma Zod pour la création d'un AppAccessTokens. */
export const CreateAppAccessTokensSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppAccessTokensSchema =
  CreateAppAccessTokensSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppAccessTokensQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppAccessTokensDto = z.infer<
  typeof CreateAppAccessTokensSchema
>;
export type UpdateAppAccessTokensDto = z.infer<
  typeof UpdateAppAccessTokensSchema
>;
export type ListAppAccessTokensQuery = z.infer<
  typeof ListAppAccessTokensQuerySchema
>;
