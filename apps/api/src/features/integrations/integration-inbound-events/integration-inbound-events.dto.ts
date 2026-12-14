/**
 * Rôle : Schémas Zod de `integration_inbound_events` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-inbound-events/integration-inbound-events.repository.ts
 *
 * Ressources DB touchées : integration_inbound_events
 *
 * À implémenter :
 *   - export const CreateIntegrationInboundEventsSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationInboundEventsSchema = CreateIntegrationInboundEventsSchema.partial()
 *   - export const ListIntegrationInboundEventsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationInboundEventsDto = z.infer<typeof CreateIntegrationInboundEventsSchema>
 *   - export type UpdateIntegrationInboundEventsDto = z.infer<typeof UpdateIntegrationInboundEventsSchema>
 *   - export type ListIntegrationInboundEventsQuery = z.infer<typeof ListIntegrationInboundEventsQuerySchema>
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

/** Schéma Zod pour la création d'un IntegrationInboundEvents. */
export const CreateIntegrationInboundEventsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationInboundEventsSchema =
  CreateIntegrationInboundEventsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationInboundEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationInboundEventsDto = z.infer<
  typeof CreateIntegrationInboundEventsSchema
>;
export type UpdateIntegrationInboundEventsDto = z.infer<
  typeof UpdateIntegrationInboundEventsSchema
>;
export type ListIntegrationInboundEventsQuery = z.infer<
  typeof ListIntegrationInboundEventsQuerySchema
>;
