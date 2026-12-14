/**
 * Rôle : Schémas Zod de `message_templates` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/notifications/message-templates/message-templates.repository.ts
 *
 * Ressources DB touchées : message_templates
 *
 * À implémenter :
 *   - export const CreateMessageTemplatesSchema: z.ZodObject<...>
 *   - export const UpdateMessageTemplatesSchema = CreateMessageTemplatesSchema.partial()
 *   - export const ListMessageTemplatesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateMessageTemplatesDto = z.infer<typeof CreateMessageTemplatesSchema>
 *   - export type UpdateMessageTemplatesDto = z.infer<typeof UpdateMessageTemplatesSchema>
 *   - export type ListMessageTemplatesQuery = z.infer<typeof ListMessageTemplatesQuerySchema>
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

/** Schéma Zod pour la création d'un MessageTemplates. */
export const CreateMessageTemplatesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateMessageTemplatesSchema =
  CreateMessageTemplatesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListMessageTemplatesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateMessageTemplatesDto = z.infer<
  typeof CreateMessageTemplatesSchema
>;
export type UpdateMessageTemplatesDto = z.infer<
  typeof UpdateMessageTemplatesSchema
>;
export type ListMessageTemplatesQuery = z.infer<
  typeof ListMessageTemplatesQuerySchema
>;
