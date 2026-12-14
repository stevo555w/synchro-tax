/**
 * Rôle : Cas d'usage **annulation** d'un changement de contact en
 * attente — `POST /v1/auth/contact-change/cancel` `@Public()`.
 *
 * Appelé depuis le lien `{{cancelUrl}}` du mail de notification
 * envoyé à l'ANCIEN contact (`email-change-notify` /
 * `phone-change-notify`). L'utilisateur légitime — qui reçoit le
 * mail sur son ANCIEN email — clique « Annuler le changement » pour
 * bloquer une tentative d'attaque.
 *
 * **Séquence** :
 *   1. Vérifie le `cancelToken` HMAC (TTL 24 h).
 *   2. Consomme le challenge via `challenges.consumeIfActive()`
 *      (atomique, race-safe).
 *   3. Si challenge déjà consommé/expiré/inexistant →
 *      `{ cancelled: false }` (idempotent, pas d'erreur).
 *   4. Sinon → `{ cancelled: true }`.
 *
 * ⚠️ **Refactor — 0 SQL direct** — l'ancien `UPDATE verification_
 *    challenges SET consumed_at = now() WHERE ...` (fait via
 *    `TenantContextRunner` directement dans le use-case) est
 *    remplacé par `challenges.consumeIfActive()`. Le service
 *    encapsule l'UPDATE (WHERE id + user_id + purpose + consumed_at
 *    IS NULL + expires_at > now()), la cohérence est garantie par
 *    la couche repo.
 *
 * ⚠️ **Idempotence stricte** — un rejeu du même token OU un clic
 *    après expiration renvoie `cancelled: false` (pas d'erreur,
 *    pas de 400). C'est la réponse UX correcte : l'utilisateur ne
 *    doit pas voir un message d'erreur pour une annulation déjà
 *    effective ou une fenêtre expirée.
 *
 * ⚠️ **Race-safe** — `consumeIfActive()` fait un UPDATE atomique
 *    avec `WHERE consumed_at IS NULL AND expires_at > now()`. Un
 *    concurrent `cancel` + `verify` → un seul réussit. Si `verify`
 *    gagne, l'utilisateur voit `cancelled: false` (change effectué).
 *    Si `cancel` gagne, le `verify` ultérieur échouera avec
 *    `auth.challenge_invalid`.
 *
 * ⚠️ **Pourquoi `@Public()` ?** — l'utilisateur peut cliquer
 *    `{{cancelUrl}}` depuis un téléphone où il n'est pas connecté,
 *    un ordinateur partagé, ou l'appareil d'un proche. Le token HMAC
 *    signé est la preuve. Aucune session requise.
 *
 * ⚠️ **Pas de notification post-annulation** — l'utilisateur qui
 *    vient d'annuler SAIT qu'il a annulé (page de confirmation
 *    frontend). Un mail de ce type serait du bruit. V2 possible :
 *    notifier le DEMANDEUR (attaquant présumé) que son change a
 *    échoué — non implémenté (l'attaquant sait déjà via l'échec de
 *    son `verify`).
 *
 * Dépend de :
 *   - `../../../auth/contact-change-token.service.ts`
 *     (`verifyCancelToken`)
 *   - `../verification-challenges/verification-challenges.service.ts`
 *     (`consumeIfActive`)
 *   - `../auth.dto.ts` (`CancelContactChangeBody`,
 *     `CancelContactChangeResponse`)
 *
 * Ressources DB touchées (via service — plus de SQL direct) :
 *   - `verification_challenges` (UPDATE consumed_at)
 *
 * Migrations d'origine : `0019_channels_security`.
 *
 * Utilisé par :
 *   - `apps/api/src/features/auth/auth.controller.ts`
 *     (`POST /v1/auth/contact-change/cancel`)
 */

import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { ContactChangeTokenService } from '../../../auth/contact-change-token.service';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CancelContactChangeBody,
  CancelContactChangeResponse,
} from '../auth.dto';
import { VerificationChallengesService } from '../verification-challenges/verification-challenges.service';

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class CancelContactChangeUseCase {
  private readonly logger = new Logger(CancelContactChangeUseCase.name);

  constructor(
    private readonly tokens: ContactChangeTokenService,
    private readonly challenges: VerificationChallengesService,
  ) {}

  /**
   * Annule un changement de contact en attente identifié par le
   * `cancelToken`.
   *
   * @param input `{ cancelToken }`.
   * @returns `{ ok: true, cancelled: boolean }` — `cancelled: false`
   *          si le challenge était déjà consommé/expiré/inexistant.
   *
   * @throws `BadRequestException` (400) :
   *   - `auth.cancel_token_invalid` — token invalide, expiré ou
   *     `purpose` incorrect. **Seul cas d'erreur** — tous les autres
   *     cas retournent 200 (idempotent).
   */
  async execute(
    input: CancelContactChangeBody,
  ): Promise<CancelContactChangeResponse> {
    // ── 1. Vérifier le token ─────────────────────────────────────────
    const payload = this.tokens.verifyCancelToken(input.cancelToken);
    if (!payload) {
      // ⚠️ Ce 400 EST intentionnel — un token invalide signifie un
      //    lien corrompu ou trop ancien. L'utilisateur ne peut pas
      //    agir (pas de bug de son côté). Un 200 serait trompeur.
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-cancel-token-invalid',
        title: 'Lien invalide',
        status: 400,
        detail:
          'Le lien d’annulation a expiré ou est invalide. Si un ' +
          'changement est toujours en attente, utilisez l’app pour ' +
          'le bloquer manuellement.',
        code: 'auth.cancel_token_invalid',
      });
    }

    // ── 2. Consommer le challenge (atomique, race-safe) ──────────────
    //
    // ⚠️ `consumeIfActive()` encapsule l'UPDATE avec tous les
    //    invariants (`id + user_id + purpose + consumed_at IS NULL +
    //    expires_at > now()`). Retourne `false` (au lieu de throw)
    //    si l'un des invariants n'est plus satisfait — c'est ce qui
    //    rend le flow idempotent.
    const ctx: TenantContext = {
      userId: payload.userId,
      organizationIds: [],
    };

    const cancelled = await this.challenges.consumeIfActive(
      ctx,
      payload.userId,
      payload.challengeId,
      'contact_change',
    );

    if (cancelled) {
      this.logger.log(
        `Contact change cancelled (user=${payload.userId}, ` +
          `challenge=${payload.challengeId})`,
      );
    } else {
      this.logger.debug(
        `Cancel ignored — challenge already consumed/expired ` +
          `(user=${payload.userId}, challenge=${payload.challengeId})`,
      );
    }

    return { ok: true, cancelled };
  }
}
