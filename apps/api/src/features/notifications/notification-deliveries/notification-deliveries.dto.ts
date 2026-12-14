/**
 * Rôle : Schémas Zod de `notification_deliveries` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/notifications/notification-deliveries/notification-deliveries.repository.ts
 *
 * Ressources DB touchées : notification_deliveries
 *
 * À implémenter :
 *   - export const CreateNotificationDeliveriesSchema: z.ZodObject<...>
 *   - export const UpdateNotificationDeliveriesSchema = CreateNotificationDeliveriesSchema.partial()
 *   - export const ListNotificationDeliveriesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateNotificationDeliveriesDto = z.infer<typeof CreateNotificationDeliveriesSchema>
 *   - export type UpdateNotificationDeliveriesDto = z.infer<typeof UpdateNotificationDeliveriesSchema>
 *   - export type ListNotificationDeliveriesQuery = z.infer<typeof ListNotificationDeliveriesQuerySchema>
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

/** Schéma Zod pour la création d'un NotificationDeliveries. */
export const CreateNotificationDeliveriesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateNotificationDeliveriesSchema =
  CreateNotificationDeliveriesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListNotificationDeliveriesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateNotificationDeliveriesDto = z.infer<
  typeof CreateNotificationDeliveriesSchema
>;
export type UpdateNotificationDeliveriesDto = z.infer<
  typeof UpdateNotificationDeliveriesSchema
>;
export type ListNotificationDeliveriesQuery = z.infer<
  typeof ListNotificationDeliveriesQuerySchema
>;
