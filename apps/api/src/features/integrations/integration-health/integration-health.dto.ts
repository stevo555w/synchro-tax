/**
 * Rôle : Schémas Zod de `integration_health` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/integrations/integration-health/integration-health.repository.ts
 *
 * Ressources DB touchées : integration_health
 *
 * À implémenter :
 *   - export const CreateIntegrationHealthSchema: z.ZodObject<...>
 *   - export const UpdateIntegrationHealthSchema = CreateIntegrationHealthSchema.partial()
 *   - export const ListIntegrationHealthQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateIntegrationHealthDto = z.infer<typeof CreateIntegrationHealthSchema>
 *   - export type UpdateIntegrationHealthDto = z.infer<typeof UpdateIntegrationHealthSchema>
 *   - export type ListIntegrationHealthQuery = z.infer<typeof ListIntegrationHealthQuerySchema>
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

/** Schéma Zod pour la création d'un IntegrationHealth. */
export const CreateIntegrationHealthSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateIntegrationHealthSchema =
  CreateIntegrationHealthSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListIntegrationHealthQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateIntegrationHealthDto = z.infer<
  typeof CreateIntegrationHealthSchema
>;
export type UpdateIntegrationHealthDto = z.infer<
  typeof UpdateIntegrationHealthSchema
>;
export type ListIntegrationHealthQuery = z.infer<
  typeof ListIntegrationHealthQuerySchema
>;
