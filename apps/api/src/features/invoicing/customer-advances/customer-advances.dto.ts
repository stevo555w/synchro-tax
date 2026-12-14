/**
 * Rôle : Schémas Zod de `customer_advances` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/customer-advances/customer-advances.repository.ts
 *
 * Ressources DB touchées : customer_advances
 *
 * À implémenter :
 *   - export const CreateCustomerAdvancesSchema: z.ZodObject<...>
 *   - export const UpdateCustomerAdvancesSchema = CreateCustomerAdvancesSchema.partial()
 *   - export const ListCustomerAdvancesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateCustomerAdvancesDto = z.infer<typeof CreateCustomerAdvancesSchema>
 *   - export type UpdateCustomerAdvancesDto = z.infer<typeof UpdateCustomerAdvancesSchema>
 *   - export type ListCustomerAdvancesQuery = z.infer<typeof ListCustomerAdvancesQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un CustomerAdvances. */
export const CreateCustomerAdvancesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateCustomerAdvancesSchema =
  CreateCustomerAdvancesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListCustomerAdvancesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateCustomerAdvancesDto = z.infer<
  typeof CreateCustomerAdvancesSchema
>;
export type UpdateCustomerAdvancesDto = z.infer<
  typeof UpdateCustomerAdvancesSchema
>;
export type ListCustomerAdvancesQuery = z.infer<
  typeof ListCustomerAdvancesQuerySchema
>;
