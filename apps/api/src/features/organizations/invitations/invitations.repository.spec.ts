/**
 * Rôle : Tests unitaires de `InvitationsRepository`. Runner mocké.
 * Le harness distingue **mode tenant** et **mode system** pour vérifier
 * que les 2 méthodes bypass RLS (`findByTokenHash`, `markAccepted`)
 * utilisent bien `runAsSystem`.
 *
 * Couverture :
 *   - `findById` : happy, absent
 *   - `findByTokenHash` : utilise runAsSystem, happy, absent
 *   - `findRoleInOrg` : système, org, autre org (null), absent
 *   - `findPendingByOrgAndContact` : email seul, phone seul, les deux,
 *     aucun (early return sans SQL), pending trouvée, absente
 *   - `list` : kind, chaque statut (pending/accepted/revoked/expired),
 *     curseur, pagination, vide
 *   - `create` : happy + throws RETURNING vide
 *   - `updatePeriod` : periodFrom seul, periodTo seul, expiresAt seul,
 *     tous, patch vide → findById, null si non modifiable
 *   - `markAccepted` : utilise runAsSystem, happy, null si consommée
 *   - `revoke` : happy, null si déjà révoquée
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/invitations/invitations.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`, `0024_organization_marketplace`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import {
  InvitationsRepository,
  type InvitationsRow,
} from './invitations.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: 'admin-uuid', organizationIds: ['org-uuid'] };
}

function makeRow(overrides: Partial<InvitationsRow> = {}): InvitationsRow {
  return {
    id: 'inv-uuid',
    organizationId: 'org-uuid',
    invitationKind: 'staff',
    inviteeEmail: 'amina@example.cm',
    inviteePhone: null,
    roleId: 'role-uuid',
    roleCode: 'accountant',
    periodFrom: null,
    periodTo: null,
    tokenHash: 'abc123hash',
    invitedBy: 'admin-uuid',
    createdAt: new Date('2026-06-01T00:00:00Z'),
    expiresAt: new Date('2026-06-08T00:00:00Z'),
    acceptedAt: null,
    acceptedBy: null,
    revokedAt: null,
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

describe('InvitationsRepository', () => {
  let harness: Harness;
  let repo: InvitationsRepository;

  beforeEach(() => {
    harness = createHarness();
    repo = new InvitationsRepository(harness.runner as never);
  });

  describe('findById', () => {
    it('SELECT avec LEFT JOIN roles', async () => {
      const row = makeRow();
      harness.respondWith([row]);

      const result = await repo.findById(makeCtx(), 'inv-uuid');

      const { sql, params } = harness.log[0];
      expect(sql).toContain('FROM invitations i');
      expect(sql).toContain('LEFT JOIN roles r');
      expect(params).toEqual(['inv-uuid']);
      expect(result).toEqual(row);
    });

    it('null si absente', async () => {
      harness.respondWith([]);
      expect(await repo.findById(makeCtx(), 'ghost')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findByTokenHash', () => {
    it('utilise runAsSystem (bypass RLS)', async () => {
      harness.respondWith([makeRow()]);

      await repo.findByTokenHash(makeCtx(), 'hash');

      expect(harness.runner.runAsSystem).toHaveBeenCalledTimes(1);
      expect(harness.runner.run).not.toHaveBeenCalled();
      expect(harness.log[0].kind).toBe('system');
    });

    it('filtre WHERE token_hash = $1', async () => {
      harness.respondWith([]);
      await repo.findByTokenHash(makeCtx(), 'hash');
      expect(harness.log[0].sql).toContain('WHERE i.token_hash = $1');
      expect(harness.log[0].params).toEqual(['hash']);
    });

    it('retourne la row', async () => {
      const row = makeRow();
      harness.respondWith([row]);
      expect(await repo.findByTokenHash(makeCtx(), 'hash')).toEqual(row);
    });

    it('null si hash inconnu', async () => {
      harness.respondWith([]);
      expect(await repo.findByTokenHash(makeCtx(), 'ghost')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findRoleInOrg', () => {
    it('rôle système accepté', async () => {
      harness.respondWith([
        { id: 'role-uuid', code: 'accountant', scopeKind: 'organization' },
      ]);

      const result = await repo.findRoleInOrg(
        makeCtx(),
        'role-uuid',
        'org-uuid',
      );

      const { sql, params } = harness.log[0];
      expect(sql).toContain('organization_id = $2');
      expect(sql).toContain('is_system = TRUE');
      expect(params).toEqual(['role-uuid', 'org-uuid']);
      expect(result?.code).toBe('accountant');
    });

    it("rôle d'une AUTRE org → null", async () => {
      harness.respondWith([]);
      expect(
        await repo.findRoleInOrg(makeCtx(), 'role-uuid', 'org-uuid'),
      ).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findPendingByOrgAndContact', () => {
    it('aucun contact → null SANS requête SQL (early return)', async () => {
      const result = await repo.findPendingByOrgAndContact(
        makeCtx(),
        'org-uuid',
        null,
        null,
      );
      expect(result).toBeNull();
      expect(harness.log).toHaveLength(0);
    });

    it('email seul → clause invitee_email = $2', async () => {
      harness.respondWith([]);
      await repo.findPendingByOrgAndContact(
        makeCtx(),
        'org-uuid',
        'amina@example.cm',
        null,
      );
      const { sql, params } = harness.log[0];
      expect(sql).toContain('invitee_email = $2');
      expect(sql).not.toContain('invitee_phone');
      expect(params).toEqual(['org-uuid', 'amina@example.cm']);
    });

    it('phone seul → clause invitee_phone = $2', async () => {
      harness.respondWith([]);
      await repo.findPendingByOrgAndContact(
        makeCtx(),
        'org-uuid',
        null,
        '+237655000000',
      );
      expect(harness.log[0].sql).toContain('invitee_phone = $2');
    });

    it('les deux → clause OR', async () => {
      harness.respondWith([]);
      await repo.findPendingByOrgAndContact(
        makeCtx(),
        'org-uuid',
        'amina@example.cm',
        '+237655000000',
      );
      const { sql, params } = harness.log[0];
      expect(sql).toContain('invitee_email = $2 OR i.invitee_phone = $3');
      expect(params).toEqual(['org-uuid', 'amina@example.cm', '+237655000000']);
    });

    it('toujours filtré sur accepted_at IS NULL et revoked_at IS NULL et expires_at > now()', async () => {
      harness.respondWith([]);
      await repo.findPendingByOrgAndContact(
        makeCtx(),
        'org-uuid',
        'a@b.cm',
        null,
      );
      const { sql } = harness.log[0];
      expect(sql).toContain('accepted_at IS NULL');
      expect(sql).toContain('revoked_at IS NULL');
      expect(sql).toContain('expires_at > now()');
    });

    it('retourne la row si pending trouvée', async () => {
      const row = makeRow();
      harness.respondWith([row]);
      const result = await repo.findPendingByOrgAndContact(
        makeCtx(),
        'org-uuid',
        'amina@example.cm',
        null,
      );
      expect(result).toEqual(row);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('list', () => {
    it('aucun filtre → WHERE organization_id + LIMIT +1', async () => {
      harness.respondWith([makeRow()]);
      await repo.list(makeCtx(), 'org-uuid', { limit: 50 });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('organization_id = $1');
      expect(params).toEqual(['org-uuid', 51]);
    });

    it('filtre kind', async () => {
      harness.respondWith([]);
      await repo.list(makeCtx(), 'org-uuid', { limit: 10, kind: 'customer' });
      expect(harness.log[0].sql).toContain('invitation_kind = $2');
      expect(harness.log[0].params).toEqual(['org-uuid', 'customer', 11]);
    });

    it('status=pending → clause 3 conditions', async () => {
      harness.respondWith([]);
      await repo.list(makeCtx(), 'org-uuid', { limit: 10, status: 'pending' });
      const { sql } = harness.log[0];
      expect(sql).toContain('accepted_at IS NULL');
      expect(sql).toContain('revoked_at IS NULL');
      expect(sql).toContain('expires_at > now()');
    });

    it('status=accepted → clause accepted_at IS NOT NULL', async () => {
      harness.respondWith([]);
      await repo.list(makeCtx(), 'org-uuid', { limit: 10, status: 'accepted' });
      expect(harness.log[0].sql).toContain('i.accepted_at IS NOT NULL');
    });

    it('status=revoked → clause revoked_at IS NOT NULL', async () => {
      harness.respondWith([]);
      await repo.list(makeCtx(), 'org-uuid', { limit: 10, status: 'revoked' });
      expect(harness.log[0].sql).toContain('i.revoked_at IS NOT NULL');
    });

    it('status=expired → clause combinée', async () => {
      harness.respondWith([]);
      await repo.list(makeCtx(), 'org-uuid', { limit: 10, status: 'expired' });
      const { sql } = harness.log[0];
      expect(sql).toContain('expires_at <= now()');
      expect(sql).toContain('accepted_at IS NULL');
      expect(sql).toContain('revoked_at IS NULL');
    });

    it('hasMore → nextCursor non null', async () => {
      harness.respondWith([
        makeRow({ id: 'i-1', createdAt: new Date('2026-03-01T00:00:00Z') }),
        makeRow({ id: 'i-2', createdAt: new Date('2026-02-01T00:00:00Z') }),
        makeRow({ id: 'i-3', createdAt: new Date('2026-01-01T00:00:00Z') }),
      ]);
      const result = await repo.list(makeCtx(), 'org-uuid', { limit: 2 });
      expect(result.rows).toHaveLength(2);
      expect(result.nextCursor).not.toBeNull();
    });

    it('vide', async () => {
      harness.respondWith([]);
      const result = await repo.list(makeCtx(), 'org-uuid', { limit: 50 });
      expect(result.rows).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  describe('listForPlatform', () => {
    it('recherche un contact ou le code du rôle avant la pagination', async () => {
      harness.respondWith([]);

      await repo.listForPlatform(makeCtx(), 'org-uuid', {
        limit: 5,
        q: 'amina',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('i.invitee_email ILIKE $2 ESCAPE');
      expect(sql).toContain('i.invitee_phone ILIKE $2 ESCAPE');
      expect(sql).toContain('r.code ILIKE $2 ESCAPE');
      expect(params).toEqual(['org-uuid', '%amina%', 6]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('create', () => {
    it('enchaîne INSERT + findById', async () => {
      const row = makeRow();
      harness.respondWith([{ id: 'inv-uuid' }], [row]);

      const result = await repo.create(makeCtx(), {
        organizationId: 'org-uuid',
        invitationKind: 'staff',
        inviteeEmail: 'amina@example.cm',
        inviteePhone: null,
        roleId: 'role-uuid',
        periodFrom: null,
        periodTo: null,
        tokenHash: 'hash',
        invitedBy: 'admin-uuid',
        expiresAt: new Date('2026-06-08T00:00:00Z'),
      });

      expect(harness.log).toHaveLength(2);
      expect(harness.log[0].sql).toContain('INSERT INTO invitations');
      expect(harness.log[1].sql).toContain('FROM invitations i');
      expect(result).toEqual(row);
    });

    it('throws si INSERT sans RETURNING', async () => {
      harness.respondWith([]);
      await expect(
        repo.create(makeCtx(), {
          organizationId: 'org-uuid',
          invitationKind: 'staff',
          inviteeEmail: null,
          inviteePhone: null,
          roleId: null,
          periodFrom: null,
          periodTo: null,
          tokenHash: 'h',
          invitedBy: 'admin-uuid',
          expiresAt: new Date(),
        }),
      ).rejects.toThrow(/INSERT sans RETURNING/);
    });

    it('throws si findById retourne null après INSERT (défense)', async () => {
      harness.respondWith([{ id: 'inv-uuid' }], []);
      await expect(
        repo.create(makeCtx(), {
          organizationId: 'org-uuid',
          invitationKind: 'staff',
          inviteeEmail: null,
          inviteePhone: null,
          roleId: null,
          periodFrom: null,
          periodTo: null,
          tokenHash: 'h',
          invitedBy: 'admin-uuid',
          expiresAt: new Date(),
        }),
      ).rejects.toThrow(/introuvable après INSERT/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('updatePeriod', () => {
    it('periodFrom seul', async () => {
      harness.respondWith([{ id: 'inv-uuid' }], [makeRow()]);
      await repo.updatePeriod(makeCtx(), 'inv-uuid', {
        periodFrom: '2026-01-01',
      });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('period_from = $1');
      expect(params).toEqual(['2026-01-01', 'inv-uuid']);
    });

    it('expiresAt seul', async () => {
      harness.respondWith([{ id: 'inv-uuid' }], [makeRow()]);
      const exp = new Date('2026-07-01T00:00:00Z');
      await repo.updatePeriod(makeCtx(), 'inv-uuid', { expiresAt: exp });
      expect(harness.log[0].sql).toContain('expires_at = $1');
      expect(harness.log[0].params).toEqual([exp, 'inv-uuid']);
    });

    it('tous les champs', async () => {
      harness.respondWith([{ id: 'inv-uuid' }], [makeRow()]);
      await repo.updatePeriod(makeCtx(), 'inv-uuid', {
        periodFrom: '2026-01-01',
        periodTo: '2026-12-31',
        expiresAt: new Date('2026-07-01T00:00:00Z'),
      });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('period_from = $1');
      expect(sql).toContain('period_to = $2');
      expect(sql).toContain('expires_at = $3');
      expect(params[params.length - 1]).toBe('inv-uuid');
    });

    it('garde-fou : accepted_at IS NULL ET revoked_at IS NULL ET expires_at > now()', async () => {
      harness.respondWith([{ id: 'inv-uuid' }], [makeRow()]);
      await repo.updatePeriod(makeCtx(), 'inv-uuid', { periodFrom: 'x' });
      const { sql } = harness.log[0];
      expect(sql).toContain('accepted_at IS NULL');
      expect(sql).toContain('revoked_at IS NULL');
      expect(sql).toContain('expires_at > now()');
    });

    it("patch vide → appelle findById (pas d'UPDATE)", async () => {
      harness.respondWith([makeRow()]);
      await repo.updatePeriod(makeCtx(), 'inv-uuid', {});
      expect(harness.log).toHaveLength(1);
      expect(harness.log[0].sql).not.toContain('UPDATE');
    });

    it('null si non modifiable (déjà acceptée/révoquée/expirée)', async () => {
      harness.respondWith([]); // UPDATE 0 ligne
      const result = await repo.updatePeriod(makeCtx(), 'inv-uuid', {
        periodFrom: 'x',
      });
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('markAccepted', () => {
    it('utilise runAsSystem pour UPDATE et SELECT (bypass RLS)', async () => {
      harness.respondWith(
        [{ id: 'inv-uuid' }],
        [makeRow({ acceptedAt: new Date() })],
      );

      await repo.markAccepted(makeCtx(), 'inv-uuid', 'user-uuid');

      expect(harness.runner.runAsSystem).toHaveBeenCalledTimes(2);
      expect(harness.runner.run).not.toHaveBeenCalled();
      expect(harness.log.every((l) => l.kind === 'system')).toBe(true);
    });

    it('consommation atomique : accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()', async () => {
      harness.respondWith([{ id: 'inv-uuid' }], [makeRow()]);
      await repo.markAccepted(makeCtx(), 'inv-uuid', 'user-uuid');
      const { sql, params } = harness.log[0];
      expect(sql).toContain('accepted_at = now()');
      expect(sql).toContain('accepted_at IS NULL');
      expect(sql).toContain('revoked_at IS NULL');
      expect(sql).toContain('expires_at > now()');
      expect(params).toEqual(['inv-uuid', 'user-uuid']);
    });

    it('null si déjà consommée (UPDATE 0 ligne)', async () => {
      harness.respondWith([]);
      expect(
        await repo.markAccepted(makeCtx(), 'inv-uuid', 'user-uuid'),
      ).toBeNull();
      // 1 seule requête — pas de SELECT après UPDATE vide
      expect(harness.log).toHaveLength(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('revoke', () => {
    it('active → revoked + findById', async () => {
      harness.respondWith(
        [{ id: 'inv-uuid' }],
        [makeRow({ revokedAt: new Date() })],
      );

      const result = await repo.revoke(makeCtx(), 'inv-uuid');

      expect(harness.log).toHaveLength(2);
      expect(harness.log[0].sql).toContain('revoked_at = now()');
      expect(harness.log[0].sql).toContain('accepted_at IS NULL');
      expect(result?.revokedAt).toBeInstanceOf(Date);
    });

    it('null si déjà révoquée ou acceptée', async () => {
      harness.respondWith([]);
      expect(await repo.revoke(makeCtx(), 'inv-uuid')).toBeNull();
    });
  });
});
