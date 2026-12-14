/**
 * Rôle : Schémas Zod de `state_transitions` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/compliance/state-transitions/state-transitions.repository.ts
 *
 * Ressources DB touchées : state_transitions
 *
 * À implémenter :
 *   - export const CreateStateTransitionsSchema: z.ZodObject<...>
 *   - export const UpdateStateTransitionsSchema = CreateStateTransitionsSchema.partial()
 *   - export const ListStateTransitionsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateStateTransitionsDto = z.infer<typeof CreateStateTransitionsSchema>
 *   - export type UpdateStateTransitionsDto = z.infer<typeof UpdateStateTransitionsSchema>
 *   - export type ListStateTransitionsQuery = z.infer<typeof ListStateTransitionsQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0001_foundation
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un StateTransitions. */
export const CreateStateTransitionsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateStateTransitionsSchema =
  CreateStateTransitionsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListStateTransitionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateStateTransitionsDto = z.infer<
  typeof CreateStateTransitionsSchema
>;
export type UpdateStateTransitionsDto = z.infer<
  typeof UpdateStateTransitionsSchema
>;
export type ListStateTransitionsQuery = z.infer<
  typeof ListStateTransitionsQuerySchema
>;
