/**
 * Rôle : Schémas Zod de `webhook_subscriptions` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/webhook-subscriptions/webhook-subscriptions.repository.ts
 *
 * Ressources DB touchées : webhook_subscriptions
 *
 * À implémenter :
 *   - export const CreateWebhookSubscriptionsSchema: z.ZodObject<...>
 *   - export const UpdateWebhookSubscriptionsSchema = CreateWebhookSubscriptionsSchema.partial()
 *   - export const ListWebhookSubscriptionsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateWebhookSubscriptionsDto = z.infer<typeof CreateWebhookSubscriptionsSchema>
 *   - export type UpdateWebhookSubscriptionsDto = z.infer<typeof UpdateWebhookSubscriptionsSchema>
 *   - export type ListWebhookSubscriptionsQuery = z.infer<typeof ListWebhookSubscriptionsQuerySchema>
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

/** Schéma Zod pour la création d'un WebhookSubscriptions. */
export const CreateWebhookSubscriptionsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateWebhookSubscriptionsSchema =
  CreateWebhookSubscriptionsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListWebhookSubscriptionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateWebhookSubscriptionsDto = z.infer<
  typeof CreateWebhookSubscriptionsSchema
>;
export type UpdateWebhookSubscriptionsDto = z.infer<
  typeof UpdateWebhookSubscriptionsSchema
>;
export type ListWebhookSubscriptionsQuery = z.infer<
  typeof ListWebhookSubscriptionsQuerySchema
>;
