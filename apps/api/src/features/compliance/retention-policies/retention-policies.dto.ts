/**
 * Rôle : Schémas Zod de `retention_policies` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/compliance/retention-policies/retention-policies.repository.ts
 *
 * Ressources DB touchées : retention_policies
 *
 * À implémenter :
 *   - export const CreateRetentionPoliciesSchema: z.ZodObject<...>
 *   - export const UpdateRetentionPoliciesSchema = CreateRetentionPoliciesSchema.partial()
 *   - export const ListRetentionPoliciesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateRetentionPoliciesDto = z.infer<typeof CreateRetentionPoliciesSchema>
 *   - export type UpdateRetentionPoliciesDto = z.infer<typeof UpdateRetentionPoliciesSchema>
 *   - export type ListRetentionPoliciesQuery = z.infer<typeof ListRetentionPoliciesQuerySchema>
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

/** Schéma Zod pour la création d'un RetentionPolicies. */
export const CreateRetentionPoliciesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateRetentionPoliciesSchema =
  CreateRetentionPoliciesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListRetentionPoliciesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateRetentionPoliciesDto = z.infer<
  typeof CreateRetentionPoliciesSchema
>;
export type UpdateRetentionPoliciesDto = z.infer<
  typeof UpdateRetentionPoliciesSchema
>;
export type ListRetentionPoliciesQuery = z.infer<
  typeof ListRetentionPoliciesQuerySchema
>;
