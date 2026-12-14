/**
 * Rôle : Schémas Zod de `invoice_lines` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/invoice-lines/invoice-lines.repository.ts
 *
 * Ressources DB touchées : invoice_lines
 *
 * À implémenter :
 *   - export const CreateInvoiceLinesSchema: z.ZodObject<...>
 *   - export const UpdateInvoiceLinesSchema = CreateInvoiceLinesSchema.partial()
 *   - export const ListInvoiceLinesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateInvoiceLinesDto = z.infer<typeof CreateInvoiceLinesSchema>
 *   - export type UpdateInvoiceLinesDto = z.infer<typeof UpdateInvoiceLinesSchema>
 *   - export type ListInvoiceLinesQuery = z.infer<typeof ListInvoiceLinesQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0006_invoicing
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un InvoiceLines. */
export const CreateInvoiceLinesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateInvoiceLinesSchema = CreateInvoiceLinesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListInvoiceLinesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateInvoiceLinesDto = z.infer<typeof CreateInvoiceLinesSchema>;
export type UpdateInvoiceLinesDto = z.infer<typeof UpdateInvoiceLinesSchema>;
export type ListInvoiceLinesQuery = z.infer<typeof ListInvoiceLinesQuerySchema>;
