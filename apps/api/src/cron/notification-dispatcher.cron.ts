/**
 * Rôle : Envoie notification_deliveries par canal (in_app/email/sms/push). Reprend sur échec (backoff exponentiel), désactive après 5 échecs consécutifs.
 *
 * Dépend de :
 *   - apps/api/src/integrations/route-executor.ts
 *
 * Ressources DB touchées : notification_deliveries, message_templates
 *
 * À implémenter :
 *   - @Injectable() export class NotificationDispatcherWorker
 *   - async process(): Promise<void>
 *
 * À respecter :
 *   - BullMQ sur Redis — idempotent : un rejeu ne produit pas deux effets.
 *   - Verrou SKIP LOCKED pour éviter les doublons en concurrence.
 *   - Logs structurés (pino), sans PII ni secret.
 *
 * Migrations d'origine : 0009_platform, 0019_channels_security
 */
import { Injectable } from '@nestjs/common';

/** Worker `notification-dispatcher` — job BullMQ idempotent. */
@Injectable()
export class NotificationDispatcherCron {
  /**
   * Traite un job (idempotent : un rejeu ne produit pas deux effets).
   */
  async process(_job?: unknown): Promise<void> {
    // TODO: implémenter
  }
}
