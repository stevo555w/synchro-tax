/**
 * Rôle : Tests unitaires du `ResolvePermissionsUseCase`.
 *
 * Stratégie :
 *   - Instanciation directe avec un `TenantContextRunner` mocké via
 *     `{ run: vi.fn() }` qui exécute le callback immédiatement avec
 *     un helper `q.query` mocké.
 *   - On inspecte (a) le SQL émis, (b) les paramètres, (c) le Set
 *     retourné.
 *
 * Couverture exhaustive :
 *   - **organizationId null** → Set vide, pas de query
 *   - **org permissions trouvées** → Set retourné, PAS de fallback
 *   - **org permissions vides + platform exists** → Set platform
 *   - **org permissions vides + platform vide** → Set vide
 *   - **periodFrom fourni** → WHERE period_from appliqué
 *   - **periodTo fourni** → WHERE period_to appliqué
 *   - **periodFrom + periodTo** → les deux appliqués
 *   - **aucun period fourni** → pas de clause period
 *   - **fallback SQL** : JOIN platform_role_assignments + role_permissions
 *     + permissions, filter scope_kind = 'platform', revoked_at IS NULL
 *   - **distinct** (SELECT DISTINCT dans les deux queries)
 *
 * Dépend de :
 *   - `./resolve-permissions.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { ResolvePermissionsUseCase } from './resolve-permissions.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<TenantContext> = {}): TenantContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    ...overrides,
  };
}

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORG_ID = '11111111-1111-4111-8111-111111111111';

interface Harness {
  runner: { run: ReturnType<typeof vi.fn> };
  useCase: ResolvePermissionsUseCase;
  mockQuery: ReturnType<typeof vi.fn>;
}

function createHarness(): Harness {
  const mockQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: mockQuery })),
  };
  const useCase = new ResolvePermissionsUseCase(runner as never);
  return { runner, useCase, mockQuery };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('ResolvePermissionsUseCase', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // organizationId null
  // ──────────────────────────────────────────────────────────────────────

  describe('organizationId null', () => {
    it('retourne Set vide sans query DB', async () => {
      const result = await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: null,
      });

      expect(result.size).toBe(0);
      expect(h.runner.run).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Org permissions trouvées
  // ──────────────────────────────────────────────────────────────────────

  describe('org permissions trouvées', () => {
    it('retourne le Set org, PAS de fallback plateforme', async () => {
      h.mockQuery.mockResolvedValueOnce({
        rows: [
          { permission_code: 'organization.read' },
          { permission_code: 'accounting.read' },
        ],
      });

      const result = await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
      });

      expect(result).toEqual(new Set(['organization.read', 'accounting.read']));
      // Une seule query — pas de fallback
      expect(h.runner.run).toHaveBeenCalledTimes(1);
    });

    it('SQL contient la vue v_user_effective_permissions', async () => {
      h.mockQuery.mockResolvedValueOnce({
        rows: [{ permission_code: 'x.y' }],
      });

      await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
      });

      const [sql] = h.mockQuery.mock.calls[0];
      expect(sql).toContain('v_user_effective_permissions');
      expect(sql).toContain('SELECT DISTINCT permission_code');
      expect(sql).toContain('WHERE user_id = $1');
      expect(sql).toContain('AND organization_id = $2');
    });

    it('params : [userId, organizationId] sans période', async () => {
      h.mockQuery.mockResolvedValueOnce({
        rows: [{ permission_code: 'x.y' }],
      });

      await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
      });

      const [, params] = h.mockQuery.mock.calls[0];
      expect(params).toEqual([USER_ID, ORG_ID]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Séparation plateforme
  // ──────────────────────────────────────────────────────────────────────

  describe('séparation plateforme', () => {
    it('permissions org vides → Set vide sans fallback plateforme', async () => {
      h.mockQuery.mockResolvedValueOnce({ rows: [] });

      const result = await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
      });

      expect(result.size).toBe(0);
      expect(h.runner.run).toHaveBeenCalledTimes(1);
    });

    it('executePlatform filtre les rôles et permissions au scope platform', async () => {
      h.mockQuery.mockResolvedValueOnce({
        rows: [
          { permission_code: 'platform.manage_users' },
          { permission_code: 'platform.read_audit' },
        ],
      });

      const result = await h.useCase.executePlatform(ctx, USER_ID);
      const [sql, params] = h.mockQuery.mock.calls[0];

      expect(result).toEqual(
        new Set(['platform.manage_users', 'platform.read_audit']),
      );
      expect(sql).toContain('platform_role_assignments');
      expect(sql).toContain('role_permissions');
      expect(sql).toContain('permissions');
      expect(sql).toContain("scope_kind = 'platform'");
      expect(sql).toContain('revoked_at IS NULL');
      expect(params).toEqual([USER_ID]);
    });

    it('executePlatform conserve Set vide sans assignation active', async () => {
      h.mockQuery.mockResolvedValueOnce({ rows: [] });

      expect(await h.useCase.executePlatform(ctx, USER_ID)).toEqual(new Set());
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Période
  // ──────────────────────────────────────────────────────────────────────

  describe('période', () => {
    beforeEach(() => {
      h.mockQuery.mockResolvedValue({ rows: [{ permission_code: 'x.y' }] });
    });

    it('periodFrom fourni → WHERE period_from appliqué', async () => {
      await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
        periodFrom: '2026-01-01',
      });

      const [sql, params] = h.mockQuery.mock.calls[0];
      expect(sql).toContain('period_from <= $3::date');
      expect(params).toEqual([USER_ID, ORG_ID, '2026-01-01']);
    });

    it('periodTo fourni → WHERE period_to appliqué', async () => {
      await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
        periodTo: '2026-12-31',
      });

      const [sql, params] = h.mockQuery.mock.calls[0];
      expect(sql).toContain('period_to >= $3::date');
      expect(params).toEqual([USER_ID, ORG_ID, '2026-12-31']);
    });

    it('periodFrom + periodTo → les deux appliqués', async () => {
      await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
        periodFrom: '2026-01-01',
        periodTo: '2026-12-31',
      });

      const [sql, params] = h.mockQuery.mock.calls[0];
      expect(sql).toContain('period_from <= $3::date');
      expect(sql).toContain('period_to >= $4::date');
      expect(params).toEqual([USER_ID, ORG_ID, '2026-01-01', '2026-12-31']);
    });

    it('aucun period fourni → pas de clause period', async () => {
      await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
      });

      const [sql] = h.mockQuery.mock.calls[0];
      expect(sql).not.toContain('period_from');
      expect(sql).not.toContain('period_to');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Conversion en Set (déduplication)
  // ──────────────────────────────────────────────────────────────────────

  describe('conversion en Set', () => {
    it('dédoublonne les codes en cas de doublons SQL', async () => {
      h.mockQuery.mockResolvedValueOnce({
        rows: [
          { permission_code: 'organization.read' },
          { permission_code: 'organization.read' }, // doublon
          { permission_code: 'accounting.read' },
        ],
      });

      const result = await h.useCase.execute(ctx, {
        userId: USER_ID,
        organizationId: ORG_ID,
      });

      expect(result.size).toBe(2);
      expect(result.has('organization.read')).toBe(true);
      expect(result.has('accounting.read')).toBe(true);
    });
  });
});
