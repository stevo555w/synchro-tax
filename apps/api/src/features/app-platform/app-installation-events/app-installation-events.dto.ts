/**
 * Rôle : Schémas Zod de `app_installation_events` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-installation-events/app-installation-events.repository.ts
 *
 * Ressources DB touchées : app_installation_events
 *
 * À implémenter :
 *   - export const CreateAppInstallationEventsSchema: z.ZodObject<...>
 *   - export const UpdateAppInstallationEventsSchema = CreateAppInstallationEventsSchema.partial()
 *   - export const ListAppInstallationEventsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppInstallationEventsDto = z.infer<typeof CreateAppInstallationEventsSchema>
 *   - export type UpdateAppInstallationEventsDto = z.infer<typeof UpdateAppInstallationEventsSchema>
 *   - export type ListAppInstallationEventsQuery = z.infer<typeof ListAppInstallationEventsQuerySchema>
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

/** Schéma Zod pour la création d'un AppInstallationEvents. */
export const CreateAppInstallationEventsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppInstallationEventsSchema =
  CreateAppInstallationEventsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppInstallationEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppInstallationEventsDto = z.infer<
  typeof CreateAppInstallationEventsSchema
>;
export type UpdateAppInstallationEventsDto = z.infer<
  typeof UpdateAppInstallationEventsSchema
>;
export type ListAppInstallationEventsQuery = z.infer<
  typeof ListAppInstallationEventsQuerySchema
>;
