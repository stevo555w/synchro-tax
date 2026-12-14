/**
 * Rôle : Interroge les prestataires pour les tentatives en created/pending expirées. Confirme ou échoue via la réponse officielle (jamais de faux succès).
 *
 * Dépend de :
 *   - apps/api/src/integrations/route-executor.ts
 *
 * Ressources DB touchées : payment_attempts, payment_events
 *
 * À implémenter :
 *   - @Injectable() export class PaymentReconcilerWorker
 *   - async process(): Promise<void>
 *
 * À respecter :
 *   - BullMQ sur Redis — idempotent : un rejeu ne produit pas deux effets.
 *   - Verrou SKIP LOCKED pour éviter les doublons en concurrence.
 *   - Logs structurés (pino), sans PII ni secret.
 *
 * Migrations d'origine : 0008_payments_links
 */
import { Injectable } from '@nestjs/common';

/** Worker `payment-reconciler` — job BullMQ idempotent. */
@Injectable()
export class PaymentReconcilerCron {
  /**
   * Traite un job (idempotent : un rejeu ne produit pas deux effets).
   */
  async process(_job?: unknown): Promise<void> {
    // TODO: implémenter
  }
}
