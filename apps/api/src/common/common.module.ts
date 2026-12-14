/**
 * Rôle : Module global des providers transverses (filters, guards,
 * interceptors, services, controllers). Marqué `@Global()` : tout ce qui
 * est exporté est injectable partout sans réimport.
 *
 * Dépend de :
 *   - apps/api/src/config/configuration.ts (via ConfigModule)
 *   - apps/api/src/database/database.module.ts (Pool, TenantContextRunner)
 *   - apps/api/src/common/redis/redis.module.ts (RedisService)
 *   - apps/api/src/common/filters/problem-details.filter.ts
 *   - apps/api/src/common/i18n/i18n.service.ts
 *   - apps/api/src/common/metrics/metrics.service.ts
 *   - apps/api/src/common/rate-limit/token-bucket.service.ts
 *   - apps/api/src/common/guards/{session,organization,permissions}.guard.ts
 *   - apps/api/src/common/interceptors/{correlation-id,logging,rate-limit,
 *     idempotency,audit}.interceptor.ts
 *   - apps/api/src/common/health/health.controller.ts
 *   - apps/api/src/common/metrics/metrics.controller.ts
 *
 * À respecter :
 *   - `@Global()` obligatoire : sinon chaque feature module doit
 *     réimporter `CommonModule` (et ses guards/interceptors ne
 *     s'appliquent plus globalement).
 *   - `ProblemDetailsFilter` enregistré via `APP_FILTER` (jamais via
 *     `app.useGlobalFilters()` dans `main.ts`, sinon `ConfigService` +
 *     `I18nService` ne sont pas injectés).
 *   - `I18nService`, `MetricsService`, `TokenBucketService` exportés
 *     (injectables dans les workers, use-cases, modules de features).
 *   - Les 3 guards globaux (`APP_GUARD`) DOIVENT vérifier
 *     `IS_PUBLIC_KEY` via `Reflector.getAllAndOverride` en tête de
 *     `canActivate` pour honorer `@Public()` sur `/health/*` et `/metrics`.
 *   - `AppTokenGuard` et `PlatformRoleGuard` NE SONT PAS `APP_GUARD` :
 *     ils s'appliquent **localement** via `@UseGuards(...)` sur les
 *     controllers concernés (voir alertes plus bas).
 *   - L'ordre des `APP_INTERCEPTOR` est l'ordre d'exécution Nest : ne
 *     pas réorganiser sans raison documentée.
 *
 * Ordre d'exécution Nest (entrée) :
 *   1. Guards    : Session → Organization → Permissions
 *   2. Interceptors : CorrelationId → Logging → RateLimit → Idempotency → Audit
 *   3. Pipes → Handler
 *   4. Interceptors (sortie, ordre inverse) : Audit → Idempotency → RateLimit
 *      → Logging → CorrelationId
 */

import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';

// ── Modules transverses ────────────────────────────────────────────────
import { RedisModule } from './redis/redis.module';

// ── Filtre global ──────────────────────────────────────────────────────
import { ProblemDetailsFilter } from './filters/problem-details.filter';

// ── Services transverses ───────────────────────────────────────────────
import { I18nService } from './i18n/i18n.service';
import { MetricsService } from './metrics/metrics.service';
import { TokenBucketService } from './rate-limit/token-bucket.service';

// ── Guards globaux ─────────────────────────────────────────────────────
import { SessionGuard } from './guards/session.guard';
import { OrganizationGuard } from './guards/organization.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { PlatformRoleGuard } from './guards/platform-role.guard';
import { AppTokenGuard } from './guards/app-token.guard';

// ── Interceptors globaux ───────────────────────────────────────────────
import { CorrelationIdInterceptor } from './interceptors/correlation-id.interceptor';
import { LoggingInterceptor } from './interceptors/logging.interceptor';
import { RateLimitInterceptor } from './interceptors/rate-limit.interceptor';
import { IdempotencyInterceptor } from './interceptors/idempotency.interceptor';
import { AuditInterceptor } from './interceptors/audit.interceptor';

// ── Controllers transverses ────────────────────────────────────────────
import { HealthController } from './health/health.controller';
import { MetricsController } from './metrics/metrics.controller';
import { LlmModule } from './llm/llm.module';
import { SECRET_RESOLVER } from './secrets/secret-resolver.js';
import { SecretVaultService } from './secrets/secret-vault.service.js';
/**
 * Module global des providers transverses.
 *
 * ⚠️ Ce module ne doit être importé qu'UNE SEULE FOIS (par `AppModule`).
 * Les feature modules n'ont pas besoin de l'importer : `@Global()` rend
 * tout ce qui est exporté disponible partout.
 *
 * Exports :
 *   - `I18nService`         : catalogues `apps/api/messages/*.json`
 *   - `MetricsService`      : compteur HTTP en mémoire (alimenté par
 *                             `LoggingInterceptor`, lu par
 *                             `MetricsController`)
 *   - `TokenBucketService`  : token-bucket Redis atomique (alimenté par
 *                             `RateLimitInterceptor`, accessible aux
 *                             use-cases programmatiques)
 *   - `SecretVaultService`  : stockage/résolution/suppression des secrets
 *                             référencés par les features
 *
 * (Indirectement accessibles via `@Global()`) :
 *   - `DatabaseModule` : `Pool`, `TenantContextRunner`
 *   - `RedisModule`    : `REDIS_CLIENT`, `RedisService`
 */
@Global()
@Module({
  imports: [
    // ConfigService — requis par ProblemDetailsFilter, I18nService,
    // HealthController, MetricsController, RedisModule.
    ConfigModule,
    // REDIS_CLIENT + RedisService — @Global(), requis par
    // TokenBucketService (via RedisService.getClient()).
    RedisModule,

    LlmModule,
  ],
  controllers: [
    // ── Sondes de santé ──────────────────────────────────────────────
    // /health/live + /health/ready (publics via @Public()).
    // Vérifient pool pg, Redis et les 4 services FastAPI.
    HealthController,
    // ── Métriques Prometheus ─────────────────────────────────────────
    // /metrics (protégé par METRICS_TOKEN en prod, @Public() pour
    // bypasser SessionGuard).
    MetricsController,
  ],
  providers: [
    // ══════════════════════════════════════════════════════════════════
    // SERVICES TRANSVERSES
    // ══════════════════════════════════════════════════════════════════

    /** Traduction des messages système (fallback notifications, erreurs). */
    I18nService,

    /** Compteur HTTP en mémoire (alimenté par LoggingInterceptor). */
    MetricsService,

    /** Token-bucket Redis atomique (alimenté par RateLimitInterceptor). */
    TokenBucketService,

    /** Coffre partagé par les intégrations, MFA et autres features. */
    SecretVaultService,
    { provide: SECRET_RESOLVER, useExisting: SecretVaultService },

    // ══════════════════════════════════════════════════════════════════
    // FILTRE GLOBAL RFC 9457
    // ══════════════════════════════════════════════════════════════════

    /**
     * Filtre global d'exception.
     *
     * ⚠️ **Ne JAMAIS** l'enregistrer via `app.useGlobalFilters(...)` dans
     * `main.ts` — cela créerait une instance sans injection de
     * `ConfigService` ni `I18nService`. `APP_FILTER` passe par la DI Nest.
     *
     * Traduit automatiquement les refus des guards (`UnauthorizedException`
     * → `errors.unauthorized.title/detail`, `ForbiddenException` →
     * `errors.forbidden.*`, `NotFoundException` → `errors.not-found.*`,
     * 429 → `errors.too-many-requests.*`).
     */
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },

    // ══════════════════════════════════════════════════════════════════
    // GUARDS GLOBAUX (ordre d'exécution)
    // ══════════════════════════════════════════════════════════════════

    // ── 1. SessionGuard ───────────────────────────────────────────────
    /**
     * Lit le cookie `guc_session`, vérifie la session (non révoquée,
     * non expirée, user `active`), pose `userId`, `sessionId`, `user`
     * dans `request.context`.
     *
     * ⚠️ **Doit vérifier `IS_PUBLIC_KEY`** via `Reflector` en tête de
     * `canActivate` pour laisser passer `@Public()` (health, metrics,
     * login/register).
     *
     * Refus → `UnauthorizedException` (401) sans message — le filtre
     * traduit via `errors.unauthorized.*`.
     */
    { provide: APP_GUARD, useClass: SessionGuard },

    // ── 2. OrganizationGuard ──────────────────────────────────────────
    /**
     * Lit `:organizationId` du path, vérifie l'appartenance active,
     * pose `organizationId`, `organizationIds`, `membershipId`.
     *
     * **No-op** si `:organizationId` absent (routes `/v1/me/*`,
     * `/v1/auth/*`, `/v1/reference/*`).
     *
     * ⚠️ **Doit vérifier `IS_PUBLIC_KEY`** via `Reflector` (sinon
     * `/health` et `/metrics` rejetés avec 401 par absence de cookie).
     *
     * Refus → `NotFoundException` (404) — jamais 403, pour ne pas
     * révéler l'existence de l'organisation.
     */
    { provide: APP_GUARD, useClass: OrganizationGuard },

    // ── 3. PermissionsGuard ───────────────────────────────────────────
    /**
     * Vérifie les permissions déclarées via `@RequirePermission(...)`.
     * Lit `v_user_effective_permissions` (filtre déjà les grants
     * révoqués/expirés).
     *
     * **No-op** si aucune métadonnée `PERMISSION_METADATA_KEY` n'est
     * posée sur la méthode ou la classe.
     *
     * ⚠️ **Doit vérifier `IS_PUBLIC_KEY`** via `Reflector` (idem).
     *
     * Refus → `ForbiddenException` (403) + audit `access.denied` +
     * `errors.forbidden.*` via le filtre.
     */
    { provide: APP_GUARD, useClass: PermissionsGuard },

    // ── AppTokenGuard (NON GLOBAL — voir alertes ci-dessous) ──────────
    // ⚠️⚠️⚠️ NE JAMAIS enregistrer via `APP_GUARD` ⚠️⚠️⚠️
    //
    // Raison : ce guard **échoue systématiquement** si aucun Bearer
    // n'est fourni. S'il était global, TOUTES les routes user
    // (`/v1/me/*`, `/v1/organizations/*`, `/v1/invoices/*`, etc.)
    // renverraient 401, même avec un cookie de session valide.
    //
    // ✅ **Bon usage** : l'appliquer LOCALEMENT sur les controllers
    //    `/v1/app/*` du module `app-platform` :
    //
    //    ```typescript
    //    // apps/api/src/features/app-platform/.../*.controller.ts
    //    import { UseGuards } from '@nestjs/common';
    //    import { AppTokenGuard } from '@/common/guards/app-token.guard';
    //
    //    @Controller('app/invoices')
    //    @UseGuards(AppTokenGuard)   // ← local, pas APP_GUARD
    //    export class AppInvoiceController {}
    //    ```
    //
    //    Ou au niveau du module :
    //
    //    ```typescript
    //    // apps/api/src/features/app-platform/app-platform.module.ts
    //    @Module({
    //      controllers: [...],
    //      providers: [
    //        { provide: APP_GUARD, useClass: AppTokenGuard },  // ⚠️ NON
    //      ],
    //    })
    //    ```
    //    → Non : préférer `@UseGuards(AppTokenGuard)` sur chaque
    //      controller app-platform, pas sur le module.
    //
    // ⚠️ SessionGuard continuera de s'exécuter en premier (il est
    //    global) : sur les routes `/v1/app/*`, il laissera passer si
    //    `@Public()` est posé, ou s'il trouve un cookie `guc_session`
    //    (ce qui n'est pas le cas en pratique pour une app tierce).
    //    → **Recommandation** : marquer les controllers `/v1/app/*`
    //      avec `@Public()` pour que SessionGuard/OrganizationGuard
    //      soient bypassés, puis appliquer AppTokenGuard localement.
    AppTokenGuard,

    // ── PlatformRoleGuard (NON GLOBAL — voir alertes ci-dessous) ──────
    // ⚠️⚠️⚠️ NE JAMAIS enregistrer via `APP_GUARD` ⚠️⚠️⚠️
    //
    // Raison : ce guard **échoue systématiquement** si l'utilisateur
    // n'a pas de rôle plateforme actif. S'il était global, TOUTES les
    // routes user (comptabilité, facturation, etc.) renverraient 403
    // pour les utilisateurs normaux (99,9 % des utilisateurs).
    //
    // ✅ **Bon usage** : l'appliquer LOCALEMENT sur les controllers
    //    `/v1/platform/*` :
    //
    //    ```typescript
    //    // apps/api/src/features/<feature>/.../platform-*.controller.ts
    //    import { UseGuards } from '@nestjs/common';
    //    import { PlatformRoleGuard } from '@/common/guards/platform-role.guard';
    //
    //    @Controller('platform/users')
    //    @UseGuards(PlatformRoleGuard)   // ← local
    //    export class PlatformUsersController {}
    //    ```
    //
    // ⚠️ Ne PAS marquer ces controllers avec `@Public()` : SessionGuard
    //    DOIT s'exécuter pour charger `ctx.userId` (requis par
    //    PlatformRoleGuard pour la lookup `platform_role_assignments`).
    PlatformRoleGuard,

    // ══════════════════════════════════════════════════════════════════
    // INTERCEPTORS GLOBAUX (ordre d'exécution strict)
    // ══════════════════════════════════════════════════════════════════

    // ── 1. CorrelationIdInterceptor ───────────────────────────────────
    /**
     * Pose `X-Correlation-Id` sur la réponse. Le contexte porte déjà la
     * valeur (header client ou UUID v7 généré par
     * `resolveCorrelationId`).
     *
     * ⚠️ **Doit être le premier** : les autres interceptors et le filtre
     * d'exception supposent que le header est présent.
     */
    { provide: APP_INTERCEPTOR, useClass: CorrelationIdInterceptor },

    // ── 2. LoggingInterceptor ─────────────────────────────────────────
    /**
     * Log une ligne par requête (method, path, status, duration_ms,
     * user_id, correlation_id) et alimente `MetricsService`.
     *
     * ⚠️ **Avant RateLimit/Idempotency** : mesure la durée TOTALE
     * (y compris 429 et replays idempotents). Sinon les 429 ne seraient
     * pas comptés dans `guc_http_requests_total`.
     */
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },

    // ── 3. RateLimitInterceptor ───────────────────────────────────────
    /**
     * Applique les policies DB aux apps tierces et un bucket Redis partagé
     * aux utilisateurs authentifiés. Ignore les requêtes sans identité.
     *
     * ⚠️ **Après Logging, AVANT Idempotency** : un 429 ne doit PAS
     * réserver une clé d'idempotence — sinon un client bloqué par
     * rate-limit consommerait les clés sans que la requête métier ne
     * s'exécute.
     */
    { provide: APP_INTERCEPTOR, useClass: RateLimitInterceptor },

    // ── 4. IdempotencyInterceptor ─────────────────────────────────────
    /**
     * Applique `Idempotency-Key` sur les mutations : réserve, exécute,
     * complète, rejoue la réponse mémorisée si la même clé revient.
     *
     * ⚠️ **Avant Audit** : Audit lit la réponse finale (status + body
     * disponibles après résolution du replay).
     *
     * Skip auto : `GET/HEAD/OPTIONS`, routes `/v1/auth/*`,
     * `/v1/webhooks/*`, `/health/*`.
     */
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },

    // ── 5. AuditInterceptor ───────────────────────────────────────────
    /**
     * Écrit `audit_events` pour les mutations (POST/PATCH/DELETE) avec
     * `outcome='success'|'failure'`. Best-effort : un échec d'audit ne
     * bloque pas la réponse.
     *
     * ⚠️ **En dernier** : doit pouvoir lire le status final après tous
     * les autres interceptors (`catchError` capture les erreurs remontées
     * par RateLimit, Idempotency, et le handler).
     */
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [
    // ══════════════════════════════════════════════════════════════════
    // EXPORTS (injectables partout via @Global())
    // ══════════════════════════════════════════════════════════════════

    /** Catalogues de traduction (`errors.*`, `notifications.*`). */
    I18nService,

    /** Compteur HTTP — utile aux workers qui veulent exposer des métriques. */
    MetricsService,

    /** Token-bucket — utile aux use-cases programmatiques (`rate-limit`). */
    TokenBucketService,

    /** Resolver commun pour toutes les références `secret_reference`. */
    SecretVaultService,
    SECRET_RESOLVER,

    /* Ré-export du MODULE (pas du provider) — règle NestJS.
     *
     * ⚠️ `LlmService` appartient à `LlmModule` (importé ci-dessus).
     *    Nest refuse d'exporter un provider qui n'est pas dans les
     *    `providers` du module courant (`UnknownExportException`).
     *
     *    En ré-exportant `LlmModule`, tous ses exports
     *    (`LlmService`) deviennent disponibles pour les consommateurs
     *    de `CommonModule` — et via `@Global()`, partout dans l'app.
     */
    LlmModule,
  ],
})
export class CommonModule {}
