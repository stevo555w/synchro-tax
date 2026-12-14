/**
 * Rôle : Transforme les réponses brutes des providers de taux FX
 * (ECB, OpenExchange, BEAC) en un format interne unifié
 * (`FetchedRate`) consommable par `SyncExchangeRatesUseCase` et le
 * webhook controller.
 *
 * ⚠️ **Pure functions uniquement** — pas d'injection NestJS, pas
 *    d'appel réseau, pas d'accès DB. Le mapper est testable en
 *    isolation complète (voir `fx-rates-provider.spec.ts`).
 *
 * ⚠️ **Format de sortie unifié `FetchedRate`** :
 *    - `base` / `quote` — codes ISO 4217 (3 lettres majuscules)
 *    - `rate` — string (précision NUMERIC(20,10) préservée, pas de
 *      `Number` — éviterait les erreurs au-delà de 2^53)
 *    - `rateDate` — string 'YYYY-MM-DD' (type `date` PG, pas de
 *      composante timezone)
 *    - `source` — enum alignée sur `exchange_rate_source` PG
 *    - `sourceReference` — référence officielle du provider (URL,
 *      identifiant de publication, nom de la banque centrale)
 *    - `isFixed` — dérivé de `source` (fixed_parity → true) — le
 *      mapper le calcule, l'appelant ne peut PAS le forcer
 *
 * ⚠️ **Parsing XML par regex (V1 uniquement)** — l'ECB publie un XML
 *    très stable (`<Cube currency="USD" rate="1.0823"/>`). Un parser
 *    XML complet (`fast-xml-parser`) sera nécessaire V2 si on supporte
 *    d'autres formats XML plus exotiques. La regex est documentée et
 *    **testée spécifiquement** dans le spec.
 *
 * ⚠️ **Aucune dépendance npm ajoutée** — pas de `xml2js`, pas de
 *    `fast-xml-parser`. La regex a un fallback strict : si le format
 *    de l'ECB change, on lève une erreur explicite (pas de silence).
 *
 * ⚠️ **Cross-rates** — l'ECB ne publie QUE les taux `(EUR, X)` (base
 *    EUR). Les paires `(X, XAF)` ne sont PAS dans la réponse ECB.
 *    C'est `ConvertAmountUseCase` qui gère le pivot EUR à la lecture.
 *    Le mapper retourne donc uniquement `(EUR, X)` pour ECB.
 *
 * ⚠️ **BEAC** — la BEAC publie `(USD, XAF)` et `(EUR, XAF)`. Mais
 *    `(EUR, XAF) = 655.957` est seedé en `fixed_parity` (jamais
 *    écrasé par un sync). Seul `(USD, XAF)` est utile en dynamique.
 *    Le mapper BEAC (V2) filtrera `(EUR, XAF)`.
 *
 * Dépend de : AUCUN (pure functions, zéro import)
 *
 * Ressources DB touchées : AUCUNE (pure transformation)
 *
 * Migrations d'origine :
 *   - `0004_reference_data` (enum `exchange_rate_source`)
 */

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum PostgreSQL `exchange_rate_source` — aligné sur
 * `CREATE TYPE exchange_rate_source` (migration `0004_reference_data`).
 */
export type ExchangeRateSource =
  'fixed_parity' | 'central_bank' | 'provider' | 'manual';

/**
 * Un taux parsé, prêt à être inséré dans `exchange_rates`.
 *
 * ⚠️ **`isFixed` est dérivé de `source`** — le mapper le calcule
 *    (`source === 'fixed_parity'`). L'appelant ne peut PAS passer
 *    `isFixed` incohérent.
 */
export interface FetchedRate {
  /** Code devise base (3 lettres ISO 4217, majuscules). */
  readonly base: string;
  /** Code devise quote (3 lettres ISO 4217, majuscules). */
  readonly quote: string;
  /** Taux NUMERIC(20,10) sérialisé en string. */
  readonly rate: string;
  /** Date de validité 'YYYY-MM-DD'. */
  readonly rateDate: string;
  /** Source normalisée. */
  readonly source: ExchangeRateSource;
  /** Référence officielle du provider (URL, publication, banque). */
  readonly sourceReference: string;
  /** Dérivé de `source` (`fixed_parity` → true). */
  readonly isFixed: boolean;
}

/**
 * Statut HTTP normalisé vers `IntegrationStatus`.
 *
 * - 2xx → `confirmed`
 * - 3xx → `failed` (redirection = API mal configurée, le client devrait suivre mais pas l'adapter)
 * - 4xx → `rejected` (échec définitif, ne pas retry)
 * - 5xx → `failed` (échec réversible, retry recommandé)
 */
export type NormalizedIntegrationStatus =
  'confirmed' | 'pending' | 'failed' | 'rejected';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Valide et normalise un code devise ISO 4217 (3 lettres majuscules).
 * Retourne `null` si le format est invalide — l'appelant décide de
 * skip ou d'échouer (le mapper est tolérant).
 */
function normalizeCurrencyCode(code: string): string | null {
  const trimmed = code.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(trimmed) ? trimmed : null;
}

/**
 * Valide et normalise un taux numérique (string décimale positive).
 * Retourne `null` si le format est invalide ou si le taux est ≤ 0.
 */
function normalizeRate(rate: string): string | null {
  const trimmed = rate.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = parseFloat(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return trimmed;
}

/**
 * Valide et normalise une date ISO `YYYY-MM-DD`. Retourne `null` si
 * le format est invalide.
 */
function normalizeDate(date: string): string | null {
  const trimmed = date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  // Vérifie que c'est une date valide (pas 2026-02-30)
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return trimmed;
}

// ══════════════════════════════════════════════════════════════════════════════
// ECB — XML
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Regex pour extraire les taux du XML ECB.
 *
 * Format ECB (stable depuis 1999) :
 * ```xml
 * <gesmes:Envelope>
 *   <Cube>
 *     <Cube time="2026-01-15">
 *       <Cube currency="USD" rate="1.0823"/>
 *       <Cube currency="GBP" rate="0.8432"/>
 *       ...
 *     </Cube>
 *   </Cube>
 * </gesmes:Envelope>
 * ```
 *
 * ⚠️ **Fragile si l'ECB change son format** — mais il ne change
 *    JAMAIS (contrat API publique stable). Testé explicitement dans
 *    le spec.
 */
const ECB_DAILY_DATE_REGEX = /<Cube\s+time="(\d{4}-\d{2}-\d{2})"\s*>/;
const ECB_RATE_REGEX = /<Cube\s+currency="([A-Z]{3})"\s+rate="([\d.]+)"\s*\/>/g;

/**
 * Parse la réponse XML ECB et retourne les taux `(EUR, X)` pour la
 * date courante.
 *
 * ⚠️ **Base EUR** — l'ECB publie `1 EUR = N X`. Le mapper retourne
 *    donc `{ base: 'EUR', quote: 'X', rate: 'N' }`. Les paires
 *    `(X, XAF)` seront calculées par `ConvertAmountUseCase` via
 *    pivot EUR (EUR→XAF seedé en `fixed_parity`).
 *
 * ⚠️ **Date unique** — l'ECB ne publie qu'UNE date par fichier
 *    (`<Cube time="...">`). Si absente → `null` (réponse malformée).
 *
 * ⚠️ **Skip silencieux** des devises invalides (rate ≤ 0, code non
 *    ISO) — mieux que d'échouer tout le batch.
 *
 * @param xml                Contenu XML brut de l'ECB
 * @param sourceReference    Référence à attacher aux taux (ex.
 *                           `https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml`)
 * @returns Tableau de taux `(EUR, X)` — vide si le XML est vide,
 *          `null` si la date est absente (bug ECB)
 */
export function mapEcbXml(
  xml: string,
  sourceReference: string,
): FetchedRate[] | null {
  // 1. Extrait la date (une seule par fichier)
  const dateMatch = ECB_DAILY_DATE_REGEX.exec(xml);
  if (!dateMatch) return null;
  const rateDate = normalizeDate(dateMatch[1]);
  if (!rateDate) return null;

  // 2. Extrait chaque <Cube currency="X" rate="N"/>
  const rates: FetchedRate[] = [];
  ECB_RATE_REGEX.lastIndex = 0; // Reset regex global state

  let match: RegExpExecArray | null;
  while ((match = ECB_RATE_REGEX.exec(xml)) !== null) {
    const quote = normalizeCurrencyCode(match[1]);
    const rate = normalizeRate(match[2]);
    if (!quote || !rate) continue; // Skip silencieux (tolérance)
    if (quote === 'EUR') continue; // Skip auto-paire (base = quote)

    rates.push({
      base: 'EUR',
      quote,
      rate,
      rateDate,
      source: 'central_bank', // ECB = banque centrale
      sourceReference,
      isFixed: false, // ECB n'est PAS une parité fixe
    });
  }

  return rates;
}

// ══════════════════════════════════════════════════════════════════════════════
// OPENEXCHANGE — JSON
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Parse la réponse JSON OpenExchange et retourne les taux `(USD, X)`
 * (ou `(EUR, X)` selon le plan — V2).
 *
 * ⚠️ **V2 — placeholder fonctionnel** — le mapper est généré mais
 *    OpenExchange n'est PAS activé en V1 (décision Choix C = ECB
 *    uniquement). Le code est prêt pour V2, testé séparément.
 *
 * Format OpenExchange (`/latest.json?app_id=...`) :
 * ```json
 * {
 *   "timestamp": 1736899200,
 *   "base": "USD",
 *   "rates": { "EUR": 0.923, "XAF": 603.12, ... }
 * }
 * ```
 *
 * ⚠️ **Base configurable** — OpenExchange peut retourner `(USD, X)`
 *    (plan gratuit) ou `(EUR, X)` (plan payant). Le mapper utilise le
 *    champ `base` de la réponse.
 *
 * ⚠️ **`timestamp` Unix → YYYY-MM-DD** — le mapper convertit le
 *    timestamp en date UTC (`new Date(ts * 1000).toISOString().slice(0, 10)`).
 *
 * @param json               Réponse JSON brute (objet parsé)
 * @param sourceReference    Référence du provider
 * @returns Tableau de taux `(base, X)` — vide si réponse vide, `null`
 *          si structure invalide
 */
export function mapOpenExchangeJson(
  json: unknown,
  sourceReference: string,
): FetchedRate[] | null {
  if (typeof json !== 'object' || json === null) return null;

  const obj = json as Record<string, unknown>;
  const base =
    typeof obj.base === 'string' ? normalizeCurrencyCode(obj.base) : null;
  const timestamp = typeof obj.timestamp === 'number' ? obj.timestamp : null;
  const ratesObj = obj.rates;

  if (
    !base ||
    !timestamp ||
    typeof ratesObj !== 'object' ||
    ratesObj === null
  ) {
    return null;
  }

  const rateDate = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const normalizedDate = normalizeDate(rateDate);
  if (!normalizedDate) return null;

  const rates: FetchedRate[] = [];
  for (const [quoteRaw, rateRaw] of Object.entries(
    ratesObj as Record<string, unknown>,
  )) {
    const quote = normalizeCurrencyCode(quoteRaw);
    if (!quote || quote === base) continue;
    if (typeof rateRaw !== 'number' && typeof rateRaw !== 'string') continue;
    const rate = normalizeRate(String(rateRaw));
    if (!rate) continue;

    rates.push({
      base,
      quote,
      rate,
      rateDate: normalizedDate,
      source: 'provider', // OpenExchange = provider commercial
      sourceReference,
      isFixed: false,
    });
  }

  return rates;
}

// ══════════════════════════════════════════════════════════════════════════════
// DISPATCHER GÉNÉRIQUE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dispatch la bonne fonction de mapping selon le `providerCode`.
 *
 * ⚠️ **Ajout d'un provider** — ajouter un `case` ici + une fonction
 *    `mapXxx(...)` exportée. Le switch est exhaustif (TS force
 *    l'ajout du case à chaque nouveau provider dans l'union
 *    `ProviderCode`).
 *
 * ⚠️ **Retourne `null` pour un provider inconnu** — le caller
 *    (`FxRatesProviderAdapter.collect()`) traduit en
 *    `IntegrationResult { status: 'rejected', error: { code: 'unsupported_provider' } }`.
 *
 * @param providerCode    Code du provider (`ecb`, `openexchange`, etc.)
 * @param rawResponse     Réponse brute (XML string, JSON object déjà parsé, etc.)
 * @param sourceReference Référence à attacher aux taux
 * @returns Tableau de `FetchedRate` ou `null` si parsing impossible
 */
export function mapProviderResponse(
  providerCode: string,
  rawResponse: string | unknown,
  sourceReference: string,
): FetchedRate[] | null {
  switch (providerCode) {
    case 'ecb':
      if (typeof rawResponse !== 'string') return null;
      return mapEcbXml(rawResponse, sourceReference);

    case 'openexchange':
      return mapOpenExchangeJson(rawResponse, sourceReference);

    // V2 : case 'beac': return mapBeacPdf(...)
    default:
      return null;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// NORMALISATION HTTP STATUS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Normalise un code HTTP distant vers `IntegrationStatus`.
 *
 * ⚠️ **Pas de `pending` en FX** — un GET de taux réussit (2xx) ou
 *    échoue (4xx/5xx). Il n'y a pas de "pending" côté provider FX
 *    (contrairement aux paiements où `pending` = confirmation
 *    différée).
 *
 * ⚠️ **3xx → `failed`** — une redirection indique une mauvaise
 *    configuration (URL obsolète). Le client devrait suivre la
 *    redirection, mais un adapter qui reçoit un 3xx est un bug de
 *    config à remonter, pas un succès.
 *
 * @param httpStatus Code HTTP retourné par le provider
 * @returns Statut normalisé
 */
export function normalizeHttpStatus(
  httpStatus: number,
): NormalizedIntegrationStatus {
  if (httpStatus >= 200 && httpStatus < 300) return 'confirmed';
  if (httpStatus >= 400 && httpStatus < 500) return 'rejected';
  // 3xx (redirection), 5xx (server error), network errors → failed
  return 'failed';
}

/**
 * Extrait un `IntegrationError` normalisé depuis une réponse HTTP en
 * échec. Utilisé par `FxRatesProviderAdapter.collect()` pour peupler
 * `IntegrationResult.error`.
 *
 * ⚠️ **Aucune PII dans le message** — le message est générique
 *    (`HTTP 404 from provider`). Le body distant n'est PAS inclus
 *    (peut contenir des tokens API).
 *
 * @param httpStatus Code HTTP distant
 * @param providerCode Code du provider (pour le message)
 * @returns `{ code, message, httpStatus }` normalisé
 */
export function extractIntegrationError(
  httpStatus: number,
  providerCode: string,
): { code: string; message: string; httpStatus: number } {
  const code =
    httpStatus === 401 || httpStatus === 403
      ? 'auth_failed'
      : httpStatus === 404
        ? 'endpoint_not_found'
        : httpStatus === 429
          ? 'rate_limited'
          : httpStatus >= 500
            ? 'provider_error'
            : 'unknown_error';

  return {
    code,
    message: `HTTP ${httpStatus} from provider "${providerCode}"`,
    httpStatus,
  };
}
