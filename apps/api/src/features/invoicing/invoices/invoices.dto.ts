/**
 * Rôle : Schémas Zod de `invoices` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/invoices/invoices.repository.ts
 *
 * Ressources DB touchées : invoices
 *
 * À implémenter :
 *   - export const CreateInvoicesSchema: z.ZodObject<...>
 *   - export const UpdateInvoicesSchema = CreateInvoicesSchema.partial()
 *   - export const ListInvoicesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateInvoicesDto = z.infer<typeof CreateInvoicesSchema>
 *   - export type UpdateInvoicesDto = z.infer<typeof UpdateInvoicesSchema>
 *   - export type ListInvoicesQuery = z.infer<typeof ListInvoicesQuerySchema>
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

/** Schéma Zod pour la création d'un Invoices. */
export const CreateInvoicesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateInvoicesSchema = CreateInvoicesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListInvoicesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateInvoicesDto = z.infer<typeof CreateInvoicesSchema>;
export type UpdateInvoicesDto = z.infer<typeof UpdateInvoicesSchema>;
export type ListInvoicesQuery = z.infer<typeof ListInvoicesQuerySchema>;
