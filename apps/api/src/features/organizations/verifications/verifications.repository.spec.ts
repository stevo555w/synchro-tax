/**
 * Rôle : Tests unitaires de `OrganizationVerificationsRepository`. Runner
 * mocké. Table append-only — aucune méthode update/delete.
 *
 * Couverture :
 *   - `listByOrganization` : sans filtre, filtre checkType, filtre
 *     result (cast), curseur, pagination, vide
 *   - `findLatestByType` : happy, absent
 *   - `create` : happy avec `details`, happy sans `details` (défaut `{}`),
 *     throws RETURNING vide
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/organization-verifications/organization-verifications.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import {
  OrganizationVerificationsRepository,
  type OrganizationVerificationsRow,
} from './verifications.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: 'admin-uuid', organizationIds: ['org-uuid'] };
}

function makeRow(
  overrides: Partial<OrganizationVerificationsRow> = {},
): OrganizationVerificationsRow {
  return {
    id: 'v-uuid',
    organizationId: 'org-uuid',
    checkType: 'niu',
    result: 'verified',
    source: 'manual_review',
    externalReference: 'DGI-2026-001',
    checkedBy: 'admin-uuid',
    checkedAt: new Date('2026-06-01T00:00:00Z'),
    details: { provider: 'cm_dgi_atom', httpStatus: 200 },
    ...overrides,
  };
}

interface Harness {
  runner: {
    run: ReturnType<typeof vi.fn>;
    runAsSystem: ReturnType<typeof vi.fn>;
  };
  log: Array<{ kind: 'tenant' | 'system'; sql: string; params: unknown[] }>;
  respondWith: (...rowsList: unknown[][]) => void;
}

function createHarness(): Harness {
  const log: Harness['log'] = [];
  const queue: unknown[][] = [];
  const makeClient = (kind: 'tenant' | 'system') => ({
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      log.push({ kind, sql, params });
      const rows = queue.shift() ?? [];
      return { rows, rowCount: rows.length };
    }),
  });
  const runner = {
    run: vi.fn(async (_ctx: unknown, fn: (q: unknown) => unknown) =>
      fn(makeClient('tenant')),
    ),
    runAsSystem: vi.fn(async (fn: (q: unknown) => unknown) =>
      fn(makeClient('system')),
    ),
  };
  return {
    runner,
    log,
    respondWith: (...rowsList) => {
      for (const rows of rowsList) queue.push(rows);
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationVerificationsRepository', () => {
  let harness: Harness;
  let repo: OrganizationVerificationsRepository;

  beforeEach(() => {
    harness = createHarness();
    repo = new OrganizationVerificationsRepository(harness.runner as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('listByOrganization', () => {
    it('aucun filtre + LIMIT +1', async () => {
      harness.respondWith([makeRow()]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', { limit: 50 });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('ORDER BY checked_at DESC, id DESC');
      expect(params).toEqual(['org-uuid', 51]);
    });

    it('filtre checkType', async () => {
      harness.respondWith([]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        checkType: 'identity',
      });
      expect(harness.log[0].sql).toContain('check_type = $2');
      expect(harness.log[0].params).toEqual(['org-uuid', 'identity', 11]);
    });

    it('filtre result cast verification_result', async () => {
      harness.respondWith([]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        result: 'failed',
      });
      expect(harness.log[0].sql).toContain('result = $2::verification_result');
    });

    it('pagination : hasMore → nextCursor', async () => {
      harness.respondWith([
        makeRow({ id: 'v-1', checkedAt: new Date('2026-03-01T00:00:00Z') }),
        makeRow({ id: 'v-2', checkedAt: new Date('2026-02-01T00:00:00Z') }),
        makeRow({ id: 'v-3', checkedAt: new Date('2026-01-01T00:00:00Z') }),
      ]);
      const result = await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 2,
      });
      expect(result.rows).toHaveLength(2);
      expect(result.nextCursor).not.toBeNull();
    });

    it('vide', async () => {
      harness.respondWith([]);
      const result = await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 50,
      });
      expect(result.rows).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  describe('listForPlatform', () => {
    it('combine le résultat, la source et la recherche avant la pagination', async () => {
      harness.respondWith([]);

      await repo.listForPlatform(makeCtx(), 'org-uuid', {
        limit: 5,
        result: 'failed',
        source: 'manual_review',
        q: 'DGI_2026',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('result = $2::verification_result');
      expect(sql).toContain('source = $3::verification_source');
      expect(sql).toContain('check_type ILIKE $4 ESCAPE');
      expect(sql).toContain('external_reference ILIKE $4 ESCAPE');
      expect(params).toEqual([
        'org-uuid',
        'failed',
        'manual_review',
        '%DGI\\_2026%',
        6,
      ]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findLatestByType', () => {
    it('filtre organization_id + check_type + ORDER BY checked_at DESC', async () => {
      harness.respondWith([makeRow()]);
      await repo.findLatestByType(makeCtx(), 'org-uuid', 'niu');
      const { sql, params } = harness.log[0];
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('check_type = $2');
      expect(sql).toContain('ORDER BY checked_at DESC');
      expect(sql).toContain('LIMIT 1');
      expect(params).toEqual(['org-uuid', 'niu']);
    });

    it('null si aucune vérification de ce type', async () => {
      harness.respondWith([]);
      expect(
        await repo.findLatestByType(makeCtx(), 'org-uuid', 'activity'),
      ).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('create', () => {
    it('avec details fournis → JSON.stringify', async () => {
      harness.respondWith([makeRow()]);

      await repo.create(makeCtx(), 'org-uuid', 'admin-uuid', {
        checkType: 'niu',
        result: 'verified',
        source: 'manual_review',
        externalReference: 'DGI-2026-001',
        details: { provider: 'cm_dgi_atom', httpStatus: 200 },
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('INSERT INTO organization_verifications');
      expect(sql).toContain('$3::verification_result');
      expect(sql).toContain('$4::verification_source');
      expect(sql).toContain('$7::jsonb');
      expect(params).toEqual([
        'org-uuid',
        'niu',
        'verified',
        'manual_review',
        'DGI-2026-001',
        'admin-uuid',
        JSON.stringify({ provider: 'cm_dgi_atom', httpStatus: 200 }),
      ]);
    });

    it('sans details → défaut "{}"', async () => {
      harness.respondWith([makeRow()]);

      await repo.create(makeCtx(), 'org-uuid', null, {
        checkType: 'identity',
        result: 'failed',
        source: 'integration',
      });

      const params = harness.log[0].params;
      expect(params[6]).toBe(JSON.stringify({}));
    });

    it('checkedBy=null pour source=integration', async () => {
      harness.respondWith([
        makeRow({ source: 'integration', checkedBy: null }),
      ]);
      await repo.create(makeCtx(), 'org-uuid', null, {
        checkType: 'niu',
        result: 'verified',
        source: 'integration',
      });
      expect(harness.log[0].params[5]).toBeNull();
    });

    it('throws si RETURNING vide', async () => {
      harness.respondWith([]);
      await expect(
        repo.create(makeCtx(), 'org-uuid', 'admin-uuid', {
          checkType: 'niu',
          result: 'verified',
          source: 'manual_review',
        }),
      ).rejects.toThrow(/INSERT sans RETURNING/);
    });
  });
});
