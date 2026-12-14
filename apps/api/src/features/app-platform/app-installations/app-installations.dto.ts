/**
 * Rôle : Schémas Zod de `app_installations` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/app-installations/app-installations.repository.ts
 *
 * Ressources DB touchées : app_installations
 *
 * À implémenter :
 *   - export const CreateAppInstallationsSchema: z.ZodObject<...>
 *   - export const UpdateAppInstallationsSchema = CreateAppInstallationsSchema.partial()
 *   - export const ListAppInstallationsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAppInstallationsDto = z.infer<typeof CreateAppInstallationsSchema>
 *   - export type UpdateAppInstallationsDto = z.infer<typeof UpdateAppInstallationsSchema>
 *   - export type ListAppInstallationsQuery = z.infer<typeof ListAppInstallationsQuerySchema>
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

/** Schéma Zod pour la création d'un AppInstallations. */
export const CreateAppInstallationsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAppInstallationsSchema =
  CreateAppInstallationsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAppInstallationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAppInstallationsDto = z.infer<
  typeof CreateAppInstallationsSchema
>;
export type UpdateAppInstallationsDto = z.infer<
  typeof UpdateAppInstallationsSchema
>;
export type ListAppInstallationsQuery = z.infer<
  typeof ListAppInstallationsQuerySchema
>;
