/**
 * Rôle : Schémas Zod de `data_requests` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/compliance/data-requests/data-requests.repository.ts
 *
 * Ressources DB touchées : data_requests
 *
 * À implémenter :
 *   - export const CreateDataRequestsSchema: z.ZodObject<...>
 *   - export const UpdateDataRequestsSchema = CreateDataRequestsSchema.partial()
 *   - export const ListDataRequestsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateDataRequestsDto = z.infer<typeof CreateDataRequestsSchema>
 *   - export type UpdateDataRequestsDto = z.infer<typeof UpdateDataRequestsSchema>
 *   - export type ListDataRequestsQuery = z.infer<typeof ListDataRequestsQuerySchema>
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

/** Schéma Zod pour la création d'un DataRequests. */
export const CreateDataRequestsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateDataRequestsSchema = CreateDataRequestsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListDataRequestsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateDataRequestsDto = z.infer<typeof CreateDataRequestsSchema>;
export type UpdateDataRequestsDto = z.infer<typeof UpdateDataRequestsSchema>;
export type ListDataRequestsQuery = z.infer<typeof ListDataRequestsQuerySchema>;
