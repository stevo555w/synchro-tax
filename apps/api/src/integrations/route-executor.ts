/**
 * Rôle : Orchestre l'exécution d'une **route d'intégration** : vérifie la
 * souscription de l'organisation au provider, essaie les connexions par
 * ordre de priorité, applique le circuit breaker, journalise chaque
 * tentative dans `integration_exchanges`, met à jour `integration_health`,
 * et retombe sur un fallback (manuel ou queue) si aucun adaptateur ne
 * réussit.
 * Rôle : Orchestre l'exécution d'une **route d'intégration** : vérifie la
 * souscription de l'organisation au provider, essaie les connexions par
 * ordre de priorité, applique le circuit breaker, journalise chaque
 * tentative dans `integration_exchanges`, met à jour `integration_health`,
 * et retombe sur un fallback (manuel ou queue) si aucun adaptateur ne
 * réussit.
 *
 * ⚠️ **DEUX MODES D'EXÉCUTION** :
 *
 *    1. **User mode** (défaut, `skipSubscriptionCheck: false` ou absent)
 *       — un utilisateur authentifié (ou une feature métier) demande une
 *       capacité. Le contexte :
 *         - `organizationId` = l'org active du user (`ctx.organizationId`)
 *         - `capability` = ex. `payment.collect`, `tax.declaration.submit`
 *       Le gate payant s'applique : sans souscription active couvrant la
 *       capacité → `outcome='failed'` (`reason='no_subscription'` ou
 *       `'capability_not_covered'`).
 *
 *    2. **System mode** (`skipSubscriptionCheck: true`)
 *       — un JOB SYSTÈME plateforme (cron, admin batch) demande une
 *       capacité qui alimente la base de façon GLOBALE. Le contexte :
 *         - `organizationId` = nil UUID (`00000000-0000-0000-0000-000000000000`)
 *         - `capability` = ex. `fx.rates.fetch` (sync FX 6h UTC)
 *       AUCUN gate de souscription — les routes plateforme
 *       (`organization_id IS NULL`) sont toutes éligibles. Le check
 *       `access_confirmed` (contrat provider) et le circuit breaker
 *       RESTENT actifs (on ne peut PAS appeler une API sans contrat).
 *
 *    ⚠️ **`skipSubscriptionCheck: true` est INTERNAL-ONLY** — jamais
 *    depuis un contrôleur HTTP (le guard d'auth ne peut pas valider
 *    un "système"). Un user authentifié qui forcerait ce flag côté
 *    requête contournerait le paywall. C'est au code serveur (worker,
 *    job) de le passer en dur.
 *
 * ⚠️ **Modèle add-ons (0023) — règles d'or** :
 *    - **Une organisation n'exécute rien sans souscription active** à un
 *      provider (`integration_subscriptions.status = 'active'`, non
 *      expirée) dont le plan (`integration_plans`) inclut la capacité
 *      demandée dans `included_capabilities`.
 *    - **Aucune organisation ne crée de connexion** : toutes les connexions
 *      sont plateforme. Le champ `connection.organizationId` est toujours
 *      `null`.
 *    - Si l'org n'a **aucune** souscription active → `outcome='failed'`
 *      avec `reason='no_subscription'`, sans essayer aucune route.
 *    - Si l'org a des souscriptions mais **aucune ne couvre la capacité**
 *      → `outcome='failed'` avec `reason='capability_not_covered'`.
 *    - Sinon, seules les routes pointant vers un provider souscrit ET
 *      couvert par le plan sont exécutées. Le fallback reste possible.
 *    - **En system mode**, on saute la vérification de souscription et
 *      on charge TOUTES les routes plateforme — le fallback reste aussi
 *      possible.
 *
 * À respecter :
 *   - **Jamais de faux succès** : `status='confirmed'` seulement si
 *     l'adaptateur retourne explicitement `confirmed`. Un timeout →
 *     `failed`, jamais `confirmed`.
 *   - **Circuit breaker** : si `integration_health.state='open'` et
 *     `next_probe_at > now()`, on **skip** la route. Si
 *     `next_probe_at <= now()`, on passe en `half_open` et on tente
 *     une sonde unique.
 *   - **Timeout** : `capabilities.timeout_ms` (500–120 000 ms). Utilise
 *     `AbortSignal` + `Promise.race` pour borner le temps.
 *   - **Retries** : `capabilities.max_retries` (0–10). Backoff
 *     exponentiel : `min(200 × 2^attempt, 5000)` ms.
 *   - **Secrets** : l'adaptateur résout `connection.secretReference` via
 *     `SecretResolver` (Phase 3.8). Aucun secret n'apparaît dans les logs.
 *   - **Append-only** : `integration_exchanges` est append-only (trigger
 *     `reject_mutation`). Best-effort : un échec d'INSERT ne bloque pas
 *     l'exécution.
 *   - **Correlation** : `correlationId` propagé dans tous les échanges.
 *   - **Logs mode système** : chaque appel `skipSubscriptionCheck=true`
 *     est loggué en `log` (niveau normal) avec préfixe `[SYSTEM MODE]`
 *     pour auditabilité — visibilité ops en un `grep`.
 *
 * Dépend de :
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContextRunner`)
 *   - `apps/api/src/integrations/integration-adapter.ts` (types + tokens)
 *   - `@nestjs/common` (`Injectable`, `Inject`, `Optional`, `Logger`)
 *
 * Ressources DB touchées :
 *   - `integration_subscriptions` (lecture — SEULEMENT en user mode)
 *   - `integration_plans` (lecture — SEULEMENT en user mode)
 *   - `integration_routes` (lecture — toujours)
 *   - `integration_capabilities` (lecture — toujours)
 *   - `integration_connections` (lecture — toujours)
 *   - `integration_providers` (lecture — toujours)
 *   - `integration_health` (lecture/écriture — toujours)
 *   - `integration_exchanges` (écriture — toujours)
 *
 * Migrations d'origine :
 *   - `0009_platform`
 *   - `0015_integration_routing`
 *   - `0023_integration_addons` (souscriptions, plans, refactor connections)
 */

import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { TenantContextRunner } from '../database/tenant-context.js';
import {
  INTEGRATION_ADAPTERS,
  IntegrationAccessNotConfirmedError,
  IntegrationTimeoutError,
  type IntegrationAdapter,
  type IntegrationConnectionInfo,
  type IntegrationContext,
  type IntegrationError,
  type IntegrationResult,
  type IntegrationStatus,
} from './integration-adapter.js';

// ════════════════════════════════════════════════════════════════════════════
// UTILITAIRES PARTAGÉS — System mode + Normalisation des résultats
// ════════════════════════════════════════════════════════════════════════════

/**
 * Nil UUID — utilisé comme `organizationId` en **system mode** (jobs
 * plateforme : sync FX, audits, cleanup). Ne matchera aucune route
 * org-spécifique ; seules les routes plateforme
 * (`integration_routes.organization_id IS NULL`) passent.
 *
 * ⚠️ **Exporté** — partagé par tous les callers en system mode
 *    (`EmailGatewayService`, `SmsGatewayService`, workers FX). Ne PAS
 *    dupliquer la constante dans chaque service.
 *
 * @example
 *   ```typescript
 *   const result = await this.emailGatewayService.send({
 *     to: 'amina@example.cm',
 *     subject: 'OTP',
 *     templateCode: 'auth/verify-code',
 *     // organizationId omis → system mode → SYSTEM_ORGANIZATION_ID utilisé en interne
 *   });
 *   ```
 */
export const SYSTEM_ORGANIZATION_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Résultat normalisé d'un appel `RouteExecutor.execute()` — forme
 * stable, prête à être consommée par les callers (gateways, use-cases,
 * workers).
 *
 * ⚠️ **`outcome` reste brut** — c'est `ExecuteOutcome` (`confirmed |
 *    pending | failed | fallback`). Les callers qui veulent une
 *    sémantique « métier » (`sent | rejected | failed` pour messaging)
 *    doivent mapper eux-mêmes — voir `mapExecuteResult()` et son
 *    usage dans `EmailGatewayService` / `SmsGatewayService`.
 *
 * ⚠️ **`providerCode`** — code du DERNIER provider tenté (celui qui a
 *    effectivement reçu la requête, ou le dernier de la chaîne de
 *    fallback). `undefined` si `attempts` est vide (aucune route
 *    chargée).
 *
 * ⚠️ **`error.code`** — stables et exploitables pour les callers :
 *      - `'provider_rejected'` — dernier attempt status = `'rejected'`
 *        (4xx du provider) ;
 *      - `'provider_error'` — dernier attempt = `'failed'` (réseau /
 *        5xx / timeout) ;
 *      - `'all_providers_failed'` — outcome = `'fallback'` (tous les
 *        providers ont échoué, fallback appliqué).
 */
export interface MappedExecuteResult {
  /**
   * Outcome brut du `RouteExecutor` :
   *   - `'confirmed'` — provider a accepté ET confirmé (ex. `201
   *     Created` SendGrid) ;
   *   - `'pending'` — provider a accepté, confirmation différée
   *     (webhook delivery, polling status — ex. AT `Submitted`,
   *     Twilio `queued`) ;
   *   - `'failed'` — aucun provider n'a accepté (network / 5xx /
   *     timeout / 4xx refusé) ;
   *   - `'fallback'` — fallback manuel / queue appliqué après échec
   *     de tous les providers.
   */
  readonly outcome: ExecuteOutcome;

  /**
   * Référence externe du provider (ID pour matcher un webhook delivery
   * plus tard). Présent UNIQUEMENT si `outcome === 'confirmed'` ou
   * `'pending'`.
   *
   * ⚠️ **À PERSISTER par le caller** (`user_verification_challenges.
   *    provider_reference`, `integration_outbound_events.provider_
   *    reference`, etc.) pour la corrélation webhook.
   */
  readonly providerReference?: string;

  /**
   * Code du DERNIER provider tenté (`sendgrid`, `twilio`,
   * `africas_talking`…). `undefined` si aucun attempt (routes vides).
   */
  readonly providerCode?: string;

  /**
   * Erreur détaillée — présent UNIQUEMENT si `outcome !== 'confirmed'`
   * et `outcome !== 'pending'`.
   *
   * - `code: 'provider_rejected'` → provider a explicitement refusé
   *   (4xx, email invalide, numéro hors zone, etc.) ;
   * - `code: 'provider_error'` → erreur réseau / 5xx / timeout ;
   * - `code: 'all_providers_failed'` → fallback appliqué.
   */
  readonly error?: {
    readonly code: string;
    readonly message: string;
  };

  /**
   * Correlation ID propagé depuis le `RouteExecutor` — utilisé pour
   * tracer dans `integration_exchanges` et les logs applicatifs.
   */
  readonly correlationId: string;

  /**
   * Raison du failure — présent UNIQUEMENT si `outcome === 'failed'`.
   * Utile pour distinguer « pas de souscription » de « toutes les
   * routes ont échoué » dans les logs / dashboards.
   */
  readonly reason?: ExecuteFailureReason;

  /**
   * Détail du fallback — présent UNIQUEMENT si `outcome === 'fallback'`.
   * `kind: 'manual'` = action humaine attendue, `'queue'` = retry async
   * programmé.
   */
  readonly fallback?: {
    readonly kind: 'manual' | 'queue';
    readonly reason: string;
  };
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES D'ENTRÉE / SORTIE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Entrée de `RouteExecutor.execute()`.
 */
export interface ExecuteInput {
  /**
   * Code de la capacité (`payment.collect`, `tax.declaration.submit`, …).
   * DOIT exister dans `integration_capability_types` ET être inclus dans
   * `included_capabilities` d'au moins un plan souscrit par l'org
   * (user mode) — ou dans les routes plateforme (system mode).
   */
  readonly capability: string;

  /**
   * UUID de l'organisation requérante.
   *
   * - **User mode** : l'org active du user (`ctx.organizationId`).
   *   Sert à filtrer les souscriptions et les routes org-spécifiques.
   * - **System mode** : `SYSTEM_ORGANIZATION_ID`
   *   (`00000000-0000-0000-0000-000000000000`). Aucune route
   *   org-spécifique ne matchera (aucune org ne porte cet UUID), seules
   *   les routes plateforme (`organization_id IS NULL`) sont retenues.
   *
   * Utilisé pour : (1) vérifier la souscription en user mode, (2)
   * filtrer les routes org-spécifiques dans les deux modes, (3) la RLS
   * (mais les tables de référence sont globales — RLS = TRUE).
   */
  readonly organizationId: string;

  /**
   * Code pays ISO 3166-1 alpha-2 (facultatif).
   * Filtré dans `integration_routes.country_code`.
   */
  readonly countryCode?: string;

  /**
   * Payload métier transmis à l'adaptateur.
   * DOIT être JSON-sérialisable, sans PII inutile ni secrets.
   */
  readonly payload: Readonly<Record<string, unknown>>;

  /**
   * Objet métier concerné (facultatif) — pour `integration_exchanges`.
   * Ex. `{ type: 'payment_attempt', id: '<uuid>' }`.
   */
  readonly relatedObject?: {
    readonly type: string;
    readonly id: string;
  };

  /**
   * Identifiant de corrélation (facultatif).
   * Si absent, un UUID v4 est généré.
   */
  readonly correlationId?: string;

  /**
   * ⚠️ **INTERNAL — bypass de la vérification de souscription**.
   *
   * Réservé **exclusivement** aux appels SYSTÈME plateforme :
   *   - `SyncExchangeRatesWorker` (@Cron 6h UTC, capability `fx.rates.fetch`)
   *   - futurs jobs d'administration (audit, cleanup)
   *
   * **JAMAIS depuis un contrôleur HTTP** — un user authentifié ne doit
   * pas pouvoir contourner le paywall (le guard HTTP ne "connaît" pas
   * cette notion de système). Le flag doit être hardcodé par un worker
   * ou un use-case interne, jamais propagé depuis `req.body` /
   * `req.query` / `req.params`.
   *
   * Comportement :
   *   - `false` (défaut) → flow normal : exige une souscription active
   *     couvrant `capability`. Retour `failed/no_subscription` ou
   *     `failed/capability_not_covered` sinon.
   *   - `true` → charge TOUTES les routes plateforme (`organization_id
   *     IS NULL`, `is_enabled = true`), ignore les souscriptions.
   *     Le check `access_confirmed` (contrat provider) reste actif.
   *     Le circuit breaker reste actif. Les retry/timeout restent
   *     actifs. Seul le gate payant saute.
   *
   * Log : chaque appel en system mode est tracé en `log` (niveau
   * normal) avec préfixe `[SYSTEM MODE]` pour auditabilité ops.
   */
  readonly skipSubscriptionCheck?: boolean;
}

/**
 * Résultat détaillé d'un essai sur une route.
 */
export interface RouteAttempt {
  /** Index dans la chaîne de routes (1-based). */
  readonly routeStep: number;
  /** Code de l'adaptateur appelé (`notchpay`, `mtn_momo_cm`…). */
  readonly providerCode: string;
  /** Mode (`live`, `sandbox`, …). */
  readonly mode: string;
  /** Durée de l'essai complet (avec retries) en ms. */
  readonly durationMs: number;
  /** Résultat normalisé. */
  readonly status: IntegrationStatus | 'skipped';
  /** Nombre de tentatives effectives. */
  readonly attempts: number;
  /** Message d'erreur (sans PII). */
  readonly error?: string;
}

/**
 * Résultat final de `execute()`.
 *
 * - `outcome='confirmed'` : un adaptateur a réussi **et le système externe
 *   a confirmé** (`providerReference` peuplé).
 * - `outcome='pending'`   : un adaptateur a accepté, mais la confirmation
 *   est différée (webhook ou polling).
 * - `outcome='failed'`    : aucune route n'a réussi, ou l'org n'est pas
 *   autorisée (voir `reason`).
 * - `outcome='fallback'`  : une fallback (manuelle ou queue) a été
 *   appliquée après échec de toutes les routes.
 */
export type ExecuteOutcome = 'confirmed' | 'pending' | 'failed' | 'fallback';

/**
 * Raison d'un échec — aide au diagnostic sans changer l'`outcome`.
 *
 * - `no_subscription`       : l'org n'a aucune souscription active
 *                             (user mode uniquement).
 * - `capability_not_covered`: aucune souscription ne couvre la capacité
 *                             (user mode uniquement).
 * - `no_route`              : aucune route ne correspond (routes
 *                             désactivées, ou aucun adaptateur
 *                             enregistré — les deux modes).
 * - `all_routes_failed`     : au moins une route exécutée, toutes ont
 *                             échoué (les deux modes).
 */
export type ExecuteFailureReason =
  | 'no_subscription'
  | 'capability_not_covered'
  | 'no_route'
  | 'all_routes_failed';

/**
 * Résultat final retourné par `RouteExecutor.execute()`.
 */
export interface ExecuteResult {
  /** Statut final. */
  readonly outcome: ExecuteOutcome;
  /** Référence externe si `outcome='confirmed'` ou `'pending'`. */
  readonly providerReference?: string;
  /** Détail de la fallback si `outcome='fallback'`. */
  readonly fallback?: {
    readonly kind: 'manual' | 'queue';
    readonly reason: string;
  };
  /** Raison d'un échec — présent uniquement si `outcome='failed'`. */
  readonly reason?: ExecuteFailureReason;
  /** Tous les essais effectués, dans l'ordre. */
  readonly attempts: readonly RouteAttempt[];
  /** Correlation ID utilisé (peut être celui fourni en entrée). */
  readonly correlationId: string;
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES — lignes DB
// ════════════════════════════════════════════════════════════════════════════

/**
 * Souscription active d'une organisation à un provider, avec les capacités
 * couvertes par son plan.
 */
export interface SubscriptionRow {
  /** UUID de `integration_subscriptions.id`. */
  subscription_id: string;
  /** UUID du provider souscrit (`integration_providers.id`). */
  provider_id: string;
  /** UUID du plan (`integration_plans.id`). */
  plan_id: string;
  /** Statut (`active` — filtré en amont). */
  status: string;
  /** Fin de la période facturée (NULL = illimité). */
  current_period_end: Date | null;
  /** Codes de capacités inclus dans ce plan. */
  included_capabilities: string[];
}

/**
 * Ligne retournée par `resolve_integration_route()` — reflète exactement
 * les colonnes du RETURNS TABLE (V2). Champs `null` autorisés pour les
 * fallbacks (capability_id NULL, provider NULL, connection NULL).
 */
interface ResolvedRouteRow {
  step: number;
  route_id: string;
  capability_id: string | null;
  connection_id: string | null;
  mode: string | null;
  fallback_kind: string | null;
  is_probe: boolean;
  health_state: string | null;
  route_priority: number;
  provider_id: string | null;
  provider_code: string | null;
  connection_code: string | null;
  environment: string | null;
  base_url: string | null;
  secret_reference: string | null;
  access_confirmed: boolean | null;
  timeout_ms: number | null;
  max_retries: number | null;
  breaker_threshold: number | null;
  breaker_cooldown_seconds: number | null;
  capability_code: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// EXECUTOR
// ════════════════════════════════════════════════════════════════════════════

@Injectable()
export class RouteExecutor {
  private readonly logger = new Logger(RouteExecutor.name);

  constructor(
    private readonly runner: TenantContextRunner,
    @Optional()
    @Inject(INTEGRATION_ADAPTERS)
    private readonly adapters: readonly IntegrationAdapter[] = [],
  ) {
    this.logger.log(
      `RouteExecutor initialisé (${this.adapters.length} adaptateur(s) enregistré(s))`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POINT D'ENTRÉE PUBLIC
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Exécute la chaîne de routes pour une capacité donnée.
   *
   * **Deux modes** (voir JSDoc `ExecuteInput.skipSubscriptionCheck`) :
   *
   *   1. **User mode** (défaut) — charge les souscriptions actives de
   *      l'org, filtre celles couvrant la capacité, ne garde que les
   *      routes des providers souscrits. Échec `no_subscription` /
   *      `capability_not_covered` si gate non satisfait.
   *
   *   2. **System mode** (`skipSubscriptionCheck: true`) — saute la
   *      vérification de souscription, charge TOUTES les routes
   *      plateforme (`organization_id IS NULL`). Utilisé par les
   *      workers/jobs qui alimentent la base de façon globale (ex. sync
   *      FX 6h UTC qui bénéficie à toutes les orgs, qu'elles aient
   *      souscrit ou non — c'est l'ACCÈS à la conversion qui est
   *      payant, pas la sync elle-même).
   *
   * Séquence :
   *   1. Charge les souscriptions (user mode uniquement).
   *   2. Filtre celles qui couvrent la capacité (user mode uniquement).
   *   3. Charge les routes correspondantes (filtrées par providers
   *      souscrits en user mode, toutes les routes plateforme en system
   *      mode).
   *   4. Exécute les routes dans l'ordre de priorité, avec retries et
   *      breaker.
   *   5. Applique la fallback si toutes les routes ont échoué.
   *
   * @param input Capacité + payload + contexte
   * @returns Résultat final normalisé
   */
  async execute(input: ExecuteInput): Promise<ExecuteResult> {
    const correlationId = input.correlationId ?? crypto.randomUUID();
    const attempts: RouteAttempt[] = [];

    // ── 1. Détermine le mode : user (gate subscription) ou system (bypass)
    //
    //    `providerIds` est :
    //      - un tableau d'UUIDs (user mode) → filtre `ip.id = ANY($4)`
    //      - `null` (system mode) → filtre `$4 IS NULL` → toutes les
    //        routes plateforme passent
    let providerIds: readonly string[] | null = null;

    if (input.skipSubscriptionCheck === true) {
      // ── SYSTEM MODE — bypass le gate payant ─────────────────────────
      this.logger.log(
        `[SYSTEM MODE] Skip subscription check — ` +
          `capability="${input.capability}", org=${input.organizationId}`,
      );
      // `providerIds` reste null → loadRoutes chargera toutes les routes
      // plateforme (`organization_id IS NULL`).
    } else {
      // ── USER MODE — flow normal avec gate ───────────────────────────
      const subscriptions = await this.getActiveSubscriptions(
        input.organizationId,
      );

      if (subscriptions.length === 0) {
        this.logger.warn(
          `Aucune souscription active (org=${input.organizationId}, ` +
            `capability="${input.capability}")`,
        );
        return {
          outcome: 'failed',
          reason: 'no_subscription',
          attempts,
          correlationId,
        };
      }

      const covering = subscriptions.filter((s) =>
        s.included_capabilities.includes(input.capability),
      );
      if (covering.length === 0) {
        this.logger.warn(
          `Souscriptions actives (${subscriptions.length}) mais aucune ne ` +
            `couvre "${input.capability}" (org=${input.organizationId})`,
        );
        return {
          outcome: 'failed',
          reason: 'capability_not_covered',
          attempts,
          correlationId,
        };
      }

      providerIds = covering.map((s) => s.provider_id);
    }

    // ── 2. Charge les routes applicables ──────────────────────────────
    //
    //    - User mode : `providerIds` = UUIDs des providers souscrits →
    //      seules les routes de ces providers passent.
    //    - System mode : `providerIds` = null → toutes les routes
    //      plateforme passent (`$4 IS NULL OR ip.id = ANY($4)`).
    //
    // ⚠️ `resolve_integration_route()` gère TOUT : scope org/pays/
    //    plateforme, priorité, filtre provider, filtre breaker ouvert.
    //    Plus de SQL répliqué côté TS.
    const routes = await this.resolveRoutes(input, providerIds);

    if (routes.length === 0) {
      this.logger.warn(
        `Aucune route pour capability="${input.capability}" ` +
          `org=${input.organizationId} ` +
          `(mode=${input.skipSubscriptionCheck ? 'system' : 'user'})`,
      );
      return {
        outcome: 'failed',
        reason: 'no_route',
        attempts,
        correlationId,
      };
    }

    // ── 3. Parcourt les routes dans l'ordre ───────────────────────────
    let routeStep = 0;
    for (const route of routes) {
      routeStep++;

      // ── 3a. Étape de fallback → on s'arrête ici ───────────────────
      if (route.capability_id === null) {
        const kind = (route.fallback_kind ?? 'manual') as 'manual' | 'queue';
        await this.logExchange({
          connectionId: null,
          direction: 'outbound',
          operation: input.capability,
          correlationId,
          relatedObject: input.relatedObject,
          requestMeta: { capability: input.capability, route_step: routeStep },
          responseMeta: { fallback_kind: kind },
          httpStatus: null,
          errorCode: null,
          durationMs: 0,
          capabilityCode: input.capability,
          routeStep,
          attemptNo: 1,
          fallbackReason: 'all_routes_failed',
        });
        return {
          outcome: 'fallback',
          fallback: {
            kind,
            reason: `All ${routeStep - 1} upstream route(s) failed`,
          },
          attempts,
          correlationId,
        };
      }

      // ── 3b. Route incomplète (défense — ne devrait pas arriver) ──
      if (!route.provider_code || !route.connection_id) {
        this.logger.warn(
          `Route ${route.route_id} incomplète (provider/connection NULL) — skip`,
        );
        continue;
      }

      // ── 3c. Résout l'adaptateur ───────────────────────────────────
      const adapter = this.resolveAdapter(
        route.provider_code,
        input.capability,
      );
      if (!adapter) {
        this.logger.warn(
          `Aucun adaptateur pour provider="${route.provider_code}" ` +
            `capability="${input.capability}" — skip`,
        );
        continue;
      }

      // ── 3d. Vérifie access_confirmed (contrat provider) ───────────
      //
      //    ⚠️ **Actif AUSSI en system mode** — le fait d'être un job
      //    système ne dispense pas d'avoir un contrat/documentation
      //    avec le provider. Sans `access_confirmed=true`, on ne
      //    peut pas appeler l'API distante (risque juridique).
      if (!route.access_confirmed) {
        this.logger.warn(
          `Connection "${route.connection_code}" non confirmée ` +
            `(access_confirmed=false) — skip`,
        );
        attempts.push({
          routeStep,
          providerCode: route.provider_code,
          mode: route.mode ?? 'disabled',
          durationMs: 0,
          status: 'skipped',
          attempts: 0,
          error: 'access_not_confirmed',
        });
        continue;
      }

      // ── 2e. Construit le contexte d'intégration ──────────────────
      const connection: IntegrationConnectionInfo = {
        id: route.connection_id,
        code: route.connection_code ?? '',
        environment: (route.environment ?? 'sandbox') as
          'sandbox' | 'production',
        baseUrl: route.base_url,
        secretReference: route.secret_reference,
        accessConfirmed: route.access_confirmed,
      };

      const context: IntegrationContext = {
        connection,
        correlationId,
        capability: input.capability,
        organizationId: input.organizationId,
        countryCode: input.countryCode,
        relatedObject: input.relatedObject,
      };

      // ── 3f. Exécute avec retries (log is_probe si pertinent) ─────
      if (route.is_probe) {
        this.logger.log(
          `Route ${routeStep} (${route.provider_code}) — probe ` +
            `(breaker ${route.health_state})`,
        );
      }

      // ── 2f. Exécute avec retries ─────────────────────────────────
      const result = await this.executeRoute(
        adapter,
        context,
        input.payload,
        route,
        routeStep,
      );

      attempts.push({
        routeStep,
        providerCode: route.provider_code,
        mode: route.mode ?? 'live',
        durationMs: result.durationMs,
        status: result.status,
        attempts: result.attempts,
        error: result.error?.message,
      });

      // ── 3g. Succès ou pending → on retourne ──────────────────────
      if (result.status === 'confirmed' || result.status === 'pending') {
        return {
          outcome: result.status,
          providerReference: result.providerReference,
          attempts,
          correlationId,
        };
      }

      // ── 3h. Échec → passe à la route suivante ────────────────────
      this.logger.warn(
        `Route ${routeStep} (${route.provider_code}) échouée : ` +
          `${result.error?.message ?? 'unknown'}`,
      );
    }

    // ── 4. Aucune route n'a réussi, pas de fallback configurée ────────
    return {
      outcome: 'failed',
      reason: 'all_routes_failed',
      attempts,
      correlationId,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SOUSCRIPTIONS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge les souscriptions **actives et non expirées** d'une organisation,
   * avec les capacités couvertes par leur plan.
   *
   * ⚠️ **Appelée UNIQUEMENT en user mode** — en system mode
   *    (`skipSubscriptionCheck: true`), le gate est by-passé et cette
   *    méthode n'est pas invoquée.
   *
   * Règles de filtrage :
   *   - `status = 'active'`
   *   - `current_period_end IS NULL` (illimité) OU `current_period_end > now()`
   *
   * ⚠️ Ne filtre PAS par capacité — c'est au caller (`execute()`) de
   *    vérifier que `included_capabilities` contient le code demandé.
   *    Cela permet à `execute()` de distinguer « pas de souscription »
   *    de « souscription mais capacité non couverte ».
   *
   * ⚠️ Méthode publique — peut être appelée par les use-cases des features
   *    pour afficher la liste des add-ons actifs d'une org.
   *
   * @param organizationId UUID de l'organisation
   * @returns Souscriptions actives avec `included_capabilities`
   */
  async getActiveSubscriptions(
    organizationId: string,
  ): Promise<SubscriptionRow[]> {
    return this.runner.run(
      { userId: null, organizationIds: [organizationId] },
      async (q) => {
        const { rows } = await q.query<SubscriptionRow>(
          `SELECT
             s.id                  AS subscription_id,
             s.provider_id,
             s.plan_id,
             s.status,
             s.current_period_end,
             p.included_capabilities
           FROM integration_subscriptions s
           JOIN integration_plans p ON p.id = s.plan_id
           WHERE s.organization_id = $1
             AND s.status = 'active'
             AND (s.current_period_end IS NULL OR s.current_period_end > now())`,
          [organizationId],
        );
        return rows;
      },
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SÉLECTION DES ROUTES — déléguée à resolve_integration_route()
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Sélectionne les routes via la fonction SQL `resolve_integration_route`.
   *
   * ⚠️ **Remplace l'ancienne méthode `loadRoutes`** — la fonction SQL
   *    gère déjà : scope (org / pays / plateforme), tri par priorité,
   *    filtre par provider souscrit (user mode), filtre breaker ouvert,
   *    filtre mode/sandbox. Plus besoin de dupliquer cette logique en
   *    TS.
   *
   * ⚠️ **Retourne TOUTES les routes retournées par la fonction** —
   *    y compris les routes `access_confirmed=false` (le caller doit
   *    les filtrer pour produire un attempt `skipped`). La fonction
   *    SQL ne filtre QUE sur `access_confirmed` indirectement (via
   *    `integration_capability_guard` : `mode='live'` exige
   *    `access_confirmed=true`). Une connexion `access_confirmed=false`
   *    avec `mode<>'live'` (ex. sandbox) peut donc apparaître si
   *    `p_allow_sandbox=true`.
   *
   * ⚠️ **`p_allow_sandbox` = false** — comportement par défaut, on ne
   *    tente JAMAIS une connexion sandbox en prod. Si nécessaire, une
   *    future itération pourra exposer ce flag via `ExecuteInput`.
   *
   * @param input       Input du `execute()`
   * @param providerIds UUIDs des providers souscrits (user mode)
   *                    OU `null` (system mode → toutes les routes)
   * @returns Lignes brutes de `resolve_integration_route()`
   * @internal
   */
  private async resolveRoutes(
    input: ExecuteInput,
    providerIds: readonly string[] | null,
  ): Promise<ResolvedRouteRow[]> {
    return this.runner.run(
      { userId: null, organizationIds: [input.organizationId] },
      async (q) => {
        const { rows } = await q.query<ResolvedRouteRow>(
          `SELECT * FROM resolve_integration_route($1, $2, $3, $4)`,
          [
            input.organizationId,
            input.capability,
            false, // p_allow_sandbox
            providerIds,
          ],
        );
        return rows;
      },
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // EXÉCUTION D'UNE ROUTE (avec retries)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Exécute une route avec retries bornés et timeout.
   *
   * ⚠️ **Logique identique dans les deux modes** (user et system) — seule
   *    la sélection des routes (et donc les `route` passées ici) diffère.
   *
   * ⚠️ **Délègue la mise à jour du circuit breaker** à
   *    `record_integration_result()` — plus de SQL health dupliqué
   *    côté TS. Un seul appel par issue finale (succès OU échec),
   *    jamais par retry.
   *
   * ⚠️ **Probe mode** — `route.is_probe=true` (breaker open avec
   *    cooldown écoulé OU half_open). Aucun comportement spécial côté
   *    TS : `record_integration_result()` gère la transition (closed
   *    au succès, réouverture avec nouveau cooldown à l'échec).
   *
   * @param adapter    Adaptateur à appeler
   * @param context    Contexte d'intégration
   * @param payload    Payload métier
   * @param route      Ligne de route (détails complets)
   * @param routeStep  Index dans la chaîne (1-based, pour le log)
   * @internal
   */
  private async executeRoute(
    adapter: IntegrationAdapter,
    context: IntegrationContext,
    payload: Readonly<Record<string, unknown>>,
    route: ResolvedRouteRow,
    routeStep: number,
  ): Promise<{
    status: IntegrationStatus;
    providerReference?: string;
    error?: IntegrationError;
    durationMs: number;
    attempts: number;
  }> {
    const timeoutMs = route.timeout_ms ?? 10_000;
    const maxRetries = route.max_retries ?? 3;

    const startedAt = Date.now();
    let lastError: IntegrationError | undefined;

    // ── Retries (0 à maxRetries inclus) ──────────────────────────────
    const totalAttempts = maxRetries + 1;
    for (let attempt = 1; attempt <= totalAttempts; attempt++) {
      const attemptStart = Date.now();

      try {
        const result = await this.withTimeout(
          (signal) => adapter.collect({ payload, context, signal }),
          timeoutMs,
        );

        const durationMs = Date.now() - attemptStart;

        const exchangeLog = this.logExchange({
          connectionId: context.connection.id,
          direction: 'outbound',
          operation: 'collect',
          correlationId: context.correlationId,
          relatedObject: context.relatedObject,
          requestMeta: {
            capability: context.capability,
            attempt,
            route_step: routeStep,
            provider: adapter.providerCode,
          },
          responseMeta: {
            status: result.status,
            provider_reference: result.providerReference,
            ...(result.metadata ?? {}),
          },
          httpStatus: result.error?.httpStatus ?? null,
          errorCode: result.error?.code ?? null,
          durationMs,
          capabilityCode: route.capability_code ?? context.capability,
          routeStep,
          attemptNo: attempt,
          fallbackReason: null,
        });

        // Succès confirmé / pending
        if (result.status === 'confirmed' || result.status === 'pending') {
          await Promise.all([
            exchangeLog,
            this.recordHealthResult(route.capability_id!, true, null),
          ]);
          return {
            status: result.status,
            providerReference: result.providerReference,
            durationMs: Date.now() - startedAt,
            attempts: attempt,
          };
        }

        // Échec (failed ou rejected)
        lastError = result.error;
        if (result.status === 'rejected') {
          // Échec définitif → pas de retry
          await Promise.all([
            exchangeLog,
            this.recordHealthResult(
              route.capability_id!,
              false,
              result.error?.code ?? 'rejected',
            ),
          ]);
          return {
            status: 'rejected',
            error: lastError,
            durationMs: Date.now() - startedAt,
            attempts: attempt,
          };
        }
        // failed → retry
        await exchangeLog;
      } catch (err: unknown) {
        const durationMs = Date.now() - attemptStart;

        const errorCode =
          err instanceof IntegrationTimeoutError
            ? 'timeout'
            : err instanceof IntegrationAccessNotConfirmedError
              ? 'access_not_confirmed'
              : 'network_error';

        await this.logExchange({
          connectionId: context.connection.id,
          direction: 'outbound',
          operation: 'collect',
          correlationId: context.correlationId,
          relatedObject: context.relatedObject,
          requestMeta: {
            capability: context.capability,
            attempt,
            route_step: routeStep,
            provider: adapter.providerCode,
          },
          responseMeta: { error: (err as Error).message },
          httpStatus: null,
          errorCode,
          durationMs,
          capabilityCode: route.capability_code ?? context.capability,
          routeStep,
          attemptNo: attempt,
          fallbackReason: null,
        });

        lastError = {
          code: errorCode,
          message: (err as Error).message,
        };
      }

      // Backoff exponentiel (sauf dernier attempt)
      if (attempt < totalAttempts) {
        const backoffMs = Math.min(200 * Math.pow(2, attempt - 1), 5_000);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    // ── Toutes les tentatives ont échoué ─────────────────────────────
    await this.recordHealthResult(
      route.capability_id!,
      false,
      lastError?.code ?? 'unknown',
    );

    return {
      status: 'failed',
      error: lastError ?? {
        code: 'unknown',
        message: 'All retry attempts failed',
      },
      durationMs: Date.now() - startedAt,
      attempts: totalAttempts,
    };
  }

  /**
   * Enveloppe un appel dans un timeout via `AbortSignal` + `Promise.race`.
   *
   * @internal
   */
  private async withTimeout<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await Promise.race([
        fn(controller.signal),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new IntegrationTimeoutError('unknown', timeoutMs)),
            timeoutMs,
          ),
        ),
      ]);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HEALTH — déléguée à record_integration_result()
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enregistre le résultat d'une tentative dans `integration_health` via
   * la fonction SQL `record_integration_result()`.
   *
   * ⚠️ **Remplace `updateHealthOnSuccess` + `updateHealthOnFailure`** —
   *    la fonction SQL gère :
   *      - reset à `state='closed'` au succès (même si half_open avant) ;
   *      - increment `consecutive_failures` à l'échec ;
   *      - passage à `state='open'` si seuil atteint (lit
   *        `breaker_threshold` et `breaker_cooldown_seconds` sur
   *        `integration_capabilities`) ;
   *      - calcul de `next_probe_at` (`now() + cooldown`) à l'ouverture ;
   *      - transition half_open → probe automatique.
   *
   * ⚠️ **Un seul appel par issue finale** (succès OU échec total des
   *    retries) — jamais par retry intermédiaire. C'est le contrat de
   *    `record_integration_result()` : la fonction transitionne l'état
   *    UNE fois par tentative complète.
   *
   * ⚠️ **Best-effort** — un échec d'UPDATE est logué en WARN mais ne
   *    bloque pas l'exécution (l'effet métier a déjà eu lieu côté
   *    distant ; le health sera rattrapé au prochain attempt).
   *
   * @param capabilityId UUID de `integration_capabilities.id`
   * @param success      `true` au succès, `false` à l'échec
   * @param errorCode    Code d'erreur (nullable au succès)
   * @internal
   */
  private async recordHealthResult(
    capabilityId: string,
    success: boolean,
    errorCode: string | null,
  ): Promise<void> {
    try {
      await this.runner.run(
        { userId: null, organizationIds: [] },
        async (q) => {
          await q.query(`SELECT record_integration_result($1, $2, $3)`, [
            capabilityId,
            success,
            errorCode,
          ]);
        },
      );
    } catch (err) {
      this.logger.warn(
        `Health update échoué (capability=${capabilityId}) : ` +
          `${(err as Error).message}`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // EXCHANGE LOGGING (best-effort)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne `integration_exchanges` (append-only).
   *
   * Best-effort : un échec d'INSERT est logué mais ne bloque pas
   * l'exécution (l'effet métier a déjà eu lieu côté distant).
   *
   * ⚠️ **Actif dans les deux modes** (user et system) — un exchange
   *    système doit aussi être auditable. Les `correlationId` permettent
   *    de tracer les appels cron ↔ tentatives.
   *
   * @internal
   */
  private async logExchange(input: {
    connectionId: string | null;
    direction: 'outbound' | 'inbound';
    operation: string;
    correlationId: string;
    relatedObject?: { type: string; id: string };
    requestMeta: Record<string, unknown>;
    responseMeta: Record<string, unknown>;
    httpStatus: number | null;
    errorCode: string | null;
    durationMs: number;
    capabilityCode: string;
    routeStep: number;
    attemptNo: number;
    fallbackReason: string | null;
  }): Promise<void> {
    if (input.connectionId === null) {
      // Fallback step — pas de connection associée, on skip l'INSERT
      return;
    }

    try {
      await this.runner.run(
        { userId: null, organizationIds: [] },
        async (q) => {
          await q.query(
            `INSERT INTO integration_exchanges
               (connection_id, direction, operation, correlation_id,
                related_object_type, related_object_id,
                request_meta, response_meta, http_status, error_code,
                duration_ms, capability_code, route_step, attempt_no,
                fallback_reason)
             VALUES
               ($1, $2::exchange_direction, $3, $4,
                $5, $6,
                $7::jsonb, $8::jsonb, $9, $10,
                $11, $12, $13, $14,
                $15)`,
            [
              input.connectionId,
              input.direction,
              input.operation,
              input.correlationId,
              input.relatedObject?.type ?? null,
              input.relatedObject?.id ?? null,
              JSON.stringify(input.requestMeta),
              JSON.stringify(input.responseMeta),
              input.httpStatus,
              input.errorCode,
              input.durationMs,
              input.capabilityCode,
              input.routeStep,
              input.attemptNo,
              input.fallbackReason,
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Exchange log échoué (correlation=${input.correlationId}) : ` +
          `${(err as Error).message}`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RESOLUTION D'ADAPTATEUR
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Trouve l'adaptateur enregistré pour un `(providerCode, capability)`.
   *
   * Vérifie que l'adaptateur déclare la capacité en mode non `disabled`.
   *
   * @internal
   */
  private resolveAdapter(
    providerCode: string,
    capability: string,
  ): IntegrationAdapter | null {
    for (const adapter of this.adapters) {
      if (adapter.providerCode !== providerCode) continue;
      const cap = adapter.capabilities.find((c) => c.code === capability);
      if (!cap) continue;
      if (cap.mode === 'disabled') continue;
      return adapter;
    }
    return null;
  }
}

/**
 * Normalise un `ExecuteResult` en forme stable pour les callers.
 *
 * ⚠️ **Mapping `outcome`** — le `outcome` BRUT est conservé (jamais
 *    transformé). C'est le caller qui décide comment le traduire en
 *    sémantique métier. Pour messaging (email + SMS), la traduction
 *    usuelle est :
 *      - `confirmed` → `sent` ;
 *      - `pending`   → `sent` (provider a accepté, delivery report
 *        arrive plus tard par webhook) ;
 *      - `failed`    → `rejected` si `error.code === 'provider_rejected'`
 *        sinon `failed` ;
 *      - `fallback`  → `failed`.
 *
 * ⚠️ **Détection du rejet provider** — un `outcome: 'failed'` avec un
 *    dernier attempt `status === 'rejected'` signifie que le provider
 *    a explicitement refusé le payload (4xx — email invalide, numéro
 *    hors zone, domaine non vérifié). On expose `code:
 *    'provider_rejected'` pour que le caller puisse mapper en `rejected`
 *    plutôt qu'en `failed`. Sinon (network, 5xx, timeout) →
 *    `code: 'provider_error'`.
 *
 * ⚠️ **`providerReference` conservé** — c'est l'ID fourni par le
 *    provider pour matcher un webhook delivery plus tard. À persister
 *    côté caller (voir JSDoc `MappedExecuteResult.providerReference`).
 *
 * ⚠️ **Pas d'exception** — la fonction est pure, aucun throw.
 *
 * @param execResult Résultat brut du `RouteExecutor.execute()`.
 * @returns Forme normalisée stable.
 *
 * @example Utilisation côté gateway
 *   ```typescript
 *   const execResult = await this.routeExecutor.execute({ ... });
 *   const normalized = mapExecuteResult(execResult);
 *
 *   let status: 'sent' | 'rejected' | 'failed';
 *   if (normalized.outcome === 'confirmed' || normalized.outcome === 'pending') {
 *     status = 'sent';
 *   } else if (normalized.error?.code === 'provider_rejected') {
 *     status = 'rejected';
 *   } else {
 *     status = 'failed';
 *   }
 *   ```
 */
export function mapExecuteResult(
  execResult: ExecuteResult,
): MappedExecuteResult {
  const lastAttempt = execResult.attempts[execResult.attempts.length - 1];
  const providerCode = lastAttempt?.providerCode;

  // ── Cas 1 — Succès confirmé ou pending ──────────────────────────
  if (execResult.outcome === 'confirmed' || execResult.outcome === 'pending') {
    return {
      outcome: execResult.outcome,
      providerReference: execResult.providerReference,
      providerCode,
      correlationId: execResult.correlationId,
    };
  }

  // ── Cas 2 — Fallback appliqué (tous les providers ont échoué) ───
  if (execResult.outcome === 'fallback') {
    return {
      outcome: 'fallback',
      providerCode,
      error: {
        code: 'all_providers_failed',
        message: execResult.fallback?.reason ?? 'Aucun provider n’a accepté',
      },
      correlationId: execResult.correlationId,
      fallback: execResult.fallback,
    };
  }

  // ── Cas 3 — Failed (network, 5xx, timeout, OU provider a rejeté 4xx)
  //
  // ⚠️ On distingue les deux cas via `lastAttempt.status` :
  //    - `'rejected'` → provider a EXPLICITEMENT refusé le payload
  //      (4xx côté provider : email bounce, numéro invalide, etc.) ;
  //    - `'failed'`   → erreur réseau / 5xx / timeout.
  //    Le caller peut ainsi mapper `provider_rejected` → `rejected`
  //    (pas de retry utile) vs `provider_error` → `failed` (retry
  //    possible côté caller).
  const wasRejected = lastAttempt?.status === 'rejected';

  return {
    outcome: 'failed',
    providerCode,
    error: {
      code: wasRejected ? 'provider_rejected' : 'provider_error',
      message:
        lastAttempt?.error ??
        execResult.reason ??
        'Erreur provider (réseau ou 5xx)',
    },
    correlationId: execResult.correlationId,
    reason: execResult.reason,
  };
}
