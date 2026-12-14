/**
 * Rôle : tests unitaires des règles applicatives du catalogue des règles.
 * Les dépôts sont des mocks déterministes; aucun pool PostgreSQL n'est ouvert.
 */
import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RulesRepository, type RuleRow } from './rules.repository';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';
import { RulesService } from './rules.service';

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

const rule: RuleRow = {
  id: '00000000-0000-4000-8000-000000000010',
  ruleSetId: '00000000-0000-4000-8000-000000000011',
  obligationTypeId: '00000000-0000-4000-8000-000000000012',
  obligationCode: 'vat_monthly',
  obligationLabel: 'TVA mensuelle',
  applicability: {},
  formula: { type: 'rate_on_base', base: 'income', rate_percent: '2' },
  dueDateRule: { type: 'day_of_next_month', day: 15 },
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
};

describe('RulesService', () => {
  const repository = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const ruleSets = { findById: vi.fn() };
  const service = new RulesService(
    repository as unknown as RulesRepository,
    ruleSets as unknown as RuleSetsRepository,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('maps a rule to the public API shape', async () => {
    repository.findById.mockResolvedValue(rule);

    await expect(service.findById(ctx, rule.id)).resolves.toEqual({
      ...rule,
      createdAt: rule.createdAt.toISOString(),
    });
  });

  it('returns a stable 404 when the rule is absent', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findById(ctx, rule.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses creation in a non-draft parent without inserting', async () => {
    ruleSets.findById.mockResolvedValue({
      id: rule.ruleSetId,
      status: 'validated',
    });

    await expect(
      service.create(ctx, {
        ruleSetId: rule.ruleSetId,
        obligationTypeId: rule.obligationTypeId,
        applicability: {},
        formula: rule.formula,
        dueDateRule: rule.dueDateRule,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
  });
});
