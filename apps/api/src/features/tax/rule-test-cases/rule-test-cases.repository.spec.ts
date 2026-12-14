import { describe, expect, it, vi } from 'vitest';

import { decodeCursor } from '../../../common/pagination/cursor';
import type { TenantContext } from '../../../database/tenant-context';
import { RuleTestCasesRepository } from './rule-test-cases.repository';
import type { RuleTestCaseRow } from './rule-test-cases.repository';

const context: TenantContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
};

function createHarness() {
  const repository = new RuleTestCasesRepository({} as never);
  const query = vi.fn().mockResolvedValue([]);
  (repository as unknown as { query: typeof query }).query = query;
  return { repository, query };
}

describe('RuleTestCasesRepository', () => {
  it('preserves timestamp precision in the next-page cursor', async () => {
    const first: RuleTestCaseRow = {
      id: '11111111-1111-4111-8111-111111111111',
      ruleId: 'rule-id',
      ruleSetId: 'rule-set-id',
      name: 'Monthly test',
      inputs: {},
      expected: {},
      createdAt: new Date('2026-01-01T00:00:00.123Z'),
      cursorTimestamp: '2026-01-01 00:00:00.123456+00',
    };
    const second: RuleTestCaseRow = {
      ...first,
      id: '22222222-2222-4222-8222-222222222222',
    };
    const { repository, query } = createHarness();
    query.mockResolvedValue([first, second]);

    const page = await repository.list(context, { limit: 1 });

    expect(query.mock.calls[0]?.[1]).toContain(
      'tc.created_at::text AS "cursorTimestamp"',
    );
    expect(decodeCursor(page.nextCursor ?? '').createdAt).toBe(
      first.cursorTimestamp,
    );
  });
});
