/**
 * Rôle : tests des refus et de la génération d'URL temporaire sécurisée.
 * Les accès SQL et Storage sont simulés; aucun lien externe n'est créé.
 */

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { DocumentsRepository } from '../documents/documents.repository';
import { StorageService } from '../../../supabase/storage.service';
import {
  SIGNED_DOCUMENT_URL_TTL_SECONDS,
  SignedDownloadUrlUseCase,
} from './signed-download-url.use-case';

const context: TenantContext = {
  userId: '123e4567-e89b-42d3-a456-426614174000',
  organizationIds: ['123e4567-e89b-42d3-b456-426614174001'],
};

function document(scanStatus: 'pending' | 'clean' | 'infected' | 'failed') {
  return {
    id: '123e4567-e89b-42d3-a456-426614174002',
    storage_key: 'orgs/org/docs/2026/12/document',
    original_filename: 'receipt.pdf',
    mime_type: 'application/pdf',
    scan_status: scanStatus,
  };
}

describe('SignedDownloadUrlUseCase', () => {
  const documents = { findById: vi.fn() };
  const storage = { signedUrl: vi.fn() };
  let useCase: SignedDownloadUrlUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new SignedDownloadUrlUseCase(
      documents as unknown as DocumentsRepository,
      storage as unknown as StorageService,
    );
    storage.signedUrl.mockResolvedValue('https://storage.test/signed');
  });

  it('ne génère une URL de 300 secondes que pour un scan propre', async () => {
    documents.findById.mockResolvedValue(document('clean'));

    const result = await useCase.execute(context, {
      documentId: document('clean').id,
    });

    expect(storage.signedUrl).toHaveBeenCalledWith(
      'orgs/org/docs/2026/12/document',
      SIGNED_DOCUMENT_URL_TTL_SECONDS,
    );
    expect(result).toMatchObject({
      url: 'https://storage.test/signed',
      filename: 'receipt.pdf',
      mimeType: 'application/pdf',
    });
    expect(Date.parse(result.expiresAt)).toBeGreaterThan(Date.now());
  });

  it.each(['pending', 'failed'] as const)(
    'bloque le téléchargement si le scan est %s',
    async (status) => {
      documents.findById.mockResolvedValue(document(status));

      await expect(
        useCase.execute(context, { documentId: document(status).id }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(storage.signedUrl).not.toHaveBeenCalled();
    },
  );

  it('refuse explicitement un document infecté', async () => {
    documents.findById.mockResolvedValue(document('infected'));

    await expect(
      useCase.execute(context, { documentId: document('infected').id }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.signedUrl).not.toHaveBeenCalled();
  });

  it('masque un document absent ou supprimé', async () => {
    documents.findById.mockResolvedValue(null);

    await expect(
      useCase.execute(context, { documentId: document('clean').id }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.signedUrl).not.toHaveBeenCalled();
  });
});
