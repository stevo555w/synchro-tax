import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { AuthEmailService } from './auth-email.service';
import {
  AuthWelcomeEmailDeliveriesRepository,
  MAX_AUTH_WELCOME_EMAIL_ATTEMPTS,
} from './auth-welcome-email-deliveries.repository';

const RETRY_DELAY_SECONDS = [5, 15, 30, 60] as const;
const CLAIM_UNAVAILABLE_BACKOFF_MS = 30_000;
type ClaimedDelivery = NonNullable<
  Awaited<ReturnType<AuthWelcomeEmailDeliveriesRepository['claimNext']>>
>;

/** Delivers queued account welcome emails outside verification/login HTTP requests. */
@Injectable()
export class AuthWelcomeEmailDeliveryCron {
  private readonly logger = new Logger(AuthWelcomeEmailDeliveryCron.name);
  private nextClaimAttemptAt = 0;
  private isRunning = false;

  /**
   * Configure le dépôt de file et le client d'envoi des courriels auth.
   *
   * @param deliveries Dépôt qui réclame et finalise les demandes durables.
   * @param authEmail Passerelle qui rend et envoie le template de bienvenue.
   */
  constructor(
    private readonly deliveries: AuthWelcomeEmailDeliveriesRepository,
    private readonly authEmail: AuthEmailService,
  ) {}

  /** Claims and processes up to ten welcome emails every two seconds. */
  @Cron('*/2 * * * * *', {
    name: 'auth-welcome-email-delivery',
    timeZone: 'UTC',
  })
  async run(): Promise<void> {
    if (this.isRunning || Date.now() < this.nextClaimAttemptAt) return;
    this.isRunning = true;

    try {
      await this.processBatch();
    } finally {
      this.isRunning = false;
    }
  }

  private async processBatch(): Promise<void> {
    for (let processed = 0; processed < 10; processed += 1) {
      let delivery: ClaimedDelivery | null;
      try {
        delivery = await this.deliveries.claimNext();
      } catch (error) {
        if (error instanceof ServiceUnavailableException) {
          this.nextClaimAttemptAt = Date.now() + CLAIM_UNAVAILABLE_BACKOFF_MS;
        }
        this.logger.error(
          `Unable to claim a welcome email (error=${error instanceof Error ? error.name : 'UnknownError'})`,
        );
        return;
      }

      this.nextClaimAttemptAt = 0;
      if (!delivery) return;
      try {
        await this.deliver(delivery);
      } catch (error) {
        this.logger.error(
          `Welcome email processing interrupted (delivery=${delivery.id}, error=${error instanceof Error ? error.name : 'UnknownError'})`,
        );
      }
    }
  }

  /** Envoie le message et termine ou replanifie la demande réclamée. */
  private async deliver(delivery: ClaimedDelivery): Promise<void> {
    try {
      const firstName =
        delivery.fullName.trim().split(/\s+/)[0] ?? delivery.fullName;
      const accepted = await this.authEmail.send({
        template: 'welcome',
        to: delivery.email,
        locale: delivery.locale,
        translationParams: { firstName },
      });

      if (accepted) {
        await this.deliveries.markCompleted(delivery.id, delivery.claimToken);
        this.logger.log(`Welcome email accepted (delivery=${delivery.id})`);
        return;
      }

      await this.scheduleRetry(delivery, 'provider_not_accepted');
    } catch (error) {
      await this.scheduleRetry(
        delivery,
        error instanceof Error
          ? 'delivery_provider_error'
          : 'delivery_unknown_error',
      );
    }
  }

  /** Applique le backoff ou termine la demande après la dernière tentative. */
  private async scheduleRetry(
    delivery: ClaimedDelivery,
    errorCode: string,
  ): Promise<void> {
    if (delivery.attempts >= MAX_AUTH_WELCOME_EMAIL_ATTEMPTS) {
      await this.deliveries.markFailed(
        delivery.id,
        delivery.claimToken,
        errorCode,
      );
      this.logger.error(
        `Welcome email delivery exhausted retries (delivery=${delivery.id}, code=${errorCode})`,
      );
      return;
    }

    const delay =
      RETRY_DELAY_SECONDS[delivery.attempts - 1] ??
      RETRY_DELAY_SECONDS[RETRY_DELAY_SECONDS.length - 1];
    await this.deliveries.scheduleRetry(
      delivery.id,
      delivery.claimToken,
      errorCode,
      delay,
    );
    this.logger.warn(
      `Welcome email delivery scheduled for retry (delivery=${delivery.id}, attempt=${delivery.attempts}, delay_seconds=${delay}, code=${errorCode})`,
    );
  }
}
