/**
 * Rôle : vérifie que les deux contrôleurs de rattachements transmettent
 * contexte, cible et identifiants parent/enfant à la façade.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import {
  DocumentItemLinksController,
  DocumentLinksController,
} from './document-links.controller';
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

describe('Document links controllers', () => {
  const service = {
    list: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  };
  let listController: DocumentLinksController;
  let itemController: DocumentItemLinksController;

  beforeEach(() => {
    vi.clearAllMocks();
    listController = new DocumentLinksController(
      service as unknown as DocumentLinksService,
    );
    itemController = new DocumentItemLinksController(
      service as unknown as DocumentLinksService,
    );
  });

  it('liste par cible avec le RequestContext actif', async () => {
    const query = {
      targetType: 'invoice' as const,
      targetId: '123e4567-e89b-42d3-a456-426614174002',
      limit: 50,
    };
    service.list.mockResolvedValue({ items: [], nextCursor: null });

    await listController.list(ctx, query);

    expect(service.list).toHaveBeenCalledWith(ctx, query);
  });

  it('transmet la cible discriminée au document parent attendu', async () => {
    const documentId = '123e4567-e89b-42d3-a456-426614174003';
    const target = {
      targetType: 'organization_profile' as const,
    };
    service.create.mockResolvedValue({ id: 'link' });

    await itemController.create(ctx, documentId, target);

    expect(service.create).toHaveBeenCalledWith(ctx, documentId, target);
  });

  it('détache par identifiants document et lien', async () => {
    await itemController.delete(
      ctx,
      '123e4567-e89b-42d3-a456-426614174003',
      '123e4567-e89b-42d3-a456-426614174004',
    );

    expect(service.delete).toHaveBeenCalledWith(
      ctx,
      '123e4567-e89b-42d3-a456-426614174003',
      '123e4567-e89b-42d3-a456-426614174004',
    );
  });
});
