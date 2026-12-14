/**
 * Rôle : Cas d'usage « callback OAuth 2.0 » — traite le retour du
 * provider après consentement utilisateur. Orchestre les 3 cas
 * terminaux :
 *
 *    1. **Session** (`kind: 'session'`) — un lien OAuth existe déjà
 *       (`user_identity_providers`) OU un nouveau compte GUC est créé à
 *       la volée (OAuth-only signup). La session est créée, le cookie
 *       sera posé par le controller.
 *
 *    2. **Link requis** (`kind: 'link_required'`) — le profil provider
 *       correspond à un email déjà présent en base sur un compte
 *       **non lié à ce provider**. **Aucun auto-link** (sécurité —
 *       compte takeover si l'attaquant contrôle un email vérifié chez
 *       le provider mais pas chez GUC). Le client est redirigé vers
 *       `/login?oauth_link=<provider>&email=<masked>` — l'utilisateur
 *       se connecte avec son mot de passe, puis lie OAuth via
 *       `POST /v1/auth/oauth/:provider/link`.
 *
 *    3. **Annulation** (`kind: 'cancelled'`) — l'utilisateur a refusé
 *       le consentement chez le provider (`?error=access_denied`).
 *       Le state est consommé (anti-replay), aucune session n'est
 *       créée. Le controller redirige vers
 *       `/login?oauth_cancelled=<errorCode>`.
 *
 *    ⚠️ **Cas (1) + `state.orgSlug`** donne `kind: 'session'` avec
 *       `response.organization` + `isStaff`/`isCustomer`/
 *       `needsOnboarding` (session + org).
 *
 * ⚠️ **Périmètre strict — callback uniquement** :
 *    - `GET /v1/auth/oauth/:provider` (initiation) → génère l'URL, ne
 *      touche pas à ce use-case.
 *    - `POST /v1/auth/oauth/:provider/link` → `OAuthLinkUseCase`.
 *    - `DELETE /v1/auth/oauth/:provider/unlink` → `OAuthUnlinkUseCase`.
 *    - `GET /v1/me/oauth/identities` → `OAuthListIdentitiesUseCase`.
 *
 * ⚠️ **`ctx.userId` est `null` au moment du callback** — le provider a
 *    redirigé l'utilisateur, aucune session n'existe encore. Toutes les
 *    lectures/écritures qui précèdent la création de session passent par
 *    les méthodes `*System` (bypass RLS via pool admin). La session
 *    n'est créée qu'à la fin, avec `ctx.userId = <user résolu>`.
 *
 * ⚠️ **State à usage unique — 3 validations** :
 *    - `OAuthStateService.consumeState(state)` vérifie :
 *        - signature HMAC (400 `oauth.state_invalid` si falsifié) ;
 *        - nonce présent en Redis (400 `oauth.state_expired` si TTL) ;
 *        - nonce consommé atomiquement (400 `oauth.state_already_used`
 *          si rejeu — protection anti-replay).
 *    - **`flow === 'login'` IMPÉRATIF** — un state `flow: 'link'` reçu
 *      ici (endpoint login) est rejeté 400 `oauth.state_invalid`.
 *
 * ⚠️ **Email vérifié obligatoire** :
 *    - `profile.email` absent → 422 `oauth.email_missing` (Facebook
 *      permission refusée, Apple email masqué refusé).
 *    - `profile.emailVerified === false` → 422 `oauth.email_unverified`
 *      (Google Workspace fraîchement créé, cas rare mais réel).
 *
 *    Un compte GUC ne peut PAS exister sans email — le login email et
 *    password-reset supposent un email vérifié. On refuse donc en amont.
 *
 * ⚠️ **Auto-création de compte (OAuth-only signup)** :
 *    - `status: 'active'` (email vérifié par le provider — pas besoin de
 *      `verify`).
 *    - `passwordHash: null` (compte 100 % OAuth — `LoginUseCase` refuse
 *      le login par mot de passe sur ces comptes, voir JSDoc de
 *      `LoginUseCase`).
 *    - `identityProvider: <provider>` + `identitySubject: <subject>`
 *      (dénormalisation legacy — sert à `LoginUseCase` pour détecter
 *      les comptes OAuth-only).
 *    - **Consentements RGPD** — `recordConsent` pour `terms_of_use` +
 *      `personal_data_processing` (versions courantes). L'utilisateur
 *      a accepté implicitement en cliquant le bouton "Sign up with X"
 *      (mention affichée sous le bouton côté frontend). L'audit trail
 *      `user_consents` existe — RGPD-compliant (retrait possible via
 *      `/v1/me/consents`, mais jamais de suppression rétroactive de la
 *      preuve).
 *    - **Lien OAuth** — `user_identity_providers.createSystem` crée la
 *      row avec `user_id = <newUser.id>`.
 *    - **E-mail de bienvenue** — une demande durable est inscrite dans
 *      `auth_welcome_email_deliveries`; le callback n'attend pas l'envoi.
 *
 * ⚠️ **Anti-takeover — AUCUN auto-link sur email existant** :
 *    Si `profile.email` correspond à un compte GUC existant qui n'a
 *    PAS ce provider lié, on retourne `{ kind: 'link_required' }`. Un
 *    attaquant qui crée une identité Google avec `victim@example.com`
 *    (et contrôle cet email côté Google) ne peut PAS prendre le
 *    contrôle du compte GUC victime. L'utilisateur légitime doit se
 *    connecter par mot de passe d'abord, puis lier OAuth via settings.
 *
 * ⚠️ **`last_used_at` mis à jour** — pour les retours d'un compte
 *    OAuth-only existant. Un login via password NE met PAS à jour
 *    `last_used_at` (l'utilisateur n'a pas utilisé OAuth). Un login
 *    OAuth après link le fait (voir `OAuthLinkUseCase` — au premier
 *    login post-link).
 *
 * ⚠️ **`orgSlug` dans le state — fallback silencieux** :
 *    - Si `state.orgSlug` présent ET org résolue ET publiée → ajouter
 *      `organization` + `isStaff`/`isCustomer`/`needsOnboarding` à la
 *      réponse.
 *    - Si `state.orgSlug` présent MAIS org introuvable / non publiée /
 *      fermée → log `warn`, réponse SANS `organization` (login
 *      "direct" de secours). Évite un 404 sur un login légitime si
 *      l'admin a dépublishé entre l'initiation et le callback.
 *    - Si `state.orgSlug` absent → login direct (pas de champ
 *      `organization`).
 *
 * ⚠️ **Pas de MFA sur le callback OAuth** — MFA TOTP reste requise
 *    pour le login password, mais un compte avec MFA TOTP + OAuth
 *    lié peut se connecter via OAuth SANS MFA. Justification :
 *    le provider a déjà validé l'identité (Google MFA, Facebook
 *    2FA, etc.). Imposer une 2ᵉ MFA sur OAuth serait redondant et
 *    dégraderait fortement l'UX. Si le policy exige MFA locale
 *    pour tous les accès, l'admin doit désactiver l'OAuth pour le
 *    compte (via `POST /unlink` + révoquer le facteur TOTP).
 *
 * Dépend de :
 *   - `../oauth/oauth.dto.ts` (`OAuthCallbackResult`,
 *     `OAuthSessionResponse`, `OAuthProvider`)
 *   - `../oauth/oauth.repository.ts` (lookup + createSystem)
 *   - `../oauth/oauth-state.service.ts` (`consumeState` — à générer)
 *   - `../oauth/providers/base.provider.ts` (`OAuthProfile`,
 *     `OAuthProviderRuntimeConfig`)
 *   - `../oauth/providers/google.provider.ts` (`GoogleOAuthProvider`)
 *   - `../oauth/providers/facebook.provider.ts` (`FacebookOAuthProvider`)
 *   - `../oauth/providers/apple.provider.ts` (`AppleOAuthProvider`)
 *   - `../users/users.repository.ts` (`findByEmailSystem`,
 *     `findByIdSystem`, `createSystem`)
 *   - `../consents/consents.service.ts`
 *     (`recordCurrentConsents` — à ajouter au service)
 *   - `../sessions/sessions.service.ts` (`createForUser`)
 *   - `../../organizations/organizations/organizations.repository.ts`
 *     (`findBySlug`)
 *   - `../../organizations/memberships/memberships.repository.ts`
 *     (`findByOrgAndUser`)
 *   - `../../accounting/business-parties/business-parties.repository.ts`
 *     (`findByOrgAndUser`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *   - `@nestjs/config` (`ConfigService`)
 *
 * Ressources DB touchées :
 *   - `user_identity_providers` (lookup + createSystem + update last_used_at)
 *   - `users` (findByEmailSystem / findByIdSystem / createSystem)
 *   - `user_consents` (recordConsent — auto-signup uniquement)
 *   - `user_sessions` (createForUser)
 *   - `organizations`, `organization_memberships`, `business_parties`
 *     (uniquement si `state.orgSlug` présent)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, sessions, user_identity_providers)
 *   - `0011_row_level_security` (RLS user-scoped)
 *   - `0024_organization_marketplace` (organizations public read)
 */

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import { BusinessPartiesRepository } from '../../accounting/business-parties/business-parties.repository';
import { OrganizationMembershipsRepository } from '../../organizations/memberships/memberships.repository';
import { OrganizationsRepository } from '../../organizations/organizations.repository';
import type {
  OAuthCallbackQuery,
  OAuthCallbackResult,
  OAuthProvider,
} from '../oauth/oauth.dto';
import { OAuthRepository } from '../oauth/oauth.repository';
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
import { SessionsService } from '../sessions/sessions.service';
import { UserConsentsService } from '../consents/consents.service';
import type { UserRow } from '../users/users.repository';
import { UsersRepository } from '../users/users.repository';
import { UserResponse } from '../users/users.dto';
import { AuthEmailService } from '../auth-email.service';
import { AuthWelcomeEmailDeliveriesRepository } from '../auth-welcome-email-deliveries.repository';
import { DevicesService } from '../devices/devices.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Locale par défaut pour un compte OAuth-only auto-créé. L'utilisateur
 * pourra la changer via `PATCH /v1/me` (locale).
 *
 * ⚠️ Valeur = `fr` (langue par défaut du produit). Ne PAS déduire de
 *    l'en-tête `Accept-Language` (l'utilisateur peut être sur un
 *    appareil partagé, ou en déplacement).
 */
const DEFAULT_LOCALE = 'fr';

/**
 * Longueur maximale de `displayName` retourné par les providers — voir
 * la contrainte `users_full_name_check` (200 chars). Une troncature
 * silencieuse évite un rejet SQLSTATE 23514 (500) si un provider
 * retourne un nom exotique.
 */
const MAX_DISPLAY_NAME_LENGTH = 200;

/**
 * Fallback pour `fullName` quand le provider ne retourne PAS de
 * `displayName`. On dérive de la partie locale de l'email (avant
 * `@`) — l'utilisateur peut la corriger via `PATCH /v1/me`.
 *
 * ⚠️ Pas de fallback `"Utilisateur Google"` — préférable d'avoir un
 *    nom dérivé unique (`amina.fotso` plutôt que 1000x `Utilisateur`).
 */
function deriveFallbackFullName(email: string): string {
  const local = email.split('@')[0] ?? '';
  return local.length > 0 ? local : 'Utilisateur';
}

/**
 * Masque un email pour l'affichage utilisateur (anti-énumération).
 * `victim@example.com` → `vi****@example.com`. Utilisé dans le cas
 * `link_required` — l'utilisateur doit reconnaître son email sans que
 * le frontend l'expose en clair (screen sharing, logs).
 */
function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(0, local.length - 2))}@${domain}`;
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class OAuthCallbackUseCase {
  private readonly logger = new Logger(OAuthCallbackUseCase.name);

  /**
   * Registre des providers — dispatch O(1) par nom. Injectés
   * individuellement (pas de injection token Nest multi-binding) pour
   * garder les types précis (`GoogleOAuthProvider`, etc.).
   */
  private readonly providers: Record<OAuthProvider, BaseOAuthProvider>;

  constructor(
    private readonly config: ConfigService<AppConfiguration, true>,
    private readonly state: OAuthStateService,
    private readonly identities: OAuthRepository,
    private readonly users: UsersRepository,
    private readonly consents: UserConsentsService,
    private readonly sessions: SessionsService,
    private readonly orgs: OrganizationsRepository,
    private readonly memberships: OrganizationMembershipsRepository,
    private readonly parties: BusinessPartiesRepository,
    google: GoogleOAuthProvider,
    facebook: FacebookOAuthProvider,
    apple: AppleOAuthProvider,
    private readonly authEmail: AuthEmailService,
    private readonly devices: DevicesService,
    private readonly welcomeEmails: AuthWelcomeEmailDeliveriesRepository,
  ) {
    this.providers = {
      google,
      facebook,
      apple,
    };
  }

  /**
   * Traite le retour d'un provider OAuth après consentement.
   *
   * @param ctx      Contexte tenant — `userId: null` à ce stade (pas de
   *                 session). Les lectures/écritures passent par les
   *                 méthodes `*System`.
   * @param provider Nom canonique du provider (`google`|`facebook`|`apple`).
   * @param query    Query validée par `OAuthCallbackQuerySchema` (XOR
   *                 `code`/`error` déjà vérifié par le pipe Zod). Peut
   *                 porter `error` + `error_description` (annulation
   *                 utilisateur) OU `code` (échange normal). Dans les
   *                 deux cas, `state` est requis.
   * @param http     `ipAddress` + `userAgent` de la requête callback
   *                 (traçabilité session).
   * @returns        `OAuthCallbackResult` — 3 branches :
   *                 - `kind: 'session'` (login réussi) ;
   *                 - `kind: 'link_required'` (anti-takeover) ;
   *                 - `kind: 'cancelled'` (annulation provider).
   *
   * @throws ServiceUnavailableException (503, `oauth.disabled`) si
   *         `OAUTH_ENABLED=false` — check AVANT toute validation de state
   *         (une config désactivée ne doit jamais exposer l'endpoint).
   * @throws NotFoundException (404, `oauth.provider_disabled`) si le
   *         provider est whitelisté mais sans `clientId` configuré.
   * @throws BadRequestException (400, `oauth.state_*`) si le state est
   *         invalide/expiré/déjà consommé, ou si `flow !== 'login'`.
   * @throws BadGatewayException (502, `oauth.exchange_failed` /
   *         `oauth.userinfo_failed`) si l'échange de code ou le fetch
   *         userinfo échoue côté provider.
   * @throws UnprocessableEntityException (422, `oauth.email_missing` /
   *         `oauth.email_unverified`) si le profil provider ne contient
   *         pas un email vérifié.
   * @throws ForbiddenException (403, `auth.user_disabled`) si le user
   *         résolu par l'identité existante n'est pas `active`.
   */
  async execute(
    ctx: TenantContext,
    provider: OAuthProvider,
    query: OAuthCallbackQuery,
    http: { ipAddress: string | null; userAgent: string | null },
  ): Promise<OAuthCallbackResult> {
    // ── 1. Garde-fou config — fail-fast si OAuth désactivé ────────────
    const oauthEnabled = this.config.get('oauth.enabled', { infer: true });
    if (!oauthEnabled) {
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

    // ── 2. Garde-fou provider — activé et configuré ───────────────────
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
          `instance. Utilisez un autre provider ou email + mot de passe.`,
        code: 'oauth.provider_disabled',
      });
    }

    // ── 3. Consommation atomique du state (HMAC + Redis one-time) ─────
    //    `consumeState` throw 400 `oauth.state_invalid|expired|already_used`
    //    selon le cas. Le payload retourné est celui signé à l'initiation.
    const payload: OAuthStatePayload = await this.state.consumeState(
      query.state,
    );

    // ── 4. Flow cohérent — callback login N'ACCEPTE QUE flow='login' ─
    if (payload.flow !== 'login') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'State OAuth incohérent',
        status: 400,
        detail:
          'Ce state a été émis pour un autre flow (link). Utilisez ' +
          'l’endpoint `/link` pour finaliser une liaison.',
        code: 'oauth.state_invalid',
      });
    }

    // ── 4bis. Cas `error` — provider a refusé ou user a annulé ───────
    if (query.error) {
      this.logger.log(
        `OAuth callback — cancelled (provider=${provider}, ` +
          `error=${query.error})`,
      );
      return {
        kind: 'cancelled',
        errorCode: query.error,
        errorDescription: query.error_description ?? null,
      };
    }

    // ── 5. Échange code → tokens (502 si échec provider) ──────────────
    //    `query.code` est non-null par construction — le refine Zod
    //    impose XOR (code OU error), et on est dans la branche else.
    const tokens = await adapter.exchangeCode(query.code as string);

    // ── 6. Récupération du profil (502 si échec provider) ────────────
    const profile = await adapter.fetchProfile(tokens);

    // ── 7. Email présent ET vérifié — prérequis strict GUC ────────────
    //    Un compte GUC DOIT avoir un email. Sans email, impossible de
    //    faire password-reset, notifications, ou login password (après
    //    link). Le callback échoue en amont plutôt que de créer un
    //    compte cassé.
    if (!profile.email) {
      throw new UnprocessableEntityException({
        type: 'https://guc.cm/errors/unprocessable-entity',
        title: 'Email manquant',
        status: 422,
        detail:
          `Le provider « ${provider} » n’a pas retourné d’email. ` +
          `Autorisez la permission email chez le provider, ou utilisez ` +
          `un autre provider / email + mot de passe.`,
        code: 'oauth.email_missing',
      });
    }
    if (!profile.emailVerified) {
      throw new UnprocessableEntityException({
        type: 'https://guc.cm/errors/unprocessable-entity',
        title: 'Email non vérifié',
        status: 422,
        detail:
          'Votre email n’est pas vérifié chez le provider. Vérifiez-le ' +
          'd’abord, puis réessayez.',
        code: 'oauth.email_unverified',
      });
    }

    // ── 8. Lookup identité existante (cross-user, bypass RLS) ─────────
    const existingIdentity =
      await this.identities.findByProviderAndSubjectSystem(
        ctx,
        provider,
        profile.subject,
      );

    // ── 9. Cas A — Retour d'un compte OAuth déjà lié ──────────────────
    if (existingIdentity) {
      return this.handleExistingIdentity(
        ctx,
        provider,
        existingIdentity.userId,
        existingIdentity.id,
        payload.orgSlug,
        http,
        payload.clientDeviceId ?? null,
      );
    }

    // ── 10. Cas B — Première connexion OAuth avec cet email ───────────
    //    Deux sous-cas :
    //      b1. Email déjà présent en base → link_required (anti-takeover)
    //      b2. Email absent → création compte OAuth-only + session
    const existingUserByEmail = await this.users.findByEmailSystem(
      ctx,
      profile.email,
    );

    if (existingUserByEmail) {
      // ── b1. Anti-takeover — NE PAS auto-link ──────────────────────
      //    L'utilisateur doit se connecter par mot de passe d'abord,
      //    puis lier OAuth via `POST /v1/auth/oauth/:provider/link`.
      this.logger.log(
        `OAuth callback — link required (provider=${provider}, ` +
          `existing user=${existingUserByEmail.id})`,
      );
      return {
        kind: 'link_required',
        maskedEmail: maskEmail(profile.email),
        provider,
      };
    }

    // ── b2. Création nouveau compte OAuth-only ────────────────────
    return this.handleNewUser(
      ctx,
      provider,
      profile,
      payload.orgSlug,
      http,
      payload.clientDeviceId ?? null,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Branche A : identité existante
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cas A — une identité `(provider, subject)` existe déjà. Le user
   * associé est chargé, vérifié `active`, puis une session est créée.
   *
   * ⚠️ **`last_used_at` mis à jour AVANT la session** — si la mise à
   *    jour échoue (row supprimée en race par un unlink concurrent), le
   *    login continue quand même (best-effort). La session reste valide.
   *
   * ⚠️ **User `disabled` / `locked` → 403** — un compte suspendu ne
   *    peut pas se reconnecter via OAuth (contournement du blocage).
   *    Le message reste générique (`auth.user_disabled`) pour ne pas
   *    révéler le statut précis (locked vs disabled).
   */
  private async handleExistingIdentity(
    ctx: TenantContext,
    provider: OAuthProvider,
    userId: string,
    identityId: string,
    orgSlug: string | undefined,
    http: { ipAddress: string | null; userAgent: string | null },
    clientDeviceId: string | null,
  ): Promise<OAuthCallbackResult> {
    // ── 1. Charger le user (bypass RLS — ctx.userId est null) ─────────
    const user = await this.users.findByIdSystem(ctx, userId);
    if (!user) {
      // Edge case : identité existe mais user supprimé (FK CASCADE aurait
      // dû supprimer la row identité — defense-in-depth contre un bug).
      // On log en warn et on traite comme une identité orpheline.
      this.logger.warn(
        `OAuth callback — identity orpheline (identity=${identityId}, ` +
          `user=${userId}) — nettoyage silencieux`,
      );
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Compte introuvable',
        status: 404,
        detail: 'Compte introuvable. Contactez le support.',
        code: 'auth.user_not_found',
      });
    }

    // ── 2. Statut actif obligatoire ───────────────────────────────────
    if (user.status !== 'active') {
      this.logger.warn(
        `OAuth callback — user non actif (user=${user.id}, status=${user.status})`,
      );
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/forbidden',
        title: 'Compte désactivé',
        status: 403,
        detail:
          'Votre compte est désactivé ou verrouillé. Contactez le support.',
        code: 'auth.user_disabled',
      });
    }

    // ── 3. Touch last_used_at (best-effort) ───────────────────────────
    try {
      await this.identities.markLastUsedSystem(ctx, identityId);
    } catch (err) {
      // Non bloquant — la session vaut plus que ce touch. Log pour audit.
      this.logger.warn(
        `OAuth callback — markLastUsedSystem a échoué (identity=${identityId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    // ── 4. Créer la session (RLS avec ctx.userId = user.id) ───────────
    const sessionCtx: TenantContext = {
      userId: user.id,
      organizationIds: [],
    };
    const device = await this.devices.ensureForLogin(
      sessionCtx,
      user.id,
      clientDeviceId,
    );
    const ttlSeconds = this.config.get('session.ttlSeconds', { infer: true });
    const { token, session } = await this.sessions.createForUser(sessionCtx, {
      userId: user.id,
      ipAddress: http.ipAddress,
      userAgent: http.userAgent,
      deviceId: device.deviceId,
      organizationId: null, // pas de contexte org forcé — l'org est informative
      ttlSeconds,
    });
    void this.notifyNewDevice(user, device.isNew, sessionCtx, http);

    // ── 5. Contexte org (optionnel) — si state.orgSlug présent ────────
    const orgContext = await this.resolveOrgContext(ctx, orgSlug);

    this.logger.log(
      `OAuth callback — session créée (user=${user.id}, ` +
        `provider=${provider}, newUser=false, org=${orgContext?.id ?? 'none'})`,
    );

    return {
      kind: 'session',
      token,
      response: {
        user: toUserResponse(user),
        session,
        isNewUser: false,
        ...(orgContext
          ? {
              organization: orgContext.organization,
              isStaff: orgContext.isStaff,
              isCustomer: orgContext.isCustomer,
              needsOnboarding: orgContext.needsOnboarding,
            }
          : {}),
      },
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Branche B : nouveau compte OAuth-only
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cas B — l'email n'existe pas en base. Création d'un compte GUC
   * OAuth-only (password_hash NULL, email vérifié par le provider).
   *
   * ⚠️ **Séquence en 5 étapes — non transactionnelle** (dette
   *    technique documentée) :
   *      1. `createSystem` user
   *      2. `recordCurrentConsents` (2 inserts)
   *      3. `createSystem` identity link
   *      4. `createForUser` session
   *      5. résolution org (si `orgSlug`)
   *
   *    Un échec à l'étape 2/3 laisse un user orphelin (créé, sans
   *    consentements ni identité OAuth). Récupérable manuellement par
   *    un admin plateforme. À terme, envelopper dans une transaction
   *    `runner.runSystem(tx => …)` (le repository n'expose pas encore
   *    ce mode multi-opérations).
   *
   * ⚠️ **Consentements implicites** — l'utilisateur a cliqué "Se
   *    connecter avec X" sur le frontend qui affiche « En continuant,
   *    vous acceptez les CGU et la Politique de confidentialité ».
   *    Les versions courantes sont enregistrées. RGPD : le retrait
   *    reste possible via `POST /v1/me/consents` (append-only).
   */
  private async handleNewUser(
    ctx: TenantContext,
    provider: OAuthProvider,
    profile: OAuthProfile,
    orgSlug: string | undefined,
    http: { ipAddress: string | null; userAgent: string | null },
    clientDeviceId: string | null,
  ): Promise<OAuthCallbackResult> {
    // `profile.email` est garanti non-null + vérifié (validé à l'étape 7
    // du `execute` principal). On force le typage pour éviter un `!`.
    const email = profile.email as string;

    const fullName = truncate(
      profile.displayName ?? deriveFallbackFullName(email),
      MAX_DISPLAY_NAME_LENGTH,
    );

    // ── 1. Créer le user (bypass RLS — pas encore authentifié) ────────
    const newUser = await this.users.createSystem(ctx, {
      fullName,
      email,
      phoneE164: null, // OAuth ne fournit pas de téléphone vérifié
      passwordHash: null, // OAuth-only → LoginUseCase refusera password
      locale: DEFAULT_LOCALE,
      status: 'active', // email vérifié par le provider
      emailVerifiedAt: new Date(), // traçabilité
      identityProvider: provider, // dénormalisation legacy (LoginUseCase)
      identitySubject: profile.subject,
    });

    // ── 2. Consentements RGPD (versions courantes) ────────────────────
    //    `recordCurrentConsents` insère les 2 lignes (terms_of_use +
    //    personal_data_processing) à la version en vigueur.
    const userCtx: TenantContext = {
      userId: newUser.id,
      organizationIds: [],
    };
    const device = await this.devices.ensureForLogin(
      userCtx,
      newUser.id,
      clientDeviceId,
    );
    await this.consents.recordCurrentConsents(userCtx, newUser.id);

    // ── 3. Lien OAuth (bypass RLS) ────────────────────────────────────
    await this.identities.createSystem(ctx, {
      userId: newUser.id,
      provider,
      subject: profile.subject,
      email,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
    });

    // ── 4. Session (RLS avec ctx.userId = newUser.id) ─────────────────
    const ttlSeconds = this.config.get('session.ttlSeconds', { infer: true });
    const { token, session } = await this.sessions.createForUser(userCtx, {
      userId: newUser.id,
      ipAddress: http.ipAddress,
      userAgent: http.userAgent,
      deviceId: device.deviceId,
      organizationId: null,
      ttlSeconds,
    });
    void this.notifyNewDevice(newUser, device.isNew, userCtx, http);

    if (newUser.email && newUser.emailVerifiedAt) {
      await this.enqueueWelcomeEmail(newUser.id);
    }

    // ── 5. Contexte org (optionnel) ───────────────────────────────────
    const orgContext = await this.resolveOrgContext(ctx, orgSlug);

    this.logger.log(
      `OAuth callback — nouveau compte OAuth-only (user=${newUser.id}, ` +
        `provider=${provider}, org=${orgContext?.id ?? 'none'})`,
    );

    return {
      kind: 'session',
      token,
      response: {
        user: toUserResponse(newUser),
        session,
        isNewUser: true,
        ...(orgContext
          ? {
              organization: orgContext.organization,
              isStaff: orgContext.isStaff,
              isCustomer: orgContext.isCustomer,
              needsOnboarding: orgContext.needsOnboarding,
            }
          : {}),
      },
    };
  }

  private async notifyNewDevice(
    user: UserRow,
    isNew: boolean,
    ctx: TenantContext,
    http: { ipAddress: string | null; userAgent: string | null },
  ): Promise<void> {
    if (!isNew || !user.email || !user.emailVerifiedAt) return;

    try {
      const activeSessions = await this.sessions.countActiveForUser(
        ctx,
        user.id,
      );
      await this.authEmail.sendNewDeviceNotification({
        to: user.email,
        locale: user.locale,
        fullName: user.fullName,
        ipAddress: http.ipAddress,
        userAgent: http.userAgent,
        activeSessions,
      });
    } catch (error) {
      this.logger.error(
        `Notification nouvel appareil OAuth échouée (user=${user.id}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Persists the welcome message without waiting for email delivery. */
  private async enqueueWelcomeEmail(userId: string): Promise<void> {
    try {
      await this.welcomeEmails.enqueueAsSystem(userId);
    } catch (error) {
      this.logger.error(
        `Unable to queue OAuth welcome email (user=${userId}, error=${error instanceof Error ? error.name : 'UnknownError'})`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — Résolution org (optionnelle)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Résout le contexte org si `orgSlug` est présent dans le state.
   *
   * Retourne `null` si :
   *   - `orgSlug` absent (login direct) ;
   *   - org introuvable / non publiée / fermée (fallback silencieux —
   *     un login légitime ne doit pas échouer si l'admin a dépublishé
   *     entre l'initiation et le callback).
   *
   * ⚠️ **`findBySlug` en mode RLS avec `ctx.userId = null`** — la
   *    policy `organizations_public_read` autorise la lecture des orgs
   *    publiées actives par n'importe qui (y compris anonyme). Pas
   *    besoin de bypass.
   *
   * ⚠️ **Calcul `isStaff` / `isCustomer`** — via `findByOrgAndUser`
   *    (repos org-scoped). La ctx a `userId` = null (pas encore de
   *    session). Les queries retourneront `null` naturellement (le
   *    user n'existe pas encore dans l'org — c'est le cas attendu).
   *    Le but est de calculer `needsOnboarding` (défaut `true` pour un
   *    user qui arrive sur le landing d'une org sans lien pré-existant).
   */
  private async resolveOrgContext(
    ctx: TenantContext,
    orgSlug: string | undefined,
  ): Promise<{
    id: string;
    organization: {
      id: string;
      slug: string;
      displayName: string;
      logoUrl: string | null;
    };
    isStaff: boolean;
    isCustomer: boolean;
    needsOnboarding: boolean;
  } | null> {
    if (!orgSlug) return null;

    const org = await this.orgs.findBySlug(ctx, orgSlug);
    if (!org || !org.isMarketplacePublic || org.closedAt !== null) {
      this.logger.warn(
        `OAuth callback — org "${orgSlug}" introuvable ou non publiée ` +
          `(fallback login direct)`,
      );
      return null;
    }

    // Note : `ctx.userId` est null ici (pas de session encore). Les
    // `findByOrgAndUser` retourneront `null` — comportement correct.
    const [staff, party] = await Promise.all([
      ctx.userId
        ? this.memberships.findByOrgAndUser(ctx, org.id, ctx.userId)
        : Promise.resolve(null),
      ctx.userId
        ? this.parties.findByOrgAndUser(ctx, org.id, ctx.userId)
        : Promise.resolve(null),
    ]);

    const isStaff = staff !== null;
    const isCustomer = party !== null;
    return {
      id: org.id,
      organization: {
        id: org.id,
        slug: org.slug ?? orgSlug, // `slug` peut être null (org non publiée — filtré plus haut, mais défensif)
        displayName: org.tradeName ?? org.legalName,
        logoUrl: org.logoUrl,
      },
      isStaff,
      isCustomer,
      needsOnboarding: !isStaff && !isCustomer,
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS PRIVÉS (fonctions pures, testables)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Tronque une chaîne à `max` chars. Utilisé pour `fullName` (contrainte
 * DB `users_full_name_check`).
 */
function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

/**
 * Mappe `UserRow` → `UserResponse` (DTO public).
 *
 * ⚠️ Duplication volontaire du mapping porté par `UsersService.toResponse`
 *    (privé) — évite de dépendre du service (qui ajoute des méthodes
 *    publiques non nécessaires au use-case). Si le mapping évolue, mettre
 *    à jour les deux endroits.
 *
 * ⚠️ **Champs exhaustifs** — `lastLoginAt` et `anonymizedAt` DOIVENT
 *    être présents (le type `UserResponse` les déclare). Un compte
 *    OAuth-only créé à la volée a `lastLoginAt: null` (jamais connecté
 *    avant ce callback) et `anonymizedAt: null` (jamais anonymisé).
 *
 * ⚠️ **`identityProvider` / `identitySubject` exclus** — détails
 *    techniques de la stratégie d'auth. Le frontend n'a pas à savoir
 *    si le compte a été créé via Google, Facebook ou Apple.
 */
function toUserResponse(row: UserRow): UserResponse {
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
    avatarUrl: row.avatarUrl,
    phoneE164: row.phoneE164,
    phoneVerifiedAt: row.phoneVerifiedAt?.toISOString() ?? null,
    status: row.status,
    locale: row.locale,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    anonymizedAt: row.anonymizedAt?.toISOString() ?? null,
  };
}
