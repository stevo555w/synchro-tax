import { describe, expect, it } from 'vitest';

import { LEDGER_ACCOUNT_KINDS } from '../../ledger/accounts/accounts.dto';
import {
  CreateAccountingCategorySchema,
  CreatePlatformAccountingCategorySchema,
  ListAccountingCategoriesQuerySchema,
  UpdateAccountingCategorySchema,
} from './accounting-categories.dto';

describe('accounting-categories DTO schemas', () => {
  it('validates accounting configuration filters and coerces the account class', () => {
    expect(
      ListAccountingCategoriesQuerySchema.parse({
        scopeKind: 'organization',
        accountClass: '4',
        ledgerKind: 'asset',
        q: '4110',
      }),
    ).toMatchObject({
      scopeKind: 'organization',
      accountClass: 4,
      ledgerKind: 'asset',
      q: '4110',
    });

    expect(
      ListAccountingCategoriesQuerySchema.safeParse({
        accountClass: '9',
      }).success,
    ).toBe(false);
    expect(
      ListAccountingCategoriesQuerySchema.safeParse({
        ledgerKind: 'unknown',
      }).success,
    ).toBe(false);
    expect(
      ListAccountingCategoriesQuerySchema.safeParse({
        scopeKind: 'invalid',
      }).success,
    ).toBe(false);
  });

  it('accepts and preserves the complete accounting configuration', () => {
    const result = CreateAccountingCategorySchema.parse({
      kind: 'income',
      code: 'sales_food',
      label: 'Ventes restauration',
      defaultAccountNumber: '4110',
      accountClass: 4,
      description: 'Ventes aux clients.',
      counterpartyAccountNumber: '7010',
      ledgerKind: LEDGER_ACCOUNT_KINDS[0],
      isActive: true,
    });

    expect(result).toMatchObject({
      defaultAccountNumber: '4110',
      accountClass: 4,
      description: 'Ventes aux clients.',
      counterpartyAccountNumber: '7010',
      ledgerKind: LEDGER_ACCOUNT_KINDS[0],
    });
  });

  it('rejects account numbers and classes that violate database constraints', () => {
    const invalidNumber = CreateAccountingCategorySchema.safeParse({
      kind: 'income',
      code: 'sales_food',
      label: 'Ventes restauration',
      defaultAccountNumber: '0910',
      accountClass: 0,
    });
    const missingClass = CreateAccountingCategorySchema.safeParse({
      kind: 'income',
      code: 'sales_food',
      label: 'Ventes restauration',
      defaultAccountNumber: '4110',
    });
    const mismatchedClass = UpdateAccountingCategorySchema.safeParse({
      defaultAccountNumber: '4110',
      accountClass: 5,
    });

    expect(invalidNumber.success).toBe(false);
    expect(missingClass.success).toBe(false);
    expect(mismatchedClass.success).toBe(false);
  });

  it('allows explicit nulls in partial updates and rejects invalid ledger kinds', () => {
    expect(
      UpdateAccountingCategorySchema.parse({
        defaultAccountNumber: null,
        accountClass: null,
        description: null,
        counterpartyAccountNumber: null,
        ledgerKind: null,
      }),
    ).toEqual({
      defaultAccountNumber: null,
      accountClass: null,
      description: null,
      counterpartyAccountNumber: null,
      ledgerKind: null,
    });

    expect(
      UpdateAccountingCategorySchema.safeParse({ ledgerKind: 'unknown' })
        .success,
    ).toBe(false);
  });

  it('keeps platform-created categories scoped to the system', () => {
    expect(
      CreatePlatformAccountingCategorySchema.safeParse({
        kind: 'income',
        code: 'system_sales',
        label: 'Ventes',
        organizationId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(false);
  });
});
