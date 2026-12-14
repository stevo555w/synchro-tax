/**
 * Rôle : Schémas Zod de `metafield_values` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/metafield-values/metafield-values.repository.ts
 *
 * Ressources DB touchées : metafield_values
 *
 * À implémenter :
 *   - export const CreateMetafieldValuesSchema: z.ZodObject<...>
 *   - export const UpdateMetafieldValuesSchema = CreateMetafieldValuesSchema.partial()
 *   - export const ListMetafieldValuesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateMetafieldValuesDto = z.infer<typeof CreateMetafieldValuesSchema>
 *   - export type UpdateMetafieldValuesDto = z.infer<typeof UpdateMetafieldValuesSchema>
 *   - export type ListMetafieldValuesQuery = z.infer<typeof ListMetafieldValuesQuerySchema>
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

/** Schéma Zod pour la création d'un MetafieldValues. */
export const CreateMetafieldValuesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateMetafieldValuesSchema =
  CreateMetafieldValuesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListMetafieldValuesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateMetafieldValuesDto = z.infer<
  typeof CreateMetafieldValuesSchema
>;
export type UpdateMetafieldValuesDto = z.infer<
  typeof UpdateMetafieldValuesSchema
>;
export type ListMetafieldValuesQuery = z.infer<
  typeof ListMetafieldValuesQuerySchema
>;
