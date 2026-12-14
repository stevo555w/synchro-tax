import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  TaxCalculationRow,
  TaxCalculationsRepository,
} from './tax-calculations.repository';
import { TaxCalculationsService } from './tax-calculations.service';

const ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const CALCULATION_ID = '00000000-0000-4000-8000-000000000002';

const context: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000003',
  organizationIds: [ORGANIZATION_ID],
  organizationId: ORGANIZATION_ID,
  permissions: new Set(['tax.read']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000004',
  rateLimitPolicy: null,
};

const row: TaxCalculationRow = {
  id: CALCULATION_ID,
  organizationId: ORGANIZATION_ID,
  obligationId: '00000000-0000-4000-8000-000000000005',
  ruleId: '00000000-0000-4000-8000-000000000006',
  periodStart: '2026-01-01',
  periodEnd: '2026-01-31',
  inputs: { base: '100.00' },
  resultAmount: '5.00',
  currency: 'XAF',
  explanation: [{ step: 'rate', value: '5.00' }],
  isOfficial: true,
  isDemonstration: false,
  calculatedBy: context.userId!,
  calculatedAt: new Date('2026-02-01T10:00:00.000Z'),
  supersedesId: null,
};

describe('TaxCalculationsService', () => {
  it('scopes detail reads to the active organization and serializes the timestamp', async () => {
    const repository = {
      findById: vi.fn().mockResolvedValue(row),
      list: vi.fn(),
    };
    const service = new TaxCalculationsService(
      repository as unknown as TaxCalculationsRepository,
    );

    await expect(service.findById(context, CALCULATION_ID)).resolves.toEqual({
      ...row,
      calculatedAt: '2026-02-01T10:00:00.000Z',
    });
    expect(repository.findById).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      CALCULATION_ID,
    );
  });

  it('returns the same not-found response for absent and cross-tenant calculations', async () => {
    const repository = {
      findById: vi.fn().mockResolvedValue(null),
      list: vi.fn(),
    };
    const service = new TaxCalculationsService(
      repository as unknown as TaxCalculationsRepository,
    );

    await expect(
      service.findById(context, CALCULATION_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('requires the tenant context instead of accepting an organization from the caller', async () => {
    const repository = { findById: vi.fn(), list: vi.fn() };
    const service = new TaxCalculationsService(
      repository as unknown as TaxCalculationsRepository,
    );

    await expect(
      service.findById({ ...context, organizationId: null }, CALCULATION_ID),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.findById).not.toHaveBeenCalled();
  });
});
