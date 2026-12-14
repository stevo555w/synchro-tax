/**
 * Rôle : Tests unitaires de `FiscalYearsRepository`. Runner mocké.
 *
 * Couverture :
 *   - `findById` : happy, absent
 *   - `listByOrganization` : sans filtre, filtre status, curseur,
 *     pagination (extra `createdAt` retiré du retour), vide
 *   - `findOverlapping` : sans excludeId, avec excludeId (params
 *     différents), overlap trouvé, absent
 *   - `create` : happy (vérifie la syntaxe `[from,to)`), throws
 *     RETURNING vide
 *   - `close` : happy (open → closed), null si déjà closed
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/fiscal-years/fiscal-years.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0013_cemac_multicountry`, `0039_fiscal_years_created_at`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import {
  FiscalYearsRepository,
  type FiscalYearsRow,
} from './fiscal-years.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: 'admin-uuid', organizationIds: ['org-uuid'] };
}

function makeRow(overrides: Partial<FiscalYearsRow> = {}): FiscalYearsRow {
  return {
    id: 'fy-uuid',
    organizationId: 'org-uuid',
    label: '2026',
    period: { from: '2026-01-01', to: '2027-01-01' },
    status: 'open',
    closedAt: null,
    closedBy: null,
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

describe('FiscalYearsRepository', () => {
  let harness: Harness;
  let repo: FiscalYearsRepository;

  beforeEach(() => {
    harness = createHarness();
    repo = new FiscalYearsRepository(harness.runner as never);
  });

  describe('findById', () => {
    it('retourne la row', async () => {
      const row = makeRow();
      harness.respondWith([row]);
      const result = await repo.findById(makeCtx(), 'fy-uuid');
      expect(result).toEqual(row);
      expect(harness.log[0].params).toEqual(['fy-uuid']);
    });

    it('null si absent', async () => {
      harness.respondWith([]);
      expect(await repo.findById(makeCtx(), 'ghost')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('listByOrganization', () => {
    it('aucun filtre', async () => {
      harness.respondWith([makeRow()]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', { limit: 50 });
      const { sql, params } = harness.log[0];
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('created_at AS "createdAt"');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(params).toEqual(['org-uuid', 51]);
    });

    it('filtre status cast period_status', async () => {
      harness.respondWith([]);
      await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 10,
        status: 'closed',
      });
      expect(harness.log[0].sql).toContain('status = $2::period_status');
      expect(harness.log[0].params).toEqual(['org-uuid', 'closed', 11]);
    });

    it('retire le champ extra `createdAt` du retour', async () => {
      // On simule le résultat brut (avec createdAt) que PostgreSQL renvoie
      const rowWithExtra = {
        ...makeRow(),
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };
      harness.respondWith([rowWithExtra]);

      const result = await repo.listByOrganization(makeCtx(), 'org-uuid', {
        limit: 50,
      });

      expect(result.rows[0]).not.toHaveProperty('createdAt');
      expect(result.rows[0].id).toBe('fy-uuid');
    });

    it('pagination : hasMore → nextCursor', async () => {
      harness.respondWith([
        {
          ...makeRow({ id: 'fy-1' }),
          createdAt: new Date('2026-03-01T00:00:00Z'),
        },
        {
          ...makeRow({ id: 'fy-2' }),
          createdAt: new Date('2026-02-01T00:00:00Z'),
        },
        {
          ...makeRow({ id: 'fy-3' }),
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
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

  // ──────────────────────────────────────────────────────────────────────
  describe('listForPlatform', () => {
    it('utilise le timestamp de création ajouté au schéma', async () => {
      harness.respondWith([]);

      await repo.listForPlatform(makeCtx(), 'org-uuid', { limit: 5 });

      const { kind, sql, params } = harness.log[0];
      expect(kind).toBe('tenant');
      expect(harness.runner.runAsSystem).not.toHaveBeenCalled();
      expect(sql).toContain('created_at AS "createdAt"');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(params).toEqual(['org-uuid', 6]);
    });

    it('recherche dans le libellé côté serveur avant le curseur', async () => {
      harness.respondWith([]);

      await repo.listForPlatform(makeCtx(), 'org-uuid', {
        limit: 5,
        q: '2026_2027',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain("label ILIKE $2 ESCAPE '\\'");
      expect(params).toEqual(['org-uuid', '%2026\\_2027%', 6]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('findOverlapping', () => {
    it('sans excludeId → WHERE organization_id + period && range', async () => {
      harness.respondWith([]);
      await repo.findOverlapping(
        makeCtx(),
        'org-uuid',
        '2026-01-01',
        '2027-01-01',
      );
      const { sql, params } = harness.log[0];
      expect(sql).toContain('period && $2::daterange');
      expect(sql).not.toContain('id <>');
      expect(params).toEqual(['org-uuid', '[2026-01-01,2027-01-01)']);
    });

    it('avec excludeId → clause id <> $3', async () => {
      harness.respondWith([]);
      await repo.findOverlapping(
        makeCtx(),
        'org-uuid',
        '2026-01-01',
        '2027-01-01',
        'fy-other',
      );
      const { sql, params } = harness.log[0];
      expect(sql).toContain('id <> $3');
      expect(params).toEqual([
        'org-uuid',
        '[2026-01-01,2027-01-01)',
        'fy-other',
      ]);
    });

    it('retourne la row si overlap trouvé', async () => {
      const row = makeRow();
      harness.respondWith([row]);
      const result = await repo.findOverlapping(
        makeCtx(),
        'org-uuid',
        '2026-06-01',
        '2027-06-01',
      );
      expect(result).toEqual(row);
    });

    it("null si pas d'overlap", async () => {
      harness.respondWith([]);
      expect(
        await repo.findOverlapping(
          makeCtx(),
          'org-uuid',
          '2026-01-01',
          '2027-01-01',
        ),
      ).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('create', () => {
    it('passe la période au format [from,to)', async () => {
      harness.respondWith([makeRow()]);

      await repo.create(makeCtx(), {
        organizationId: 'org-uuid',
        label: '2026',
        from: '2026-01-01',
        to: '2027-01-01',
      });

      const { sql, params } = harness.log[0];
      expect(sql).toContain('INSERT INTO fiscal_years');
      expect(sql).toContain("'open'::period_status");
      expect(params).toEqual(['org-uuid', '2026', '[2026-01-01,2027-01-01)']);
    });

    it('throws si RETURNING vide', async () => {
      harness.respondWith([]);
      await expect(
        repo.create(makeCtx(), {
          organizationId: 'org-uuid',
          label: '2026',
          from: '2026-01-01',
          to: '2027-01-01',
        }),
      ).rejects.toThrow(/INSERT sans RETURNING/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  describe('close', () => {
    it('open → closed + closed_at + closed_by', async () => {
      harness.respondWith([
        makeRow({
          status: 'closed',
          closedAt: new Date(),
          closedBy: 'admin-uuid',
        }),
      ]);

      const result = await repo.close(makeCtx(), 'fy-uuid', 'admin-uuid');

      const { sql, params } = harness.log[0];
      expect(sql).toContain("status = 'closed'::period_status");
      expect(sql).toContain("status = 'open'::period_status");
      expect(sql).toContain('closed_at = now()');
      expect(sql).toContain('closed_by = $1');
      expect(params).toEqual(['admin-uuid', 'fy-uuid']);
      expect(result?.status).toBe('closed');
    });

    it('null si déjà clôturé', async () => {
      harness.respondWith([]);
      expect(await repo.close(makeCtx(), 'fy-uuid', 'admin-uuid')).toBeNull();
    });
  });
});
