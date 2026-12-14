/**
 * Rôle : Schémas Zod de `oauth_authorization_codes` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/oauth-authorization-codes/oauth-authorization-codes.repository.ts
 *
 * Ressources DB touchées : oauth_authorization_codes
 *
 * À implémenter :
 *   - export const CreateOauthAuthorizationCodesSchema: z.ZodObject<...>
 *   - export const UpdateOauthAuthorizationCodesSchema = CreateOauthAuthorizationCodesSchema.partial()
 *   - export const ListOauthAuthorizationCodesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateOauthAuthorizationCodesDto = z.infer<typeof CreateOauthAuthorizationCodesSchema>
 *   - export type UpdateOauthAuthorizationCodesDto = z.infer<typeof UpdateOauthAuthorizationCodesSchema>
 *   - export type ListOauthAuthorizationCodesQuery = z.infer<typeof ListOauthAuthorizationCodesQuerySchema>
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

/** Schéma Zod pour la création d'un OauthAuthorizationCodes. */
export const CreateOauthAuthorizationCodesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateOauthAuthorizationCodesSchema =
  CreateOauthAuthorizationCodesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListOauthAuthorizationCodesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateOauthAuthorizationCodesDto = z.infer<
  typeof CreateOauthAuthorizationCodesSchema
>;
export type UpdateOauthAuthorizationCodesDto = z.infer<
  typeof UpdateOauthAuthorizationCodesSchema
>;
export type ListOauthAuthorizationCodesQuery = z.infer<
  typeof ListOauthAuthorizationCodesQuerySchema
>;
