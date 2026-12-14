/**
 * Rôle : Schémas Zod de `credit_note_applications` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/credit-note-applications/credit-note-applications.repository.ts
 *
 * Ressources DB touchées : credit_note_applications
 *
 * À implémenter :
 *   - export const CreateCreditNoteApplicationsSchema: z.ZodObject<...>
 *   - export const UpdateCreditNoteApplicationsSchema = CreateCreditNoteApplicationsSchema.partial()
 *   - export const ListCreditNoteApplicationsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateCreditNoteApplicationsDto = z.infer<typeof CreateCreditNoteApplicationsSchema>
 *   - export type UpdateCreditNoteApplicationsDto = z.infer<typeof UpdateCreditNoteApplicationsSchema>
 *   - export type ListCreditNoteApplicationsQuery = z.infer<typeof ListCreditNoteApplicationsQuerySchema>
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

/** Schéma Zod pour la création d'un CreditNoteApplications. */
export const CreateCreditNoteApplicationsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateCreditNoteApplicationsSchema =
  CreateCreditNoteApplicationsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListCreditNoteApplicationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateCreditNoteApplicationsDto = z.infer<
  typeof CreateCreditNoteApplicationsSchema
>;
export type UpdateCreditNoteApplicationsDto = z.infer<
  typeof UpdateCreditNoteApplicationsSchema
>;
export type ListCreditNoteApplicationsQuery = z.infer<
  typeof ListCreditNoteApplicationsQuerySchema
>;
