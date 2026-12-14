/**
 * Rôle : Appels API pour `payment_events` : liste, détail.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : payment_events
 *
 * À implémenter :
 *   - export async function listPaymentEvents()
 *   - export async function getPaymentEvents(id: string)
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0008_payments_links
 */
import { http } from '@/lib/api/client';

export type PaymentEventRecord = {
  id: string;
  payment_attempt_id: string;
  provider_id: string;
  provider_event_id: string;
  event_type: string;
  reported_status: string | null;
  raw_status: string | null;
  signature_verified: boolean;
  received_at: string;
  processed_at: string | null;
  processing_error: string | null;
};

export const paymentEventsApi = {
  list: (organizationId: string, limit = 50) =>
    http.get<PaymentEventRecord[]>(`/v1/organizations/${organizationId}/payments/payment-events`, {
      query: { limit },
    }),
  get: (organizationId: string, id: string) =>
    http.get<PaymentEventRecord>(
      `/v1/organizations/${organizationId}/payments/payment-events/${id}`,
    ),
};
