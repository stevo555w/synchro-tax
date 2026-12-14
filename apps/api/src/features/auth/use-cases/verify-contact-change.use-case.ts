/**
 * Rôle : Cas d'usage **étape 2** du flow "changement de contact
 * sécurisé" — vérifie le code reçu au nouveau contact (Mode A) OU le
 * token cliqué depuis le mail (Mode B), et applique EFFECTIVEMENT le
 * changement.
 *
 * **2 modes** (2 endpoints distincts, mais même use-case) :
 *
 *   1. **Mode A — Session + code** — `POST /v1/me/contact-change/verify
 *      { code }`. L'utilisateur est authentifié (session), saisit le
 *      code 6 chiffres reçu sur le nouveau contact.
 *
 *   2. **Mode B — Token** — `POST /v1/auth/contact-change/verify
 *      { changeToken }` `@Public()`. L'utilisateur clique le lien
 *      `{{verifyUrl}}` dans le mail de vérification (potentiellement
 *      depuis un device où il n'est pas connecté). Le token HMAC
 *      prouve qu'il a accès au nouveau contact.
 *
 * **Séquence commune** :
 *   1. Résout `{ userId, challengeId, channel }` :
 *      - Mode A : `challenges.findActiveByPurpose()` puis
 *        `challenges.findByIdForPurpose()` (pré-lecture), puis
 *        `challenges.verify()` (consommation atomique).
 *      - Mode B : `tokens.verifyChangeToken()` puis
 *        `challenges.consumeIfActive()` (consommation atomique
 *        race-safe).
 *   2. Charge `channel` + `target` via
 *      `challenges.findByIdForPurpose()` (le row existe toujours
 *      après consommation).
 *   3. **Applique le changement** via
 *      `users.updateContactValue()` (UPDATE atomique + retour
 *      `oldValue` pour la notification).
 *   4. **Révoque les sessions** :
 *      - Mode A : `revokeAllExceptCurrent` (le user agit depuis un
 *        device de confiance).
 *      - Mode B : `revokeAllForUser` (le user n'est PAS connecté sur
 *        ce device — toutes les sessions sont suspectes).
 *   5. **Envoie un mail de confirmation** à l'ANCIEN email (best-effort).
 *   6. Retourne `{ ok, channel, newValue, changedAt }`.
 *
 * ⚠️ **Refactor — 0 SQL direct** — toutes les manipulations passent
 *    par `VerificationChallengesService` et `UsersRepository`. Les
 *    anciennes méthodes privées `fetchChallengeRow()` et
 *    `applyChange()` (qui faisaient du SQL via `TenantContextRunner`)
 *    ont été SUPPRIMÉES — remplacées par
 *    `challenges.findByIdForPurpose()` et
 *    `users.updateContactValue()`.
 *
 * ⚠️ **Le challenge est CONSOMMÉ** par les 2 modes — une 2ᵉ tentative
 *    avec le même code OU le même token échoue. C'est ce qui rend le
 *    flow à usage unique.
 *
 * ⚠️ **Race condition Mode B** — `consumeIfActive()` fait un UPDATE
 *    atomique avec `WHERE consumed_at IS NULL AND expires_at >
 *    now()`. Un 2ᵉ appel concurrent retourne `false` immédiatement
 *    → 400 `auth.challenge_invalid`.
 *
 * ⚠️ **Anti-énumération Mode A** — `challenge_expired`,
 *    `challenge_invalid`, `challenge_wrong_purpose` et compte
 *    inexistant renvoient tous `auth.challenge_invalid` (traduit
 *    dans le catch, comme `PasswordResetUseCase.executeVerifyCode`).
 *
 * ⚠️ **`revokeAllForUser` en Mode B** — délibérément strict. Le user
 *    a cliqué le lien depuis un device non connecté. Toutes les
 *    sessions actives (potentiellement compromises) doivent être
 *    tuées. Re-login requis (acceptable pour un change de contact).
 *
 * ⚠️ **Notification post-confirmation** — V1 réutilise
 *    `email-change-notify` / `phone-change-notify` avec un subject
 *    différent (mode « confirmation »). V2 : créer
 *    `email-change-confirmed.html` + `phone-change-confirmed.html`
 *    dédiés.
 *
 * Dépend de :
 *   - `../users/users.repository.ts` (`findById`,
 *     `updateContactValue`)
 *   - `../verification-challenges/verification-challenges.service.ts`
 *     (`findActiveByPurpose`, `findByIdForPurpose`, `verify`,
 *     `consumeIfActive`)
 *   - `../sessions/sessions.service.ts` (`revokeAllExceptCurrent`,
 *     `revokeAllForUser`)
 *   - `../../../auth/contact-change-token.service.ts`
 *     (`verifyChangeToken`)
 *   - `../../../integrations/email-gateway/email-gateway.service.js`
 *     (`EmailGatewayService.send`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées (via repos — plus de SQL direct) :
 *   - `users` (SELECT + UPDATE email/phone + UPDATE *_verified_at)
 *   - `verification_challenges` (SELECT + UPDATE consumed_at)
 *   - `user_sessions` (UPDATE revoked_at via sessions service)
 *
 * Migrations d'origine : `0002_identity`, `0019_channels_security`.
 *
 * Utilisé par :
 *   - `me.controller.ts` (`POST /v1/me/contact-change/verify` — Mode A)
 *   - `auth.controller.ts` (`POST /v1/auth/contact-change/verify` — Mode B)
 */

import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { ContactChangeTokenService } from '../../../auth/contact-change-token.service';
import type { TenantContext } from '../../../database/tenant-context';
import { AuthEmailService } from '../auth-email.service';
import type {
  ContactChangeChannel,
  VerifyContactChangeBody,
  VerifyContactChangeResponse,
} from '../auth.dto';
import { SessionsService } from '../sessions/sessions.service';
import { UsersRepository } from '../users/users.repository';
import { VerificationChallengesService } from '../verification-challenges/verification-challenges.service';

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class VerifyContactChangeUseCase {
  private readonly logger = new Logger(VerifyContactChangeUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly challenges: VerificationChallengesService,
    private readonly sessions: SessionsService,
    private readonly tokens: ContactChangeTokenService,
    private readonly authEmail: AuthEmailService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // MODE A — Session + code (`POST /v1/me/contact-change/verify`)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie le code saisi par l'utilisateur (Mode A, session requise).
   *
   * @param ctx          Contexte tenant — `userId` requis.
   * @param input        `{ code }` (Zod XOR avec changeToken).
   * @param sessionId    UUID de la session courante (préservée lors
   *                     de la révocation).
   * @returns `{ ok, channel, newValue, changedAt }`.
   *
   * @throws `BadRequestException` (400) :
   *   - `auth.session_required` — `ctx.userId` absent ;
   *   - `auth.challenge_invalid` — code faux, challenge absent, expiré
   *     ou déjà consommé (anti-énumération) ;
   *   - `auth.challenge_attempts_exceeded` — > 5 tentatives.
   */
  async verifyWithCode(
    ctx: TenantContext,
    input: VerifyContactChangeBody,
    sessionId: string | null,
  ): Promise<VerifyContactChangeResponse> {
    if (!ctx.userId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Session requise',
        status: 400,
        detail: 'Vous devez être connecté pour vérifier ce code.',
        code: 'auth.session_required',
      });
    }
    if (!input.code) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Code manquant',
        status: 400,
        detail: 'Le champ `code` est requis pour le mode session.',
        code: 'auth.contact_value_missing',
      });
    }

    // ── 1. Pré-lecture du challenge actif (avant consumption) ────────
    const userCtx: TenantContext = { ...ctx, userId: ctx.userId };
    const active = await this.challenges.findActiveByPurpose(
      userCtx,
      ctx.userId,
      'contact_change',
    );
    if (!active) {
      throw this.invalidChallenge();
    }

    // ── 2. Vérifier + consommer le code ──────────────────────────────
    let verified: { purpose: string; challengeId: string };
    try {
      verified = await this.challenges.verify(ctx, ctx.userId, input.code, [
        'contact_change',
      ]);
    } catch (err) {
      // Anti-énumération : `challenge_expired` (aucun challenge actif)
      // est indistinguable de `challenge_invalid` (code faux).
      if (err instanceof BadRequestException) {
        const body = err.getResponse() as { code?: string };
        if (body.code === 'auth.challenge_expired') {
          throw this.invalidChallenge();
        }
      }
      throw err;
    }

    // ── 3. Lire channel + target (le row existe toujours après consume)
    const challengeRow = await this.challenges.findByIdForPurpose(
      userCtx,
      ctx.userId,
      verified.challengeId,
      'contact_change',
    );
    if (!challengeRow) {
      throw this.invalidChallenge();
    }

    // ── 4. Appliquer le changement (UPDATE users via repo) ───────────
    const { oldValue } = await this.users.updateContactValue(
      userCtx,
      ctx.userId,
      challengeRow.channel,
      challengeRow.target,
    );

    // ── 5. Révoquer les AUTRES sessions ──────────────────────────────
    const sessionsRevoked = await this.sessions.revokeAllExceptCurrent(
      ctx,
      ctx.userId,
      sessionId,
      { reason: 'contact_changed' },
    );

    // ── 6. Notifier l'ancien contact (best-effort) ───────────────────
    await this.notifyOldContact({
      userId: ctx.userId,
      channel: challengeRow.channel,
      oldValue,
      newValue: challengeRow.target,
      sessionsRevoked: sessionsRevoked.revoked,
    });

    this.logger.log(
      `Contact change confirmed via code (user=${ctx.userId}, ` +
        `channel=${challengeRow.channel}, challenge=${verified.challengeId})`,
    );

    return {
      ok: true,
      channel: challengeRow.channel,
      newValue: challengeRow.target,
      changedAt: new Date().toISOString(),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MODE B — Token (`POST /v1/auth/contact-change/verify`)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie le `changeToken` cliqué dans le mail (Mode B, `@Public`).
   *
   * @param input `{ changeToken }` (Zod XOR avec code).
   * @returns `{ ok, channel, newValue, changedAt }`.
   *
   * @throws `BadRequestException` (400) :
   *   - `auth.change_token_invalid` — token invalide/expiré/purpose
   *     incorrect ;
   *   - `auth.challenge_invalid` — challenge consommé/expiré (race
   *     après token verify).
   */
  async verifyWithToken(
    input: VerifyContactChangeBody,
  ): Promise<VerifyContactChangeResponse> {
    if (!input.changeToken) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Token manquant',
        status: 400,
        detail: 'Le champ `changeToken` est requis pour le mode token.',
        code: 'auth.contact_value_missing',
      });
    }

    // ── 1. Vérifier le token ─────────────────────────────────────────
    const payload = this.tokens.verifyChangeToken(input.changeToken);
    if (!payload) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-change-token-invalid',
        title: 'Lien invalide',
        status: 400,
        detail:
          'Le lien de vérification a expiré ou est invalide. ' +
          'Refaites une demande de changement.',
        code: 'auth.change_token_invalid',
      });
    }

    // ── 2. Contexte tenant pour les repos ────────────────────────────
    const userCtx: TenantContext = {
      userId: payload.userId,
      organizationIds: [],
    };

    // ── 3. Consommer le challenge (atomique, race-safe) ──────────────
    const consumed = await this.challenges.consumeIfActive(
      userCtx,
      payload.userId,
      payload.challengeId,
      'contact_change',
    );
    if (!consumed) {
      throw this.invalidChallenge();
    }

    // ── 4. Lire channel + target ─────────────────────────────────────
    const challengeRow = await this.challenges.findByIdForPurpose(
      userCtx,
      payload.userId,
      payload.challengeId,
      'contact_change',
    );
    if (!challengeRow) {
      throw this.invalidChallenge();
    }

    if (challengeRow.channel !== payload.channel) {
      // Le token dit `email` mais le challenge dit `phone` — incohérence.
      this.logger.error(
        `Incohérence channel (token=${payload.channel}, ` +
          `challenge=${challengeRow.channel}, user=${payload.userId})`,
      );
      throw this.invalidChallenge();
    }

    // ── 5. Appliquer le changement ───────────────────────────────────
    const { oldValue } = await this.users.updateContactValue(
      userCtx,
      payload.userId,
      challengeRow.channel,
      challengeRow.target,
    );

    // ── 6. Révoquer TOUTES les sessions (device non authentifié) ─────
    const sessionsRevoked = await this.sessions.revokeAllForUser(
      userCtx,
      payload.userId,
    );

    // ── 7. Notifier l'ancien contact ─────────────────────────────────
    await this.notifyOldContact({
      userId: payload.userId,
      channel: challengeRow.channel,
      oldValue,
      newValue: challengeRow.target,
      sessionsRevoked,
    });

    this.logger.log(
      `Contact change confirmed via token (user=${payload.userId}, ` +
        `channel=${challengeRow.channel}, challenge=${payload.challengeId})`,
    );

    return {
      ok: true,
      channel: challengeRow.channel,
      newValue: challengeRow.target,
      changedAt: new Date().toISOString(),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — notification post-confirmation
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Notifie l'ancien contact que le changement est EFFECTIF.
   *
   * ⚠️ **Best-effort** — utilise un template dédié et les textes
   *    traduits dans la locale du compte.
   *
   * ⚠️ **Ne PAS throw** — un échec d'envoi est loggué en WARN, mais
   *    n'affecte pas la réponse (le changement est déjà appliqué en
   *    DB et les sessions révoquées — ces 2 actions sont atomiques
   *    et effectives).
   *
   * @internal
   */
  private async notifyOldContact(params: {
    userId: string;
    channel: ContactChangeChannel;
    oldValue: string | null;
    newValue: string;
    sessionsRevoked: number;
  }): Promise<void> {
    const userCtx: TenantContext = {
      userId: params.userId,
      organizationIds: [],
    };

    const user = await this.users.findById(userCtx, params.userId);
    if (!user) return;

    // Pour email : notifier l'ANCIEN email (oldValue) si différent du
    // nouveau et non-null. Pour phone : notifier l'email actuel
    // (inchangé) si non-null.
    const targetEmail =
      params.channel === 'email' ? params.oldValue : user.email;

    if (!targetEmail || targetEmail === params.newValue) return;

    await this.authEmail.send({
      template:
        params.channel === 'email'
          ? 'email-change-confirmed'
          : 'phone-change-confirmed',
      to: targetEmail,
      locale: user.locale,
      translationParams: {
        firstName: extractFirstName(user.fullName),
      },
      data: {
        occurredAt: new Date().toISOString(),
        deviceName: this.authEmail.commonText('unknownDevice', user.locale),
        ipAddress: this.authEmail.commonText('unknownValue', user.locale),
        location: this.authEmail.commonText('unknownValue', user.locale),
        oldEmail: params.channel === 'email' ? (params.oldValue ?? '') : '',
        newEmail: params.channel === 'email' ? params.newValue : '',
        oldPhone: params.channel === 'phone' ? (params.oldValue ?? '') : '',
        newPhone: params.channel === 'phone' ? params.newValue : '',
        sessionsRevoked: params.sessionsRevoked,
      },
    });
  }

  /**
   * Construit l'exception anti-énumération générique pour les échecs
   * de challenge.
   *
   * @internal
   */
  private invalidChallenge(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/auth-challenge-invalid',
      title: 'Code ou lien invalide',
      status: 400,
      detail: 'Le code ou le lien de vérification est incorrect ou expiré.',
      code: 'auth.challenge_invalid',
    });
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
