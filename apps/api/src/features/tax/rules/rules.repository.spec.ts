import { describe, expect, it, vi } from 'vitest';

import { decodeCursor } from '../../../common/pagination/cursor';
import type { TenantContext } from '../../../database/tenant-context';
import { RulesRepository } from './rules.repository';
import type { RuleRow } from './rules.repository';

const context: TenantContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
};

function createHarness() {
  const repository = new RulesRepository({} as never);
  const query = vi.fn().mockResolvedValue([]);
  (repository as unknown as { query: typeof query }).query = query;
  return { repository, query };
}

describe('RulesRepository', () => {
  it('returns all 36 rules over two pages with a precise cursor', async () => {
    const { repository, query } = createHarness();
    const records = Array.from({ length: 36 }, (_, index): RuleRow => {
      const idSuffix = (36 - index).toString(16).padStart(12, '0');
      return {
        id: `11111111-1111-4111-8111-${idSuffix}`,
        ruleSetId: 'rule-set-id',
        obligationTypeId: 'obligation-type-id',
        obligationCode: 'vat_return',
        obligationLabel: 'VAT return',
        applicability: {},
        formula: {},
        dueDateRule: {},
        createdAt: new Date('2026-01-01T00:00:00.123Z'),
        cursorTimestamp: '2026-01-01 00:00:00.123456+00',
      };
    });
    query
      .mockResolvedValueOnce(records.slice(0, 26))
      .mockResolvedValueOnce(records.slice(25));

    const firstPage = await repository.list(context, { limit: 25 });

    expect(firstPage.rows).toHaveLength(25);
    expect(firstPage.nextCursor).not.toBeNull();
    expect(query.mock.calls[0]?.[1]).toContain(
      'r.created_at::text AS "cursorTimestamp"',
    );
    expect(decodeCursor(firstPage.nextCursor ?? '').createdAt).toBe(
      records[24]?.cursorTimestamp,
    );

    const secondPage = await repository.list(context, {
      limit: 25,
      cursor: firstPage.nextCursor ?? undefined,
    });

    expect(query.mock.calls[1]?.[1]).toContain(
      '(r.created_at, r.id) < ($1, $2)',
    );
    expect(query.mock.calls[1]?.[2]).toEqual([
      records[24]?.cursorTimestamp,
      records[24]?.id,
      26,
    ]);
    expect(secondPage.rows).toHaveLength(11);
    expect(secondPage.nextCursor).toBeNull();
    expect(
      new Set([...firstPage.rows, ...secondPage.rows].map((row) => row.id))
        .size,
    ).toBe(36);
  });
});
