import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TaxCalculationRow } from './tax-calculations.repository';
import type { TaxCalculationsService } from './tax-calculations.service';
import type { CalculateUseCase } from '../use-cases/calculate.use-case';
import { TaxCalculationsController } from './tax-calculations.controller';

const ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const USER_ID = '00000000-0000-4000-8000-000000000002';
const OBLIGATION_ID = '00000000-0000-4000-8000-000000000003';
const CORRELATION_ID = '00000000-0000-4000-8000-000000000004';
const KEY = 'stable-tax-calculation-key';

const context: RequestContext = {
  userId: USER_ID,
  organizationIds: [ORGANIZATION_ID],
  organizationId: ORGANIZATION_ID,
  permissions: new Set(['tax.calculate']),
  user: null,
  sessionId: null,
  membershipId: null,
  correlationId: CORRELATION_ID,
  rateLimitPolicy: null,
};

const input = {
  obligationId: OBLIGATION_ID,
  inputs: { base: '100.00' },
  accountingEntryIds: [],
};

const row: TaxCalculationRow = {
  id: '00000000-0000-4000-8000-000000000005',
  organizationId: ORGANIZATION_ID,
  obligationId: OBLIGATION_ID,
  ruleId: '00000000-0000-4000-8000-000000000006',
  periodStart: '2026-01-01',
  periodEnd: '2026-01-31',
  inputs: input.inputs,
  resultAmount: '5.00',
  currency: 'XAF',
  explanation: [],
  isOfficial: true,
  isDemonstration: false,
  calculatedBy: USER_ID,
  calculatedAt: new Date('2026-02-01T10:00:00.000Z'),
  supersedesId: null,
};

const response = {
  ...row,
  calculatedAt: '2026-02-01T10:00:00.000Z',
};

describe('TaxCalculationsController', () => {
  it('passes the authenticated context, command, and idempotency key to the workflow', async () => {
    const service = {
      list: vi.fn(),
      findById: vi.fn(),
      toResponse: vi.fn().mockReturnValue(response),
    };
    const calculate = { execute: vi.fn().mockResolvedValue(row) };
    const controller = new TaxCalculationsController(
      service as unknown as TaxCalculationsService,
      calculate as unknown as CalculateUseCase,
    );

    await expect(controller.calculate(context, input, KEY)).resolves.toEqual(
      response,
    );
    expect(calculate.execute).toHaveBeenCalledWith(context, input, KEY);
    expect(service.toResponse).toHaveBeenCalledWith(row);
  });

  it('rejects a missing, too-short, or overlong idempotency key before starting the workflow', async () => {
    const service = { list: vi.fn(), findById: vi.fn(), toResponse: vi.fn() };
    const calculate = { execute: vi.fn() };
    const controller = new TaxCalculationsController(
      service as unknown as TaxCalculationsService,
      calculate as unknown as CalculateUseCase,
    );

    for (const invalidKey of [undefined, 'short', 'x'.repeat(121)]) {
      await expect(
        controller.calculate(context, input, invalidKey),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(calculate.execute).not.toHaveBeenCalled();
  });
});
