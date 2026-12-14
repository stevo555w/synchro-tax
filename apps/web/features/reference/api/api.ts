/**
 * Rôle : **Façade API des référentiels** — point d’entrée unique pour
 * les appels HTTP de `features/reference/`. Chaque fonction encapsule :
 *
 *   1. Le chemin `/v1/reference/...` exact du contrôleur NestJS.
 *   2. La méthode HTTP déclarée par l’API (GET, POST, PATCH ou DELETE).
 *   3. Le type du body, des paramètres et de la réponse issus de
 *      `@workspace/contracts`.
 *
 * ⚠️ **Périmètre des ressources** :
 *   - `countries` : liste paginée, activés, CEMAC, détail par code,
 *     création, modification partielle et suppression.
 *   - `currencies` : liste paginée, activées, détail par code, CRUD.
 *   - `locales` : liste paginée, activées, détail par code, CRUD.
 *   - `taxAuthorities` : liste paginée, filtre par pays, détail par code
 *     ou UUID, CRUD.
 *   - `taxCentres` : liste générale plafonnée, liste scoppée paginée par
 *     curseur, détail par UUID et CRUD.
 *   - `identifierSchemes` : liste paginée, filtre par pays, détail par
 *     code, CRUD.
 *   - `platformOrganizations` : options minimales paginées pour les formulaires
 *     plateforme; seules les organisations actives sont retournées.
 *   - `exchangeRates` : liste paginée, lecture du dernier taux connu et
 *     conversion d’un montant.
 *
 * ⚠️ **Accès / authentification** :
 *   - La lecture des locales, ainsi que les lectures `enabled` des pays
 *     et devises, sont publiques.
 *   - Les autres lectures nécessitent une session.
 *   - Les créations, mises à jour et suppressions sont réservées à un
 *     rôle plateforme actif.
 *   - Les catégories comptables relèvent de la feature `accounting`;
 *     les options d'organisation nécessitent `platform.manage_users`.
 *   - Les requêtes sont envoyées via `http`, qui inclut le cookie de
 *     session lorsque le navigateur en possède un.
 *
 * ⚠️ **Pas de logique métier** — cette façade ne transforme pas les
 *    données et ne gère ni cache, ni toast, ni navigation. Ces
 *    responsabilités appartiennent aux hooks et aux composants.
 *
 * ⚠️ **Taux de change en ajout seulement** — aucun endpoint HTTP de
 *    création, mise à jour, suppression ou synchronisation n’est exposé
 *    par `ExchangeRatesController`. L’écriture est réservée au worker
 *    serveur; ne pas fabriquer de méthode cliente pour le sync.
 *
 * ⚠️ **Suppression HTTP 204** — les fonctions `delete` résolvent à
 *    `void`, sans objet de réponse.
 *
 * Dépend de :
 *   - `@/lib/api/client` (`http`)
 *   - `@workspace/contracts` (requêtes et réponses générées depuis OpenAPI)
 *
 * Utilisé par :
 *   - `features/reference/hooks/` (hooks TanStack Query)
 *
 * Migrations d’origine : `0004_reference_data`,
 *   `0011_row_level_security`, `0013_cemac_multicountry`,
 *   `0014_multicurrency`.
 */

import type {
  ConvertAmountRequest,
  ConvertAmountResponse,
  CountriesControllerListQuery,
  CountriesControllerListResponse,
  CreateCountryRequest,
  CountryResponse,
  CurrenciesControllerListQuery,
  CurrenciesControllerListResponse,
  CreateCurrencyRequest,
  CurrencyResponse,
  ExchangeRatesControllerGetRateQuery,
  ExchangeRatesControllerGetRateResponse,
  ExchangeRateResponse,
  ExchangeRatesControllerListAvailablePairsQuery,
  ExchangeRatesControllerListAvailablePairsResponse,
  ExchangeRatesControllerListQuery,
  ExchangeRatesControllerListResponse,
  IdentifierSchemesControllerListQuery,
  IdentifierSchemesControllerListResponse,
  IdentifierSchemesControllerListByCountryResponse,
  CreateIdentifierSchemeRequest,
  IdentifierSchemeResponse,
  LocalesControllerListQuery,
  LocalesControllerListResponse,
  CreateLocaleRequest,
  LocaleResponse,
  TaxAuthoritiesControllerListQuery,
  TaxAuthoritiesControllerListResponse,
  TaxAuthoritiesControllerListByCountryResponse,
  CreateTaxAuthorityRequest,
  TaxAuthorityResponse,
  TaxCentresControllerListQuery,
  TaxCentresControllerListResponse,
  TaxCentresControllerFindByAuthorityQuery,
  TaxCentresControllerFindByAuthorityResponse,
  CreateTaxCentreRequest,
  TaxCentreResponse,
  UpdateCountryRequest,
  UpdateCurrencyRequest,
  UpdateIdentifierSchemeRequest,
  UpdateLocaleRequest,
  UpdateTaxAuthorityRequest,
  UpdateTaxCentreRequest,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND
// ════════════════════════════════════════════════════════════════════════════

/**
 * Chemins backend déclarés par les contrôleurs `reference`.
 *
 * Chaque chemin est relatif à l’origine API configurée dans
 * `@/lib/api/client`. Les méthodes `by*` encodent leur segment de chemin
 * avec `encodeURIComponent` afin qu’un identifiant fourni par le caller
 * ne puisse pas modifier la structure de l’URL.
 *
 * Les propriétés collection sont des chemins partagés entre les méthodes
 * GET/POST; les chemins auxiliaires sont ceux de leurs routes NestJS
 * spécifiques. Tous les chemins statiques des contrôleurs (`enabled`,
 * `cemac`, `country/...`, `code/...`, `authority/...`, `rate`, `convert`)
 * sont construits séparément des chemins dynamiques (`:code`, `:id`).
 */
const REFERENCE_BACKEND = {
  countries: {
    /**
     * Racine de `CountriesController`.
     *
     * - `GET` — liste filtrée et paginée (session requise).
     * - `POST` — création (session + rôle plateforme, HTTP 201).
     */
    collection: '/v1/reference/countries',
    /**
     * `GET /enabled` — pays activés; route publique et non paginée.
     * Doit rester distincte de `byCode`, car `enabled` est un segment
     * statique réservé par le contrôleur.
     */
    enabled: '/v1/reference/countries/enabled',
    /**
     * `GET /cemac` — pays membres de la CEMAC; session requise et réponse
     * non paginée. Ce chemin est réservé avant la route dynamique `:code`.
     */
    cemac: '/v1/reference/countries/cemac',
    /**
     * `GET`, `PATCH` ou `DELETE /:code` — ressource pays identifiée par
     * son code ISO 3166-1 alpha-2.
     *
     * @param code Code ISO alpha-2, normalement deux lettres majuscules.
     * @returns Chemin avec le segment encodé.
     */
    byCode: (code: string) => `/v1/reference/countries/${encodeURIComponent(code)}`,
  },
  currencies: {
    /**
     * Racine de `CurrenciesController`.
     *
     * - `GET` — liste filtrée et paginée (session requise).
     * - `POST` — création d’une devise (session + rôle plateforme, HTTP 201).
     */
    collection: '/v1/reference/currencies',
    /**
     * `GET /enabled` — devises activées; route publique et non paginée.
     * Segment statique réservé avant le paramètre dynamique `:code`.
     */
    enabled: '/v1/reference/currencies/enabled',
    /**
     * `GET`, `PATCH` ou `DELETE /:code` — ressource devise identifiée
     * par son code ISO 4217 alpha-3.
     *
     * @param code Code devise ISO 4217 (ex. `XAF`).
     * @returns Chemin avec le segment encodé.
     */
    byCode: (code: string) => `/v1/reference/currencies/${encodeURIComponent(code)}`,
  },
  locales: {
    /**
     * Racine de `LocalesController`.
     *
     * - `GET` — liste filtrée et paginée (publique).
     * - `POST` — création (session + rôle plateforme, HTTP 201).
     */
    collection: '/v1/reference/locales',
    /**
     * `GET /enabled` — locales activées; route publique et non paginée.
     * Segment statique réservé avant le paramètre dynamique `:code`.
     */
    enabled: '/v1/reference/locales/enabled',
    /**
     * `GET`, `PATCH` ou `DELETE /:code` — locale identifiée par le code
     * ISO 639 en minuscules.
     *
     * @param code Code de locale (ex. `fr` ou `swa`).
     * @returns Chemin avec le segment encodé.
     */
    byCode: (code: string) => `/v1/reference/locales/${encodeURIComponent(code)}`,
  },
  taxAuthorities: {
    /**
     * Racine de `TaxAuthoritiesController`.
     *
     * - `GET` — liste filtrée et paginée (session requise).
     * - `POST` — création (session + rôle plateforme, HTTP 201).
     */
    collection: '/v1/reference/tax-authorities',
    /**
     * `GET /country/:countryCode` — administrations d’un pays, sans
     * pagination; session requise. Route statique distincte de `/:id`.
     *
     * @param countryCode Code pays ISO alpha-2 (ex. `CM`).
     * @returns Chemin avec le segment encodé.
     */
    byCountry: (countryCode: string) =>
      `/v1/reference/tax-authorities/country/${encodeURIComponent(countryCode)}`,
    /**
     * `GET /code/:code` — détail par code technique global; session
     * requise. Route distincte de `/:id` (UUID).
     *
     * @param code Code technique global (ex. `cm_dgi`).
     * @returns Chemin avec le segment encodé.
     */
    byCode: (code: string) => `/v1/reference/tax-authorities/code/${encodeURIComponent(code)}`,
    /**
     * `GET`, `PATCH` ou `DELETE /:id` — ressource identifiée par UUID.
     *
     * @param id UUID de l’administration fiscale.
     * @returns Chemin avec le segment encodé.
     */
    byId: (id: string) => `/v1/reference/tax-authorities/${encodeURIComponent(id)}`,
  },
  taxCentres: {
    /**
     * Racine de `TaxCentresController`.
     *
     * - `GET` — liste plafonnée filtrable (session requise).
     * - `POST` — création (session + rôle plateforme, HTTP 201).
     */
    collection: '/v1/reference/tax-centres',
    /**
     * `GET /authority/:authorityId` — centres d’une administration,
     * liste non paginée; session requise. Route statique distincte de `/:id`.
     *
     * @param authorityId UUID de l’administration parente.
     * @returns Chemin avec le segment encodé.
     */
    byAuthority: (authorityId: string) =>
      `/v1/reference/tax-centres/authority/${encodeURIComponent(authorityId)}`,
    /**
     * `GET`, `PATCH` ou `DELETE /:id` — centre identifié par UUID.
     *
     * @param id UUID du centre fiscal.
     * @returns Chemin avec le segment encodé.
     */
    byId: (id: string) => `/v1/reference/tax-centres/${encodeURIComponent(id)}`,
  },
  identifierSchemes: {
    /**
     * Racine de `IdentifierSchemesController`.
     *
     * - `GET` — liste filtrée et paginée (session requise).
     * - `POST` — création (session + rôle plateforme, HTTP 201).
     */
    collection: '/v1/reference/identifier-schemes',
    /**
     * `GET /country/:countryCode` — schémas nationaux d’un pays, sans
     * les schémas globaux et sans pagination; session requise.
     *
     * @param countryCode Code pays ISO alpha-2.
     * @returns Chemin avec le segment encodé.
     */
    byCountry: (countryCode: string) =>
      `/v1/reference/identifier-schemes/country/${encodeURIComponent(countryCode)}`,
    /**
     * `GET`, `PATCH` ou `DELETE /:code` — schéma identifié par son code
     * technique global.
     *
     * @param code Code technique global (ex. `cm_niu`).
     * @returns Chemin avec le segment encodé.
     */
    byCode: (code: string) => `/v1/reference/identifier-schemes/${encodeURIComponent(code)}`,
  },
  exchangeRates: {
    /**
     * `GET /v1/reference/exchange-rates` — liste filtrée et paginée;
     * session requise.
     */
    collection: '/v1/reference/exchange-rates',
    /**
     * `GET /rate` — dernier taux applicable à une paire et une date;
     * session requise. Déclaré séparément de la racine pour ne pas
     * risquer de viser la route dynamique de liste.
     */
    rate: '/v1/reference/exchange-rates/rate',
    byId: (id: string) => `/v1/reference/exchange-rates/${encodeURIComponent(id)}`,
    pairs: '/v1/reference/exchange-rates/pairs',
    /**
     * `POST /convert` — conversion de montant; session requise et
     * réponse HTTP 200. Peut répondre 403 si la capacité d’abonnement
     * nécessaire au taux demandé n’est pas disponible.
     */
    convert: '/v1/reference/exchange-rates/convert',
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FAÇADE API
// ════════════════════════════════════════════════════════════════════════════

/**
 * API des référentiels — toutes les opérations HTTP actuellement
 * publiées par les contrôleurs backend.
 *
 * ⚠️ Importer `referenceApi` plutôt que `http` et des chemins en dur
 *    dans les composants ou hooks.
 *
 * @example Charger les pays CEMAC dans un formulaire authentifié
 *   ```ts
 *   const countries = await referenceApi.countries.listCemac();
 *   ```
 *
 * @example Charger les administrations d’un pays
 *   ```ts
 *   const authorities = await referenceApi.taxAuthorities.listByCountry('CM');
 *   ```
 */
export const referenceApi = {
  // ══════════════════════════════════════════════════════════════════════════
  // PAYS
  // ══════════════════════════════════════════════════════════════════════════

  countries: {
    /**
     * `GET /v1/reference/countries` — liste filtrée et paginée des pays.
     *
     * ⚠️ Session requise. L’endpoint permet notamment les filtres
     *    `isCemac`, `isOhada`, `isEnabled` et `q`, ainsi que les champs
     *    `limit` et `cursor` de pagination keyset.
     *
     * @param query Filtres et pagination OpenAPI; `{}` retourne la première page.
     * @returns `CountriesControllerListResponse` (`{ items, nextCursor }`).
     * @throws `ApiError` — 400 si les filtres ou le curseur sont invalides;
     *   401 si la session est absente ou expirée.
     */
    list: (query: CountriesControllerListQuery = {}): Promise<CountriesControllerListResponse> =>
      http.get<CountriesControllerListResponse>(REFERENCE_BACKEND.countries.collection, {
        query,
      }),

    /**
     * `GET /v1/reference/countries/enabled` — liste complète des pays activés.
     *
     * ⚠️ Endpoint public, sans session et sans pagination; adapté aux
     *    sélecteurs des formulaires d’inscription et de création.
     *
     * @returns `CountryResponse[]`; tableau vide si aucun pays n’est activé.
     * @throws `ApiError` — erreur réseau ou erreur serveur (5xx).
     */
    listEnabled: (): Promise<CountryResponse[]> =>
      http.get<CountryResponse[]>(REFERENCE_BACKEND.countries.enabled),

    /**
     * `GET /v1/reference/countries/cemac` — liste des pays membres de la CEMAC.
     *
     * ⚠️ Session requise; contrairement à `/enabled`, cette route n’est
     *    pas publique.
     *
     * @returns `CountryResponse[]`; généralement les six pays membres.
     * @throws `ApiError` — 401 si la session est absente ou expirée;
     *   erreur serveur (5xx).
     */
    listCemac: (): Promise<CountryResponse[]> =>
      http.get<CountryResponse[]>(REFERENCE_BACKEND.countries.cemac),

    /**
     * `GET /v1/reference/countries/:code` — détail par code ISO alpha-2.
     *
     * @param code Code ISO 3166-1 alpha-2 en majuscules (ex. `CM`).
     * @returns `CountryResponse` correspondant au code.
     * @throws `ApiError` — 401 si la session est absente ou expirée;
     *   404 si aucun pays ne porte ce code.
     */
    getByCode: (code: string): Promise<CountryResponse> =>
      http.get<CountryResponse>(REFERENCE_BACKEND.countries.byCode(code)),

    /**
     * `POST /v1/reference/countries` — crée un pays (admin plateforme).
     *
     * ⚠️ Les champs de code, noms, indicatif, devises, langue et fuseau
     *    horaire sont requis par le contrat. Les indicateurs d’appartenance
     *    et d’activation ont les défauts du backend.
     *
     * @param body Données de création `CreateCountryRequest`.
     * @returns `CountryResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 si le body ou une référence associée est
     *   invalide; 401 si non connecté; 403 sans rôle plateforme;
     *   409 si le code existe déjà.
     */
    create: (body: CreateCountryRequest): Promise<CountryResponse> =>
      http.post<CountryResponse>(REFERENCE_BACKEND.countries.collection, body),

    /**
     * `PATCH /v1/reference/countries/:code` — modifie partiellement un pays.
     *
     * ⚠️ Le code ISO est immuable et ne doit pas être placé dans le body.
     *    Un pays peut être désactivé sans être supprimé (`isEnabled: false`).
     *
     * @param code Code ISO 3166-1 alpha-2 du pays à modifier.
     * @param body Champs modifiables `UpdateCountryRequest`.
     * @returns `CountryResponse` après modification.
     * @throws `ApiError` — 400 si le body est invalide; 401 si non connecté;
     *   403 sans rôle plateforme; 404 si le pays n’existe pas.
     */
    update: (code: string, body: UpdateCountryRequest): Promise<CountryResponse> =>
      http.patch<CountryResponse>(REFERENCE_BACKEND.countries.byCode(code), body),

    /**
     * `DELETE /v1/reference/countries/:code` — supprime un pays (admin plateforme).
     *
     * ⚠️ Réponse HTTP 204 sans body. Une contrainte de référence peut
     *    interdire la suppression; préférer le soft-disable lorsque
     *    l’objectif est de retirer le pays des nouveaux formulaires.
     *
     * @param code Code ISO alpha-2 du pays.
     * @returns `void` après suppression.
     * @throws `ApiError` — 401 si non connecté; 403 sans rôle plateforme;
     *   404 si le pays n’existe pas; 409 si le pays est référencé.
     */
    delete: (code: string): Promise<void> =>
      http.delete<void>(REFERENCE_BACKEND.countries.byCode(code)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // DEVISES
  // ══════════════════════════════════════════════════════════════════════════

  currencies: {
    /**
     * `GET /v1/reference/currencies` — liste filtrée et paginée des devises.
     *
     * ⚠️ Session requise; `isEnabled`, `limit` et `cursor` sont définis
     *    par le contrat OpenAPI.
     *
     * @param query Filtres et pagination; `{}` retourne la première page.
     * @returns `CurrenciesControllerListResponse` (`{ items, nextCursor }`).
     * @throws `ApiError` — 400 si la query est invalide; 401 sans session.
     */
    list: (query: CurrenciesControllerListQuery = {}): Promise<CurrenciesControllerListResponse> =>
      http.get<CurrenciesControllerListResponse>(REFERENCE_BACKEND.currencies.collection, {
        query,
      }),

    /**
     * `GET /v1/reference/currencies/enabled` — liste des devises activées.
     *
     * ⚠️ Endpoint public et non paginé, destiné aux formulaires qui
     *    doivent proposer uniquement les devises sélectionnables.
     *
     * @returns `CurrencyResponse[]`.
     * @throws `ApiError` — erreur réseau ou erreur serveur (5xx).
     */
    listEnabled: (): Promise<CurrencyResponse[]> =>
      http.get<CurrencyResponse[]>(REFERENCE_BACKEND.currencies.enabled),

    /**
     * `GET /v1/reference/currencies/:code` — détail par code ISO 4217.
     *
     * @param code Code devise ISO 4217 alpha-3 (ex. `XAF`).
     * @returns `CurrencyResponse`.
     * @throws `ApiError` — 401 si la session est absente ou expirée;
     *   404 si la devise est introuvable.
     */
    getByCode: (code: string): Promise<CurrencyResponse> =>
      http.get<CurrencyResponse>(REFERENCE_BACKEND.currencies.byCode(code)),

    /**
     * `POST /v1/reference/currencies` — crée une devise (admin plateforme).
     *
     * @param body Données de création `CreateCurrencyRequest`.
     * @returns `CurrencyResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 si le body ou un code est invalide;
     *   401 si non connecté; 403 sans rôle plateforme;
     *   409 si le code existe déjà.
     */
    create: (body: CreateCurrencyRequest): Promise<CurrencyResponse> =>
      http.post<CurrencyResponse>(REFERENCE_BACKEND.currencies.collection, body),

    /**
     * `PATCH /v1/reference/currencies/:code` — modifie une devise.
     *
     * ⚠️ Le code ISO est immuable. `isEnabled: false` désactive la devise
     *    pour les nouveaux usages sans supprimer les données historiques.
     *
     * @param code Code ISO 4217 alpha-3 de la devise.
     * @param body Champs modifiables `UpdateCurrencyRequest`.
     * @returns `CurrencyResponse` après modification.
     * @throws `ApiError` — 400 si le body est invalide; 401 si non connecté;
     *   403 sans rôle plateforme; 404 si la devise n’existe pas.
     */
    update: (code: string, body: UpdateCurrencyRequest): Promise<CurrencyResponse> =>
      http.patch<CurrencyResponse>(REFERENCE_BACKEND.currencies.byCode(code), body),

    /**
     * `DELETE /v1/reference/currencies/:code` — supprime une devise.
     *
     * ⚠️ Réponse HTTP 204 sans body. La devise peut être protégée par
     *    des références en base; la désactivation est généralement
     *    préférable pour préserver l’historique.
     *
     * @param code Code ISO 4217 alpha-3.
     * @returns `void` après suppression.
     * @throws `ApiError` — 401 si non connecté; 403 sans rôle plateforme;
     *   404 si la devise n’existe pas; 409 si elle est référencée.
     */
    delete: (code: string): Promise<void> =>
      http.delete<void>(REFERENCE_BACKEND.currencies.byCode(code)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // LOCALES
  // ══════════════════════════════════════════════════════════════════════════

  locales: {
    /**
     * `GET /v1/reference/locales` — liste filtrée et paginée des locales.
     *
     * ⚠️ Lecture publique, y compris les locales désactivées si le filtre
     *    `isEnabled` n’est pas posé. Les filtres incluent aussi `isRtl`.
     *
     * @param query Filtres et pagination; `{}` retourne la première page.
     * @returns `LocalesControllerListResponse` (`{ items, nextCursor }`).
     * @throws `ApiError` — 400 si la query est invalide; erreur serveur (5xx).
     */
    list: (query: LocalesControllerListQuery = {}): Promise<LocalesControllerListResponse> =>
      http.get<LocalesControllerListResponse>(REFERENCE_BACKEND.locales.collection, { query }),

    /**
     * `GET /v1/reference/locales/enabled` — locales activées, sans pagination.
     *
     * ⚠️ Public; à utiliser pour alimenter les sélecteurs de langue,
     *    notamment avant l’ouverture d’une session.
     *
     * @returns `LocaleResponse[]`.
     * @throws `ApiError` — erreur réseau ou erreur serveur (5xx).
     */
    listEnabled: (): Promise<LocaleResponse[]> =>
      http.get<LocaleResponse[]>(REFERENCE_BACKEND.locales.enabled),

    /**
     * `GET /v1/reference/locales/:code` — détail public d’une locale.
     *
     * @param code Code ISO 639 en minuscules (2–3 lettres, ex. `fr`).
     * @returns `LocaleResponse`.
     * @throws `ApiError` — 404 si la locale n’existe pas; erreur serveur (5xx).
     */
    getByCode: (code: string): Promise<LocaleResponse> =>
      http.get<LocaleResponse>(REFERENCE_BACKEND.locales.byCode(code)),

    /**
     * `POST /v1/reference/locales` — crée une locale (admin plateforme).
     *
     * @param body Données de création `CreateLocaleRequest`.
     * @returns `LocaleResponse` créée (HTTP 201).
     * @throws `ApiError` — 400 si le body est invalide; 401 si non connecté;
     *   403 sans rôle plateforme; 409 si le code existe déjà.
     */
    create: (body: CreateLocaleRequest): Promise<LocaleResponse> =>
      http.post<LocaleResponse>(REFERENCE_BACKEND.locales.collection, body),

    /**
     * `PATCH /v1/reference/locales/:code` — modifie partiellement une locale.
     *
     * ⚠️ Le code ISO est immuable. `isEnabled: false` retire la locale
     *    des nouveaux sélecteurs sans supprimer son usage historique.
     *
     * @param code Code ISO 639 de la locale.
     * @param body Champs modifiables `UpdateLocaleRequest`.
     * @returns `LocaleResponse` après modification.
     * @throws `ApiError` — 400 si le body est invalide; 401 si non connecté;
     *   403 sans rôle plateforme; 404 si la locale n’existe pas.
     */
    update: (code: string, body: UpdateLocaleRequest): Promise<LocaleResponse> =>
      http.patch<LocaleResponse>(REFERENCE_BACKEND.locales.byCode(code), body),

    /**
     * `DELETE /v1/reference/locales/:code` — supprime une locale.
     *
     * ⚠️ Réponse HTTP 204 sans body. La suppression peut échouer si la
     *    locale est référencée; la désactivation est souvent préférable.
     *
     * @param code Code ISO 639 de la locale.
     * @returns `void` après suppression.
     * @throws `ApiError` — 401 si non connecté; 403 sans rôle plateforme;
     *   404 si la locale n’existe pas; 409 si elle est référencée.
     */
    delete: (code: string): Promise<void> =>
      http.delete<void>(REFERENCE_BACKEND.locales.byCode(code)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // ADMINISTRATIONS FISCALES
  // ══════════════════════════════════════════════════════════════════════════

  taxAuthorities: {
    /**
     * `GET /v1/reference/tax-authorities` — liste paginée des administrations.
     *
     * ⚠️ Session requise. Les filtres OpenAPI permettent de rechercher
     *    avec `q` sur le nom/code et de sélectionner pays et type.
     *
     * @param query Recherche textuelle, filtres et pagination;
     *   `{}` retourne la première page.
     * @returns `TaxAuthoritiesControllerListResponse` (`{ items, nextCursor }`).
     * @throws `ApiError` — 400 si la query est invalide; 401 sans session.
     */
    list: (
      query: TaxAuthoritiesControllerListQuery = {},
    ): Promise<TaxAuthoritiesControllerListResponse> =>
      http.get<TaxAuthoritiesControllerListResponse>(REFERENCE_BACKEND.taxAuthorities.collection, {
        query,
      }),

    /**
     * `GET /v1/reference/tax-authorities/country/:countryCode` — administrations d’un pays.
     *
     * ⚠️ Session requise. Cette route non paginée est prévue pour
     *    alimenter les formulaires de rattachement fiscal.
     *
     * @param countryCode Code ISO 3166-1 alpha-2 (ex. `CM`).
     * @returns `TaxAuthorityResponse[]`; tableau vide si aucune administration.
     * @throws `ApiError` — 401 si la session est absente ou expirée.
     */
    listByCountry: (countryCode: string): Promise<TaxAuthoritiesControllerListByCountryResponse> =>
      http.get<TaxAuthoritiesControllerListByCountryResponse>(
        REFERENCE_BACKEND.taxAuthorities.byCountry(countryCode),
      ),

    /**
     * `GET /v1/reference/tax-authorities/code/:code` — détail par code technique.
     *
     * @param code Code technique global (ex. `cm_dgi`).
     * @returns `TaxAuthorityResponse`.
     * @throws `ApiError` — 401 sans session; 404 si le code est inconnu.
     */
    getByCode: (code: string): Promise<TaxAuthorityResponse> =>
      http.get<TaxAuthorityResponse>(REFERENCE_BACKEND.taxAuthorities.byCode(code)),

    /**
     * `GET /v1/reference/tax-authorities/:id` — détail par UUID.
     *
     * @param id UUID de l’administration fiscale.
     * @returns `TaxAuthorityResponse`.
     * @throws `ApiError` — 401 sans session; 404 si l’administration est inconnue.
     */
    getById: (id: string): Promise<TaxAuthorityResponse> =>
      http.get<TaxAuthorityResponse>(REFERENCE_BACKEND.taxAuthorities.byId(id)),

    /**
     * `POST /v1/reference/tax-authorities` — crée une administration fiscale.
     *
     * ⚠️ Réservé à un admin plateforme. Le code technique est globalement
     *    unique et le pays doit exister dans le référentiel.
     *
     * @param body Données de création `CreateTaxAuthorityRequest`.
     * @returns `TaxAuthorityResponse` créée (HTTP 201).
     * @throws `ApiError` — 400 si le body ou la référence pays est invalide;
     *   401 si non connecté; 403 sans rôle plateforme;
     *   409 si le code existe déjà.
     */
    create: (body: CreateTaxAuthorityRequest): Promise<TaxAuthorityResponse> =>
      http.post<TaxAuthorityResponse>(REFERENCE_BACKEND.taxAuthorities.collection, body),

    /**
     * `PATCH /v1/reference/tax-authorities/:id` — met à jour une administration.
     *
     * ⚠️ Le pays et le code technique sont modifiables; le backend vérifie
     *    l’existence du pays et l’unicité globale du code.
     *
     * @param id UUID de l’administration.
     * @param body Champs modifiables `UpdateTaxAuthorityRequest`.
     * @returns `TaxAuthorityResponse` après modification.
     * @throws `ApiError` — 400 si le body est invalide; 401 si non connecté;
     *   403 sans rôle plateforme; 404 si l’administration n’existe pas.
     */
    update: (id: string, body: UpdateTaxAuthorityRequest): Promise<TaxAuthorityResponse> =>
      http.patch<TaxAuthorityResponse>(REFERENCE_BACKEND.taxAuthorities.byId(id), body),

    /**
     * `DELETE /v1/reference/tax-authorities/:id` — supprime une administration.
     *
     * ⚠️ Réponse HTTP 204 sans body. Une administration référencée par
     *    des centres ou des organisations peut être protégée contre la
     *    suppression.
     *
     * @param id UUID de l’administration.
     * @returns `void` après suppression.
     * @throws `ApiError` — 401 si non connecté; 403 sans rôle plateforme;
     *   404 si l’administration n’existe pas; 409 si elle est référencée.
     */
    delete: (id: string): Promise<void> =>
      http.delete<void>(REFERENCE_BACKEND.taxAuthorities.byId(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // CENTRES FISCAUX
  // ══════════════════════════════════════════════════════════════════════════

  taxCentres: {
    /**
     * `GET /v1/reference/tax-centres` — liste plafonnée de centres fiscaux.
     *
     * ⚠️ Session requise. La réponse utilise `{ items, count }` et
     *    l’endpoint n’offre pas de curseur; filtrer par `authorityId`
     *    pour limiter les résultats.
     *
     * @param query Filtres, dont `authorityId`, `isActive` et `limit`.
     * @returns `TaxCentresControllerListResponse` (`{ items, count }`).
     * @throws `ApiError` — 400 si les filtres sont invalides; 401 sans session.
     */
    list: (query: TaxCentresControllerListQuery = {}): Promise<TaxCentresControllerListResponse> =>
      http.get<TaxCentresControllerListResponse>(REFERENCE_BACKEND.taxCentres.collection, {
        query,
      }),

    /**
     * `GET /v1/reference/tax-centres/authority/:authorityId` — centres d’une administration.
     *
     * ⚠️ Session requise; page triée par code et paginée par curseur.
     *
     * @param authorityId UUID de l’administration fiscale parente.
     * @returns `{ items, nextCursor }`; `nextCursor` est nul à la dernière page.
     * @throws `ApiError` — 401 si la session est absente ou expirée.
     */
    listByAuthority: (
      authorityId: string,
      query: TaxCentresControllerFindByAuthorityQuery = {},
    ): Promise<TaxCentresControllerFindByAuthorityResponse> =>
      http.get<TaxCentresControllerFindByAuthorityResponse>(
        REFERENCE_BACKEND.taxCentres.byAuthority(authorityId),
        { query },
      ),

    /**
     * `GET /v1/reference/tax-centres/:id` — détail d’un centre fiscal.
     *
     * @param id UUID du centre.
     * @returns `TaxCentreResponse`.
     * @throws `ApiError` — 401 sans session; 404 si le centre est introuvable.
     */
    getById: (id: string): Promise<TaxCentreResponse> =>
      http.get<TaxCentreResponse>(REFERENCE_BACKEND.taxCentres.byId(id)),

    /**
     * `POST /v1/reference/tax-centres` — crée un centre fiscal.
     *
     * ⚠️ Réservé à un admin plateforme. L’unicité métier porte sur
     *    `(authorityId, code)`.
     *
     * @param body Données de création `CreateTaxCentreRequest`.
     * @returns `TaxCentreResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 si le body ou l’administration est invalide;
     *   401 si non connecté; 403 sans rôle plateforme;
     *   409 si le code existe déjà pour cette administration.
     */
    create: (body: CreateTaxCentreRequest): Promise<TaxCentreResponse> =>
      http.post<TaxCentreResponse>(REFERENCE_BACKEND.taxCentres.collection, body),

    /**
     * `PATCH /v1/reference/tax-centres/:id` — met à jour partiellement un centre.
     *
     * ⚠️ L’administration parente et le code sont immuables. Utiliser
     *    `isActive: false` pour retirer le centre des nouveaux rattachements.
     *
     * @param id UUID du centre.
     * @param body Champs modifiables `UpdateTaxCentreRequest`.
     * @returns `TaxCentreResponse` après modification.
     * @throws `ApiError` — 400 si le body est invalide; 401 si non connecté;
     *   403 sans rôle plateforme; 404 si le centre n’existe pas.
     */
    update: (id: string, body: UpdateTaxCentreRequest): Promise<TaxCentreResponse> =>
      http.patch<TaxCentreResponse>(REFERENCE_BACKEND.taxCentres.byId(id), body),

    /**
     * `DELETE /v1/reference/tax-centres/:id` — supprime un centre fiscal.
     *
     * ⚠️ Réponse HTTP 204 sans body; privilégier la désactivation si le
     *    centre est associé à des rattachements fiscaux existants.
     *
     * @param id UUID du centre.
     * @returns `void` après suppression.
     * @throws `ApiError` — 401 si non connecté; 403 sans rôle plateforme;
     *   404 si le centre n’existe pas; 409 s’il est référencé.
     */
    delete: (id: string): Promise<void> => http.delete<void>(REFERENCE_BACKEND.taxCentres.byId(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // SCHÉMAS D’IDENTIFIANT
  // ══════════════════════════════════════════════════════════════════════════

  identifierSchemes: {
    /**
     * `GET /v1/reference/identifier-schemes` — liste filtrée et paginée.
     *
     * ⚠️ Session requise. Les filtres comprennent le pays, le type
     *    d’identifiant et l’état d’activation.
     *
     * @param query Filtres et pagination; `{}` retourne la première page.
     * @returns `IdentifierSchemesControllerListResponse` (`{ items, nextCursor }`).
     * @throws `ApiError` — 400 si la query est invalide; 401 sans session.
     */
    list: (
      query: IdentifierSchemesControllerListQuery = {},
    ): Promise<IdentifierSchemesControllerListResponse> =>
      http.get<IdentifierSchemesControllerListResponse>(
        REFERENCE_BACKEND.identifierSchemes.collection,
        { query },
      ),

    /**
     * `GET /v1/reference/identifier-schemes/country/:countryCode` — schémas nationaux.
     *
     * ⚠️ Session requise. Cette route ne renvoie pas les schémas globaux
     *    dont `countryCode` est nul; elle n’est pas paginée.
     *
     * @param countryCode Code ISO 3166-1 alpha-2 (ex. `CM`).
     * @returns `IdentifierSchemeResponse[]` pour le pays.
     * @throws `ApiError` — 401 si la session est absente ou expirée.
     */
    listByCountry: (
      countryCode: string,
    ): Promise<IdentifierSchemesControllerListByCountryResponse> =>
      http.get<IdentifierSchemesControllerListByCountryResponse>(
        REFERENCE_BACKEND.identifierSchemes.byCountry(countryCode),
      ),

    /**
     * `GET /v1/reference/identifier-schemes/:code` — détail par code technique.
     *
     * @param code Code technique global (ex. `cm_niu`).
     * @returns `IdentifierSchemeResponse`.
     * @throws `ApiError` — 401 sans session; 404 si le schéma est introuvable.
     */
    getByCode: (code: string): Promise<IdentifierSchemeResponse> =>
      http.get<IdentifierSchemeResponse>(REFERENCE_BACKEND.identifierSchemes.byCode(code)),

    /**
     * `POST /v1/reference/identifier-schemes` — crée un schéma.
     *
     * ⚠️ Admin plateforme requis. `formatRegex` doit respecter l’invariant
     *    `formatRegex` / `formatConfirmed` validé par le backend.
     *
     * @param body Données de création `CreateIdentifierSchemeRequest`.
     * @returns `IdentifierSchemeResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 si le body ou l’invariant de format est invalide;
     *   401 si non connecté; 403 sans rôle plateforme;
     *   409 si le code existe déjà.
     */
    create: (body: CreateIdentifierSchemeRequest): Promise<IdentifierSchemeResponse> =>
      http.post<IdentifierSchemeResponse>(REFERENCE_BACKEND.identifierSchemes.collection, body),

    /**
     * `PATCH /v1/reference/identifier-schemes/:code` — met à jour un schéma.
     *
     * ⚠️ Le code et le pays sont immuables. La règle de confirmation
     *    du format regex est aussi appliquée sur le body partiel.
     *
     * @param code Code technique global du schéma.
     * @param body Champs modifiables `UpdateIdentifierSchemeRequest`.
     * @returns `IdentifierSchemeResponse` après modification.
     * @throws `ApiError` — 400 si le body ou l’invariant de format est invalide;
     *   401 si non connecté; 403 sans rôle plateforme;
     *   404 si le schéma n’existe pas.
     */
    update: (
      code: string,
      body: UpdateIdentifierSchemeRequest,
    ): Promise<IdentifierSchemeResponse> =>
      http.patch<IdentifierSchemeResponse>(REFERENCE_BACKEND.identifierSchemes.byCode(code), body),

    /**
     * `DELETE /v1/reference/identifier-schemes/:code` — supprime un schéma.
     *
     * ⚠️ Réponse HTTP 204 sans body. Le backend refuse la suppression
     *    si le schéma est référencé; `isEnabled: false` est l’alternative
     *    non destructive.
     *
     * @param code Code technique du schéma.
     * @returns `void` après suppression.
     * @throws `ApiError` — 401 si non connecté; 403 sans rôle plateforme;
     *   404 si le schéma n’existe pas; 409 s’il est référencé.
     */
    delete: (code: string): Promise<void> =>
      http.delete<void>(REFERENCE_BACKEND.identifierSchemes.byCode(code)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // TAUX DE CHANGE
  // ══════════════════════════════════════════════════════════════════════════

  exchangeRates: {
    /**
     * `GET /v1/reference/exchange-rates` — liste paginée des taux.
     *
     * ⚠️ Session requise. Les filtres incluent la paire de devises,
     *    l’intervalle de dates et la source; le curseur est opaque.
     *
     * @param query Filtres et pagination; `{}` retourne la première page.
     * @returns `ExchangeRatesControllerListResponse` (`{ items, nextCursor }`).
     * @throws `ApiError` — 400 si la query est invalide; 401 sans session.
     */
    list: (
      query: ExchangeRatesControllerListQuery = {},
    ): Promise<ExchangeRatesControllerListResponse> =>
      http.get<ExchangeRatesControllerListResponse>(REFERENCE_BACKEND.exchangeRates.collection, {
        query,
      }),

    /**
     * `GET /v1/reference/exchange-rates/:id` — immutable rate detail.
     *
     * @param id UUID primary key.
     * @returns `ExchangeRateResponse` with source and audit information.
     * @throws `ApiError` for an invalid UUID, missing session, or unknown rate.
     */
    getById: (id: string): Promise<ExchangeRateResponse> =>
      http.get<ExchangeRateResponse>(REFERENCE_BACKEND.exchangeRates.byId(id)),

    /**
     * `GET /v1/reference/exchange-rates/rate` — dernier taux applicable à une paire.
     *
     * Le backend renvoie le taux le plus récent dont la date est
     * antérieure ou égale à `date`; la date omise signifie aujourd’hui.
     *
     * @param query Codes ISO `base` et `quote`, et `date` facultative.
     * @returns `ExchangeRatesControllerGetRateResponse`.
     * @throws `ApiError` — 400 si la paire ou la date est invalide;
     *   401 sans session; 404 si aucun taux n’existe à cette date ou avant.
     */
    getRate: (
      query: ExchangeRatesControllerGetRateQuery,
    ): Promise<ExchangeRatesControllerGetRateResponse> =>
      http.get<ExchangeRatesControllerGetRateResponse>(REFERENCE_BACKEND.exchangeRates.rate, {
        query,
      }),

    /**
     * `GET /v1/reference/exchange-rates/pairs` — paires convertibles à la date.
     *
     * Le backend inclut les taux directs et les paires composables via EUR,
     * selon les mêmes règles et le même pivot que l’endpoint de conversion.
     */
    listAvailablePairs: (
      query: ExchangeRatesControllerListAvailablePairsQuery = {},
    ): Promise<ExchangeRatesControllerListAvailablePairsResponse> =>
      http.get<ExchangeRatesControllerListAvailablePairsResponse>(
        REFERENCE_BACKEND.exchangeRates.pairs,
        { query },
      ),

    /**
     * `POST /v1/reference/exchange-rates/convert` — convertit un montant.
     *
     * ⚠️ Le montant est un nombre JSON; le backend préserve la précision
     *    décimale pendant le calcul et renvoie le montant converti en chaîne.
     *    Les taux non fixes peuvent nécessiter la capacité d’abonnement
     *    `fx.rates.fetch`.
     *
     * @param body Devise source, devise cible, montant positif et date facultative.
     * @returns `ConvertAmountResponse`, incluant le taux appliqué et le montant converti.
     * @throws `ApiError` — 400 si le body est invalide; 401 sans session;
     *   403 si la souscription requise manque; 404 si devise ou taux introuvable.
     */
    convert: (body: ConvertAmountRequest): Promise<ConvertAmountResponse> =>
      http.post<ConvertAmountResponse>(REFERENCE_BACKEND.exchangeRates.convert, body),
  },
} as const;

/** Type complet de la façade — utile aux tests et aux consommateurs typés. */
export type ReferenceApi = typeof referenceApi;
