import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCursor } from '../../../common/pagination/cursor';
import type { TenantContext } from '../../../database/tenant-context';
import { OrganizationRegimeAssignmentsRepository } from './regime-assignments.repository';
import type { OrganizationRegimeAssignmentsRow } from './regime-assignments.repository';

function makeContext(): TenantContext {
  return { userId: 'user-id', organizationIds: ['organization-id'] };
}

function makeRow(
  overrides: Partial<OrganizationRegimeAssignmentsRow> = {},
): OrganizationRegimeAssignmentsRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: 'organization-id',
    regimeId: '22222222-2222-4222-8222-222222222222',
    regimeCode: 'regime_reel_normal',
    regimeLabel: 'Régime réel normal',
    regimeCountryCode: 'CM',
    validDuring: { from: '2026-01-01', to: null },
    source: 'declared_by_user',
    assignedBy: 'user-id',
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    ...overrides,
  };
}

function createHarness() {
  const repository = new OrganizationRegimeAssignmentsRepository({} as never);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  (repository as unknown as { query: typeof query }).query = query;
  (repository as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  return { repository, query, queryOne };
}

describe('OrganizationRegimeAssignmentsRepository', () => {
  let context: TenantContext;
  let harness: ReturnType<typeof createHarness>;

  beforeEach(() => {
    context = makeContext();
    harness = createHarness();
  });

  it('lists only the supplied tenant and applies effective-date/search filters', async () => {
    harness.query.mockResolvedValue([makeRow()]);
    const cursor = encodeCursor({
      createdAt: '2025-12-01T00:00:00.000Z',
      id: '33333333-3333-4333-8333-333333333333',
    });

    await harness.repository.list(context, 'organization-id', {
      limit: 1,
      effectiveOn: '2026-03-01',
      q: 'normal',
      cursor,
    });

    const [, sql, params] = harness.query.mock.calls[0];
    expect(sql).toContain('a.organization_id = $1');
    expect(sql).toContain('a.valid_during @> $2::date');
    expect(sql).toContain('r.code ILIKE $3');
    expect(sql).toContain('(a.created_at, a.id) < ($4, $5)');
    expect(params).toEqual([
      'organization-id',
      '2026-03-01',
      '%normal%',
      '2025-12-01T00:00:00.000Z',
      '33333333-3333-4333-8333-333333333333',
      2,
    ]);
  });

  it('creates only a user-declared assignment and binds the open-ended range', async () => {
    harness.queryOne.mockResolvedValue(makeRow());

    await harness.repository.create(context, 'organization-id', 'user-id', {
      regimeId: '22222222-2222-4222-8222-222222222222',
      validDuring: { from: '2026-01-01', to: null },
    });

    const [, sql, params] = harness.queryOne.mock.calls[0];
    expect(sql).toContain("'declared_by_user'");
    expect(sql).toContain('r.is_active = true');
    expect(sql).toContain(
      'r.country_code IS NULL OR r.country_code = o.country_code',
    );
    expect(params).toEqual([
      'organization-id',
      '22222222-2222-4222-8222-222222222222',
      '[2026-01-01,)',
      'user-id',
    ]);
  });

  it('serializes finite date ranges with an exclusive upper bound', async () => {
    harness.queryOne.mockResolvedValue(makeRow());

    await harness.repository.create(context, 'organization-id', 'user-id', {
      regimeId: '22222222-2222-4222-8222-222222222222',
      validDuring: { from: '2026-01-01', to: '2027-01-01' },
    });

    expect(harness.queryOne.mock.calls[0]?.[2]).toContain(
      '[2026-01-01,2027-01-01)',
    );
  });
});
