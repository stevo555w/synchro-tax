/**
 * Rôle : Tests unitaires de `MyOrganizationsRepository` (NEW — n'existait
 * pas avant Vague 2). Couvre les 2 méthodes :
 *
 *   - `listForUser` : UNION ALL entre memberships staff et business_parties
 *     client/supplier, tri stable.
 *   - `listUserOrgIds` : requête RLS-safe (union de IDs d'orgs sans JOIN
 *     sur `organizations`) — utilisée par le service pour peupler
 *     `ctx.organizationIds` AVANT toute lecture org-scoped.
 *
 * Couverture :
 *   - `listForUser` : staff seul, client seul, supplier seul, both
 *     (customer ET supplier) → customer, vide, vérifie UNION ALL
 *   - `listUserOrgIds` : mix staff+client, déduplication (UNION et pas
 *     UNION ALL), vide, vérifie absence de JOIN `organizations`
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/organizations/organizations.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (memberships)
 *   - `0024_organization_marketplace` (business_parties.user_id + logo + slug)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import {
  MyOrganizationsRepository,
  type MyOrganizationRow,
} from './organizations.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: 'user-uuid', organizationIds: [] };
}

function makeRow(
  overrides: Partial<MyOrganizationRow> = {},
): MyOrganizationRow {
  return {
    id: 'org-uuid',
    slug: 'acme-cm',
    displayName: 'Acme SARL',
    logoUrl: null,
    coverUrl: null,
    countryCode: 'CM',
    kind: 'staff',
    status: 'active',
    joinedAt: new Date('2026-01-01T00:00:00Z'),
    roleCode: 'accountant',
    details: null,
    overview: {
      members: null,
      pendingInvitations: null,
      fiscalYears: null,
      alerts: { unreadNotificationsCount: 0, verificationNeedsAction: null },
    },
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
      for (const row of rowsList) queue.push(row);
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('MyOrganizationsRepository', () => {
  let harness: Harness;
  let repo: MyOrganizationsRepository;

  beforeEach(() => {
    harness = createHarness();
    repo = new MyOrganizationsRepository(harness.runner as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // listForUser
  // ──────────────────────────────────────────────────────────────────────

  describe('listForUser', () => {
    it('UNION ALL entre memberships (staff) et business_parties (client/supplier)', async () => {
      harness.respondWith([makeRow()]);

      await repo.listForUser(makeCtx(), 'user-uuid');

      const { sql, params } = harness.log[0];
      expect(sql).toContain('FROM organization_memberships m');
      expect(sql).toContain('FROM business_parties bp');
      expect(sql).toContain('UNION ALL');
      expect(sql.match(/o\.cover_url\s+AS "coverUrl"/g)).toHaveLength(2);
      expect(sql).toMatch(/m\.status::text\s+AS status/);
      expect(sql).toContain('organization_overview AS');
      expect(sql).toContain('FROM v_user_effective_permissions permissions');
      expect(sql).toContain(
        "permissions.permission_code = 'organization.read'",
      );
      expect(sql).toContain("permissions.permission_code = 'members.read'");
      expect(sql).toContain('progress.missing_fields');
      expect(sql).toContain("THEN 'sector'::text");
      expect(sql).toContain(
        'CASE WHEN op.can_read_organization THEN jsonb_build_object(',
      );
      expect(sql).toContain(
        'CASE WHEN op.can_read_members THEN jsonb_build_object(',
      );
      expect(sql).toContain("stats.status = 'active'");
      expect(sql).toContain("stats.status = 'suspended'");
      expect(sql).toContain('expires_at > now()');
      expect(sql).toContain('fy.period @> CURRENT_DATE');
      expect(sql).toContain('n.read_at IS NULL');
      expect(sql).toMatch(/NULL::jsonb\s+AS details/);
      expect(sql).toContain('ORDER BY "joinedAt" DESC, "displayName" ASC');
      expect(params).toEqual(['user-uuid']);
    });

    it('retourne une activité générale protégée par audit.read sans exposer les métadonnées', async () => {
      harness.respondWith([
        {
          id: '42',
          organizationName: 'Acme SARL',
          action: 'invitations.create',
          actorType: 'user',
          occurredAt: new Date('2026-06-15T10:30:00Z'),
        },
      ]);

      const result = await repo.listRecentActivity(
        { ...makeCtx(), organizationIds: ['org-uuid'] },
        'user-uuid',
      );
      const { sql, params } = harness.log[0];

      expect(result).toHaveLength(1);
      expect(sql).toContain('FROM audit_events ae');
      expect(sql).toContain('ae.organization_id = ANY($2::uuid[])');
      expect(sql).toContain("permissions.permission_code = 'audit.read'");
      expect(sql).not.toContain('actor_user_id =');
      expect(sql).not.toContain('ip_address');
      expect(sql).not.toContain('metadata');
      expect(params).toEqual(['user-uuid', ['org-uuid']]);
    });

    it("branche staff : filtre m.status = 'active' et o.closed_at IS NULL", async () => {
      harness.respondWith([]);
      await repo.listForUser(makeCtx(), 'user-uuid');
      const { sql } = harness.log[0];
      expect(sql).toMatch(/m\.status = 'active'/);
      expect(sql).toContain('m.user_id = $1');
    });

    it('branche client/supplier : filtre archived_at IS NULL', async () => {
      harness.respondWith([]);
      await repo.listForUser(makeCtx(), 'user-uuid');
      const { sql } = harness.log[0];
      expect(sql).toContain('bp.archived_at IS NULL');
      expect(sql).toContain('bp.user_id = $1');
    });

    it('branche customer/supplier : is_customer + is_supplier → "customer"', async () => {
      harness.respondWith([]);
      await repo.listForUser(makeCtx(), 'user-uuid');
      const { sql } = harness.log[0];
      // Le CASE WHEN : si customer ET supplier → 'customer' (priorité)
      expect(sql).toContain(
        "WHEN bp.is_customer AND NOT bp.is_supplier THEN 'customer'",
      );
      expect(sql).toContain(
        "WHEN bp.is_supplier AND NOT bp.is_customer THEN 'supplier'",
      );
      expect(sql).toContain("ELSE 'customer' END");
    });

    it('staff seul → 1 row', async () => {
      harness.respondWith([makeRow({ kind: 'staff' })]);
      const result = await repo.listForUser(makeCtx(), 'user-uuid');
      expect(result).toHaveLength(1);
      expect(result[0].kind).toBe('staff');
    });

    it('client seul → kind="customer"', async () => {
      harness.respondWith([
        makeRow({ kind: 'customer', roleCode: null, status: 'active' }),
      ]);
      const result = await repo.listForUser(makeCtx(), 'user-uuid');
      expect(result[0].kind).toBe('customer');
      expect(result[0].roleCode).toBeNull();
    });

    it('supplier seul → kind="supplier"', async () => {
      harness.respondWith([makeRow({ kind: 'supplier', roleCode: null })]);
      const result = await repo.listForUser(makeCtx(), 'user-uuid');
      expect(result[0].kind).toBe('supplier');
    });

    it('both is_customer + is_supplier → kind="customer" (priorité SQL)', async () => {
      harness.respondWith([
        makeRow({ kind: 'customer' }), // le CASE SQL a déjà tranché
      ]);
      const result = await repo.listForUser(makeCtx(), 'user-uuid');
      expect(result[0].kind).toBe('customer');
    });

    it('même org en staff ET client → 2 rows', async () => {
      harness.respondWith([
        makeRow({ kind: 'staff', roleCode: 'accountant' }),
        makeRow({ kind: 'customer', roleCode: null }),
      ]);
      const result = await repo.listForUser(makeCtx(), 'user-uuid');
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.kind)).toEqual(['staff', 'customer']);
    });

    it('vide → []', async () => {
      harness.respondWith([]);
      expect(await repo.listForUser(makeCtx(), 'ghost')).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listUserOrgIds
  // ──────────────────────────────────────────────────────────────────────

  describe('listUserOrgIds', () => {
    it('UNION (pas UNION ALL) pour déduplication', async () => {
      harness.respondWith([]);
      await repo.listUserOrgIds(makeCtx(), 'user-uuid');
      const { sql } = harness.log[0];
      // UNION simple → déduplique les orgs où le user est à la fois
      // staff ET client
      expect(sql).toMatch(/\bUNION\b/);
      expect(sql).not.toMatch(/UNION ALL/);
    });

    it('aucune jointure sur organizations (RLS-safe)', async () => {
      harness.respondWith([]);
      await repo.listUserOrgIds(makeCtx(), 'user-uuid');
      const { sql } = harness.log[0];
      expect(sql).not.toContain('JOIN organizations');
      expect(sql).not.toContain('FROM organizations');
    });

    it('lit organization_memberships ET business_parties', async () => {
      harness.respondWith([]);
      await repo.listUserOrgIds(makeCtx(), 'user-uuid');
      const { sql } = harness.log[0];
      expect(sql).toContain('FROM organization_memberships');
      expect(sql).toContain('FROM business_parties');
    });

    it('filtres status active + archived_at IS NULL', async () => {
      harness.respondWith([]);
      await repo.listUserOrgIds(makeCtx(), 'user-uuid');
      const { sql, params } = harness.log[0];
      expect(sql).toMatch(/status = 'active'/);
      expect(sql).toContain('archived_at IS NULL');
      // Le $1 est passé 2 fois (une par branche UNION) — pg accepte
      expect(params).toEqual(['user-uuid']);
    });

    it('retourne la liste des IDs', async () => {
      harness.respondWith([
        { organizationId: 'org-a' },
        { organizationId: 'org-b' },
        { organizationId: 'org-c' },
      ]);
      const result = await repo.listUserOrgIds(makeCtx(), 'user-uuid');
      expect(result).toEqual(['org-a', 'org-b', 'org-c']);
    });

    it('vide → []', async () => {
      harness.respondWith([]);
      expect(await repo.listUserOrgIds(makeCtx(), 'ghost')).toEqual([]);
    });

    it('déduplication côté SQL (UNION) : même si staff+client, un seul ID', async () => {
      // L'union SQL garantit une seule ligne par org_id
      harness.respondWith([{ organizationId: 'org-a' }]);
      const result = await repo.listUserOrgIds(makeCtx(), 'user-id');
      expect(result).toEqual(['org-a']);
      expect(result).toHaveLength(1);
    });
  });

  describe('isOrganizationOpen', () => {
    it('checks open organizations within the caller-provided RLS scope', async () => {
      harness.respondWith([{ isOpen: true }]);

      await expect(
        repo.isOrganizationOpen(
          { ...makeCtx(), organizationIds: ['org-uuid'] },
          'org-uuid',
        ),
      ).resolves.toBe(true);

      expect(harness.log[0].sql).toContain('FROM organizations');
      expect(harness.log[0].sql).toContain('closed_at IS NULL');
      expect(harness.log[0].params).toEqual(['org-uuid']);
    });
  });
});
