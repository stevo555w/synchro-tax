import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AccountingEntriesRepository } from '../../accounting/entries/accounting-entries.repository';
import type {
  TaxCalculationSource,
  TaxCalculationRow,
  TaxCalculationsRepository,
} from '../calculations/tax-calculations.repository';
import type { TaxEngineClient } from '../tax-engine.client';
import { CalculateUseCase } from './calculate.use-case';

const ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const USER_ID = '00000000-0000-4000-8000-000000000002';
const OBLIGATION_ID = '00000000-0000-4000-8000-000000000003';
const ENTRY_ID = '00000000-0000-4000-8000-000000000004';
const CALCULATION_ID = '00000000-0000-4000-8000-000000000005';
const CORRELATION_ID = '00000000-0000-4000-8000-000000000006';
const IDEMPOTENCY_KEY = 'tax-calculation-request-01';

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

const source: TaxCalculationSource = {
  organizationId: ORGANIZATION_ID,
  obligationId: OBLIGATION_ID,
  ruleId: '00000000-0000-4000-8000-000000000007',
  periodStart: '2026-01-01',
  periodEnd: '2026-01-31',
  formula: { type: 'rate_on_base', base: 'taxableAmount', rate_percent: '5' },
  ruleVersion: 3,
  currency: 'XAF',
};

const validatedEntry = {
  id: ENTRY_ID,
  organizationId: ORGANIZATION_ID,
  entryDate: '2026-01-15',
  status: 'validated',
  amountBase: '250.00',
};

function makeRow(): TaxCalculationRow {
  return {
    id: CALCULATION_ID,
    organizationId: ORGANIZATION_ID,
    obligationId: OBLIGATION_ID,
    ruleId: source.ruleId,
    periodStart: source.periodStart,
    periodEnd: source.periodEnd,
    inputs: { taxableAmount: '250.00' },
    resultAmount: '12.50',
    currency: 'XAF',
    explanation: [{ step: 'rate', value: '12.50' }],
    isOfficial: true,
    isDemonstration: false,
    calculatedBy: USER_ID,
    calculatedAt: new Date('2026-02-01T10:00:00.000Z'),
    supersedesId: null,
  };
}

describe('CalculateUseCase', () => {
  const dependencies = {
    calculations: {
      findCalculationSource: vi.fn(),
      supersedesSameObligation: vi.fn(),
      createSnapshot: vi.fn(),
    },
    accountingEntries: { findById: vi.fn() },
    taxEngine: { calculate: vi.fn() },
  };

  let useCase: CalculateUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new CalculateUseCase(
      dependencies.calculations as unknown as TaxCalculationsRepository,
      dependencies.accountingEntries as unknown as AccountingEntriesRepository,
      dependencies.taxEngine as unknown as TaxEngineClient,
    );
    dependencies.calculations.findCalculationSource.mockResolvedValue(source);
    dependencies.calculations.supersedesSameObligation.mockResolvedValue(true);
    dependencies.accountingEntries.findById.mockResolvedValue(validatedEntry);
    dependencies.taxEngine.calculate.mockResolvedValue({
      amount: '12.50',
      outputs: { tax_amount: '12.50' },
      explanation: [{ step: 'rate', value: '12.50' }],
      ruleVersion: source.ruleVersion,
    });
    dependencies.calculations.createSnapshot.mockResolvedValue(makeRow());
  });

  it('resolves trusted rule data, validates source entries, calculates and persists atomically', async () => {
    const input = {
      obligationId: OBLIGATION_ID,
      inputs: { taxableAmount: '250.00' },
      accountingEntryIds: [ENTRY_ID],
    };

    await expect(
      useCase.execute(context, input, IDEMPOTENCY_KEY),
    ).resolves.toEqual(makeRow());

    expect(
      dependencies.calculations.findCalculationSource,
    ).toHaveBeenCalledWith(context, ORGANIZATION_ID, OBLIGATION_ID);
    expect(dependencies.accountingEntries.findById).toHaveBeenCalledWith(
      context,
      ENTRY_ID,
    );
    expect(dependencies.taxEngine.calculate).toHaveBeenCalledWith(
      {
        ruleVersion: source.ruleVersion,
        formula: source.formula,
        inputs: input.inputs,
      },
      CORRELATION_ID,
      IDEMPOTENCY_KEY,
    );
    expect(dependencies.calculations.createSnapshot).toHaveBeenCalledWith(
      context,
      ORGANIZATION_ID,
      source,
      input,
      USER_ID,
      {
        amount: '12.50',
        outputs: { tax_amount: '12.50' },
        explanation: [{ step: 'rate', value: '12.50' }],
        ruleVersion: source.ruleVersion,
      },
      [{ accountingEntryId: ENTRY_ID, amountUsed: '250.00' }],
    );
  });

  it('does not call the engine or persist when an accounting entry is unvalidated', async () => {
    dependencies.accountingEntries.findById.mockResolvedValue({
      ...validatedEntry,
      status: 'draft',
    });

    await expect(
      useCase.execute(
        context,
        {
          obligationId: OBLIGATION_ID,
          inputs: {},
          accountingEntryIds: [ENTRY_ID],
        },
        IDEMPOTENCY_KEY,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    expect(dependencies.taxEngine.calculate).not.toHaveBeenCalled();
    expect(dependencies.calculations.createSnapshot).not.toHaveBeenCalled();
  });

  it('rejects source entries outside the obligation period', async () => {
    dependencies.accountingEntries.findById.mockResolvedValue({
      ...validatedEntry,
      entryDate: '2026-02-01',
    });

    await expect(
      useCase.execute(
        context,
        {
          obligationId: OBLIGATION_ID,
          inputs: {},
          accountingEntryIds: [ENTRY_ID],
        },
        IDEMPOTENCY_KEY,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    expect(dependencies.taxEngine.calculate).not.toHaveBeenCalled();
  });

  it('does not evaluate when the obligation is absent from the active tenant', async () => {
    dependencies.calculations.findCalculationSource.mockResolvedValue(null);

    await expect(
      useCase.execute(
        context,
        { obligationId: OBLIGATION_ID, inputs: {}, accountingEntryIds: [] },
        IDEMPOTENCY_KEY,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(dependencies.taxEngine.calculate).not.toHaveBeenCalled();
    expect(dependencies.calculations.createSnapshot).not.toHaveBeenCalled();
  });

  it('requires an active organization and authenticated actor', async () => {
    const missingActor: RequestContext = { ...context, userId: null };

    await expect(
      useCase.execute(
        missingActor,
        { obligationId: OBLIGATION_ID, inputs: {}, accountingEntryIds: [] },
        IDEMPOTENCY_KEY,
      ),
    ).rejects.toMatchObject({
      response: { code: 'tax_calculations.context_required' },
    });

    expect(
      dependencies.calculations.findCalculationSource,
    ).not.toHaveBeenCalled();
  });

  it('rejects invalid idempotency keys before resolving tenant data', async () => {
    await expect(
      useCase.execute(
        context,
        { obligationId: OBLIGATION_ID, inputs: {}, accountingEntryIds: [] },
        'short',
      ),
    ).rejects.toMatchObject({
      response: { code: 'idempotency.key_required' },
    });

    expect(
      dependencies.calculations.findCalculationSource,
    ).not.toHaveBeenCalled();
    expect(dependencies.taxEngine.calculate).not.toHaveBeenCalled();
  });
});
