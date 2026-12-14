/**
 * Rôle : vérifie la signature de la requête tax-engine, les métadonnées
 * d'idempotence/corrélation et le rejet d'une réponse incompatible.
 * Aucun service FastAPI réel n'est contacté.
 */
import { BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../config/configuration';
import {
  createInternalServiceSignature,
  verifyInternalServiceSignature,
} from '../documents/services/internal-service-signature';
import { TaxEngineClient } from './tax-engine.client';

const SECRET = 'tax-engine-test-secret-that-is-long-enough-123';
const correlationId = '00000000-0000-4000-8000-000000000001';

function makeClient(): TaxEngineClient {
  const config = {
    get: (key: string) =>
      key === 'fastapi.taxEngine' ? 'http://tax-engine.internal' : SECRET,
  } as unknown as ConfigService<AppConfiguration, true>;
  return new TaxEngineClient(config);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TaxEngineClient', () => {
  it('signs the exact JSON body and validates the engine response', async () => {
    const responseBody = {
      ruleVersion: 2,
      total: 1,
      passed: 1,
      results: [
        {
          name: 'case-1',
          passed: true,
          expectedAmount: '2.00',
          actualAmount: '2.00',
          actualOutputs: { tax_amount: '2.00', rate: '0.02' },
          explanation: [],
        },
      ],
    };
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(responseBody), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const input = {
      ruleVersion: 2,
      formula: { type: 'rate_on_base', base: 'income', rate_percent: '2' },
      testCases: [
        {
          name: 'case-1',
          inputs: { income: '100.00' },
          expected: { amount: '2.00' },
        },
      ],
    };

    await expect(
      makeClient().runTestCases(input, correlationId, 'stable-test-key'),
    ).resolves.toEqual(responseBody);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://tax-engine.internal/v1/run-test-cases');
    const rawBody = Buffer.from(init!.body as Uint8Array);
    const headers = new Headers(init!.headers);
    const timestamp = headers.get('X-Service-Timestamp')!;
    const signature = headers.get('X-Signature')!;
    expect(signature).toBe(
      createInternalServiceSignature(
        SECRET,
        timestamp,
        '/v1/run-test-cases',
        rawBody,
      ),
    );
    expect(
      verifyInternalServiceSignature({
        secret: SECRET,
        timestamp,
        pathname: '/v1/run-test-cases',
        rawBody,
        signature,
      }),
    ).toBe(true);
    expect(headers.get('X-Correlation-Id')).toBe(correlationId);
    expect(headers.get('Idempotency-Key')).toBe('stable-test-key');
  });

  it('rejects an invalid response instead of reporting successful validation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(
        async () =>
          new Response(JSON.stringify({ ruleVersion: 1, total: 0 }), {
            status: 200,
          }),
      ),
    );

    await expect(
      makeClient().runTestCases(
        {
          ruleVersion: 1,
          formula: { type: 'rate_on_base' },
          testCases: [
            {
              name: 'case-1',
              inputs: {},
              expected: { amount: '1.00' },
            },
          ],
        },
        correlationId,
        'stable-test-key',
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('signs the calculation request and verifies the returned rule version', async () => {
    const responseBody = {
      amount: '12.50',
      outputs: {
        amount: '12.50',
        tax_amount: '12.50',
        total_amount: '12.50',
        acompte: '12.50',
        effective_rate: '0.05',
        rate: '0.05',
      },
      explanation: [{ step: 'rate', value: '12.50' }],
      ruleVersion: 3,
    };
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(responseBody), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const input = {
      ruleVersion: 3,
      formula: {
        type: 'rate_on_base',
        base: 'taxableAmount',
        rate_percent: '5',
      },
      inputs: { taxableAmount: '250.00' },
    };

    await expect(
      makeClient().calculate(input, correlationId, 'stable-calculation-key'),
    ).resolves.toEqual(responseBody);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://tax-engine.internal/v1/calculate');
    const rawBody = Buffer.from(init!.body as Uint8Array);
    const headers = new Headers(init!.headers);
    const timestamp = headers.get('X-Service-Timestamp')!;
    const signature = headers.get('X-Signature')!;
    expect(signature).toBe(
      createInternalServiceSignature(
        SECRET,
        timestamp,
        '/v1/calculate',
        rawBody,
      ),
    );
    expect(headers.get('X-Correlation-Id')).toBe(correlationId);
    expect(headers.get('Idempotency-Key')).toBe('stable-calculation-key');
  });

  it('accepts a canonical country code alongside numeric calculation inputs', async () => {
    const responseBody = {
      amount: '20.00',
      outputs: { tax_amount: '20.00' },
      explanation: [],
      ruleVersion: 3,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(
        async () => new Response(JSON.stringify(responseBody), { status: 200 }),
      ),
    );

    await expect(
      makeClient().calculate(
        {
          ruleVersion: 3,
          formula: { type: 'rate_on_base', base: 'income', rate_percent: '2' },
          inputs: { country_code: 'CM', income: '1000' },
        },
        correlationId,
      ),
    ).resolves.toEqual(responseBody);
  });
});
