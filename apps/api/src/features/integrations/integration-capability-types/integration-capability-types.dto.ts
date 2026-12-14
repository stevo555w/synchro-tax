/**
 * Rôle : Schémas Zod de `integration_capability_types` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-capability-types/integration-capability-types.repository.ts
 *
 * Ressources DB touchées : integration_capability_types
 *
 * À implémenter :
 *   - export const CreateIntegrationCapabilityTypesSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationCapabilityTypesSchema = CreateIntegrationCapabilityTypesSchema.partial()
 *   - export const ListIntegrationCapabilityTypesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationCapabilityTypesDto = z.infer<typeof CreateIntegrationCapabilityTypesSchema>
 *   - export type UpdateIntegrationCapabilityTypesDto = z.infer<typeof UpdateIntegrationCapabilityTypesSchema>
 *   - export type ListIntegrationCapabilityTypesQuery = z.infer<typeof ListIntegrationCapabilityTypesQuerySchema>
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

/** Schéma Zod pour la création d'un IntegrationCapabilityTypes. */
export const CreateIntegrationCapabilityTypesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationCapabilityTypesSchema =
  CreateIntegrationCapabilityTypesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationCapabilityTypesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationCapabilityTypesDto = z.infer<
  typeof CreateIntegrationCapabilityTypesSchema
>;
export type UpdateIntegrationCapabilityTypesDto = z.infer<
  typeof UpdateIntegrationCapabilityTypesSchema
>;
export type ListIntegrationCapabilityTypesQuery = z.infer<
  typeof ListIntegrationCapabilityTypesQuerySchema
>;
