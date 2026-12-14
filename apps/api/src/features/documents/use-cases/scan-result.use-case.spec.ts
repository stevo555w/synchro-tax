/**
 * Rôle : tests d'idempotence et de transition terminale du callback antivirus.
 * Le dépôt SQL est mocké; aucun secret ni réseau n'est utilisé.
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocumentsRepository } from '../documents/documents.repository';
import { ScanResultUseCase } from './scan-result.use-case';

const ORGANIZATION_ID = '123e4567-e89b-42d3-b456-426614174001';
const DOCUMENT_ID = '123e4567-e89b-42d3-a456-426614174002';
const SCANNED_AT = new Date('2026-12-03T10:00:00.000Z');

describe('ScanResultUseCase', () => {
  const documents = {
    setScanResultFromInternal: vi.fn(),
    findByIdFromInternal: vi.fn(),
  };
  let useCase: ScanResultUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new ScanResultUseCase(
      documents as unknown as DocumentsRepository,
    );
  });

  it('applique un premier résultat terminal', async () => {
    documents.setScanResultFromInternal.mockResolvedValue({
      id: DOCUMENT_ID,
      scan_status: 'clean',
      scanned_at: SCANNED_AT,
    });

    await expect(
      useCase.execute({
        organizationId: ORGANIZATION_ID,
        documentId: DOCUMENT_ID,
        status: 'clean',
        scannedAt: SCANNED_AT,
      }),
    ).resolves.toEqual({
      documentId: DOCUMENT_ID,
      scanStatus: 'clean',
      scannedAt: SCANNED_AT.toISOString(),
    });
    expect(documents.findByIdFromInternal).not.toHaveBeenCalled();
  });

  it('rejoue le même résultat terminal sans seconde mutation', async () => {
    documents.setScanResultFromInternal.mockResolvedValue(null);
    documents.findByIdFromInternal.mockResolvedValue({
      id: DOCUMENT_ID,
      scan_status: 'infected',
      scanned_at: SCANNED_AT,
      deleted_at: null,
    });

    await expect(
      useCase.execute({
        organizationId: ORGANIZATION_ID,
        documentId: DOCUMENT_ID,
        status: 'infected',
        scannedAt: SCANNED_AT,
      }),
    ).resolves.toMatchObject({ scanStatus: 'infected' });
  });

  it('refuse un résultat terminal contradictoire', async () => {
    documents.setScanResultFromInternal.mockResolvedValue(null);
    documents.findByIdFromInternal.mockResolvedValue({
      id: DOCUMENT_ID,
      scan_status: 'clean',
      scanned_at: SCANNED_AT,
      deleted_at: null,
    });

    await expect(
      useCase.execute({
        organizationId: ORGANIZATION_ID,
        documentId: DOCUMENT_ID,
        status: 'infected',
        scannedAt: SCANNED_AT,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('ne traite pas un document supprimé ou hors tenant', async () => {
    documents.setScanResultFromInternal.mockResolvedValue(null);
    documents.findByIdFromInternal.mockResolvedValue({
      id: DOCUMENT_ID,
      scan_status: 'pending',
      scanned_at: null,
      deleted_at: SCANNED_AT,
    });

    await expect(
      useCase.execute({
        organizationId: ORGANIZATION_ID,
        documentId: DOCUMENT_ID,
        status: 'clean',
        scannedAt: SCANNED_AT,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
