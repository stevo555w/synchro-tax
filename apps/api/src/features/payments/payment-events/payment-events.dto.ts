/**
 * Rôle : Schémas Zod de `payment_events` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/payments/payment-events/payment-events.repository.ts
 *
 * Ressources DB touchées : payment_events
 *
 * À implémenter :
 *   - export const CreatePaymentEventsSchema: z.ZodObject<...>
 *   - export const UpdatePaymentEventsSchema = CreatePaymentEventsSchema.partial()
 *   - export const ListPaymentEventsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreatePaymentEventsDto = z.infer<typeof CreatePaymentEventsSchema>
 *   - export type UpdatePaymentEventsDto = z.infer<typeof UpdatePaymentEventsSchema>
 *   - export type ListPaymentEventsQuery = z.infer<typeof ListPaymentEventsQuerySchema>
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

/** Schéma Zod pour la création d'un PaymentEvents. */
export const CreatePaymentEventsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdatePaymentEventsSchema = CreatePaymentEventsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListPaymentEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreatePaymentEventsDto = z.infer<typeof CreatePaymentEventsSchema>;
export type UpdatePaymentEventsDto = z.infer<typeof UpdatePaymentEventsSchema>;
export type ListPaymentEventsQuery = z.infer<
  typeof ListPaymentEventsQuerySchema
>;
