/**
 * Rôle : Tests unitaires de `AccessGrantsRepository`. Runner mocké.
 *
 * Couverture :
 *   - `findById` : happy, absent
 *   - `findActiveRoleInOrg` : rôle système, rôle custom de l'org, rôle
 *     custom d'une AUTRE org (null), introuvable (null)
 *   - `listByOrganization` : sous-requête memberships, filtre
 *     membershipId, filtre roleId, filtre status, curseur, vide
 *   - `create` : happy, throws RETURNING vide
 *   - `revoke` : happy, null si déjà révoqué
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/access-grants/access-grants.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import {
  AccessGrantsRepository,
  type AccessGrantsRow,
  type PlatformAccessGrantRow,
} from './grants.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: 'admin-uuid', organizationIds: ['org-uuid'] };
}

function makeRow(overrides: Partial<AccessGrantsRow> = {}): AccessGrantsRow {
  return {
    id: 'g-uuid',
    membershipId: 'm-uuid',
    roleId: 'role-uuid',
    status: 'active',
    periodFrom: null,
    periodTo: null,
    validUntil: null,
    grantedBy: 'admin-uuid',
    grantedAt: new Date('2026-01-01T00:00:00Z'),
    revokedAt: null,
    revokedBy: null,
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

describe('AccessGrantsRepository', () => {
  let harness: Harness;
  let repo: AccessGrantsRepository;

  beforeEach(() => {
    harness = createHarness();
    repo = new AccessGrantsRepository(harness.runner as never);
  });

  describe('findById', () => {
    it('retourne la row', async () => {
      const row = makeRow();
      harness.respondWith([row]);
      const result = await repo.findById(makeCtx(), 'g-uuid');
      expect(result).toEqual(row);
      expect(harness.log[0].params).toEqual(['g-uuid']);
    });

    it('null si absent', async () => {
      harness.respondWith([]);
      expect(await repo.findById(makeCtx(), 'ghost')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findActiveRoleInOrg', () => {
    it('rôle système accepté (organization_id IS NULL, is_system=TRUE)', async () => {
      harness.respondWith([
        { id: 'role-uuid', code: 'accountant', scopeKind: 'organization' },
      ]);

      const result = await repo.findActiveRoleInOrg(
        makeCtx(),
        'role-uuid',
        'org-uuid',
      );

      const { sql, params } = harness.log[0];
      expect(sql).toContain('FROM roles');
      expect(sql).toContain('organization_id = $2');
      expect(sql).toContain('is_system = TRUE');
      expect(params).toEqual(['role-uuid', 'org-uuid']);
      expect(result?.scopeKind).toBe('organization');
    });

    it("rôle d'une AUTRE org → null", async () => {
      harness.respondWith([]); // la clause OR ne matche pas
      const result = await repo.findActiveRoleInOrg(
        makeCtx(),
        'role-uuid',
        'org-uuid',
      );
      expect(result).toBeNull();
    });

    it('rôle inexistant → null', async () => {
      harness.respondWith([]);
      expect(
        await repo.findActiveRoleInOrg(makeCtx(), 'ghost', 'org-uuid'),
      ).toBeNull();
    });

    it('scopeKind="platform" est transmis tel quel', async () => {
      harness.respondWith([
        { id: 'role-uuid', code: 'platform_admin', scopeKind: 'platform' },
      ]);
      const result = await repo.findActiveRoleInOrg(
        makeCtx(),
        'role-uuid',
        'org-uuid',
      );
      expect(result?.scopeKind).toBe('platform');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('listByOrganization', () => {
    it('sous-requête memberships préservée + LIMIT +1', async () => {
      harness.respondWith([makeRow()]);

      await repo.listByOrganization(makeCtx(), 'org-uuid', { limit: 50 });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('membership_id IN');
      expect(sql).toContain('FROM organization_memberships');
      expect(sql).toContain('ORDER BY granted_at DESC, id DESC');
      expect(params).toEqual(['org-uuid', 51]);
    });

    it('filtre membershipId', async () => {
      harness.respondWith([]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        membershipId: 'm-uuid',
      });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('membership_id = $2');
      expect(params).toEqual(['org-uuid', 'm-uuid', 11]);
    });

    it('filtre roleId', async () => {
      harness.respondWith([]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        roleId: 'role-uuid',
      });
      expect(harness.log[0].sql).toContain('role_id = $2');
    });

    it('filtre status cast grant_status', async () => {
      harness.respondWith([]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        status: 'revoked',
      });
      expect(harness.log[0].sql).toContain('status = $2::grant_status');
    });

    it('recherche les grants par identité du membre avant pagination', async () => {
      harness.respondWith([]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 50,
        memberSearch: 'amina@example.cm',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('JOIN users search_user');
      expect(sql).toContain('search_user.full_name ILIKE $2 ESCAPE');
      expect(sql).toContain('search_user.email ILIKE $2 ESCAPE');
      expect(sql).toContain('search_membership.user_id::text ILIKE $2 ESCAPE');
      expect(sql).toContain('search_membership.id::text ILIKE $2 ESCAPE');
      expect(params).toEqual(['org-uuid', '%amina@example.cm%', 51]);
    });

    it('hasMore → nextCursor non null', async () => {
      harness.respondWith([
        makeRow({ id: 'g-1', grantedAt: new Date('2026-03-01T00:00:00Z') }),
        makeRow({ id: 'g-2', grantedAt: new Date('2026-02-01T00:00:00Z') }),
        makeRow({ id: 'g-3', grantedAt: new Date('2026-01-01T00:00:00Z') }),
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
    it('joint les références et reste sur le contexte applicatif', async () => {
      const row: PlatformAccessGrantRow = {
        ...makeRow(),
        membership: {
          userId: 'member-user-uuid',
          userFullName: 'Amina M.',
          userEmail: 'amina@example.cm',
          userAvatarUrl: null,
        },
        role: {
          id: 'role-uuid',
          code: 'accountant',
          label: 'Comptable',
          scopeKind: 'organization',
          isSystem: true,
        },
        grantedByUser: {
          fullName: 'Admin GUC',
          email: 'admin@example.cm',
          avatarUrl: null,
        },
        revokedByUser: null,
      };
      harness.respondWith([row]);

      const result = await repo.listForPlatform(makeCtx(), 'org-uuid', {
        limit: 25,
      });

      expect(result).toEqual({ rows: [row], nextCursor: null });
      expect(harness.log[0].kind).toBe('tenant');
      expect(harness.runner.runAsSystem).not.toHaveBeenCalled();
      expect(harness.log[0].sql).toContain('JOIN users member');
      expect(harness.log[0].sql).toContain('JOIN roles role');
      expect(harness.log[0].sql).toContain('LEFT JOIN users grant_actor');
      expect(harness.log[0].sql).toContain('LEFT JOIN users revoke_actor');
      expect(harness.log[0].sql).toContain(
        'ORDER BY ag.granted_at DESC, ag.id DESC',
      );
      expect(harness.log[0].params).toEqual(['org-uuid', 26]);
    });

    it('restreint le détail au grant et à son organisation', async () => {
      harness.respondWith([]);

      await expect(
        repo.findForPlatform(makeCtx(), 'org-uuid', 'grant-uuid'),
      ).resolves.toBeNull();

      const { sql, params } = harness.log[0];
      expect(sql).toContain('WHERE ag.id = $1');
      expect(sql).toContain('AND om.organization_id = $2');
      expect(params).toEqual(['grant-uuid', 'org-uuid']);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('create', () => {
    it("passe les 6 params dans l'ordre", async () => {
      harness.respondWith([makeRow()]);

      await repo.create(makeCtx(), {
        membershipId: 'm-uuid',
        roleId: 'role-uuid',
        periodFrom: '2026-01-01',
        periodTo: '2026-12-31',
        validUntil: new Date('2026-06-30T23:59:59Z'),
        grantedBy: 'admin-uuid',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('INSERT INTO access_grants');
      expect(params).toEqual([
        'm-uuid',
        'role-uuid',
        '2026-01-01',
        '2026-12-31',
        new Date('2026-06-30T23:59:59Z'),
        'admin-uuid',
      ]);
    });

    it('throws si RETURNING vide', async () => {
      harness.respondWith([]);
      await expect(
        repo.create(makeCtx(), {
          membershipId: 'm-uuid',
          roleId: 'role-uuid',
          periodFrom: null,
          periodTo: null,
          validUntil: null,
          grantedBy: 'admin-uuid',
        }),
      ).rejects.toThrow(/INSERT sans RETURNING/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('revoke', () => {
    it('active → revoked', async () => {
      harness.respondWith([
        makeRow({
          status: 'revoked',
          revokedAt: new Date(),
          revokedBy: 'admin-uuid',
        }),
      ]);

      const result = await repo.revoke(makeCtx(), 'g-uuid', 'admin-uuid');

      const { sql, params } = harness.log[0];
      expect(sql).toContain("status = 'revoked'::grant_status");
      expect(sql).toContain("status = 'active'::grant_status");
      expect(params).toEqual(['admin-uuid', 'g-uuid']);
      expect(result?.status).toBe('revoked');
    });

    it('null si déjà révoqué', async () => {
      harness.respondWith([]);
      expect(await repo.revoke(makeCtx(), 'g-uuid', 'admin-uuid')).toBeNull();
    });
  });
});
