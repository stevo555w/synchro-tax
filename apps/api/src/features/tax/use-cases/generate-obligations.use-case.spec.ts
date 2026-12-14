import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { OrganizationObligationsRepository } from '../obligations/obligations.repository';
import { GenerateObligationsUseCase } from './generate-obligations.use-case';

const ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const context: TenantContext = {
  userId: null,
  organizationIds: [ORGANIZATION_ID],
};

const candidate = {
  periodStart: '2026-01-01',
  periodEnd: '2026-01-31',
  frequency: 'monthly' as const,
  obligationTypeId: '00000000-0000-4000-8000-000000000002',
  obligationCode: 'VAT',
  regimeCode: 'STANDARD',
  ruleId: '00000000-0000-4000-8000-000000000003',
  applicability: {},
  dueDateRule: { type: 'day_of_next_month', day: 28 },
};

describe('GenerateObligationsUseCase', () => {
  const obligations = {
    findGenerationCandidates: vi.fn(),
    insertGenerated: vi.fn(),
  };
  let useCase: GenerateObligationsUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new GenerateObligationsUseCase(
      obligations as unknown as OrganizationObligationsRepository,
    );
    obligations.findGenerationCandidates.mockResolvedValue([candidate]);
    obligations.insertGenerated.mockResolvedValue({
      inserted: 1,
      alreadyExisted: 0,
    });
  });

  it('builds calendar periods and assigns the next-month due date before idempotent insertion', async () => {
    await expect(
      useCase.execute(context, { organizationId: ORGANIZATION_ID, year: 2026 }),
    ).resolves.toEqual({
      organizationId: ORGANIZATION_ID,
      year: 2026,
      periodsConsidered: 17,
      candidates: 1,
      inserted: 1,
      alreadyExisted: 0,
    });

    expect(obligations.findGenerationCandidates).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      expect.arrayContaining([
        {
          frequency: 'monthly',
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
        },
        {
          frequency: 'quarterly',
          periodStart: '2026-01-01',
          periodEnd: '2026-03-31',
        },
        {
          frequency: 'annual',
          periodStart: '2026-01-01',
          periodEnd: '2026-12-31',
        },
      ]),
    );
    expect(obligations.insertGenerated).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      [{ ...candidate, dueDate: '2026-02-28' }],
    );
  });

  it('rejects a tenant not present in the RLS context before reading candidates', async () => {
    await expect(
      useCase.execute(
        { userId: null, organizationIds: [] },
        { organizationId: ORGANIZATION_ID, year: 2026 },
      ),
    ).rejects.toMatchObject({
      response: { code: 'tax_obligations.organization_not_found' },
    });
    expect(obligations.findGenerationCandidates).not.toHaveBeenCalled();
  });

  it('rejects rules whose applicability contract is unsupported', async () => {
    obligations.findGenerationCandidates.mockResolvedValue([
      { ...candidate, applicability: { countryCodes: ['CM'] } },
    ]);

    await expect(
      useCase.execute(context, { organizationId: ORGANIZATION_ID, year: 2026 }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(obligations.insertGenerated).not.toHaveBeenCalled();
  });

  it('rejects overlapping rules for the same obligation type and period', async () => {
    obligations.findGenerationCandidates.mockResolvedValue([
      candidate,
      { ...candidate, ruleId: '00000000-0000-4000-8000-000000000004' },
    ]);

    await expect(
      useCase.execute(context, { organizationId: ORGANIZATION_ID, year: 2026 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(obligations.insertGenerated).not.toHaveBeenCalled();
  });
});
