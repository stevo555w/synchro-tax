/**
 * Rôle : Schémas Zod de `integration_providers` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-providers/integration-providers.repository.ts
 *
 * Ressources DB touchées : integration_providers
 *
 * À implémenter :
 *   - export const CreateIntegrationProvidersSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationProvidersSchema = CreateIntegrationProvidersSchema.partial()
 *   - export const ListIntegrationProvidersQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationProvidersDto = z.infer<typeof CreateIntegrationProvidersSchema>
 *   - export type UpdateIntegrationProvidersDto = z.infer<typeof UpdateIntegrationProvidersSchema>
 *   - export type ListIntegrationProvidersQuery = z.infer<typeof ListIntegrationProvidersQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0015_integration_routing
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un IntegrationProviders. */
export const CreateIntegrationProvidersSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationProvidersSchema =
  CreateIntegrationProvidersSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationProvidersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationProvidersDto = z.infer<
  typeof CreateIntegrationProvidersSchema
>;
export type UpdateIntegrationProvidersDto = z.infer<
  typeof UpdateIntegrationProvidersSchema
>;
export type ListIntegrationProvidersQuery = z.infer<
  typeof ListIntegrationProvidersQuerySchema
>;
