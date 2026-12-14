/**
 * Rôle : tests de rattachement propre, idempotence et concurrence sur les
 * index uniques partiels. Dépôts mockés, aucune base réelle.
 */

import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import { DocumentLinksRepository } from '../document-links/document-links.repository';
import { LinkDocumentUseCase } from './link-document.use-case';

const USER_ID = '123e4567-e89b-42d3-a456-426614174000';
const ORG_ID = '123e4567-e89b-42d3-b456-426614174001';
const DOC_ID = '123e4567-e89b-42d3-a456-426614174002';
const ENTRY_ID = '123e4567-e89b-42d3-a456-426614174003';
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
const target = { targetType: 'accounting_entry' as const, targetId: ENTRY_ID };

function linkRow() {
  return {
    id: '123e4567-e89b-42d3-a456-426614174004',
    document_id: DOC_ID,
    accounting_entry_id: ENTRY_ID,
    invoice_id: null,
    declaration_case_id: null,
    payment_attempt_id: null,
    organization_profile: false,
    linked_at: new Date('2026-12-03T10:00:00.000Z'),
    document_filename: 'receipt.pdf',
    document_mime_type: 'application/pdf',
    document_scan_status: 'clean' as const,
  };
}

describe('LinkDocumentUseCase', () => {
  const documents = { findById: vi.fn() };
  const links = {
    findByTarget: vi.fn(),
    create: vi.fn(),
  };
  let useCase: LinkDocumentUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new LinkDocumentUseCase(
      documents as unknown as DocumentsRepository,
      links as unknown as DocumentLinksRepository,
    );
    documents.findById.mockResolvedValue({
      id: DOC_ID,
      scan_status: 'clean',
    });
    links.findByTarget.mockResolvedValue(null);
    links.create.mockResolvedValue(linkRow());
  });

  it('crée un rattachement avec le tenant/utilisateur du contexte', async () => {
    const result = await useCase.execute(ctx, { documentId: DOC_ID, target });

    expect(links.create).toHaveBeenCalledWith(
      ctx,
      ORG_ID,
      DOC_ID,
      USER_ID,
      target,
    );
    expect(result).toMatchObject({
      documentId: DOC_ID,
      target,
      document: { filename: 'receipt.pdf', scanStatus: 'clean' },
    });
  });

  it('renvoie le lien identique sans créer un doublon', async () => {
    links.findByTarget.mockResolvedValue(linkRow());

    await useCase.execute(ctx, { documentId: DOC_ID, target });

    expect(links.create).not.toHaveBeenCalled();
  });

  it('refuse une pièce absente ou non clean', async () => {
    documents.findById.mockResolvedValue(null);
    await expect(
      useCase.execute(ctx, { documentId: DOC_ID, target }),
    ).rejects.toBeInstanceOf(NotFoundException);

    documents.findById.mockResolvedValue({
      id: DOC_ID,
      scan_status: 'pending',
    });
    await expect(
      useCase.execute(ctx, { documentId: DOC_ID, target }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(links.create).not.toHaveBeenCalled();
  });

  it('récupère le lien existant après une course sur une contrainte unique', async () => {
    links.findByTarget
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(linkRow());
    links.create.mockRejectedValue({ code: '23505' });

    await expect(
      useCase.execute(ctx, { documentId: DOC_ID, target }),
    ).resolves.toMatchObject({ documentId: DOC_ID });
    expect(links.findByTarget).toHaveBeenCalledTimes(2);
  });
});
