/**
 * Rôle : Tests unitaires du `RolePermissionsRepository` intégré à `roles`.
 * Les helpers SQL et la transaction sont simulés — aucune connexion DB,
 * aucun réseau.
 *
 * ⚠️ **Table de jointure PURE** — pas de `create`/`update`/`delete`
 *    unitaire, uniquement 4 méthodes bulk :
 *      - `listByRole` (SELECT par rôle)
 *      - `listByRoleIds` (SELECT bulk par tableau de rôles)
 *      - `hasPermission` (SELECT EXISTS par couple)
 *      - `setPermissions` (réconciliation transactionnelle et verrouillée)
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice : les lectures stubent les helpers `query`/`queryOne`,
 *     tandis que `setPermissions` vérifie les requêtes exécutées dans
 *     une transaction.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b)
 *     les paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **listByRole** :
 *     - happy path : SELECT WHERE role_id = $1, ORDER BY permission_code ASC
 *     - retour vide (rôle sans permission) → []
 *     - vérifie l'ORDER BY stable (contrat documenté)
 *   - **listByRoleIds** :
 *     - happy path : SELECT WHERE role_id = ANY($1::uuid[]),
 *       ORDER BY role_id, permission_code
 *     - early return sur tableau vide → pas d'appel SQL
 *     - retour vide si aucun rôle n'a de permission
 *   - **hasPermission** :
 *     - true si EXISTS retourne true
 *     - false si EXISTS retourne false
 *     - false si `queryOne` retourne `null` (défense en profondeur)
 *   - **setPermissions** :
 *     - verrouille le rôle, supprime les permissions retirées, ajoute
 *       les permissions manquantes et relit le résultat
 *     - tableau vide → DELETE toutes les permissions et retour []
 *     - retour trié alphabétiquement (contrat frontend)
 *     - vérifie que `$2` est un tableau passé à `unnest()`
 *     - vérifie l'ordre verrouillage, DELETE, INSERT puis SELECT
 *     - vérifie que l'INSERT cible `role_permissions`
 *     - vérifie le cast `::text[]` sur $2
 *   - **anti-régression** :
 *     - le repo n'expose PAS de méthode `create`/`update`/`delete`
 *       (contrat bulk-only)
 *     - le repo n'expose PAS de méthode `addPermission`/`removePermission`
 *       (contrat set-replace, pas de mutation granulaire)
 *
 * Dépend de :
 *   - `./role-permissions.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `001_reference_data` (seed — relations role_permissions)
 */

import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
  TenantQuery,
} from '../../../database/tenant-context';
import {
  RolePermissionsRepository,
  type RolePermissionsRow,
} from './role-permissions.repository';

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
const ROLE_OWNER_ID = '11111111-1111-4111-8111-111111111111';
const ROLE_ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const ROLE_CUSTOM_ID = '33333333-3333-4333-8333-333333333333';

/** Row `role_permissions` factice — 1 paire. */
function makeRow(
  overrides: Partial<RolePermissionsRow> = {},
): RolePermissionsRow {
  return {
    roleId: ROLE_OWNER_ID,
    permissionCode: 'organization.read',
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés.
 */
interface Harness {
  runner: TenantContextRunner;
  runnerRun: ReturnType<typeof vi.fn>;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  transactionQuery: ReturnType<typeof vi.fn>;
  repo: RolePermissionsRepository;
}

function createHarness(): Harness {
  const transactionQuery = vi.fn(async (_sql: string, _params?: unknown[]) => ({
    rows: [] as Array<Record<string, unknown>>,
    rowCount: 0,
  }));
  const runnerRun = vi.fn(
    async (
      _ctx: TenantContext,
      callback: (query: TenantQuery) => Promise<unknown>,
    ) =>
      callback({
        query: transactionQuery as unknown as TenantQuery['query'],
      }),
  );
  const runner = { run: runnerRun } as unknown as TenantContextRunner;
  const repo = new RolePermissionsRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return {
    runner,
    runnerRun,
    query,
    queryOne,
    execute,
    transactionQuery,
    repo,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('RolePermissionsRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // listByRole
  // ──────────────────────────────────────────────────────────────────────

  describe('listByRole', () => {
    it('SELECT par role_id = $1, ORDER BY permission_code ASC', async () => {
      const rows = [
        makeRow({ permissionCode: 'accounting.read' }),
        makeRow({ permissionCode: 'members.manage' }),
        makeRow({ permissionCode: 'organization.read' }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listByRole(ctx, ROLE_OWNER_ID);

      expect(h.query).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.query.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM role_permissions');
      expect(sql).toContain('WHERE role_id = $1');
      expect(sql).toContain('ORDER BY permission_code ASC');
      expect(sql).not.toContain('LIMIT');
      expect(params).toEqual([ROLE_OWNER_ID]);
      expect(result).toEqual(rows);
    });

    it('retour vide (rôle sans permission) → []', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listByRole(ctx, ROLE_CUSTOM_ID);
      expect(result).toEqual([]);
    });

    it('vérifie le contrat ORDER BY (frontend peut afficher sans tri)', async () => {
      h.query.mockResolvedValue([]);
      await h.repo.listByRole(ctx, ROLE_OWNER_ID);
      const [, sql] = h.query.mock.calls[0];
      // L'ORDER BY est obligatoire — c'est un contrat documenté
      expect(sql).toMatch(/ORDER BY permission_code ASC/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listByRoleIds
  // ──────────────────────────────────────────────────────────────────────

  describe('listByRoleIds', () => {
    it('early return : tableau vide → pas d’appel SQL', async () => {
      const result = await h.repo.listByRoleIds(ctx, []);

      expect(result).toEqual([]);
      expect(h.query).not.toHaveBeenCalled();
      expect(h.queryOne).not.toHaveBeenCalled();
      expect(h.execute).not.toHaveBeenCalled();
    });

    it('SELECT WHERE role_id = ANY($1::uuid[]), ORDER BY role_id, permission_code', async () => {
      const rows = [
        makeRow({
          roleId: ROLE_ADMIN_ID,
          permissionCode: 'organization.read',
        }),
        makeRow({
          roleId: ROLE_OWNER_ID,
          permissionCode: 'accounting.read',
        }),
        makeRow({
          roleId: ROLE_OWNER_ID,
          permissionCode: 'members.manage',
        }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listByRoleIds(ctx, [
        ROLE_OWNER_ID,
        ROLE_ADMIN_ID,
      ]);

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('FROM role_permissions');
      expect(sql).toContain('WHERE role_id = ANY($1::uuid[])');
      expect(sql).toContain('ORDER BY role_id ASC, permission_code ASC');
      expect(params).toEqual([[ROLE_OWNER_ID, ROLE_ADMIN_ID]]);
      expect(result).toEqual(rows);
    });

    it('1 seul rôle : passe quand même par un tableau (contrat uniforme)', async () => {
      h.query.mockResolvedValue([]);
      await h.repo.listByRoleIds(ctx, [ROLE_OWNER_ID]);
      const [, , params] = h.query.mock.calls[0];
      // Le paramètre est TOUJOURS un tableau (jamais un scalaire)
      expect(params).toEqual([[ROLE_OWNER_ID]]);
    });

    it('retour vide si aucun rôle n’a de permission', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listByRoleIds(ctx, [
        ROLE_OWNER_ID,
        ROLE_ADMIN_ID,
      ]);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // hasPermission
  // ──────────────────────────────────────────────────────────────────────

  describe('hasPermission', () => {
    it('EXISTS retourne true → return true', async () => {
      h.queryOne.mockResolvedValue({ exists: true });

      const result = await h.repo.hasPermission(
        ctx,
        ROLE_OWNER_ID,
        'organization.read',
      );

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SELECT EXISTS(');
      expect(sql).toContain('FROM role_permissions');
      expect(sql).toContain('WHERE role_id = $1');
      expect(sql).toContain('AND permission_code = $2');
      expect(params).toEqual([ROLE_OWNER_ID, 'organization.read']);
      expect(result).toBe(true);
    });

    it('EXISTS retourne false → return false', async () => {
      h.queryOne.mockResolvedValue({ exists: false });

      const result = await h.repo.hasPermission(
        ctx,
        ROLE_CUSTOM_ID,
        'platform.manage_users',
      );

      expect(result).toBe(false);
    });

    it('queryOne retourne null (défense en profondeur) → false', async () => {
      // Cas théorique : `SELECT EXISTS(...)` retourne TOUJOURS 1 ligne
      // (true ou false). Mais si un bug/crash renvoyait null, on
      // considère par défaut « pas la permission » (fail-closed).
      h.queryOne.mockResolvedValue(null);

      const result = await h.repo.hasPermission(
        ctx,
        ROLE_OWNER_ID,
        'organization.read',
      );

      expect(result).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // setPermissions
  // ──────────────────────────────────────────────────────────────────────

  describe('setPermissions', () => {
    it('verrouille le rôle et réconcilie ses permissions dans une transaction', async () => {
      const returned = [
        { permissionCode: 'accounting.read' },
        { permissionCode: 'members.manage' },
        { permissionCode: 'organization.read' },
      ];
      h.transactionQuery.mockImplementation(async (sql: string) => ({
        rows: sql.includes('SELECT permission_code AS') ? returned : [],
        rowCount: 0,
      }));

      const result = await h.repo.setPermissions(ctx, ROLE_OWNER_ID, [
        'organization.read',
        'members.manage',
        'accounting.read',
      ]);

      expect(h.runnerRun).toHaveBeenCalledTimes(1);
      expect(h.runnerRun).toHaveBeenCalledWith(ctx, expect.any(Function));
      expect(h.transactionQuery).toHaveBeenCalledTimes(4);
      const [lockSql, lockParams] = h.transactionQuery.mock.calls[0];
      const [deleteSql, deleteParams] = h.transactionQuery.mock.calls[1];
      const [insertSql, insertParams] = h.transactionQuery.mock.calls[2];
      const [selectSql, selectParams] = h.transactionQuery.mock.calls[3];
      expect(lockSql).toContain(
        'SELECT id FROM roles WHERE id = $1 FOR UPDATE',
      );
      expect(deleteSql).toContain('DELETE FROM role_permissions');
      expect(deleteSql).toContain('permission_code <> ALL($2::text[])');
      expect(insertSql).toContain(
        'INSERT INTO role_permissions (role_id, permission_code)',
      );
      expect(insertSql).toContain('SELECT DISTINCT unnest($2::text[])');
      expect(insertSql).toContain(
        'ON CONFLICT (role_id, permission_code) DO NOTHING',
      );
      expect(selectSql).toContain('SELECT permission_code AS "permissionCode"');
      expect(lockParams).toEqual([ROLE_OWNER_ID]);
      expect(deleteParams).toEqual([
        ROLE_OWNER_ID,
        ['organization.read', 'members.manage', 'accounting.read'],
      ]);
      expect(insertParams).toEqual([
        ROLE_OWNER_ID,
        ['organization.read', 'members.manage', 'accounting.read'],
      ]);
      expect(selectParams).toEqual([ROLE_OWNER_ID]);

      // Le retour est trié alphabétiquement
      expect(result).toEqual([
        'accounting.read',
        'members.manage',
        'organization.read',
      ]);
    });

    it('tableau vide → supprime toutes les permissions et retourne l’état vide', async () => {
      h.transactionQuery.mockResolvedValue({ rows: [], rowCount: 0 });

      const result = await h.repo.setPermissions(ctx, ROLE_CUSTOM_ID, []);

      expect(h.transactionQuery).toHaveBeenCalledTimes(4);
      expect(h.transactionQuery.mock.calls[1][0]).toContain(
        'DELETE FROM role_permissions',
      );
      expect(h.transactionQuery.mock.calls[1][0]).toContain(
        'permission_code <> ALL($2::text[])',
      );
      expect(h.transactionQuery.mock.calls[1][1]).toEqual([ROLE_CUSTOM_ID, []]);
      expect(h.transactionQuery.mock.calls[2][0]).toContain(
        'INSERT INTO role_permissions',
      );
      expect(h.transactionQuery.mock.calls[2][1]).toEqual([ROLE_CUSTOM_ID, []]);
      expect(h.transactionQuery.mock.calls[3][0]).toContain(
        'SELECT permission_code',
      );
      expect(result).toEqual([]);
    });

    it('signale un conflit si le set lu ne correspond pas au set demandé', async () => {
      h.transactionQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      h.transactionQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      h.transactionQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      h.transactionQuery.mockResolvedValueOnce({
        rows: [{ permissionCode: 'accounting.read' }],
        rowCount: 1,
      });

      await expect(
        h.repo.setPermissions(ctx, ROLE_OWNER_ID, ['members.manage']),
      ).rejects.toThrow(ConflictException);
    });

    it('retourne le set lu dans l’ordre défini par la requête', async () => {
      h.transactionQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      h.transactionQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      h.transactionQuery.mockResolvedValueOnce({ rows: [], rowCount: 3 });
      h.transactionQuery.mockResolvedValueOnce({
        rows: [
          { permissionCode: 'accounting.read' },
          { permissionCode: 'members.manage' },
          { permissionCode: 'payroll.write' },
        ],
        rowCount: 3,
      });

      const result = await h.repo.setPermissions(ctx, ROLE_OWNER_ID, [
        'payroll.write',
        'accounting.read',
        'members.manage',
      ]);

      expect(h.transactionQuery.mock.calls[3][0]).toContain(
        'ORDER BY permission_code ASC',
      );
      expect(result).toEqual([
        'accounting.read',
        'members.manage',
        'payroll.write',
      ]);
    });

    it('`$2` est un tableau passé à `unnest()` (jamais un scalaire)', async () => {
      h.transactionQuery
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
        .mockResolvedValueOnce({
          rows: [{ permissionCode: 'organization.read' }],
          rowCount: 1,
        });

      await h.repo.setPermissions(ctx, ROLE_OWNER_ID, ['organization.read']);

      const [sql, params] = h.transactionQuery.mock.calls[2];
      expect(sql).toContain('unnest($2::text[])');
      // Le paramètre est un tableau, même avec 1 seul code
      expect(Array.isArray(params[1])).toBe(true);
      expect(params[1]).toEqual(['organization.read']);
    });

    it('exécute les étapes dans l’ordre requis par la transaction', async () => {
      h.transactionQuery
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
        .mockResolvedValueOnce({
          rows: [{ permissionCode: 'organization.read' }],
          rowCount: 1,
        });
      await h.repo.setPermissions(ctx, ROLE_OWNER_ID, ['organization.read']);

      expect(h.transactionQuery.mock.calls.map(([sql]) => sql)).toEqual([
        'SELECT id FROM roles WHERE id = $1 FOR UPDATE',
        expect.stringContaining('DELETE FROM role_permissions'),
        expect.stringContaining('INSERT INTO role_permissions'),
        expect.stringContaining('SELECT permission_code AS "permissionCode"'),
      ]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — contrat bulk-only
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — contrat bulk-only', () => {
    it('le repo n’expose PAS de méthode create()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).create,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode update()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).update,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode delete()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode addPermission()', () => {
      // Le contrat est set-replace, PAS mutation granulaire.
      // Ajouter `addPermission(roleId, code)` casserait l'idempotence
      // et créerait une race condition possible avec un removePermission.
      expect(
        (h.repo as unknown as Record<string, unknown>).addPermission,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode removePermission()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).removePermission,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode upsert()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).upsert,
      ).toBeUndefined();
    });

    it('les 4 méthodes exposées sont listByRole, listByRoleIds, hasPermission, setPermissions', () => {
      expect(typeof h.repo.listByRole).toBe('function');
      expect(typeof h.repo.listByRoleIds).toBe('function');
      expect(typeof h.repo.hasPermission).toBe('function');
      expect(typeof h.repo.setPermissions).toBe('function');
    });
  });
});
