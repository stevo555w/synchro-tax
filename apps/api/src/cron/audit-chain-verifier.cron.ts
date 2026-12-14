/**
 * Rôle : Vérifie verify_audit_chain() toutes les 5 min. Alerte si la chaîne est rompue (suppression ou altération d'un audit_event).
 *
 * Dépend de :
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : audit_events
 *
 * À implémenter :
 *   - @Injectable() export class AuditChainVerifierWorker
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

/** Worker `audit-chain-verifier` — job BullMQ idempotent. */
@Injectable()
export class AuditChainVerifierCron {
  /**
   * Traite un job (idempotent : un rejeu ne produit pas deux effets).
   */
  async process(_job?: unknown): Promise<void> {
    // TODO: implémenter
  }
}
