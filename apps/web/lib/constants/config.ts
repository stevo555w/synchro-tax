/**
 * Rôle : **Catalogue centralisé des constantes de configuration UI** du
 * frontend Next.js. Agrège (1) les valeurs dérivées de `env.ts` (URLs,
 * flags, limites) et (2) les constantes UI hardcodées (pagination,
 * timings, formats de date). Ce fichier est la **source de vérité unique**
 * pour toute valeur de configuration consommée par les composants et
 * hooks — aucun composant ne doit lire `process.env` ou `env.ts`
 * directement pour ces valeurs.
 *
 * ⚠️ **Ne JAMAIS importer `process.env` directement dans un composant** —
 *    toujours passer par `APP`, `API`, `FEATURES`, etc. exportés ici. Un
 *    accès `process.env.X` côté client retourne `undefined` si `X` n'est
 *    pas préfixée `NEXT_PUBLIC_*`, créant des bugs silencieux d'hydratation.
 *
 * ⚠️ **Séparation env / constantes UI** :
 *      - `env.ts` (lib/types/env.ts) = validation + valeurs injectables.
 *      - `config.ts` (ce fichier) = consommation + constantes pures + helpers
 *        dérivés (ex. `OAUTH_PROVIDERS` = liste filtrée selon les flags).
 *
 *    Un composant importe `config.ts`, jamais `env.ts` directement.
 *
 * ⚠️ **Client & serveur** — ce fichier est importable partout (Server
 *    Components, Client Components, BFF, Server Actions). `env` est
 *    validé une fois à l'import ; les constantes UI sont pures et
 *    identiques des deux côtés (pas de mismatch d'hydratation).
 *
 * Dépend de :
 *   - `zod` (via `env.ts` — validation au build)
 *   - `../types/env.ts` (`env` — valeurs injectables)
 *   - `../../i18n/routing.ts` (`Locale` — type union pour `LOCALES`)
 *
 * Utilisé par (liste non exhaustive) :
 *   - `lib/api/client.ts` — `API.url` (baseUrl fetch navigateur)
 *   - `lib/api/server.ts` — `API.internalUrl` (SSR/BFF, Docker interne)
 *   - `lib/api/errors.ts` — `APP.environment` (verbosité erreurs)
 *   - `lib/auth/permissions.ts` — n/a (pas de dépendance)
 *   - `lib/auth/session.ts` — `COOKIE.sessionName`
 *   - `lib/format/date.ts` — `DATE_FORMATS`
 *   - `lib/format/money.ts` — `SUPPORTED_CURRENCIES`
 *   - `lib/hooks/use-debounce.ts` — `UI.debounceMs`
 *   - `lib/hooks/use-pagination.ts` — `PAGINATION`
 *   - `providers/app-providers.tsx` — `FEATURES`, `APP`
 *   - `components/common/permission-gate.tsx` — n/a
 *   - `components/form/file-uploader.tsx` — `UPLOAD`
 *   - `components/auth/login-form.tsx` — `OAUTH_PROVIDERS`, `FEATURES.oauth`
 *   - `components/layout/app-header.tsx` — `APP`, `LOCALES`
 *   - `components/layout/locale-switcher.tsx` — `LOCALES`
 *   - `components/layout/app-footer.tsx` — `APP`
 *   - `app/[locale]/(app)/error.tsx` — `APP.environment`
 *   - `app/api/auth/logout/route.ts` — `COOKIE.sessionName`
 *   - `proxy.ts` — `COOKIE.sessionName` (lecture cookie pour matcher)
 *
 * ⚠️ **Sync backend** — les constantes marquées `SYNC-BACKEND` doivent
 *    rester alignées avec `apps/api/src/config/configuration.ts`. Un
 *    décalage silencieux (ex. nom de cookie changé côté API sans
 *    propager au frontend) casse l'authentification.
 *
 * Migrations d'origine :
 *   - `0001_foundation` (reference : locales, currencies, countries)
 *   - `0002_identity` (session cookie, OAuth providers)
 *   - `0018_commerce_payroll` (product_types, marketplace)
 *   - `0024_organization_marketplace` (v_public_organizations)
 */

import type { Locale } from '../../i18n/routing';
import { env } from '../types/env';

// ════════════════════════════════════════════════════════════════════════════
// APPLICATION — identité et environnement
// ════════════════════════════════════════════════════════════════════════════

/**
 * Métadonnées publiques de l'application.
 *
 * ⚠️ **Dérivé de `env`** — aucune valeur hardcodée sauf les booléens
 *    dérivés (`isProduction`, etc.). Modifier `.env.local` propage
 *    partout sans toucher ce fichier.
 *
 * ⚠️ **`isProduction` / `isDevelopment` / `isStaging`** — utiles pour
 *    activer des comportements conditionnels (logs debug, badges UI,
 *    capture Sentry). Ex. dans `app/[locale]/(app)/error.tsx` :
 *    `{!APP.isProduction && <pre>{error.stack}</pre>}`.
 */
export const APP = {
  /** Nom affiché (header, footer, métadonnées SEO). Défaut : `GUC`. */
  name: env.NEXT_PUBLIC_APP_NAME,
  /** Version sémantique (footer, `/about`). Sync avec `package.json`. */
  version: env.NEXT_PUBLIC_APP_VERSION,
  /** URL publique du frontend (liens absolus, SEO). Sans slash final. */
  url: env.NEXT_PUBLIC_APP_URL,
  /** Environnement courant (`development` | `staging` | `production`). */
  environment: env.NEXT_PUBLIC_ENVIRONMENT,
  /** Vrai si `NEXT_PUBLIC_ENVIRONMENT=production`. */
  isProduction: env.NEXT_PUBLIC_ENVIRONMENT === 'production',
  /** Vrai si `NEXT_PUBLIC_ENVIRONMENT=development`. */
  isDevelopment: env.NEXT_PUBLIC_ENVIRONMENT === 'development',
  /** Vrai si `NEXT_PUBLIC_ENVIRONMENT=staging`. */
  isStaging: env.NEXT_PUBLIC_ENVIRONMENT === 'staging',
} as const;

// ════════════════════════════════════════════════════════════════════════════
// API NESTJS — URLs
// ════════════════════════════════════════════════════════════════════════════

/**
 * URLs de l'API NestJS.
 *
 * ⚠️ **`url`** — à utiliser partout où un composant CLIENT fait un
 *    `fetch` (barrel `lib/api/client.ts`). CORS activé côté API via
 *    `CORS_ORIGINS`.
 *
 * ⚠️ **`internalUrl`** — à utiliser UNIQUEMENT côté serveur (Server
 *    Components, BFF `/app/api/*`, Server Actions). Bénéficie du DNS
 *    Docker interne en production (`http://guc-api:3001`) — pas de
 *    sortie TLS, latence réduite.
 *
 *    ⚠️ **Ne JAMAIS appeler `API.internalUrl` depuis un composant
 *       marqué `'use client'`** — la variable `API_INTERNAL_URL` est
 *       `undefined` côté client (Next.js n'inline que les `NEXT_PUBLIC_*`),
 *       donc `API.internalUrl` vaudra `API.url` (fallback au parse).
 *       Mais c'est du bruit — utiliser directement `API.url` côté client.
 */
export const API = {
  /** URL publique (navigateur → API). Utilisable partout. */
  url: env.NEXT_PUBLIC_API_URL,
  /**
   * URL interne (serveur → API, réseau Docker). **Serveur uniquement.**
   * Fallback sur `env.NEXT_PUBLIC_API_URL` si `API_INTERNAL_URL` absent
   * (dev local sans Docker).
   */
  internalUrl: env.API_INTERNAL_URL,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// COOKIE — session
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration des cookies d’authentification.
 *
 * ⚠️ **`sessionName` DOIT être identique à `SESSION_COOKIE_NAME` du
 *    backend** (`apps/api/src/config/env.ts`, défaut `guc_session`).
 *    Le backend pose ce cookie avec `httpOnly: true` — le frontend
 *    JavaScript **ne peut PAS le lire** (protection XSS). Il est utilisé :
 *      - côté serveur (BFF, Server Actions) pour le forwarder au backend
 *        dans l'en-tête `Cookie`.
 *      - pour construire l'appel `/api/auth/logout` (le BFF renvoie un
 *        `Set-Cookie` expiré qui supprime le cookie httpOnly).
 *
 * ⚠️ **Ne PAS tenter `document.cookie`** — le cookie est `httpOnly`,
 *    invisible côté JS. La session est portée par l'en-tête `Cookie`
 *    envoyé automatiquement par le navigateur à chaque requête vers
 *    `NEXT_PUBLIC_API_URL`.
 *
 * ⚠️ **Changement de nom** — modifier `SESSION_COOKIE_NAME` côté API
 *    ET `COOKIE.sessionName` ici. Un décalage casse la propagation du
 *    cookie via le BFF (`app/api/auth/*`).
 */
export const COOKIE = {
  /** Nom du cookie de session. Sync avec `SESSION_COOKIE_NAME` backend. */
  sessionName: 'guc_session',
  /**
   * Identifiant persistant de navigateur pour les BFF login/MFA.
   * Ce cookie n'est pas une preuve d'authentification et n'est pas partagé
   * entre les devices/clients installés.
   */
  deviceIdName: 'guc_device_id',
} as const;

// ════════════════════════════════════════════════════════════════════════════
// PAGINATION — valeurs par défaut des listes et tables
// ════════════════════════════════════════════════════════════════════════════

/**
 * Valeurs de pagination standardisées.
 *
 * ⚠️ **Aligné avec le backend** — les endpoints keyset-paginés (`invoices`,
 *    `catalog-items`, `journal-entries`, etc.) acceptent un `limit`
 *    max 100. Un client qui demande `limit=1000` reçoit 400
 *    `VALIDATION_ERROR`.
 *
 * ⚠️ **`pageSizeOptions`** — les valeurs affichées dans le sélecteur
 *    « lignes par page » (`data-table-view-options.tsx`). Cohérentes avec
 *    `maxPageSize` (aucune option > max).
 */
export const PAGINATION = {
  /** Taille de page par défaut (50 lignes — compromis UX/perf). */
  defaultPageSize: 50,
  /** Options du sélecteur « lignes par page » (ordre croissant). */
  pageSizeOptions: [10, 20, 50, 100, 200] as const,
  /** Taille maximale autorisée (sync avec le backend — `limit ≤ 200`). */
  maxPageSize: 200,
} as const;

/**
 * Type union des tailles de page autorisées.
 * Utilisé par `<DataTable />` pour typer la prop `pageSize`.
 */
export type PageSize = (typeof PAGINATION.pageSizeOptions)[number];

// ════════════════════════════════════════════════════════════════════════════
// UPLOAD — limites et types MIME acceptés
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration des uploads de fichiers (documents, avatars, pièces).
 *
 * ⚠️ **`maxSizeMb` DOIT être ≤ la limite backend** — un décalage ferait
 *    passer la validation client (`file.size <= UPLOAD.maxSizeBytes`)
 *    mais échouer côté serveur après l'upload complet (gaspillage de
 *    bande passante + UX frustrante « échec après 30 s d'upload »).
 *
 * ⚠️ **MIME types** — la liste `acceptedMimeTypes` est utilisée par
 *    `<FileUploader />` (`accept` attribute + validation JS). Le backend
 *    a SA propre validation (`documents_mime_type_check` — PDF, images
 *    uniquement). Cette liste doit rester un **sous-ensemble** de ce que
 *    le backend accepte (jamais l'inverse).
 */
export const UPLOAD = {
  /** Taille max en Mo (dérivé de `env.NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB`). */
  maxSizeMb: env.NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB,
  /** Taille max en octets (calculée une fois — évite les multiplications). */
  maxSizeBytes: env.NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB * 1024 * 1024,
  /** MIME types acceptés (utilisés par `<FileUploader accept="...">`). */
  acceptedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const,
  /** Extensions affichées dans l'UI (« PDF, JPG, PNG, WEBP »). */
  acceptedExtensions: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'] as const,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// UI — timings, transitions, seuils
// ════════════════════════════════════════════════════════════════════════════

/**
 * Constantes temporelles et comportementales de l'UI.
 *
 * ⚠️ **Ces valeurs sont volontairement hardcodées** (pas d'env) — elles
 *    relèvent du design system, pas du déploiement. Les changer est une
 *    décision produit, pas une opération DevOps.
 */
export const UI = {
  /**
   * Délai de debounce pour les champs de recherche.
   * Utilisé par `useDebounce()` — 300 ms = seuil de perception humaine
   * (une frappe rapide ne déclenche qu'un seul appel réseau).
   */
  debounceMs: 300,

  /** Durée d'affichage des toasts (5 s — standard UX). */
  toastDurationMs: 5000,

  /** Délai minimum d'affichage du skeleton (évite le flash sur cache chaud). */
  skeletonMinMs: 200,

  /** Durée des transitions CSS (fade, slide) en ms. */
  transitionMs: 200,

  /**
   * Nombre de tentatives automatiques sur erreur réseau (fetch).
   * 2 = 3 tentatives au total (1 initiale + 2 retries).
   * ⚠️ N'affecte PAS les 4xx (pas de retry — c'est une décision client).
   */
  fetchRetries: 2,

  /**
   * Délai entre deux retries (backoff linéaire — pas exponentiel pour
   * éviter les attentes longues en UI). 500 ms, 1 s.
   */
  fetchRetryDelayMs: 500,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FEATURES — feature flags produit (dérivés de env)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Feature flags produit — dérivés de `env` et exposés en un seul objet.
 *
 * ⚠️ **Toutes les valeurs sont des booléens purs** — pas de `undefined`,
 *    pas de string. Simplifie les conditions (`if (FEATURES.marketplace)`,
 *    `{FEATURES.oauth.google && <GoogleButton />}`).
 *
 * ⚠️ **Ces flags ne sont PAS de la sécurité** — un flag `false` ne
 *    protège PAS un endpoint. Les vrais garde-fous sont côté API
 *    (`OAUTH_ENABLED`, permissions, RLS). Un utilisateur qui forge une
 *    requête HTTP directe contourne les flags frontend.
 */
export const FEATURES = {
  /**
   * Boutons OAuth par provider (login/register pages).
   *
   * ⚠️ **Doit être aligné avec la config API** — `OAUTH_ENABLED=true` +
   *    `<PROVIDER>_CLIENT_ID` côté API. Un bouton visible avec un
   *    provider non configuré → 404 `oauth.provider_disabled` au clic.
   */
  oauth: {
    google: env.NEXT_PUBLIC_OAUTH_GOOGLE_ENABLED,
    facebook: env.NEXT_PUBLIC_OAUTH_FACEBOOK_ENABLED,
    apple: env.NEXT_PUBLIC_OAUTH_APPLE_ENABLED,
  },
  /** Menu + routes `/marketplace/*` + page publique `/organizations/marketplace`. */
  marketplace: env.NEXT_PUBLIC_MARKETPLACE_ENABLED,
  /** Bouton « Suggérer un type » (assistant IA classification produit). */
  marketplaceAi: env.NEXT_PUBLIC_MARKETPLACE_AI_ENABLED,
  /** Documentation utilisateur USSD (`/ussd`, aide). */
  ussd: env.NEXT_PUBLIC_USSD_ENABLED,
} as const;

/**
 * Liste des providers OAuth actuellement activés (flags `FEATURES.oauth.*`).
 *
 * ⚠️ **Dérivé** — ne PAS hardcoder cette liste. Un provider ajouté dans
 *    `env.ts` + `FEATURES.oauth` + `OAUTH_PROVIDERS` ici + `OAuthProvider`
 *    type (backend) reste synchrone.
 *
 * Utilisé par `<LoginForm />` / `<RegisterForm />` pour itérer sur les
 * boutons OAuth (`OAUTH_PROVIDERS.map((provider) => <OAuthButton />)`).
 */
export const OAUTH_PROVIDERS = (['google', 'facebook', 'apple'] as const).filter(
  (provider) => FEATURES.oauth[provider],
);

/** Type union des providers OAuth exposés par le frontend. */
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

// ════════════════════════════════════════════════════════════════════════════
// LOCALES — i18n (SYNC-BACKEND routing.ts)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Métadonnées UI par locale supportée.
 *
 * ⚠️ **Sync avec `apps/web/i18n/routing.ts`** (`routing.locales`) — un
 *    `satisfies Record<Locale, …>` garantit au compile-time que toutes
 *    les locales déclarées dans `routing` sont couvertes ici. Ajouter
 *    une locale dans `routing.ts` sans l'ajouter ici **casse le build**
 *    TypeScript (fail-fast).
 *
 * ⚠️ **`sg` (Sängö)** — présent en DB (`locales` seed 001) mais **PAS
 *    dans `routing.locales`** (pas de traduction). Un user `sg` tombe
 *    sur `fr` via fallback `hasLocale()` — comportement attendu.
 *
 * Utilisé par :
 *   - `<LocaleSwitcher />` (header) — itère sur `Object.entries(LOCALES)`.
 *   - `app/[locale]/layout.tsx` — `dir={LOCALES[locale].rtl ? 'rtl' : 'ltr'}`.
 *   - Métadonnées SEO (`hreflang` alternates).
 */
export const LOCALES = {
  fr: { label: 'Français', nativeLabel: 'Français', rtl: false, flag: '🇫🇷' },
  en: { label: 'Anglais', nativeLabel: 'English', rtl: false, flag: '🇬🇧' },
  es: { label: 'Espagnol', nativeLabel: 'Español', rtl: false, flag: '🇪🇸' },
  pt: { label: 'Portugais', nativeLabel: 'Português', rtl: false, flag: '🇵🇹' },
  ar: { label: 'Arabe', nativeLabel: 'العربية', rtl: true, flag: '🇸🇦' },
  sg: { label: 'Sängö', nativeLabel: 'Sängö', rtl: false, flag: '🇨🇲' },
} as const satisfies Record<
  Locale,
  { label: string; nativeLabel: string; rtl: boolean; flag: string }
>;

// ════════════════════════════════════════════════════════════════════════════
// DEVISES — supportées par l'app (SYNC-BACKEND currencies seed 001)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Devises supportées (codes ISO 4217).
 *
 * ⚠️ **Sync avec le seed `001_reference_data.sql`** — 4 devises :
 *    - `XAF` : Franc CFA BEAC (CEMAC, `minor_unit=0`)
 *    - `XOF` : Franc CFA BCEAO (UEMOA, `minor_unit=0`)
 *    - `EUR` : Euro (`minor_unit=2`)
 *    - `USD` : Dollar US (`minor_unit=2`)
 *
 * ⚠️ **`minor_unit`** — nombre de décimales. XAF/XOF = 0 (pas de
 *    centimes), EUR/USD = 2. Utilisé par `lib/format/money.ts` pour
 *    l'arrondi (`Intl.NumberFormat` le gère, mais utile pour les
 *    calculs intermédiaires).
 *
 * Utilisé par :
 *   - `<MoneyInput />` (sélecteur de devise).
 *   - `lib/format/money.ts` (`Intl.NumberFormat`).
 *   - Formulaires `catalog-items` (devise du prix).
 */
export const SUPPORTED_CURRENCIES = [
  { code: 'XAF', label: 'Franc CFA (BEAC)', minorUnit: 0 },
  { code: 'XOF', label: 'Franc CFA (BCEAO)', minorUnit: 0 },
  { code: 'EUR', label: 'Euro', minorUnit: 2 },
  { code: 'USD', label: 'Dollar des États-Unis', minorUnit: 2 },
] as const;

/** Type union des codes de devise supportés. */
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]['code'];

/** Devise par défaut (alignée sur `countries.default_currency` CEMAC). */
export const DEFAULT_CURRENCY: CurrencyCode = 'XAF';

// ════════════════════════════════════════════════════════════════════════════
// PAYS CEMAC — données statiques de référence
// ════════════════════════════════════════════════════════════════════════════

/**
 * Pays CEMAC (6 États) — données statiques pour dropdowns et fallbacks.
 *
 * ⚠️ **Source de vérité runtime** — l'API `/v1/reference/countries/enabled`
 *    (`@Public()`) retourne la liste complète (6 pays) à charger
 *    dynamiquement. Cette constante sert de :
 *      - **fallback build-time** (SSR initial, dropdown statique) ;
 *      - **référence** pour les codes pays utilisés en dur (ex.
 *        `<PhoneInput country="CM" />` par défaut) ;
 *      - **test fixture** (mocks).
 *
 * ⚠️ **Sync avec `001_reference_data.sql`** — toute modification du
 *    seed DOIT être répercutée ici. Un écart produit des dropdowns
 *    décalés (ex. nouveau pays CEMAC non listé dans l'UI).
 *
 * ⚠️ **`phonePrefix`** — utilisé par `lib/format/phone.ts` pour
 *    pré-remplir le sélecteur d'indicatif. Les 6 pays CEMAC partagent
 *    des préfixes différents (+237 CM, +236 CF, +235 TD, +242 CG,
 *    +240 GQ, +241 GA).
 */
export const CEMAC_COUNTRIES = [
  {
    code: 'CM',
    nameFr: 'Cameroun',
    nameEn: 'Cameroon',
    phonePrefix: '+237',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Douala',
  },
  {
    code: 'CF',
    nameFr: 'République centrafricaine',
    nameEn: 'Central African Republic',
    phonePrefix: '+236',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Bangui',
  },
  {
    code: 'TD',
    nameFr: 'Tchad',
    nameEn: 'Chad',
    phonePrefix: '+235',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Ndjamena',
  },
  {
    code: 'CG',
    nameFr: 'Congo',
    nameEn: 'Republic of the Congo',
    phonePrefix: '+242',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Brazzaville',
  },
  {
    code: 'GQ',
    nameFr: 'Guinée équatoriale',
    nameEn: 'Equatorial Guinea',
    phonePrefix: '+240',
    defaultCurrency: 'XAF',
    defaultLocale: 'es',
    timezone: 'Africa/Malabo',
  },
  {
    code: 'GA',
    nameFr: 'Gabon',
    nameEn: 'Gabon',
    phonePrefix: '+241',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Libreville',
  },
] as const;

/** Type union des codes pays CEMAC (`CM` | `CF` | `TD` | `CG` | `GQ` | `GA`). */
export type CemacCountryCode = (typeof CEMAC_COUNTRIES)[number]['code'];

/** Pays par défaut (Cameroun — fondation historique de GUC). */
export const DEFAULT_COUNTRY: CemacCountryCode = 'CM';

// ════════════════════════════════════════════════════════════════════════════
// FORMATS DE DATE — utilisables directement par date-fns
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formats de date standardisés (compatibles `date-fns/format`).
 *
 * ⚠️ **Tous les formats utilisent la locale `fr`** comme référence
 *    (`dd MMMM yyyy` → « 2 novembre 2026 »). Pour le formatage
 *    localisé, `lib/format/date.ts` combine ces formats avec
 *    `LOCALES[locale].nativeLabel` via `date-fns/locale`.
 *
 * ⚠️ **ISO 8601 strict** (`iso`) — à utiliser pour les payloads API
 *    (jamais pour l'affichage). Le backend retourne toujours du
 *    `timestamptz` sérialisé en ISO 8601 (`new Date().toISOString()`).
 */
export const DATE_FORMATS = {
  /** Format court : `02/11/2026`. */
  short: 'dd/MM/yyyy',
  /** Format long : `2 novembre 2026`. */
  long: 'dd MMMM yyyy',
  /** Date + heure : `02/11/2026 14:30`. */
  dateTime: 'dd/MM/yyyy HH:mm',
  /** Heure seule : `14:30`. */
  time: 'HH:mm',
  /** Mois + année : `novembre 2026`. */
  monthYear: 'MMMM yyyy',
  /** ISO 8601 complet : `2026-11-02T14:30:00.000Z`. */
  iso: "yyyy-MM-dd'T'HH:mm:ss.SSSxxx",
  /** Date ISO seule : `2026-11-02` (pour `<input type="date">`). */
  isoDate: 'yyyy-MM-dd',
} as const;

/**
 * Fuseau horaire par défaut (utilisé par `lib/format/date.ts` si
 * `timeZone` n'est pas fourni).
 *
 * ⚠️ **Dette V1.5** — hardcodé `Africa/Douala` (Cameroun). Les 6 pays
 *    CEMAC partagent UTC+1 (WAT), donc pas de bug fonctionnel. Pour
 *    un user hors CEMAC (diaspora consultant une org camerounaise),
 *    lire le fuseau depuis `countries.timezone` via l'org active.
 */
export const DEFAULT_TIMEZONE = 'Africa/Douala';

// ════════════════════════════════════════════════════════════════════════════
// EXPORT GLOBAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Objet unique regroupant toutes les constantes de configuration.
 *
 * ⚠️ **Préférer les imports ciblés** — `import { APP } from '@/lib/constants/config'`
 *    plutôt que `import { CONFIG }`. Le tree-shaking Next.js élimine les
 *    exports non utilisés — un import ciblé ne bundle que ce qui est
 *    nécessaire. Le barrel `CONFIG` peut bundler TOUTES les constantes
 *    (y compris `CEMAC_COUNTRIES`, ~1 KB) même si un composant n'en
 *    utilise qu'une seule.
 *
 * ⚠️ **Exception** — le barrel est utile pour les tests
 *    (`import { CONFIG } from '@/lib/constants/config'` +
 *    `vi.mock(...)`), ou pour la documentation (une seule référence).
 */
export const CONFIG = {
  APP,
  API,
  COOKIE,
  PAGINATION,
  UPLOAD,
  UI,
  FEATURES,
  OAUTH_PROVIDERS,
  LOCALES,
  SUPPORTED_CURRENCIES,
  DEFAULT_CURRENCY,
  CEMAC_COUNTRIES,
  DEFAULT_COUNTRY,
  DATE_FORMATS,
  DEFAULT_TIMEZONE,
} as const;
