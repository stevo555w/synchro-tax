/**
 * Rôle : tests unitaires des invariants de cycle de vie des jeux de règles.
 * Le dépôt est mocké; aucun appel PostgreSQL ou tax-engine n'est réalisé.
 */
import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RuleSetsRepository, type RuleSetRow } from './rule-sets.repository';
import { RuleSetsService } from './rule-sets.service';

const ctx: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000001',
  organizationIds: [],
  organizationId: null,
  permissions: new Set(['platform.validate_rules']),
  user: null,
  sessionId: '00000000-0000-4000-8000-000000000002',
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000003',
  rateLimitPolicy: null,
};

const draft: RuleSetRow = {
  id: '00000000-0000-4000-8000-000000000010',
  code: 'vat',
  version: 1,
  name: 'TVA',
  status: 'draft',
  countryCode: 'CM',
  authorityId: null,
  isDemonstration: false,
  sourceReference: null,
  sourceUrl: null,
  publishedOn: null,
  validDuring: null,
  createdBy: ctx.userId!,
  createdByName: 'Creator Example',
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  validatedBy: null,
  validatedAt: null,
  retiredAt: null,
};

describe('RuleSetsService', () => {
  const repository = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteDraft: vi.fn(),
    submitForValidation: vi.fn(),
    returnToDraft: vi.fn(),
    retire: vi.fn(),
  };
  const service = new RuleSetsService(
    repository as unknown as RuleSetsRepository,
  );

  beforeEach(() => vi.resetAllMocks());

  it('derives the creator from the authenticated context', async () => {
    repository.create.mockResolvedValue(draft);

    await service.create(ctx, {
      code: 'vat',
      version: 1,
      name: 'TVA',
      countryCode: 'CM',
      isDemonstration: false,
    });

    expect(repository.create).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ code: 'vat' }),
      ctx.userId,
    );
  });

  it('returns the creator display name with the rule set', async () => {
    repository.findById.mockResolvedValue(draft);

    await expect(service.findById(ctx, draft.id)).resolves.toMatchObject({
      createdBy: draft.createdBy,
      createdByName: 'Creator Example',
    });
  });

  it('does not expose a generic transition to validated', async () => {
    expect('publish' in service).toBe(false);
    expect('updateStatus' in service).toBe(false);
  });

  it('reports an absent game when a transition updates no row', async () => {
    repository.submitForValidation.mockResolvedValue(null);
    repository.findById.mockResolvedValue(null);

    await expect(
      service.submitForValidation(ctx, draft.id),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses to delete a game once it has left draft', async () => {
    repository.deleteDraft.mockResolvedValue(false);
    repository.findById.mockResolvedValue({
      ...draft,
      status: 'in_validation',
    });

    await expect(service.delete(ctx, draft.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
