import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCursor } from '../../../common/pagination/cursor';
import type { TenantContext } from '../../../database/tenant-context';
import { TaxRegimesRepository } from './regimes.repository';
import type { TaxRegimesRow } from './regimes.repository';

function makeContext(): TenantContext {
  return { userId: 'user-id', organizationIds: [] };
}

function makeRow(overrides: Partial<TaxRegimesRow> = {}): TaxRegimesRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'regime_reel_normal',
    label: 'Régime réel normal',
    description: null,
    countryCode: 'CM',
    authorityKind: 'tax',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createHarness() {
  const repository = new TaxRegimesRepository({} as never);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  (repository as unknown as { query: typeof query }).query = query;
  (repository as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  return { repository, query, queryOne };
}

describe('TaxRegimesRepository', () => {
  let context: TenantContext;
  let harness: ReturnType<typeof createHarness>;

  beforeEach(() => {
    context = makeContext();
    harness = createHarness();
  });

  it('builds a parameterized platform filter and keyset cursor', async () => {
    const first = makeRow();
    harness.query.mockResolvedValue([first]);
    const cursor = encodeCursor({
      createdAt: '2025-12-01T00:00:00.000Z',
      id: '22222222-2222-4222-8222-222222222222',
    });

    const result = await harness.repository.list(context, {
      limit: 1,
      cursor,
      countryCode: 'CM',
      isActive: true,
      q: 'normal_%',
    });

    const [, sql, params] = harness.query.mock.calls[0];
    expect(sql).toContain('country_code = $1');
    expect(sql).toContain('is_active = $2');
    expect(sql).toContain('(created_at, id) < ($4, $5)');
    expect(params).toEqual([
      'CM',
      true,
      '%normal\\_\\%%',
      '2025-12-01T00:00:00.000Z',
      '22222222-2222-4222-8222-222222222222',
      2,
    ]);
    expect(result.rows).toEqual([first]);
    expect(result.nextCursor).toBeNull();
  });

  it('returns global regimes separately from the national catalogue', async () => {
    harness.query.mockResolvedValue([]);

    await harness.repository.list(context, {
      limit: 50,
      isGlobal: true,
    });

    const [, sql, params] = harness.query.mock.calls[0];
    expect(sql).toContain('country_code IS NULL');
    expect(params).toEqual([51]);
  });

  it('derives organization applicability from the organization country', async () => {
    harness.query.mockResolvedValue([makeRow({ countryCode: null })]);

    await harness.repository.listForOrganization(context, 'organization-id', {
      limit: 10,
      q: 'normal',
    });

    const [, sql, params] = harness.query.mock.calls[0];
    expect(sql).toContain('r.is_active = true');
    expect(sql).toContain(
      '(r.country_code IS NULL OR r.country_code = o.country_code)',
    );
    expect(sql).toContain('JOIN organizations o ON o.id = $1');
    expect(params).toEqual(['organization-id', '%normal%', 11]);
  });

  it('creates a platform reference using parameterized values', async () => {
    harness.queryOne.mockResolvedValue(makeRow());
    const input = {
      code: 'regime_reel_normal',
      label: 'Régime réel normal',
      description: null,
      countryCode: 'CM',
      authorityKind: 'tax',
      isActive: true,
    };

    await harness.repository.create(context, input);

    const [, sql, params] = harness.queryOne.mock.calls[0];
    expect(sql).toContain('INSERT INTO tax_regimes');
    expect(params).toEqual([
      'regime_reel_normal',
      'Régime réel normal',
      null,
      'CM',
      'tax',
      true,
    ]);
  });

  it('patches mutable fields without exposing code or country scope', async () => {
    harness.queryOne.mockResolvedValue(makeRow());

    await harness.repository.update(context, 'regime-id', {
      label: 'Nouveau libellé',
      isActive: false,
    });

    const [, sql, params] = harness.queryOne.mock.calls[0];
    expect(sql).toContain('SET label = $1, is_active = $2');
    expect(sql).not.toContain('country_code =');
    expect(sql).not.toContain('code =');
    expect(params).toEqual(['Nouveau libellé', false, 'regime-id']);
  });
});
