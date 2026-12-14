/**
 * Rôle : vérifie la projection des liens, la délégation à l'use case et le
 * refus de détacher un lien absent.
 */

import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentLinksRepository } from './document-links.repository';
import { LinkDocumentUseCase } from '../use-cases/link-document.use-case';
import { DocumentLinksService } from './document-links.service';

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
const row = {
  id: '123e4567-e89b-42d3-a456-426614174002',
  document_id: '123e4567-e89b-42d3-a456-426614174003',
  accounting_entry_id: '123e4567-e89b-42d3-a456-426614174004',
  invoice_id: null,
  declaration_case_id: null,
  payment_attempt_id: null,
  organization_profile: false,
  linked_at: new Date('2026-12-03T10:00:00.000Z'),
  document_filename: 'receipt.pdf',
  document_mime_type: 'application/pdf',
  document_scan_status: 'clean' as const,
};

describe('DocumentLinksService', () => {
  const repo = {
    list: vi.fn(),
    listByDocument: vi.fn(),
    findById: vi.fn(),
    delete: vi.fn(),
  };
  const linkDocument = { execute: vi.fn() };
  let service: DocumentLinksService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DocumentLinksService(
      repo as unknown as DocumentLinksRepository,
      linkDocument as unknown as LinkDocumentUseCase,
    );
  });

  it('mappe la page SQL en réponse d’API typée', async () => {
    repo.list.mockResolvedValue({ items: [row], nextCursor: null });

    await expect(
      service.list(ctx, {
        targetType: 'accounting_entry',
        targetId: row.accounting_entry_id,
        limit: 50,
      }),
    ).resolves.toMatchObject({
      items: [
        {
          documentId: row.document_id,
          targetType: 'accounting_entry',
          targetId: row.accounting_entry_id,
          document: { filename: 'receipt.pdf' },
        },
      ],
    });
  });

  it('délègue la création au use case de validation', async () => {
    const target = {
      targetType: 'invoice' as const,
      targetId: '123e4567-e89b-42d3-a456-426614174005',
    };
    linkDocument.execute.mockResolvedValue({ id: row.id });

    await service.create(ctx, row.document_id, target);

    expect(linkDocument.execute).toHaveBeenCalledWith(ctx, {
      documentId: row.document_id,
      target,
    });
  });

  it('ne détache pas une cible hors du document courant', async () => {
    repo.findById.mockResolvedValue(null);

    await expect(
      service.delete(ctx, row.document_id, row.id),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.delete).not.toHaveBeenCalled();
  });
});
