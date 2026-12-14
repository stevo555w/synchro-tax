/**
 * Rôle : Schémas Zod de `payment_attempts` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/payments/payment-attempts/payment-attempts.repository.ts
 *
 * Ressources DB touchées : payment_attempts
 *
 * À implémenter :
 *   - export const CreatePaymentAttemptsSchema: z.ZodObject<...>
 *   - export const UpdatePaymentAttemptsSchema = CreatePaymentAttemptsSchema.partial()
 *   - export const ListPaymentAttemptsQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreatePaymentAttemptsDto = z.infer<typeof CreatePaymentAttemptsSchema>
 *   - export type UpdatePaymentAttemptsDto = z.infer<typeof UpdatePaymentAttemptsSchema>
 *   - export type ListPaymentAttemptsQuery = z.infer<typeof ListPaymentAttemptsQuerySchema>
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

/** Schéma Zod pour la création d'un PaymentAttempts. */
export const CreatePaymentAttemptsSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdatePaymentAttemptsSchema =
  CreatePaymentAttemptsSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListPaymentAttemptsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreatePaymentAttemptsDto = z.infer<
  typeof CreatePaymentAttemptsSchema
>;
export type UpdatePaymentAttemptsDto = z.infer<
  typeof UpdatePaymentAttemptsSchema
>;
export type ListPaymentAttemptsQuery = z.infer<
  typeof ListPaymentAttemptsQuerySchema
>;
