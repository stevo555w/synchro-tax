import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { UsersRepository } from './users.repository';

describe('UsersRepository', () => {
  let repo: UsersRepository;
  let queries: Array<{ sql: string; params: unknown[] }>;

  beforeEach(() => {
    queries = [];
    const runner = {
      run: vi.fn(
        async (_ctx: TenantContext, callback: (query: unknown) => unknown) =>
          callback({
            query: vi.fn(async (sql: string, params: unknown[] = []) => {
              queries.push({ sql, params });
              return { rows: [], rowCount: 0 };
            }),
          }),
      ),
    };
    repo = new UsersRepository(runner as never);
  });

  describe('UsersRepository.findAdminById', () => {
    it('returns the account with only active platform roles using a bound id', async () => {
      const queries: Array<{ sql: string; params: unknown[] }> = [];
      const runner = {
        run: vi.fn(
          async (_ctx: TenantContext, callback: (query: unknown) => unknown) =>
            callback({
              query: vi.fn(async (sql: string, params: unknown[] = []) => {
                queries.push({ sql, params });
                return { rows: [], rowCount: 0 };
              }),
            }),
        ),
      };
      const repo = new UsersRepository(runner as never);

      await repo.findAdminById(
        { userId: 'admin-uuid', organizationIds: [] },
        'user-uuid',
      );

      expect(queries[0]?.sql).toContain('array_agg(r.code ORDER BY r.code)');
      expect(queries[0]?.sql).toContain('pra.revoked_at IS NULL');
      expect(queries[0]?.sql).toContain("r.scope_kind = 'platform'");
      expect(queries[0]?.sql).toContain('WHERE id = $1');
      expect(queries[0]?.params).toEqual(['user-uuid']);
    });
  });

  it('filters by an active role across platform and organization scopes', async () => {
    await repo.list(
      { userId: 'admin-uuid', organizationIds: [] },
      { limit: 50, roleCode: 'platform_admin' },
    );

    expect(queries[0]?.sql).toContain('EXISTS');
    expect(queries[0]?.sql).toContain('pra.revoked_at IS NULL');
    expect(queries[0]?.sql).toContain("role.scope_kind = 'platform'");
    expect(queries[0]?.sql).toContain("role.scope_kind = 'organization'");
    expect(queries[0]?.sql).toContain('role.code = $1');
    expect(queries[0]?.params).toEqual(['platform_admin', 51]);
  });

  it('limits role-code matching to the selected scope', async () => {
    await repo.list(
      { userId: 'admin-uuid', organizationIds: [] },
      { limit: 50, roleCode: 'org_owner', roleScopeKind: 'organization' },
    );

    expect(queries[0]?.sql).toContain("role.scope_kind = 'organization'");
    expect(queries[0]?.sql.match(/role\.code = \$1/g)).toHaveLength(1);
    expect(queries[0]?.params).toEqual(['org_owner', 51]);
  });

  it('selects accounts without any active platform or organization assignment for none', async () => {
    await repo.list(
      { userId: 'admin-uuid', organizationIds: [] },
      { limit: 50, roleCode: 'none' },
    );

    expect(queries[0]?.sql).toContain('NOT (EXISTS');
    expect(queries[0]?.sql).toContain('pra.revoked_at IS NULL');
    expect(queries[0]?.sql).toContain("platform_role.scope_kind = 'platform'");
    expect(queries[0]?.sql).toContain('access_grants');
    expect(queries[0]?.sql).not.toContain('period_from');
    expect(queries[0]?.sql).not.toContain('period_to');
    expect(queries[0]?.params).toEqual([51]);
  });

  it('loads effective permissions with role provenance and membership metadata', async () => {
    await repo.listEffectiveRolePermissions(
      { userId: 'admin-uuid', organizationIds: [] },
      'user-uuid',
    );

    const sql = queries[0]?.sql ?? '';
    expect(sql).toContain('UNION ALL');
    expect(sql).toContain("'platform'::text AS source");
    expect(sql).toContain("'organization'::text AS source");
    expect(sql).toContain('ag.id AS "assignmentId"');
    expect(sql).toContain('m.id AS "membershipId"');
    expect(sql).toContain("'description', p.description");
    expect(sql).toContain('ag.period_from <= CURRENT_DATE');
    expect(sql).toContain('ag.valid_until > now()');
    expect(queries[0]?.params).toEqual(['user-uuid']);
  });

  it.each([
    [
      'emailVerified',
      true,
      'email IS NOT NULL AND email_verified_at IS NOT NULL',
    ],
    ['emailVerified', false, 'email IS NOT NULL AND email_verified_at IS NULL'],
    [
      'phoneVerified',
      true,
      'phone_e164 IS NOT NULL AND phone_verified_at IS NOT NULL',
    ],
    [
      'phoneVerified',
      false,
      'phone_e164 IS NOT NULL AND phone_verified_at IS NULL',
    ],
  ] as const)(
    'filters by %s=%s using the contact verification timestamp',
    async (filter, value, sql) => {
      await repo.list(
        { userId: 'admin-uuid', organizationIds: [] },
        { limit: 50, [filter]: value },
      );

      expect(queries[0]?.sql).toContain(sql);
      expect(queries[0]?.params).toEqual([51]);
    },
  );
});
