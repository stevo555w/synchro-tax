import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCursor } from '../../../common/pagination/cursor';
import type { TenantContext } from '../../../database/tenant-context';
import { TaxObligationTypesRepository } from './obligation-types.repository';
import type { TaxObligationTypesRow } from './obligation-types.repository';

function makeContext(): TenantContext {
  return {
    userId: 'user-id',
    organizationIds: ['organization-id'],
  };
}

function makeRow(
  overrides: Partial<TaxObligationTypesRow> = {},
): TaxObligationTypesRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'vat_return',
    label: 'Déclaration de TVA',
    description: null,
    frequency: 'monthly',
    countryCode: 'CM',
    authorityId: null,
    authorityCode: null,
    authorityName: null,
    authorityKind: null,
    authorityCountryCode: null,
    authorityLogoUrl: null,
    authorityWebsiteUrl: null,
    logoUrl: null,
    sourceReference: null,
    sourceUrl: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createHarness() {
  const repository = new TaxObligationTypesRepository({} as never);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  (repository as unknown as { query: typeof query }).query = query;
  (repository as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  return { repository, query, queryOne };
}

describe('TaxObligationTypesRepository', () => {
  let context: TenantContext;
  let harness: ReturnType<typeof createHarness>;

  beforeEach(() => {
    context = makeContext();
    harness = createHarness();
  });

  it('builds a parameterized platform filter and cursor query', async () => {
    const first = makeRow();
    const second = makeRow({
      id: '22222222-2222-4222-8222-222222222222',
      createdAt: new Date('2025-12-01T00:00:00.000Z'),
    });
    harness.query.mockResolvedValue([first, second]);
    const cursor = encodeCursor({
      createdAt: '2025-12-31T23:59:59.000Z',
      id: '33333333-3333-4333-8333-333333333333',
    });

    const page = await harness.repository.list(context, {
      limit: 1,
      cursor,
      countryCode: 'CM',
      frequency: 'monthly',
      isActive: true,
      q: 'VAT_%',
    });

    const [contextArg, sql, params] = harness.query.mock.calls[0];
    expect(contextArg).toBe(context);
    expect(sql).toContain('t.country_code = $1');
    expect(sql).toContain('t.is_active = $3');
    expect(sql).toContain('(t.created_at, t.id) < ($5, $6)');
    expect(params).toEqual([
      'CM',
      'monthly',
      true,
      '%VAT\\_\\%%',
      '2025-12-31T23:59:59.000Z',
      '33333333-3333-4333-8333-333333333333',
      2,
    ]);
    expect(page.rows).toEqual([first]);
    expect(page.nextCursor).toBe(
      encodeCursor({ createdAt: first.createdAt, id: first.id }),
    );
  });

  it('limits organization reads to active global or matching-country types', async () => {
    harness.query.mockResolvedValue([makeRow()]);

    await harness.repository.listForOrganization(context, 'organization-id', {
      limit: 10,
      q: 'VAT',
    });

    const [, sql, params] = harness.query.mock.calls[0];
    expect(sql).toContain('t.is_active = true');
    expect(sql).toContain('t.country_code IS NULL');
    expect(sql).toContain(
      'SELECT o.country_code FROM organizations o WHERE o.id = $1',
    );
    expect(params).toEqual(['organization-id', '%VAT%', 11]);
  });

  it('persists and projects the type logo URL', async () => {
    const logoUrl = 'https://assets.example.test/tax/vat.svg';
    harness.queryOne
      .mockResolvedValueOnce({ id: '11111111-1111-4111-8111-111111111111' })
      .mockResolvedValueOnce(makeRow({ logoUrl }));

    await harness.repository.create(context, {
      code: 'vat_return',
      label: 'Déclaration de TVA',
      frequency: 'monthly',
      logoUrl,
      isActive: true,
    });

    const [insertContext, insertSql, insertParams] =
      harness.queryOne.mock.calls[0];
    expect(insertContext).toBe(context);
    expect(insertSql).toContain('logo_url');
    expect(insertParams).toContain(logoUrl);

    const [selectContext, selectSql] = harness.queryOne.mock.calls[1];
    expect(selectContext).toBe(context);
    expect(selectSql).toContain('t.logo_url AS "logoUrl"');
  });

  it('updates or clears the type logo without changing other fields', async () => {
    harness.queryOne
      .mockResolvedValueOnce({ id: '11111111-1111-4111-8111-111111111111' })
      .mockResolvedValueOnce(makeRow({ logoUrl: null }));

    await harness.repository.update(context, 'type-id', { logoUrl: null });

    const [, sql, params] = harness.queryOne.mock.calls[0];
    expect(sql).toContain('logo_url = $1');
    expect(params).toEqual([null, 'type-id']);
    expect(harness.queryOne.mock.calls[1][1]).toContain(
      't.logo_url AS "logoUrl"',
    );
  });
});
