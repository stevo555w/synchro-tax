/**
 * Rôle : Service **façade** de la couche OAuth — orchestre les 5
 * endpoints publics et authentifiés définis dans
 * `OAuthController`. Deux d'entre eux (`authorize`, `listIdentities`)
 * sont implémentés directement ici (logique simple, pas d'orchestration
 * multi-étapes). Les 3 autres (`callback`, `link`, `unlink`) sont
 * **délégués aux use-cases dédiés** (`OAuthCallbackUseCase`,
 * `OAuthLinkUseCase`, `OAuthUnlinkUseCase`) — le service ne fait que
 * router et normaliser.
 *
 * **Pourquoi un service ET des use-cases** :
 *
 *    - **`OAuthService`** — point d'entrée unique pour le controller,
 *      regroupe la logique « endpoint » (validation config, dispatch
 *      provider, normalisation réponse). Testable isolément avec des
 *      mocks de use-cases.
 *    - **Use-cases** — orchestration métier multi-étapes (échange
 *      code → tokens → profil → recherche → session ; ou lookup +
 *      garde-fou + delete). Testables avec des mocks de repos.
 *
 *    Séparation classique : **service = orchestration HTTP**,
 *    **use-case = orchestration métier**. Un changement d'UI (ex.
 *    ajouter un rate-limit par provider) touche le service uniquement.
 *    Un changement métier (ex. nouveaux garde-fous anti-takeover)
 *    touche le use-case uniquement.
 *
 * ⚠️ **5 endpoints — 2 implémentés ici, 3 délégués** :
 *
 *    | Endpoint                                    | Auth        | Implémentation           |
 *    |---|---|---|
 *    | `GET  /v1/auth/oauth/:provider`             | @Public()   | **`authorize()`** (ici)  |
 *    | `GET  /v1/auth/oauth/:provider/callback`    | @Public()   | `callback()` → use-case  |
 *    | `POST /v1/auth/oauth/:provider/link`        | SessionGuard | `link()` → use-case     |
 *    | `DELETE /v1/auth/oauth/:provider/unlink`    | SessionGuard | `unlink()` → use-case   |
 *    | `GET  /v1/me/oauth/identities`              | SessionGuard | **`listIdentities()`** (ici) |
 *
 * ⚠️ **Pourquoi `authorize()` est ici** — l'endpoint est **trivial** :
 *    check enabled → check provider → build state → get URL. Pas de
 *    transaction, pas de mutation DB, pas de lookup cross-tenant.
 *    Un use-case dédié serait de l'indirection pour 10 lignes. Voir
 *    `LoginUseCase` / `RegisterUseCase` pour les flows où le use-case
 *    est justifié (création DB + sessions + consentements).
 *
 * ⚠️ **Pourquoi `listIdentities()` est ici** — un simple
 *    `repo.findByUserId(ctx).map(toDto)`. Pas de garde-fou métier
 *    au-delà de `ctx.userId` (SessionGuard). Un use-case serait du
 *    bruit.
 *
 * ⚠️ **Pourquoi le callback délègue tout au use-case** — l'endpoint
 *    `callback` doit accepter DEUX formes de query (`code` OU `error`) —
 *    voir `OAuthCallbackQuerySchema.refine()` (XOR). La logique métier
 *    complète (config check, provider check, state consume, flow check,
 *    `cancelled` en cas d'erreur, échange code → tokens, fetch profil,
 *    anti-takeover, création session) vit dans `OAuthCallbackUseCase`.
 *
 * ⚠️ **Consommation de state unique** — le use-case appelle
 *    `OAuthStateService.consumeState()` exactement UNE FOIS pour le
 *    callback, quel que soit le chemin (`code` ou `error`). Il n'y a
 *    donc pas de double-consommation et aucun risque de 400
 *    `oauth.state_already_used` sur un second appel.
 *
 * ⚠️ **Pas de vérification `provider.isEnabled()` dans `callback`,
 *    `link`, `unlink`** — les 3 use-cases font déjà ce check en
 *    première étape (`adapter.isEnabled()` → 404 `oauth.provider_disabled`).
 *    Le service délègue, donc pas de duplication. Seul `authorize`
 *    (implémenté ici) fait le check.
 *
 * ⚠️ **Pas de vérification `OAUTH_ENABLED` pour `link` / `unlink`** —
 *    même raison : les use-cases font le check `config.get('oauth.enabled')`
 *    en première étape. Le service délègue. Seul `authorize` et la
 *    branche `error` du callback vérifient le flag (car les use-cases
 *    ne sont PAS appelés dans ces chemins).
 *
 * ⚠️ **Réponse `authorize` — `OAuthAuthorizationResponse`** — le
 *    service retourne l'URL + le state. Le controller décide de la
 *    forme de la réponse HTTP :
 *      - `Accept: text/html` (défaut navigateur) → 302 vers
 *        `authorizationUrl`.
 *      - `Accept: application/json` (SPA) → 200 avec le JSON
 *        `{ authorizationUrl, state }` (le frontend ouvre lui-même
 *        la popup).
 *
 *    Le service ne fait AUCUN choix de ce type — pure logique métier.
 *
 * ⚠️ **Réponse `callback` — union discriminée** — 3 branches :
 *      - `kind: 'session'` → controller pose cookie + redirige vers
 *        `oauth.successRedirectUri`.
 *      - `kind: 'link_required'` → controller redirige vers
 *        `<web.publicUrl>/login?oauth_link=<provider>&email=<masked>`.
 *      - `kind: 'cancelled'` → controller redirige vers
 *        `<web.publicUrl>/login?oauth_cancelled=<errorCode>`.
 *
 *    Voir `OAuthCallbackResult` (oauth.dto.ts).
 *
 * ⚠️ **Réponse `listIdentities` — pas de pagination** — 3 liens max
 *    par user (un par provider whitelisté). Le service retourne TOUS
 *    les liens triés dans l'ordre canonique
 *    `OAUTH_PROVIDERS` (google → facebook → apple).
 *
 * Dépend de :
 *   - `./oauth.dto.ts` (`OAuthAuthorizationResponse`,
 *     `OAuthAuthorizationQuery`, `OAuthCallbackQuery`,
 *     `OAuthCallbackResult`, `OAuthLinkBody`, `OAuthLinkResponse`,
 *     `OAuthUnlinkBody`, `OAuthUnlinkResponse`,
 *     `ListOAuthIdentitiesResponseDto`, `OAuthIdentityResponse`,
 *     `OAuthProvider`, `OAUTH_PROVIDERS`)
 *   - `./oauth-state.service.ts` (`OAuthStateService.buildState`,
 *     `consumeState`)
 *   - `./oauth.repository.ts` (`OAuthRepository.findByUserId`)
 *   - `./use-cases/oauth-callback.use-case.ts` (`OAuthCallbackUseCase.execute`)
 *   - `./use-cases/oauth-link.use-case.ts` (`OAuthLinkUseCase.execute`)
 *   - `./use-cases/oauth-unlink.use-case.ts` (`OAuthUnlinkUseCase.execute`)
 *   - `./providers/base.provider.ts` (`BaseOAuthProvider`)
 *   - `./providers/google.provider.ts` (`GoogleOAuthProvider`)
 *   - `./providers/facebook.provider.ts` (`FacebookOAuthProvider`)
 *   - `./providers/apple.provider.ts` (`AppleOAuthProvider`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *   - `@nestjs/common` (`Injectable`, `Logger`, `NotFoundException`,
 *     `ServiceUnavailableException`, `UnauthorizedException`)
 *   - `@nestjs/config` (`ConfigService`)
 *
 * Ressources DB touchées :
 *   - `user_identity_providers` (SELECT uniquement — pour `listIdentities`)
 *   - (délégué) toutes les tables touchées par les use-cases
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, sessions, user_identity_providers)
 *   - `0011_row_level_security` (RLS user-scoped)
 *
 * Migrations futures (si ajout de provider) :
 *   - étendre `OAUTH_PROVIDERS` + la whitelist DB
 *     (`user_identity_providers_provider_check`).
 */

import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import {
  type OAuthAuthorizationQuery,
  type OAuthAuthorizationResponse,
  type OAuthCallbackQuery,
  type OAuthCallbackResult,
  type OAuthLinkBody,
  type OAuthLinkResponse,
  type OAuthProvider,
  type OAuthUnlinkBody,
  type OAuthUnlinkResponse,
} from './oauth.dto';
import { OAuthStateService } from './oauth-state.service';
import type { BaseOAuthProvider } from './providers/base.provider';
import { AppleOAuthProvider } from './providers/apple.provider';
import { FacebookOAuthProvider } from './providers/facebook.provider';
import { GoogleOAuthProvider } from './providers/google.provider';
import { OAuthCallbackUseCase } from '../use-cases/oauth-callback.use-case';
import { OAuthLinkUseCase } from '../use-cases/oauth-link.use-case';
import { OAuthUnlinkUseCase } from '../use-cases/oauth-unlink.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Service façade OAuth — dispatch provider + délégation use-case +
 * normalisation réponse.
 */
@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);

  /**
   * Registre des providers — dispatch O(1) par nom. Injectés
   * individuellement (pas de token Nest multi-binding) pour garder
   * les types précis (`GoogleOAuthProvider`, etc.).
   */
  private readonly providers: Record<OAuthProvider, BaseOAuthProvider>;

  constructor(
    private readonly config: ConfigService<AppConfiguration, true>,
    private readonly state: OAuthStateService,
    private readonly callbackUseCase: OAuthCallbackUseCase,
    private readonly linkUseCase: OAuthLinkUseCase,
    private readonly unlinkUseCase: OAuthUnlinkUseCase,
    google: GoogleOAuthProvider,
    facebook: FacebookOAuthProvider,
    apple: AppleOAuthProvider,
  ) {
    this.providers = { google, facebook, apple };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 1 — GET /v1/auth/oauth/:provider (authorize)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Initie un flow OAuth — construit le state signé et l'URL
   * d'autorisation du provider.
   *
   * **Implémenté ici (pas de use-case)** — voir JSDoc de la classe.
   *
   * @param _ctx     Contexte tenant (ignoré — endpoint @Public()).
   *                 Conservé pour alignement avec les autres méthodes
   *                 du service (futur : rate-limit par user/IP
   *                 pourrait en avoir besoin).
   * @param provider Nom canonique du provider.
   * @param query    Query params — `{ org?: string }` optionnel
   *                 (slug d'org pour login org-scoped).
   * @returns        `OAuthAuthorizationResponse` — `{ authorizationUrl, state }`.
   *
   * @throws ServiceUnavailableException (503, `oauth.disabled`) si
   *         `OAUTH_ENABLED=false`.
   * @throws NotFoundException (404, `oauth.provider_unknown`) si le
   *         provider n'est pas dans `OAUTH_PROVIDERS` (défense —
   *         un pipe Zod aurait rejeté 400 avant).
   * @throws NotFoundException (404, `oauth.provider_disabled`) si le
   *         provider est whitelisté mais sans `clientId` configuré.
   */
  async authorize(
    _ctx: TenantContext,
    provider: OAuthProvider,
    query: OAuthAuthorizationQuery,
    clientDeviceId: string | null = null,
  ): Promise<OAuthAuthorizationResponse> {
    // ── 1. Fail-fast config OAuth global ──────────────────────────────
    this.assertOAuthEnabled();

    // ── 2. Provider whitelist runtime ─────────────────────────────────
    const adapter = this.providers[provider];
    if (!adapter) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider OAuth inconnu',
        status: 404,
        detail: `Provider « ${provider} » non supporté.`,
        code: 'oauth.provider_unknown',
      });
    }

    // ── 3. Provider configuré (clientId présent) ──────────────────────
    if (!adapter.isEnabled()) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider OAuth désactivé',
        status: 404,
        detail:
          `Le provider « ${provider} » n’est pas configuré sur cette ` +
          `instance. Utilisez un autre provider ou email + mot de passe.`,
        code: 'oauth.provider_disabled',
      });
    }

    // ── 4. Build state signé (flow=login, orgSlug optionnel) ──────────
    //    Le `state` porte `orgSlug` pour que le callback sache quelle
    //    org résoudre (voir `OAuthAuthorizationQuerySchema`).
    const state = await this.state.buildState({
      flow: 'login',
      ...(query.org ? { orgSlug: query.org } : {}),
      clientDeviceId,
    });

    // ── 5. Build URL d'autorisation (dépend du provider) ──────────────
    const authorizationUrl = adapter.getAuthorizationUrl(state);

    this.logger.log(
      `OAuth authorize — provider=${provider}, org=${query.org ?? 'none'}`,
    );

    return { authorizationUrl, state };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 2 — GET /v1/auth/oauth/:provider/callback
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Traite le retour d'un provider OAuth — délégation pure au use-case.
   *
   * Toute la logique (config check, provider check, state consume,
   * flow check, gestion `cancelled`, échange code → tokens, fetch
   * profil, anti-takeover, résolution org) vit dans le use-case.
   *
   * @param ctx      Contexte tenant — `userId: null` (endpoint @Public()).
   * @param provider Nom canonique du provider.
   * @param query    Query validée par `OAuthCallbackQuerySchema` (XOR
   *                 `code`/`error` déjà vérifié par le pipe).
   * @param http     `ipAddress` + `userAgent` de la requête (traçabilité
   *                 session).
   * @returns        `OAuthCallbackResult` — 3 branches (`session` |
   *                 `link_required` | `cancelled`).
   */
  async callback(
    ctx: TenantContext,
    provider: OAuthProvider,
    query: OAuthCallbackQuery,
    http: { ipAddress: string | null; userAgent: string | null },
  ): Promise<OAuthCallbackResult> {
    return this.callbackUseCase.execute(ctx, provider, query, http);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 3 — POST /v1/auth/oauth/:provider/link
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Lie un provider OAuth à l'utilisateur authentifié courant.
   *
   * **Délégation pure** — toute la logique métier (check config, check
   * provider, anti-CSRF state.userId, pré-check doublon, create) vit
   * dans `OAuthLinkUseCase`. Le service se contente d'appeler.
   *
   * @param ctx      Contexte tenant — `userId` requis (SessionGuard).
   * @param provider Nom canonique du provider.
   * @param body     Body validé par `OAuthLinkBodySchema` — `{ code, state }`.
   * @returns        `OAuthLinkResponse` — `{ linked: true, identity }`.
   *
   * @throws UnauthorizedException (401, `auth.session_required`) si
   *         `ctx.userId` absent (propagé du use-case).
   * @throws ServiceUnavailableException (503, `oauth.disabled`) si
   *         `OAUTH_ENABLED=false` (propagé du use-case).
   * @throws NotFoundException (404, `oauth.provider_*`) — provider
   *         invalide (propagé du use-case).
   * @throws BadRequestException (400, `oauth.state_*`) — state KO
   *         (propagé du use-case).
   * @throws ForbiddenException (403, `oauth.state_user_mismatch`) —
   *         anti-CSRF (propagé du use-case).
   * @throws ConflictException (409) — `already_linked` /
   *         `identity_linked_elsewhere` (propagé du use-case).
   */
  async link(
    ctx: TenantContext,
    provider: OAuthProvider,
    body: OAuthLinkBody,
  ): Promise<OAuthLinkResponse> {
    return this.linkUseCase.execute(ctx, provider, body.code, body.state);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 4 — DELETE /v1/auth/oauth/:provider/unlink
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Délie un provider OAuth de l'utilisateur authentifié courant.
   *
   * **Délégation pure** — toute la logique métier (check config,
   * check provider, lookup link, garde-fou `last_auth_method`, delete)
   * vit dans `OAuthUnlinkUseCase`.
   *
   * @param ctx      Contexte tenant — `userId` requis (SessionGuard).
   * @param provider Nom canonique du provider.
   * @param body     Body validé par `OAuthUnlinkBodySchema` — `{ reason? }`.
   * @returns        `OAuthUnlinkResponse` — `{ unlinked: true, provider }`.
   *
   * @throws UnauthorizedException (401, `auth.session_required`)
   *         (propagé du use-case).
   * @throws ServiceUnavailableException (503, `oauth.disabled`)
   *         (propagé du use-case).
   * @throws NotFoundException (404, `oauth.not_linked` /
   *         `oauth.provider_unknown`) (propagé du use-case).
   * @throws UnprocessableEntityException (422, `oauth.last_auth_method`)
   *         (propagé du use-case).
   */
  async unlink(
    ctx: TenantContext,
    provider: OAuthProvider,
    body: OAuthUnlinkBody,
  ): Promise<OAuthUnlinkResponse> {
    return this.unlinkUseCase.execute(ctx, provider, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — helpers
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie `oauth.enabled` — fail-fast 503 si `false`.
   *
   * ⚠️ **Utilisé UNIQUEMENT dans les 2 chemins où les use-cases ne
   *    sont PAS appelés** (`authorize()` et la branche `error` de
   *    `callback()`). Les branches `code`/`link`/`unlink` délèguent
   *    aux use-cases qui font ce check eux-mêmes — pas de duplication.
   *
   * @throws ServiceUnavailableException (503, `oauth.disabled`).
   */
  private assertOAuthEnabled(): void {
    const enabled = this.config.get('oauth.enabled', { infer: true });
    if (!enabled) {
      throw new ServiceUnavailableException({
        type: 'https://guc.cm/errors/service-unavailable',
        title: 'Authentification OAuth indisponible',
        status: 503,
        detail:
          'L’authentification via fournisseurs externes est actuellement ' +
          'désactivée. Utilisez email + mot de passe.',
        code: 'oauth.disabled',
      });
    }
  }
}
