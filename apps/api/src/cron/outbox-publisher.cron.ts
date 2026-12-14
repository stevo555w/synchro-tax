/**
 * Rôle : Publie les outbox_events non publiés vers Redis (SKIP LOCKED), marque published_at, tolère les rejeux (idempotence par dedupe_key).
 *
 * Dépend de :
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : outbox_events
 *
 * À implémenter :
 *   - @Injectable() export class OutboxPublisherWorker
 *   - async process(): Promise<void>
 *
 * À respecter :
 *   - BullMQ sur Redis — idempotent : un rejeu ne produit pas deux effets.
 *   - Verrou SKIP LOCKED pour éviter les doublons en concurrence.
 *   - Logs structurés (pino), sans PII ni secret.
 *
 * Migrations d'origine : 0009_platform
 */
import { Injectable } from '@nestjs/common';

/** Worker `outbox-publisher` — job BullMQ idempotent. */
@Injectable()
export class OutboxPublisherCron {
  /**
   * Traite un job (idempotent : un rejeu ne produit pas deux effets).
   */
  async process(_job?: unknown): Promise<void> {
    // TODO: implémenter
  }
}
