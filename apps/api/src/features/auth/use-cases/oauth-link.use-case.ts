/**
 * Rôle : Cas d'usage « lier un provider OAuth à un compte existant » —
 * action déclenchée depuis `POST /v1/auth/oauth/:provider/link` par un
 * utilisateur **déjà authentifié** (SessionGuard actif, `ctx.userId`
 * posé). Contrairement au callback login (`OAuthCallbackUseCase`), ici
 * l'utilisateur existe, a une session, et demande **explicitement** à
 * rattacher un compte externe (Google, Facebook, Apple) à son compte
 * GUC.
 *
 * **Flow complet côté frontend (SPA popup)** :
 *
 *   1. L'utilisateur clique « Lier mon compte Google » dans ses
 *      paramètres.
 *   2. Le frontend ouvre une popup vers l'URL d'autorisation du
 *      provider (obtenue via `GET /v1/auth/oauth/:provider` avec
 *      `Accept: application/json` — voir `OAuthAuthorizationResponse`).
 *      Le `state` est préalablement généré par le backend avec
 *      `flow: 'link'` + `userId: <ctx.userId>`.
 *   3. L'utilisateur consent chez le provider.
 *   4. Le provider redirect vers
 *      `<WEB_PUBLIC_URL>/oauth/link/callback?code=...&state=...`.
 *   5. Le frontend POST `{ code, state }` à cet endpoint.
 *   6. Le backend : valide `state`, échange `code` → tokens, fetch
 *      profil, INSERT `user_identity_providers`, retourne
 *      `{ linked: true, identity }`.
 *
 * ⚠️ **3 garde-fous AVANT tout échange de code** :
 *
 *    1. **`ctx.userId` OBLIGATOIRE** (SessionGuard) — un `null` est un
 *       bug de câblage (endpoint non protégé). 401 `auth.session_required`.
 *
 *    2. **`state.flow === 'link'`** — un state `flow: 'login'` reçu
 *       ici est rejeté 400 `oauth.state_invalid`. Un state login ne
 *       peut être consommé que par le callback login.
 *
 *    3. **`state.userId === ctx.userId`** — vérification CRITIQUE
 *       anti-CSRF OAuth. Sans elle, un attaquant pourrait :
 *         a. Initier son propre flow link (`state_A` avec
 *            `userId=attacker`).
 *         b. Piéger la victime (déjà authentifiée) pour qu'elle
 *            visite l'URL de callback avec son `code` à elle.
 *         c. Sans check : la victime lierait SON compte Google au
 *            compte GUC de l'ATTAQUANT → l'attaquant se connecterait
 *            ensuite via Google de la victime.
 *         d. Avec check : 400 `oauth.state_user_mismatch` — le
 *            state ne s'applique pas à l'utilisateur courant.
 *
 *    Les 3 garde-fous échouent AVANT l'échange de code → aucune
 *    consommation du `code` (usage unique côté provider).
 *
 * ⚠️ **Anti-doublon strict via les contraintes DB** :
 *
 *    - **`UNIQUE (user_id, provider)`** — cet utilisateur a déjà ce
 *      provider lié. Rejeté 409 `oauth.already_linked` (garde le
 *      message UX : « déliez d'abord l'existant »). Pré-check par
 *      `findByUserAndProvider` AVANT `create` (évite un aller-retour
 *      SQL sur le cas nominal).
 *
 *    - **`UNIQUE (provider, subject)`** — ce compte externe est déjà
 *      lié à un AUTRE utilisateur GUC. Rejeté 409
 *      `oauth.identity_linked_elsewhere`. Pré-check par
 *      `findByProviderAndSubjectSystem` AVANT `create` (lookup cross-user
 *      via pool admin — nécessaire car RLS `user_identity_providers_select_self`
 *      masquerait les liens des autres users).
 *
 *    - Le repository `create` catch les 2 violations 23505 en race
 *      condition (deux link simultanés) et les traduit en 409 avec
 *      les bons codes — même contrat que le pré-check.
 *
 * ⚠️ **Aucune validation d'email obligatoire** — contrairement au
 *    callback login (qui exige un email présent + vérifié pour créer
 *    un compte), le link accepte :
 *      - un profil sans email (Facebook sans permission `email`) ;
 *      - un profil avec email non vérifié (Google Workspace fraîchement
 *        créé) ;
 *      - un profil avec un email DIFFÉRENT de `users.email` (l'utilisateur
 *        a 2 comptes externes différents — cas légitime).
 *
 *    Ces informations sont stockées telles quelles dans
 *    `user_identity_providers` (colonnes `email`, `email_verified`
 *    absente — la vérification n'est pas traçable dans cette table
 *    V1). Le login ultérieur via ce provider utilisera le `subject`
 *    pour identifier l'utilisateur, pas l'email.
 *
 * ⚠️ **Aucune session créée** — l'utilisateur a déjà une session
 *    active (celle qui a fait le POST). Le link est une action dans
 *    une session existante. Le cookie n'est PAS modifié.
 *
 * ⚠️ **Aucune mise à jour de `users.identity_provider` /
 *    `users.identity_subject`** — ces colonnes legacy restent
 *    inchangées. Le link ajoute uniquement une row dans
 *    `user_identity_providers`. La dénormalisation legacy
 *    (`users.identity_provider`) est réservée au callback login
 *    (OAuth-only signup — premier provider = primaire).
 *
 *    ⚠️ **Impact sur `LoginUseCase`** — un utilisateur qui s'inscrit
 *    par email/password puis lie Google a toujours un
 *    `passwordHash` non-null et `identity_provider = null`. Il peut se
 *    connecter par password ET par OAuth (les deux fonctionnent). Le
 *    marker `identity_provider` ne sert qu'à détecter les comptes
 *    100 % OAuth (sans password).
 *
 * ⚠️ **Retour `OAuthLinkResponse`** — `{ linked: true, identity }`.
 *    Le `subject` (identifiant immuable du provider) N'EST PAS
 *    exposé — voir `OAuthIdentityResponse` JSDoc. Le client utilise
 *    uniquement `provider` comme clé pour `DELETE /unlink`.
 *
 * ⚠️ **Pas de mark_last_used_at au link** — le lien vient d'être créé,
 *    il n'a JAMAIS servi pour un login. `last_used_at` reste `NULL`
 *    jusqu'au prochain login via ce provider (mis à jour par
 *    `OAuthCallbackUseCase.handleExistingIdentity`).
 *
 * Dépend de :
 *   - `../oauth/oauth.dto.ts` (`OAuthLinkResponse`,
 *     `OAuthIdentityResponse`, `OAuthProvider`)
 *   - `../oauth/oauth.repository.ts` (`findByUserAndProvider`,
 *     `findByProviderAndSubjectSystem`, `create`)
 *   - `../oauth/oauth-state.service.ts` (`consumeState`, `OAuthStatePayload`)
 *   - `../oauth/providers/base.provider.ts` (`OAuthProfile`)
 *   - `../oauth/providers/google.provider.ts` (`GoogleOAuthProvider`)
 *   - `../oauth/providers/facebook.provider.ts` (`FacebookOAuthProvider`)
 *   - `../oauth/providers/apple.provider.ts` (`AppleOAuthProvider`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *   - `@nestjs/config` (`ConfigService`)
 *   - `@nestjs/common` (`BadRequestException`, `ConflictException`,
 *     `ForbiddenException`, `Injectable`, `Logger`,
 *     `NotFoundException`, `ServiceUnavailableException`,
 *     `UnauthorizedException`)
 *
 * Ressources DB touchées :
 *   - `user_identity_providers` (lookup self + lookup cross-user + INSERT)
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_identity_providers + 2 UNIQUE)
 *   - `0011_row_level_security` (RLS user-scoped)
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  OAuthIdentityResponse,
  OAuthLinkResponse,
  OAuthProvider,
} from '../oauth/oauth.dto';
import {
  OAuthRepository,
  type UserIdentityProviderRow,
} from '../oauth/oauth.repository';
import {
  OAuthStateService,
  type OAuthStatePayload,
} from '../oauth/oauth-state.service';
import type {
  BaseOAuthProvider,
  OAuthProfile,
} from '../oauth/providers/base.provider';
import { AppleOAuthProvider } from '../oauth/providers/apple.provider';
import { FacebookOAuthProvider } from '../oauth/providers/facebook.provider';
import { GoogleOAuthProvider } from '../oauth/providers/google.provider';
import { UsersRepository } from '../users/users.repository';
import { AuthEmailService } from '../auth-email.service';

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Cas d'usage « lier un provider OAuth à un compte existant ».
 *
 * Injecte les 3 providers individuellement (pas d'injection token Nest
 * multi-binding) pour garder les types précis. Dispatch O(1) par nom
 * dans `providers`.
 */
@Injectable()
export class OAuthLinkUseCase {
  private readonly logger = new Logger(OAuthLinkUseCase.name);

  /**
   * Registre des providers — dispatch O(1) par nom.
   */
  private readonly providers: Record<OAuthProvider, BaseOAuthProvider>;

  constructor(
    private readonly config: ConfigService<AppConfiguration, true>,
    private readonly state: OAuthStateService,
    private readonly identities: OAuthRepository,
    google: GoogleOAuthProvider,
    facebook: FacebookOAuthProvider,
    apple: AppleOAuthProvider,
    private readonly users: UsersRepository,
    private readonly authEmail: AuthEmailService,
  ) {
    this.providers = { google, facebook, apple };
  }

  /**
   * Lie un compte OAuth externe à l'utilisateur authentifié courant.
   *
   * @param ctx      Contexte tenant — `userId` DOIT être posé
   *                 (SessionGuard). Le `TenantContext` est réutilisé
   *                 pour le repo `create` (RLS `WITH CHECK user_id =
   *                 app_user_id()`).
   * @param provider Nom canonique du provider (`google`|`facebook`|`apple`).
   * @param code     Code d'autorisation OAuth (validé par le pipe Zod —
   *                 format opaque 20-512 chars).
   * @param state    State opaque signé HMAC par `OAuthStateService`
   *                 (émis à l'initiation via `GET /v1/auth/oauth/:provider`
   *                 avec `flow: 'link'`).
   * @returns        `OAuthLinkResponse` — `{ linked: true, identity }`.
   *
   * @throws UnauthorizedException (401, `auth.session_required`) si
   *         `ctx.userId` absent (bug de câblage SessionGuard).
   * @throws ServiceUnavailableException (503, `oauth.disabled`) si
   *         `OAUTH_ENABLED=false` (check AVANT consommation du state).
   * @throws NotFoundException (404, `oauth.provider_disabled`) si le
   *         provider est whitelisté mais sans `clientId` configuré.
   * @throws BadRequestException (400) si le state est
   *         invalide/expiré/déjà consommé (`oauth.state_*`), si
   *         `flow !== 'link'` (`oauth.state_invalid`), ou si
   *         `state.userId !== ctx.userId` (`oauth.state_user_mismatch`).
   * @throws ForbiddenException (403) si le user courant est inactif
   *         (défense en profondeur — SessionGuard devrait l'avoir
   *         rejeté, mais on garde un filet pour les évolutions futures).
   * @throws ConflictException (409, `oauth.already_linked`) si cet
   *         utilisateur a déjà ce provider lié.
   * @throws ConflictException (409, `oauth.identity_linked_elsewhere`)
   *         si ce `(provider, subject)` est déjà lié à un AUTRE user.
   */
  async execute(
    ctx: TenantContext,
    provider: OAuthProvider,
    code: string,
    state: string,
  ): Promise<OAuthLinkResponse> {
    // ── 1. Garde-fou session — `ctx.userId` obligatoire ───────────────
    //    Bug de câblage si absent (SessionGuard n'a pas été appliqué).
    //    On ne fait PAS confiance à un éventuel `state.userId` — celui
    //    du contexte est la source de vérité pour l'INSERT (RLS).
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Authentification requise',
        status: 401,
        detail:
          'La liaison d’un provider OAuth nécessite une session ' +
          'authentifiée. Reconnectez-vous puis réessayez.',
        code: 'auth.session_required',
      });
    }

    // ── 2. Garde-fou config — fail-fast si OAuth désactivé ────────────
    const oauthEnabled = this.config.get('oauth.enabled', { infer: true });
    if (!oauthEnabled) {
      throw new ServiceUnavailableException({
        type: 'https://guc.cm/errors/service-unavailable',
        title: 'Authentification OAuth indisponible',
        status: 503,
        detail:
          'La liaison de comptes externes est actuellement désactivée. ' +
          'Contactez le support si le problème persiste.',
        code: 'oauth.disabled',
      });
    }

    // ── 3. Garde-fou provider — activé et configuré ───────────────────
    const adapter = this.providers[provider];
    if (!adapter) {
      // Unreachable via Zod sur le path, mais défense si un appelant
      // interne contourne le pipe.
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider OAuth inconnu',
        status: 404,
        detail: `Provider « ${provider} » non supporté.`,
        code: 'oauth.provider_unknown',
      });
    }
    if (!adapter.isEnabled()) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider OAuth désactivé',
        status: 404,
        detail:
          `Le provider « ${provider} » n’est pas configuré sur cette ` +
          `instance. Utilisez un autre provider ou contactez le support.`,
        code: 'oauth.provider_disabled',
      });
    }

    // ── 4. Consommation atomique du state (HMAC + Redis one-time) ─────
    //    `consumeState` throw 400 `oauth.state_invalid|expired|already_used`
    //    selon le cas. Fail-fast AVANT l'échange de code — un `code`
    //    OAuth est usage unique, on ne le consomme pas pour rien.
    const payload: OAuthStatePayload = await this.state.consumeState(state);

    // ── 5. Flow cohérent — link N'ACCEPTE QUE flow='link' ────────────
    if (payload.flow !== 'link') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'State OAuth incohérent',
        status: 400,
        detail:
          'Ce state a été émis pour un autre flow (login). Utilisez ' +
          'l’endpoint `/callback` pour finaliser une connexion.',
        code: 'oauth.state_invalid',
      });
    }

    // ── 6. userId porté par le state — DOIT correspondre au contexte ─
    //    ⚠️ CRITIQUE anti-CSRF OAuth (voir JSDoc en tête de fichier).
    //    Sans ce check, un attaquant pourrait :
    //      - initier son propre flow link (state.userId=attacker) ;
    //      - piéger la victime (authentifiée) pour qu'elle visite
    //        l'URL de callback avec son propre `code` ;
    //      - faire lier le Google de la victime au compte de
    //        l'attaquant (prise de contrôle inverse).
    //    Le check impose que le state ait été émis POUR le user courant.
    if (!payload.userId) {
      // Edge case : un flow link DOIT avoir userId dans le state. Son
      // absence = bug de câblage (buildState oublié). Traité comme
      // state invalide — refuser sans échanger le code.
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'State OAuth invalide',
        status: 400,
        detail:
          'Le state ne contient pas l’identité du demandeur. Relancez ' +
          'la procédure de liaison depuis vos paramètres.',
        code: 'oauth.state_invalid',
      });
    }
    if (payload.userId !== ctx.userId) {
      // Anti-CSRF strict — le state a été émis pour un autre
      // utilisateur. Refuser, et logguer pour l'audit (tentative
      // possible de CSRF OAuth).
      this.logger.warn(
        `OAuth link — state_user_mismatch (state.userId=${payload.userId}, ` +
          `ctx.userId=${ctx.userId}, provider=${provider})`,
      );
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/forbidden',
        title: 'State OAuth non applicable',
        status: 403,
        detail:
          'Ce lien de liaison a été initié pour un autre utilisateur. ' +
          'Relancez la procédure depuis votre compte.',
        code: 'oauth.state_user_mismatch',
      });
    }

    // ── 7. Échange code → tokens (502 si échec provider) ──────────────
    const tokens = await adapter.exchangeCode(code);

    // ── 8. Récupération du profil (502 si échec provider) ─────────────
    const profile: OAuthProfile = await adapter.fetchProfile(tokens);

    // ── 9. Pré-check anti-doublon (2 contraintes UNIQUE) ──────────────
    //    a) Cet utilisateur a-t-il déjà ce provider lié ?
    //    b) Ce (provider, subject) est-il lié à un AUTRE utilisateur ?
    //
    //    Les 2 lookups sont faits en parallèle (indépendants). Le repo
    //    `create` re-catch les violations 23505 en race condition (2
    //    POST /link simultanés), donc ces pré-checks sont un confort
    //    UX (message clair) — la sécurité vient du pré-check + du
    //    catch.
    const [ownLink, otherLink] = await Promise.all([
      this.identities.findByUserAndProvider(ctx, provider),
      this.identities.findByProviderAndSubjectSystem(
        ctx,
        provider,
        profile.subject,
      ),
    ]);

    if (ownLink) {
      // Cas 1 : ce user a déjà ce provider lié.
      // (couvre aussi le cas où ownLink.subjet === profile.subject —
      // idempotence stricte non garantie, on préfère un 409 explicite
      // plutôt qu'un no-op 200 — voir JSDoc du DTO OAuthLinkBodySchema.)
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Compte OAuth déjà lié',
        status: 409,
        detail:
          `Un compte ${provider} est déjà lié à votre compte. ` +
          `Déliez-le d’abord depuis vos paramètres avant d’en lier un autre.`,
        code: 'oauth.already_linked',
      });
    }

    if (otherLink) {
      // Cas 2 : ce (provider, subject) est lié à un AUTRE user.
      // Ne PAS révéler quel utilisateur — juste que le compte externe
      // est déjà utilisé (anti-énumération côté plateforme).
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Identité OAuth déjà liée à un autre compte',
        status: 409,
        detail:
          'Ce compte externe est déjà rattaché à un autre compte GUC. ' +
          'Connectez-vous avec l’autre compte ou contactez le support.',
        code: 'oauth.identity_linked_elsewhere',
      });
    }

    // ── 10. Créer le lien (RLS — user_id = app_user_id()) ────────────
    //    Le repo `create` utilise `app_user_id()` (posé par le runner
    //    depuis `ctx.userId`). La policy `WITH CHECK user_id =
    //    app_user_id()` garantit qu'un autre user_id serait rejeté.
    //    Les violations UNIQUE 23505 sont catchées par le repo →
    //    ConflictException avec code stable (filet anti-race).
    const row: UserIdentityProviderRow = await this.identities.create(ctx, {
      provider,
      subject: profile.subject,
      email: profile.email,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
    });

    this.logger.log(
      `OAuth link créé (user=${ctx.userId}, provider=${provider}, ` +
        `identity=${row.id})`,
    );

    const user = await this.users.findById(ctx, ctx.userId);
    if (user?.email && user.emailVerifiedAt) {
      await this.authEmail.send({
        template: 'oauth-provider-linked',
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

    // ── 11. Réponse ───────────────────────────────────────────────────
    return {
      linked: true,
      identity: toIdentityResponse(row),
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS PRIVÉS (fonctions pures, testables)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Mappe `UserIdentityProviderRow` → `OAuthIdentityResponse` (DTO public).
 *
 * ⚠️ **`subject` exclu** — identifiant immuable du provider (champ
 *    `sub` OIDC ou `id` Facebook). Sa présence côté HTTP permettrait
 *    à un attaquant de corréler les comptes entre services (fuite de
 *    corrélation). Le client utilise uniquement `provider` comme clé
 *    d'affichage et de désliaison (`DELETE /:provider/unlink`).
 *
 * ⚠️ **Timestamps sérialisés en ISO 8601** — `linkedAt` et
 *    `lastUsedAt` (nullable) sont des `Date` côté row, sérialisés en
 *    string côté DTO (contrat JSON standard).
 *
 * ⚠️ **`lastUsedAt` nullable** — reste `NULL` après un link (le lien
 *    n'a jamais servi à un login). Il sera mis à jour par
 *    `OAuthCallbackUseCase.handleExistingIdentity` au prochain login
 *    via ce provider.
 */
function toIdentityResponse(
  row: UserIdentityProviderRow,
): OAuthIdentityResponse {
  return {
    provider: row.provider,
    email: row.email,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    linkedAt: row.linkedAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}
