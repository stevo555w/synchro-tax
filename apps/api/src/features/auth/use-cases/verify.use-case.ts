/**
 * Rôle : Orchestrateur du flux de vérification de contact (email ou
 * téléphone) après une inscription.
 *
 * Dépend de :
 *   - `../users/users.repository.ts` (findByEmail, findByPhone, update)
 *   - `../verification-challenges/verification-challenges.service.ts`
 *     (verifyChallenge)
 *   - `../auth-welcome-email-deliveries.repository.ts` (outbox durable de bienvenue)
 *   - le worker de `auth_verification_deliveries` (livraison OTP)
 *
 * Ressources DB touchées : `users`, `verification_challenges`,
 * `auth_verification_deliveries`, `auth_welcome_email_deliveries`.
 *
 * À respecter :
 *   - **Résolution de l'utilisateur** : le client ne connaît pas son
 *     `userId` (il n'a pas de session). On le retrouve par email ou
 *     téléphone (lookup anonyme — policy RLS à vérifier).
 *   - **PURPOSE `signup` uniquement** : cet endpoint sert à finaliser
 *     l'inscription. `password_reset` et `sensitive_action` ont leurs
 *     propres endpoints.
 *   - **Transition `pending_verification` → `active`** : si l'utilisateur
 *     était `pending_verification` et que la vérification réussit, on
 *     passe son statut à `active` et on pose `email_verified_at` ou
 *     `phone_verified_at`.
 *   - **NE PAS créer de session** : le client doit appeler `POST
 *     /v1/auth/login` après. L'auto-login est un anti-pattern pour un
 *     endpoint public (contourne le MFA si enrôlé).
 *   - **Rate-limit** : les endpoints publics sont protégés par le
 *     rate-limit global du `POST /v1/auth/*`.
 *   - **Idempotence** : si l'utilisateur est déjà `active` et que la
 *     vérification réussit, on retourne `{ verified: true, alreadyActive: true }`
 *     sans réécrire les timestamps.
 *
 * Migrations d'origine : 0002_identity, 0027_auth_welcome_email_delivery
 */

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import { AuthVerificationLinkTokenService } from '../../../auth/auth-verification-link-token.service';
import { PasswordResetTokenService } from '../../../auth/password-reset-token.service';
import { AuthLinkWatchService } from '../auth-link-watch.service';
import { UsersRepository } from '../users/users.repository';
import { VerificationChallengesService } from '../verification-challenges/verification-challenges.service';
import { AuthWelcomeEmailDeliveriesRepository } from '../auth-welcome-email-deliveries.repository';
import {
  AUTH_CONTACT_CHANGE_TTL_SECONDS,
  VerifyBody,
  AUTH_RESEND_COOLDOWN_SECONDS,
  type VerifyResendBody,
  type VerifyResendResponse,
} from '../auth.dto';

/**
 * Résultat de `execute()`.
 */
export interface VerifyResult {
  verified: true;
  userId: string;
  /** Vrai si l'utilisateur était déjà `active` (re-vérification). */
  alreadyActive: boolean;
  /** Canal effectivement vérifié. */
  channel: 'email' | 'phone';
  /** Jeton court pour définir le premier mot de passe après un lien d'invitation. */
  passwordSetup?: { resetToken: string; expiresAt: string; email: string };
}

@Injectable()
export class VerifyUseCase {
  private readonly logger = new Logger(VerifyUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly challenges: VerificationChallengesService,
    private readonly welcomeEmails: AuthWelcomeEmailDeliveriesRepository,
    private readonly verificationLinks: AuthVerificationLinkTokenService,
    private readonly resetToken: PasswordResetTokenService,
    private readonly linkWatch: AuthLinkWatchService,
  ) {}

  /**
   * Exécute la vérification de contact.
   *
   * @param ctx   Contexte tenant (anonyme : `userId = null`)
   * @param input Email/téléphone + code
   * @throws BadRequestException (400) si code invalide/expiré
   * @throws NotFoundException (404) si l'utilisateur n'existe pas — on
   *         peut aussi renvoyer 400 générique pour ne pas révéler
   *         l'existence de comptes (à trancher côté produit)
   */
  async execute(ctx: TenantContext, input: VerifyBody): Promise<VerifyResult> {
    // 1. Résolution de l'utilisateur
    const user = input.email
      ? await this.users.findByEmail(ctx, input.email)
      : await this.users.findByPhone(ctx, input.phoneE164 ?? '');

    if (!user) {
      // Anti-énumération : on renvoie 400 comme un code invalide plutôt
      // que 404 — un attaquant ne peut pas distinguer "compte absent"
      // de "code faux".
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-challenge-invalid',
        title: 'Code invalide',
        status: 400,
        detail: 'Le code saisi est incorrect ou expiré.',
        code: 'auth.challenge_invalid',
      });
    }

    // 2. Vérification du challenge (consomme en cas de succès)
    //    allowedPurposes = ['signup', 'contact_change'] — voir service
    // 2. Détermine le canal et passe le contexte RLS de l'utilisateur.
    const channel: 'email' | 'phone' = input.email ? 'email' : 'phone';
    const alreadyActive = user.status === 'active';
    const userCtx: TenantContext = { ...ctx, userId: user.id };
    const { purpose } = await this.challenges.verify(
      userCtx,
      user.id,
      input.code,
      ['signup', 'contact_change'],
    );

    // 3. Signup verifies the selected contact; pending accounts are activated.
    if (purpose === 'signup') {
      await this.users.markContactVerified(userCtx, user.id, channel);
      const newlyActivated = user.status === 'pending_verification';
      if (newlyActivated) {
        await this.users.changeStatus(userCtx, user.id, 'active');
      }

      this.logger.log(
        `Utilisateur activé (user=${user.id}, channel=${channel}, purpose=${purpose})`,
      );
      if (
        newlyActivated &&
        user.email &&
        (channel === 'email' || user.emailVerifiedAt)
      ) {
        await this.enqueueWelcomeEmail(userCtx, user.id);
      }
    }

    return {
      verified: true,
      userId: user.id,
      alreadyActive,
      channel,
    };
  }

  async executeLink(ctx: TenantContext, token: string): Promise<VerifyResult> {
    const payload = this.verificationLinks.verify(token, 'signup');
    if (!payload) throw this.invalidChallenge();

    const userCtx: TenantContext = { ...ctx, userId: payload.userId };
    const challenge = await this.challenges.findByIdForPurpose(
      userCtx,
      payload.userId,
      payload.challengeId,
      'signup',
    );
    if (!challenge) throw this.invalidChallenge();

    const consumed = await this.challenges.consumeIfActive(
      userCtx,
      payload.userId,
      payload.challengeId,
      'signup',
    );
    if (!consumed) throw this.invalidChallenge();

    const user = await this.users.findById(userCtx, payload.userId);
    if (!user) throw this.invalidChallenge();

    const alreadyActive = user.status === 'active';
    if (challenge.purpose === 'signup') {
      await this.users.markContactVerified(userCtx, user.id, challenge.channel);
      if (user.status === 'pending_verification') {
        await this.users.changeStatus(userCtx, user.id, 'active');
      }
      await this.linkWatch.markVerified(payload.challengeId);
      if (
        user.status === 'pending_verification' &&
        user.email &&
        (challenge.channel === 'email' || user.emailVerifiedAt)
      ) {
        await this.enqueueWelcomeEmail(userCtx, user.id);
      }
    }

    const setupToken =
      challenge.nextAction === 'password-reset' &&
      challenge.channel === 'email' &&
      user.email &&
      user.email.toLowerCase() === challenge.target.toLowerCase() &&
      !user.passwordHash &&
      (user.status === 'pending_verification' || user.status === 'active')
        ? this.resetToken.generate(user.id, challenge.id)
        : undefined;
    const passwordSetup =
      setupToken && user.email
        ? {
            resetToken: setupToken.token,
            expiresAt: setupToken.expiresAt,
            email: user.email,
          }
        : undefined;

    return {
      verified: true,
      userId: user.id,
      alreadyActive,
      channel: challenge.channel,
      ...(passwordSetup ? { passwordSetup } : {}),
    };
  }

  /**
   * Enqueue a welcome notification without waiting for the email provider.
   * Verification remains successful if the optional notification cannot be
   * persisted; that failure is logged for operational recovery.
   */
  private async enqueueWelcomeEmail(
    ctx: TenantContext,
    userId: string,
  ): Promise<void> {
    try {
      await this.welcomeEmails.enqueue(ctx, userId);
    } catch (error) {
      this.logger.error(
        `Unable to queue welcome email (user=${userId}, error=${error instanceof Error ? error.name : 'UnknownError'})`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RESEND — renvoie un nouveau code `signup` (rate-limited)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * **Renvoi de code OTP `signup`** — redemande un nouveau code sans
   * refaire l'inscription complète (`/register`). Utile quand le code
   * a expiré (TTL 10 min) ou n'est jamais arrivé (spam, gateway down).
   *
   * **Séquence** :
   *   1. Résout l'utilisateur par email/phone (lookup anonyme).
   *   2. **Si user inconnu → 404 `auth.no_active_challenge`** (anti-
   *      énum PARTIELLE — le user est déjà en train de vérifier SON
   *      contact, donc l'existence du compte est déjà connue).
   *   3. Cherche le challenge actif `signup` ou `contact_change`.
   *      Aucun → même 404 `auth.no_active_challenge`.
   *   4. Vérifie le cooldown (`createdAt + 60s`).
   *      Trop tôt → 429 `auth.resend_too_early`.
   *   5. Crée un NOUVEAU challenge et met durablement le nouveau code
   *      en file pour le worker email/SMS.
   *   6. Retourne `{ ok: true, resendAvailableAt }` avec le nouveau
   *      cooldown (now + 60s).
   *
   * ⚠️ **Consommation IMPLICITE de l'ancien challenge** —
   *    `challenges.createForDelivery()` remplace les challenges actifs du même
   *    (user, purpose) avant d'insérer le nouveau. L'ancien code
   *    déjà livré devient INVALIDE — l'utilisateur doit utiliser le
   *    nouveau code une fois sa livraison acceptée.
   *
   * ⚠️ **Livraison différée** — le code en clair n'est jamais retourné
   *    au client; seul son ciphertext est remis au worker.
   *
   * @param ctx   Contexte tenant (anonyme — `userId = null`).
   * @param input `{ email? | phoneE164? }` (XOR).
   * @returns `{ ok: true, resendAvailableAt }` — succès.
   *
   * @throws `BadRequestException` (400) :
   *   - XOR email/phone (validation Zod — ne devrait jamais arriver si
   *     le controller utilise `VerifyResendSchema`).
   *
   * @throws `NotFoundException` (404) :
   *   - `auth.no_active_challenge` — user inconnu OU aucun challenge
   *     actif `signup`/`contact_change` pour ce contact. Le user doit
   *     refaire `/register`.
   *
   * @throws `TooManyRequestsException` (429) :
   *   - `auth.resend_too_early` — un renvoi a déjà eu lieu il y a
   *     moins de `AUTH_RESEND_COOLDOWN_SECONDS` (60 s).
   */
  async executeResend(
    ctx: TenantContext,
    input: VerifyResendBody,
  ): Promise<VerifyResendResponse> {
    const cooldownMs = AUTH_RESEND_COOLDOWN_SECONDS * 1000;
    const now = Date.now();

    // ── 1. Résolution de l'utilisateur ────────────────────────────────
    const user = input.email
      ? await this.users.findByEmail(ctx, input.email)
      : await this.users.findByPhone(ctx, input.phoneE164 ?? '');

    if (!user) {
      // Anti-énumération PARTIELLE — voir JSDoc.
      throw this.noActiveChallenge();
    }

    const userCtx: TenantContext = { ...ctx, userId: user.id };

    // ── 2. Challenge actif requis ─────────────────────────────────────
    //
    // ⚠️ **On accepte `signup` OU `contact_change`** — cohérent avec
    //    `execute()` qui autorise les deux purposes sur cet endpoint.
    //    Un utilisateur en cours de changement de contact peut aussi
    //    renvoyer son code.
    const existingSignup = await this.challenges.findActiveByPurpose(
      userCtx,
      user.id,
      'signup',
    );
    const existingContactChange = await this.challenges.findActiveByPurpose(
      userCtx,
      user.id,
      'contact_change',
    );
    const existing = existingSignup ?? existingContactChange;

    if (!existing) {
      throw this.noActiveChallenge();
    }

    // ── 3. Cooldown ────────────────────────────────────────────────────
    //
    // ⚠️ **`HttpException` + `HttpStatus.TOO_MANY_REQUESTS`** —
    //    NestJS n'expose PAS de `TooManyRequestsException` (429 ne
    //    fait pas partie des exceptions prêtes à l'emploi). On
    //    construit l'exception manuellement avec le status 429
    //    porté par le second argument (`HttpException` l'extrait
    //    pour positionner `res.status(429)`).
    const ageMs = now - existing.createdAt.getTime();
    if (ageMs < cooldownMs) {
      const waitSeconds = Math.ceil((cooldownMs - ageMs) / 1000);
      throw new HttpException(
        {
          type: 'https://guc.cm/errors/auth-resend-too-early',
          title: 'Trop tôt',
          status: HttpStatus.TOO_MANY_REQUESTS,
          detail: `Patientez ${waitSeconds} seconde${waitSeconds > 1 ? 's' : ''} avant de renvoyer.`,
          code: 'auth.resend_too_early',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // ── 4. Création du nouveau challenge ──────────────────────────────
    //
    // ⚠️ `challenges.createForDelivery()` remplace l'ancien challenge du même
    //    (user, purpose) avant d'insérer. L'ancien code devient
    //    invalide — le nouveau code est le SEUL valide.
    const channel = input.email ? 'email' : 'phone';
    const target = input.email ?? input.phoneE164 ?? '';

    const created = await this.challenges.createForDelivery(userCtx, {
      userId: user.id,
      channel,
      target,
      purpose: existing.purpose,
      ...(existing.purpose === 'contact_change'
        ? { ttlSeconds: AUTH_CONTACT_CHANGE_TTL_SECONDS }
        : {}),
      ...(input.next ? { nextAction: input.next } : {}),
    });
    this.logger.log(
      `Resend code queued (user=${user.id}, channel=${channel}, purpose=${existing.purpose})`,
    );

    // ── 5. Réponse ────────────────────────────────────────────────────
    return {
      ok: true,
      resendAvailableAt: new Date(
        created.createdAt.getTime() + cooldownMs,
      ).toISOString(),
      challengeExpiresAt: created.expiresAt.toISOString(),
    };
  }

  /**
   * Construit l'exception 404 `auth.no_active_challenge` (anti-énum
   * partielle pour `verify/resend`).
   *
   * @internal
   */
  private noActiveChallenge(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/auth-no-active-challenge',
      title: 'Aucun challenge actif',
      status: 404,
      detail:
        'Aucun challenge de vérification actif pour ce contact. ' +
        'Refaites l’inscription pour recevoir un nouveau code.',
      code: 'auth.no_active_challenge',
    });
  }

  private invalidChallenge(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/auth-challenge-invalid',
      title: 'Code or link invalid',
      status: 400,
      detail: 'The verification code or link is invalid or expired.',
      code: 'auth.challenge_invalid',
    });
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════
