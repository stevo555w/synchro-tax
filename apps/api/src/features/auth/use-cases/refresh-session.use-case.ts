/**
 * Rôle : Cas d'usage « rafraîchir la session courante » — prolonge la
 * durée de vie d'une session active EN ROTANT le token de session.
 *
 * **Flow** :
 *   1. `SessionGuard` (global) a déjà validé le cookie `guc_session`
 *      et posé `ctx.sessionId` + `ctx.userId` sur le `RequestContext`.
 *      Le controller passe `{ sessionId: ctx.sessionId }` au use-case
 *      (pattern identique à `LogoutUseCase`).
 *   2. Ce use-case génère un NOUVEAU token + tokenHash via
 *      `SessionTokenService.generate()` (256 bits d'entropie, HMAC).
 *   3. Il effectue un `UPDATE ... RETURNING` atomique dans
 *      `user_sessions` :
 *        - `token_hash` ← nouveau hash (ancien devient invalide) ;
 *        - `expires_at` ← `now() + ttlSeconds` (prolongation) ;
 *        - `last_seen_at` ← `now()` (touch) ;
 *        - `WHERE id = input.sessionId AND revoked_at IS NULL`
 *          (défense contre une révocation concurrente entre guard et
 *          update).
 *   4. Si 0 ligne affectée → session révoquée dans la fenêtre →
 *      401 `auth.session_required` (le client doit se reconnecter).
 *
 * ⚠️ **Rotation du token = anti-fixation de session** — un token qui
 *    fuite (log, navigateur compromis) devient inutilisable dès que
 *    le client légitime appelle `/refresh`. Sans rotation, un token
 *    volé reste valide jusqu'à `expires_at` (24 h par défaut).
 *
 * ⚠️ **Impact multi-onglets** — la rotation invalide l'ancien token.
 *    Si un autre onglet du même navigateur fait une requête avec
 *    l'ancien cookie (fenêtre de course de quelques ms), il reçoit
 *    401. Mitigation côté client : orchestrer les appels `refresh`
 *    via un leader-élection (`localStorage` mutex + `BroadcastChannel`)
 *    pour qu'un seul onglet déclenche le refresh et propage le
 *    nouveau cookie aux autres. Voir `use-refresh.ts` (frontend).
 *
 * ⚠️ **Récupération après indisponibilité** — l'endpoint de refresh
 *    autorise une grâce de 7 jours après `expires_at`, uniquement pour
 *    les sessions non révoquées et les comptes actifs. Les autres
 *    endpoints continuent de refuser toute session expirée.
 *
 * ⚠️ **Pas de rate-limiting ici (V2)** — un attaquant qui possède un
 *    token valide peut rotate en boucle. V2.1 : ajouter un compteur
 *    Redis `session:refresh:{sessionId}` (max 10/h, aligné sur
 *    `MfaChallengeRateLimiter`). Pas critique pour V2 — l'attaquant
 *    doit DÉJÀ posséder un token valide (donc avoir compromis la
 *    session).
 *
 * ⚠️ **`sessionId` passé en `input`, PAS lu depuis `ctx`** —
 *    `TenantContext` (DB-level) ne contient QUE `userId` +
 *    `organizationIds`. `sessionId` est une donnée HTTP
 *    (`RequestContext`), passée explicitement par le controller —
 *    même pattern que `LogoutUseCaseInput`.
 *
 *    Bénéfice : le use-case reste **découplé du transport HTTP**.
 *    Un job cron ou un test peut invoquer `execute()` sans
 *    `RequestContext` — il suffit de fournir un `sessionId` connu.
 *
 * Dépend de :
 *   - `../../../auth/session-token.service.ts` (`SessionTokenService`)
 *   - `../sessions/sessions.repository.ts` (`rotateToken`, `toDto`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *   - `../../../config/configuration.ts` (`session.ttlSeconds` via
 *     injection au constructeur)
 *
 * Ressources DB touchées : `user_sessions` (UPDATE) uniquement.
 *
 * Migration d'origine : `0002_identity`.
 */

import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { SessionTokenService } from '../../../auth/session-token.service';
import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import { SessionsRepository } from '../sessions/sessions.repository';
import { RefreshSessionInput, RefreshSessionResult } from '../auth.dto';

// ══════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════

@Injectable()
export class RefreshSessionUseCase {
  private readonly logger = new Logger(RefreshSessionUseCase.name);
  private readonly ttlSeconds: number;

  constructor(
    private readonly sessions: SessionsRepository,
    private readonly sessionToken: SessionTokenService,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.ttlSeconds = config.get('session.ttlSeconds', { infer: true });
  }

  /**
   * Rafraîchit la session courante.
   *
   * @param ctx   Contexte tenant (SessionGuard a posé `ctx.userId`).
   * @param input `{ sessionId }` — UUID de la session à rafraîchir
   *              (provient de `ctx.sessionId` côté controller).
   * @returns `{ token, session }` — nouveau token + métadonnées.
   *
   * @throws UnauthorizedException (401) `auth.session_required` si :
   *   - `input.sessionId` ou `ctx.userId` manquant ;
   *   - la session a été révoquée entre `SessionGuard` et le UPDATE
   *     (course — rare mais possible si l'utilisateur clique
   *     simultanément sur « Déconnexion » dans un autre onglet).
   */
  async execute(
    ctx: TenantContext,
    input: RefreshSessionInput,
  ): Promise<RefreshSessionResult> {
    // ── 1. Défense en profondeur — contexte complet ───────────────────
    //
    // ⚠️ `SessionGuard` garantit normalement la présence de ces champs.
    //    Une session anonyme sur `/v1/auth/refresh` n'a pas de sens
    //    (pas de cookie → guard 401 avant le handler), mais on
    //    vérifie quand même pour éviter un UPDATE malformé.
    if (!input.sessionId || !ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-session-required',
        title: 'Session requise',
        status: 401,
        detail: 'Aucune session active. Reconnectez-vous.',
        code: 'auth.session_required',
      });
    }

    // ── 2. Génère un nouveau token + tokenHash ────────────────────────
    //
    // ⚠️ `SessionTokenService.generate()` retourne `{ token, tokenHash }`
    //    avec 256 bits d'entropie et une signature HMAC. Le token brut
    //    va dans le cookie ; le hash va en DB.
    const { token, tokenHash } = this.sessionToken.generate();

    // ── 3. UPDATE atomique — rotation + extension + touch ─────────────
    //
    // ⚠️ `WHERE revoked_at IS NULL` — défense contre la course : si
    //    l'utilisateur a cliqué sur « Déconnexion » dans un autre
    //    onglet entre le guard et ce UPDATE, la session est déjà
    //    révoquée → 0 ligne → 401 (correct).
    //
    // ⚠️ `token_hash UNIQUE` en DB — pas de collision possible (le
    //    token est 256 bits aléatoires, ~10^77 espace). Une violation
    //    serait un événement astronomiquement improbable (bug crypto).
    const updated = await this.sessions.rotateToken(
      ctx,
      input.sessionId,
      tokenHash,
      this.ttlSeconds,
    );

    if (!updated) {
      // Session révoquée dans la fenêtre — race avec logout.
      this.logger.warn(
        `Refresh : session révoquée en cours de rotation (session=${input.sessionId})`,
      );
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-session-required',
        title: 'Session révoquée',
        status: 401,
        detail: 'La session a été révoquée. Reconnectez-vous pour continuer.',
        code: 'auth.session_required',
      });
    }

    this.logger.log(
      `Session rafraîchie (user=${ctx.userId}, session=${input.sessionId}, ` +
        `nouveau TTL=${this.ttlSeconds}s)`,
    );

    return {
      token,
      session: this.sessions.toDto(updated),
    };
  }
}
