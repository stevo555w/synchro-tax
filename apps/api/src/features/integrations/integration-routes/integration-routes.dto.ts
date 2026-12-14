/**
 * Rôle : Schémas Zod de `integration_routes` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-routes/integration-routes.repository.ts
 *
 * Ressources DB touchées : integration_routes
 *
 * À implémenter :
 *   - export const CreateIntegrationRoutesSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationRoutesSchema = CreateIntegrationRoutesSchema.partial()
 *   - export const ListIntegrationRoutesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationRoutesDto = z.infer<typeof CreateIntegrationRoutesSchema>
 *   - export type UpdateIntegrationRoutesDto = z.infer<typeof UpdateIntegrationRoutesSchema>
 *   - export type ListIntegrationRoutesQuery = z.infer<typeof ListIntegrationRoutesQuerySchema>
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

/** Schéma Zod pour la création d'un IntegrationRoutes. */
export const CreateIntegrationRoutesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationRoutesSchema =
  CreateIntegrationRoutesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationRoutesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationRoutesDto = z.infer<
  typeof CreateIntegrationRoutesSchema
>;
export type UpdateIntegrationRoutesDto = z.infer<
  typeof UpdateIntegrationRoutesSchema
>;
export type ListIntegrationRoutesQuery = z.infer<
  typeof ListIntegrationRoutesQuerySchema
>;
