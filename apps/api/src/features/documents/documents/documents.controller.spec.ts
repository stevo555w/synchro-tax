/**
 * Rôle : vérifie que les handlers HTTP transmettent le contexte tenant et
 * les paramètres validés à la façade métier sans créer eux-mêmes d'accès SQL.
 */

import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsService } from './documents.service';
import { DocumentsController } from './documents.controller';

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

describe('DocumentsController', () => {
  const service = {
    list: vi.fn(),
    upload: vi.fn(),
    findById: vi.fn(),
    downloadUrl: vi.fn(),
    extract: vi.fn(),
    delete: vi.fn(),
  };
  let controller: DocumentsController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new DocumentsController(
      service as unknown as DocumentsService,
    );
  });

  it('transmet au service les filtres validés et le contexte courant', async () => {
    const query = { limit: 25, kind: 'receipt' } as const;
    service.list.mockResolvedValue({ items: [], nextCursor: null });

    await expect(controller.list(ctx, query)).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(service.list).toHaveBeenCalledWith(ctx, query);
  });

  it('refuse un upload sans fichier et ne lance pas le service', async () => {
    await expect(
      controller.upload(
        ctx,
        { kind: 'receipt', allowDuplicate: false },
        undefined,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(service.upload).not.toHaveBeenCalled();
  });

  it('ne reçoit jamais une organisation séparée de RequestContext', async () => {
    const file = {
      buffer: Buffer.from('%PDF-1.7'),
      mimetype: 'application/pdf',
      originalname: 'receipt.pdf',
      size: 8,
    };
    service.upload.mockResolvedValue({ id: 'document' });

    await controller.upload(
      ctx,
      { kind: 'receipt', allowDuplicate: false },
      file,
    );

    expect(service.upload).toHaveBeenCalledWith(ctx, {
      kind: 'receipt',
      allowDuplicate: false,
      file,
    });
  });
});
