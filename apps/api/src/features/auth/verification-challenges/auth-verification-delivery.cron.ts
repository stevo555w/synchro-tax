import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { AuthEmailService } from '../auth-email.service';
import { AuthSmsService } from '../auth-sms.service';
import { AuthVerificationLinkTokenService } from '../../../auth/auth-verification-link-token.service';
import { ContactChangeTokenService } from '../../../auth/contact-change-token.service';
import { AuthVerificationDeliveryCipher } from './auth-verification-delivery-cipher';
import {
  AuthVerificationDeliveriesRepository,
  MAX_AUTH_VERIFICATION_DELIVERY_ATTEMPTS,
} from './auth-verification-deliveries.repository';

/** Reprises après les quatre premières tentatives, en secondes. */
const RETRY_DELAY_SECONDS = [5, 15, 30, 60] as const;
const CLAIM_UNAVAILABLE_BACKOFF_MS = 30_000;
type ClaimedDelivery = NonNullable<
  Awaited<ReturnType<AuthVerificationDeliveriesRepository['claimNext']>>
>;

/**
 * Livre les codes OTP durables des parcours d'inscription, de réinitialisation
 * de mot de passe et de changement de contact.
 *
 * Le worker interroge la file toutes les deux secondes, traite au plus dix
 * lignes par invocation et utilise le bail du dépôt pour se coordonner entre
 * instances. L'acceptation du fournisseur ne garantit pas la réception finale.
 */
@Injectable()
export class AuthVerificationDeliveryCron {
  private readonly logger = new Logger(AuthVerificationDeliveryCron.name);
  private nextClaimAttemptAt = 0;
  private isRunning = false;

  /**
   * Initialise les dépendances nécessaires au traitement des livraisons.
   *
   * @param deliveries Dépôt d'outbox exécuté en contexte système.
   * @param cipher Déchiffre un OTP juste avant sa livraison.
   * @param authEmail Envoie les courriels localisés.
   * @param authSms Envoie les SMS localisés.
   * @param verificationLinks Génère les liens signup et password reset.
   * @param contactChangeTokens Génère les liens de validation de nouveau contact.
   */
  constructor(
    private readonly deliveries: AuthVerificationDeliveriesRepository,
    private readonly cipher: AuthVerificationDeliveryCipher,
    private readonly authEmail: AuthEmailService,
    private readonly authSms: AuthSmsService,
    private readonly verificationLinks: AuthVerificationLinkTokenService,
    private readonly contactChangeTokens: ContactChangeTokenService,
  ) {}

  /**
   * Traite jusqu'à dix demandes d'envoi prêtes toutes les deux secondes.
   * Une panne de réclamation arrête l'invocation; une panne sur une ligne
   * est journalisée et récupérée après l'expiration de son bail.
   */
  @Cron('*/2 * * * * *', {
    name: 'auth-verification-delivery',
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
          `Impossible de récupérer un code de vérification (${error instanceof Error ? error.name : 'UnknownError'})`,
        );
        return;
      }

      this.nextClaimAttemptAt = 0;
      if (!delivery) return;
      try {
        await this.deliver(delivery);
      } catch (error) {
        this.logger.error(
          `Traitement de livraison interrompu (delivery=${delivery.id}, error=${error instanceof Error ? error.name : 'UnknownError'})`,
        );
      }
    }
  }

  /**
   * Déchiffre une demande réclamée, puis la termine, la replanifie ou la
   * marque en échec définitif selon le résultat du fournisseur.
   *
   * @param delivery Demande de livraison tenue par le bail courant.
   */
  private async deliver(delivery: ClaimedDelivery): Promise<void> {
    let code: string;
    try {
      code = this.cipher.decrypt(delivery);
    } catch {
      await this.deliveries.markFailed(
        delivery.id,
        delivery.claimToken,
        'payload_decryption_failed',
      );
      this.logger.error(
        `Code de vérification illisible (delivery=${delivery.id})`,
      );
      return;
    }

    try {
      const sent = await this.sendCode(delivery, code);
      if (sent) {
        await this.deliveries.markCompleted(delivery.id, delivery.claimToken);
        this.logger.log(
          `Code de vérification accepté (delivery=${delivery.id}, channel=${delivery.channel})`,
        );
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

  /**
   * Envoie un OTP via le template et le lien propres à son parcours. Les
   * liens sont signés au moment de la livraison pour vérifier le challenge
   * encore actif au moment où le destinataire les ouvre.
   *
   * @param delivery Métadonnées de la demande d'envoi réclamée.
   * @param code Code OTP déchiffré uniquement pour cette livraison.
   * @returns `true` si le fournisseur a accepté le message.
   */
  private async sendCode(
    delivery: ClaimedDelivery,
    code: string,
  ): Promise<boolean> {
    const firstName =
      delivery.fullName.trim().split(/\s+/)[0] ?? delivery.fullName;
    const minutes = delivery.purpose === 'contact_change' ? 15 : 10;

    if (delivery.purpose === 'contact_change') {
      const { token } = this.contactChangeTokens.generateChangeToken(
        delivery.userId,
        delivery.challengeId,
        delivery.channel,
      );
      const verifyUrl = `${this.authEmail.localizedUrl(
        '/contact-change/verify',
        delivery.locale,
      )}?token=${encodeURIComponent(token)}`;

      if (delivery.channel === 'email') {
        return this.authEmail.send({
          template: 'email-change-verify',
          to: delivery.target,
          locale: delivery.locale,
          translationParams: { firstName, minutes, count: 5, code },
          data: { email: delivery.target, code, verifyUrl },
        });
      }

      const sent = await this.authSms.sendCode({
        to: delivery.target,
        locale: delivery.locale,
        purpose: 'contact_change',
        code,
        expiresInMinutes: minutes,
        verificationUrl: verifyUrl,
      });
      if (sent) return true;

      if (delivery.email && delivery.emailVerifiedAt) {
        return this.authEmail.send({
          template: 'phone-change-verify',
          to: delivery.email,
          locale: delivery.locale,
          translationParams: { firstName, minutes, count: 5, code },
          data: { email: delivery.email, code, verifyUrl },
        });
      }
      return false;
    }

    if (delivery.purpose === 'password_reset') {
      if (delivery.channel === 'phone') {
        return this.authSms.sendCode({
          to: delivery.target,
          locale: delivery.locale,
          purpose: 'password_reset',
          code,
          expiresInMinutes: minutes,
        });
      }

      const token = this.verificationLinks.generate(
        delivery.userId,
        delivery.challengeId,
        'password_reset',
      );
      return this.authEmail.send({
        template: 'password-reset-code',
        to: delivery.target,
        locale: delivery.locale,
        translationParams: { firstName, minutes, count: 5, code },
        data: {
          email: delivery.target,
          code,
          resetUrl: this.authEmail.localizedUrl(
            `/password/reset/link?token=${encodeURIComponent(token)}&email=${encodeURIComponent(delivery.target)}`,
            delivery.locale,
          ),
        },
      });
    }

    if (delivery.purpose !== 'signup') {
      throw new Error(`Unsupported verification purpose: ${delivery.purpose}`);
    }

    const query = new URLSearchParams({
      token: this.verificationLinks.generate(
        delivery.userId,
        delivery.challengeId,
        'signup',
      ),
    });
    if (delivery.channel === 'phone') query.set('phone', delivery.target);
    if (delivery.nextAction) query.set('next', delivery.nextAction);
    const verifyUrl = this.authEmail.localizedUrl(
      `/verify?${query.toString()}`,
      delivery.locale,
    );

    if (delivery.channel === 'phone') {
      return this.authSms.sendCode({
        to: delivery.target,
        locale: delivery.locale,
        purpose: 'signup_verification',
        code,
        expiresInMinutes: minutes,
        verificationUrl: verifyUrl,
      });
    }

    return this.authEmail.send({
      template: 'verify-code',
      to: delivery.target,
      locale: delivery.locale,
      translationParams: { firstName, minutes, count: 5, code },
      data: {
        email: delivery.target,
        code,
        expiresIn: minutes,
        maxAttempts: 5,
        verifyUrl,
      },
    });
  }

  /**
   * Planifie une nouvelle tentative ou marque l'échec après épuisement du
   * nombre maximal de tentatives. Le code OTP reste chiffré jusqu'à l'état
   * terminal, où le dépôt efface son contenu.
   *
   * @param delivery Demande de livraison détenue par le worker.
   * @param errorCode Code stable de classification de l'échec.
   */
  private async scheduleRetry(
    delivery: ClaimedDelivery,
    errorCode: string,
  ): Promise<void> {
    if (delivery.attempts >= MAX_AUTH_VERIFICATION_DELIVERY_ATTEMPTS) {
      await this.deliveries.markFailed(
        delivery.id,
        delivery.claimToken,
        errorCode,
      );
      this.logger.error(
        `Livraison abandonnée après ${delivery.attempts} tentatives (delivery=${delivery.id})`,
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
      `Livraison reportée (delivery=${delivery.id}, attempt=${delivery.attempts}, retry_in=${delay}s)`,
    );
  }
}
