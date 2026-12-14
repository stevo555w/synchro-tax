/**
 * Rôle : Schémas Zod de `payment_providers` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/payments/payment-providers/payment-providers.repository.ts
 *
 * Ressources DB touchées : payment_providers
 *
 * À implémenter :
 *   - export const CreatePaymentProvidersSchema: z.ZodObject<...>
 *   - export const UpdatePaymentProvidersSchema = CreatePaymentProvidersSchema.partial()
 *   - export const ListPaymentProvidersQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreatePaymentProvidersDto = z.infer<typeof CreatePaymentProvidersSchema>
 *   - export type UpdatePaymentProvidersDto = z.infer<typeof UpdatePaymentProvidersSchema>
 *   - export type ListPaymentProvidersQuery = z.infer<typeof ListPaymentProvidersQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0008_payments_links
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un PaymentProviders. */
export const CreatePaymentProvidersSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdatePaymentProvidersSchema =
  CreatePaymentProvidersSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListPaymentProvidersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreatePaymentProvidersDto = z.infer<
  typeof CreatePaymentProvidersSchema
>;
export type UpdatePaymentProvidersDto = z.infer<
  typeof UpdatePaymentProvidersSchema
>;
export type ListPaymentProvidersQuery = z.infer<
  typeof ListPaymentProvidersQuerySchema
>;
