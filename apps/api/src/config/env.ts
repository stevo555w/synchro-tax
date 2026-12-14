/**
 * Rôle : Validation Zod exhaustive des variables d'environnement de l'API.
 * Charge explicitement `.env` AVANT la validation (le flag `--env-file`
 * de `nest start` n'est pas forwardé au process Node compilé).
 *
 * Dépend de :
 *   - dotenv (`config()` — chargement du fichier .env)
 *   - zod     (validation du schéma)
 *
 * Comportement de chargement de `.env` (3 chemins essayés dans l'ordre) :
 *   1. `DOTENV_CONFIG_PATH` (override explicite, Docker/production)
 *   2. `<cwd>/.env` (typique `pnpm --filter api dev` depuis `apps/api/`)
 *   3. `<__dirname>/../../.env` (compilé : `dist/config/env.js → apps/api/.env`)
 *
 * Gestion d'erreur :
 *   - Si un chemin existe → chargé silencieusement.
 *   - Si aucun chemin n'existe → log warning MAIS continue (les variables
 *     peuvent venir de `process.env` du shell, cas Docker/Railway).
 *   - Si le parse Zod échoue → `ZodError` formatée avec tous les champs
 *     manquants/invalides (fail-fast avant que Nest n'accepte du trafic).
 *
 * À respecter :
 *   - `DATABASE_URL` doit utiliser le rôle `guc_api`, jamais `postgres`.
 *   - `SESSION_SECRET` ≥ 32 caractères aléatoires — requis pour signer les
 *     sessions applicatives; il ne s'agit pas d'un credential provider Vault.
 *   - `SERVICE_HMAC_SECRET` partagé avec les 4 services FastAPI.
 *   - `OBSERVE_APP_SECRET` est un SECRET : ne jamais exposer côté client.
 *   - `OAUTH_STATE_SECRET` est un SECRET : ne jamais committer en clair.
 *   - `<PROVIDER>_CLIENT_SECRET` sont des SECRETS : ne jamais committer.
 *   - `APPLE_PRIVATE_KEY` est un SECRET (clé PEM Apple) : ne jamais committer.
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, sessions, user_identity_providers — OAuth)
 *   - `0011_row_level_security` (RLS sur user_identity_providers)
 *   - `0024_organization_marketplace` (v_public_organizations, v_public_catalog_items)
 */

import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

// ════════════════════════════════════════════════════════════════════════════
// CHARGEMENT DU FICHIER .env
// ════════════════════════════════════════════════════════════════════════════

/**
 * Résout et charge le fichier `.env` avant l'exécution du schéma Zod.
 *
 * Trois chemins essayés dans l'ordre (le premier existant gagne) :
 *   1. `DOTENV_CONFIG_PATH` (variable d'env explicite)
 *   2. `<cwd>/.env` (cas nominal : `pnpm dev:api` depuis `apps/api/`)
 *   3. `<__dirname>/../../.env` (cas compilé : `dist/config/env.js`)
 *
 * ⚠️ Aucun de ces chemins n'existant n'est PAS une erreur : en production
 * (Docker, Railway, Vercel), les variables viennent directement de
 * `process.env` injecté par la plateforme. On log un warning informatif
 * mais on continue.
 *
 * @returns Le chemin effectivement chargé, ou `null` si aucun trouvé
 */
function loadEnvironmentFile(): string | null {
  const candidates: string[] = [];

  // 1. Override explicite (utile en Docker : `ENV DOTENV_CONFIG_PATH=/app/.env`)
  const override = process.env.DOTENV_CONFIG_PATH;
  if (typeof override === 'string' && override.trim().length > 0) {
    candidates.push(resolve(override));
  }

  // 2. cwd/.env — cas nominal quand on lance depuis apps/api/
  candidates.push(resolve(process.cwd(), '.env'));

  // 3. __dirname/../../.env — cas compilé (dist/config/env.js)
  //    `__dirname` = apps/api/dist/config → ../../ = apps/api
  candidates.push(resolve(__dirname, '..', '..', '.env'));

  for (const path of candidates) {
    if (existsSync(path)) {
      // dotenv n'écrase jamais une variable déjà définie (bonne pratique :
      // un `DATABASE_URL` exporté dans le shell reste prioritaire).
      loadDotenv({ path });
      return path;
    }
  }

  // Aucun fichier trouvé — variables attendues depuis process.env.
  // eslint-disable-next-line no-console
  console.warn(
    '[env] Aucun fichier .env trouvé. Chemins essayés :\n' +
      candidates.map((c) => `  - ${c}`).join('\n') +
      '\nLes variables doivent être fournies par process.env (Docker/Railway/Vercel).',
  );
  return null;
}

/** Chemin effectivement chargé (utile pour les logs de démarrage). */
export const loadedEnvFile: string | null = loadEnvironmentFile();

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMA ZOD
// ════════════════════════════════════════════════════════════════════════════

/**
 * Schéma de validation des variables d'environnement.
 *
 * Chaque champ est validé avec :
 *   - `.string().url()` pour les URLs (URL parsing strict)
 *   - `.refine()` pour les règles métier (protocole, rôle DB)
 *   - `.coerce` pour les conversions string → number/boolean
 *   - `.default()` pour les valeurs par défaut non critiques
 */
const EnvSchema = z
  .object({
    // ══════════════════════════════════════════════════════════════════════
    // BASE DE DONNÉES
    // ══════════════════════════════════════════════════════════════════════

    /**
     * URL du pooler Supabase (port 6543, transaction mode).
     * DOIT utiliser le rôle applicatif `guc_api`, JAMAIS `postgres`.
     * Le rôle `postgres` est réservé à `DATABASE_URL_DIRECT` (migrations).
     */
    DATABASE_URL: z
      .url({ message: 'DATABASE_URL doit être une URL valide' })
      .refine(
        (url) =>
          url.startsWith('postgresql://') || url.startsWith('postgres://'),
        { message: 'DATABASE_URL doit utiliser le protocole postgresql://' },
      )
      .refine((url) => !/postgres:\/\/postgres:/.test(url), {
        message:
          'DATABASE_URL doit utiliser le rôle guc_api, pas postgres. ' +
          'Le rôle postgres est réservé à DATABASE_URL_DIRECT (migrations).',
      }),

    /**
     * URL de connexion directe (port 5432) pour les migrations et `psql`.
     * Utilise le rôle owner `postgres`. Non exposée à l'application runtime.
     */
    DATABASE_URL_DIRECT: z
      .url({ message: 'DATABASE_URL_DIRECT doit être une URL valide' })
      .refine(
        (url) =>
          url.startsWith('postgresql://') || url.startsWith('postgres://'),
        {
          message:
            'DATABASE_URL_DIRECT doit utiliser le protocole postgresql://',
        },
      ),

    // ══════════════════════════════════════════════════════════════════════
    // FRONTEND WEB (URLs publiques des liens envoyés aux utilisateurs)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * URL publique du **frontend web** (Next.js), sans slash final.
     *
     * Utilisée pour construire les liens envoyés aux utilisateurs :
     *   - `InviteMemberUseCase` → `previewUrl = <webPublicUrl>/invitations/<token>`
     *   - notifications (email, SMS) — futur
     *   - redirections OAuth — voir `oauth.successRedirectUri` (config)
     *
     * Valeurs typiques :
     *   - Développement local : `http://localhost:3000`
     *   - Staging          : `https://staging.guc.cm`
     *   - Production       : `https://guc.cm`
     *
     * ⚠️ **Pas de slash final** — sinon les URLs construites deviennent
     *    `https://guc.cm//invitations/<token>` (double slash → 404 côté
     *    Next.js).
     */
    WEB_PUBLIC_URL: z
      .url()
      .refine((v) => !v.endsWith('/'), {
        message: 'WEB_PUBLIC_URL ne doit pas se terminer par un slash',
      })
      .default('http://localhost:3000'),

    // ══════════════════════════════════════════════════════════════════════
    // SUPABASE (client service_role + Storage)
    // ══════════════════════════════════════════════════════════════════════

    /** URL du projet Supabase (ex. `https://xxx.supabase.co`). */
    SUPABASE_URL: z
      .string()
      .url({ message: 'SUPABASE_URL doit être une URL valide' })
      .refine((url) => url.startsWith('https://'), {
        message: 'SUPABASE_URL doit utiliser HTTPS',
      }),

    /**
     * Clé service_role Supabase (bypass RLS).
     * ⚠️ Secret serveur — ne JAMAIS exposer côté client.
     * Utilisée uniquement pour Storage, pas pour l'authentification.
     */
    SUPABASE_SERVICE_ROLE_KEY: z
      .string()
      .min(1, { message: 'SUPABASE_SERVICE_ROLE_KEY est requis' }),

    // ══════════════════════════════════════════════════════════════════════
    // STORAGE (bucket privé guc-documents)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * TTL par défaut des URLs signées (secondes).
     * Défaut 300 s (5 min) — assez court pour un document fiscal.
     */
    STORAGE_SIGNED_URL_DEFAULT_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .max(600)
      .default(300),

    /**
     * TTL maximum autorisé des URLs signées (secondes).
     * Défaut 600 s (10 min) — politique GUC de sécurité.
     */
    STORAGE_SIGNED_URL_MAX_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .max(600)
      .default(600),

    // ══════════════════════════════════════════════════════════════════════
    // SERVEUR HTTP
    // ══════════════════════════════════════════════════════════════════════

    /** Port d'écoute de l'API (défaut : 3001). */
    API_PORT: z.coerce
      .number()
      .int({ message: 'API_PORT doit être un entier' })
      .positive({ message: 'API_PORT doit être positif' })
      .default(3001),

    /** URL publique de l'API (liens absolus, OpenAPI, callbacks OAuth). */
    API_PUBLIC_URL: z.url({
      message: 'API_PUBLIC_URL doit être une URL valide',
    }),

    /** Token ngrok, facultatif hors développement local. */
    NGROK_AUTHTOKEN: z.string().min(1).optional(),

    /** Domaine réservé dans ngrok pour le tunnel API local. */
    NGROK_DOMAIN: z
      .string()
      .min(1)
      .default('nonegocentric-german-unsocialising.ngrok-free.dev'),

    // ══════════════════════════════════════════════════════════════════════
    // SESSION & COOKIE
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Secret de signature des sessions.
     * ≥ 32 caractères aléatoires (`openssl rand -base64 48`).
     */
    SESSION_SECRET: z
      .string()
      .min(32, { message: 'SESSION_SECRET doit faire au moins 32 caractères' }),

    /** Nom du cookie de session (défaut : `guc_session`). */
    SESSION_COOKIE_NAME: z.string().min(1).default('guc_session'),

    /**
     * Flag `Secure` du cookie de session (HTTPS uniquement).
     *
     * - `true`  → obligatoire en production : le navigateur ne renvoie
     *             le cookie qu'en HTTPS (protection contre interception).
     * - `false` → développement local en HTTP (`localhost:3000`).
     *
     * Défaut : `true`. En dev, mettre `SESSION_COOKIE_SECURE=false` dans
     * `apps/api/.env` sinon le navigateur ne pose JAMAIS le cookie en
     * HTTP (comportement standard des navigateurs modernes).
     *
     * ⚠️ Ne JAMAIS mettre `false` en production — un cookie de session
     * sans `Secure` peut fuiter via une requête HTTP interceptée (MITM).
     */
    SESSION_COOKIE_SECURE: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(true),

    /**
     * Durée de vie absolue d'une session (secondes).
     *
     * Contrôle deux choses :
     *   1. Le `expires_at` de `user_sessions` créé par
     *      `SessionsService.createForUser()`.
     *   2. Le `Max-Age` du cookie `Set-Cookie` posé par
     *      `AuthController.loginEndpoint` / `mfaChallengeEndpoint`.
     *
     * Valeurs recommandées :
     * - `86400`  (24 h)  — défaut SaaS B2B, équilibre UX / sécurité
     * - `604800` (7 j)   — « remember me » (déconseillé sans rotation)
     * - `3600`   (1 h)   — haute sécurité (MFA obligatoire, données
     *                      fiscales sensibles)
     *
     * Défaut : `86400` (24 h). Plage autorisée : 60 s – 30 jours.
     */
    SESSION_TTL_SECONDS: z.coerce
      .number()
      .int({ message: 'SESSION_TTL_SECONDS doit être un entier' })
      .positive({ message: 'SESSION_TTL_SECONDS doit être positif' })
      .min(60, { message: 'SESSION_TTL_SECONDS ≥ 60 (1 min)' })
      .max(2_592_000, { message: 'SESSION_TTL_SECONDS ≤ 2 592 000 (30 jours)' })
      .default(86_400),

    // ══════════════════════════════════════════════════════════════════════
    // MFA (second facteur — flux login 2 étapes)
    // ══════════════════════════════════════════════════════════════════════
    //
    // ⚠️ **Périmètre** — concerne uniquement `POST /v1/auth/mfa/challenge`
    //    (étape 2 du flow MFA). N'affecte ni `login` ni les sessions
    //    déjà établies.
    //
    // ⚠️ **Fingerprint** — compare l'IP et le UserAgent entre l'étape 1
    //    (login password) et l'étape 2 (validation TOTP/recovery). Ces
    //    informations sont embarquées dans le `challengeToken` (payload
    //    HMAC signé, voir `MfaChallengeTokenService`), donc non-forgeables
    //    côté client.

    /**
     * Mode strict du fingerprint MFA — détermine si un changement
     * d'appareil entre l'étape 1 et l'étape 2 est **bloquant** ou
     * seulement **journalisé**.
     *
     * - `false` (défaut) → la comparaison IP/UA produit uniquement un
     *   `logger.warn`. **Ne bloque JAMAIS** la connexion — mobile/VPN
     *   légitimes peuvent changer d'IP entre les 2 étapes, et certains
     *   navigateurs envoient un UA légèrement différent entre 2 requêtes
     *   (rare mais observé).
     * - `true` → un changement d'**UserAgent** entre l'étape 1 et
     *   l'étape 2 rejette la validation MFA avec 401
     *   `auth.mfa_challenge_fingerprint_mismatch`.
     *
     * ⚠️ **L'IP n'est JAMAIS bloquante**, même en mode strict — un
     *    changement d'IP est trop fréquent (mobile 4G/WiFi, VPN,
     *    load-balancer, NAT). Seul l'UA est stable entre 2 requêtes du
     *    même navigateur.
     *
     * ⚠️ **Recommandation** — laisser `false` en V1 (bruit bénin, zéro
     *    faux positif). Passer à `true` uniquement si des attaques par
     *    relais MFA sont observées en production (phishing temps réel :
     *    l'attaquant relaie le code TOTP en direct vers la victime).
     *
     * ⚠️ **Pattern booléen** — `union + transform` (pas `z.coerce.boolean()`
     *    qui transforme `'false'` en `true` — bug silencieux documenté,
     *    cf. `SESSION_COOKIE_SECURE` qui utilise déjà le bon pattern).
     */
    MFA_STRICT_FINGERPRINT: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),

    // ══════════════════════════════════════════════════════════════════════
    // CORS
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Origines autorisées, séparées par des virgules.
     * Ex. : `http://localhost:3000,https://app.guc.cm`
     */
    CORS_ORIGINS: z.string().min(1, { message: 'CORS_ORIGINS est requis' }),

    // ══════════════════════════════════════════════════════════════════════
    // REDIS (BullMQ)
    // ══════════════════════════════════════════════════════════════════════

    /** URL Redis pour BullMQ (ex. `redis://localhost:6379`). */
    REDIS_URL: z
      .url({ message: 'REDIS_URL doit être une URL valide' })
      .refine(
        (url) => url.startsWith('redis://') || url.startsWith('rediss://'),
        {
          message: 'REDIS_URL doit utiliser le protocole redis:// ou rediss://',
        },
      ),

    // ══════════════════════════════════════════════════════════════════════
    // SERVICES FASTAPI (4 microservices Python)
    // ══════════════════════════════════════════════════════════════════════

    /** URL du service `tax-engine` (port 8001 par défaut). */
    TAX_ENGINE_URL: z
      .url()
      .refine(
        (url) => url.startsWith('http://') || url.startsWith('https://'),
        {
          message: 'TAX_ENGINE_URL doit utiliser HTTP(S)',
        },
      ),

    /** URL du service `document-intelligence` (port 8002 par défaut). */
    DOCUMENT_INTELLIGENCE_URL: z
      .string()
      .url()
      .refine(
        (url) => url.startsWith('http://') || url.startsWith('https://'),
        {
          message: 'DOCUMENT_INTELLIGENCE_URL doit utiliser HTTP(S)',
        },
      ),

    /** URL du service `reconciliation` (port 8003 par défaut). */
    RECONCILIATION_URL: z
      .url()
      .refine(
        (url) => url.startsWith('http://') || url.startsWith('https://'),
        {
          message: 'RECONCILIATION_URL doit utiliser HTTP(S)',
        },
      ),

    /** URL du service `pdf-renderer` (port 8004 par défaut). */
    PDF_RENDERER_URL: z
      .url()
      .refine(
        (url) => url.startsWith('http://') || url.startsWith('https://'),
        {
          message: 'PDF_RENDERER_URL doit utiliser HTTP(S)',
        },
      ),

    // ══════════════════════════════════════════════════════════════════════
    // SÉCURITÉ INTER-SERVICES
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Secret HMAC partagé avec les 4 services FastAPI.
     * ≥ 32 caractères. Signe les requêtes inter-services.
     */
    SERVICE_HMAC_SECRET: z.string().min(32, {
      message: 'SERVICE_HMAC_SECRET doit faire au moins 32 caractères',
    }),

    // ══════════════════════════════════════════════════════════════════════
    // OBSERVABILITÉ (@nestjs/observe)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Clé publique d'application pour `@nestjs/observe`.
     * Identifie l'application dans le tableau de bord d'observabilité.
     * Non secrète (comparable à un `client_id` OAuth).
     */
    OBSERVE_APP_KEY: z
      .string()
      .min(1, { message: 'OBSERVE_APP_KEY est requis' }),

    /**
     * Secret d'application pour `@nestjs/observe`.
     * ⚠️ **SECRET** — ne JAMAIS exposer côté client, ne JAMAIS committer
     * dans un dépôt public. Signe les payloads envoyés au collecteur.
     */
    OBSERVE_APP_SECRET: z
      .string()
      .min(1, { message: 'OBSERVE_APP_SECRET est requis' }),

    /**
     * Identifiant du service dans le dashboard `@nestjs/observe`.
     * OBLIGATOIRE — c'est le nom sous lequel l'application apparaît
     * dans l'interface Observe (`serviceId` requis par `forRoot()`).
     *
     * Convention GUC : `guc-api` (backend), `guc-web` (frontend),
     * `guc-worker` (workers BullMQ).
     */
    OBSERVE_SERVICE_ID: z
      .string()
      .min(1, { message: 'OBSERVE_SERVICE_ID est requis' }),

    // ══════════════════════════════════════════════════════════════════════
    // RUNTIME
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Environnement d'exécution.
     * Contrôle : verbosité des erreurs (stack traces), logs JSON vs pretty,
     * activation d'OpenAPI, HSTS.
     *
     * Valeurs : `development` | `test` | `production`.
     */
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),

    // ══════════════════════════════════════════════════════════════════════
    // i18n (catalogues backend `apps/api/messages/*.json`)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Répertoire des catalogues i18n de l'API (`fr.json`, `en.json`, …).
     * Si absent, `I18nService` utilise `cwd/messages` puis
     * `__dirname/../../../messages`.
     */
    API_MESSAGES_DIR: z.string().min(1).optional(),

    // ══════════════════════════════════════════════════════════════════════
    // LLM (assistant IA marketplace)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Active l'assistant IA de classification de produit.
     *
     * - `false` (défaut) → `LlmService` route vers le provider mock
     *   (suggestion vide tracée).
     * - `true` → `LlmService` route vers `LLM_PROVIDER` (openai).
     *
     * ⚠️ **Ne consomme PAS de tokens** quand `false`. Coût contrôlé.
     */
    MARKETPLACE_AI_ENABLED: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),

    /**
     * Provider LLM actif. `openai` couvre OpenAI, Azure, Groq, Together,
     * Ollama (API compatible). `mock` = déterministe (dev/test).
     */
    LLM_PROVIDER: z.enum(['openai', 'mock']).default('mock'),

    /**
     * URL de base de l'API OpenAI-compatible (sans `/v1`).
     * Ex. `https://api.openai.com`, `https://api.groq.com/openai`.
     */
    LLM_BASE_URL: z.string().url().default('https://api.openai.com'),

    /**
     * Clé API du provider. Requise si `LLM_PROVIDER=openai`.
     * ≥ 20 caractères (clé OpenAI typiquement `sk-...`).
     */
    LLM_API_KEY: z.string().min(1).optional(),

    /**
     * Modèle à utiliser. `gpt-4o-mini` = bon compromis coût/qualité
     * pour de la classification courte (< 500 tokens output).
     */
    LLM_MODEL: z.string().min(1).default('gpt-4o-mini'),

    /** Timeout HTTP en ms (borne haute pour les longues images). */
    LLM_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .positive()
      .max(120_000)
      .default(30_000),

    /** Nombre maximum de retries sur erreurs transient (5xx, 429, timeout). */
    LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

    /** Température (0 = déterministe, 2 = créatif). 0.2 = classification. */
    LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.2),

    /** Tokens max de la réponse (500 = ~2 KB JSON structuré). */
    LLM_MAX_TOKENS: z.coerce.number().int().positive().max(4_000).default(500),

    // ══════════════════════════════════════════════════════════════════════
    // OAUTH 2.0 (Google, Facebook, Apple)
    // ══════════════════════════════════════════════════════════════════════
    //
    // ⚠️ **Périmètre** — connexion via fournisseurs externes. Table DB :
    //    `user_identity_providers` (migration 0002), RLS user-scoped
    //    (migration 0011, policies `user_id = app_user_id()`).
    //
    // ⚠️ **Whitelist DB** — la contrainte CHECK sur
    //    `user_identity_providers.provider` accepte UNIQUEMENT
    //    `'google'`, `'facebook'`, `'apple'`. Toute autre valeur est
    //    rejetée en base (SQLSTATE 23514). Ajouter un provider exige
    //    une migration SQL — pas un simple ajout d'env var.
    //
    // ⚠️ **Granularité** — 1 flag global + 1 secret global + 1 TTL global
    //    + 1 URL de succès globale + N triplets `<PROVIDER>_CLIENT_ID` /
    //    `<PROVIDER>_CLIENT_SECRET` / `<PROVIDER>_REDIRECT_URI` (un par
    //    provider supporté). Un provider dont `CLIENT_ID` est absent est
    //    **désactivé** (404 sur son endpoint `/v1/auth/oauth/:provider`).
    //
    // ⚠️ **Flags & defaults** — `OAUTH_ENABLED=false` par défaut →
    //    tous les endpoints OAuth renvoient 503 `oauth.disabled`. Un
    //    provider configuré mais sans `OAUTH_ENABLED=true` ne sert à rien
    //    (le flag global prime). Le flag est requis pour l'activation
    //    explicite (pas d'activation silencieuse par présence de secrets).

    /**
     * Active le login OAuth. `false` (défaut) → toutes les routes
     * `/v1/auth/oauth/*` renvoient **503 `oauth.disabled`** (le client
     * affiche un message « connexion externe indisponible »).
     *
     * ⚠️ **Activation explicite obligatoire** — le flag n'est PAS activé
     *    automatiquement par la présence des `CLIENT_ID` / `CLIENT_SECRET`.
     *    Un opérateur qui ajoute un provider doit explicitement passer
     *    ce flag à `true` pour l'exposer en production.
     *
     * ⚠️ **Cohérence** — quand `true`, au moins un provider DOIT être
     *    configuré (`.refine()` en fin de schéma), sinon `ZodError` au
     *    boot. Une activation sans provider est une erreur de config.
     */
    OAUTH_ENABLED: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),

    /**
     * Secret HMAC-SHA256 pour signer le `state` CSRF des redirections
     * OAuth. ≥ 32 caractères (`openssl rand -base64 48`).
     *
     * ⚠️ **SECRET** — ne JAMAIS committer en clair, ne JAMAIS exposer
     *    côté client. Un `state` forgé permettrait une attaque CSRF
     *    (callback arbitraire vers un `redirect_uri` contrôlé par
     *    l'attaquant → vol de session OAuth).
     *
     * ⚠️ **Requis quand `OAUTH_ENABLED=true`** (`.refine()` en fin de
     *    schéma). Un `OAUTH_STATE_SECRET` absent en production fait
     *    échouer le boot (fail-fast).
     *
     * ⚠️ **Rotation** — changer ce secret invalide TOUS les `state`
     *    OAuth en vol (fenêtre de 10 min max). Opération à faire hors
     *    des heures de pointe.
     */
    OAUTH_STATE_SECRET: z
      .string()
      .min(32, {
        message: 'OAUTH_STATE_SECRET doit faire au moins 32 caractères',
      })
      .optional(),

    /**
     * TTL du `state` OAuth (secondes). Le state est stocké en Redis
     * (clé `oauth:state:<nonce>`) et consommé **une seule fois** au
     * callback.
     *
     * Défaut : **600 s (10 min)**. Plage autorisée : **60 s – 1800 s
     * (30 min)**.
     *
     * ⚠️ **Un state expiré → 400 `oauth.state_expired`** — le client
     *    doit relancer le flow depuis `/v1/auth/oauth/:provider`. Pas
     *    de retry automatique (le state est à usage unique, un second
     *    callback sur le même state est rejeté même s'il n'est pas
     *    expiré — protection anti-replay).
     *
     * ⚠️ **Pourquoi 10 min par défaut ?** — délai humain réaliste
     *    entre le clic « Se connecter avec Google » et la fin de
     *    l'authentification chez Google (MFA possible, sélection de
     *    compte, etc.). Un TTL trop court (60 s) fait échouer des
     *    flows légitimes.
     */
    OAUTH_STATE_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .min(60)
      .max(1800)
      .default(600),

    /**
     * URL de redirection **après login OAuth réussi** (côté frontend
     * Next.js). Le backend pose le cookie `guc_session` puis renvoie
     * un 302 vers cette URL.
     *
     * Défaut : **`<WEB_PUBLIC_URL>/auth/callback`** (typiquement
     * `http://localhost:3000/auth/callback` en dev,
     * `https://guc.cm/auth/callback` en prod).
     *
     * ⚠️ **Pas de slash final** — sinon `/auth/callback/` (double
     *    slash possible après concaténation, 404 côté Next.js).
     *
     * ⚠️ **Distinct des `<PROVIDER>_REDIRECT_URI`** — ceux-ci pointent
     *    vers **`/v1/auth/oauth/:provider/callback`** (le backend
     *    reçoit le `code`, échange le token, crée la session). Cette
     *    `OAUTH_SUCCESS_REDIRECT_URI` est l'URL **finale** côté
     *    frontend (post-session).
     */
    OAUTH_SUCCESS_REDIRECT_URI: z
      .string()
      .url()
      .refine((v) => !v.endsWith('/'), {
        message: 'OAUTH_SUCCESS_REDIRECT_URI ne doit pas finir par un slash',
      })
      .optional(),

    // ── Google OAuth ──────────────────────────────────────────────────
    //
    // ⚠️ **Provider OIDC standard** — scope `openid email profile`.
    //    Google retourne l'`email` vérifié (`email_verified: true`) dans
    //    l'ID token. Utile pour la décision « créer un compte
    //    automatiquement » (pas de vérification email supplémentaire).
    //
    // ⚠️ **Console** — https://console.cloud.google.com/apis/credentials
    //    Créer un « OAuth 2.0 Client ID » de type « Web application ».
    //    Ajouter l'URL `<API_PUBLIC_URL>/v1/auth/oauth/google/callback`
    //    dans « Authorized redirect URIs ».

    /**
     * Client ID Google (format `<digits>-<random>.apps.googleusercontent.com`).
     * Absent = provider **désactivé** (404 sur
     * `/v1/auth/oauth/google`).
     */
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),

    /**
     * Client Secret Google (format `GOCSPX-<random>`).
     * ⚠️ **SECRET** — requis si `GOOGLE_CLIENT_ID` est fourni
     *    (`.refine()` en fin de schéma). Ne JAMAIS committer en clair.
     */
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),

    /**
     * URL de callback Google (défaut : `<API_PUBLIC_URL>/v1/auth/oauth/google/callback`).
     * DOIT correspondre à l'URL autorisée dans la console Google Cloud.
     * ⚠️ HTTPS en prod (Google refuse HTTP hors localhost).
     */
    GOOGLE_REDIRECT_URI: z.string().url().optional(),

    // ── Facebook OAuth (Facebook Login) ───────────────────────────────
    //
    // ⚠️ **Provider OAuth 2.0** (pas OIDC) — Facebook Login utilise le
    //    Graph API de Meta. Deux scopes non-sensibles suffisent :
    //      - `public_profile` (implicite, accordé par défaut)
    //      - `email` (demandé explicitement, retourné seulement si
    //        l'utilisateur a un email vérifié ET accorde la permission)
    //
    // ⚠️ **Pas de `email_verified`** — Facebook ne retourne PAS de
    //    claim `email_verified` (contrairement à Google/Microsoft). On
    //    considère l'email vérifié SI Facebook le retourne — politique
    //    Meta : l'email est retourné uniquement s'il est confirmé côté
    //    Facebook. Absence d'email = utilisateur n'a pas d'email vérifié
    //    OU a refusé la permission.
    //
    // ⚠️ **Picture imbriquée** — Facebook retourne `picture` sous forme
    //    d'objet `{ data: { url, width, height, is_silhouette } }`, PAS
    //    une URL directe. L'adapter extrait `picture.data.url`. Le champ
    //    `is_silhouette=true` signale un avatar par défaut (silhouette)
    //    — à ignorer côté serveur (retourner `null` comme avatarUrl).
    //
    // ⚠️ **App Review** — `email` + `public_profile` sont des scopes
    //    non-sensibles (aucune revue Meta requise). En revanche, l'App
    //    doit être **en mode Live** (pas Development) pour servir
    //    d'autres utilisateurs que les admins/testers déclarés.
    //
    // ⚠️ **Console** — https://developers.facebook.com/apps
    //    → Create App (type « Consumer »). Ajouter le produit
    //    « Facebook Login ». Configurer « Valid OAuth Redirect URIs »
    //    avec `<API_PUBLIC_URL>/v1/auth/oauth/facebook/callback`.
    //    Récupérer App ID + App Secret dans Settings → Basic.

    /**
     * App ID Facebook (format numérique `<digits>`).
     * Absent = provider **désactivé** (404 sur
     * `/v1/auth/oauth/facebook`).
     */
    FACEBOOK_CLIENT_ID: z.string().min(1).optional(),

    /**
     * App Secret Facebook (format `<32 hex>`).
     * ⚠️ **SECRET** — requis si `FACEBOOK_CLIENT_ID` est fourni
     *    (`.refine()` en fin de schéma). Ne JAMAIS committer en clair.
     */
    FACEBOOK_CLIENT_SECRET: z.string().min(1).optional(),

    /**
     * URL de callback Facebook (défaut : `<API_PUBLIC_URL>/v1/auth/oauth/facebook/callback`).
     * DOIT correspondre EXACTEMENT à une « Valid OAuth Redirect URI »
     * déclarée dans la console Meta. Un mismatch → 400
     * `URL Blocked` côté Facebook (l'utilisateur voit une page d'erreur).
     */
    FACEBOOK_REDIRECT_URI: z.string().url().optional(),

    // ── Apple OAuth (Sign in with Apple) ──────────────────────────────
    //
    // ⚠️ **Provider OIDC particulier** — Apple n'utilise PAS de
    //    `client_secret` statique. Le `client_secret` est un **JWT
    //    signé** avec la clé privée Apple (`APPLE_PRIVATE_KEY`),
    //    généré à la volée pour chaque échange de token, TTL max 6 mois.
    //    C'est pour cela qu'il y a 4 variables (`APPLE_TEAM_ID` +
    //    `APPLE_KEY_ID` + `APPLE_PRIVATE_KEY` + `APPLE_CLIENT_ID`) et
    //    pas un simple triplet `_CLIENT_SECRET`.
    //
    // ⚠️ **Apple ID email** — Apple fournit un email relais
    //    (`@privaterelay.appleid.com`) si l'utilisateur choisit « Hide
    //    My Email ». Cet email relais fonctionne pour l'envoi
    //    (redirection Apple), mais peut être désactivé par l'utilisateur.
    //    Ne PAS le traiter comme un email « vérifié » sans nuance
    //    (l'utilisateur peut le révoquer).
    //
    // ⚠️ **Console** — https://developer.apple.com/account/resources
    //    → Identifiers → Services IDs. Créer un Services ID
    //    (= `APPLE_CLIENT_ID`, format `com.guc.web`), configurer
    //    « Return URLs » = `<API_PUBLIC_URL>/v1/auth/oauth/apple/callback`.
    //    Créer une clé « Sign in with Apple » dans « Keys » →
    //    télécharger le fichier `.p8` (= `APPLE_PRIVATE_KEY`).

    /**
     * Services ID Apple (format `com.guc.<something>`). Absent = provider
     * désactivé.
     */
    APPLE_CLIENT_ID: z.string().min(1).optional(),

    /**
     * Team ID Apple (format 10 chars alphanumériques). Requis si
     * `APPLE_CLIENT_ID` est fourni (`.refine()` en fin de schéma).
     */
    APPLE_TEAM_ID: z.string().min(1).optional(),

    /**
     * Key ID Apple (format 10 chars alphanumériques). Requis si
     * `APPLE_CLIENT_ID` est fourni.
     */
    APPLE_KEY_ID: z.string().min(1).optional(),

    /**
     * Clé privée Apple au format PEM (contenu du fichier `.p8`
     * téléchargé depuis developer.apple.com). Sert à signer le
     * `client_secret` JWT à la volée.
     *
     * ⚠️ **SECRET** — REQUIS si `APPLE_CLIENT_ID` est fourni. Ne JAMAIS
     *    committer en clair. Dans `.env`, encoder les retours à la ligne
     *    avec `\n` littéraux (le loader les décode au runtime).
     *
     * ⚠️ **Format** — `-----BEGIN PRIVATE KEY-----\n<base64>\n-----END PRIVATE KEY-----`.
     *    Une clé au format `BEGIN RSA PRIVATE KEY` (PKCS#1) est refusée
     *    par Apple — utiliser `openssl pkcs8 -topk8 -nocrypt` pour
     *    convertir.
     */
    APPLE_PRIVATE_KEY: z.string().min(1).optional(),

    /**
     * URL de callback Apple (défaut : `<API_PUBLIC_URL>/v1/auth/oauth/apple/callback`).
     * DOIT correspondre au « Return URL » configuré dans le Services ID.
     */
    APPLE_REDIRECT_URI: z.string().url().optional(),

    // ══════════════════════════════════════════════════════════════════════
    // EMAIL TRANSACTIONNEL
    // ══════════════════════════════════════════════════════════════════════
    //
    // ⚠️ **Périmètre** — envoi d'emails **transactionnels système**
    //    (OTP, notification, factures, relances, invitations). PAS la
    //    messagerie marketing (pas de bulk, pas de listes).
    //
    // Les identifiants et paramètres propres à chaque fournisseur sont
    // stockés avec la connexion d'intégration sous forme de référence Vault.
    //
    // ⚠️ **Flags & activation** — `EMAIL_ENABLED=false` (défaut)
    //    désactive **toutes** les routes `messaging.email.send` (les
    //    use-cases `SendEmailUseCase` voient
    //    `email.enabled=false` et court-circuitent). Un provider
    //    configuré mais flag `false` n'est jamais atteint.
    //
    /**
     * Active globalement l'envoi d'emails transactionnels. Les
     * credentials du provider se trouvent dans Supabase Vault, référencés
     * par `integration_connections.secret_reference`. Défaut `false`.
     *
     * ⚠️ Cette option n'est pas une credential : elle contrôle le
     *    comportement global de la feature et reste en environnement.
     */
    EMAIL_ENABLED: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),

    // ══════════════════════════════════════════════════════════════════════
    // SMS TRANSACTIONNEL
    // ══════════════════════════════════════════════════════════════════════
    //
    // ⚠️ **Périmètre** — SMS **transactionnels uniquement** (OTP,
    //    notifications système, alertes fiscales, relances). PAS de
    //    marketing de masse (opt-out obligatoire, régulation ARCEP/ART).
    //
    // ⚠️ **Distinct de l'email** — pas de tracking pixel, pas d'attachment.
    //    Le webhook sert UNIQUEMENT à recevoir les delivery reports
    //    (`delivered`, `failed`, `undelivered`) et les opt-out (`STOP`).
    //
    // Les identifiants et paramètres propres au provider sont conservés dans
    // Supabase Vault, référencés par integration_connections.
    //
    // ⚠️ **SMS_ENABLED=false** (défaut) → toutes les routes
    //    `messaging.sms.send` sont refusées (les `SendSmsUseCase`
    //    court-circuitent). Un provider configuré mais flag `false`
    //    n'est jamais atteint.

    /**
     * Active globalement l'envoi de SMS transactionnels. Défaut `false`.
     *
     * ⚠️ Ce flag non secret reste en environnement; les credentials
     *    provider sont résolus depuis Vault à travers la connexion.
     */
    SMS_ENABLED: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),

    /**
     * Code pays par défaut (ISO 3166-1 alpha-2). Utilisé pour normaliser
     * les numéros locaux (ex. `655000000` → `+237655000000`). Par défaut `CM`.
     */
    SMS_DEFAULT_COUNTRY: z
      .string()
      .length(2)
      .regex(/^[A-Z]{2}$/, { message: 'Code pays ISO 3166-1 alpha-2 requis' })
      .default('CM'),

    // ══════════════════════════════════════════════════════════════════════
    // AUDIT
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Hachage des IP dans `audit_events`.
     * `false` : IP brute (utile pour la sécurité opérationnelle).
     * `true`  : IP non stockée, hash SHA-256 + sel dans `metadata.ip_hash`.
     */
    PII_HASHING: z.coerce.boolean().default(false),

    // ══════════════════════════════════════════════════════════════════════
    // MÉTRIQUES (Prometheus `/metrics`)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Bearer token protégeant `/metrics` en production.
     * Absent = endpoint désactivé (403).
     * ≥ 32 caractères (`openssl rand -base64 48`).
     */
    METRICS_TOKEN: z.string().min(32).optional(),

    // ══════════════════════════════════════════════════════════════════════
    // LOGS
    // ══════════════════════════════════════════════════════════════════════

    /** Niveau de log (`debug`, `info`, `warn`, `error`). Défaut : `info`. */
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  })

  // ════════════════════════════════════════════════════════════════════════
  // COHÉRENCE INTER-CHAMPS (refinements)
  // ════════════════════════════════════════════════════════════════════════

  // ── LLM : clé API requise si provider=openai ───────────────────────────
  .refine(
    (e) =>
      e.LLM_PROVIDER !== 'openai' ||
      (e.LLM_API_KEY !== undefined && e.LLM_API_KEY.length > 0),
    {
      message: 'LLM_API_KEY est requis quand LLM_PROVIDER=openai',
      path: ['LLM_API_KEY'],
    },
  )

  // ── Storage : default ≤ max ────────────────────────────────────────────
  .refine(
    (e) =>
      e.STORAGE_SIGNED_URL_DEFAULT_TTL_SECONDS <=
      e.STORAGE_SIGNED_URL_MAX_TTL_SECONDS,
    {
      message:
        'STORAGE_SIGNED_URL_DEFAULT_TTL_SECONDS doit être ≤ STORAGE_SIGNED_URL_MAX_TTL_SECONDS',
      path: ['STORAGE_SIGNED_URL_DEFAULT_TTL_SECONDS'],
    },
  )

  // ── OAuth : au moins un provider configuré quand OAUTH_ENABLED=true ────
  //
  // ⚠️ Un flag global activé sans AUCUN provider configuré est une
  //    erreur de config (tous les endpoints OAuth renverraient 503,
  //    mais pour la MAUVAISE raison : pas d'erreur de config détectée
  //    au boot). Fail-fast préférable.
  //
  // ⚠️ Doit être aligné avec la whitelist DB
  //    `user_identity_providers_provider_check` (0002_identity.sql) :
  //    {'google', 'facebook', 'apple'}. Ajouter un provider ici sans
  //    étendre la whitelist DB produit un 500 SQLSTATE 23514 au premier
  //    INSERT.
  .refine(
    (e) =>
      !e.OAUTH_ENABLED ||
      Boolean(e.GOOGLE_CLIENT_ID) ||
      Boolean(e.FACEBOOK_CLIENT_ID) ||
      Boolean(e.APPLE_CLIENT_ID),
    {
      message:
        'Au moins un provider OAuth doit être configuré quand OAUTH_ENABLED=true ' +
        '(google, facebook ou apple)',
      path: ['OAUTH_ENABLED'],
    },
  )

  // ── OAuth : state secret requis quand OAUTH_ENABLED=true ───────────────
  //
  // ⚠️ Un state non signé (ou signé avec un secret par défaut) est
  //    vulnérable au CSRF OAuth. Fail-fast au boot.
  .refine((e) => !e.OAUTH_ENABLED || Boolean(e.OAUTH_STATE_SECRET), {
    message: 'OAUTH_STATE_SECRET est requis quand OAUTH_ENABLED=true',
    path: ['OAUTH_STATE_SECRET'],
  })

  // ── OAuth Google : secret requis si client ID fourni ───────────────────
  .refine((e) => !e.GOOGLE_CLIENT_ID || Boolean(e.GOOGLE_CLIENT_SECRET), {
    message: 'GOOGLE_CLIENT_SECRET requis si GOOGLE_CLIENT_ID fourni',
    path: ['GOOGLE_CLIENT_SECRET'],
  })

  // ── OAuth Facebook : secret requis si client ID fourni ─────────────────
  .refine((e) => !e.FACEBOOK_CLIENT_ID || Boolean(e.FACEBOOK_CLIENT_SECRET), {
    message: 'FACEBOOK_CLIENT_SECRET requis si FACEBOOK_CLIENT_ID fourni',
    path: ['FACEBOOK_CLIENT_SECRET'],
  })

  // ── OAuth Apple : team ID + key ID + private key requis si client ID ───
  //
  // ⚠️ Apple n'utilise PAS de client_secret statique. Le triplet
  //    (team_id, key_id, private_key) sert à signer le JWT
  //    `client_secret` à la volée. L'absence d'un des trois rend
  //    l'échange de token impossible.
  .refine(
    (e) =>
      !e.APPLE_CLIENT_ID ||
      (Boolean(e.APPLE_TEAM_ID) &&
        Boolean(e.APPLE_KEY_ID) &&
        Boolean(e.APPLE_PRIVATE_KEY)),
    {
      message:
        'APPLE_TEAM_ID, APPLE_KEY_ID et APPLE_PRIVATE_KEY requis si ' +
        'APPLE_CLIENT_ID fourni',
      path: ['APPLE_CLIENT_ID'],
    },
  );

/**
 * Type inféré du schéma — utilisé partout dans l'API.
 *
 * Tous les consommateurs (`configuration.ts`, `pool.ts`, `main.ts`, …)
 * doivent importer `Env` depuis ce fichier, jamais redéfinir les types.
 */
export type Env = z.infer<typeof EnvSchema>;

/**
 * Variables d'environnement validées.
 *
 * ⚠️ L'import de ce module déclenche :
 *   1. Le chargement de `.env` (via `loadEnvironmentFile()`)
 *   2. La validation Zod (fail-fast)
 *
 * Une valeur absente ou invalide fait échouer le démarrage **immédiatement**,
 * avant que Nest n'accepte du trafic. Le message d'erreur liste TOUS les
 * champs invalides en une seule fois (pas un par un).
 *
 * @throws {ZodError} si une variable est absente ou invalide.
 */
export const env: Env = EnvSchema.parse(process.env);
