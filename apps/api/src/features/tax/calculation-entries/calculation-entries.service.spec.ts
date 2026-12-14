import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TaxCalculationEntriesRepository } from './calculation-entries.repository';
import type { TaxCalculationsRepository } from '../calculations/tax-calculations.repository';
import { TaxCalculationEntriesService } from './tax-calculation-entries.service';

const ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const CALCULATION_ID = '00000000-0000-4000-8000-000000000002';
const ENTRY_ID = '00000000-0000-4000-8000-000000000003';

const context: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000004',
  organizationIds: [ORGANIZATION_ID],
  organizationId: ORGANIZATION_ID,
  permissions: new Set(['tax.read']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000005',
  rateLimitPolicy: null,
};

const entry = {
  calculationId: CALCULATION_ID,
  accountingEntryId: ENTRY_ID,
  organizationId: ORGANIZATION_ID,
  amountUsed: '250.00',
};

describe('TaxCalculationEntriesService', () => {
  it('checks the parent calculation before listing its evidence', async () => {
    const calculations = {
      findById: vi.fn().mockResolvedValue({ id: CALCULATION_ID }),
    };
    const entries = {
      list: vi.fn().mockResolvedValue({ rows: [entry], nextCursor: null }),
      findById: vi.fn(),
    };
    const service = new TaxCalculationEntriesService(
      entries as unknown as TaxCalculationEntriesRepository,
      calculations as unknown as TaxCalculationsRepository,
    );
    const query = { limit: 50 };

    await expect(service.list(context, CALCULATION_ID, query)).resolves.toEqual(
      {
        items: [entry],
        nextCursor: null,
      },
    );
    expect(calculations.findById).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      CALCULATION_ID,
    );
    expect(entries.list).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      CALCULATION_ID,
      query,
    );
  });

  it('does not disclose evidence when the parent calculation is absent or out of scope', async () => {
    const calculations = { findById: vi.fn().mockResolvedValue(null) };
    const entries = { list: vi.fn(), findById: vi.fn() };
    const service = new TaxCalculationEntriesService(
      entries as unknown as TaxCalculationEntriesRepository,
      calculations as unknown as TaxCalculationsRepository,
    );

    await expect(
      service.list(context, CALCULATION_ID, { limit: 50 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(entries.list).not.toHaveBeenCalled();
  });

  it('requires the requested source to be linked to the requested parent', async () => {
    const calculations = {
      findById: vi.fn().mockResolvedValue({ id: CALCULATION_ID }),
    };
    const entries = {
      list: vi.fn(),
      findById: vi.fn().mockResolvedValue(entry),
    };
    const service = new TaxCalculationEntriesService(
      entries as unknown as TaxCalculationEntriesRepository,
      calculations as unknown as TaxCalculationsRepository,
    );

    await expect(
      service.findById(context, CALCULATION_ID, ENTRY_ID),
    ).resolves.toEqual(entry);
    expect(entries.findById).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      CALCULATION_ID,
      ENTRY_ID,
    );
  });
});
