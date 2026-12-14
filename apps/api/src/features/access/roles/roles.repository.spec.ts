/**
 * Rôle : Tests unitaires du `RolesRepository`. Les méthodes héritées
 * de `SqlRepository` (`query`, `queryOne`, `execute`) sont espionnées
 * via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Particularité `roles`** : `organization_id` nullable. Deux
 *    modes de lookup par `code` :
 *      - sans orgId → rôle **système** (`WHERE organization_id IS NULL`)
 *      - avec orgId → rôle **custom** (`WHERE organization_id = $2`)
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur est construit en test via `encodeCursor` (fonction
 *     réelle importée) pour garantir le round-trip.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b)
 *     les paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** : happy, not found
 *   - **findByCode** :
 *     - sans orgId (null) : WHERE organization_id IS NULL
 *     - avec orgId (UUID) : WHERE organization_id = $2
 *     - not found
 *     - anti-régression : `org_owner` ne matche PAS avec un orgId fourni
 *   - **list** :
 *     - sans filtre : ORDER BY created_at DESC, id DESC
 *     - filtre scopeKind : WHERE scope_kind = $1::role_scope_kind
 *     - filtre organizationId
 *     - filtre isSystem (true et false)
 *     - recherche q (ILIKE sur code + label, escape)
 *     - curseur keyset (created_at, id)
 *     - filtres combinés + curseur
 *     - pagination : rows > limit → nextCursor encodé
 *     - dernière page → nextCursor = null
 *   - **listSystem** :
 *     - WHERE is_system = TRUE, ORDER BY code ASC, pas de LIMIT
 *     - retourne les 9 rôles seedés
 *   - **listCustom** :
 *     - WHERE organization_id = $1 AND is_system = FALSE
 *     - ORDER BY code ASC, pas de LIMIT
 *   - **create** :
 *     - happy path custom (isSystem=false + orgId) : INSERT 5 params
 *     - happy path système (isSystem=true + orgId=null) : INSERT 5 params
 *     - vérifie le cast `::role_scope_kind` sur $3
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch label : SET label = $1, WHERE id = $2
 *     - body vide → pas d'UPDATE, appelle findById
 *     - retour null si introuvable
 *     - anti-régression : `code`, `scope_kind`, `organization_id`,
 *       `is_system` JAMAIS dans les SET
 *   - **delete** :
 *     - happy : DELETE WHERE id = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *   - **anti-régression — seed** :
 *     - les 9 codes seedés sont présents
 *     - tous respectent `ROLE_CODE_REGEX`
 *     - 6 org-scoped + 3 platform-scoped
 *
 * Dépend de :
 *   - `./roles.repository.ts`
 *   - `apps/api/src/common/pagination/cursor.ts` (`encodeCursor`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `001_reference_data` (seed — 9 rôles)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCursor } from '../../../common/pagination/cursor';
import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import { RolesRepository, type RolesRow } from './roles.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant minimal — pas utilisé par les policies de test. */
function makeCtx(): TenantContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
  };
}

/** UUIDs valides pour les tests. */
const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const ROLE_SYSTEM_ID = '33333333-3333-4333-8333-333333333333';
const ROLE_CUSTOM_ID = '44444444-4444-4444-8444-444444444444';

/** Row `roles` factice — rôle système `org_owner` par défaut. */
function makeRoleRow(overrides: Partial<RolesRow> = {}): RolesRow {
  return {
    id: ROLE_SYSTEM_ID,
    code: 'org_owner',
    label: 'Propriétaire / représentant',
    scopeKind: 'organization',
    organizationId: null,
    isSystem: true,
    createdAt: new Date('2026-01-01T08:00:00Z'),
    ...overrides,
  };
}

/** Row `roles` factice — rôle custom pour ORG_A. */
function makeCustomRoleRow(overrides: Partial<RolesRow> = {}): RolesRow {
  return makeRoleRow({
    id: ROLE_CUSTOM_ID,
    code: 'custom_billing_viewer',
    label: 'Lecteur des factures',
    scopeKind: 'organization',
    organizationId: ORG_A,
    isSystem: false,
    createdAt: new Date('2026-02-15T10:30:00Z'),
    ...overrides,
  });
}

/**
 * Les **9 codes** des rôles système seedés par `001_reference_data.sql`.
 * Toute divergence entre cette liste et la seed casse la prod
 * silencieusement (`CreateOrganizationUseCase` lève 500 si `org_owner`
 * n'existe pas).
 */
const SEED_SYSTEM_ROLE_CODES = [
  'org_owner',
  'org_admin',
  'accountant',
  'preparer',
  'approver',
  'viewer',
  'platform_admin',
  'rules_validator',
  'support_agent',
] as const;

/**
 * Harness : `SqlRepository` helpers espionnés.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryAsSystem: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: RolesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new RolesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryAsSystem = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryAsSystem: typeof queryAsSystem }).queryAsSystem =
    queryAsSystem;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryAsSystem, queryOne, execute, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('RolesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('SELECT par id = $1, retourne la row', async () => {
      const row = makeRoleRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, ROLE_SYSTEM_ID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM roles');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([ROLE_SYSTEM_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode — 2 modes (système / custom)
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('sans orgId → WHERE organization_id IS NULL (rôle système)', async () => {
      const row = makeRoleRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'org_owner');

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('WHERE code = $1');
      expect(sql).toContain('AND organization_id IS NULL');
      expect(params).toEqual(['org_owner']);
      expect(result).toEqual(row);
    });

    it('orgId=null explicite → même comportement que non fourni', async () => {
      h.queryOne.mockResolvedValue(makeRoleRow());

      await h.repo.findByCode(ctx, 'org_owner', null);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND organization_id IS NULL');
      expect(params).toEqual(['org_owner']);
    });

    it('avec orgId (UUID) → WHERE organization_id = $2 (rôle custom)', async () => {
      const row = makeCustomRoleRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(
        ctx,
        'custom_billing_viewer',
        ORG_A,
      );

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('WHERE code = $1');
      expect(sql).toContain('AND organization_id = $2');
      expect(params).toEqual(['custom_billing_viewer', ORG_A]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'unknown_role');
      expect(result).toBeNull();
    });

    it('anti-régression : `org_owner` avec orgId fourni ne matche PAS', async () => {
      // `org_owner` existe uniquement en système (orgId = NULL). Un
      // lookup avec orgId cherche un rôle custom `org_owner` pour ORG_A
      // — qui n'existe pas (la collision d'index `roles_code_key`
      // l'interdit à l'INSERT).
      h.queryOne.mockResolvedValue(null);

      const result = await h.repo.findByCode(ctx, 'org_owner', ORG_A);

      expect(result).toBeNull();
      // Le SQL cherche bien un custom (orgId = $2) — la query DB
      // retourne null naturellement.
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('organization_id = $2');
      expect(sql).not.toContain('organization_id IS NULL');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — paginé keyset (created_at DESC, id DESC)
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY created_at DESC, id DESC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre scopeKind : WHERE scope_kind = $1::role_scope_kind', async () => {
      await h.repo.list(ctx, { limit: 50, scopeKind: 'platform' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('scope_kind = $1::role_scope_kind');
      expect(params).toEqual(['platform', 51]);
    });

    it('filtre organizationId', async () => {
      await h.repo.list(ctx, { limit: 50, organizationId: ORG_A });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('organization_id = $1');
      expect(params).toEqual([ORG_A, 51]);
    });

    it('filtre isSystem=true', async () => {
      await h.repo.list(ctx, { limit: 50, isSystem: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_system = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtre isSystem=false', async () => {
      await h.repo.list(ctx, { limit: 50, isSystem: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_system = $1');
      expect(params).toEqual([false, 51]);
    });

    it('recherche q : ILIKE sur code + label avec escape', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'admin_%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`code ILIKE $1 ESCAPE '\\'`);
      expect(sql).toContain(`label ILIKE $1 ESCAPE '\\'`);
      expect(params[0]).toBe('%admin\\_\\%%');
    });

    it('curseur keyset : WHERE (created_at, id) < (cursor)', async () => {
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        id: ROLE_SYSTEM_ID,
      });

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(/created_at/);
      expect(sql).toMatch(/id/);
      expect(params[params.length - 1]).toBe(51); // limit en dernier
      expect(params).toContain(ROLE_SYSTEM_ID);
    });

    it('filtre + curseur combinés', async () => {
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        id: ROLE_SYSTEM_ID,
      });

      await h.repo.list(ctx, {
        limit: 50,
        scopeKind: 'organization',
        isSystem: false,
        cursor,
      });

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('scope_kind = $1::role_scope_kind');
      expect(sql).toContain('is_system = $2');
      expect(sql).toMatch(/created_at/);
    });

    it('pagination : rows > limit → nextCursor encodé base64url', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRoleRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          createdAt: new Date(
            `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
          ),
        }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 50,
      });

      expect(pageRows).toHaveLength(50);
      expect(nextCursor).not.toBeNull();
      const decoded = JSON.parse(
        Buffer.from(nextCursor!, 'base64url').toString('utf-8'),
      );
      const last = pageRows[49];
      expect(decoded.id).toBe(last.id);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([makeRoleRow(), makeCustomRoleRow()]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });
      expect(rows).toHaveLength(2);
      expect(nextCursor).toBeNull();
    });

    it('page vide : nextCursor = null', async () => {
      h.query.mockResolvedValue([]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });
      expect(rows).toEqual([]);
      expect(nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listForPlatform
  // ──────────────────────────────────────────────────────────────────────

  describe('listForPlatform', () => {
    it('force les filtres organisationnels et utilise le contexte tenant', async () => {
      const row = makeCustomRoleRow();
      h.query.mockResolvedValue([row]);

      const result = await h.repo.listForPlatform(ctx, ORG_A, {
        limit: 2,
        scopeKind: 'platform',
        organizationId: ORG_B,
        isSystem: true,
        q: 'billing',
      });

      expect(h.queryAsSystem).not.toHaveBeenCalled();
      expect(h.query).toHaveBeenCalledTimes(1);
      const [calledContext, sql, params] = h.query.mock.calls[0];
      expect(calledContext).toBe(ctx);
      expect(sql).toContain('scope_kind = $1::role_scope_kind');
      expect(sql).toContain('organization_id = $2');
      expect(sql).toContain('is_system = $3');
      expect(params).toEqual(['organization', ORG_A, false, '%billing%', 3]);
      expect(result).toEqual({ rows: [row], nextCursor: null });
    });
  });

  // listSystem
  // ──────────────────────────────────────────────────────────────────────

  describe('listSystem', () => {
    it('WHERE is_system = TRUE, ORDER BY code ASC, pas de LIMIT', async () => {
      const rows = [makeRoleRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listSystem(ctx);

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_system = TRUE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(sql).not.toContain('LIMIT');
      expect(params).toEqual([]);
      expect(result).toEqual(rows);
    });

    it('retourne les 9 rôles système seedés', async () => {
      const seedRows = SEED_SYSTEM_ROLE_CODES.map((code, i) =>
        makeRoleRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          code,
          scopeKind:
            code.startsWith('platform_') ||
            code === 'rules_validator' ||
            code === 'support_agent'
              ? 'platform'
              : 'organization',
        }),
      );
      h.query.mockResolvedValue(seedRows);

      const result = await h.repo.listSystem(ctx);

      expect(result).toHaveLength(9);
      expect(result.map((r) => r.code).sort()).toEqual(
        [...SEED_SYSTEM_ROLE_CODES].sort(),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listCustom
  // ──────────────────────────────────────────────────────────────────────

  describe('listCustom', () => {
    it('WHERE organization_id = $1 AND is_system = FALSE, ORDER BY code ASC', async () => {
      const rows = [makeCustomRoleRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listCustom(ctx, ORG_A);

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE organization_id = $1');
      expect(sql).toContain('AND is_system = FALSE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(sql).not.toContain('LIMIT');
      expect(params).toEqual([ORG_A]);
      expect(result).toEqual(rows);
    });

    it('retourne [] si l’org n’a aucun rôle custom', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listCustom(ctx, ORG_B);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path custom : INSERT 5 params, cast ::role_scope_kind', async () => {
      const row = makeCustomRoleRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        code: 'custom_billing_viewer',
        label: 'Lecteur des factures',
        scopeKind: 'organization',
        organizationId: ORG_A,
        isSystem: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO roles');
      expect(sql).toContain('$3::role_scope_kind');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'custom_billing_viewer',
        'Lecteur des factures',
        'organization',
        ORG_A,
        false,
      ]);
      expect(result).toEqual(row);
    });

    it('happy path système : isSystem=true, organizationId=null', async () => {
      const row = makeRoleRow({
        code: 'new_builtin',
        label: 'Nouveau builtin',
        scopeKind: 'organization',
        organizationId: null,
        isSystem: true,
      });
      h.queryOne.mockResolvedValue(row);

      await h.repo.create(ctx, {
        code: 'new_builtin',
        label: 'Nouveau builtin',
        scopeKind: 'organization',
        organizationId: null,
        isSystem: true,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBeNull(); // organizationId
      expect(params[4]).toBe(true); // isSystem
    });

    it('système plateforme : scopeKind=platform, isSystem=true, orgId=null', async () => {
      h.queryOne.mockResolvedValue(
        makeRoleRow({ scopeKind: 'platform', isSystem: true }),
      );

      await h.repo.create(ctx, {
        code: 'new_platform_role',
        label: 'Nouveau rôle plateforme',
        scopeKind: 'platform',
        organizationId: null,
        isSystem: true,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[2]).toBe('platform');
      expect(params[3]).toBeNull();
    });

    it('organizationId undefined → null en base', async () => {
      h.queryOne.mockResolvedValue(makeRoleRow());

      await h.repo.create(ctx, {
        code: 'new_builtin',
        label: 'Test',
        scopeKind: 'organization',
        isSystem: true,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBeNull();
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          code: 'test',
          label: 'Test',
          scopeKind: 'organization',
          organizationId: ORG_A,
          isSystem: false,
        }),
      ).rejects.toThrow('roles: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch label : SET label = $1, WHERE id = $2', async () => {
      const row = makeRoleRow({ label: 'Nouveau label' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, ROLE_SYSTEM_ID, {
        label: 'Nouveau label',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE roles');
      expect(sql).toContain('SET label = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['Nouveau label', ROLE_SYSTEM_ID]);
      expect(result).toEqual(row);
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      const row = makeRoleRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, ROLE_SYSTEM_ID, {});

      // queryOne appelé une seule fois — le findById interne
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM roles');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('retourne null si le rôle est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'unknown-uuid', {
        label: 'Test',
      });
      expect(result).toBeNull();
    });

    it('anti-régression : `code`, `scope_kind`, `organization_id`, `is_system` JAMAIS dans les SET', async () => {
      h.queryOne.mockResolvedValue(makeRoleRow());

      await h.repo.update(ctx, ROLE_SYSTEM_ID, { label: 'Test' });

      const [, sql] = h.queryOne.mock.calls[0];
      // Aucun SET ne doit contenir les champs immuables
      expect(sql).not.toMatch(/SET[^W]*\bcode\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bscope_kind\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\borganization_id\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bis_system\s*=/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE id = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, ROLE_CUSTOM_ID);

      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM roles');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([ROLE_CUSTOM_ID]);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'unknown-uuid');
      expect(result).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — 9 rôles système de la seed
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — 9 rôles système de la seed', () => {
    it('exactement 9 codes (6 organization + 3 platform)', () => {
      const orgCodes = SEED_SYSTEM_ROLE_CODES.filter(
        (c) =>
          c === 'org_owner' ||
          c === 'org_admin' ||
          c === 'accountant' ||
          c === 'preparer' ||
          c === 'approver' ||
          c === 'viewer',
      );
      const platformCodes = SEED_SYSTEM_ROLE_CODES.filter(
        (c) =>
          c === 'platform_admin' ||
          c === 'rules_validator' ||
          c === 'support_agent',
      );

      expect(SEED_SYSTEM_ROLE_CODES).toHaveLength(9);
      expect(orgCodes).toHaveLength(6);
      expect(platformCodes).toHaveLength(3);
    });

    it('chaque code respecte `ROLE_CODE_REGEX` (`^[a-z_]+$`)', () => {
      const ROLE_CODE_REGEX = /^[a-z_]+$/;
      for (const code of SEED_SYSTEM_ROLE_CODES) {
        expect(code).toMatch(ROLE_CODE_REGEX);
      }
    });

    it('aucun doublon dans la liste', () => {
      const unique = new Set(SEED_SYSTEM_ROLE_CODES);
      expect(unique.size).toBe(SEED_SYSTEM_ROLE_CODES.length);
    });
  });
});
