/**
 * Rôle : Expose une config typée aux modules via ConfigService. Regroupe
 * les valeurs sous des namespaces (database, web, observe, session, cors,
 * redis, supabase, storage, fastapi, llm, oauth, observability, i18n, http).
 *
 * Dépend de : apps/api/src/config/env.ts
 *
 * À respecter :
 *   - Injecter ConfigService au lieu de process.env direct.
 *   - Aucune valeur par défaut en dur — tout vient de env.
 *   - Les valeurs numériques du namespace `storage` sont validées par Zod.
 *   - Le namespace `oauth` expose un objet par provider supporté ; un
 *     provider sans `clientId` est **désactivé** (l'endpoint
 *     `/v1/auth/oauth/:provider` renvoie 404).
 *   - Les secrets (`session.secret`, `oauth.stateSecret`,
 *     `oauth.providers.*.clientSecret`, `oauth.providers.apple.privateKey`,
 *     `fastapi.hmacSecret`, `supabase.serviceRoleKey`,
 *     `observe.appSecret`) ne doivent JAMAIS être loggés ni exposés côté
 *     client.
 *
 * Providers OAuth supportés (alignés avec la whitelist DB de
 * `user_identity_providers_provider_check`, migration 0002) :
 *   - `google`   — OIDC standard.
 *   - `facebook` — OAuth 2.0 (Graph API Meta), PAS OIDC.
 *   - `apple`    — OIDC particulier (client_secret JWT signé à la volée).
 *
 * Ajouter un provider exige :
 *   1. Une migration SQL pour étendre la CHECK DB (`0002_identity.sql`).
 *   2. Un bloc `providers.<new>` dans ce fichier.
 *   3. Un `<NEW>_CLIENT_ID` / `<NEW>_CLIENT_SECRET` / `<NEW>_REDIRECT_URI`
 *      dans `env.ts` + les `.refine()` associés.
 *   4. Un provider adapter dans `features/auth/oauth/providers/`.
 */

import { env } from './env';

/**
 * Configuration typée de l'application.
 * Structure en namespaces pour éviter les `process.env` dispersés et
 * permettre l'injection via `ConfigService`.
 */
export function configuration() {
  return {
    // ══════════════════════════════════════════════════════════════════════
    // DATABASE
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace base de données. */
    database: {
      /** URL du pooler (runtime, rôle guc_api). */
      url: env.DATABASE_URL,
      /** URL directe (migrations, rôle postgres). Non utilisée par l'API runtime. */
      directUrl: env.DATABASE_URL_DIRECT,
    },

    // ══════════════════════════════════════════════════════════════════════
    // WEB (frontend Next.js)
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace URLs publiques côté frontend. */
    web: {
      /**
       * URL publique du frontend Next.js, **sans slash final**.
       *
       * Utilisée pour construire les liens envoyés aux utilisateurs
       * (invitations, notifications, redirections). Voir `WEB_PUBLIC_URL`
       * dans `env.ts` pour la validation et les valeurs typiques.
       *
       * Exemple d'utilisation :
       * ```typescript
       * const previewUrl = `${config.get('web.publicUrl')}/invitations/${token}`;
       * ```
       */
      publicUrl: env.WEB_PUBLIC_URL,
    },

    // ══════════════════════════════════════════════════════════════════════
    // OBSERVABILITÉ (@nestjs/observe)
    // ══════════════════════════════════════════════════════════════════════

    observe: {
      /** Clé publique d'application (comparable à un `client_id` OAuth). */
      appKey: env.OBSERVE_APP_KEY,
      /** Secret d'application (signe les payloads envoyés au collecteur). */
      appSecret: env.OBSERVE_APP_SECRET,
      /** Identifiant du service dans le dashboard Observe (`guc-api`). */
      serviceId: env.OBSERVE_SERVICE_ID,
    },

    // ══════════════════════════════════════════════════════════════════════
    // SESSION & COOKIE
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace session/cookies. */
    session: {
      /** Secret de signature HMAC des jetons de session (`guc_<random>_<hmac>`). */
      secret: env.SESSION_SECRET,

      /** Nom du cookie httpOnly (`guc_session` par défaut). */
      cookieName: env.SESSION_COOKIE_NAME,

      /**
       * Flag `Secure` du cookie de session (HTTPS uniquement).
       *
       * Lu par `AuthController` et transmis à `res.cookie(…, { secure })`.
       * `true` en production, `false` en dev local HTTP.
       */
      cookieSecure: env.SESSION_COOKIE_SECURE,

      /**
       * Durée de vie absolue de la session (secondes).
       *
       * Utilisée pour :
       *   - `LoginUseCase` / `MfaChallengeUseCase` → `ttlSeconds`
       *   - `SessionsService.createForUser()` → `expiresAt`
       *   - `AuthController` → `maxAge` du cookie (× 1000 en ms)
       */
      ttlSeconds: env.SESSION_TTL_SECONDS,
    },

    // ── MFA (second facteur — flux login 2 étapes) ─────────────────────
    mfa: {
      /**
       * Mode strict du fingerprint MFA. Voir `env.ts` → `MFA_STRICT_FINGERPRINT`
       * pour la sémantique complète.
       *
       * - `false` (défaut) → warn only sur changement IP/UA.
       * - `true` → rejet 401 `auth.mfa_challenge_fingerprint_mismatch` sur
       *   changement d'UA entre l'étape 1 et l'étape 2.
       */
      strictFingerprint: env.MFA_STRICT_FINGERPRINT,
    },

    // ══════════════════════════════════════════════════════════════════════
    // CORS
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace CORS. */
    cors: {
      origins: env.CORS_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    },

    // ══════════════════════════════════════════════════════════════════════
    // REDIS (BullMQ)
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace Redis (BullMQ). */
    redis: {
      url: env.REDIS_URL,
    },

    // ══════════════════════════════════════════════════════════════════════
    // SUPABASE (client service_role + Storage)
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace Supabase (client service_role). */
    supabase: {
      url: env.SUPABASE_URL,
      serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    },

    // ══════════════════════════════════════════════════════════════════════
    // STORAGE (bucket privé guc-documents)
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace stockage des pièces justificatives. */
    storage: {
      /** TTL par défaut des URLs signées, en secondes. */
      defaultSignedUrlTtlSeconds: env.STORAGE_SIGNED_URL_DEFAULT_TTL_SECONDS,
      /** TTL maximum autorisé des URLs signées, en secondes. */
      maxSignedUrlTtlSeconds: env.STORAGE_SIGNED_URL_MAX_TTL_SECONDS,
    },

    // ══════════════════════════════════════════════════════════════════════
    // SERVICES FASTAPI (4 microservices Python)
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace services FastAPI. */
    fastapi: {
      taxEngine: env.TAX_ENGINE_URL,
      documentIntelligence: env.DOCUMENT_INTELLIGENCE_URL,
      reconciliation: env.RECONCILIATION_URL,
      pdfRenderer: env.PDF_RENDERER_URL,
      hmacSecret: env.SERVICE_HMAC_SECRET,
    },

    // ══════════════════════════════════════════════════════════════════════
    // LLM (assistant IA marketplace)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Namespace LLM — consommé par `LlmService` (provider OpenAI-compatible
     * ou mock). Voir `apps/api/src/common/llm/`.
     *
     * ⚠️ `enabled=false` → tous les appels sont routés vers le provider
     *    mock (déterministe, aucun token consommé). Utile en dev/test.
     */
    llm: {
      enabled: env.MARKETPLACE_AI_ENABLED,
      provider: env.LLM_PROVIDER,
      baseUrl: env.LLM_BASE_URL,
      apiKey: env.LLM_API_KEY,
      model: env.LLM_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS,
      maxRetries: env.LLM_MAX_RETRIES,
      temperature: env.LLM_TEMPERATURE,
      maxTokens: env.LLM_MAX_TOKENS,
    },

    // ══════════════════════════════════════════════════════════════════════
    // OAUTH 2.0 (Google, Facebook, Apple)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Namespace OAuth 2.0 — un objet par provider supporté. Un provider
     * dont `clientId` est `undefined` est **désactivé** (l'endpoint
     * `/v1/auth/oauth/:provider` renvoie 404).
     *
     * ⚠️ **Whitelist DB** — `user_identity_providers_provider_check`
     *    (migration 0002) n'accepte que `'google'`, `'facebook'`,
     *    `'apple'`. Ajouter un provider ici sans migration SQL produit
     *    un 500 SQLSTATE 23514 au premier INSERT.
     *
     * ⚠️ **Flag global** — `enabled=false` → tous les endpoints OAuth
     *    renvoient **503 `oauth.disabled`**, INDÉPENDAMMENT de la config
     *    des providers. Un provider configuré mais flag global `false`
     *    n'est jamais atteint.
     *
     * ⚠️ **State CSRF** — `stateSecret` signe le state (HMAC-SHA256),
     *    `stateTtlSeconds` contrôle la fenêtre de consommation Redis
     *    (usage unique).
     *
     * ⚠️ **URLs de callback** — chaque `<provider>.redirectUri` DOIT
     *    correspondre EXACTEMENT à l'URL autorisée côté provider (console
     *    Google/Meta/Apple). Un mismatch cause un 400
     *    `redirect_uri_mismatch` (Google) / `URL Blocked` (Facebook) /
     *    `invalid_request` (Apple) côté provider — l'utilisateur voit une
     *    page d'erreur opaque.
     *
     * ⚠️ **Scopes** — déclarés en `as const` pour conserver le type
     *    littéral (utile pour l'autocomplétion côté providers). Ajouter
     *    un scope exige une revue de sécurité (données supplémentaires
     *    exposées par le provider).
     */
    oauth: {
      /** Flag global — `false` → tous les endpoints OAuth renvoient 503. */
      enabled: env.OAUTH_ENABLED,

      /**
       * Secret HMAC-SHA256 pour signer le `state` CSRF.
       * ⚠️ SECRET — consommé par `OAuthService` au authorize ET au callback.
       *    Ne jamais logguer, ne jamais exposer côté client.
       */
      stateSecret: env.OAUTH_STATE_SECRET,

      /** TTL du state en Redis (secondes) — consommé une seule fois. */
      stateTtlSeconds: env.OAUTH_STATE_TTL_SECONDS,

      /**
       * URL de redirection **après login OAuth réussi** (frontend Next.js).
       * Par défaut : `<web.publicUrl>/auth/callback`.
       *
       * ⚠️ Distinct des `<provider>.redirectUri` qui pointent vers
       *    `/v1/auth/oauth/:provider/callback` (backend, reçoit le
       *    `code`).
       */
      successRedirectUri:
        env.OAUTH_SUCCESS_REDIRECT_URI ??
        `${env.WEB_PUBLIC_URL}/api/auth/callback`,

      /**
       * Configuration par provider — un objet immuable par provider
       * supporté. Tous les champs sont présents ; `clientId === undefined`
       * signale un provider désactivé (l'`OAuthController` renvoie 404
       * avant même de tenter un appel).
       */
      providers: {
        // ────────────────────────────────────────────────────────────────
        // GOOGLE (OIDC standard)
        // ────────────────────────────────────────────────────────────────
        /**
         * Google OAuth 2.0 / OpenID Connect.
         *
         * - `scopes: ['openid', 'email', 'profile']` — Google retourne
         *   l'`email` vérifié (`email_verified: true`) dans l'ID token.
         * - `redirectUri` par défaut :
         *   `<API_PUBLIC_URL>/v1/auth/oauth/google/callback`.
         *
         * ⚠️ **Claim `email_verified`** — présent dans l'ID token,
         *    booléen strict. `false` = email non vérifié (rare, mais
         *    possible pour les comptes Google Workspace fraîchement
         *    créés) → l'adapter DOIT refuser ou déclencher un flow de
         *    vérification séparé.
         */
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          redirectUri:
            env.GOOGLE_REDIRECT_URI ??
            `${env.API_PUBLIC_URL}/v1/auth/oauth/google/callback`,
          scopes: ['openid', 'email', 'profile'] as const,
          authorizeEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
          tokenEndpoint: 'https://oauth2.googleapis.com/token',
          userinfoEndpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
        },

        // ────────────────────────────────────────────────────────────────
        // FACEBOOK (OAuth 2.0 via Graph API Meta — PAS OIDC)
        // ────────────────────────────────────────────────────────────────
        /**
         * Facebook Login (Meta Graph API).
         *
         * ⚠️ **PAS OIDC** — Facebook utilise OAuth 2.0 + Graph API, pas
         *    un ID token JWT OIDC. L'endpoint `/me` retourne un JSON
         *    spécifique (id, name, email?, picture?).
         *
         * ⚠️ **Email conditionnel** — l'email n'est retourné QUE si :
         *    - l'utilisateur a un email vérifié sur Facebook,
         *    - ET a accordé la permission `email` lors du consentement.
         *    Sinon, la réponse `/me` ne contient PAS le champ `email`
         *    (absent, pas `null`). L'adapter DOIT gérer ce cas (refus de
         *    créer un compte sans email, ou flow de complétion manuelle).
         *
         * ⚠️ **Pas de `email_verified`** — Facebook ne fournit PAS de
         *    claim de vérification. Politique implicite : si Facebook
         *    retourne un email, il est vérifié (Meta ne permet pas aux
         *    utilisateurs d'enregistrer un email non vérifié). Ne PAS
         *    exposer un `email_verified: false` côté API — l'absence
         *    d'email est déjà la seule ambiguïté.
         *
         * ⚠️ **Picture imbriquée** — le champ `picture` de `/me` est un
         *    objet `{ data: { url, width, height, is_silhouette } }`, PAS
         *    une URL directe. L'adapter extrait `picture.data.url` et
         *    ignore `is_silhouette=true` (avatar par défaut = pas
         *    d'avatar réel → `avatarUrl: null` en base).
         *
         * - `scopes: ['email', 'public_profile']` — `public_profile` est
         *   implicite (toujours accordé), `email` doit être demandé. Les
         *   deux sont des scopes **non-sensibles** (aucune App Review
         *   Meta requise).
         * - `userinfoEndpoint` + `userinfoFields` — l'adapter doit
         *   appeler `/me?fields=id,name,email,picture` pour obtenir les
         *   champs utiles (sans `fields`, `/me` retourne seulement
         *   `id` + `name`).
         * - `redirectUri` par défaut :
         *   `<API_PUBLIC_URL>/v1/auth/oauth/facebook/callback`.
         * - Version Graph API : `v22.0` (stable 2025-2026, dépréciée
         *   par Meta ~2027). ⚠️ **Vérifier la version en vigueur**
         *   avant mise en production — utiliser une version dépréciée
         *   produit un 400 `Unsupported get request` côté Facebook.
         */
        facebook: {
          clientId: env.FACEBOOK_CLIENT_ID,
          clientSecret: env.FACEBOOK_CLIENT_SECRET,
          redirectUri:
            env.FACEBOOK_REDIRECT_URI ??
            `${env.API_PUBLIC_URL}/v1/auth/oauth/facebook/callback`,
          scopes: ['email', 'public_profile'] as const,
          authorizeEndpoint: 'https://www.facebook.com/v22.0/dialog/oauth',
          tokenEndpoint: 'https://graph.facebook.com/v22.0/oauth/access_token',
          userinfoEndpoint: 'https://graph.facebook.com/v22.0/me',
          /**
           * Champs explicites pour `/me` — sans `fields`, Facebook
           * retourne uniquement `id` + `name` (pas d'email, pas d'avatar).
           * L'adapter construit `?fields=<jointure>` automatiquement.
           *
           * `picture` (sans `.type()`) retourne l'avatar par défaut
           * 50×50. Pour un avatar de meilleure qualité, utiliser
           * `picture.type(large)` (200×200) — mais la clé du champ
           * contient alors des caractères à encoder. Choix V1 :
           * `picture` simple, l'UI peut re-fetcher à une autre taille.
           */
          userinfoFields: ['id', 'name', 'email', 'picture'] as const,
        },

        // ────────────────────────────────────────────────────────────────
        // APPLE (Sign in with Apple — OIDC particulier)
        // ────────────────────────────────────────────────────────────────
        /**
         * Sign in with Apple (OIDC).
         *
         * ⚠️ **Pas de `clientSecret` statique** — Apple exige un JWT
         *    signé avec la clé privée Apple (`privateKey`), généré à la
         *    volée pour chaque échange de token (TTL max 6 mois). Le
         *    triplet `(teamId, keyId, privateKey)` sert à construire ce
         *    JWT — les trois sont requis ensemble (`.refine()` dans
         *    `env.ts`).
         *
         * ⚠️ **Email relais** — Apple fournit un email
         *    `@privaterelay.appleid.com` si l'utilisateur choisit « Hide
         *    My Email ». Cet email fonctionne pour l'envoi (redirection
         *    Apple) mais peut être révoqué par l'utilisateur. Ne PAS le
         *    traiter comme un email « vérifié » sans nuance.
         *
         * ⚠️ **Nom une seule fois** — le champ `name` (prénom + nom) est
         *    retourné UNIQUEMENT au premier login (premier consentement).
         *    Les logins suivants ne contiennent plus `name` (Apple ne le
         *    re-fournit pas). L'adapter DOIT persister `name` au premier
         *    login, sinon il est définitivement perdu.
         *
         * - `scopes: ['openid', 'email', 'name']` — `email` peut être
         *   l'email réel OU un email relais. `name` est optionnel
         *   (l'utilisateur peut le masquer).
         * - `redirectUri` par défaut :
         *   `<API_PUBLIC_URL>/v1/auth/oauth/apple/callback`.
         */
        apple: {
          clientId: env.APPLE_CLIENT_ID,
          teamId: env.APPLE_TEAM_ID,
          keyId: env.APPLE_KEY_ID,
          privateKey: env.APPLE_PRIVATE_KEY,
          redirectUri:
            env.APPLE_REDIRECT_URI ??
            `${env.API_PUBLIC_URL}/v1/auth/oauth/apple/callback`,
          scopes: ['openid', 'email', 'name'] as const,
          authorizeEndpoint: 'https://appleid.apple.com/auth/authorize',
          tokenEndpoint: 'https://appleid.apple.com/auth/token',
        },
      },
    },

    // ══════════════════════════════════════════════════════════════════════
    // EMAIL TRANSACTIONNEL (SendGrid pris en charge,
    // Resend/Mailgun indisponibles)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Namespace email transactionnel — envoi système (OTP, factures,
     * notifications, relances) ET envoi user-mode (org → client, via
     * `RouteExecutor` avec souscription).
     *
     * ⚠️ **Un seul flag global** — `enabled=false` → tous les
     *    envois d'emails sont refusés (les use-cases `SendEmailUseCase`
     *    court-circuitent). Un provider configuré mais flag `false`
     *    n'est jamais atteint.
     *
     * Les secrets, paramètres et clés de vérification spécifiques à un
     * provider sont stockés dans Supabase Vault; la connexion d'intégration
     * contient uniquement sa référence opaque.
     */
    email: {
      /** Flag global — `false` → aucun envoi possible. */
      enabled: env.EMAIL_ENABLED,

      /**
       * Chemin relatif du webhook entrant (à concaténer avec
       * `http.publicUrl` pour obtenir l'URL complète). Utilisé
       * dans la doc OpenAPI et le dashboard admin.
       *
       * ⚠️ **Ce chemin DOIT être configuré dans le dashboard
       *    SendGrid** (Settings → Mail Settings → Event Webhook →
       *    `POST URL`).
       */
      webhookPath: '/v1/webhooks/email/:provider' as const,
    },

    // ══════════════════════════════════════════════════════════════════════
    // SMS TRANSACTIONNEL (Africa's Talking V1, Twilio V1, Orange SMS V2)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Namespace SMS transactionnel — envoi système (OTP, notifications)
     * ET envoi user-mode (org → client, via `RouteExecutor` avec
     * souscription au provider SMS).
     *
     * ⚠️ **Un seul flag global** — `enabled=false` → tous les envois
     *    SMS sont refusés (les use-cases `SendSmsUseCase` court-circuitent).
     *
     * Les credentials provider, identifiants d'expéditeur et secrets de
     * signature webhook sont conservés dans Vault et référencés par la
     * connexion d'intégration.
     */
    sms: {
      /** Flag global — `false` → aucun envoi SMS possible. */
      enabled: env.SMS_ENABLED,

      /**
       * Code pays par défaut pour normaliser les numéros locaux.
       * Utilisé par `GucSmsPayload` si le caller passe un numéro national.
       */
      defaultCountry: env.SMS_DEFAULT_COUNTRY,

      /**
       * Chemin relatif du webhook entrant. À concaténer avec
       * `http.publicUrl` pour l'URL complète. Doit être configuré dans
       * le dashboard du provider (AT : "Callback URL", Twilio :
       * "Status Callback URL").
       */
      webhookPath: '/v1/webhooks/sms/:provider' as const,
    },

    // ══════════════════════════════════════════════════════════════════════
    // OBSERVABILITÉ + RUNTIME
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace observabilité + runtime. */
    observability: {
      /** Niveau de log applicatif (`LOG_LEVEL`). */
      logLevel: env.LOG_LEVEL,
      /**
       * Environnement d'exécution.
       * Consommé par `ProblemDetailsFilter` (stack traces), les workers
       * (polling) et les intercepteurs (verbosité).
       */
      nodeEnv: env.NODE_ENV,
      /** Hachage des IP dans les audit_events (voir env.PII_HASHING). */
      piiHashing: env.PII_HASHING,
      /** Bearer token protégeant /metrics (désactivé si absent). */
      metricsToken: env.METRICS_TOKEN,
    },

    // ══════════════════════════════════════════════════════════════════════
    // i18n (catalogues backend apps/api/messages/*.json)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Namespace i18n — catalogues de messages système de l'API
     * (`apps/api/messages/*.json`).
     *
     * ⚠️ Distinct de `message_templates` (DB, notifications métier) et de
     * `next-intl` (frontend). Voir `I18nService` pour la distinction.
     */
    i18n: {
      /**
       * Répertoire des catalogues (optionnel).
       * Si `undefined`, `I18nService` utilise sa chaîne de fallback
       * (`cwd/messages` puis `__dirname/../../../messages`).
       */
      messagesDir: env.API_MESSAGES_DIR,
    },

    // ══════════════════════════════════════════════════════════════════════
    // HTTP (serveur)
    // ══════════════════════════════════════════════════════════════════════

    /** Namespace HTTP. */
    http: {
      port: env.API_PORT,
      publicUrl: env.API_PUBLIC_URL,
    },

    /** Tunnel ngrok utilisé uniquement en développement local. */
    ngrok: {
      authtoken: env.NGROK_AUTHTOKEN,
      domain: env.NGROK_DOMAIN,
    },
  } as const;
}

/** Type de la configuration retournée (utile pour les injections typées). */
export type AppConfiguration = ReturnType<typeof configuration>;
