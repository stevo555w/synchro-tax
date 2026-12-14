/**
 * Rôle : Schémas Zod de `payment_receipts` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/payments/payment-receipts/payment-receipts.repository.ts
 *
 * Ressources DB touchées : payment_receipts
 *
 * À implémenter :
 *   - export const CreatePaymentReceiptsSchema: z.ZodObject<...>
 *   - export const UpdatePaymentReceiptsSchema = CreatePaymentReceiptsSchema.partial()
 *   - export const ListPaymentReceiptsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreatePaymentReceiptsDto = z.infer<typeof CreatePaymentReceiptsSchema>
 *   - export type UpdatePaymentReceiptsDto = z.infer<typeof UpdatePaymentReceiptsSchema>
 *   - export type ListPaymentReceiptsQuery = z.infer<typeof ListPaymentReceiptsQuerySchema>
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

/** Schéma Zod pour la création d'un PaymentReceipts. */
export const CreatePaymentReceiptsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdatePaymentReceiptsSchema =
  CreatePaymentReceiptsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListPaymentReceiptsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreatePaymentReceiptsDto = z.infer<
  typeof CreatePaymentReceiptsSchema
>;
export type UpdatePaymentReceiptsDto = z.infer<
  typeof UpdatePaymentReceiptsSchema
>;
export type ListPaymentReceiptsQuery = z.infer<
  typeof ListPaymentReceiptsQuerySchema
>;
