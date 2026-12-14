/**
 * Rôle : Schémas Zod de `integration_connections` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-connections/integration-connections.repository.ts
 *
 * Ressources DB touchées : integration_connections
 *
 * À implémenter :
 *   - export const CreateIntegrationConnectionsSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationConnectionsSchema = CreateIntegrationConnectionsSchema.partial()
 *   - export const ListIntegrationConnectionsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationConnectionsDto = z.infer<typeof CreateIntegrationConnectionsSchema>
 *   - export type UpdateIntegrationConnectionsDto = z.infer<typeof UpdateIntegrationConnectionsSchema>
 *   - export type ListIntegrationConnectionsQuery = z.infer<typeof ListIntegrationConnectionsQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0008_payments_links
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un IntegrationConnections. */
export const CreateIntegrationConnectionsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationConnectionsSchema =
  CreateIntegrationConnectionsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationConnectionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationConnectionsDto = z.infer<
  typeof CreateIntegrationConnectionsSchema
>;
export type UpdateIntegrationConnectionsDto = z.infer<
  typeof UpdateIntegrationConnectionsSchema
>;
export type ListIntegrationConnectionsQuery = z.infer<
  typeof ListIntegrationConnectionsQuerySchema
>;
