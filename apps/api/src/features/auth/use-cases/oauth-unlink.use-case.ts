/**
 * Rôle : Cas d'usage « délier un provider OAuth d'un compte existant »
 * — action déclenchée depuis `DELETE /v1/auth/oauth/:provider/unlink`
 * par un utilisateur **authentifié** (SessionGuard actif, `ctx.userId`
 * posé). Contrairement au callback (`OAuthCallbackUseCase`) et au link
 * (`OAuthLinkUseCase`), ici **aucun adapter provider n'est utilisé** :
 * pas d'échange de code, pas de fetch userinfo, pas d'appel réseau.
 * C'est une opération purement locale (lookup + delete) sur la table
 * `user_identity_providers`.
 *
 * **Flow** :
 *
 *   1. L'utilisateur clique « Délier mon compte Google » dans ses
 *      paramètres.
 *   2. Le frontend POSTe à cet endpoint (body `{ reason? }` optionnel).
 *   3. Le backend vérifie la session, trouve le lien, vérifie que ce
 *      n'est PAS le dernier moyen d'authentification, puis hard-delete
 *      la row `user_identity_providers`.
 *   4. Réponse `{ unlinked: true, provider }`.
 *
 * ⚠️ **Pas d'appel au provider** — l'utilisateur peut délier même si
 *    le provider est temporairement indisponible, mal configuré, ou
 *    que le `clientSecret` a été retiré côté plateforme. Le déliage
 *    est un acte de **souveraineté de l'utilisateur sur ses propres
 *    données** (RGPD) — il ne doit pas dépendre d'un tiers externe.
 *
 *    Corollaire : cet endpoint **ne touche PAS** aux `access_token`
 *    éventuels stockés côté provider. Un futur `revoke_token` côté
 *    provider serait un job séparé (worker V2, hors scope).
 *
 * ⚠️ **Garde-fou `last_auth_method` — protection anti-lockout** :
 *
 *    Un compte GUC a 2 sources d'authentification possibles :
 *      - `users.password_hash` (non-null = password défini) ;
 *      - `user_identity_providers` (N liens OAuth, N ≥ 0).
 *
 *    Si l'utilisateur n'a NI password NI lien OAuth restant, il ne
 *    peut plus se connecter — le compte est **définitivement
 *    inaccessible** (sauf intervention admin plateforme).
 *
 *    Le garde-fou refuse le déliage si :
 *      - `passwordHash === null` (compte OAuth-only, jamais eu de
 *        password) ;
 *      - ET `countForUser() === 1` (c'est le dernier lien OAuth).
 *
 *    → 422 `oauth.last_auth_method`. Le message invite l'utilisateur
 *    à définir un password d'abord (via l'endpoint
 *    `PUT /v1/me/password`, à venir V2 — hors scope).
 *
 *    ⚠️ **Asymétrie volontaire** — un compte avec password peut délier
 *    TOUS ses liens OAuth (il garde son password). Un compte OAuth-only
 *    avec N ≥ 2 liens peut en délier N-1. Le garde-fou n'est strict
 *    que sur le DERNIER moyen d'auth.
 *
 * ⚠️ **Pas de vérif `adapter.isEnabled()`** — contrairement au link
 *    (`OAuthLinkUseCase`), on n'a PAS besoin du provider pour faire le
 *    lookup (le `subject` est déjà dans la table, on n'a qu'à lire le
 *    `provider` du path). Et pour le delete, on a juste besoin de
 *    `(user_id, provider)` — l'ID du lien est trouvé par lookup.
 *
 *    Conséquence : un utilisateur peut délier un provider DISABLED
 *    (feature flag off, clientSecret retiré). C'est correct — la
 *    suppression de données ne doit pas être bloquée par un flag UI.
 *
 * ⚠️ **`OAUTH_ENABLED` reste vérifié** — cohérent avec les autres
 *    endpoints OAuth (callback, link). Un `false` global renvoie 503
 *    `oauth.disabled` sur TOUS les endpoints `/v1/auth/oauth/*`.
 *
 *    ⚠️ **Dette V2** — si un jour le RGPD impose que le déliage
 *    fonctionne même quand OAuth est globalement désactivé (droit à
 *    l'effacement Art. 17), retirer cette vérification pour cet
 *    endpoint uniquement.
 *
 * ⚠️ **`reason` optionnel (body)** — journalisé dans `audit_events`
 *    via l'`AuditInterceptor` global (`APP_INTERCEPTOR`, déjà en place
 *    dans `AppModule`). Le use-case ne fait QUE logger en debug —
 *    l'audit persistant est la responsabilité de l'interceptor, pas du
 *    use-case. Valeur par défaut (`'user_revocation'`) si absent.
 *
 * ⚠️ **Race condition delete** — entre `findByUserAndProvider` et
 *    `delete`, un autre onglet peut avoir déjà délié le lien. Le
 *    `delete` retourne `false` → 404 `oauth.not_linked` (défense en
 *    profondeur — sémantique « le lien n'existe plus », pas « erreur
 *    serveur »). Cas extrêmement rare en pratique.
 *
 * ⚠️ **Hard delete** — `user_identity_providers` n'a PAS de colonne
 *    `revoked_at` (V1). Le déliage supprime physiquement la row.
 *    L'historique du lien est perdu (sauf si `audit_events` capture le
 *    `delete` — c'est le cas via `AuditInterceptor`).
 *
 *    ⚠️ **Dette V2** — une colonne `revoked_at` + soft-delete
 *    permettrait de conserver l'historique (utile pour
 *    `includeRevoked=true` sur `GET /v1/me/oauth/identities` —
 *    placeholder V1 documenté).
 *
 * ⚠️ **Aucune session révoquée** — l'utilisateur reste connecté (il a
 *    d'autres moyens d'auth, sinon le garde-fou aurait refusé). Le
 *    cookie `guc_session` reste valide.
 *
 * Dépend de :
 *   - `../oauth/oauth.dto.ts` (`OAuthUnlinkResponse`, `OAuthProvider`,
 *     `OAUTH_PROVIDERS`)
 *   - `../oauth/oauth.repository.ts` (`findByUserAndProvider`,
 *     `countForUser`, `delete`)
 *   - `../users/users.repository.ts` (`findById` — RLS, RLS OK car
 *     `ctx.userId === user.id`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *   - `@nestjs/config` (`ConfigService`)
 *   - `@nestjs/common` (`BadRequestException`, `ConflictException`,
 *     `Injectable`, `Logger`, `NotFoundException`,
 *     `ServiceUnavailableException`, `UnauthorizedException`,
 *     `UnprocessableEntityException`)
 *
 * Ressources DB touchées :
 *   - `user_identity_providers` (SELECT + DELETE)
 *   - `users` (SELECT — pour lire `password_hash`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_identity_providers + 2 UNIQUE)
 *   - `0011_row_level_security` (RLS user-scoped)
 */

import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import {
  OAUTH_PROVIDERS,
  type OAuthProvider,
  type OAuthUnlinkResponse,
} from '../oauth/oauth.dto';
import { OAuthRepository } from '../oauth/oauth.repository';
import { UsersRepository } from '../users/users.repository';
import { AuthEmailService } from '../auth-email.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Raison par défaut si le body est vide (`{}`). Utilisée pour le log
 * structuré et le fallback côté `audit_events.metadata.reason`.
 *
 * ⚠️ Ne PAS utiliser cette valeur côté DTO — le DTO laisse `reason`
 *    optionnel (undefined), c'est le use-case qui applique le default
 *    au moment du log. Distinction : la DB ne voit jamais cette
 *    valeur ; seule la trace `audit_events` (via interceptor) la
 *    capture si le client ne l'a pas fourni.
 */
const DEFAULT_UNLINK_REASON = 'user_revocation';

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Cas d'usage « délier un provider OAuth ». Gère :
 *   - 4 garde-fous (session, config, provider, link) ;
 *   - 1 check anti-lockout (`last_auth_method`) ;
 *   - 1 delete (avec gestion race).
 */
@Injectable()
export class OAuthUnlinkUseCase {
  private readonly logger = new Logger(OAuthUnlinkUseCase.name);

  constructor(
    private readonly config: ConfigService<AppConfiguration, true>,
    private readonly identities: OAuthRepository,
    private readonly users: UsersRepository,
    private readonly authEmail: AuthEmailService,
  ) {}

  /**
   * Délie un provider OAuth de l'utilisateur courant.
   *
   * @param ctx      Contexte tenant — `userId` DOIT être posé
   *                 (SessionGuard). Utilisé pour le lookup
   *                 `findByUserAndProvider` (RLS
   *                 `user_identity_providers_select_self`) et le
   *                 delete (RLS `user_identity_providers_delete_self`).
   * @param provider Nom canonique du provider (`google`|`facebook`|`apple`).
   *                 Validé par le pipe Zod en amont (défense
   *                 supplémentaire en début de méthode).
   * @param dto      Body validé par `OAuthUnlinkSchema` — `{ reason? }`
   *                 optionnel. `reason` propagé au log + audit
   *                 (interceptor). Aucun effet métier au-delà.
   * @returns        `OAuthUnlinkResponse` — `{ unlinked: true, provider }`.
   *
   * @throws UnauthorizedException (401, `auth.session_required`) si
   *         `ctx.userId` absent (bug câblage SessionGuard).
   * @throws ServiceUnavailableException (503, `oauth.disabled`) si
   *         `OAUTH_ENABLED=false`.
   * @throws NotFoundException (404, `oauth.provider_unknown`) si le
   *         provider n'est pas dans `OAUTH_PROVIDERS` (défense — un
   *         pipe Zod correct aurait déjà rejeté 400 `VALIDATION_ERROR`
   *         avant le handler).
   * @throws NotFoundException (404, `oauth.not_linked`) si le user
   *         n'a pas ce provider lié (ou si unlink concurrent entre
   *         le find et le delete).
   * @throws NotFoundException (404, `auth.user_not_found`) si
   *         `ctx.userId` référence un user inexistant (race après
   *         SessionGuard — extrêmement rare).
   * @throws UnprocessableEntityException (422, `oauth.last_auth_method`)
   *         si ce lien est le dernier moyen d'authentification du user
   *         (OAuth-only + 1 lien).
   */
  async execute(
    ctx: TenantContext,
    provider: OAuthProvider,
    dto: { reason?: string },
  ): Promise<OAuthUnlinkResponse> {
    // ── 1. Garde-fou session — `ctx.userId` obligatoire ───────────────
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Authentification requise',
        status: 401,
        detail:
          'La suppression d’un lien OAuth nécessite une session ' +
          'authentifiée. Reconnectez-vous puis réessayez.',
        code: 'auth.session_required',
      });
    }

    // ── 2. Garde-fou config — fail-fast si OAuth désactivé ────────────
    //    Cohérent avec les autres endpoints OAuth (callback, link).
    //    Si le RGPD impose un jour que le déliage fonctionne même
    //    quand OAuth est disabled (droit à l'effacement), retirer
    //    cette vérification pour cet endpoint uniquement (V2).
    const oauthEnabled = this.config.get('oauth.enabled', { infer: true });
    if (!oauthEnabled) {
      throw new ServiceUnavailableException({
        type: 'https://guc.cm/errors/service-unavailable',
        title: 'Authentification OAuth indisponible',
        status: 503,
        detail:
          'La gestion des liens OAuth est actuellement désactivée. ' +
          'Contactez le support si le problème persiste.',
        code: 'oauth.disabled',
      });
    }

    // ── 3. Garde-fou provider — whitelist runtime ─────────────────────
    //    Défense : un appelant interne qui aurait casté `'twitter' as
    //    OAuthProvider` est rejeté ici. Le pipe Zod en amont aurait
    //    rejeté 400 `VALIDATION_ERROR`, mais on garde ce check pour
    //    les appels programmatiques (workers, tests, etc.).
    if (!OAUTH_PROVIDERS.includes(provider)) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider OAuth inconnu',
        status: 404,
        detail: `Provider « ${provider} » non supporté.`,
        code: 'oauth.provider_unknown',
      });
    }

    // ── 4. Lookup du lien (RLS self) ──────────────────────────────────
    //    `findByUserAndProvider` filtre `user_id = $1` (ctx.userId) +
    //    `provider = $2`. La policy `user_identity_providers_select_self`
    //    est un filet supplémentaire (défense en profondeur).
    const link = await this.identities.findByUserAndProvider(ctx, provider);
    if (!link) {
      // Cas standard — pas de lien à délier. 404 sémantique (le lien
      // n'existe pas pour cet utilisateur).
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Lien OAuth introuvable',
        status: 404,
        detail:
          `Aucun compte ${provider} n’est lié à votre compte. ` +
          `Rafraîchissez la page pour vérifier l’état actuel.`,
        code: 'oauth.not_linked',
      });
    }

    // ── 5. Charger le user pour le check `last_auth_method` ───────────
    //    `findById` utilise la RLS `id = app_user_id()` — ctx.userId
    //    est posé (SessionGuard), donc la policy SELECT passe.
    //    On charge le user APRÈS le check `link` pour éviter une
    //    requête superflue si le lien n'existe pas (fail-fast).
    const user = await this.users.findById(ctx, ctx.userId);
    if (!user) {
      // Race rare : session valide mais user supprimé entre-temps
      // (anonymisation, CASCADE FK depuis une autre table). On
      // retourne 404 explicite plutôt qu'un 500 (le user verra
      // « reconnectez-vous »).
      this.logger.warn(
        `OAuth unlink — user introuvable (user=${ctx.userId}, ` +
          `provider=${provider})`,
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

    // ── 6. Garde-fou `last_auth_method` — anti-lockout ────────────────
    //    Un compte OAuth-only (password_hash NULL) qui n'a QUE ce lien
    //    se retrouverait sans aucun moyen de connexion après le
    //    delete. On refuse 422 avec un message actionnable.
    //
    //    ⚠️ Le check `passwordHash === null` est BON MARCHÉ (déjà en
    //    mémoire) — on n'appelle `countForUser` QUE si nécessaire
    //    (économie d'une requête pour les users password, cas
    //    majoritaire).
    if (user.passwordHash === null) {
      const count = await this.identities.countForUser(ctx);
      if (count === 1) {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/unprocessable-entity',
          title: 'Dernier moyen d’authentification',
          status: 422,
          detail:
            'Votre compte n’a pas de mot de passe et ce lien est votre ' +
            'seul moyen de connexion. Définissez un mot de passe avant ' +
            'de délier ce compte externe, sinon vous perdriez l’accès à ' +
            'votre compte.',
          code: 'oauth.last_auth_method',
        });
      }
    }

    // ── 7. Delete hard (RLS self) ─────────────────────────────────────
    //    `delete(ctx, link.id)` utilise `WHERE id = $1 AND user_id = $2`
    //    — la policy `user_identity_providers_delete_self` filtre par
    //    `user_id = app_user_id()`. Retourne `true` si la row a été
    //    supprimée, `false` sinon (race avec une autre session).
    const deleted = await this.identities.delete(ctx, link.id);
    if (!deleted) {
      // Race : un autre onglet a délié le même provider entre le
      // `findByUserAndProvider` et le `delete`. On retourne 404 plutôt
      // qu'un succès trompeur — le client doit re-fetch l'état actuel.
      this.logger.warn(
        `OAuth unlink — race condition (user=${ctx.userId}, ` +
          `provider=${provider}, link=${link.id})`,
      );
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Lien OAuth introuvable',
        status: 404,
        detail:
          'Ce lien vient d’être retiré (probablement depuis une autre ' +
          'session). Rafraîchissez la page pour vérifier l’état actuel.',
        code: 'oauth.not_linked',
      });
    }

    if (user.email && user.emailVerifiedAt) {
      await this.authEmail.send({
        template: 'oauth-provider-unlinked',
        to: user.email,
        locale: user.locale,
        translationParams: {
          firstName: user.fullName.trim().split(/\s+/)[0] ?? user.fullName,
          provider,
        },
        data: {
          email: user.email,
          provider,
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

    // ── 8. Log structuré + audit (via interceptor) ────────────────────
    //    Le `reason` du body est journalisé ici (debug) ET capturé
    //    par l'`AuditInterceptor` global (qui lit le body de la
    //    requête pour les mutations). Pas de write `audit_events`
    //    explicite — c'est la responsabilité de l'interceptor
    //    (`AppModule` : `{ provide: APP_INTERCEPTOR, useClass:
    //    AuditInterceptor }`).
    const reason = dto.reason ?? DEFAULT_UNLINK_REASON;
    this.logger.log(
      `OAuth unlink — lien supprimé (user=${ctx.userId}, ` +
        `provider=${provider}, identity=${link.id}, reason=${reason})`,
    );

    // ── 9. Réponse ────────────────────────────────────────────────────
    return {
      unlinked: true,
      provider,
    };
  }
}
