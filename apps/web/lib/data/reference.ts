/**
 * Rôle : **Fetch + cache module-level** des métadonnées de devises
 * publiques utilisées par `money-input`. Les pays destinés aux
 * formulaires téléphoniques sont chargés depuis le référentiel backend
 * GUC dans `features/reference/hooks` et ne passent pas par ce module.
 *
 * ⚠️ **Source de vérité** — le jeu de données public
 *    [`mledoze/countries`](https://github.com/mledoze/countries), dérivé
 *    de REST Countries. Seuls les libellés et symboles de devises sont
 *    extraits; ce jeu externe n’est pas utilisé pour les pays supportés par
 *    l’application.
 *    Le navigateur passe par `/api/reference/countries`, un rewrite
 *    Next.js same-origin, pour éviter les redirects sans CORS de
 *    `restcountries.com`. Ce n'est pas un endpoint du backend GUC.
 *
 * ⚠️ **Cache module-level (Promesse)** — le premier appel déclenche
 *    la requête, les appels suivants retournent la MÊME promesse.
 *    En cas d'échec, le cache est réinitialisé à `null` pour permettre
 *    un retry au prochain appel. Pas de TTL explicite : les métadonnées
 *    de devises sont quasi-statiques.
 *
 * ⚠️ **SSR-safe** — utilisable en Server Component et Client Component.
 *    Le client utilise le rewrite same-origin; côté serveur, le fetch
 *    va directement à la source publique. Pas d'accès à `window` ou
 *    `document` hors du garde `typeof window`.
 *
 * ⚠️ **`AbortSignal` non supporté** — le cache partagé rend l'abort
 *    impossible (une requête annulée casserait les autres consommateurs).
 *    Le timeout est de 10 s (`AbortSignal.timeout`) — au-delà, on
 *    rejette et le cache est réinitialisé.
 *
 * Dépend de :
 *   - `fetch` natif (Web API, disponible Node 18+ et navigateur)
 *
 * Utilisé par :
 *   - `components/form/money-input.tsx` (`fetchCurrencies`)
 *
 * Migrations d'origine : aucune (utilitaire pur).
 */

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Devise — extraite des `currencies` de REST Countries (dédupliquée
 * par code ISO 4217).
 */
export interface Currency {
  /** Code ISO 4217 (ex. `XAF`, `EUR`, `USD`). */
  code: string;
  /** Nom complet (ex. `Central African CFA franc`). */
  name: string;
  /** Symbole affiché (ex. `FCFA`, `€`, `$`). Fallback `code` si absent. */
  symbol: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Endpoint same-origin de la source publique — le rewrite externe est
 * défini dans `next.config.ts` (il ne passe pas par l'API backend GUC).
 */
const REFERENCE_COUNTRIES_URL = '/api/reference/countries';
const REFERENCE_COUNTRIES_SERVER_URL =
  'https://raw.githubusercontent.com/mledoze/countries/master/countries.json';

/**
 * Timeout de la requête (10 s) — au-delà, on rejette et le cache est
 * réinitialisé pour permettre un retry.
 */
const FETCH_TIMEOUT_MS = 10_000;

// ════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES (shape brute REST Countries)
// ════════════════════════════════════════════════════════════════════════════

interface RestCountryRaw {
  currencies?: Record<string, { name: string; symbol?: string }>;
}

// ════════════════════════════════════════════════════════════════════════════
// CACHE MODULE-LEVEL
// ════════════════════════════════════════════════════════════════════════════

/** Promesse partagée — `null` tant que le fetch n'a pas été déclenché. */
let referenceDataPromise: Promise<{ currencies: Currency[] }> | null = null;

// ════════════════════════════════════════════════════════════════════════════
// FETCH INTERNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fetch REST Countries et normalise les devises disponibles.
 *
 * ⚠️ **Extraction devises** — déduplication par code ISO 4217. Un même
 *    code (ex. `EUR`) peut apparaître pour 20+ pays — on ne garde
 *    qu'une entrée.
 *
 * ⚠️ **Tri** — devises triées par code ISO.
 */
async function loadReferenceData(): Promise<{ currencies: Currency[] }> {
  const url =
    typeof window === 'undefined' ? REFERENCE_COUNTRIES_SERVER_URL : REFERENCE_COUNTRIES_URL;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`REST Countries HTTP ${res.status}`);
  }

  const raw = (await res.json()) as RestCountryRaw[];

  const currenciesMap = new Map<string, Currency>();

  for (const c of raw) {
    // ── Devises (dédup par code ISO 4217) ──
    if (c.currencies) {
      for (const [code, currency] of Object.entries(c.currencies)) {
        if (!currenciesMap.has(code)) {
          currenciesMap.set(code, {
            code,
            name: currency.name,
            symbol: currency.symbol ?? code,
          });
        }
      }
    }
  }

  const currencies = [...currenciesMap.values()].sort((a, b) => a.code.localeCompare(b.code));

  return { currencies };
}

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Retourne `{ currencies }` — cache partagé des métadonnées monétaires.
 *
 * ⚠️ **Idempotent** — appels successifs = même promesse. En cas
 *    d'échec, le cache est réinitialisé pour retry au prochain appel.
 *
 * @example
 *   ```ts
 *   const { currencies } = await getReferenceData();
 *   ```
 */
export function getReferenceData(): Promise<{ currencies: Currency[] }> {
  if (!referenceDataPromise) {
    referenceDataPromise = loadReferenceData().catch((err) => {
      referenceDataPromise = null; // reset pour retry
      throw err;
    });
  }
  return referenceDataPromise;
}

/** Raccourci — devises uniquement. */
export async function fetchCurrencies(): Promise<Currency[]> {
  return (await getReferenceData()).currencies;
}
