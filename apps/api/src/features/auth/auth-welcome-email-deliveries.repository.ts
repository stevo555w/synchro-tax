import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../database/sql-repository';
import { TenantContextRunner } from '../../database/tenant-context';
import type { TenantContext } from '../../database/tenant-context';

export const MAX_AUTH_WELCOME_EMAIL_ATTEMPTS = 5;

/** Welcome-email request claimed by a worker under its current lease. */
export interface ClaimedAuthWelcomeEmailDelivery {
  id: string;
  claimToken: string;
  attempts: number;
  userId: string;
  email: string;
  fullName: string;
  locale: string;
}

/**
 * Persists and claims welcome-email work.
 *
 * User requests may enqueue only for their own user ID. All claim and state
 * transitions run under the system role and require the current claim token.
 */
@Injectable()
export class AuthWelcomeEmailDeliveriesRepository extends SqlRepository {
  /**
   * Connecte le dépôt au runner partagé des contextes RLS et système.
   *
   * @param runner Exécuteur transactionnel des requêtes auth.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Enqueues one welcome email for a user in the current RLS context.
   * Repeated verification is idempotent because each user has one queue row.
   */
  async enqueue(ctx: TenantContext, userId: string): Promise<boolean> {
    const affected = await this.execute(
      ctx,
      `INSERT INTO auth_welcome_email_deliveries (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );
    return affected > 0;
  }

  /** Enqueues a welcome email for a newly created system-authenticated user. */
  async enqueueAsSystem(userId: string): Promise<boolean> {
    const affected = await this.executeAsSystem(
      `INSERT INTO auth_welcome_email_deliveries (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );
    return affected > 0;
  }

  /**
   * Claims one ready delivery while preventing duplicate concurrent work.
   * Ineligible recipients and exhausted requests become terminal; old
   * terminal rows are purged after 30 days.
   */
  async claimNext(): Promise<ClaimedAuthWelcomeEmailDelivery | null> {
    return this.runner.runAsSystem(async (q) => {
      await q.query(
        `DELETE FROM auth_welcome_email_deliveries
          WHERE (completed_at IS NOT NULL OR failed_at IS NOT NULL)
            AND created_at < now() - INTERVAL '30 days'`,
      );

      await q.query(
        `UPDATE auth_welcome_email_deliveries d
            SET failed_at = now(),
                locked_until = NULL,
                claim_token = NULL,
                last_error_code = 'recipient_unavailable'
           FROM users u
          WHERE d.user_id = u.id
            AND d.completed_at IS NULL
            AND d.failed_at IS NULL
            AND (u.status <> 'active' OR u.email IS NULL OR u.email_verified_at IS NULL)`,
      );

      await q.query(
        `UPDATE auth_welcome_email_deliveries
            SET failed_at = now(),
                locked_until = NULL,
                claim_token = NULL,
                last_error_code = 'max_attempts_exhausted'
          WHERE completed_at IS NULL
            AND failed_at IS NULL
            AND attempts >= $1
            AND (locked_until IS NULL OR locked_until < now())`,
        [MAX_AUTH_WELCOME_EMAIL_ATTEMPTS],
      );

      const { rows } = await q.query<ClaimedAuthWelcomeEmailDelivery>(
        `WITH candidate AS (
           SELECT d.id
             FROM auth_welcome_email_deliveries d
             JOIN users u ON u.id = d.user_id
            WHERE d.completed_at IS NULL
              AND d.failed_at IS NULL
              AND d.available_at <= now()
              AND (d.locked_until IS NULL OR d.locked_until < now())
              AND d.attempts < $1
              AND u.status = 'active'
              AND u.email IS NOT NULL
              AND u.email_verified_at IS NOT NULL
            ORDER BY d.available_at, d.created_at
            FOR UPDATE OF d SKIP LOCKED
            LIMIT 1
         ),
         claimed AS (
           UPDATE auth_welcome_email_deliveries d
              SET attempts = d.attempts + 1,
                  locked_until = now() + INTERVAL '2 minutes',
                  claim_token = gen_random_uuid()
             FROM candidate
            WHERE d.id = candidate.id
           RETURNING d.id, d.user_id AS "userId", d.attempts,
                     d.claim_token AS "claimToken"
         )
         SELECT claimed.id, claimed."userId", claimed.attempts,
                claimed."claimToken", u.email,
                u.full_name AS "fullName", u.locale
           FROM claimed
           JOIN users u ON u.id = claimed."userId"`,
        [MAX_AUTH_WELCOME_EMAIL_ATTEMPTS],
      );
      return rows[0] ?? null;
    });
  }

  /** Completes a delivery accepted by the provider for the current lease. */
  async markCompleted(id: string, claimToken: string): Promise<boolean> {
    return (
      (await this.executeAsSystem(
        `UPDATE auth_welcome_email_deliveries
            SET completed_at = now(),
                locked_until = NULL,
                claim_token = NULL,
                last_error_code = NULL
          WHERE id = $1 AND claim_token = $2 AND completed_at IS NULL`,
        [id, claimToken],
      )) > 0
    );
  }

  /** Marks a delivery terminal after an unrecoverable condition. */
  async markFailed(
    id: string,
    claimToken: string,
    errorCode: string,
  ): Promise<boolean> {
    return (
      (await this.executeAsSystem(
        `UPDATE auth_welcome_email_deliveries
            SET failed_at = now(),
                locked_until = NULL,
                claim_token = NULL,
                last_error_code = $3
          WHERE id = $1 AND claim_token = $2 AND completed_at IS NULL`,
        [id, claimToken, errorCode],
      )) > 0
    );
  }

  /** Releases a failed attempt and schedules a retry, or marks it terminal. */
  async scheduleRetry(
    id: string,
    claimToken: string,
    errorCode: string,
    delaySeconds: number,
  ): Promise<boolean> {
    return (
      (await this.executeAsSystem(
        `UPDATE auth_welcome_email_deliveries
            SET available_at = now() + ($4 * INTERVAL '1 second'),
                locked_until = NULL,
                claim_token = NULL,
                last_error_code = $3,
                failed_at = CASE WHEN attempts >= $5 THEN now() ELSE NULL END
          WHERE id = $1 AND claim_token = $2 AND completed_at IS NULL`,
        [
          id,
          claimToken,
          errorCode,
          delaySeconds,
          MAX_AUTH_WELCOME_EMAIL_ATTEMPTS,
        ],
      )) > 0
    );
  }
}
