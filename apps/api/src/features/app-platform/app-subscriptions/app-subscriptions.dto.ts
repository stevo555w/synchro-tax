/**
 * Rôle : Schémas Zod de `app_subscriptions` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-subscriptions/app-subscriptions.repository.ts
 *
 * Ressources DB touchées : app_subscriptions
 *
 * À implémenter :
 *   - export const CreateAppSubscriptionsSchema: z.ZodObject<...>
 *   - export const UpdateAppSubscriptionsSchema = CreateAppSubscriptionsSchema.partial()
 *   - export const ListAppSubscriptionsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppSubscriptionsDto = z.infer<typeof CreateAppSubscriptionsSchema>
 *   - export type UpdateAppSubscriptionsDto = z.infer<typeof UpdateAppSubscriptionsSchema>
 *   - export type ListAppSubscriptionsQuery = z.infer<typeof ListAppSubscriptionsQuerySchema>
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

/** Schéma Zod pour la création d'un AppSubscriptions. */
export const CreateAppSubscriptionsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppSubscriptionsSchema =
  CreateAppSubscriptionsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppSubscriptionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppSubscriptionsDto = z.infer<
  typeof CreateAppSubscriptionsSchema
>;
export type UpdateAppSubscriptionsDto = z.infer<
  typeof UpdateAppSubscriptionsSchema
>;
export type ListAppSubscriptionsQuery = z.infer<
  typeof ListAppSubscriptionsQuerySchema
>;
