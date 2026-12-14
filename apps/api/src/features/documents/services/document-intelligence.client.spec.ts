/**
 * Rôle : tests unitaires du client HMAC `document-intelligence`. Vérifie les
 * routes, les headers de sécurité, le retry idempotent et la validation des
 * réponses FastAPI sans réseau ni stockage réel.
 *
 * Dépend de :
 *   - `./document-intelligence.client.ts`;
 *   - `./internal-service-signature.ts`;
 *   - `fastapi.documentIntelligence` et `fastapi.hmacSecret`.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 */

import {
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../../config/configuration';
import { DocumentIntelligenceClient } from './document-intelligence.client';
import { verifyInternalServiceSignature } from './internal-service-signature';

const SECRET = 'documents-test-hmac-secret-longer-than-32-characters';
const CORRELATION_ID = '123e4567-e89b-42d3-a456-426614174000';
const DOCUMENT_ID = '123e4567-e89b-42d3-a456-426614174001';

function createClient(): DocumentIntelligenceClient {
  const config = {
    get: (key: string) => {
      if (key === 'fastapi.documentIntelligence') {
        return 'http://document-intelligence.test';
      }
      if (key === 'fastapi.hmacSecret') return SECRET;
      throw new Error(`Unexpected config key: ${key}`);
    },
  } as unknown as ConfigService<AppConfiguration, true>;

  return new DocumentIntelligenceClient(config);
}

describe('DocumentIntelligenceClient', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let client: DocumentIntelligenceClient;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    client = createClient();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('signe et soumet le scan avec une clé d’idempotence stable', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ accepted: true, jobId: 'scan-1' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await client.scanDocument({
      documentId: DOCUMENT_ID,
      organizationId: CORRELATION_ID,
      storageKey: 'orgs/org/docs/2026/12/object-id',
      mimeType: 'application/pdf',
      sha256: 'a'.repeat(64),
      kind: 'receipt',
      correlationId: CORRELATION_ID,
      idempotencyKey: DOCUMENT_ID,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    const requestBody = init?.body;
    if (!(requestBody instanceof Uint8Array)) {
      throw new Error('Expected the signed request body to be bytes.');
    }
    const rawBody = Buffer.from(requestBody);

    expect(url).toBe('http://document-intelligence.test/v1/documents/scan');
    expect(headers.get('Idempotency-Key')).toBe(DOCUMENT_ID);
    expect(headers.get('X-Correlation-Id')).toBe(CORRELATION_ID);
    expect(JSON.parse(rawBody.toString('utf8'))).toEqual({
      documentId: DOCUMENT_ID,
      organizationId: CORRELATION_ID,
      storageKey: 'orgs/org/docs/2026/12/object-id',
      mimeType: 'application/pdf',
      sha256: 'a'.repeat(64),
      kind: 'receipt',
    });
    expect(
      verifyInternalServiceSignature({
        secret: SECRET,
        timestamp: headers.get('X-Service-Timestamp') ?? undefined,
        pathname: '/v1/documents/scan',
        rawBody,
        signature: headers.get('X-Signature') ?? undefined,
      }),
    ).toBe(true);
    expect(result).toEqual({ accepted: true, jobId: 'scan-1' });
  });

  it('retente une soumission après une erreur réseau', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('network reset'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accepted: true }), {
          status: 202,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await expect(
      client.scanDocument({
        documentId: DOCUMENT_ID,
        organizationId: CORRELATION_ID,
        storageKey: 'orgs/org/docs/2026/12/object-id',
        mimeType: 'application/pdf',
        sha256: 'b'.repeat(64),
        kind: 'receipt',
        correlationId: CORRELATION_ID,
        idempotencyKey: DOCUMENT_ID,
      }),
    ).resolves.toEqual({ accepted: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Idempotency-Key'),
    ).toBe(
      new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Idempotency-Key'),
    );
  });

  it('parse un relevé signé et valide les propositions retournées', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          detectedFormat: 'csv',
          columns: ['Date', 'Libellé', 'Montant'],
          currency: 'XAF',
          proposals: [
            {
              date: '2026-03-10',
              label: 'Vente comptoir',
              amount: '1250.00',
              direction: 'in',
              fingerprint: `sha256:${'a'.repeat(64)}`,
            },
          ],
          warnings: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await client.parseStatement({
      contentBase64: 'ZGF0ZSxsYWJlbA==',
      filename: 'releve.csv',
      mimeType: 'text/csv',
      currency: 'XAF',
      dateFormat: 'DMY',
      correlationId: CORRELATION_ID,
      idempotencyKey: DOCUMENT_ID,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(url).toBe('http://document-intelligence.test/v1/parse-statement');
    expect(headers.get('Idempotency-Key')).toBe(DOCUMENT_ID);
    expect(result.proposals[0]).toMatchObject({
      amount: '1250.00',
      direction: 'in',
    });
  });

  it('rejette une réponse FastAPI hors contrat plutôt que de la propager', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ accepted: 'yes' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      client.scanDocument({
        documentId: DOCUMENT_ID,
        organizationId: CORRELATION_ID,
        storageKey: 'orgs/org/docs/2026/12/object-id',
        mimeType: 'application/pdf',
        sha256: 'c'.repeat(64),
        kind: 'receipt',
        correlationId: CORRELATION_ID,
        idempotencyKey: DOCUMENT_ID,
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('propage une indisponibilité FastAPI avec le statut 503', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ detail: 'worker unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      client.scanDocument({
        documentId: DOCUMENT_ID,
        organizationId: CORRELATION_ID,
        storageKey: 'orgs/org/docs/2026/12/object-id',
        mimeType: 'application/pdf',
        sha256: 'd'.repeat(64),
        kind: 'receipt',
        correlationId: CORRELATION_ID,
        idempotencyKey: DOCUMENT_ID,
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
