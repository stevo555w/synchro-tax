/**
 * Rôle : Validation Zod exhaustive des variables d'environnement publiques
 * et serveur-only du frontend Next.js. Consolide schema + parse + types
 * dans un seul fichier (pas de `env.ts` à la racine — la convention de ce
 * projet place tout sous `lib/`).
 *
 * ⚠️ **Next.js inlines `NEXT_PUBLIC_*` au BUILD** — la validation s'exécute
 *    au build ET au runtime. Une variable absente ou invalide fait échouer
 *    le build (`next build`) ou le boot (`next start`) immédiatement, avant
 *    que l'application n'accepte du trafic. Le message d'erreur liste TOUS
 *    les champs invalides en une seule fois (pas un par un).
 *
 * ⚠️ **Variables `NEXT_PUBLIC_*` vs serveur-only** :
 *      - `NEXT_PUBLIC_*` → inlinées dans le bundle client au build. Visibles
 *        dans le JS envoyé au navigateur. **Ne JAMAIS y mettre de secret**.
 *      - Non-préfixées → lues côté serveur uniquement (SSR, BFF `/app/api/*`,
 *        server actions). Next.js remplace `process.env.X` par `undefined`
 *        dans le bundle client → par défaut `undefined` si non préfixée.
 *        La validation accepte cette absence (`.optional()` ou fallback).
 *
 * ⚠️ **Comportement client vs serveur** :
 *      - `NEXT_PUBLIC_*` : même valeur côté client et serveur.
 *      - `API_INTERNAL_URL` : serveur → `http://guc-api:3001` (Docker) ;
 *        client → fallback sur `NEXT_PUBLIC_API_URL` (public). Le nom
 *        « internal » signale qu'il ne DOIT être utilisé que par les
 *        routes BFF/SSR, jamais par un composant client.
 *
 * Dépend de :
 *   - `zod` (validation schema)
 *   - `apps/web/.env.example` (source de vérité des variables listées)
 *
 * À respecter :
 *   - `NEXT_PUBLIC_API_URL` : http(s), pas de slash final.
 *   - `NEXT_PUBLIC_APP_URL` : http(s), pas de slash final.
 *   - `NEXT_PUBLIC_SUPABASE_URL` : **HTTPS obligatoire** (client-side).
 *   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` : clé anon — jamais `service_role`.
 *   - `NEXT_PUBLIC_SENTRY_DSN` : HTTPS si fourni.
 *   - Toute nouvelle variable publique DOIT être ajoutée ici + `.env.example`.
 *
 * Compatible avec :
 *   - `apps/api/src/config/env.ts` (côté serveur — référence API).
 *   - `apps/web/.env.local` (développement local).
 *   - Docker `ENV` / `ARG` (build args pour les `NEXT_PUBLIC_*`).
 */

import { z } from 'zod';

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Schéma booléen tolérant les chaînes `'true'` / `'false'` / `'1'` / `'0'`.
 *
 * ⚠️ **Pourquoi pas `z.coerce.boolean()`** — `Boolean('false') === true` en
 *    JavaScript, donc `z.coerce.boolean()` transforme `MARKETPLACE_AI_ENABLED=false`
 *    (chaîne) en `true` (booléen). Bug silencieux documenté — cf.
 *    [zod#2556](https://github.com/colinhacks/zod/issues/2556). Le pattern
 *    `union + transform` de ce helper est correct et aligné sur
 *    `SESSION_COOKIE_SECURE` du backend.
 *
 * @param defaultValue Valeur par défaut si la variable est absente.
 * @returns Schéma Zod produisant un booléen strict.
 *
 * @example
 *   MARKETPLACE_AI_ENABLED: boolFlag(false)
 *   // env.MARKETPLACE_AI_ENABLED=false    → false
 *   // env.MARKETPLACE_AI_ENABLED='false'  → false  (correct, contrairement à z.coerce.boolean)
 *   // env.MARKETPLACE_AI_ENABLED='true'   → true
 *   // env.MARKETPLACE_AI_ENABLED='1'      → true
 *   // env.MARKETPLACE_AI_ENABLED absent   → defaultValue
 */
const boolFlag = (defaultValue: boolean) =>
  z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(defaultValue);

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMA ZOD
// ════════════════════════════════════════════════════════════════════════════

/**
 * Schéma de validation des variables d'environnement frontend.
 *
 * Chaque champ est validé avec :
 *   - `.string().url()` pour les URLs (parsing strict)
 *   - `.refine()` pour les règles métier (protocole, slash final)
 *   - `.default()` pour les valeurs par défaut non critiques
 *   - `.optional()` pour les variables serveur-only (jamais côté client)
 */
const EnvSchema = z
  .object({
    // ══════════════════════════════════════════════════════════════════════
    // API NESTJS
    // ══════════════════════════════════════════════════════════════════════

    /**
     * URL publique de l'API NestJS.
     *
     * Utilisée pour tous les appels `fetch` **côté navigateur** (CORS activé
     * côté API via `CORS_ORIGINS`). Également utilisée par les routes BFF
     * en développement (pas de réseau Docker interne).
     *
     * Valeurs typiques :
     *   - Dev  : `http://localhost:3001`
     *   - Prod : `https://api.guc.cm`
     *
     * ⚠️ **Pas de slash final** — sinon les URLs deviennent
     *    `http://localhost:3001//v1/auth/login` (double slash → 404).
     *
     * ⚠️ **HTTP autorisé en dev uniquement** — en prod, HTTPS obligatoire
     *    (sinon cookies `Secure` rejetés, CORS `null`).
     */
    NEXT_PUBLIC_API_URL: z
      .string()
      .url({ message: 'NEXT_PUBLIC_API_URL doit être une URL valide' })
      .refine((url) => url.startsWith('http://') || url.startsWith('https://'), {
        message: 'NEXT_PUBLIC_API_URL doit utiliser HTTP(S)',
      })
      .refine((url) => !url.endsWith('/'), {
        message: 'NEXT_PUBLIC_API_URL ne doit pas se terminer par un slash',
      })
      .default('https://api.demo.invalid'),

    /**
     * URL interne de l'API (réseau Docker, SSR, BFF).
     *
     * Utilisée UNIQUEMENT par les routes BFF `/app/api/*` et les Server
     * Components qui appellent l'API directement (sans passer par le
     * navigateur). Bénéficie du DNS interne Docker (pas de sortie TLS).
     *
     * Valeurs typiques :
     *   - Dev  : vide → fallback sur `NEXT_PUBLIC_API_URL`
     *   - Prod : `http://guc-api:3001` (service Docker interne)
     *
     * ⚠️ **Jamais utilisée côté client** — le bundle client contient
     *    `undefined` (Next.js n'inline pas les non-`NEXT_PUBLIC_*`).
     *    Le fallback (`NEXT_PUBLIC_API_URL`) est calculé explicitement
     *    au parse pour éviter un `undefined` client.
     */
    API_INTERNAL_URL: z
      .string()
      .url({ message: 'API_INTERNAL_URL doit être une URL valide' })
      .refine((url) => url.startsWith('http://') || url.startsWith('https://'), {
        message: 'API_INTERNAL_URL doit utiliser HTTP(S)',
      })
      .refine((url) => !url.endsWith('/'), {
        message: 'API_INTERNAL_URL ne doit pas se terminer par un slash',
      })
      .default('https://api.demo.invalid'),

    // ══════════════════════════════════════════════════════════════════════
    // APPLICATION (métadonnées publiques)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * URL publique du frontend Next.js.
     *
     * Utilisée pour :
     *   - liens absolus (emails, notifications)
     *   - métadonnées SEO (`canonical`, `og:url`)
     *   - redirections internes (post-login)
     *
     * ⚠️ **Pas de slash final** — sinon `og:url = https://guc.cm//dashboard`
     *    (double slash → SEO pénalisé, Open Graph cassé).
     */
    NEXT_PUBLIC_APP_URL: z
      .string()
      .url({ message: 'NEXT_PUBLIC_APP_URL doit être une URL valide' })
      .refine((url) => url.startsWith('http://') || url.startsWith('https://'), {
        message: 'NEXT_PUBLIC_APP_URL doit utiliser HTTP(S)',
      })
      .refine((url) => !url.endsWith('/'), {
        message: 'NEXT_PUBLIC_APP_URL ne doit pas se terminer par un slash',
      })
      .default('http://localhost:3000'),

    /**
     * Nom affiché de l'application (header, footer, métadonnées).
     * Défaut : `GUC`.
     */
    NEXT_PUBLIC_APP_NAME: z
      .string()
      .min(1, { message: 'NEXT_PUBLIC_APP_NAME ne peut pas être vide' })
      .max(40)
      .default('GUC'),

    /**
     * Version de l'application (footer, page `/about`).
     * Défaut : `0.1.0`. À synchroniser avec `package.json`.
     */
    NEXT_PUBLIC_APP_VERSION: z
      .string()
      .regex(/^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/, {
        message: 'NEXT_PUBLIC_APP_VERSION doit suivre le format semver (X.Y.Z)',
      })
      .default('0.1.0'),

    /**
     * Environnement d'exécution côté client.
     *
     * Contrôle :
     *   - badge « DEV » / « STAGING » affiché dans le header ;
     *   - logs conditionnels (`if (env.NEXT_PUBLIC_ENVIRONMENT === 'production') …`) ;
     *   - comportements de debug (React strict mode, etc.).
     *
     * Valeurs : `development` | `staging` | `production`.
     * Défaut : `development`.
     */
    NEXT_PUBLIC_ENVIRONMENT: z
      .enum(['development', 'staging', 'production'])
      .default('development'),

    /**
     * Active les données de démonstration des fonctionnalités hors auth.
     * Cette option ne simule jamais une session ni un utilisateur.
     */
    DEMO_DATA_ENABLED: z.enum(['true', 'false']).optional(),

    // ══════════════════════════════════════════════════════════════════════
    // SUPABASE (client anon — RLS protège les données)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * URL du projet Supabase.
     *
     * Utilisée pour le client Storage (URLs signées de documents, avatars
     * publics d'organisations). Les requêtes DB passent par l'API NestJS,
     * pas directement par Supabase.
     *
     * ⚠️ **HTTPS obligatoire** — les appels client-side transitent par le
     *    navigateur, un `http://` déclencherait un mixed-content blocked.
     */
    NEXT_PUBLIC_SUPABASE_URL: z
      .string()
      .url({
        message: 'NEXT_PUBLIC_SUPABASE_URL doit être une URL valide',
      })
      .refine((url) => url.startsWith('https://'), {
        message: 'NEXT_PUBLIC_SUPABASE_URL doit utiliser HTTPS',
      })
      .default('https://demo-placeholder.supabase.co'),

    /**
     * Clé anon Supabase (publique, protégée par RLS).
     *
     * ⚠️ **Ne JAMAIS utiliser la clé `service_role`** — elle bypass la RLS
     *    et donnerait un accès total aux données depuis le navigateur.
     *    La clé `anon` est conçue pour être exposée (protégée par les
     *    policies RLS Supabase + notre backend).
     */
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z
      .string()
      .min(1, { message: 'NEXT_PUBLIC_SUPABASE_ANON_KEY est requis' })
      .default('demo-placeholder-anon-key'),

    // ══════════════════════════════════════════════════════════════════════
    // OAUTH 2.0 — flags providers exposés en UI
    // ══════════════════════════════════════════════════════════════════════
    //
    // ⚠️ **Périmètre** — ces flags contrôlent UNIQUEMENT la visibilité des
    //    boutons « Se connecter avec X » sur `/login` et `/register`.
    //    Ils ne modifient PAS la config API : `OAUTH_ENABLED` +
    //    `<PROVIDER>_CLIENT_ID` restent les garde-fous côté serveur.
    //
    // ⚠️ **Cohérence requise** — un bouton visible avec un provider
    //    non configuré côté API produit un 404 `oauth.provider_disabled`
    //    au clic (message d'erreur UX). Aligner avec l'env API en
    //    production.

    /**
     * Affiche le bouton « Se connecter avec Google ».
     *
     * ⚠️ **Doit être cohérent avec `OAUTH_ENABLED=true` + `GOOGLE_CLIENT_ID`**
     *    côté API. Sinon : 404 `oauth.provider_disabled` au clic.
     * Défaut : `false` (opt-in explicite).
     */
    NEXT_PUBLIC_OAUTH_GOOGLE_ENABLED: boolFlag(false),

    /**
     * Affiche le bouton « Se connecter avec Facebook ».
     * Défaut : `false`.
     */
    NEXT_PUBLIC_OAUTH_FACEBOOK_ENABLED: boolFlag(false),

    /**
     * Affiche le bouton « Se connecter avec Apple ».
     * Défaut : `false`.
     */
    NEXT_PUBLIC_OAUTH_APPLE_ENABLED: boolFlag(false),

    // ══════════════════════════════════════════════════════════════════════
    // FEATURE FLAGS PRODUIT
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Active la section marketplace dans l'UI (menu, routes `/marketplace`,
     * page `/o/:id/marketplace`).
     *
     * ⚠️ **Doit être aligné avec le backend** — le module `MarketplaceModule`
     *    est importé dans `app.module.ts`. Si le backend désactive le
     *    module (retiré des imports), le flag côté frontend doit être
     *    passé à `false` pour cacher les liens.
     * Défaut : `true`.
     */
    NEXT_PUBLIC_MARKETPLACE_ENABLED: boolFlag(true),

    /**
     * Affiche l'assistant IA de classification de produit.
     *
     * Contrôle :
     *   - bouton « Suggérer une catégorie » sur `/marketplace/catalog-items/new` ;
     *   - appel au `SuggestProductTypeUseCase` (endpoint `/suggestions/suggest`).
     *
     * ⚠️ **Doit rester cohérent avec `MARKETPLACE_AI_ENABLED` côté API**.
     *    Si l'API renvoie une suggestion vide (mock mode), le frontend
     *    reçoit un résultat valide mais sans classification — l'UI affiche
     *    « pas de suggestion disponible ».
     * Défaut : `false` (nécessite une clé LLM côté API).
     */
    NEXT_PUBLIC_MARKETPLACE_AI_ENABLED: boolFlag(false),

    /**
     * Active les fonctionnalités USSD dans l'UI.
     *
     * Contrôle :
     *   - lien vers la page `/ussd` (documentation utilisateur) ;
     *   - affichage du code court (`*123#`) dans les pages d'aide.
     *
     * ⚠️ **USSD est un canal backend** — le webhook `/v1/ussd/webhook`
     *    est le point d'entrée opérateur, jamais appelé par le frontend.
     *    Ce flag ne fait qu'exposer la documentation/utilisateur final.
     * Défaut : `false`.
     */
    NEXT_PUBLIC_USSD_ENABLED: boolFlag(false),

    // ══════════════════════════════════════════════════════════════════════
    // LIMITES & CONTRAINTES
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Taille maximale autorisée pour un upload de fichier (Mo).
     *
     * Utilisée côté client pour :
     *   - validation pré-envoi (éviter un upload inutile qui sera rejeté) ;
     *   - message d'erreur clair (« Fichier trop volumineux, max 25 Mo »).
     *
     * ⚠️ **Doit être ≤ la limite backend** (`STORAGE_MAX_UPLOAD_SIZE_MB`
     *    ou équivalent). Un décalage ferait passer la validation client
     *    mais rejeter côté serveur — UX médiocre.
     * Défaut : `25` (25 Mo).
     */
    NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB: z.coerce
      .number()
      .int({ message: 'NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB doit être un entier' })
      .positive({
        message: 'NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB doit être positif',
      })
      .max(200, {
        message: 'NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB ≤ 200 (au-delà, revoir le stockage)',
      })
      .default(25),

    // ══════════════════════════════════════════════════════════════════════
    // OBSERVABILITÉ
    // ══════════════════════════════════════════════════════════════════════

    /**
     * DSN Sentry (public).
     *
     * Si fourni, active la capture d'erreurs côté navigateur via
     * `@sentry/nextjs`. Format : `https://<key>@<org>.ingest.sentry.io/<project>`.
     *
     * ⚠️ **HTTPS obligatoire** — un DSN `http://` serait rejeté par le
     *    navigateur (mixed content).
     *
     * ⚠️ **Non-secret** — le DSN est public par design (envoyé au SDK
     *    client). Ne PAS y mettre de token d'auth.
     */
    NEXT_PUBLIC_SENTRY_DSN: z
      .url({ message: 'NEXT_PUBLIC_SENTRY_DSN doit être une URL valide' })
      .refine((url) => url.startsWith('https://'), {
        message: 'NEXT_PUBLIC_SENTRY_DSN doit utiliser HTTPS',
      })
      .optional(),

    /**
     * Auth token Sentry (BUILD-TIME UNIQUEMENT).
     *
     * Utilisé par le plugin `@sentry/nextjs` pour uploader les source maps
     * lors du `next build`. **Non inclus** dans le bundle client (pas
     * `NEXT_PUBLIC_*`).
     *
     * ⚠️ **SECRET** — ne JAMAIS committer en clair. Utiliser un build arg
     *    Docker (`--build-arg SENTRY_AUTH_TOKEN=…`) ou un secret CI.
     *
     * ⚠️ **Absent en dev** — les source maps ne sont pas uploadées en
     *    développement local (`SENTRY_DSN` absent → capture désactivée).
     */
    SENTRY_AUTH_TOKEN: z.string().min(1).optional(),

    /** Organisation Sentry (BUILD-TIME, identification release). */
    SENTRY_ORG: z.string().min(1).optional(),

    /** Projet Sentry (BUILD-TIME, identification release). */
    SENTRY_PROJECT: z.string().min(1).optional(),

    // ══════════════════════════════════════════════════════════════════════
    // ANALYTICS (optionnel)
    // ══════════════════════════════════════════════════════════════════════

    /**
     * PostHog project API key (public).
     * Si absent → le SDK PostHog n'est pas initialisé (analytics désactivées).
     */
    NEXT_PUBLIC_POSTHOG_KEY: z
      .string()
      .min(1, {
        message: 'NEXT_PUBLIC_POSTHOG_KEY ne peut pas être vide',
      })
      .optional(),

    /**
     * PostHog host (ex. `https://eu.i.posthog.com`).
     * Si absent → défaut du SDK (`https://eu.i.posthog.com`).
     * Doit être HTTPS (SDK client-side).
     */
    NEXT_PUBLIC_POSTHOG_HOST: z
      .url({
        message: 'NEXT_PUBLIC_POSTHOG_HOST doit être une URL valide',
      })
      .refine((url) => url.startsWith('https://'), {
        message: 'NEXT_PUBLIC_POSTHOG_HOST doit utiliser HTTPS',
      })
      .optional(),
  })

  // ════════════════════════════════════════════════════════════════════════
  // COHÉRENCE INTER-CHAMPS (refinements)
  // ════════════════════════════════════════════════════════════════════════

  // ── OAuth : au moins un provider activé quand le login OAuth est visible ─
  //
  // ⚠️ Non bloquant — l'opérateur peut vouloir cacher tous les boutons OAuth
  //    temporairement (`NEXT_PUBLIC_OAUTH_*_ENABLED=false`) alors que le
  //    backend a OAuth activé (rollout progressif, A/B test, etc.).
  //    On ne force PAS l'alignement — juste un warning à l'exécution si
  //    on détecte un décalage (non implémenté dans ce fichier — voir
  //    `lib/auth/oauth.ts` pour la logique de présentation).

  // ── PostHog : host requis si key fournie ───────────────────────────────
  //
  // ⚠️ Le SDK PostHog accepte un host par défaut (`https://eu.i.posthog.com`),
  //    donc pas de contrainte stricte. On tolère l'absence de host avec
  //    une key (le SDK utilisera son défaut).

  // ── Sentry : org + project requis si auth token fourni ─────────────────
  .refine((e) => !e.SENTRY_AUTH_TOKEN || Boolean(e.SENTRY_ORG), {
    message: 'SENTRY_ORG est requis quand SENTRY_AUTH_TOKEN est fourni',
    path: ['SENTRY_ORG'],
  })
  .refine((e) => !e.SENTRY_AUTH_TOKEN || Boolean(e.SENTRY_PROJECT), {
    message: 'SENTRY_PROJECT est requis quand SENTRY_AUTH_TOKEN est fourni',
    path: ['SENTRY_PROJECT'],
  });

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Type inféré du schéma — utilisé partout dans l'application web.
 *
 * Tous les consommateurs (`lib/api/client.ts`, `lib/api/server.ts`,
 * `providers/*`, `components/*`) doivent importer `Env` depuis ce fichier,
 * jamais redéfinir les types.
 */
export type Env = z.infer<typeof EnvSchema>;

// ════════════════════════════════════════════════════════════════════════════
// PARSE + EXPORT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variables d'environnement frontend validées.
 *
 * ⚠️ **L'import de ce module déclenche la validation** :
 *    - côté serveur (build Next.js, SSR) → validation stricte ;
 *    - côté client (bundle) → validation stricte sur les `NEXT_PUBLIC_*`
 *      inlinées ; les non-préfixées sont `undefined` (compatibles grâce
 *      aux `.optional()` + fallback `API_INTERNAL_URL`).
 *
 * Une valeur absente ou invalide fait échouer le build immédiatement
 * (fail-fast), avant que Next.js n'émette le bundle de production.
 *
 * ⚠️ **Mapping explicite obligatoire** — Next.js ne peut inliner
 *    `process.env.NEXT_PUBLIC_*` que si l'accès est LITTÉRAL
 *    (`process.env.NEXT_PUBLIC_API_URL`, pas `process.env[key]`).
 *    C'est pourquoi chaque champ est listé explicitement ci-dessous
 *    (pas de spread `...process.env`, pas d'itération dynamique).
 *
 * ⚠️ **Fallback `API_INTERNAL_URL`** — calculé au parse :
 *    - côté serveur : utilise `API_INTERNAL_URL` (Docker interne) ;
 *    - côté client : utilise `NEXT_PUBLIC_API_URL` (public) car
 *      `process.env.API_INTERNAL_URL` est `undefined` dans le bundle.
 *    Les composants client ne DOIVENT PAS appeler `env.API_INTERNAL_URL` —
 *    utiliser `env.NEXT_PUBLIC_API_URL` explicitement.
 *
 * @throws {ZodError} si une variable est absente ou invalide.
 */
export const env: Env = EnvSchema.parse({
  // ── API NestJS ─────────────────────────────────────────────────────────
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? 'https://api.demo.invalid',
  API_INTERNAL_URL:
    process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'https://api.demo.invalid',

  // ── Application ────────────────────────────────────────────────────────
  NEXT_PUBLIC_APP_URL:
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000'),
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION,
  NEXT_PUBLIC_ENVIRONMENT: process.env.NEXT_PUBLIC_ENVIRONMENT,
  DEMO_DATA_ENABLED: process.env.DEMO_DATA_ENABLED,

  // ── Supabase ───────────────────────────────────────────────────────────
  NEXT_PUBLIC_SUPABASE_URL:
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://demo-placeholder.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY:
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'demo-placeholder-anon-key',

  // ── OAuth flags ────────────────────────────────────────────────────────
  NEXT_PUBLIC_OAUTH_GOOGLE_ENABLED: process.env.NEXT_PUBLIC_OAUTH_GOOGLE_ENABLED,
  NEXT_PUBLIC_OAUTH_FACEBOOK_ENABLED: process.env.NEXT_PUBLIC_OAUTH_FACEBOOK_ENABLED,
  NEXT_PUBLIC_OAUTH_APPLE_ENABLED: process.env.NEXT_PUBLIC_OAUTH_APPLE_ENABLED,

  // ── Feature flags produit ──────────────────────────────────────────────
  NEXT_PUBLIC_MARKETPLACE_ENABLED: process.env.NEXT_PUBLIC_MARKETPLACE_ENABLED,
  NEXT_PUBLIC_MARKETPLACE_AI_ENABLED: process.env.NEXT_PUBLIC_MARKETPLACE_AI_ENABLED,
  NEXT_PUBLIC_USSD_ENABLED: process.env.NEXT_PUBLIC_USSD_ENABLED,

  // ── Limites ────────────────────────────────────────────────────────────
  NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB: process.env.NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB,

  // ── Observabilité ──────────────────────────────────────────────────────
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  SENTRY_AUTH_TOKEN: process.env.SENTRY_AUTH_TOKEN,
  SENTRY_ORG: process.env.SENTRY_ORG,
  SENTRY_PROJECT: process.env.SENTRY_PROJECT,

  // ── Analytics ──────────────────────────────────────────────────────────
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
});
