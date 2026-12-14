/**
 * Rôle : Purge quotidienne des lignes expirées (sessions et challenges).
 * Tâche admin — pas de logique métier
 * (pas de use-case dédié : `TenantContextRunner` + SQL direct).
 *
 * ⚠️ **Pourquoi pas de use-case** — les purgers sont des DELETE
 *    idempotents sur des tables append-only (sessions, tokens). Un
 *    use-case serait un wrapper vide. Les crons métier (paiements,
 *    notifications) ONT un use-case parce qu'ils orchestrent plusieurs
 *    tables + audit.
 *
 * ⚠️ **Rétention** — 30 jours après expiration pour `user_sessions`
 *    (audit trail) et 7 jours après expiration pour
 *    `verification_challenges` (diagnostic et support).
 */
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { TenantContextRunner } from '../database/tenant-context.js';

@Injectable()
export class ExpiryPurgerCron {
  private readonly logger = new Logger(ExpiryPurgerCron.name);

  constructor(private readonly runner: TenantContextRunner) {}

  @Cron('0 3 * * *', { name: 'expiry-purger', timeZone: 'UTC' })
  async run(): Promise<void> {
    const startedAt = Date.now();
    this.logger.log('Expiry purger démarré (cron @ 3h UTC)');

    try {
      const stats = await this.runner.run(
        { userId: null, organizationIds: [] },
        async (q) => {
          const sessions = await q.query(
            `DELETE FROM user_sessions
              WHERE expires_at < now() - INTERVAL '30 days'`,
          );
          const challenges = await q.query(
            `DELETE FROM verification_challenges
              WHERE expires_at < now() - INTERVAL '7 days'`,
          );
          return {
            sessions: sessions.rowCount ?? 0,
            challenges: challenges.rowCount ?? 0,
          };
        },
      );

      this.logger.log(
        `Expiry purger terminé en ${Date.now() - startedAt}ms — ` +
          `sessions=${stats.sessions}, challenges=${stats.challenges}`,
      );
    } catch (err) {
      this.logger.error(
        `Expiry purger ÉCHOUÉ : ${(err as Error).message}`,
        (err as Error).stack,
      );
    }
  }
}
