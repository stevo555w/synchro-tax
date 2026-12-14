/**
 * Rôle : tests unitaires d'upload, de détection de doublons et de soumission
 * antivirus. Les frontières PostgreSQL, Storage et FastAPI sont mockées.
 *
 * Dépend de :
 *   - `./upload-document.use-case.ts`;
 *   - `documents.repository.ts`, `storage.service.ts` et le client FastAPI.
 *
 * Ressources DB touchées : aucune connexion réelle.
 * Outil : Vitest.
 */

import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import { DocumentIntelligenceClient } from '../services/document-intelligence.client';
import { StorageService } from '../../../supabase/storage.service';
import { UploadDocumentUseCase } from './upload-document.use-case';

const OWNER_ID = '123e4567-e89b-42d3-a456-426614174000';
const ORGANIZATION_ID = '123e4567-e89b-42d3-b456-426614174001';
const DOCUMENT_ID = '123e4567-e89b-42d3-a456-426614174002';
const FILE_BUFFER = Buffer.from('%PDF-1.7\nsample document');
const context: RequestContext = {
  userId: OWNER_ID,
  organizationIds: [ORGANIZATION_ID],
  organizationId: ORGANIZATION_ID,
  permissions: new Set(['documents.write']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: OWNER_ID,
  rateLimitPolicy: null,
};

describe('UploadDocumentUseCase', () => {
  const documents = {
    findActiveDuplicate: vi.fn(),
    createUploaded: vi.fn(),
    setScanResult: vi.fn(),
  };
  const storage = {
    upload: vi.fn(),
    delete: vi.fn(),
  };
  const intelligence = {
    scanDocument: vi.fn(),
  };
  let useCase: UploadDocumentUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    documents.findActiveDuplicate.mockResolvedValue(null);
    documents.createUploaded.mockResolvedValue({
      id: DOCUMENT_ID,
      original_filename: 'tax-document.pdf',
      size_bytes: String(FILE_BUFFER.length),
      mime_type: 'application/pdf',
      scan_status: 'pending',
    });
    documents.setScanResult.mockResolvedValue(null);
    intelligence.scanDocument.mockResolvedValue({ accepted: true });
    useCase = new UploadDocumentUseCase(
      documents as unknown as DocumentsRepository,
      storage as unknown as StorageService,
      intelligence as unknown as DocumentIntelligenceClient,
    );
  });

  it('stocke le contenu privé, crée les métadonnées et soumet le scan', async () => {
    const result = await useCase.execute(context, {
      kind: 'supporting_document',
      file: {
        buffer: FILE_BUFFER,
        mimetype: 'application/pdf',
        originalname: '../../tax-document.pdf',
        size: FILE_BUFFER.length,
      },
    });

    expect(storage.upload).toHaveBeenCalledOnce();
    const [storageKey] = storage.upload.mock.calls[0]!;
    expect(storageKey).toMatch(
      new RegExp(`^orgs/${ORGANIZATION_ID}/docs/\\d{4}/\\d{2}/`),
    );
    expect(documents.createUploaded).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        organizationId: ORGANIZATION_ID,
        uploadedBy: OWNER_ID,
        kind: 'supporting_document',
        originalFilename: 'tax-document.pdf',
        mimeType: 'application/pdf',
        sizeBytes: FILE_BUFFER.length,
      }),
    );
    expect(intelligence.scanDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: DOCUMENT_ID,
        organizationId: ORGANIZATION_ID,
        correlationId: OWNER_ID,
        idempotencyKey: DOCUMENT_ID,
      }),
    );
    expect(result).toMatchObject({
      id: DOCUMENT_ID,
      name: 'tax-document.pdf',
      mimeType: 'application/pdf',
      scanStatus: 'pending',
      duplicate: false,
    });
  });

  it('refuse un type MIME non supporté avant le stockage', async () => {
    await expect(
      useCase.execute(context, {
        kind: 'other',
        file: {
          buffer: FILE_BUFFER,
          mimetype: 'text/html',
          originalname: 'payload.html',
          size: FILE_BUFFER.length,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('refuse un PDF dont les octets ne correspondent pas au MIME déclaré', async () => {
    await expect(
      useCase.execute(context, {
        kind: 'other',
        file: {
          buffer: Buffer.from('not a PDF'),
          mimetype: 'application/pdf',
          originalname: 'document.pdf',
          size: Buffer.byteLength('not a PDF'),
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('refuse un doublon actif sauf si allowDuplicate est explicitement vrai', async () => {
    documents.findActiveDuplicate.mockResolvedValue({ id: DOCUMENT_ID });

    await expect(
      useCase.execute(context, {
        kind: 'other',
        file: {
          buffer: FILE_BUFFER,
          mimetype: 'application/pdf',
          originalname: 'document.pdf',
          size: FILE_BUFFER.length,
        },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(storage.upload).not.toHaveBeenCalled();

    documents.findActiveDuplicate.mockResolvedValue({ id: DOCUMENT_ID });
    const result = await useCase.execute(context, {
      kind: 'other',
      allowDuplicate: true,
      file: {
        buffer: FILE_BUFFER,
        mimetype: 'application/pdf',
        originalname: 'document.pdf',
        size: FILE_BUFFER.length,
      },
    });
    expect(storage.upload).toHaveBeenCalledOnce();
    expect(result.duplicate).toBe(true);
  });

  it('supprime le fichier si la création SQL échoue', async () => {
    const databaseError = new Error('database unavailable');
    documents.createUploaded.mockRejectedValue(databaseError);

    await expect(
      useCase.execute(context, {
        kind: 'other',
        file: {
          buffer: FILE_BUFFER,
          mimetype: 'application/pdf',
          originalname: 'document.pdf',
          size: FILE_BUFFER.length,
        },
      }),
    ).rejects.toBe(databaseError);

    expect(storage.upload).toHaveBeenCalledOnce();
    expect(storage.delete).toHaveBeenCalledOnce();
    expect(intelligence.scanDocument).not.toHaveBeenCalled();
  });

  it('marque failed et journalise si FastAPI ne peut accepter le scan', async () => {
    intelligence.scanDocument.mockRejectedValue(new Error('service down'));
    documents.setScanResult.mockResolvedValue({
      id: DOCUMENT_ID,
      original_filename: 'document.pdf',
      size_bytes: String(FILE_BUFFER.length),
      mime_type: 'application/pdf',
      scan_status: 'failed',
    });

    const result = await useCase.execute(context, {
      kind: 'other',
      file: {
        buffer: FILE_BUFFER,
        mimetype: 'application/pdf',
        originalname: 'document.pdf',
        size: FILE_BUFFER.length,
      },
    });

    expect(documents.setScanResult).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ documentId: DOCUMENT_ID, status: 'failed' }),
    );
    expect(result.scanStatus).toBe('failed');
  });
});
