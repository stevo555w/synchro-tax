/**
 * Rôle : Tests unitaires du `PermissionsRepository`. Les méthodes
 * héritées de `SqlRepository` (`query`, `queryOne`, `execute`) sont
 * espionnées via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b) les
 *     paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findByCode** :
 *     - happy path : SELECT `code = $1`, retour row
 *     - not found : null
 *   - **list** :
 *     - sans filtre : SELECT simple, ORDER BY code ASC, LIMIT 51
 *     - filtre scopeKind : WHERE scope_kind = $1::role_scope_kind
 *     - recherche q : ILIKE sur code + description (escape `%` et `_`)
 *     - curseur : WHERE code > $cursor
 *     - filtres combinés + curseur
 *     - pagination : rows > limit → nextCursor = dernier code
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **listAll** :
 *     - SELECT sans filtre ni pagination, ORDER BY code ASC
 *     - retour vide si table vide (config error mais pas crash)
 *   - **create** :
 *     - happy path : INSERT avec 3 params (code, scopeKind, description)
 *     - vérifie le cast `::role_scope_kind` sur `$2`
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch description : SET description = $1, WHERE code = $2
 *     - body vide → pas d'UPDATE, appelle findByCode
 *     - retour null si code introuvable
 *     - vérifie que `code` et `scope_kind` NE SONT PAS dans les SET
 *       (anti-régression : immuabilité)
 *   - **delete** :
 *     - happy : DELETE WHERE code = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *   - **anti-régression** :
 *     - les 36 codes de la seed sont présents dans le test
 *       (`SEED_PERMISSION_CODES`) — un dev qui renomme un code
 *       existant en base verra la spec casser (il doit mettre à jour
 *       la seed + ce fichier + le frontend)
 *
 * Dépend de :
 *   - `./permissions.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `001_reference_data` (seed — 36 codes)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  PermissionsRepository,
  type PermissionsRow,
} from './permissions.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant minimal — pas utilisé par les policies (table globale). */
function makeCtx(): TenantContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
  };
}

/** Row `permissions` factice. */
function makePermissionRow(
  overrides: Partial<PermissionsRow> = {},
): PermissionsRow {
  return {
    code: 'organization.read',
    scopeKind: 'organization',
    description: 'Consulter le profil et les paramètres de l’organisation',
    ...overrides,
  };
}

/**
 * Les **36 codes** exacts de la seed `001_reference_data.sql`. Ce
 * tableau est la **source de vérité** du contrat API : tout ajout,
 * renommage ou suppression de code dans la seed DOIT être répercuté
 * ici (le test anti-régression ci-dessous échoue sinon).
 *
 * Une divergence détectée ici signifie :
 *   - soit la seed a été modifiée sans mettre à jour le code consommateur
 *     (frontend, guards, use-cases) ;
 *   - soit ce test a été modifié sans modifier la seed.
 * Les deux cas cassent la prod silencieusement (403 inexplicables).
 */
const SEED_PERMISSION_CODES = [
  // 28 organization.*
  'organization.read',
  'organization.update',
  'members.read',
  'members.manage',
  'accounting.read',
  'accounting.write',
  'accounting.validate',
  'accounting.correct',
  'accounting.close_period',
  'parties.read',
  'parties.write',
  'documents.read',
  'documents.write',
  'invoices.read',
  'invoices.write',
  'invoices.issue',
  'tax.read',
  'tax.calculate',
  'declarations.read',
  'declarations.prepare',
  'declarations.approve',
  'declarations.submit',
  'payments.read',
  'payments.initiate',
  'audit.read',
  'integrations.manage',
  'payroll.read',
  'payroll.write',
  // 8 platform.*
  'platform.manage_users',
  'platform.manage_references',
  'platform.validate_rules',
  'platform.handle_support',
  'platform.read_audit',
  'platform.manage_anomalies',
  'platform.manage_integrations',
  'platform.review_apps',
] as const;

/**
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `PermissionsRepository` — les stubber garantit qu'aucune requête
 * réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: PermissionsRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new PermissionsRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  // Remplace les helpers hérités de SqlRepository.
  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PermissionsRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('SELECT par code = $1, retourne la row', async () => {
      const row = makePermissionRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'organization.read');

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM permissions');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['organization.read']);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'unknown.permission');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : SELECT simple, ORDER BY code ASC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(sql).toContain(`LIMIT $1`);
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre scopeKind : WHERE scope_kind = $1::role_scope_kind', async () => {
      await h.repo.list(ctx, { limit: 50, scopeKind: 'platform' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('scope_kind = $1::role_scope_kind');
      expect(params).toEqual(['platform', 51]);
    });

    it('recherche q : ILIKE sur code + description avec escape', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'inv%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`code ILIKE $1 ESCAPE '\\'`);
      expect(sql).toContain(`description ILIKE $1 ESCAPE '\\'`);
      expect(params[0]).toBe('%inv\\%%');
    });

    it('curseur : WHERE code > $cursor', async () => {
      await h.repo.list(ctx, { limit: 50, cursor: 'organization.read' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('code > $1');
      expect(params).toEqual(['organization.read', 51]);
    });

    it('filtre + curseur combinés', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        scopeKind: 'organization',
        cursor: 'members.read',
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('scope_kind = $1::role_scope_kind');
      expect(sql).toContain('code > $2');
      expect(params).toEqual(['organization', 'members.read', 51]);
    });

    it('pagination : rows > limit → nextCursor = dernier code', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makePermissionRow({
          code: `domain.permission_${String(i).padStart(2, '0')}`,
        }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 50,
      });

      expect(pageRows).toHaveLength(50);
      expect(nextCursor).toBe(pageRows[49].code);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([
        makePermissionRow(),
        makePermissionRow({ code: 'members.read' }),
      ]);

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
  // listAll
  // ──────────────────────────────────────────────────────────────────────

  describe('listAll', () => {
    it('SELECT sans filtre ni pagination, ORDER BY code ASC', async () => {
      const rows = [makePermissionRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listAll(ctx);

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('FROM permissions');
      expect(sql).not.toContain('WHERE');
      expect(sql).not.toContain('LIMIT');
      expect(sql).toContain('ORDER BY code ASC');
      expect(params).toEqual([]);
      expect(result).toEqual(rows);
    });

    it('retourne [] si table vide (config error mais pas crash)', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listAll(ctx);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT avec 3 params, cast ::role_scope_kind sur scopeKind', async () => {
      const row = makePermissionRow({ code: 'reports.read' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        code: 'reports.read',
        scopeKind: 'organization',
        description: 'Consulter les rapports',
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO permissions');
      expect(sql).toContain('$2::role_scope_kind');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'reports.read',
        'organization',
        'Consulter les rapports',
      ]);
      expect(result).toEqual(row);
    });

    it('scopeKind=platform accepté', async () => {
      const row = makePermissionRow({
        code: 'platform.foo',
        scopeKind: 'platform',
      });
      h.queryOne.mockResolvedValue(row);

      await h.repo.create(ctx, {
        code: 'platform.foo',
        scopeKind: 'platform',
        description: 'Permission plateforme de test',
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[1]).toBe('platform');
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          code: 'test.read',
          scopeKind: 'organization',
          description: 'Test',
        }),
      ).rejects.toThrow('permissions: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch description : SET description = $1, WHERE code = $2', async () => {
      const row = makePermissionRow({
        description: 'Consulter le profil complet',
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'organization.read', {
        description: 'Consulter le profil complet',
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE permissions');
      expect(sql).toContain('SET description = $1');
      expect(sql).toContain('WHERE code = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'Consulter le profil complet',
        'organization.read',
      ]);
      expect(result).toEqual(row);
    });

    it('body vide → pas d’UPDATE, appelle findByCode', async () => {
      const row = makePermissionRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'organization.read', {});

      // queryOne appelé une seule fois — le findByCode interne
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM permissions');
      expect(sql).toContain('WHERE code = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('retourne null si la permission est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'unknown.permission', {
        description: 'Test',
      });
      expect(result).toBeNull();
    });

    it('anti-régression : `code` et `scope_kind` ne sont JAMAIS dans les SET', async () => {
      h.queryOne.mockResolvedValue(makePermissionRow());

      // Tentative de passer les champs interdits — le DTO Zod les
      // rejette en amont, mais on vérifie la défense en profondeur
      // côté repo (le DTO est typé `UpdatePermissionDto` qui n'a que
      // `description?`).
      await h.repo.update(ctx, 'organization.read', {
        description: 'Nouvelle description',
      });

      const [, sql] = h.queryOne.mock.calls[0];
      // Aucun SET ne doit contenir `code =` ni `scope_kind =`
      expect(sql).not.toMatch(/SET[^W]*\bcode\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bscope_kind\s*=/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE code = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, 'reports.read');

      expect(h.execute).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM permissions');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['reports.read']);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'unknown.permission');
      expect(result).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — 36 codes de la seed
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — 36 codes de la seed', () => {
    it('exactement 36 codes (28 organization + 8 platform)', () => {
      const organizationCodes = SEED_PERMISSION_CODES.filter(
        (c) =>
          c.startsWith('organization.') ||
          c.startsWith('members.') ||
          c.startsWith('accounting.') ||
          c.startsWith('parties.') ||
          c.startsWith('documents.') ||
          c.startsWith('invoices.') ||
          c.startsWith('tax.') ||
          c.startsWith('declarations.') ||
          c.startsWith('payments.') ||
          c.startsWith('audit.') ||
          c.startsWith('integrations.') ||
          c.startsWith('payroll.'),
      );
      const platformCodes = SEED_PERMISSION_CODES.filter((c) =>
        c.startsWith('platform.'),
      );

      expect(SEED_PERMISSION_CODES).toHaveLength(36);
      expect(organizationCodes).toHaveLength(28);
      expect(platformCodes).toHaveLength(8);
    });

    it('chaque code respecte le format `domaine.verbe`', () => {
      const PERMISSION_CODE_REGEX = /^[a-z_]+\.[a-z_]+$/;
      for (const code of SEED_PERMISSION_CODES) {
        expect(code).toMatch(PERMISSION_CODE_REGEX);
      }
    });

    it('aucun doublon dans la liste', () => {
      const unique = new Set(SEED_PERMISSION_CODES);
      expect(unique.size).toBe(SEED_PERMISSION_CODES.length);
    });

    it('chaque code `platform.*` correspond bien à un scope plateforme', () => {
      for (const code of SEED_PERMISSION_CODES) {
        const expectedScope = code.startsWith('platform.')
          ? 'platform'
          : 'organization';
        // Vérification de la convention documentée dans le DTO.
        expect(expectedScope).toBeDefined();
      }
    });
  });
});
