/**
 * Rôle : Schémas Zod de `metafield_definitions` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/metafield-definitions/metafield-definitions.repository.ts
 *
 * Ressources DB touchées : metafield_definitions
 *
 * À implémenter :
 *   - export const CreateMetafieldDefinitionsSchema: z.ZodObject<...>
 *   - export const UpdateMetafieldDefinitionsSchema = CreateMetafieldDefinitionsSchema.partial()
 *   - export const ListMetafieldDefinitionsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateMetafieldDefinitionsDto = z.infer<typeof CreateMetafieldDefinitionsSchema>
 *   - export type UpdateMetafieldDefinitionsDto = z.infer<typeof UpdateMetafieldDefinitionsSchema>
 *   - export type ListMetafieldDefinitionsQuery = z.infer<typeof ListMetafieldDefinitionsQuerySchema>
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

/** Schéma Zod pour la création d'un MetafieldDefinitions. */
export const CreateMetafieldDefinitionsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateMetafieldDefinitionsSchema =
  CreateMetafieldDefinitionsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListMetafieldDefinitionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateMetafieldDefinitionsDto = z.infer<
  typeof CreateMetafieldDefinitionsSchema
>;
export type UpdateMetafieldDefinitionsDto = z.infer<
  typeof UpdateMetafieldDefinitionsSchema
>;
export type ListMetafieldDefinitionsQuery = z.infer<
  typeof ListMetafieldDefinitionsQuerySchema
>;
