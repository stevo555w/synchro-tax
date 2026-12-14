/**
 * Tests du client HTTP de rapprochement.
 *
 * Vérifie la signature HMAC des octets transmis, les métadonnées de
 * corrélation/idempotence et le rejet des réponses FastAPI qui ne respectent
 * pas le schéma runtime partagé.
 */
import { BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../config/configuration';
import { verifyInternalServiceSignature } from '../documents/services/internal-service-signature';
import { ReconciliationClient } from './reconciliation.client';

/** Secret HMAC de test, volontairement supérieur à la longueur minimale. */
const secret = 'treasury-reconciliation-test-secret-32-characters-minimum';
/** UUID de corrélation transmis dans l'en-tête du client inter-service. */
const correlationId = '123e4567-e89b-42d3-a456-426614174000';

/**
 * Construit le client avec une configuration isolée des variables d'exécution.
 *
 * @returns Client pointant vers l'hôte de test et utilisant le secret local.
 */
function createClient(): ReconciliationClient {
  const config = {
    get: (key: string) => {
      if (key === 'fastapi.reconciliation') {
        return 'http://reconciliation.test';
      }
      if (key === 'fastapi.hmacSecret') return secret;
      throw new Error(`Unexpected config key: ${key}`);
    },
  } as unknown as ConfigService<AppConfiguration, true>;
  return new ReconciliationClient(config);
}

describe('ReconciliationClient', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let client: ReconciliationClient;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    client = createClient();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('signe la demande et valide la réponse candidate', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          transactionId: '123e4567-e89b-42d3-a456-426614174001',
          threshold: 70,
          candidates: [
            {
              id: '123e4567-e89b-42d3-a456-426614174003',
              entryNumber: 'ACH-001',
              entryDate: '2026-03-10',
              amount: '1250.00',
              currency: 'XAF',
              kind: 'expense',
              score: 97,
              threshold: 70,
              eligible: true,
              scoreBreakdown: {
                amount: 40,
                date: 25,
                label: 22,
                direction: 10,
              },
              reasons: ['Montant et sens concordants'],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await client.suggestMatches(
      {
        transaction: {
          id: '123e4567-e89b-42d3-a456-426614174001',
          financialAccountId: '123e4567-e89b-42d3-a456-426614174002',
          occurredOn: '2026-03-10',
          amount: '-1250.00',
          currency: 'XAF',
          description: 'Achat fournitures',
          matchStatus: 'unmatched',
        },
        candidates: [],
        maxResults: 20,
      },
      correlationId,
      'reconcile-suggest-001',
    );

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    const body = init?.body;
    if (!(body instanceof Uint8Array)) {
      throw new Error('Expected the signed request body to be bytes.');
    }
    expect(url).toBe('http://reconciliation.test/v1/match');
    expect(headers.get('Idempotency-Key')).toBe('reconcile-suggest-001');
    expect(
      verifyInternalServiceSignature({
        secret,
        timestamp: headers.get('X-Service-Timestamp') ?? undefined,
        pathname: '/v1/match',
        rawBody: Buffer.from(body),
        signature: headers.get('X-Signature') ?? undefined,
      }),
    ).toBe(true);
    expect(result).toMatchObject({
      transactionId: '123e4567-e89b-42d3-a456-426614174001',
      candidates: [
        {
          id: '123e4567-e89b-42d3-a456-426614174003',
          score: 97,
          eligible: true,
          scoreBreakdown: { amount: 40, date: 25, label: 22, direction: 10 },
        },
      ],
    });
  });

  it('refuse une réponse qui ne respecte pas le contrat FastAPI', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ candidates: 'not-an-array' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      client.suggestMatches(
        {
          transaction: {
            id: '123e4567-e89b-42d3-a456-426614174001',
            financialAccountId: '123e4567-e89b-42d3-a456-426614174002',
            occurredOn: '2026-03-10',
            amount: '-1250.00',
            currency: 'XAF',
            description: 'Achat fournitures',
            matchStatus: 'unmatched',
          },
          candidates: [],
          maxResults: 20,
        },
        correlationId,
        'reconcile-suggest-002',
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
