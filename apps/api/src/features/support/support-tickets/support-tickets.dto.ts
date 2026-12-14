/**
 * Rôle : Schémas Zod de `support_tickets` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/support/support-tickets/support-tickets.repository.ts
 *
 * Ressources DB touchées : support_tickets
 *
 * À implémenter :
 *   - export const CreateSupportTicketsSchema: z.ZodObject<...>
 *   - export const UpdateSupportTicketsSchema = CreateSupportTicketsSchema.partial()
 *   - export const ListSupportTicketsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateSupportTicketsDto = z.infer<typeof CreateSupportTicketsSchema>
 *   - export type UpdateSupportTicketsDto = z.infer<typeof UpdateSupportTicketsSchema>
 *   - export type ListSupportTicketsQuery = z.infer<typeof ListSupportTicketsQuerySchema>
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

/** Schéma Zod pour la création d'un SupportTickets. */
export const CreateSupportTicketsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateSupportTicketsSchema = CreateSupportTicketsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListSupportTicketsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateSupportTicketsDto = z.infer<
  typeof CreateSupportTicketsSchema
>;
export type UpdateSupportTicketsDto = z.infer<
  typeof UpdateSupportTicketsSchema
>;
export type ListSupportTicketsQuery = z.infer<
  typeof ListSupportTicketsQuerySchema
>;
