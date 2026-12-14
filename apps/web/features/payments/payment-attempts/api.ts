/**
 * Rôle : Appels API pour `payment_attempts` : liste, détail, création.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : payment_attempts
 *
 * À implémenter :
 *   - export async function listPaymentAttempts()
 *   - export async function getPaymentAttempts(id: string)
 *   - export async function createPaymentAttempts(dto)
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0008_payments_links
 */
import { http } from '@/lib/api/client';

export type PaymentAttemptRecord = {
  id: string;
  organization_id: string;
  purpose: string;
  declaration_case_id: string | null;
  provider_id: string;
  internal_reference: string;
  amount: string;
  currency: string;
  method: string;
  provider_reference: string | null;
  status: string;
  requested_at: string;
  confirmed_at: string | null;
};

export const paymentAttemptsApi = {
  list: (organizationId: string, limit = 50) =>
    http.get<PaymentAttemptRecord[]>(
      `/v1/organizations/${organizationId}/payments/payment-attempts`,
      { query: { limit } },
    ),
  get: (organizationId: string, id: string) =>
    http.get<PaymentAttemptRecord>(
      `/v1/organizations/${organizationId}/payments/payment-attempts/${id}`,
    ),
};
