/**
 * Rôle : vérifie la projection base64 des preuves et la délégation des
 * opérations TSA aux cas d'usage.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import { DocumentTimestampsRepository } from './document-timestamps.repository';
import { TimestampDocumentUseCase } from '../use-cases/timestamp-document.use-case';
import { VerifyDocumentTimestampUseCase } from '../use-cases/verify-document-timestamp.use-case';
import { DocumentTimestampsService } from './document-timestamps.service';

const ctx: RequestContext = {
  userId: '123e4567-e89b-42d3-a456-426614174000',
  organizationIds: ['123e4567-e89b-42d3-b456-426614174001'],
  organizationId: '123e4567-e89b-42d3-b456-426614174001',
  permissions: new Set(['documents.read', 'documents.write']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: '123e4567-e89b-42d3-a456-426614174000',
  rateLimitPolicy: null,
};
const documentId = '123e4567-e89b-42d3-a456-426614174002';
const row = {
  id: '123e4567-e89b-42d3-a456-426614174003',
  document_id: documentId,
  authority: 'TSA CAMEROON',
  hash_algorithm: 'sha256' as const,
  token: Buffer.from('proof'),
  stamped_at: new Date('2026-12-03T10:00:00.000Z'),
  verified_at: null,
  created_at: new Date('2026-12-03T10:00:00.000Z'),
};

describe('DocumentTimestampsService', () => {
  const documents = { findById: vi.fn() };
  const repo = { listByDocument: vi.fn() };
  const createUseCase = { execute: vi.fn() };
  const verifyUseCase = { execute: vi.fn() };
  let service: DocumentTimestampsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DocumentTimestampsService(
      documents as unknown as DocumentsRepository,
      repo as unknown as DocumentTimestampsRepository,
      createUseCase as unknown as TimestampDocumentUseCase,
      verifyUseCase as unknown as VerifyDocumentTimestampUseCase,
    );
    documents.findById.mockResolvedValue({ id: documentId });
    repo.listByDocument.mockResolvedValue({ items: [row], nextCursor: null });
  });

  it('liste les preuves du document actif avec le jeton base64', async () => {
    await expect(
      service.list(ctx, documentId, { limit: 50 }),
    ).resolves.toMatchObject({
      items: [
        {
          documentId,
          authority: 'TSA CAMEROON',
          tokenBase64: Buffer.from('proof').toString('base64'),
        },
      ],
    });
  });

  it('refuse la lecture si le document est absent ou supprimé', async () => {
    documents.findById.mockResolvedValue(null);

    await expect(
      service.list(ctx, documentId, { limit: 50 }),
    ).rejects.toThrow();
    expect(repo.listByDocument).not.toHaveBeenCalled();
  });

  it('délègue la demande d’horodatage et la vérification', async () => {
    createUseCase.execute.mockResolvedValue({ id: row.id });
    verifyUseCase.execute.mockResolvedValue({ valid: true });

    await service.create(ctx, documentId, 'timestamp-key');
    await service.verify(ctx, documentId, row.id, 'verify-key');

    expect(createUseCase.execute).toHaveBeenCalledWith(ctx, {
      documentId,
      idempotencyKey: 'timestamp-key',
    });
    expect(verifyUseCase.execute).toHaveBeenCalledWith(ctx, {
      documentId,
      timestampId: row.id,
      idempotencyKey: 'verify-key',
    });
  });
});
