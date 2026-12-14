/**
 * Rôle : Schémas Zod de `app_listings` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-listings/app-listings.repository.ts
 *
 * Ressources DB touchées : app_listings
 *
 * À implémenter :
 *   - export const CreateAppListingsSchema: z.ZodObject<...>
 *   - export const UpdateAppListingsSchema = CreateAppListingsSchema.partial()
 *   - export const ListAppListingsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppListingsDto = z.infer<typeof CreateAppListingsSchema>
 *   - export type UpdateAppListingsDto = z.infer<typeof UpdateAppListingsSchema>
 *   - export type ListAppListingsQuery = z.infer<typeof ListAppListingsQuerySchema>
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

/** Schéma Zod pour la création d'un AppListings. */
export const CreateAppListingsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppListingsSchema = CreateAppListingsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppListingsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppListingsDto = z.infer<typeof CreateAppListingsSchema>;
export type UpdateAppListingsDto = z.infer<typeof UpdateAppListingsSchema>;
export type ListAppListingsQuery = z.infer<typeof ListAppListingsQuerySchema>;
