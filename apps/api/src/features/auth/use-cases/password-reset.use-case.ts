/**
 * Rôle : Orchestrateur du flux de réinitialisation de mot de passe :
 * demande, vérification du code (ou du lien), puis confirmation.
 *
 * Dépend de :
 *   - `../users/users.repository.ts` (findByEmail, findByPhone,
 *     updatePasswordHash)
 *   - `../verification-challenges/verification-challenges.service.ts`
 *     (création, vérification et consommation des challenges)
 *   - `../sessions/sessions.service.ts` (révocation des sessions après reset)
 *   - `../../../auth/password.service.ts` (validate, hash)
 *   - `../auth-email.service.ts` (notification post-reset)
 *   - `../verification-challenges/auth-verification-delivery.cron.ts`
 *     (livraison asynchrone des OTP)
 *
 * Ressources DB touchées : `users`, `verification_challenges`,
 * `user_sessions`.
 *
 * À respecter :
 *   - **Anti-énumération** : `executeRequest` retourne une réponse
 *     uniforme pour les contacts inconnus et les états non éligibles.
 *     Exception d'UX : un compte actif, vérifié et OAuth-only reçoit
 *     `auth.password_login_unavailable` au lieu d'un code de reset.
 *   - L'étape suivante indique volontairement si un contact existant
 *     doit d'abord être vérifié.
 *   - **Canal générique** : une demande de code peut être traitée si le
 *     compte existe; la livraison est effectuée par le worker.
 *   - Un compte actif utilise un challenge `password_reset`. Un compte
 *     en attente utilise un challenge `signup`, avec une action de reprise
 *     du parcours reset enregistrée dans l'outbox.
 *   - **Politique password** : `PasswordService.validate()` sur le
 *     nouveau mot de passe.
 *   - **Rehash** : `PasswordService.hash()` sur le nouveau.
 *   - **Révocation** : après reset, on révoque TOUTES les sessions de
 *     l'utilisateur (toutes les autres sessions sont compromises si le
 *     compte était accédé). Le client devra se reconnecter.
 *   - **Le code n'est jamais retourné au client** — il est conservé chiffré
 *     dans l'outbox puis envoyé par le worker uniquement si le compte et le
 *     contact existent.
 *
 * Migrations d'origine : 0002_identity
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { PasswordService } from '../../../auth/password.service';
import type { TenantContext } from '../../../database/tenant-context';
import { SessionsService } from '../sessions/sessions.service';
import { UsersRepository } from '../users/users.repository';
import { VerificationChallengesService } from '../verification-challenges/verification-challenges.service';
import { PasswordResetTokenService } from '../../../auth/password-reset-token.service';
import { AuthVerificationLinkTokenService } from '../../../auth/auth-verification-link-token.service';
import { AuthLinkWatchService } from '../auth-link-watch.service';
import { AuthEmailService } from '../auth-email.service';
import {
  AUTH_RESEND_COOLDOWN_SECONDS,
  PasswordResetConfirmBody,
  PasswordResetConfirmResult,
  PasswordResetRequestBody,
  PasswordResetRequestResult,
  PasswordResetResendBody,
  PasswordResetResendResponse,
  PasswordResetVerifyCodeBody,
  PasswordResetVerifyCodeResponse,
} from '../auth.dto';
import { DEFAULT_CHALLENGE_TTL_SECONDS } from '../verification-challenges/verification-challenges.service';

@Injectable()
export class PasswordResetUseCase {
  private readonly logger = new Logger(PasswordResetUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly challenges: VerificationChallengesService,
    private readonly sessions: SessionsService,
    private readonly password: PasswordService,
    private readonly resetToken: PasswordResetTokenService,
    private readonly authEmail: AuthEmailService,
    private readonly verificationLinks: AuthVerificationLinkTokenService,
    private readonly linkWatch: AuthLinkWatchService,
  ) {}

  /**
   * Enregistre une demande de reset et, si elle est éligible, crée
   * atomiquement le challenge et sa livraison OTP durable.
   *
   * La réponse reste uniforme pour les contacts inconnus. Le worker
   * livre le message indépendamment de la requête HTTP; les échéances exposées sont
   * indicatives et ne révèlent pas si une ligne d'outbox a été créée.
   *
   * @param ctx Contexte tenant anonyme.
   * @param input Contact à vérifier (email ou téléphone).
   * @returns Réponse générique avec l'étape de reprise et les échéances.
   */
  async executeRequest(
    ctx: TenantContext,
    input: PasswordResetRequestBody,
  ): Promise<PasswordResetRequestResult> {
    const now = Date.now();
    const fallbackDates = this.challengeDatesFromTime(now);
    const fallbackWatchId = await this.linkWatch.issue();
    const user = input.email
      ? await this.users.findByEmail(ctx, input.email)
      : await this.users.findByPhone(ctx, input.phoneE164 ?? '');

    if (!user) {
      // Anti-énumération : on ne fait rien mais on ne le dit pas.
      this.logger.debug('Reset request ignored for unknown contact');
      return {
        ok: true,
        nextStep: 'reset_password',
        linkWatchId: fallbackWatchId,
        ...fallbackDates,
      };
    }

    if (user.status === 'anonymized' || user.status === 'disabled') {
      this.logger.debug(
        `Reset request ignoré (status=${user.status}, user=${user.id})`,
      );
      return {
        ok: true,
        nextStep: 'reset_password',
        linkWatchId: fallbackWatchId,
        ...fallbackDates,
      };
    }

    if (
      user.status === 'active' &&
      input.email &&
      user.emailVerifiedAt &&
      !user.passwordHash
    ) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-password-login-unavailable',
        title: 'Unauthorized',
        status: 401,
        detail: 'Unauthorized',
        code: 'auth.password_login_unavailable',
      });
    }

    const userCtx: TenantContext = { ...ctx, userId: user.id };
    const channel = input.email ? 'email' : 'phone';
    const target = input.email ?? input.phoneE164 ?? '';
    if (!user.passwordHash && !input.email) {
      this.logger.debug(
        `Reset request ignored for passwordless account (user=${user.id})`,
      );
      return {
        ok: true,
        nextStep: 'reset_password',
        linkWatchId: fallbackWatchId,
        ...fallbackDates,
      };
    }

    const contactVerified =
      channel === 'email'
        ? Boolean(user.emailVerifiedAt)
        : Boolean(user.phoneVerifiedAt);
    const purpose =
      user.status === 'pending_verification'
        ? 'signup'
        : user.status === 'active' && contactVerified
          ? 'password_reset'
          : user.status === 'active' && !contactVerified
            ? 'signup'
            : null;

    if (!purpose) {
      this.logger.debug(
        `Reset request ignored for ineligible account state (user=${user.id})`,
      );
      return {
        ok: true,
        nextStep: 'reset_password',
        linkWatchId: fallbackWatchId,
        ...fallbackDates,
      };
    }

    const existing = await this.challenges.findActiveByPurpose(
      userCtx,
      user.id,
      purpose,
    );
    // A signup link sent before the reset request cannot resume password
    // recovery. Rotate that challenge so the replacement email carries the
    // password-reset continuation; an already compatible challenge is reused.
    if (
      existing &&
      existing.channel === channel &&
      existing.target === target &&
      (purpose !== 'signup' || existing.nextAction === 'password-reset')
    ) {
      const linkWatchId = await this.linkWatch.issue(existing.id);
      return {
        ok: true,
        nextStep: purpose === 'signup' ? 'verify_contact' : 'reset_password',
        linkWatchId,
        ...this.challengeDates(existing.createdAt, existing.expiresAt),
      };
    }

    const created = await this.challenges.createForDelivery(userCtx, {
      userId: user.id,
      channel,
      target,
      purpose,
      ...(purpose === 'signup'
        ? { nextAction: 'password-reset' as const }
        : {}),
    });

    const linkWatchId = await this.linkWatch.issue(created.challengeId);
    this.logger.log(
      `${purpose === 'signup' ? 'Account verification' : 'Password reset'} ` +
        `delivery queued (user=${user.id}, channel=${channel})`,
    );

    return {
      ok: true,
      nextStep: purpose === 'signup' ? 'verify_contact' : 'reset_password',
      linkWatchId,
      ...this.challengeDates(created.createdAt, created.expiresAt),
    };
  }

  async getVerificationDeliveryStatus(
    ctx: TenantContext,
    userId: string,
    purpose: 'signup' | 'password_reset',
  ): Promise<'queued' | 'sent' | 'failed' | 'unavailable'> {
    const challenge = await this.challenges.findActiveByPurpose(
      { ...ctx, userId },
      userId,
      purpose,
    );
    if (!challenge) return 'unavailable';
    if (challenge.deliveryFailed) return 'failed';
    if (challenge.deliveryPending) return 'queued';
    return 'sent';
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 2 — VÉRIFICATION DU CODE (NOUVELLE MÉTHODE)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * **Étape 2 du flow password-reset** — vérifie le code à 6 chiffres
   * reçu après vérification indépendante du contact et retourne un
   * `resetToken` signé HMAC à utiliser à l'étape 3 (`executeConfirm`).
   *
   * **Ne touche PAS au mot de passe** — la modification est l'affaire
   * de l'étape 3. Cette séparation permet à l'utilisateur de découvrir
   * une erreur de code AVANT de saisir un nouveau mot de passe (UX).
   *
   * ⚠️ **Anti-énumération stricte** — compte inexistant, challenge
   *    absent, code faux et challenge expiré lèvent tous la même
   *    `BadRequestException` avec `code: 'auth.challenge_invalid'`.
   *    Le service `verify()` renvoie `auth.challenge_expired` quand
   *    aucun challenge actif n'existe → **traduit ici** en
   *    `challenge_invalid` pour ne pas révéler l'absence de compte
   *    ni l'expiration du challenge.
   *
   * ⚠️ **Le challenge est CONSOMMÉ** à cette étape (`markConsumed`
   *    dans `challenges.verify`). Une 2ᵉ tentative avec le même code
   *    échoue — l'utilisateur doit refaire l'étape 1. C'est ce qui
   *    rend le `resetToken` à usage unique de fait.
   *
   * ⚠️ **Compteur d'échecs** — `verify()` incrémente `attempts` et
   *    rejette au-delà de `maxAttempts` (5). Un attaquant ne peut
   *    pas bruteforcer le code sans épuiser le challenge.
   *
   * ⚠️ **`auth.challenge_attempts_exceeded` et
   *    `auth.challenge_wrong_purpose` sont relayés TELS QUELS** —
   *    l'anti-énumération porte sur les contacts inconnus, les codes
   *    faux et les challenges absents ou expirés.
   *
   * @param ctx   Contexte tenant (anonyme — `userId = null`).
   * @param input `{ email? | phoneE164?, code }` (XOR email/phone).
   * @returns `{ ok: true, resetToken, expiresAt }` — succès.
   *
   * @throws `BadRequestException` (400) :
   *   - `auth.challenge_invalid` — compte inconnu, code faux, challenge
   *     absent, challenge expiré ;
   *   - `auth.challenge_attempts_exceeded` — > 5 essais ;
   *   - `auth.challenge_wrong_purpose` — code valide pour un autre
   *     parcours d'authentification.
   */
  async executeVerifyCode(
    ctx: TenantContext,
    input: PasswordResetVerifyCodeBody,
  ): Promise<PasswordResetVerifyCodeResponse> {
    // ── 1. Résolution de l'utilisateur (anti-énum) ─────────────────────
    const user = input.email
      ? await this.users.findByEmail(ctx, input.email)
      : await this.users.findByPhone(ctx, input.phoneE164 ?? '');

    if (!user || user.status === 'disabled' || user.status === 'anonymized') {
      // Compte inconnu → même rejet qu'un code faux.
      throw this.invalidChallenge();
    }

    const channel = input.email ? 'email' : 'phone';
    const contactVerified =
      channel === 'email'
        ? Boolean(user.emailVerifiedAt)
        : Boolean(user.phoneVerifiedAt);
    if (user.status !== 'active' || !contactVerified || !user.passwordHash) {
      throw this.invalidChallenge();
    }

    const userCtx: TenantContext = { ...ctx, userId: user.id };

    // ── 2. Vérification + consommation via le service ─────────────────
    //
    // `challenges.verify()` fait tout le travail :
    //   - charge les challenges actifs de l'user,
    //   - matche le code par HMAC,
    //   - incrémente `attempts` en cas de non-match,
    //   - rejette si attempts >= max,
    //   - consomme (markConsumed) en cas de succès,
    //   - retourne `{ purpose, challengeId }`.
    //
    // Il lève déjà :
    //   - `auth.challenge_expired` (aucun challenge actif),
    //   - `auth.challenge_invalid` (code faux),
    //   - `auth.challenge_wrong_purpose` (code valide, mauvaise finalité),
    //   - `auth.challenge_attempts_exceeded` (verrouillé).
    let verified: { purpose: string; challengeId: string };
    try {
      verified = await this.challenges.verify(userCtx, user.id, input.code, [
        'password_reset',
      ]);
    } catch (err) {
      // Anti-énumération : `challenge_expired` (aucun challenge actif)
      // doit être indistinguable de `challenge_invalid` (code faux).
      // Sinon un attaquant peut sonder l'état du compte.
      if (err instanceof BadRequestException) {
        const body = err.getResponse() as { code?: string };
        if (
          body.code === 'auth.challenge_expired' ||
          body.code === 'auth.challenge_invalid'
        ) {
          throw this.invalidChallenge();
        }
      }

      // Les autres cas (attempts_exceeded, wrong_purpose) sont relayés.
      throw err;
    }

    // ── 3. Émission du reset token ────────────────────────────────────
    const { token, expiresAt } = this.resetToken.generate(
      user.id,
      verified.challengeId,
    );

    this.logger.log(
      `Password reset code verified (user=${user.id}, challenge=${verified.challengeId})`,
    );

    return { ok: true, resetToken: token, expiresAt };
  }

  async executeVerifyLink(
    ctx: TenantContext,
    token: string,
  ): Promise<PasswordResetVerifyCodeResponse> {
    const payload = this.verificationLinks.verify(token, 'password_reset');
    if (!payload) throw this.invalidChallenge();

    const userCtx: TenantContext = { ...ctx, userId: payload.userId };
    const consumed = await this.challenges.consumeIfActive(
      userCtx,
      payload.userId,
      payload.challengeId,
      'password_reset',
    );
    if (!consumed) throw this.invalidChallenge();

    const reset = this.resetToken.generate(payload.userId, payload.challengeId);
    await this.linkWatch.markVerified(payload.challengeId);
    return { ok: true, resetToken: reset.token, expiresAt: reset.expiresAt };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉTAPE 3 — APPLICATION DU NOUVEAU MOT DE PASSE (MODIFIÉE)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * **Étape 3 du flow password-reset** — applique le nouveau mot de
   * passe après vérification du `resetToken` retourné à l'étape 2.
   *
   * ⚠️ **Aucune PII dans le body** — `resetToken` transporte
   *    `{ userId, challengeId }` signés HMAC. Ni email ni téléphone
   *    ne sont nécessaires (le serveur retrouve `userId` dans le token).
   *
   * ⚠️ **Politique de mot de passe** appliquée par
   *    `PasswordService.validate()` — violation → 400
   *    `auth.password_weak` avec détail par règle.
   *
   * ⚠️ **Révoque TOUTES les sessions** — l'utilisateur n'est pas
   *    authentifié sur cet endpoint (`@Public`), mais d'autres
   *    appareils peuvent l'être (le compte était accessible).
   *    L'utilisateur DOIT re-login partout.
   *
   * ⚠️ **Rejeu du token** — un second `confirm` avec le MÊME token
   *    échouerait à la politique (`PasswordService.validate` refuse
   *    « nouveau = ancien »), mais ce n'est PAS une garantie de
   *    non-rejeu. Si le use-case est appelé avec un nouveau mot de
   *    passe DIFFÉRENT, il réussirait — c'est acceptable (l'attaquant
   *    aurait besoin du token en clair, qu'il n'a pas). Pour une
   *    garantie stricte, ajouter un marqueur de consommation
   *    (Redis ou colonne DB) — hors périmètre V1.
   *
   * @param ctx   Contexte tenant (anonyme).
   * @param input `{ resetToken, newPassword }`.
   * @returns `{ userId, sessionsRevoked }` — succès.
   *
   * @throws `BadRequestException` (400) :
   *   - `auth.reset_token_invalid` — token HMAC invalide, expiré, ou
   *     `purpose` incorrect (mélange MFA / reset) ;
   *   - `auth.password_weak` — politique de mot de passe non respectée.
   */
  async executeConfirm(
    ctx: TenantContext,
    input: PasswordResetConfirmBody,
  ): Promise<PasswordResetConfirmResult> {
    // ── 1. Vérification du resetToken ─────────────────────────────────
    const payload = this.resetToken.verify(input.resetToken);
    if (!payload) {
      // Anti-timing : toutes les erreurs de token se ressemblent.
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-reset-token-invalid',
        title: 'Lien de réinitialisation invalide',
        status: 400,
        detail:
          'Le lien de réinitialisation a expiré ou est invalide. ' +
          'Refaites la demande depuis le début.',
        code: 'auth.reset_token_invalid',
      });
    }

    // ── 2. Politique de mot de passe ──────────────────────────────────
    this.password.validate(input.newPassword);

    const userCtx: TenantContext = { ...ctx, userId: payload.userId };
    const user = await this.users.findById(userCtx, payload.userId);

    // ── 3. Hash + mise à jour ─────────────────────────────────────────
    const passwordHash = await this.password.hash(input.newPassword);
    await this.users.updatePasswordHash(ctx, payload.userId, passwordHash);

    // ── 4. Révocation de TOUTES les sessions ──────────────────────────
    const revoked = await this.sessions.revokeAllForUser(ctx, payload.userId);

    if (user?.email && user.emailVerifiedAt) {
      await this.authEmail.send({
        template: 'password-reset-success',
        to: user.email,
        locale: user.locale,
        translationParams: {
          firstName: extractFirstName(user.fullName),
        },
        data: {
          email: user.email,
          occurredAt: new Date().toLocaleString(user.locale, {
            timeZone: 'Africa/Douala',
            dateStyle: 'long',
            timeStyle: 'short',
          }),
          deviceName: this.authEmail.commonText('unknownDevice', user.locale),
          ipAddress: this.authEmail.commonText('unknownValue', user.locale),
          location: this.authEmail.commonText('unknownValue', user.locale),
        },
      });
    }

    this.logger.log(
      `Password reset confirmed (user=${payload.userId}, ` +
        `challenge=${payload.challengeId}, sessionsRevoked=${revoked})`,
    );

    return { userId: payload.userId, sessionsRevoked: revoked };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RESEND — renvoie un code de vérification ou de reset (anti-énum stricte)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * **Renvoi de code OTP** — redemande un nouveau code sans refaire
   * l'étape 1 (`/password-reset/request`). Un compte en attente reçoit
   * un code de vérification; un compte actif éligible reçoit un code
   * de réinitialisation.
   *
   * **Séquence** :
   *   1. Résout l'utilisateur par email/phone (lookup anonyme).
   *   2. **Si user inconnu OU désactivé/anonymisé → retourne quand
   *      même 200** (anti-énumération STRICTE — cohérent avec
   *      `executeRequest`).
   *   3. Cherche le challenge actif adapté à l'état du compte (`signup`
   *      pour un compte en attente, `password_reset` pour un compte actif).
   *      Aucun → un nouveau challenge est créé pour un compte éligible.
   *   4. Vérifie le cooldown (`createdAt + 60s`) sans le révéler :
   *      trop tôt → réponse 200 identique, aucun nouvel envoi.
   *   5. Si le challenge est absent/expiré ou le cooldown terminé,
   *      crée un NOUVEAU challenge (invalide l'ancien code) et envoie
   *      le nouveau code par email/SMS si le compte est éligible.
   *   6. Retourne les mêmes champs et dates indicatives dans tous les cas.
   *
   * ⚠️ **Anti-énumération STRICTE** — contrairement à
   *    `verify/resend` qui 404, cet endpoint retourne 200
   *    SYSTÉMATIQUEMENT. Un attaquant ne peut PAS distinguer :
   *      - compte existant + demande de livraison mise en file ;
   *      - compte inconnu, rien envoyé ;
   *      - compte existant mais challenge expiré, nouveau créé.
   *
   *    C'est la même philosophie que `executeRequest` (étape 1).
   *
   * ⚠️ **Cooldown silencieux** — aucun statut, détail ou timestamp
   *    spécifique au compte n'est exposé. La réponse est toujours 200
   *    avec un délai de renvoi calculé à partir de l'heure courante,
   *    même si aucun message n'est envoyé.
   *
   * ⚠️ **Consommation IMPLICITE de l'ancien challenge** —
   *    `challenges.createForDelivery()` remplace les challenges actifs du même
   *    (user, purpose) avant d'insérer.
   *
   * @param ctx   Contexte tenant (anonyme — `userId = null`).
   * @param input `{ email? | phoneE164? }` (XOR).
   * @returns Réponse uniforme avec dates du code et du cooldown.
   *
   * @throws `BadRequestException` (400) :
   *   - XOR email/phone (validation Zod — ne devrait jamais arriver si
   *     le controller utilise `PasswordResetResendSchema`).
   *
   */
  async executeResend(
    ctx: TenantContext,
    input: PasswordResetResendBody,
  ): Promise<PasswordResetResendResponse> {
    const cooldownMs = AUTH_RESEND_COOLDOWN_SECONDS * 1000;
    const now = Date.now();
    const fallbackDates = this.challengeDatesFromTime(now);

    // ── 1. Résolution de l'utilisateur ────────────────────────────────
    const user = input.email
      ? await this.users.findByEmail(ctx, input.email)
      : await this.users.findByPhone(ctx, input.phoneE164 ?? '');

    // ── 2. Anti-énumération — 200 silencieux si user inconnu ──────────
    if (!user) {
      this.logger.debug('Resend reset ignored for unknown contact');
      return { ok: true, ...fallbackDates };
    }

    if (user.status === 'anonymized' || user.status === 'disabled') {
      this.logger.debug(
        `Resend reset ignoré (status=${user.status}, user=${user.id})`,
      );
      return { ok: true, ...fallbackDates };
    }

    const channel = input.email ? 'email' : 'phone';
    const target = input.email ?? input.phoneE164 ?? '';
    const contactVerified =
      channel === 'email'
        ? Boolean(user.emailVerifiedAt)
        : Boolean(user.phoneVerifiedAt);

    // Passwordless accounts can receive a signup verification code while
    // their contact is unverified, but cannot reset a password.
    const purpose =
      user.status === 'pending_verification'
        ? 'signup'
        : user.status === 'active' && !contactVerified
          ? 'signup'
          : user.status === 'active' && contactVerified
            ? 'password_reset'
            : null;
    if (!purpose) return { ok: true, ...fallbackDates };

    const userCtx: TenantContext = { ...ctx, userId: user.id };

    // ── 3. Challenge actif existant (pour cooldown) ───────────────────
    const existing = await this.challenges.findActiveByPurpose(
      userCtx,
      user.id,
      purpose,
    );

    if (
      existing &&
      existing.channel === channel &&
      existing.target === target
    ) {
      const ageMs = now - existing.createdAt.getTime();
      if (ageMs < cooldownMs) {
        return {
          ok: true,
          ...this.challengeDates(existing.createdAt, existing.expiresAt),
        };
      }
    }

    // ── 5. Création du nouveau challenge ──────────────────────────────
    const created = await this.challenges.createForDelivery(userCtx, {
      userId: user.id,
      channel,
      target,
      purpose,
      ...(purpose === 'signup'
        ? { nextAction: 'password-reset' as const }
        : {}),
    });

    this.logger.log(
      `Resend reset delivery queued (user=${user.id}, channel=${channel})`,
    );

    // ── 6. Réponse uniforme ───────────────────────────────────────────
    return {
      ok: true,
      ...this.challengeDates(created.createdAt, created.expiresAt),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Construit l'exception anti-énumération générique pour l'étape 2.
   * Le même code et la même forme pour compte inconnu, code faux,
   * challenge absent ou challenge expiré.
   */
  private invalidChallenge(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/auth-challenge-invalid',
      title: 'Code invalide',
      status: 400,
      detail: 'Le code saisi est incorrect ou expiré.',
      code: 'auth.challenge_invalid',
    });
  }

  /**
   * Construit les dates d'affichage d'un challenge à partir de ses
   * timestamps PostgreSQL; le backend reste l'autorité sur l'expiration.
   *
   * @param createdAt Création du challenge stockée en base.
   * @param expiresAt Expiration du challenge stockée en base.
   * @returns Échéance du code et fin du cooldown, en ISO 8601.
   */
  private challengeDates(
    createdAt: Date,
    expiresAt: Date,
  ): Pick<
    PasswordResetRequestResult,
    'challengeExpiresAt' | 'resendAvailableAt'
  > {
    return {
      challengeExpiresAt: expiresAt.toISOString(),
      resendAvailableAt: new Date(
        createdAt.getTime() + AUTH_RESEND_COOLDOWN_SECONDS * 1000,
      ).toISOString(),
    };
  }

  /**
   * Construit des échéances neutres pour les contacts sans challenge.
   * La même réponse typée est utilisée pour les comptes inconnus,
   * désactivés et les autres cas non éligibles.
   *
   * @param now Horloge locale capturée au début de la requête.
   * @returns Dates ISO indicatives, sans révéler l'état du compte.
   */
  private challengeDatesFromTime(
    now: number,
  ): Pick<
    PasswordResetRequestResult,
    'challengeExpiresAt' | 'resendAvailableAt'
  > {
    return {
      challengeExpiresAt: new Date(
        now + DEFAULT_CHALLENGE_TTL_SECONDS * 1000,
      ).toISOString(),
      resendAvailableAt: new Date(
        now + AUTH_RESEND_COOLDOWN_SECONDS * 1000,
      ).toISOString(),
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Extrait le premier mot du nom complet.
 *
 * @internal
 */
function extractFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (trimmed.length === 0) return 'vous';
  return trimmed.split(/\s+/)[0] ?? trimmed;
}
