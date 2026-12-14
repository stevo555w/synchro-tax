/**
 * Rôle : Schémas Zod de `notifications` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/notifications/notifications/notifications.repository.ts
 *
 * Ressources DB touchées : notifications
 *
 * À implémenter :
 *   - export const CreateNotificationsSchema: z.ZodObject<...>
 *   - export const UpdateNotificationsSchema = CreateNotificationsSchema.partial()
 *   - export const ListNotificationsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateNotificationsDto = z.infer<typeof CreateNotificationsSchema>
 *   - export type UpdateNotificationsDto = z.infer<typeof UpdateNotificationsSchema>
 *   - export type ListNotificationsQuery = z.infer<typeof ListNotificationsQuerySchema>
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

/** Schéma Zod pour la création d'un Notifications. */
export const CreateNotificationsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateNotificationsSchema = CreateNotificationsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListNotificationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateNotificationsDto = z.infer<typeof CreateNotificationsSchema>;
export type UpdateNotificationsDto = z.infer<typeof UpdateNotificationsSchema>;
export type ListNotificationsQuery = z.infer<
  typeof ListNotificationsQuerySchema
>;
