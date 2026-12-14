/**
 * Rôle : Appels API pour `payment_receipts` : liste, détail.
 *
 * Dépend de :
 *   - apps/web/lib/api/client.ts
 *
 * Ressources DB touchées : payment_receipts
 *
 * À implémenter :
 *   - export async function listPaymentReceipts()
 *   - export async function getPaymentReceipts(id: string)
 *
 * À respecter :
 *   - Utiliser fetch typé depuis lib/api/client.ts.
 *   - Jamais de logique métier ici — seulement appels HTTP.
 *
 * Migrations d'origine : 0008_payments_links
 */
import { http } from '@/lib/api/client';

export type PaymentReceiptRecord = {
  id: string;
  organization_id: string;
  payment_attempt_id: string;
  receipt_number: string;
  provider_receipt_reference: string | null;
  amount: string;
  currency: string;
  is_sandbox: boolean;
  document_id: string | null;
  issued_at: string;
};

export const paymentReceiptsApi = {
  list: (organizationId: string, limit = 50) =>
    http.get<PaymentReceiptRecord[]>(
      `/v1/organizations/${organizationId}/payments/payment-receipts`,
      { query: { limit } },
    ),
  get: (organizationId: string, id: string) =>
    http.get<PaymentReceiptRecord>(
      `/v1/organizations/${organizationId}/payments/payment-receipts/${id}`,
    ),
};
