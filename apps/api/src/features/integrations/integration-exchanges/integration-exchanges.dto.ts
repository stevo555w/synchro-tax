/**
 * Rôle : Schémas Zod de `integration_exchanges` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-exchanges/integration-exchanges.repository.ts
 *
 * Ressources DB touchées : integration_exchanges
 *
 * À implémenter :
 *   - export const CreateIntegrationExchangesSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationExchangesSchema = CreateIntegrationExchangesSchema.partial()
 *   - export const ListIntegrationExchangesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationExchangesDto = z.infer<typeof CreateIntegrationExchangesSchema>
 *   - export type UpdateIntegrationExchangesDto = z.infer<typeof UpdateIntegrationExchangesSchema>
 *   - export type ListIntegrationExchangesQuery = z.infer<typeof ListIntegrationExchangesQuerySchema>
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

/** Schéma Zod pour la création d'un IntegrationExchanges. */
export const CreateIntegrationExchangesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationExchangesSchema =
  CreateIntegrationExchangesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationExchangesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationExchangesDto = z.infer<
  typeof CreateIntegrationExchangesSchema
>;
export type UpdateIntegrationExchangesDto = z.infer<
  typeof UpdateIntegrationExchangesSchema
>;
export type ListIntegrationExchangesQuery = z.infer<
  typeof ListIntegrationExchangesQuerySchema
>;
