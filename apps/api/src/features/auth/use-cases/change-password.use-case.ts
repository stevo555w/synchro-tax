/**
 * Rôle : Cas d'usage « changement / définition de mot de passe » pour
 * l'utilisateur authentifié — endpoint `PATCH /v1/me/password`. Couvre
 * 2 modes selon l'état actuel du compte :
 *
 *   1. **SET** (compte OAuth-only, `users.password_hash IS NULL`) :
 *        - `currentPassword` N'EST PAS requis (il n'y a pas de mot de
 *          passe actuel à vérifier).
 *        - Permet à un utilisateur Google/Facebook/Apple de définir un
 *          mot de passe pour la 1ʳᵉ fois — **débloque l'unlink** du
 *          dernier provider (garde-fou `oauth.last_auth_method`).
 *
 *   2. **CHANGE** (compte avec password existant) :
 *        - `currentPassword` EST REQUIS et vérifié via argon2id.
 *        - Échec → 401 `auth.invalid_credentials` (message générique,
 *          pas de leak « mot de passe actuel incorrect »).
 *
 * ⚠️ **Révoque toutes les AUTRES sessions** — après un change (ou un
 *    set) réussi, les sessions autres que la courante sont révoquées.
 *    Justification : un change de password est un indicateur potentiel
 *    de compromission (l'utilisateur agit *parce qu'il* suspecte une
 *    fuite). Garder la session courante évite de le déconnecter
 *    brutalement au milieu de son action — il reste maître de sa
 *    session active, les autres (attaquant potentiel) sont tuées.
 *
 * ⚠️ **Politique `PasswordService.validate()` appliquée** — les
 *    nouvelles exigences (12+ chars, uppercase, lowercase, digit,
 *    special) sont validées AVANT le hash. Une violation → 400
 *    `auth.password_weak` (déjà le format produit par
 *    `PasswordService`).
 *
 * ⚠️ **Différenciation SET vs CHANGE stricte** — si l'utilisateur
 *    fournit `currentPassword` sur un compte sans password (SET), on
 *    rejette 400 `auth.password_change_invalid` (« Ne fournissez pas
 *    `currentPassword` pour définir un mot de passe »). Inversement,
 *    si `currentPassword` est absent sur un compte avec password
 *    (CHANGE), on rejette 400 `auth.password_change_required`
 *    (« `currentPassword` requis pour changer de mot de passe »).
 *    Ça évite les cas ambigus (race où le user croit faire l'un mais
 *    fait l'autre).
 *
 * ⚠️ **Pas de rate limit spécifique** — l'endpoint est protégé par
 *    session (SessionGuard). Un attaquant qui a le password courant
 *    peut changer le password — mais c'est déjà game over (il a le
 *    password). Les tentatives avec un mauvais `currentPassword`
 *    incrémentent le compteur échoué global ? NON — on n'appelle PAS
 *    `recordFailedLogin` ici (le lock-out est pour le LOGIN, pas pour
 *    le change-password). Un attaquant qui a un session token valide
 *    peut bruteforcer `currentPassword` — **TODO V2** : ajouter un
 *    compteur Redis `password-change:{userId}` (max 5/15 min).
 *
 * Dépend de :
 *   - `../users.repository.ts` (`findById`, `updatePasswordHash`)
 *   - `../../../auth/password.service.ts` (`verify`, `hash`, `validate`)
 *   - `../sessions/sessions.service.ts` (`revokeAllExceptCurrent`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT + UPDATE password_hash)
 *   - `user_sessions` (UPDATE revoked_at sur les autres sessions)
 *
 * Utilisé par :
 *   - `apps/api/src/features/auth/sessions/me.controller.ts`
 *     (endpoint `PATCH /v1/me/password`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users.password_hash)
 *   - `0019_channels_security` (rate limiting — TODO V2)
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { PasswordService } from '../../../auth/password.service';
import type { TenantContext } from '../../../database/tenant-context';
import { SessionsService } from '../sessions/sessions.service';
import { UsersRepository } from '../users/users.repository';
import { ChangePasswordInput, ChangePasswordResult } from '../auth.dto';
import { AuthEmailService } from '../auth-email.service';

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class ChangePasswordUseCase {
  private readonly logger = new Logger(ChangePasswordUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsService,
    private readonly password: PasswordService,
    private readonly authEmail: AuthEmailService,
  ) {}

  /**
   * Change (ou définit) le mot de passe de l'utilisateur courant.
   *
   * @param ctx   Contexte tenant — `userId` posé par SessionGuard.
   * @param input `{ currentPassword?, newPassword }` — voir JSDoc
   *              du type.
   * @param currentSessionId UUID de la session courante (préservée
   *              lors de la révocation des autres sessions). Peut être
   *              `null` (ex. tests, ou session déjà expirée).
   * @returns `{ wasFirstPassword, sessionsRevoked }`.
   *
   * @throws UnauthorizedException (401) :
   *   - `auth.session_required` — `ctx.userId` absent (bug câblage) ;
   *   - `auth.invalid_credentials` — `currentPassword` incorrect.
   * @throws NotFoundException (404) `auth.user_not_found` — user
   *         supprimé entre SessionGuard et l'UPDATE (race rare).
   * @throws BadRequestException (400) :
   *   - `auth.password_weak` — politique non respectée (voir
   *     `PasswordService`) ;
   *   - `auth.password_change_invalid` — `currentPassword` fourni sur
   *     un compte SET (pas de password existant) ;
   *   - `auth.password_change_required` — `currentPassword` absent sur
   *     un compte CHANGE (password existant).
   */
  async execute(
    ctx: TenantContext,
    input: ChangePasswordInput,
    currentSessionId: string | null,
  ): Promise<ChangePasswordResult> {
    // ── 1. Garde-fou session ─────────────────────────────────────────
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Authentification requise',
        status: 401,
        detail:
          'Le changement de mot de passe nécessite une session active. ' +
          'Reconnectez-vous.',
        code: 'auth.session_required',
      });
    }

    // ── 2. Charger le user (RLS self — OK car ctx.userId === user.id) ─
    const user = await this.users.findById(ctx, ctx.userId);
    if (!user) {
      // Race rare : session valide mais user supprimé entre-temps.
      this.logger.warn(
        `ChangePassword — user introuvable (user=${ctx.userId})`,
      );
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Compte introuvable',
        status: 404,
        detail:
          'Votre compte est introuvable. Reconnectez-vous ou contactez ' +
          'le support.',
        code: 'auth.user_not_found',
      });
    }

    // ── 3. Distinguer SET vs CHANGE + validations croisées ───────────
    const isSetMode = user.passwordHash === null;

    if (isSetMode && input.currentPassword !== undefined) {
      // SET mode mais currentPassword fourni — probablement une UI
      // qui envoie toujours le même body. On refuse pour éviter les
      // cas ambigus (le user croit changer, mais il définit).
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Champ `currentPassword` inattendu',
        status: 400,
        detail:
          'Votre compte n’a pas encore de mot de passe. Ne fournissez ' +
          'pas `currentPassword` pour définir un mot de passe.',
        code: 'auth.password_change_invalid',
      });
    }

    if (!isSetMode && input.currentPassword === undefined) {
      // CHANGE mode mais currentPassword absent — refuse pour éviter
      // un attaquant qui aurait un session token volé de changer le
      // password sans connaître l'actuel.
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Champ `currentPassword` requis',
        status: 400,
        detail:
          'Vous devez fournir votre mot de passe actuel pour le ' +
          'changer. Si vous ne le connaissez plus, utilisez le flow ' +
          '« Mot de passe oublié ».',
        code: 'auth.password_change_required',
      });
    }

    // ── 4. Vérifier `currentPassword` (CHANGE mode uniquement) ────────
    if (!isSetMode && user.passwordHash !== null) {
      const ok = await this.password.verify(
        input.currentPassword as string,
        user.passwordHash,
      );
      if (!ok) {
        // 401 message générique — ne PAS distinguer « mot de passe
        // actuel incorrect » d'un autre échec 401 pour ne pas leak
        // d'information.
        throw new UnauthorizedException({
          type: 'https://guc.cm/errors/auth-invalid-credentials',
          title: 'Mot de passe actuel incorrect',
          status: 401,
          detail: 'Le mot de passe actuel est incorrect.',
          code: 'auth.invalid_credentials',
        });
      }
    }

    // ── 5. Valider la politique du nouveau password ──────────────────
    //    `PasswordService.validate()` throw 400 `auth.password_weak`
    //    avec la liste exhaustive des violations (format déjà prévu).
    this.password.validate(input.newPassword);

    // ── 6. Hasher + persister ─────────────────────────────────────────
    const hash = await this.password.hash(input.newPassword);
    await this.users.updatePasswordHash(ctx, user.id, hash);

    this.logger.log(
      `Password ${isSetMode ? 'défini (premier)' : 'changé'} (user=${user.id})`,
    );

    // ── 7. Révoquer les AUTRES sessions (sécurité) ────────────────────
    //    La session courante est PRÉSERVÉE — l'utilisateur reste
    //    connecté là où il agit. Les autres sessions (attaquant
    //    potentiel, devices oubliés) sont tuées.
    //
    //    ⚠️ Si `currentSessionId` est null, on saute la révocation
    //    (rare — tests, ou session déjà expirée). Ne PAS révoquer
    //    TOUTES les sessions (ça déconnecterait l'user du device
    //    courant).
    let sessionsRevoked = 0;
    if (currentSessionId) {
      const result = await this.sessions.revokeAllExceptCurrent(
        ctx,
        user.id,
        currentSessionId,
        { reason: 'password_changed' },
      );
      sessionsRevoked = result.revoked;
    }

    if (user.email && user.emailVerifiedAt) {
      await this.authEmail.send({
        template: 'password-changed',
        to: user.email,
        locale: user.locale,
        translationParams: {
          firstName: user.fullName.trim().split(/\s+/)[0] ?? user.fullName,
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
          sessionsRevoked: String(sessionsRevoked),
        },
      });
    }

    // ── 8. Réponse ────────────────────────────────────────────────────
    return {
      wasFirstPassword: isSetMode,
      sessionsRevoked,
    };
  }
}
