/**
 * Rôle : Schémas Zod de `integration_capabilities` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-capabilities/integration-capabilities.repository.ts
 *
 * Ressources DB touchées : integration_capabilities
 *
 * À implémenter :
 *   - export const CreateIntegrationCapabilitiesSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationCapabilitiesSchema = CreateIntegrationCapabilitiesSchema.partial()
 *   - export const ListIntegrationCapabilitiesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationCapabilitiesDto = z.infer<typeof CreateIntegrationCapabilitiesSchema>
 *   - export type UpdateIntegrationCapabilitiesDto = z.infer<typeof UpdateIntegrationCapabilitiesSchema>
 *   - export type ListIntegrationCapabilitiesQuery = z.infer<typeof ListIntegrationCapabilitiesQuerySchema>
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

/** Schéma Zod pour la création d'un IntegrationCapabilities. */
export const CreateIntegrationCapabilitiesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationCapabilitiesSchema =
  CreateIntegrationCapabilitiesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationCapabilitiesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationCapabilitiesDto = z.infer<
  typeof CreateIntegrationCapabilitiesSchema
>;
export type UpdateIntegrationCapabilitiesDto = z.infer<
  typeof UpdateIntegrationCapabilitiesSchema
>;
export type ListIntegrationCapabilitiesQuery = z.infer<
  typeof ListIntegrationCapabilitiesQuerySchema
>;
