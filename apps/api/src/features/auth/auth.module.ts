/**
 * Rôle : Module de la feature auth. Déclare les **9 contrôleurs**
 * self-service + platform (dont `OAuthController`), leurs services/
 * repositories, et les **21 use-cases** de la façade `/v1/auth/*` +
 * `/v1/me/*` (dont les 3 use-cases OAuth). Importe `DatabaseModule`
 * (Pool + TenantContextRunner), `CommonModule` (filtre RFC 9457,
 * guards globaux, i18n, Redis), `OrganizationsModule` (résolution
 * org-slug via `OrganizationsRepository` + `OrganizationMembershipsRepository`)
 * et `AccountingModule` (`BusinessPartiesRepository` pour le login-by-org
 * et l'adhésion au portail org-scoped).
 *
 * ⚠️ **9 controllers** :
 *   - `AuthController` — 7 endpoints publics `/v1/auth/*`
 *   - `OAuthController` — **5 endpoints OAuth** `/v1/auth/oauth/*` +
 *     `/v1/me/oauth/identities`
 *   - `MeController` — `/v1/me` + `/v1/me/sessions`
 *   - `MfaFactorsController` — `/v1/me/mfa/factors`
 *   - `MfaRecoveryCodesController` — `/v1/me/mfa/recovery-codes`
 *   - `DevicesController` — `/v1/me/devices`
 *   - `UserConsentsController` — `/v1/me/consents`
 *   - `UssdSessionsController` — `/v1/ussd`
 *   - `PlatformUsersController` — `/v1/platform/users`
 *
 * ⚠️ **Providers OAuth ajoutés (13)** :
 *   - **Services (2)** : `OAuthService` (façade 5 endpoints),
 *     `OAuthStateService` (HMAC-SHA256 + Redis nonce one-shot)
 *   - **Repository (1)** : `OAuthRepository` (table
 *     `user_identity_providers`, RLS self + bypass System)
 *   - **Use-cases (3)** : `OAuthCallbackUseCase`,
 *     `OAuthLinkUseCase`, `OAuthUnlinkUseCase`
 *   - **Adapters providers (3)** : `GoogleOAuthProvider`,
 *     `FacebookOAuthProvider`, `AppleOAuthProvider`
 *
 *   ⚠️ Les 3 providers concrets sont injectés individuellement dans
 *      `OAuthService` / `OAuthCallbackUseCase` / `OAuthLinkUseCase`
 *      (pas d'injection token multi-binding Nest) — dispatch O(1)
 *      par nom dans un registre local `{ google, facebook, apple }`.
 *
 * ⚠️ **Dépendances externes** :
 *   - `RedisService` (CommonModule → RedisModule `@Global()`) — pour
 *     `OAuthStateService` (stockage nonce state + TTL). Déjà
 *     disponible partout via `@Global()`, **pas besoin d'importer
 *     `RedisModule`** ici.
 *   - `ConfigService` — pour `OAuthStateService` (secret + TTL),
 *     `OAuthService` (flag enabled + redirect URIs),
 *     `OAuthController` (cookie config + successRedirectUri + webUrl),
 *     les 3 providers (clientId + clientSecret + endpoints).
 *   - `UsersRepository`, `UserConsentsService`, `SessionsService` —
 *     déjà déclarés dans ce module (OAuthCallbackUseCase les utilise
 *     pour la création OAuth-only).
 *   - `OrganizationsRepository`, `OrganizationMembershipsRepository`
 *     — fournis par `OrganizationsModule` (résolution org-slug au
 *     callback OAuth).
 *   - `BusinessPartiesRepository` — fourni par `AccountingModule`
 *     (login-by-org + login-oauth-by-org).
 *
 * ⚠️ **Exports inchangés** — seuls `UsersService`, `UsersRepository`,
 *    `SessionsService` sont exportés (consommés par d'autres modules :
 *    `organizations`, futur `invoicing`). Les nouveaux providers OAuth
 *    (`OAuthService`, `OAuthStateService`, `OAuthRepository`,
 *    use-cases OAuth, adapters providers) **ne sont PAS exportés** —
 *    aucun consommateur externe. `OAuthController` ne peut être
 *    atteint que via HTTP.
 *
 * ⚠️ **Nouvelle dépendance indirecte — `OAuthRepository` → `users`** :
 *    `OAuthCallbackUseCase` appelle `users.findByEmailSystem` /
 *    `findByIdSystem` / `createSystem` (bypass RLS via pool admin,
 *    réservé au callback login où `ctx.userId === null`). Ces
 *    méthodes utilisent `queryOneAsSystem` fourni par
 *    `TenantContextRunner` (DatabaseModule `@Global()`).
 *
 * Dépend de :
 *   - apps/api/src/database/database.module.ts
 *   - apps/api/src/common/common.module.ts (`@Global()` — fournit
 *     RedisService via RedisModule, ConfigModule, Guards globaux,
 *     ProblemDetailsFilter)
 *   - apps/api/src/features/organizations/organizations.module.ts
 *     (exporte `OrganizationsRepository`, `OrganizationMembershipsRepository`,
 *     `OrganizationsService`)
 *   - apps/api/src/features/accounting/accounting.module.ts
 *     (exporte `BusinessPartiesRepository`)
 *
 * Ressources DB touchées (via les repositories) :
 *   users, user_consents, user_sessions, verification_challenges,
 *   auth_verification_deliveries, auth_welcome_email_deliveries,
 *   devices, mfa_factors, mfa_recovery_codes, ussd_sessions,
 *   organizations (JOIN public), organization_memberships,
 *   business_parties, user_identity_providers (OAuth),
 *   product_types (référentiel via product-type-suggestions, hors scope).
 *
 * Migrations d'origine :
 *   - 0002_identity (users, sessions, user_identity_providers, consents)
 *   - 0011_row_level_security (RLS user-scoped + policies OAuth)
 *   - 0019_channels_security (mfa, devices, ussd)
 *   - 0024_organization_marketplace (organizations public read)
 */

import { Module } from '@nestjs/common';

import { CommonModule } from '../../common/common.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { PasswordResetRequestRateLimiter } from '../../auth/password-reset-request-rate-limiter.service.js';
import { AccountingModule } from '../accounting/accounting.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { AccessControlModule } from '../access/access-control.module.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';

// ── Controllers ────────────────────────────────────────────────────────
import { AuthController } from './auth.controller.js';
import { OAuthController } from './oauth/oauth.controller.js';
import { MeController } from './sessions/me.controller.js';
import { MfaFactorsController } from './mfa-factors/mfa-factors.controller.js';
import { MfaRecoveryCodesController } from './mfa-recovery-codes/mfa-recovery-codes.controller.js';
import { DevicesController } from './devices/devices.controller.js';
import { UserConsentsController } from './consents/consents.controller.js';
import { UssdSessionsController } from './ussd-sessions/ussd-sessions.controller.js';
import { PlatformUsersController } from './users/users.controller.js';

// ── Repositories ───────────────────────────────────────────────────────
import { UsersRepository } from './users/users.repository.js';
import { SessionsRepository } from './sessions/sessions.repository.js';
import { VerificationChallengesRepository } from './verification-challenges/verification-challenges.repository.js';
import { AuthVerificationDeliveriesRepository } from './verification-challenges/auth-verification-deliveries.repository.js';
import { AuthWelcomeEmailDeliveriesRepository } from './auth-welcome-email-deliveries.repository.js';
import { MfaFactorsRepository } from './mfa-factors/mfa-factors.repository.js';
import { MfaRecoveryCodesRepository } from './mfa-recovery-codes/mfa-recovery-codes.repository.js';
import { DevicesRepository } from './devices/devices.repository.js';
import { UserConsentsRepository } from './consents/consents.repository.js';
import { UssdSessionsRepository } from './ussd-sessions/ussd-sessions.repository.js';
import { OAuthRepository } from './oauth/oauth.repository.js';

// ── Services ───────────────────────────────────────────────────────────
import { UsersService } from './users/users.service.js';
import { SessionsService } from './sessions/sessions.service.js';
import { VerificationChallengesService } from './verification-challenges/verification-challenges.service.js';
import { AuthVerificationDeliveryCipher } from './verification-challenges/auth-verification-delivery-cipher.js';
import { AuthVerificationDeliveryCron } from './verification-challenges/auth-verification-delivery.cron.js';
import { AuthWelcomeEmailDeliveryCron } from './auth-welcome-email-delivery.cron.js';
import { MfaFactorsService } from './mfa-factors/mfa-factors.service.js';
import { MfaRecoveryCodesService } from './mfa-recovery-codes/mfa-recovery-codes.service.js';
import { DevicesService } from './devices/devices.service.js';
import { UserConsentsService } from './consents/consents.service.js';
import { UssdSessionsService } from './ussd-sessions/ussd-sessions.service.js';
import { OAuthService } from './oauth/oauth.service.js';
import { OAuthStateService } from './oauth/oauth-state.service.js';
import { ContactChangeTokenService } from '../../auth/contact-change-token.service.js';
import { AuthVerificationLinkTokenService } from '../../auth/auth-verification-link-token.service.js';
import { AuthLinkWatchService } from './auth-link-watch.service.js';
import { AuthEmailService } from './auth-email.service.js';
import { AuthSmsService } from './auth-sms.service.js';

// ── OAuth provider adapters ────────────────────────────────────────────
import { GoogleOAuthProvider } from './oauth/providers/google.provider.js';
import { FacebookOAuthProvider } from './oauth/providers/facebook.provider.js';
import { AppleOAuthProvider } from './oauth/providers/apple.provider.js';

// ── Use-cases (auth core) ──────────────────────────────────────────────
import { LoginUseCase } from './use-cases/login.use-case.js';
import { RegisterUseCase } from './use-cases/register.use-case.js';
import { LoginByOrgUseCase } from './use-cases/login-by-org.use-case.js';
import { RegisterForOrgUseCase } from './use-cases/register-for-org.use-case.js';
import { LogoutUseCase } from './use-cases/logout.use-case.js';
import { VerifyUseCase } from './use-cases/verify.use-case.js';
import { PasswordResetUseCase } from './use-cases/password-reset.use-case.js';
import { MfaChallengeUseCase } from './use-cases/mfa-challenge.use-case.js';
import { MfaEnrollUseCase } from './use-cases/mfa-enroll.use-case.js';
import { UssdSessionUseCase } from './use-cases/ussd-session.use-case.js';
import { RefreshSessionUseCase } from './use-cases/refresh-session.use-case';

// ── Use-cases (OAuth) ──────────────────────────────────────────────────
import { OAuthCallbackUseCase } from './use-cases/oauth-callback.use-case.js';
import { OAuthLinkUseCase } from './use-cases/oauth-link.use-case.js';
import { OAuthUnlinkUseCase } from './use-cases/oauth-unlink.use-case.js';
import { OAuthAuthorizeUseCase } from './use-cases/oauth-authorize.use-case.js';
import { OAuthListIdentitiesUseCase } from './use-cases/oauth-list-identities.use-case.js';

// ── NEW : 3 use-cases contact-change ───────────────────────────────────
import { ChangePasswordUseCase } from './use-cases/change-password.use-case.js';
import { RequestContactChangeUseCase } from './use-cases/request-contact-change.use-case.js';
import { VerifyContactChangeUseCase } from './use-cases/verify-contact-change.use-case.js';
import { CancelContactChangeUseCase } from './use-cases/cancel-contact-change.use-case.js';
import { JoinOrganizationUseCase } from './use-cases/join-organization.use-case.js';
/**
 * Module de la feature auth.
 *
 * ⚠️ **9 controllers, 11 repositories, 18 services/workers, 20 use-cases,
 *    3 OAuth provider adapters** — 52 providers au total.
 *
 * ⚠️ **Imports** — `DatabaseModule` (Pool + TenantContextRunner
 *    `@Global()`), `CommonModule` (`@Global()` — filtre, guards, i18n,
 *    Redis via RedisModule, LlmModule re-export), `OrganizationsModule`
 *    (résolution org-slug au callback OAuth), `AccountingModule`
 *    (`BusinessPartiesRepository` pour login-by-org et
 *    register-for-org). `ConfigModule` est fourni globalement via
 *    `AppModule` (ConfigModule.forRoot isGlobal).
 *
 * ⚠️ **Pas d'import `RedisModule`** — `RedisService` est fourni
 *    `@Global()` par `CommonModule` (via son import de `RedisModule`).
 *    `OAuthStateService` l'injecte directement, aucune déclaration
 *    locale requise.
 *
 * ⚠️ **Pas d'import `LlmModule`** — re-exporté par `CommonModule`
 *    (`@Global()`, correction du bug `UnknownExportException`) —
 *    disponible si besoin futur. Aucun use-case auth n'en dépend
 *    actuellement (le module marketplace gère l'IA).
 */
@Module({
  imports: [
    DatabaseModule,
    CommonModule,
    OrganizationsModule,
    AccountingModule,
    AccessControlModule,
    IntegrationsModule,
  ],
  controllers: [
    // ── Auth core (7 endpoints /v1/auth/*) ──────────────────────────
    AuthController,
    // ── OAuth (5 endpoints /v1/auth/oauth/* + /v1/me/oauth) ─────────
    OAuthController,
    // ── Self-service (me, mfa, devices, consents) ──────────────────
    MeController,
    MfaFactorsController,
    MfaRecoveryCodesController,
    DevicesController,
    UserConsentsController,
    // ── USSD + platform ────────────────────────────────────────────
    UssdSessionsController,
    PlatformUsersController,
  ],
  providers: [
    // ══════════════════════════════════════════════════════════════════
    // REPOSITORIES (11)
    // ══════════════════════════════════════════════════════════════════
    UsersRepository,
    SessionsRepository,
    VerificationChallengesRepository,
    AuthVerificationDeliveriesRepository,
    AuthWelcomeEmailDeliveriesRepository,
    MfaFactorsRepository,
    MfaRecoveryCodesRepository,
    DevicesRepository,
    UserConsentsRepository,
    UssdSessionsRepository,
    OAuthRepository,

    // ══════════════════════════════════════════════════════════════════
    // SERVICES AND WORKERS (18)
    // ══════════════════════════════════════════════════════════════════
    UsersService,
    SessionsService,
    VerificationChallengesService,
    AuthVerificationDeliveryCipher,
    AuthVerificationDeliveryCron,
    AuthWelcomeEmailDeliveryCron,
    MfaFactorsService,
    MfaRecoveryCodesService,
    DevicesService,
    UserConsentsService,
    UssdSessionsService,
    OAuthService,
    OAuthStateService,
    ContactChangeTokenService,
    AuthEmailService,
    AuthSmsService,
    AuthVerificationLinkTokenService,
    AuthLinkWatchService,
    PasswordResetRequestRateLimiter,

    // ══════════════════════════════════════════════════════════════════
    // OAUTH PROVIDERS ADAPTERS (3)
    // ══════════════════════════════════════════════════════════════════
    //
    // ⚠️ Injectés individuellement dans `OAuthService`,
    //    `OAuthCallbackUseCase` et `OAuthLinkUseCase` — registre
    //    `{ google, facebook, apple }` construit au constructeur.
    //    Pas d'injection token Nest multi-binding (typage précis
    //    `GoogleOAuthProvider` vs `BaseOAuthProvider`).
    //
    // ⚠️ Chaque adapter lit sa config depuis `ConfigService`
    //    (`oauth.providers.<provider>`) — un provider sans `clientId`
    //    est désactivé (`.isEnabled() === false`, endpoint 404).
    GoogleOAuthProvider,
    FacebookOAuthProvider,
    AppleOAuthProvider,

    // ══════════════════════════════════════════════════════════════════
    // USE-CASES (21 — auth, contact-change et OAuth)
    // ══════════════════════════════════════════════════════════════════
    LoginUseCase,
    RegisterUseCase,
    LoginByOrgUseCase,
    RegisterForOrgUseCase,
    LogoutUseCase,
    VerifyUseCase,
    PasswordResetUseCase,
    ChangePasswordUseCase,
    MfaChallengeUseCase,
    RefreshSessionUseCase,
    MfaEnrollUseCase,
    UssdSessionUseCase,
    OAuthCallbackUseCase,
    OAuthLinkUseCase,
    OAuthUnlinkUseCase,
    OAuthAuthorizeUseCase,
    OAuthListIdentitiesUseCase,
    RequestContactChangeUseCase,
    VerifyContactChangeUseCase,
    CancelContactChangeUseCase,
    JoinOrganizationUseCase,
  ],
  exports: [
    // ══════════════════════════════════════════════════════════════════
    // EXPORTS — consommés par d'autres modules
    // ══════════════════════════════════════════════════════════════════
    //
    // `UsersService`     → organizations (invitations), platform/*
    // `UsersRepository`  → organizations (findByIdSystem, findById)
    // `PasswordResetUseCase` → invitations sécurisées du module éditeurs
    // `SessionsService`  → futurs use-cases cross-feature (login par
    //                      un autre module, révocations sectorielles)
    //
    // ⚠️ **OAuth NON exporté** — `OAuthService`, `OAuthStateService`,
    //    `OAuthRepository`, les use-cases OAuth et les 3 adapters
    //    providers sont strictement internes au module `auth`. Aucun
    //    consommateur externe actuel. Si un futur use-case cross-feature
    //    doit lier un provider (ex. auto-link au register), il pourra
    //    importer `OAuthRepository` (à ajouter à l'export à ce moment-là).
    UsersService,
    UsersRepository,
    SessionsService,
    PasswordResetUseCase,
    AuthEmailService,
  ],
})
export class AuthModule {}
