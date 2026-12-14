/**
 * Rôle : Schémas Zod de `notification_preferences` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/notifications/notification-preferences/notification-preferences.repository.ts
 *
 * Ressources DB touchées : notification_preferences
 *
 * À implémenter :
 *   - export const CreateNotificationPreferencesSchema: z.ZodObject<...>
 *   - export const UpdateNotificationPreferencesSchema = CreateNotificationPreferencesSchema.partial()
 *   - export const ListNotificationPreferencesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateNotificationPreferencesDto = z.infer<typeof CreateNotificationPreferencesSchema>
 *   - export type UpdateNotificationPreferencesDto = z.infer<typeof UpdateNotificationPreferencesSchema>
 *   - export type ListNotificationPreferencesQuery = z.infer<typeof ListNotificationPreferencesQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0019_channels_security
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un NotificationPreferences. */
export const CreateNotificationPreferencesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateNotificationPreferencesSchema =
  CreateNotificationPreferencesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListNotificationPreferencesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateNotificationPreferencesDto = z.infer<
  typeof CreateNotificationPreferencesSchema
>;
export type UpdateNotificationPreferencesDto = z.infer<
  typeof UpdateNotificationPreferencesSchema
>;
export type ListNotificationPreferencesQuery = z.infer<
  typeof ListNotificationPreferencesQuerySchema
>;
