import { describe, expect, it } from 'vitest';

import {
  CreateTaxObligationTypeSchema,
  ListTaxObligationTypesQuerySchema,
  UpdateTaxObligationTypeSchema,
} from './obligation-types.dto';

describe('tax obligation type DTO schemas', () => {
  const validCreate = {
    code: 'income_tax_return',
    label: 'Déclaration annuelle',
    frequency: 'annual',
  };

  it('defaults new catalogue records to active and accepts global scope', () => {
    expect(CreateTaxObligationTypeSchema.parse(validCreate)).toMatchObject({
      ...validCreate,
      isActive: true,
    });
  });

  it('requires a country when a tax authority is associated', () => {
    const result = CreateTaxObligationTypeSchema.safeParse({
      ...validCreate,
      authorityId: '22222222-2222-4222-8222-222222222222',
    });

    expect(result.success).toBe(false);
  });

  it('rejects non-HTTPS source links', () => {
    const result = CreateTaxObligationTypeSchema.safeParse({
      ...validCreate,
      sourceUrl: 'http://example.test/tax',
    });

    expect(result.success).toBe(false);
  });

  it('accepts HTTPS logos and rejects non-HTTPS logos', () => {
    expect(
      CreateTaxObligationTypeSchema.parse({
        ...validCreate,
        logoUrl: 'https://assets.example.test/tax/vat.svg',
      }).logoUrl,
    ).toBe('https://assets.example.test/tax/vat.svg');
    expect(
      CreateTaxObligationTypeSchema.safeParse({
        ...validCreate,
        logoUrl: 'http://assets.example.test/tax/vat.svg',
      }).success,
    ).toBe(false);
    expect(UpdateTaxObligationTypeSchema.parse({ logoUrl: null })).toEqual({
      logoUrl: null,
    });
  });

  it('transforms platform active query values to booleans', () => {
    expect(
      ListTaxObligationTypesQuerySchema.parse({
        isActive: 'false',
        limit: '25',
      }),
    ).toMatchObject({ isActive: false, limit: 25 });
  });

  it('rejects empty or unknown-field updates while allowing nullable clears', () => {
    expect(UpdateTaxObligationTypeSchema.safeParse({}).success).toBe(false);
    expect(
      UpdateTaxObligationTypeSchema.parse({
        authorityId: null,
        logoUrl: null,
        sourceUrl: null,
      }),
    ).toEqual({ authorityId: null, logoUrl: null, sourceUrl: null });
    expect(
      UpdateTaxObligationTypeSchema.safeParse({ unknownField: true }).success,
    ).toBe(false);
  });
});
