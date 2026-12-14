/**
 * Rôle : Schémas Zod de `webhook_topics` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/webhook-topics/webhook-topics.repository.ts
 *
 * Ressources DB touchées : webhook_topics
 *
 * À implémenter :
 *   - export const CreateWebhookTopicsSchema: z.ZodObject<...>
 *   - export const UpdateWebhookTopicsSchema = CreateWebhookTopicsSchema.partial()
 *   - export const ListWebhookTopicsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateWebhookTopicsDto = z.infer<typeof CreateWebhookTopicsSchema>
 *   - export type UpdateWebhookTopicsDto = z.infer<typeof UpdateWebhookTopicsSchema>
 *   - export type ListWebhookTopicsQuery = z.infer<typeof ListWebhookTopicsQuerySchema>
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

/** Schéma Zod pour la création d'un WebhookTopics. */
export const CreateWebhookTopicsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateWebhookTopicsSchema = CreateWebhookTopicsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListWebhookTopicsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateWebhookTopicsDto = z.infer<typeof CreateWebhookTopicsSchema>;
export type UpdateWebhookTopicsDto = z.infer<typeof UpdateWebhookTopicsSchema>;
export type ListWebhookTopicsQuery = z.infer<
  typeof ListWebhookTopicsQuerySchema
>;
