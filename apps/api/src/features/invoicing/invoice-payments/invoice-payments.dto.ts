/**
 * Rôle : Schémas Zod de `invoice_payments` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/invoice-payments/invoice-payments.repository.ts
 *
 * Ressources DB touchées : invoice_payments
 *
 * À implémenter :
 *   - export const CreateInvoicePaymentsSchema: z.ZodObject<...>
 *   - export const UpdateInvoicePaymentsSchema = CreateInvoicePaymentsSchema.partial()
 *   - export const ListInvoicePaymentsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateInvoicePaymentsDto = z.infer<typeof CreateInvoicePaymentsSchema>
 *   - export type UpdateInvoicePaymentsDto = z.infer<typeof UpdateInvoicePaymentsSchema>
 *   - export type ListInvoicePaymentsQuery = z.infer<typeof ListInvoicePaymentsQuerySchema>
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

/** Schéma Zod pour la création d'un InvoicePayments. */
export const CreateInvoicePaymentsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateInvoicePaymentsSchema =
  CreateInvoicePaymentsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListInvoicePaymentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateInvoicePaymentsDto = z.infer<
  typeof CreateInvoicePaymentsSchema
>;
export type UpdateInvoicePaymentsDto = z.infer<
  typeof UpdateInvoicePaymentsSchema
>;
export type ListInvoicePaymentsQuery = z.infer<
  typeof ListInvoicePaymentsQuerySchema
>;
