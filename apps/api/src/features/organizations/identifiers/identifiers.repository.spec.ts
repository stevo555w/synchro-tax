/**
 * Rôle : Tests unitaires de `OrganizationIdentifiersRepository`. Runner
 * mocké.
 *
 * Couverture :
 *   - `findById` : happy, absent
 *   - `findByScheme` : happy, absent
 *   - `findByOrganization` : activeOnly=true (défaut), activeOnly=false,
 *     schemeCode, result, curseur, vide
 *   - `create` : happy, throws RETURNING vide
 *   - `update` : value seul, isPrimary seul, les deux, patch vide →
 *     findById, null si non actif
 *   - `setVerified` : result='verified' → verified_at=now(), result='failed'
 *     → verified_at=NULL
 *   - `deactivate` : happy, null si déjà inactif
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/identifiers/identifiers.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import {
  OrganizationIdentifiersRepository,
  type OrganizationIdentifiersRow,
} from './identifiers.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: 'admin-uuid', organizationIds: ['org-uuid'] };
}

function makeRow(
  overrides: Partial<OrganizationIdentifiersRow> = {},
): OrganizationIdentifiersRow {
  return {
    id: 'id-uuid',
    organizationId: 'org-uuid',
    schemeCode: 'cm_niu',
    value: 'P123456789012A',
    verificationResult: 'pending',
    verificationSource: null,
    verifiedAt: null,
    isPrimary: false,
    active: true,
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

describe('OrganizationIdentifiersRepository', () => {
  let harness: Harness;
  let repo: OrganizationIdentifiersRepository;

  beforeEach(() => {
    harness = createHarness();
    repo = new OrganizationIdentifiersRepository(harness.runner as never);
  });

  describe('findById', () => {
    it('retourne la row', async () => {
      const row = makeRow();
      harness.respondWith([row]);
      const result = await repo.findById(makeCtx(), 'id-uuid');
      expect(result).toEqual(row);
      expect(harness.log[0].params).toEqual(['id-uuid']);
    });

    it('null si absent', async () => {
      harness.respondWith([]);
      expect(await repo.findById(makeCtx(), 'ghost')).toBeNull();
    });
  });

  describe('findByScheme', () => {
    it('filtre organization_id + scheme_code', async () => {
      harness.respondWith([makeRow()]);
      await repo.findByScheme(makeCtx(), 'org-uuid', 'cm_niu');
      const { sql, params } = harness.log[0];
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('scheme_code = $2');
      expect(params).toEqual(['org-uuid', 'cm_niu']);
    });

    it('null si absent', async () => {
      harness.respondWith([]);
      expect(await repo.findByScheme(makeCtx(), 'org-uuid', 'nope')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findByOrganization', () => {
    it('activeOnly=true → clause active = TRUE', async () => {
      harness.respondWith([makeRow()]);
      await repo.findByOrganization(makeCtx(), 'org-uuid', {
        limit: 50,
        activeOnly: true,
      });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('active = TRUE');
      expect(params).toEqual(['org-uuid', 51]);
    });

    it('activeOnly=false → pas de clause active', async () => {
      harness.respondWith([]);
      await repo.findByOrganization(makeCtx(), 'org-uuid', {
        limit: 50,
        activeOnly: false,
      });
      expect(harness.log[0].sql).not.toContain('active = TRUE');
    });

    it('filtre schemeCode', async () => {
      harness.respondWith([]);
      await repo.findByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        activeOnly: true,
        schemeCode: 'cm_niu',
      });
      expect(harness.log[0].sql).toContain('scheme_code = $2');
    });

    it('filtre result cast verification_result', async () => {
      harness.respondWith([]);
      await repo.findByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        activeOnly: true,
        result: 'verified',
      });
      expect(harness.log[0].sql).toContain(
        'verification_result = $2::verification_result',
      );
    });

    it('hasMore → nextCursor non null', async () => {
      harness.respondWith([
        makeRow({ id: 'a', createdAt: new Date('2026-03-01T00:00:00Z') }),
        makeRow({ id: 'b', createdAt: new Date('2026-02-01T00:00:00Z') }),
        makeRow({ id: 'c', createdAt: new Date('2026-01-01T00:00:00Z') }),
      ]);
      const result = await repo.findByOrganization(makeCtx(), 'org-uuid', {
        limit: 2,
        activeOnly: true,
      });
      expect(result.rows).toHaveLength(2);
      expect(result.nextCursor).not.toBeNull();
    });

    it('vide', async () => {
      harness.respondWith([]);
      const result = await repo.findByOrganization(makeCtx(), 'org-uuid', {
        limit: 50,
        activeOnly: true,
      });
      expect(result.rows).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  describe('listForPlatform', () => {
    it('recherche dans le schéma et la valeur en échappant les jokers SQL', async () => {
      harness.respondWith([]);

      await repo.listForPlatform(makeCtx(), 'org-uuid', {
        limit: 5,
        q: 'A_%',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain(
        `(scheme_code ILIKE $2 ESCAPE '\\' OR value ILIKE $2 ESCAPE '\\')`,
      );
      expect(params).toEqual(['org-uuid', '%A\\_\\%%', 6]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('create', () => {
    it('passe les 4 params', async () => {
      harness.respondWith([makeRow()]);
      await repo.create(makeCtx(), 'org-uuid', {
        schemeCode: 'cm_niu',
        value: 'P123456789012A',
        isPrimary: true,
      });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('INSERT INTO organization_identifiers');
      expect(params).toEqual(['org-uuid', 'cm_niu', 'P123456789012A', true]);
    });

    it('throws si RETURNING vide', async () => {
      harness.respondWith([]);
      await expect(
        repo.create(makeCtx(), 'org-uuid', {
          schemeCode: 'cm_niu',
          value: 'X',
          isPrimary: false,
        }),
      ).rejects.toThrow(/INSERT sans RETURNING/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('update', () => {
    it('value seul', async () => {
      harness.respondWith([makeRow({ value: 'NEW' })]);
      await repo.update(makeCtx(), 'id-uuid', { value: 'NEW' });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('value = $1');
      expect(params).toEqual(['NEW', 'id-uuid']);
    });

    it('isPrimary seul', async () => {
      harness.respondWith([makeRow({ isPrimary: true })]);
      await repo.update(makeCtx(), 'id-uuid', { isPrimary: true });
      expect(harness.log[0].sql).toContain('is_primary = $1');
    });

    it('garde-fou : AND active = TRUE', async () => {
      harness.respondWith([makeRow()]);
      await repo.update(makeCtx(), 'id-uuid', { value: 'X' });
      expect(harness.log[0].sql).toContain('active = TRUE');
    });

    it('patch vide → findById', async () => {
      harness.respondWith([makeRow()]);
      await repo.update(makeCtx(), 'id-uuid', {});
      expect(harness.log).toHaveLength(1);
      expect(harness.log[0].sql).not.toContain('UPDATE');
    });

    it('null si inactif (garde-fou SQL)', async () => {
      harness.respondWith([]);
      expect(
        await repo.update(makeCtx(), 'id-uuid', { value: 'X' }),
      ).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('setVerified', () => {
    it('result="verified" → verified_at = now()', async () => {
      harness.respondWith([makeRow({ verificationResult: 'verified' })]);
      await repo.setVerified(makeCtx(), 'id-uuid', 'verified', 'manual_review');
      const { sql, params } = harness.log[0];
      expect(sql).toContain('verification_result = $1::verification_result');
      expect(sql).toContain('verification_source = $2::verification_source');
      expect(sql).toContain('verified_at = now()');
      expect(params).toEqual(['verified', 'manual_review', 'id-uuid']);
    });

    it('result="failed" → verified_at = NULL', async () => {
      harness.respondWith([makeRow({ verificationResult: 'failed' })]);
      await repo.setVerified(makeCtx(), 'id-uuid', 'failed', null);
      const { sql, params } = harness.log[0];
      expect(sql).toContain('verified_at = NULL');
      expect(params).toEqual(['failed', null, 'id-uuid']);
    });

    it('null si inactif', async () => {
      harness.respondWith([]);
      expect(
        await repo.setVerified(
          makeCtx(),
          'id-uuid',
          'verified',
          'manual_review',
        ),
      ).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('deactivate', () => {
    it('active=FALSE + is_primary=FALSE', async () => {
      harness.respondWith([makeRow({ active: false, isPrimary: false })]);
      const result = await repo.deactivate(makeCtx(), 'id-uuid');
      const { sql } = harness.log[0];
      expect(sql).toContain('active = FALSE');
      expect(sql).toContain('is_primary = FALSE');
      expect(sql).toContain('AND active = TRUE');
      expect(result?.active).toBe(false);
    });

    it('null si déjà inactif', async () => {
      harness.respondWith([]);
      expect(await repo.deactivate(makeCtx(), 'id-uuid')).toBeNull();
    });
  });
});
