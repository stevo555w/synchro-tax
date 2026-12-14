/**
 * Rôle : Cas d'usage « second facteur MFA » — finalise le login après
 * un 401 `auth.mfa_required`. Reçoit un **challenge token** HMAC signé
 * (émis par `LoginUseCase`) + un code TOTP ou un code de secours.
 * Crée la session si le code est valide.
 *
 * 6 responsabilités (ordre du `execute()`) :
 *
 *   1. **Consommation du challenge token** — vérifie signature HMAC,
 *      purpose, expiration. Restitue `{ userId, organizationId,
 *      ipAddress, userAgent, expiresAt }`.
 *
 *   2. **Rate-limit per-token** — `MfaChallengeRateLimiter`
 *      `checkAndIncrementTokenAttempts()`. Max 5 essais par token.
 *      Après épuisement → 401 `auth.mfa_challenge_too_many_attempts`.
 *
 *   3. **Rate-limit per-user** — `MfaChallengeRateLimiter`
 *      `checkUserLockout()`. Max 10 échecs consécutifs sur 15 min.
 *      Après épuisement → 403 `auth.user_locked` (aligné password).
 *
 *   4. **Validation du code** — TOTP (fenêtre ±30 s via
 *      `MfaTotpService`) ou recovery code (usage unique, consommé
 *      atomiquement). Sur échec : `recordUserFailure()` (rate-limit).
 *
 *   5. **Création de session** — avec `organizationId` **extrait du
 *      token** (source de vérité signée). `user_sessions.organization_id`
 *      portera le bon contexte.
 *
 *   6. **`touchLastLogin`** — met à jour `users.last_login_at` (les
 *      utilisateurs MFA ne passent pas par la branche "pas de MFA" de
 *      `LoginUseCase`, donc c'est ici que ça se fait).
 *
 * ⚠️ **Pas de re-validation du mot de passe** — le challenge token
 *    prouve que l'étape 1 a réussi. Le mot de passe n'est plus
 *    nécessaire.
 *
 * ⚠️ **Pas de PII dans le token exposé** — le `challengeToken` porte
 *    un UUID signé + fingerprint (IP/UA, tronqué). Le client peut le
 *    décoder (base64url) mais ne peut PAS le forger.
 *
 * ⚠️ **Fingerprint IP/UA (V1.1)** — comparaison entre l'étape 1 et
 *    l'étape 2. **Par défaut : log warn uniquement** (mobile/VPN
 *    légitimes peuvent changer d'IP). Mode strict optionnel via
 *    `MFA_STRICT_FINGERPRINT=true` → 400
 *    `auth.mfa_challenge_fingerprint_mismatch` en cas de changement
 *    d'UA (plus fiable que l'IP — un UA ne change pas entre 2 requêtes
 *    du même navigateur).
 *
 * ⚠️ **Usage unique logique** — le TTL court (5 min) + le TOTP
 *    (fenêtre 30 s) + le rate-limit rendent le rejeu improbable. Un
 *    attaquant qui aurait intercepté le token devrait aussi
 *    intercepter un code TOTP valide DANS LA FENÊTRE — auquel cas
 *    la session est créée pour lui, mais c'est équivalent à
 *    intercepter le code de login directement.
 *
 * ⚠️ **`touchLastLogin` manquant (bug corrigé)** — `LoginUseCase`
 *    throw avant la fin si MFA requis → `last_login_at` jamais mis à
 *    jour pour les users MFA. Corrigé ici à l'étape 6.
 *
 * Dépend de :
 *   - `./mfa-challenge-token.service.ts` (`consume()`)
 *   - `./mfa-challenge-rate-limiter.service.ts`
 *     (`checkAndIncrementTokenAttempts`, `checkUserLockout`,
 *     `recordUserFailure`, `clearUserFailures`, `clearTokenAttempts`)
 *   - `../users/users.repository.ts` (`findByIdSystem`,
 *     `touchLastLogin`)
 *   - `../mfa-factors/mfa-factors.service.ts` (`verifyTotpForLogin`)
 *   - `../mfa-recovery-codes/mfa-recovery-codes.service.ts`
 *     (`verifyAndConsume`)
 *   - `../sessions/sessions.service.ts` (`createForUser`)
 *
 * Ressources DB touchées :
 *   - `users` (lecture + touch) ;
 *   - `mfa_factors` (lecture + `last_used_at`) ;
 *   - `mfa_recovery_codes` (consommation) ;
 *   - `user_sessions` (création).
 *
 * Ressources Redis touchées :
 *   - `mfa:token:attempts:{sha256(token)}` (INCR + EXPIRE) ;
 *   - `mfa:user:failures:{userId}` (INCR + EXPIRE, GET, DEL).
 *
 * Migration d'origine : 0002_identity, 0019_channels_security
 */

import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import type { MfaChallengeUseCaseInput } from '../auth.dto';
import { MfaFactorsService } from '../mfa-factors/mfa-factors.service';
import { MfaRecoveryCodesService } from '../mfa-recovery-codes/mfa-recovery-codes.service';
import type { SessionResponseDto } from '../sessions/sessions.dto';
import { SessionsService } from '../sessions/sessions.service';
import { UsersRepository, type UserRow } from '../users/users.repository';
import { MfaChallengeTokenService } from '../../../auth/mfa-challenge-token.service';
import { MfaChallengeRateLimiter } from '../../../auth/mfa-challenge-rate-limiter.service';
import { AuthEmailService } from '../auth-email.service';
import { DevicesService } from '../devices/devices.service';

// ══════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════

/** Résultat de `execute()` — jeton brut + session sérialisée. */
export interface MfaChallengeResult {
  token: string;
  session: SessionResponseDto;
}

// ══════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════

@Injectable()
export class MfaChallengeUseCase {
  private readonly logger = new Logger(MfaChallengeUseCase.name);

  /**
   * Mode strict du fingerprint. `true` → refus 400 si l'UA change
   * entre l'étape 1 et l'étape 2. `false` (défaut) → log warn seul.
   *
   * ⚠️ L'IP n'est JAMAIS bloquante (mobile/VPN légitimes changent
   *    d'IP fréquemment). Seul l'UA peut être strict (stable entre
   *    2 requêtes du même navigateur).
   */
  private readonly strictFingerprint: boolean;

  constructor(
    private readonly challengeToken: MfaChallengeTokenService,
    private readonly rateLimiter: MfaChallengeRateLimiter,
    private readonly users: UsersRepository,
    private readonly mfa: MfaFactorsService,
    private readonly recoveryCodes: MfaRecoveryCodesService,
    private readonly sessions: SessionsService,
    config: ConfigService<AppConfiguration, true>,
    private readonly devices: DevicesService,
    private readonly authEmail: AuthEmailService,
  ) {
    this.strictFingerprint =
      config.get('mfa.strictFingerprint', { infer: true }) ?? false;
  }

  /**
   * Finalise le login MFA.
   *
   * @param ctx   Contexte tenant anonyme (`userId: null`).
   * @param input `{ challengeToken, totpCode? | recoveryCode?, ip, ua, ttl, orgId }`.
   *              ⚠️ `input.organizationId` est IGNORÉ (le token porte
   *              la vraie valeur, signée HMAC).
   * @returns `{ token, session }` — jeton brut + session sérialisée.
   *
   * @throws UnauthorizedException (401) :
   *   - `auth.mfa_challenge_invalid` — token forgé/malformé/purpose KO ;
   *   - `auth.mfa_challenge_expired` — token expiré (> 5 min) ;
   *   - `auth.mfa_challenge_too_many_attempts` — 5 essais épuisés ;
   *   - `auth.mfa_invalid` — code TOTP/recovery invalide.
   *
   * @throws ForbiddenException (403) :
   *   - `auth.user_disabled` — compte désactivé ;
   *   - `auth.user_locked` — 10 échecs MFA consécutifs (15 min).
   *
   * @throws BadRequestException (400) :
   *   - `auth.mfa_challenge_fingerprint_mismatch` — mode strict + UA
   *     différent de l'étape 1.
   */
  async execute(
    ctx: TenantContext,
    input: MfaChallengeUseCaseInput,
  ): Promise<MfaChallengeResult> {
    // ── 1. Consomme le challenge token ────────────────────────────────
    //
    // ⚠️ Source de vérité : le payload HMAC signé par LoginUseCase.
    //    `input.organizationId` (fourni par le controller) est ignoré.
    const consumed = this.challengeToken.consume(input.challengeToken);
    const { userId, organizationId } = consumed;

    // ── 2. Rate-limit per-token (5 essais max par challenge) ──────────
    const tokenHash = createHash('sha256')
      .update(input.challengeToken, 'utf-8')
      .digest('hex');
    const ttlSeconds = Math.max(
      1,
      consumed.expiresAt - Math.floor(Date.now() / 1000),
    );
    await this.rateLimiter.checkAndIncrementTokenAttempts(
      tokenHash,
      ttlSeconds,
    );

    // ── 3. Rate-limit per-user (10 échecs max sur 15 min) ─────────────
    await this.rateLimiter.checkUserLockout(userId);

    // ── 4. Charge l'utilisateur + vérifie le statut ──────────────────
    const user = await this.users.findByIdSystem(ctx, userId);
    if (!user) {
      // Race : user supprimé entre étape 1 et 2.
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-invalid-credentials',
        title: 'Identifiants invalides',
        status: 401,
        detail: 'Compte introuvable. Reconnectez-vous.',
        code: 'auth.invalid_credentials',
      });
    }
    if (user.status !== 'active') {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/auth-user-disabled',
        title: 'Compte désactivé',
        status: 403,
        detail: 'Ce compte n’est pas actif.',
        code: 'auth.user_disabled',
      });
    }

    // ── 5. Fingerprint IP/UA (détection de changement d'appareil) ─────
    //
    // ⚠️ IP : jamais bloquante (mobile/VPN légitimes).
    // ⚠️ UA : bloquante UNIQUEMENT si `MFA_STRICT_FINGERPRINT=true`.
    this.checkFingerprint(consumed, input, userId);

    // ── 6. Vérifie le code MFA (TOTP OU recovery) ────────────────────
    let verified = false;

    if (input.totpCode) {
      const check = await this.mfa.verifyTotpForLogin(
        ctx,
        userId,
        input.totpCode,
      );
      verified = check.ok;
    } else if (input.recoveryCode) {
      // Le recovery code est à usage unique — la vérification le
      // consomme atomiquement (`used_at = now()`).
      verified = await this.recoveryCodes.verifyAndConsume(
        ctx,
        userId,
        input.recoveryCode,
      );
    }

    if (!verified) {
      // Incrémente le compteur d'échecs per-user (ne throw pas ici —
      // le prochain checkUserLockout() le fera).
      await this.rateLimiter.recordUserFailure(userId);
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-mfa-invalid',
        title: 'Code MFA invalide',
        status: 401,
        detail: 'Le code saisi est incorrect ou expiré.',
        code: 'auth.mfa_invalid',
      });
    }

    // ── 7. Succès : clear rate-limits + crée la session ──────────────
    await Promise.all([
      this.rateLimiter.clearUserFailures(userId),
      this.rateLimiter.clearTokenAttempts(tokenHash),
    ]);

    const sessionCtx: TenantContext = { ...ctx, userId };
    const devicePromise = this.devices.ensureForLogin(
      sessionCtx,
      userId,
      input.deviceId,
    );
    const organizationPromise = organizationId
      ? Promise.resolve(organizationId)
      : this.sessions.findLatestOrganizationForClientDevice(
          sessionCtx,
          userId,
          input.deviceId,
        );
    const [device, preferredOrganizationId] = await Promise.all([
      devicePromise,
      organizationPromise,
    ]);
    const activeOrganizationId =
      organizationId ?? preferredOrganizationId ?? null;
    const { token, session } = await this.sessions.createForUser(sessionCtx, {
      userId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      deviceId: device.deviceId,
      ttlSeconds: input.ttlSeconds,
      // ✅ Valeur du TOKEN (source de vérité signée) — pas `input.organizationId`.
      organizationId: activeOrganizationId,
    });

    // ── 8. Touch last_login ──────────────────────────────────────────
    void this.users.touchLastLogin(ctx, userId).catch((error: unknown) => {
      this.logger.warn(
        `Mise à jour last_login après MFA échouée (user=${userId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
    if (device.isNew && user.email && user.emailVerifiedAt) {
      void this.notifyNewDevice(sessionCtx, user, user.email, input);
    }

    this.logger.log(
      `MFA challenge réussi (user=${userId}, session=${session.id}, ` +
        `org=${organizationId ?? 'null'})`,
    );

    return { token, session };
  }

  // ══════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════

  private async notifyNewDevice(
    ctx: TenantContext,
    user: UserRow,
    email: string,
    input: MfaChallengeUseCaseInput,
  ): Promise<void> {
    try {
      const activeSessions = await this.sessions.countActiveForUser(
        ctx,
        user.id,
      );
      await this.authEmail.sendNewDeviceNotification({
        to: email,
        locale: user.locale,
        fullName: user.fullName,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        activeSessions,
      });
    } catch (error) {
      this.logger.error(
        `Notification nouvel appareil échouée (user=${user.id}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Compare le fingerprint (IP + UA) entre l'étape 1 (payload du token)
   * et l'étape 2 (requête courante).
   *
   * Règles :
   *   - **IP changée** → log warn uniquement (mobile/VPN légitimes).
   *   - **UA changé** → log warn + (si `strictFingerprint`) throw 400
   *     `auth.mfa_challenge_fingerprint_mismatch`.
   *   - **IP ou UA null dans le token** → skip ce check (login
   *     server-to-server ou proxy qui ne forward pas l'IP).
   *
   * ⚠️ **UA plus fiable que l'IP** — un navigateur envoie le même UA
   *    entre 2 requêtes ; une IP peut changer au sein d'une même
   *    session mobile. D'où l'asymétrie (UA strict, IP warn).
   */
  private checkFingerprint(
    consumed: {
      ipAddress: string | null;
      userAgent: string | null;
    },
    input: MfaChallengeUseCaseInput,
    userId: string,
  ): void {
    // Comparaison IP (warn uniquement)
    if (
      consumed.ipAddress !== null &&
      input.ipAddress !== null &&
      consumed.ipAddress !== input.ipAddress
    ) {
      this.logger.warn(
        `MFA fingerprint IP changé (user=${userId}, ` +
          `login=${consumed.ipAddress}, challenge=${input.ipAddress})`,
      );
    }

    // Comparaison UA (warn + strict optionnel)
    if (
      consumed.userAgent !== null &&
      input.userAgent !== null &&
      consumed.userAgent !== input.userAgent
    ) {
      this.logger.warn(`MFA fingerprint UserAgent changé (user=${userId})`);

      if (this.strictFingerprint) {
        throw new UnauthorizedException({
          type: 'https://guc.cm/errors/auth-mfa-challenge-fingerprint-mismatch',
          title: 'Appareil différent détecté',
          status: 401,
          detail:
            'Le navigateur utilisé pour le code MFA ne correspond pas à ' +
            'celui de la connexion. Reconnectez-vous.',
          code: 'auth.mfa_challenge_fingerprint_mismatch',
        });
      }
    }
  }
}
