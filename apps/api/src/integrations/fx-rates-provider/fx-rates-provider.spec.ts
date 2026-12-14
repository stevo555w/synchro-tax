/**
 * Rôle : Tests unitaires du mapper FX et des 3 adaptateurs.
 *
 * ⚠️ **Suites** :
 *   1. `mapper — mapEcbXml` (4 tests) : parsing XML valide, date
 *      absente → null, taux ≤ 0 skip, EUR auto-paire skip.
 *   2. `mapper — mapOpenExchangeJson` (3 tests) : parsing JSON valide,
 *      timestamp/base manquant → null, rate non numérique skip.
 *   3. `mapper — normalizeHttpStatus` (3 tests) : 2xx/4xx/5xx.
 *   4. `mapper — extractIntegrationError` (4 tests) : 401, 404, 429, 500.
 *   5. `EcbAdapter.collect` (4 tests) : happy path (mock fetch),
 *      malformed XML → rejected, HTTP 404 → rejected, network error
 *      → failed.
 *   6. `OpenExchangeAdapter.collect` (3 tests) : happy path,
 *      missing API key → rejected, HTTP 500 → failed.
 *   7. `BeacAdapter.collect` (1 test) : toujours rejected.
 *   8. `verifySignature` (3 tests) : false pour les 3 adaptateurs.
 *
 * ⚠️ **Aucun appel réseau réel** — `globalThis.fetch` mocké via
 *    `vi.fn()`.
 *
 * Dépend de :
 *   - `./fx-rates-provider.client.ts`
 *   - `./fx-rates-provider.mapper.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  CollectInput,
  IntegrationContext,
} from '../integration-adapter.js';
import {
  BeacAdapter,
  EcbAdapter,
  OpenExchangeAdapter,
} from './fx-rates-provider.client.js';
import {
  extractIntegrationError,
  mapEcbXml,
  mapOpenExchangeJson,
  normalizeHttpStatus,
} from './fx-rates-provider.mapper.js';

const testSecretResolver = {
  resolve: async (reference: string) => reference,
};

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

const ECB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01"
                 xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
  <Cube>
    <Cube time="2026-01-15">
      <Cube currency="USD" rate="1.0823"/>
      <Cube currency="GBP" rate="0.8432"/>
      <Cube currency="JPY" rate="160.45"/>
    </Cube>
  </Cube>
</gesmes:Envelope>`;

function makeCollectInput(
  overrides: Partial<IntegrationContext> = {},
): CollectInput {
  return {
    payload: {},
    context: {
      connection: {
        id: 'conn-uuid',
        code: 'ecb_live',
        environment: 'production',
        baseUrl: 'https://www.ecb.europa.eu',
        secretReference: null,
        organizationId: null,
        accessConfirmed: true,
      },
      correlationId: 'corr-uuid',
      capability: 'fx.rates.fetch',
      organizationId: '00000000-0000-0000-0000-000000000000',
      ...overrides,
    },
    signal: new AbortController().signal,
  };
}

function mockFetchResponse(status: number, body: string): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      text: async () => body,
    }),
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — mapEcbXml', () => {
  it('parse XML valide → 3 FetchedRate', () => {
    const rates = mapEcbXml(ECB_XML, 'https://www.ecb.europa.eu/test.xml');
    expect(rates).toHaveLength(3);
    expect(rates![0]).toEqual({
      base: 'EUR',
      quote: 'USD',
      rate: '1.0823',
      rateDate: '2026-01-15',
      source: 'central_bank',
      sourceReference: 'https://www.ecb.europa.eu/test.xml',
      isFixed: false,
    });
  });

  it('date <Cube time> absente → null', () => {
    const xml = '<root><Cube currency="USD" rate="1.0"/></root>';
    expect(mapEcbXml(xml, 'ref')).toBeNull();
  });

  it("taux ≤ 0 skip (retourne [] sans l'entrée)", () => {
    const xml = `<Cube time="2026-01-15"><Cube currency="USD" rate="0"/><Cube currency="GBP" rate="0.85"/></Cube>`;
    const rates = mapEcbXml(xml, 'ref');
    expect(rates).toHaveLength(1);
    expect(rates![0].quote).toBe('GBP');
  });

  it('EUR auto-paire skip', () => {
    const xml = `<Cube time="2026-01-15"><Cube currency="EUR" rate="1"/><Cube currency="USD" rate="1.08"/></Cube>`;
    const rates = mapEcbXml(xml, 'ref');
    expect(rates).toHaveLength(1);
    expect(rates![0].quote).toBe('USD');
  });
});

describe('mapper — mapOpenExchangeJson', () => {
  it('JSON valide → FetchedRate[]', () => {
    const json = {
      timestamp: 1736899200, // 2025-01-15T00:00:00Z
      base: 'USD',
      rates: { EUR: 0.92, GBP: 0.79, XAF: 605.12 },
    };
    const rates = mapOpenExchangeJson(json, 'ref');
    expect(rates).toHaveLength(3);
    expect(rates![0].base).toBe('USD');
    expect(rates![0].source).toBe('provider');
  });

  it('timestamp/base manquant → null', () => {
    expect(mapOpenExchangeJson({ rates: {} }, 'ref')).toBeNull();
    expect(
      mapOpenExchangeJson({ timestamp: 123, base: 'USD' }, 'ref'),
    ).toBeNull();
  });

  it('rate non numérique skip', () => {
    const json = {
      timestamp: 1736899200,
      base: 'USD',
      rates: { EUR: 0.92, BAD: 'not-a-number', GBP: 0.79 },
    };
    const rates = mapOpenExchangeJson(json, 'ref');
    expect(rates).toHaveLength(2);
  });
});

describe('mapper — normalizeHttpStatus', () => {
  it('2xx → confirmed', () => {
    expect(normalizeHttpStatus(200)).toBe('confirmed');
    expect(normalizeHttpStatus(204)).toBe('confirmed');
  });
  it('4xx → rejected', () => {
    expect(normalizeHttpStatus(404)).toBe('rejected');
    expect(normalizeHttpStatus(429)).toBe('rejected');
  });
  it('5xx/3xx → failed', () => {
    expect(normalizeHttpStatus(500)).toBe('failed');
    expect(normalizeHttpStatus(301)).toBe('failed');
  });
});

describe('mapper — extractIntegrationError', () => {
  it('401 → auth_failed', () => {
    expect(extractIntegrationError(401, 'ecb').code).toBe('auth_failed');
  });
  it('404 → endpoint_not_found', () => {
    expect(extractIntegrationError(404, 'ecb').code).toBe('endpoint_not_found');
  });
  it('429 → rate_limited', () => {
    expect(extractIntegrationError(429, 'ecb').code).toBe('rate_limited');
  });
  it('500 → provider_error', () => {
    expect(extractIntegrationError(500, 'ecb').code).toBe('provider_error');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ECB ADAPTER
// ══════════════════════════════════════════════════════════════════════════════

describe('EcbAdapter.collect', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('happy path → status confirmed + providerReference JSON', async () => {
    mockFetchResponse(200, ECB_XML);

    const adapter = new EcbAdapter();
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('confirmed');
    expect(result.providerReference).toBeDefined();
    const parsed = JSON.parse(result.providerReference!);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].base).toBe('EUR');
    expect(result.metadata?.count).toBe(3);
  });

  it('XML malformé → status rejected, code malformed_response', async () => {
    mockFetchResponse(200, '<not-xml>');

    const adapter = new EcbAdapter();
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('malformed_response');
  });

  it('HTTP 404 → status rejected, code endpoint_not_found', async () => {
    mockFetchResponse(404, '');

    const adapter = new EcbAdapter();
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('endpoint_not_found');
  });

  it('network error → status failed, code network_error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );

    const adapter = new EcbAdapter();
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('network_error');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// OPENEXCHANGE ADAPTER
// ══════════════════════════════════════════════════════════════════════════════

describe('OpenExchangeAdapter.collect', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('happy path (avec app_id) → confirmed', async () => {
    mockFetchResponse(
      200,
      JSON.stringify({
        timestamp: 1736899200,
        base: 'USD',
        rates: { EUR: 0.92, XAF: 605.12 },
      }),
    );

    const adapter = new OpenExchangeAdapter(testSecretResolver);
    const result = await adapter.collect(
      makeCollectInput({
        connection: {
          id: 'conn',
          code: 'oex_live',
          environment: 'production',
          baseUrl: 'https://openexchangerates.org',
          secretReference: 'my-app-id',
          organizationId: null,
          accessConfirmed: true,
        },
      }),
    );

    expect(result.status).toBe('confirmed');
    expect(JSON.parse(result.providerReference!)).toHaveLength(2);
  });

  it('extrait appId du JSON résolu par Vault', async () => {
    mockFetchResponse(
      200,
      JSON.stringify({
        timestamp: 1736899200,
        base: 'USD',
        rates: { EUR: 0.92 },
      }),
    );
    const adapter = new OpenExchangeAdapter({
      resolve: async () => JSON.stringify({ appId: 'vault-app-id' }),
    });
    const result = await adapter.collect(
      makeCollectInput({
        connection: {
          id: 'conn',
          code: 'oex_live',
          environment: 'production',
          baseUrl: 'https://openexchangerates.org',
          secretReference: 'vault://generated-id',
          organizationId: null,
          accessConfirmed: true,
        },
      }),
    );
    const requestUrl = vi.mocked(fetch).mock.calls[0]?.[0];

    expect(result.status).toBe('confirmed');
    expect(requestUrl).toBe(
      'https://openexchangerates.org/api/latest.json?app_id=vault-app-id',
    );
  });

  it('app_id manquant → rejected missing_api_key', async () => {
    const adapter = new OpenExchangeAdapter(testSecretResolver);
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_api_key');
  });

  it('HTTP 500 → status failed, code provider_error', async () => {
    mockFetchResponse(500, '');

    const adapter = new OpenExchangeAdapter(testSecretResolver);
    const result = await adapter.collect(
      makeCollectInput({
        connection: {
          id: 'conn',
          code: 'oex_live',
          environment: 'production',
          baseUrl: 'https://openexchangerates.org',
          secretReference: 'my-app-id',
          organizationId: null,
          accessConfirmed: true,
        },
      }),
    );

    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('provider_error');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// BEAC ADAPTER (stub)
// ══════════════════════════════════════════════════════════════════════════════

describe('BeacAdapter.collect', () => {
  it('toujours rejected unsupported_provider (V1 stub)', async () => {
    const adapter = new BeacAdapter();
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('unsupported_provider');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// verifySignature (tous les adapters)
// ══════════════════════════════════════════════════════════════════════════════

describe('verifySignature — tous les adapters FX', () => {
  it.each([
    ['EcbAdapter', new EcbAdapter()],
    ['OpenExchangeAdapter', new OpenExchangeAdapter(testSecretResolver)],
    ['BeacAdapter', new BeacAdapter()],
  ])('%s retourne false (aucun webhook FX)', (_name, adapter) => {
    expect(adapter.verifySignature({}, {}, 'secret')).toBe(false);
  });
});
