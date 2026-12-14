import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TaxCalculationEntriesService } from './tax-calculation-entries.service';
import { TaxCalculationEntriesController } from './calculation-entries.controller';

const CALCULATION_ID = '00000000-0000-4000-8000-000000000001';
const ENTRY_ID = '00000000-0000-4000-8000-000000000002';
const context: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000003',
  organizationIds: ['00000000-0000-4000-8000-000000000004'],
  organizationId: '00000000-0000-4000-8000-000000000004',
  permissions: new Set(['tax.read']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000005',
  rateLimitPolicy: null,
};

describe('TaxCalculationEntriesController', () => {
  it('passes the tenant context and route parent to the paginated service', async () => {
    const result = { items: [], nextCursor: null };
    const service = {
      list: vi.fn().mockResolvedValue(result),
      findById: vi.fn(),
    };
    const controller = new TaxCalculationEntriesController(
      service as unknown as TaxCalculationEntriesService,
    );
    const query = { limit: 25 };

    await expect(
      controller.list(context, CALCULATION_ID, query),
    ).resolves.toEqual(result);
    expect(service.list).toHaveBeenCalledWith(context, CALCULATION_ID, query);
  });

  it('uses the parent and source path parameters for detail lookup', async () => {
    const entry = {
      calculationId: CALCULATION_ID,
      accountingEntryId: ENTRY_ID,
    };
    const service = {
      list: vi.fn(),
      findById: vi.fn().mockResolvedValue(entry),
    };
    const controller = new TaxCalculationEntriesController(
      service as unknown as TaxCalculationEntriesService,
    );

    await expect(
      controller.findById(context, CALCULATION_ID, ENTRY_ID),
    ).resolves.toEqual(entry);
    expect(service.findById).toHaveBeenCalledWith(
      context,
      CALCULATION_ID,
      ENTRY_ID,
    );
  });
});
