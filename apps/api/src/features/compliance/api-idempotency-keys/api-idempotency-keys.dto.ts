/**
 * Rôle : Schémas Zod de `api_idempotency_keys` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/compliance/api-idempotency-keys/api-idempotency-keys.repository.ts
 *
 * Ressources DB touchées : api_idempotency_keys
 *
 * À implémenter :
 *   - export const CreateApiIdempotencyKeysSchema: z.ZodObject<...>
 *   - export const UpdateApiIdempotencyKeysSchema = CreateApiIdempotencyKeysSchema.partial()
 *   - export const ListApiIdempotencyKeysQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateApiIdempotencyKeysDto = z.infer<typeof CreateApiIdempotencyKeysSchema>
 *   - export type UpdateApiIdempotencyKeysDto = z.infer<typeof UpdateApiIdempotencyKeysSchema>
 *   - export type ListApiIdempotencyKeysQuery = z.infer<typeof ListApiIdempotencyKeysQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0009_platform
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un ApiIdempotencyKeys. */
export const CreateApiIdempotencyKeysSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateApiIdempotencyKeysSchema =
  CreateApiIdempotencyKeysSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListApiIdempotencyKeysQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateApiIdempotencyKeysDto = z.infer<
  typeof CreateApiIdempotencyKeysSchema
>;
export type UpdateApiIdempotencyKeysDto = z.infer<
  typeof UpdateApiIdempotencyKeysSchema
>;
export type ListApiIdempotencyKeysQuery = z.infer<
  typeof ListApiIdempotencyKeysQuerySchema
>;
