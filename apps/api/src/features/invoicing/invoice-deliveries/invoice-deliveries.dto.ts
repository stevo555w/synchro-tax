/**
 * Rôle : Schémas Zod de `invoice_deliveries` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/invoice-deliveries/invoice-deliveries.repository.ts
 *
 * Ressources DB touchées : invoice_deliveries
 *
 * À implémenter :
 *   - export const CreateInvoiceDeliveriesSchema: z.ZodObject<...>
 *   - export const UpdateInvoiceDeliveriesSchema = CreateInvoiceDeliveriesSchema.partial()
 *   - export const ListInvoiceDeliveriesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateInvoiceDeliveriesDto = z.infer<typeof CreateInvoiceDeliveriesSchema>
 *   - export type UpdateInvoiceDeliveriesDto = z.infer<typeof UpdateInvoiceDeliveriesSchema>
 *   - export type ListInvoiceDeliveriesQuery = z.infer<typeof ListInvoiceDeliveriesQuerySchema>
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

/** Schéma Zod pour la création d'un InvoiceDeliveries. */
export const CreateInvoiceDeliveriesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateInvoiceDeliveriesSchema =
  CreateInvoiceDeliveriesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListInvoiceDeliveriesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateInvoiceDeliveriesDto = z.infer<
  typeof CreateInvoiceDeliveriesSchema
>;
export type UpdateInvoiceDeliveriesDto = z.infer<
  typeof UpdateInvoiceDeliveriesSchema
>;
export type ListInvoiceDeliveriesQuery = z.infer<
  typeof ListInvoiceDeliveriesQuerySchema
>;
