/**
 * Rôle : Trois adaptateurs d'intégration FX (`fx.rates.fetch`).
 * Chacun implémente le contrat `IntegrationAdapter` (collect, status,
 * verifySignature) et est enregistré dans le token `INTEGRATION_ADAPTERS`
 * (fourni par `FxRatesProviderModule`).
 *
 * ⚠️ **Trois classes, un fichier** — convention `{slug}.client.ts` du
 *    projet (cf. `notchpay/notchpay.client.ts` → `NotchPayAdapter`).
 *    Pas d'éclatement en 3 fichiers : les trois partagent le mapper
 *    (`fx-rates-provider.mapper.ts`) et la même capabilité.
 *
 * ⚠️ **V1 = ECB + OpenExchange actifs, BEAC stub** — ECB est gratuit et
 *    public (XML stable). OpenExchange nécessite un `app_id` (résolu via
 *    `connection.secretReference`). BEAC publie un PDF (parsing fragile,
 *    non implémenté V1 → `rejected unsupported_provider`). Le stub
 *    BeacAdapter est enregistré pour que la route existe (le sync ne
 *    plantera pas si une route `beac` est ajoutée en DB — il logguera
 *    proprement `rejected`).
 *
 * ⚠️ **URL source = `context.connection.baseUrl`** — JAMAIS d'URL
 *    hardcodée. L'admin configure le base URL dans
 *    `integration_connections.base_url` (ex.
 *    `https://www.ecb.europa.eu`). L'adaptateur concatène le path
 *    (`/stats/eurofxref/eurofxref-daily.xml`).
 *
 * ⚠️ **API key = `context.connection.secretReference`** — la valeur
 *    résolue du secret (Phase 3.8 — SecretResolver en amont). Pour
 *    ECB : inutilisée. Pour OpenExchange : `app_id`.
 *
 * ⚠️ **`providerReference` = JSON(FetchedRate[])** — contrat passé
 *    au `SyncExchangeRatesUseCase`, qui le parse via `parseFxPayload()`.
 *    Format obligatoire : array JSON d'objets
 *    `{ base, quote, rate, rateDate, source, sourceReference }`.
 *
 * ⚠️ **`status()` = `rejected not_supported`** — FX est **pull-only**,
 *    aucun workflow de confirmation différée. Le framework ne l'appelle
 *    pas (RouteExecutor ne fait que `collect()`), mais l'interface
 *    l'exige.
 *
 * ⚠️ **`verifySignature()` = `false`** — FX n'a AUCUN webhook
 *    (ECB/OpenExchange sont en lecture seule). Le contrôleur webhook a
 *    été supprimé (voir doc). `false` est plus honnête que `true` —
 *    si un jour un contrôleur appelle cette méthode par erreur, le
 *    rejet est immédiat.
 *
 * Dépend de :
 *   - `../../integrations/integration-adapter.js` (types)
 *   - `./fx-rates-provider.mapper.js` (mapEcbXml, mapOpenExchangeJson,
 *     normalizeHttpStatus, extractIntegrationError)
 *   - `@nestjs/common` (Injectable, Logger)
 *   - Native `fetch` (Node 18+)
 *
 * Ressources DB touchées : AUCUNE (l'adaptateur ne fait que HTTP).
 *
 * Migrations d'origine :
 *   - `0004_reference_data` (enum exchange_rate_source)
 *   - `0015_integration_routing` (tables integration_*)
 *   - `0023_integration_addons` (plans/subscriptions — utilisés par
 *     RouteExecutor, pas par l'adapter)
 */

import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  SECRET_RESOLVER,
  type SecretResolver,
} from '../../common/secrets/secret-resolver.js';
import {
  IntegrationTimeoutError,
  type CollectInput,
  type IntegrationAdapter,
  type IntegrationCapability,
  type IntegrationResult,
  type StatusInput,
} from '../integration-adapter.js';
import {
  extractIntegrationError,
  mapEcbXml,
  mapOpenExchangeJson,
  normalizeHttpStatus,
} from './fx-rates-provider.mapper.js';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS PARTAGÉS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Construit une URL absolue à partir du `baseUrl` de la connexion.
 *
 * @throws Error si `baseUrl` est null (config manquante — bug admin,
 *         pas un bug de code : la route devrait être désactivée)
 */
function buildUrl(baseUrl: string | null, path: string): string {
  if (!baseUrl) {
    throw new Error(
      'integration_connections.base_url is required for FX providers',
    );
  }
  return baseUrl.replace(/\/+$/, '') + path;
}

/**
 * Extrait l'identifiant OpenExchangeRates d'un secret Vault.
 *
 * Le format JSON `{ "appId": "…" }` est privilégié pour les nouveaux
 * secrets. Une valeur brute reste acceptée pour les références historiques
 * qui contiennent directement l'identifiant.
 *
 * @param raw Valeur retournée par le résolveur Vault.
 * @returns L'identifiant non vide, ou `null` si le secret est invalide.
 */
function parseOpenExchangeAppId(raw: string | null): string | null {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'appId' in parsed &&
      typeof parsed.appId === 'string'
    ) {
      return parsed.appId.trim() || null;
    }

    // Un objet JSON valide mais sans `appId` ne doit pas être envoyé comme clé.
    if (typeof parsed === 'object' && parsed !== null) return null;
  } catch {
    // Les identifiants historiques sont stockés sous forme de chaîne brute.
  }

  return raw.trim() || null;
}

/**
 * Effectue un GET HTTP avec respect strict du `AbortSignal`.
 *
 * ⚠️ **`AbortError` → `IntegrationTimeoutError`** — la conversion est
 *    explicite pour que RouteExecutor classe correctement en `timeout`
 *    (au lieu de `network_error`).
 */
async function fetchText(
  url: string,
  signal: AbortSignal,
  providerCode: string,
): Promise<
  | { ok: true; httpStatus: number; body: string }
  | { ok: false; httpStatus: number; error: IntegrationResult['error'] }
> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/xml, application/json' },
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      // Le framework (withTimeout) rejette en parallèle avec
      // IntegrationTimeoutError. On relance pour cohérence.
      throw new IntegrationTimeoutError(providerCode, 0);
    }
    return {
      ok: false,
      httpStatus: 0,
      error: {
        code: 'network_error',
        message: (err as Error).message,
      },
    };
  }

  const httpStatus = response.status;
  const normalized = normalizeHttpStatus(httpStatus);

  if (normalized !== 'confirmed') {
    return {
      ok: false,
      httpStatus,
      error: extractIntegrationError(httpStatus, providerCode),
    };
  }

  const body = await response.text();
  return { ok: true, httpStatus, body };
}

// ══════════════════════════════════════════════════════════════════════════════
// ECB — Banque Centrale Européenne (XML public, pas d'auth)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur ECB.
 *
 * Source : `https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml`
 * Auth : aucune (public).
 * Format : XML stable depuis 1999.
 * Fréquence : 1× par jour ouvré (~16h CET).
 */
@Injectable()
export class EcbAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(EcbAdapter.name);

  readonly providerCode = 'ecb';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'fx.rates.fetch', mode: 'live' },
  ];

  /**
   * Fetch + parse les taux ECB. Retourne `providerReference` =
   * JSON(FetchedRate[]), consommé par `SyncExchangeRatesUseCase`.
   *
   * ⚠️ **`sourceReference` = URL exacte** — stockée dans
   *    `exchange_rates.source_reference` (traçabilité de la provenance).
   *
   * ⚠️ **Réponse vide → `rejected empty_response`** — protège contre
   *    un ECB qui publierait un XML sans rates (bug ECB — rare mais
   *    déjà arrivé en 2019).
   */
  async collect(input: CollectInput): Promise<IntegrationResult> {
    const url = buildUrl(
      input.context.connection.baseUrl,
      '/stats/eurofxref/eurofxref-daily.xml',
    );

    const fetched = await fetchText(url, input.signal, this.providerCode);
    if (!fetched.ok) {
      return {
        status:
          normalizeHttpStatus(fetched.httpStatus) === 'rejected'
            ? 'rejected'
            : 'failed',
        error: fetched.error,
      };
    }

    const rates = mapEcbXml(fetched.body, url);
    if (rates === null) {
      this.logger.warn('ECB XML malformé (date <Cube time> absente)');
      return {
        status: 'rejected',
        error: {
          code: 'malformed_response',
          message: 'ECB XML is malformed (no <Cube time> root element)',
        },
      };
    }

    if (rates.length === 0) {
      this.logger.warn('ECB a retourné 0 taux (XML valide mais vide)');
      return {
        status: 'rejected',
        error: {
          code: 'empty_response',
          message: 'ECB returned a valid XML with zero rates',
        },
      };
    }

    this.logger.log(
      `ECB fetch OK : ${rates.length} taux pour ${rates[0].rateDate}`,
    );

    return {
      status: 'confirmed',
      providerReference: JSON.stringify(rates),
      metadata: {
        count: rates.length,
        rateDate: rates[0].rateDate,
        sourceUrl: url,
      },
    };
  }

  /**
   * FX est pull-only — pas de notion de "statut d'un taux".
   * Retourne `rejected not_supported` pour signaler l'usage incorrect.
   */
  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message: 'ECB FX rates are pull-only — no status tracking',
      },
    };
  }

  /**
   * Aucun webhook ECB — pas de signature HMAC à vérifier.
   * Retourne `false` (rejet strict).
   */
  verifySignature(
    _payload: unknown,
    _headers: Record<string, string>,
    _secret: string,
  ): boolean {
    return false;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// OPENEXCHANGE — Provider commercial (JSON, API key)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur OpenExchangeRates.
 *
 * Source : `https://openexchangerates.org/api/latest.json?app_id=<KEY>`
 * Auth : `app_id` via `connection.secretReference`.
 * Format : JSON (base USD ou configurable selon le plan).
 *
 * ⚠️ **Quotas gratuits** — 1000 req/mois sur le plan gratuit. Le cron
 *    quotidien (1 req/jour) reste sous le quota.
 */
@Injectable()
export class OpenExchangeAdapter implements IntegrationAdapter {
  private readonly logger = new Logger(OpenExchangeAdapter.name);

  constructor(
    @Inject(SECRET_RESOLVER)
    private readonly secretResolver: SecretResolver,
  ) {}

  readonly providerCode = 'openexchange';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'fx.rates.fetch', mode: 'live' },
  ];

  async collect(input: CollectInput): Promise<IntegrationResult> {
    const secretReference = input.context.connection.secretReference;
    if (!secretReference) {
      this.logger.warn(
        'OpenExchange appelé sans app_id (secretReference manquant)',
      );
      return {
        status: 'rejected',
        error: {
          code: 'missing_api_key',
          message:
            'OpenExchange requires an app_id (connection.secretReference)',
        },
      };
    }
    const appId = parseOpenExchangeAppId(
      await this.secretResolver.resolve(secretReference),
    );
    if (!appId) {
      this.logger.warn('OpenExchange secret invalide (appId manquant)');
      return {
        status: 'rejected',
        error: {
          code: 'missing_api_key',
          message:
            'OpenExchange requires an appId string in the resolved Vault secret',
        },
      };
    }

    const url = buildUrl(
      input.context.connection.baseUrl,
      `/api/latest.json?app_id=${encodeURIComponent(appId)}`,
    );

    const fetched = await fetchText(url, input.signal, this.providerCode);
    if (!fetched.ok) {
      return {
        status:
          normalizeHttpStatus(fetched.httpStatus) === 'rejected'
            ? 'rejected'
            : 'failed',
        error: fetched.error,
      };
    }

    let json: unknown;
    try {
      json = JSON.parse(fetched.body);
    } catch (err) {
      this.logger.warn(
        `OpenExchange JSON invalide : ${(err as Error).message}`,
      );
      return {
        status: 'rejected',
        error: {
          code: 'malformed_response',
          message: 'OpenExchange returned invalid JSON',
        },
      };
    }

    const rates = mapOpenExchangeJson(json, url);
    if (rates === null || rates.length === 0) {
      this.logger.warn('OpenExchange JSON structure invalide ou vide');
      return {
        status: 'rejected',
        error: {
          code: 'malformed_response',
          message: 'OpenExchange response structure is invalid',
        },
      };
    }

    this.logger.log(
      `OpenExchange fetch OK : ${rates.length} taux pour ${rates[0].rateDate}`,
    );

    return {
      status: 'confirmed',
      providerReference: JSON.stringify(rates),
      metadata: {
        count: rates.length,
        rateDate: rates[0].rateDate,
        sourceUrl: url.replace(/app_id=[^&]+/, 'app_id=***'),
      },
    };
  }

  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message: 'OpenExchange FX rates are pull-only — no status tracking',
      },
    };
  }

  verifySignature(
    _payload: unknown,
    _headers: Record<string, string>,
    _secret: string,
  ): boolean {
    return false;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// BEAC — Banque des États de l'Afrique Centrale (V2 — PDF)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adaptateur BEAC (V2 — stub V1).
 *
 * Source : PDF quotidien publié sur `beac.int`.
 * Auth : aucune (public).
 * Format : PDF (parsing fragile — nécessite `pdf-parse` + regex dédiée).
 *
 * ⚠️ **V1 — non implémenté** — `collect()` retourne toujours
 *    `rejected unsupported_provider`. Le stub existe pour que la
 *    route `beac` soit résolvable par RouteExecutor (si l'admin
 *    l'ajoute en DB), et pour que le sync loggue proprement
 *    l'absence plutôt que de crasher.
 *
 * ⚠️ **V2 — implémentation** — extraire via `pdf-parse`, chercher
 *    les patterns `1 EUR = 655.957 XAF` et `1 USD = XXX XAF`. Filtrer
 *    `(EUR, XAF)` (déjà en fixed_parity seed, jamais écrasé).
 */
@Injectable()
export class BeacAdapter implements IntegrationAdapter {
  readonly providerCode = 'beac';

  readonly capabilities: readonly IntegrationCapability[] = [
    { code: 'fx.rates.fetch', mode: 'live' },
  ];

  async collect(_input: CollectInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'unsupported_provider',
        message:
          'BEAC PDF parsing is not implemented in V1 — use ECB or OpenExchange',
      },
    };
  }

  async status(_input: StatusInput): Promise<IntegrationResult> {
    return {
      status: 'rejected',
      error: {
        code: 'not_supported',
        message: 'BEAC FX rates are pull-only — no status tracking',
      },
    };
  }

  verifySignature(
    _payload: unknown,
    _headers: Record<string, string>,
    _secret: string,
  ): boolean {
    return false;
  }
}
