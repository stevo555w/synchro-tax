/**
 * Rôle : tests de validation du document, stockage bytea et limites du jeton
 * TSA retourné par le client FastAPI mocké.
 */

import { BadGatewayException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import { DocumentTimestampsRepository } from '../document-timestamps/document-timestamps.repository';
import { DocumentIntelligenceClient } from '../services/document-intelligence.client';
import { TimestampDocumentUseCase } from './timestamp-document.use-case';

const USER_ID = '123e4567-e89b-42d3-a456-426614174000';
const ORG_ID = '123e4567-e89b-42d3-b456-426614174001';
const DOC_ID = '123e4567-e89b-42d3-a456-426614174002';
const KEY = 'stable-timestamp-key';
const TOKEN = Buffer.from('timestamp-proof').toString('base64');
const STAMPED_AT = '2026-12-03T10:00:00.000Z';
const ctx: RequestContext = {
  userId: USER_ID,
  organizationIds: [ORG_ID],
  organizationId: ORG_ID,
  permissions: new Set(['documents.write']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: USER_ID,
  rateLimitPolicy: null,
};

function document(status: 'clean' | 'pending') {
  return { id: DOC_ID, sha256: 'a'.repeat(64), scan_status: status };
}

function proofRow(token = Buffer.from(TOKEN, 'base64')) {
  return {
    id: '123e4567-e89b-42d3-a456-426614174003',
    document_id: DOC_ID,
    authority: 'TSA CAMEROON',
    hash_algorithm: 'sha256' as const,
    token,
    stamped_at: new Date(STAMPED_AT),
    verified_at: null,
    created_at: new Date(STAMPED_AT),
  };
}

describe('TimestampDocumentUseCase', () => {
  const documents = { findById: vi.fn() };
  const timestamps = {
    create: vi.fn(),
    findByIdentity: vi.fn(),
  };
  const intelligence = { requestTimestamp: vi.fn() };
  let useCase: TimestampDocumentUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new TimestampDocumentUseCase(
      documents as unknown as DocumentsRepository,
      timestamps as unknown as DocumentTimestampsRepository,
      intelligence as unknown as DocumentIntelligenceClient,
    );
    documents.findById.mockResolvedValue(document('clean'));
    intelligence.requestTimestamp.mockResolvedValue({
      authority: 'TSA CAMEROON',
      hashAlgorithm: 'sha256',
      tokenBase64: TOKEN,
      stampedAt: STAMPED_AT,
    });
    timestamps.create.mockResolvedValue(proofRow());
  });

  it('n’envoie que le SHA-256 et persiste le jeton en octets', async () => {
    const result = await useCase.execute(ctx, {
      documentId: DOC_ID,
      idempotencyKey: KEY,
    });

    expect(intelligence.requestTimestamp).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: DOC_ID,
        sha256: 'a'.repeat(64),
        hashAlgorithm: 'sha256',
        idempotencyKey: KEY,
      }),
    );
    expect(timestamps.create).toHaveBeenCalledWith(
      ctx,
      ORG_ID,
      DOC_ID,
      'TSA CAMEROON',
      Buffer.from('timestamp-proof'),
      new Date(STAMPED_AT),
    );
    expect(result.tokenBase64).toBe(TOKEN);
  });

  it('refuse un document dont le scan n’est pas terminé proprement', async () => {
    documents.findById.mockResolvedValue(document('pending'));

    await expect(
      useCase.execute(ctx, { documentId: DOC_ID, idempotencyKey: KEY }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(intelligence.requestTimestamp).not.toHaveBeenCalled();
  });

  it('refuse un jeton supérieur à la limite du bytea SQL', async () => {
    intelligence.requestTimestamp.mockResolvedValue({
      authority: 'TSA CAMEROON',
      hashAlgorithm: 'sha256',
      tokenBase64: Buffer.alloc(65_537).toString('base64'),
      stampedAt: STAMPED_AT,
    });

    await expect(
      useCase.execute(ctx, { documentId: DOC_ID, idempotencyKey: KEY }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(timestamps.create).not.toHaveBeenCalled();
  });

  it('rejoue une preuve existante après conflit d’unicité', async () => {
    timestamps.create.mockRejectedValue({ code: '23505' });
    timestamps.findByIdentity.mockResolvedValue(proofRow());

    await expect(
      useCase.execute(ctx, { documentId: DOC_ID, idempotencyKey: KEY }),
    ).resolves.toMatchObject({
      id: '123e4567-e89b-42d3-a456-426614174003',
      tokenBase64: TOKEN,
    });
  });
});
