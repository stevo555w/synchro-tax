/**
 * Rôle : Schémas Zod de `audit_events` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/compliance/audit-events/audit-events.repository.ts
 *
 * Ressources DB touchées : audit_events
 *
 * À implémenter :
 *   - export const CreateAuditEventsSchema: z.ZodObject<...>
 *   - export const UpdateAuditEventsSchema = CreateAuditEventsSchema.partial()
 *   - export const ListAuditEventsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateAuditEventsDto = z.infer<typeof CreateAuditEventsSchema>
 *   - export type UpdateAuditEventsDto = z.infer<typeof UpdateAuditEventsSchema>
 *   - export type ListAuditEventsQuery = z.infer<typeof ListAuditEventsQuerySchema>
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

/** Schéma Zod pour la création d'un AuditEvents. */
export const CreateAuditEventsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateAuditEventsSchema = CreateAuditEventsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListAuditEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateAuditEventsDto = z.infer<typeof CreateAuditEventsSchema>;
export type UpdateAuditEventsDto = z.infer<typeof UpdateAuditEventsSchema>;
export type ListAuditEventsQuery = z.infer<typeof ListAuditEventsQuerySchema>;
