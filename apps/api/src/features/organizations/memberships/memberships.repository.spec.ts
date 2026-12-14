/**
 * Rôle : Tests unitaires de `OrganizationMembershipsRepository`. Runner
 * mocké — aucune connexion DB.
 *
 * Stratégie identique à `OrganizationsRepository.spec.ts` : harness qui
 * capture chaque `q.query(sql, params)` et enfile les rows par test.
 *
 * Couverture exhaustive :
 *   - `findById` : happy, absent
 *   - `findByOrgAndUser` : happy (id + status), absent (null), filtre
 *     `status='active'` (jamais suspended/revoked)
 *   - `listByOrganization` : sans filtre, avec `status`, curseur,
 *     vide
 *   - `create` : happy, throws RETURNING vide
 *   - `updateStatus` : happy (active → suspended), retour null si
 *     déjà révoqué (garde-fou SQL `status <> 'revoked'`)
 *   - `revoke` : happy, retour null si déjà révoqué
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/memberships/memberships.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import {
  OrganizationMembershipsRepository,
  type OrganizationMembershipsRow,
} from './memberships.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: 'admin-uuid', organizationIds: ['org-uuid'] };
}

function makeRow(
  overrides: Partial<OrganizationMembershipsRow> = {},
): OrganizationMembershipsRow {
  return {
    id: 'm-uuid',
    organizationId: 'org-uuid',
    userId: 'user-uuid',
    status: 'active',
    joinedAt: new Date('2026-01-01T00:00:00Z'),
    revokedAt: null,
    revokedBy: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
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

describe('OrganizationMembershipsRepository', () => {
  let harness: Harness;
  let repo: OrganizationMembershipsRepository;

  beforeEach(() => {
    harness = createHarness();
    repo = new OrganizationMembershipsRepository(harness.runner as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findById', () => {
    it('retourne la row', async () => {
      const row = makeRow();
      harness.respondWith([row]);
      const result = await repo.findById(makeCtx(), 'm-uuid');
      expect(result).toEqual(row);
      expect(harness.log[0].sql).toContain('FROM organization_memberships');
      expect(harness.log[0].sql).toContain('WHERE id = $1');
      expect(harness.log[0].params).toEqual(['m-uuid']);
    });

    it('null si absente', async () => {
      harness.respondWith([]);
      expect(await repo.findById(makeCtx(), 'ghost')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findByOrgAndUser', () => {
    it('filtre status="active" (protection suspended/revoked)', async () => {
      harness.respondWith([{ id: 'm-uuid', status: 'active' }]);

      const result = await repo.findByOrgAndUser(
        makeCtx(),
        'org-uuid',
        'user-uuid',
      );

      expect(harness.log[0].sql).toContain("status = 'active'");
      expect(harness.log[0].sql).toContain('LIMIT 1');
      expect(harness.log[0].params).toEqual(['org-uuid', 'user-uuid']);
      expect(result).toEqual({ id: 'm-uuid', status: 'active' });
    });

    it('null si seul un membership suspended existe', async () => {
      harness.respondWith([]); // la requête filtre active → 0 ligne
      expect(
        await repo.findByOrgAndUser(makeCtx(), 'org-uuid', 'user-uuid'),
      ).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('listByOrganization', () => {
    it('aucun filtre → WHERE organization_id seul + LIMIT +1', async () => {
      harness.respondWith([makeRow()]);

      await repo.listByOrganization(makeCtx(), 'org-uuid', { limit: 50 });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('organization_id = $1');
      expect(sql).not.toContain('status =');
      expect(params).toEqual(['org-uuid', 51]);
    });

    it('filtre status → cast membership_status', async () => {
      harness.respondWith([]);

      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        status: 'suspended',
      });

      expect(harness.log[0].sql).toContain('status = $2::membership_status');
      expect(harness.log[0].params).toEqual(['org-uuid', 'suspended', 11]);
    });

    it('pagination : hasMore → nextCursor non null', async () => {
      const rows = [
        makeRow({ id: 'm-1', createdAt: new Date('2026-03-01T00:00:00Z') }),
        makeRow({ id: 'm-2', createdAt: new Date('2026-02-01T00:00:00Z') }),
        makeRow({ id: 'm-3', createdAt: new Date('2026-01-01T00:00:00Z') }),
      ];
      harness.respondWith(rows);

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

  // ──────────────────────────────────────────────────────────────────────
  describe('listForPlatform', () => {
    it('pagine avant les jointures et qualifie le tri', async () => {
      harness.respondWith([]);

      await repo.listForPlatform(makeCtx(), 'org-uuid', { limit: 5 });

      const { kind, sql, params } = harness.log[0];
      expect(kind).toBe('tenant');
      expect(harness.runner.runAsSystem).not.toHaveBeenCalled();
      expect(sql).toContain('WITH membership_page AS');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(sql).toContain(
        'ORDER BY membership_page."createdAt" DESC, membership_page.id DESC',
      );
      expect(sql).toContain('o.logo_url AS "organizationLogoUrl"');
      expect(sql).toContain('AS "organizationSecondaryName"');
      expect(sql).toContain('AS "organizationRoles"');
      expect(sql).toContain("ag.status = 'active'");
      expect(sql).toContain('ag.period_from <= CURRENT_DATE');
      expect(sql).toContain('ag.period_to >= CURRENT_DATE');
      expect(params).toEqual(['org-uuid', 6]);
    });

    it('recherche sur le nom, l’e-mail et les identifiants du membre', async () => {
      harness.respondWith([]);

      await repo.listForPlatform(makeCtx(), 'org-uuid', {
        limit: 5,
        memberSearch: 'amina',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('search_user.full_name ILIKE $2 ESCAPE');
      expect(sql).toContain('search_user.email ILIKE $2 ESCAPE');
      expect(sql).toContain(
        'organization_memberships.user_id::text ILIKE $2 ESCAPE',
      );
      expect(params).toEqual(['org-uuid', '%amina%', 6]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('create', () => {
    it('INSERT en status active', async () => {
      harness.respondWith([makeRow()]);

      await repo.create(makeCtx(), {
        organizationId: 'org-uuid',
        userId: 'user-uuid',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('INSERT INTO organization_memberships');
      expect(sql).toContain("'active'::membership_status");
      expect(params).toEqual(['org-uuid', 'user-uuid']);
    });

    it('throws si RETURNING vide', async () => {
      harness.respondWith([]);
      await expect(
        repo.create(makeCtx(), {
          organizationId: 'org-uuid',
          userId: 'user-uuid',
        }),
      ).rejects.toThrow(/INSERT sans RETURNING/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('updateStatus', () => {
    it('active → suspended', async () => {
      harness.respondWith([makeRow({ status: 'suspended' })]);

      const result = await repo.updateStatus(makeCtx(), 'm-uuid', 'suspended');

      const { sql, params } = harness.log[0];
      expect(sql).toContain('status = $1::membership_status');
      // garde-fou : on ne touche pas un membership révoqué
      expect(sql).toContain("status <> 'revoked'::membership_status");
      expect(params).toEqual(['suspended', 'm-uuid']);
      expect(result?.status).toBe('suspended');
    });

    it('retour null si déjà révoqué (garde-fou SQL)', async () => {
      harness.respondWith([]);
      const result = await repo.updateStatus(makeCtx(), 'm-uuid', 'suspended');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('revoke', () => {
    it('active → revoked + revoked_at + revoked_by', async () => {
      harness.respondWith([
        makeRow({
          status: 'revoked',
          revokedAt: new Date(),
          revokedBy: 'admin-uuid',
        }),
      ]);

      const result = await repo.revoke(makeCtx(), 'm-uuid', 'admin-uuid');

      const { sql, params } = harness.log[0];
      expect(sql).toContain("status = 'revoked'::membership_status");
      expect(sql).toContain('revoked_at = now()');
      expect(sql).toContain('revoked_by = $1');
      expect(params).toEqual(['admin-uuid', 'm-uuid']);
      expect(result?.status).toBe('revoked');
    });

    it('null si déjà révoqué', async () => {
      harness.respondWith([]);
      expect(await repo.revoke(makeCtx(), 'm-uuid', 'admin-uuid')).toBeNull();
    });
  });
});
