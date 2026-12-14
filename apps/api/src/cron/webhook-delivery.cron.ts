/**
 * Rôle : Livraison des webhook_deliveries pending/failed avec reprises et désactivation après échecs consécutifs.
 *
 * Dépend de :
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : webhook_deliveries, webhook_subscriptions
 *
 * À implémenter :
 *   - @Injectable() export class WebhookDeliveryWorker
 *   - async process(): Promise<void>
 *
 * À respecter :
 *   - BullMQ sur Redis — idempotent : un rejeu ne produit pas deux effets.
 *   - Verrou SKIP LOCKED pour éviter les doublons en concurrence.
 *   - Logs structurés (pino), sans PII ni secret.
 *
 * Migrations d'origine : 0020_app_platform
 */
import { Injectable } from '@nestjs/common';

/** Worker `webhook-delivery` — job BullMQ idempotent. */
@Injectable()
export class WebhookDeliveryCron {
  /**
   * Traite un job (idempotent : un rejeu ne produit pas deux effets).
   */
  async process(_job?: unknown): Promise<void> {
    // TODO: implémenter
  }
}
