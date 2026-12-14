/**
 * Rôle : vérifie la délégation des routes timestamp avec le contexte tenant
 * et l'obligation de fournir une clé d'idempotence.
 */

import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentTimestampsService } from './document-timestamps.service';
import { DocumentTimestampsController } from './document-timestamps.controller';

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
const timestampId = '123e4567-e89b-42d3-a456-426614174003';

describe('DocumentTimestampsController', () => {
  const service = {
    list: vi.fn(),
    create: vi.fn(),
    verify: vi.fn(),
  };
  let controller: DocumentTimestampsController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new DocumentTimestampsController(
      service as unknown as DocumentTimestampsService,
    );
  });

  it('liste les preuves du document courant', async () => {
    const query = { limit: 50 };
    service.list.mockResolvedValue({ items: [], nextCursor: null });

    await controller.list(ctx, documentId, query);

    expect(service.list).toHaveBeenCalledWith(ctx, documentId, query);
  });

  it('requiert une clé pour créer une preuve', async () => {
    expect(() => controller.create(ctx, documentId, undefined)).toThrow(
      BadRequestException,
    );
    await controller.create(ctx, documentId, 'timestamp-key');
    expect(service.create).toHaveBeenCalledWith(
      ctx,
      documentId,
      'timestamp-key',
    );
  });

  it('requiert une clé et délègue la vérification', async () => {
    expect(() =>
      controller.verify(ctx, documentId, timestampId, undefined),
    ).toThrow(BadRequestException);
    await controller.verify(ctx, documentId, timestampId, 'verify-key');

    expect(service.verify).toHaveBeenCalledWith(
      ctx,
      documentId,
      timestampId,
      'verify-key',
    );
  });
});
