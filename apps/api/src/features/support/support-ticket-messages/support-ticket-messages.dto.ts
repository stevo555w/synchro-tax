/**
 * Rôle : Schémas Zod de `support_ticket_messages` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/support/support-ticket-messages/support-ticket-messages.repository.ts
 *
 * Ressources DB touchées : support_ticket_messages
 *
 * À implémenter :
 *   - export const CreateSupportTicketMessagesSchema: z.ZodObject<...>
 *   - export const UpdateSupportTicketMessagesSchema = CreateSupportTicketMessagesSchema.partial()
 *   - export const ListSupportTicketMessagesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateSupportTicketMessagesDto = z.infer<typeof CreateSupportTicketMessagesSchema>
 *   - export type UpdateSupportTicketMessagesDto = z.infer<typeof UpdateSupportTicketMessagesSchema>
 *   - export type ListSupportTicketMessagesQuery = z.infer<typeof ListSupportTicketMessagesQuerySchema>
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

/** Schéma Zod pour la création d'un SupportTicketMessages. */
export const CreateSupportTicketMessagesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateSupportTicketMessagesSchema =
  CreateSupportTicketMessagesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListSupportTicketMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateSupportTicketMessagesDto = z.infer<
  typeof CreateSupportTicketMessagesSchema
>;
export type UpdateSupportTicketMessagesDto = z.infer<
  typeof UpdateSupportTicketMessagesSchema
>;
export type ListSupportTicketMessagesQuery = z.infer<
  typeof ListSupportTicketMessagesQuerySchema
>;
