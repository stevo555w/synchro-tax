/**
 * Rôle : tests unitaires de mapping, détails, extraction et suppression
 * logique; toutes les frontières externes sont mockées.
 */

import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from './documents.repository';
import { UploadDocumentUseCase } from '../use-cases/upload-document.use-case';
import { SignedDownloadUrlUseCase } from '../use-cases/signed-download-url.use-case';
import { StorageService } from '../../../supabase/storage.service';
import { DocumentIntelligenceClient } from '../services/document-intelligence.client';
import { DocumentLinksService } from '../document-links/document-links.service';
import { DocumentTimestampsService } from '../document-timestamps/document-timestamps.service';
import { DocumentsService } from './documents.service';

const USER_ID = '123e4567-e89b-42d3-a456-426614174000';
const ORG_ID = '123e4567-e89b-42d3-b456-426614174001';
const DOC_ID = '123e4567-e89b-42d3-a456-426614174002';
const ctx: RequestContext = {
  userId: USER_ID,
  organizationIds: [ORG_ID],
  organizationId: ORG_ID,
  permissions: new Set(['documents.read', 'documents.write']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: USER_ID,
  rateLimitPolicy: null,
};

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: DOC_ID,
    organization_id: ORG_ID,
    uploaded_by: USER_ID,
    kind: 'receipt',
    original_filename: 'receipt.pdf',
    mime_type: 'application/pdf',
    size_bytes: '25',
    sha256: 'a'.repeat(64),
    storage_key: 'orgs/org/docs/2026/12/document',
    scan_status: 'clean',
    scanned_at: new Date('2026-12-03T09:00:00.000Z'),
    created_at: new Date('2026-12-03T08:00:00.000Z'),
    deleted_at: null,
    deleted_by: null,
    ...overrides,
  };
}

describe('DocumentsService', () => {
  const repo = {
    list: vi.fn(),
    findById: vi.fn(),
    softDelete: vi.fn(),
  };
  const upload = { execute: vi.fn() };
  const signedDownload = { execute: vi.fn() };
  const storage = { download: vi.fn() };
  const intelligence = { extractReceipt: vi.fn() };
  const links = { listByDocument: vi.fn() };
  const timestamps = { list: vi.fn() };
  let service: DocumentsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DocumentsService(
      repo as unknown as DocumentsRepository,
      upload as unknown as UploadDocumentUseCase,
      signedDownload as unknown as SignedDownloadUrlUseCase,
      storage as unknown as StorageService,
      intelligence as unknown as DocumentIntelligenceClient,
      links as unknown as DocumentLinksService,
      timestamps as unknown as DocumentTimestampsService,
    );
    links.listByDocument.mockResolvedValue({
      items: [],
      nextCursor: null,
    });
    timestamps.list.mockResolvedValue({
      items: [],
      nextCursor: null,
    });
  });

  it('retourne une page paginée sans exposer la clé Storage', async () => {
    repo.list.mockResolvedValue({ items: [row()], nextCursor: 'next' });

    const result = await service.list(ctx, { limit: 50 });

    expect(result.items[0]).toMatchObject({
      id: DOC_ID,
      name: 'receipt.pdf',
      scanStatus: 'clean',
    });
    expect(result.items[0]).not.toHaveProperty('storageKey');
    expect(result.nextCursor).toBe('next');
  });

  it('inclut les rattachements et les preuves au détail', async () => {
    repo.findById.mockResolvedValue(row());
    links.listByDocument.mockResolvedValue({
      items: [{ id: 'link' }],
      nextCursor: null,
    });
    timestamps.list.mockResolvedValue({
      items: [{ id: 'timestamp' }],
      nextCursor: null,
    });

    await expect(service.findById(ctx, DOC_ID)).resolves.toMatchObject({
      id: DOC_ID,
      links: { items: [{ id: 'link' }] },
      timestamps: { items: [{ id: 'timestamp' }] },
    });
  });

  it('transmet le document propre au service OCR sans persister la réponse', async () => {
    repo.findById.mockResolvedValue(row());
    const contents = Buffer.from('receipt data');
    storage.download.mockResolvedValue({
      stream: Readable.from([contents]),
    });
    intelligence.extractReceipt.mockResolvedValue({ amount: '12.50' });

    await expect(service.extract(ctx, DOC_ID)).resolves.toEqual({
      amount: '12.50',
    });
    expect(intelligence.extractReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: DOC_ID,
        contentBase64: contents.toString('base64'),
        correlationId: USER_ID,
      }),
    );
  });

  it('retourne la suppression logique existante en cas de replay', async () => {
    const deletedAt = new Date('2026-12-03T10:00:00.000Z');
    repo.softDelete.mockResolvedValue(null);
    repo.findById.mockResolvedValue(row({ deleted_at: deletedAt }));

    await expect(service.delete(ctx, DOC_ID)).resolves.toEqual({
      id: DOC_ID,
      deletedAt: deletedAt.toISOString(),
    });
  });
});
