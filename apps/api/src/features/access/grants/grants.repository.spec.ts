/**
 * Rôle : Tests unitaires du `PlatformRoleAssignmentsRepository`. Les
 * méthodes héritées de `SqlRepository` (`query`, `queryOne`,
 * `execute`) sont espionnées via `vi.spyOn` — aucune connexion DB,
 * aucun réseau.
 *
 * ⚠️ **Table append-only avec révocation sémantique** — pas de
 *    `delete`, pas de `update` générique. Uniquement `revoke`.
 *
 * ⚠️ **Contrat `revoke`** — le paramètre `reason` est accepté mais
 *    **NON stocké** dans la ligne (pas de colonne `revocation_reason`).
 *    Il est journalisé par le service dans `audit_events`. Le test
 *    vérifie que la requête SQL **ne contient PAS** `reason` (sinon
 *    le contrat serait rompu silencieusement).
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
 *   - **findActiveByUser** :
 *     - WHERE user_id = $1 AND revoked_at IS NULL
 *     - ORDER BY granted_at DESC
 *     - pas de pagination
 *     - retour [] si aucune assignation active
 *   - **list** :
 *     - sans filtre : ORDER BY granted_at DESC, id DESC
 *     - filtre userId
 *     - filtre roleId
 *     - filtre isActive=true : WHERE revoked_at IS NULL
 *     - filtre isActive=false : WHERE revoked_at IS NOT NULL
 *     - curseur keyset (granted_at, id)
 *     - filtres combinés + curseur
 *     - pagination : rows > limit → nextCursor encodé
 *     - dernière page → nextCursor = null
 *   - **create** :
 *     - happy path : INSERT 4 params (userId, roleId, reason, grantedBy)
 *     - anti-régression : pas de pré-check SELECT (pas de TOCTOU)
 *     - anti-régression : SQL ne contient PAS `ON CONFLICT` (plain INSERT,
 *       la DB rejette 23505 pour le doublon actif)
 *     - `reason` passé tel quel (pas de truncation, pas de défaut —
 *       la DB CHECK `>= 5 chars` confirme en dernier recours)
 *     - throws si RETURNING vide (bug schéma)
 *   - **revoke** :
 *     - happy path : UPDATE SET revoked_at = now(), revoked_by = $1
 *       WHERE id = $2 AND revoked_at IS NULL
 *     - `revoked_at IS NULL` guard → second revoke retourne null
 *     - `reason` n'apparaît PAS dans le SQL (contrat documenté)
 *     - retour null si introuvable
 *     - retour null si déjà révoqué (WHERE guard)
 *   - **anti-régression — revoke-only** :
 *     - pas de méthode `delete()`
 *     - pas de méthode `update()`
 *     - pas de méthode `unrevoke()`
 *     - pas de méthode `restore()`
 *     - pas de méthode `activate()`
 *   - **DTO contracts — Zod** :
 *     - CreateSchema rejette reason < 5 chars
 *     - CreateSchema accepte reason >= 5 chars
 *     - RevokeSchema rejette reason < 5 chars
 *     - RevokeSchema accepte reason >= 5 chars
 *     - ListQuerySchema transforme isActive 'true'/'false' → booléen
 *
 * Dépend de :
 *   - `./grants.repository.ts`
 *   - `./grants.dto.ts` (schémas Zod)
 *   - `apps/api/src/common/pagination/cursor.ts` (`encodeCursor`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `001_reference_data` (seed — platform_role_assignments optionnel)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCursor } from '../../../common/pagination/cursor';
import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  CreatePlatformRoleAssignmentSchema,
  ListPlatformRoleAssignmentsQuerySchema,
  RevokePlatformRoleAssignmentSchema,
} from './grants.dto';
import {
  PlatformRoleAssignmentsRepository,
  type PlatformRoleAssignmentsRow,
} from './grants.repository';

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
const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ROLE_PLATFORM_ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const ROLE_SUPPORT_AGENT_ID = '44444444-4444-4444-8444-444444444444';
const ADMIN_USER_ID = '55555555-5555-4555-8555-555555555555';

/** Row `platform_role_assignments` factice — assignation active. */
function makeRow(
  overrides: Partial<PlatformRoleAssignmentsRow> = {},
): PlatformRoleAssignmentsRow {
  return {
    id: ASSIGNMENT_ID,
    userId: USER_ID,
    roleId: ROLE_PLATFORM_ADMIN_ID,
    reason: 'Support technique — astreinte semaine 12',
    grantedBy: ADMIN_USER_ID,
    grantedAt: new Date('2026-01-15T08:00:00Z'),
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

/** Row révoquée. */
function makeRevokedRow(
  overrides: Partial<PlatformRoleAssignmentsRow> = {},
): PlatformRoleAssignmentsRow {
  return makeRow({
    revokedAt: new Date('2026-02-01T10:00:00Z'),
    revokedBy: ADMIN_USER_ID,
    ...overrides,
  });
}

/**
 * Harness : `SqlRepository` helpers espionnés.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  transactionalQuery: ReturnType<typeof vi.fn>;
  repo: PlatformRoleAssignmentsRepository;
}

function createHarness(): Harness {
  const transactionalQuery = vi.fn();
  const runner = {
    run: vi.fn(
      async (
        _ctx: TenantContext,
        callback: (query: {
          query: typeof transactionalQuery;
        }) => Promise<unknown>,
      ) => callback({ query: transactionalQuery }),
    ),
  } as unknown as TenantContextRunner;
  const repo = new PlatformRoleAssignmentsRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, transactionalQuery, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PlatformRoleAssignmentsRepository', () => {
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
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, ASSIGNMENT_ID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM platform_role_assignments');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([ASSIGNMENT_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findActiveByUser
  // ──────────────────────────────────────────────────────────────────────

  describe('findActiveByUser', () => {
    it('WHERE user_id = $1 AND revoked_at IS NULL, ORDER BY granted_at DESC', async () => {
      const rows = [makeRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.findActiveByUser(ctx, USER_ID);

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('FROM platform_role_assignments');
      expect(sql).toContain('WHERE user_id = $1');
      expect(sql).toContain('AND revoked_at IS NULL');
      expect(sql).toContain('ORDER BY granted_at DESC');
      expect(sql).not.toContain('LIMIT'); // pas de pagination
      expect(params).toEqual([USER_ID]);
      expect(result).toEqual(rows);
    });

    // ──────────────────────────────────────────────────────────────────────
    // createForUnassignedUser
    // ──────────────────────────────────────────────────────────────────────

    describe('createForUnassignedUser', () => {
      it('verrouille le compte, vérifie les deux scopes puis insère dans la même transaction', async () => {
        const assignment = makeRow();
        h.transactionalQuery
          .mockResolvedValueOnce({ rows: [{ id: USER_ID }] })
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [assignment] });

        const result = await h.repo.createForUnassignedUser(ctx, {
          userId: USER_ID,
          roleId: ROLE_PLATFORM_ADMIN_ID,
          reason: 'Attribution approuvée',
          grantedBy: ADMIN_USER_ID,
        });

        expect(h.runner.run).toHaveBeenCalledTimes(1);
        expect(h.runner.run).toHaveBeenCalledWith(ctx, expect.any(Function));
        expect(h.transactionalQuery).toHaveBeenCalledTimes(3);

        const [lockSql, lockParams] = h.transactionalQuery.mock.calls[0];
        expect(lockSql).toContain('FROM users');
        expect(lockSql).toContain("status = 'active'");
        expect(lockSql).toContain('FOR UPDATE');
        expect(lockParams).toEqual([USER_ID]);

        const [eligibilitySql, eligibilityParams] =
          h.transactionalQuery.mock.calls[1];
        expect(eligibilitySql).toContain('platform_role_assignments');
        expect(eligibilitySql).toContain('organization_memberships');
        expect(eligibilitySql).toContain('access_grants');
        expect(eligibilitySql).toContain(
          'ag.valid_until IS NULL OR ag.valid_until > now()',
        );
        expect(eligibilityParams).toEqual([USER_ID]);

        const [insertSql, insertParams] = h.transactionalQuery.mock.calls[2];
        expect(insertSql).toContain('INSERT INTO platform_role_assignments');
        expect(insertParams).toEqual([
          USER_ID,
          ROLE_PLATFORM_ADMIN_ID,
          'Attribution approuvée',
          ADMIN_USER_ID,
        ]);
        expect(result).toEqual({ assignment });
      });

      it('ne modifie aucune attribution si le compte est absent ou inactif', async () => {
        h.transactionalQuery.mockResolvedValueOnce({ rows: [] });

        const result = await h.repo.createForUnassignedUser(ctx, {
          userId: USER_ID,
          roleId: ROLE_PLATFORM_ADMIN_ID,
          reason: 'Attribution approuvée',
          grantedBy: ADMIN_USER_ID,
        });

        expect(result).toBeNull();
        expect(h.transactionalQuery).toHaveBeenCalledTimes(1);
        expect(h.transactionalQuery.mock.calls[0]?.[0]).toContain('FOR UPDATE');
      });

      it('refuse un compte avec un rôle existant sans révoquer quoi que ce soit', async () => {
        h.transactionalQuery
          .mockResolvedValueOnce({ rows: [{ id: USER_ID }] })
          .mockResolvedValueOnce({ rows: [{ scopeKind: 'organization' }] });

        const result = await h.repo.createForUnassignedUser(ctx, {
          userId: USER_ID,
          roleId: ROLE_PLATFORM_ADMIN_ID,
          reason: 'Attribution approuvée',
          grantedBy: ADMIN_USER_ID,
        });

        expect(result).toEqual({ conflictScope: 'organization' });
        expect(h.transactionalQuery).toHaveBeenCalledTimes(2);
        expect(h.transactionalQuery.mock.calls[1]?.[0]).toContain(
          'access_grants',
        );
      });
    });

    it('retourne [] si l’utilisateur n’a aucune assignation active', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.findActiveByUser(ctx, USER_ID);
      expect(result).toEqual([]);
    });

    it('retourne plusieurs assignations actives si multi-rôles plateforme', async () => {
      const rows = [
        makeRow({ id: ASSIGNMENT_ID, roleId: ROLE_PLATFORM_ADMIN_ID }),
        makeRow({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          roleId: ROLE_SUPPORT_AGENT_ID,
          grantedAt: new Date('2026-01-10T08:00:00Z'),
        }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.findActiveByUser(ctx, USER_ID);
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.roleId)).toEqual([
        ROLE_PLATFORM_ADMIN_ID,
        ROLE_SUPPORT_AGENT_ID,
      ]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY granted_at DESC, id DESC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(
        sql.slice(sql.indexOf('FROM platform_role_assignments')),
      ).not.toContain('WHERE');
      expect(sql).toContain('AS "userFullName"');
      expect(sql).toContain('AS "roleLabel"');
      expect(sql).toContain('ORDER BY granted_at DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre userId', async () => {
      await h.repo.list(ctx, { limit: 50, userId: USER_ID });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('user_id = $1');
      expect(params).toEqual([USER_ID, 51]);
    });

    it('filtre roleId', async () => {
      await h.repo.list(ctx, { limit: 50, roleId: ROLE_PLATFORM_ADMIN_ID });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('role_id = $1');
      expect(params).toEqual([ROLE_PLATFORM_ADMIN_ID, 51]);
    });

    it('filtre isActive=true : WHERE revoked_at IS NULL', async () => {
      await h.repo.list(ctx, { limit: 50, isActive: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('revoked_at IS NULL');
      expect(sql).not.toContain('revoked_at IS NOT NULL');
      expect(params).toEqual([51]);
    });

    it('filtre isActive=false : WHERE revoked_at IS NOT NULL', async () => {
      await h.repo.list(ctx, { limit: 50, isActive: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('revoked_at IS NOT NULL');
      expect(sql).not.toContain('revoked_at IS NULL\n'); // pas de confusion
      expect(params).toEqual([51]);
    });

    it('recherche q sur le motif, le nom utilisateur et le libellé du rôle', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'Amina' });
      const [, sql, params] = h.query.mock.calls[0];

      expect(sql).toContain('reason ILIKE $1');
      expect(sql).toContain('assigned_user.full_name ILIKE $1');
      expect(sql).toContain('assigned_role.label ILIKE $1');
      expect(params).toEqual(['%Amina%', 51]);
    });

    it('curseur keyset : WHERE (granted_at, id) < (cursor)', async () => {
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-15T00:00:00Z'),
        id: ASSIGNMENT_ID,
      });

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(/granted_at/);
      expect(sql).toMatch(/id/);
      expect(params[params.length - 1]).toBe(51); // limit en dernier
      expect(params).toContain(ASSIGNMENT_ID);
    });

    it('filtres combinés userId + roleId + isActive', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        isActive: true,
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('user_id = $1');
      expect(sql).toContain('role_id = $2');
      expect(sql).toContain('revoked_at IS NULL');
      expect(params).toEqual([USER_ID, ROLE_PLATFORM_ADMIN_ID, 51]);
    });

    it('pagination : rows > limit → nextCursor encodé base64url', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          grantedAt: new Date(Date.UTC(2026, 0, i + 1)),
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
      expect(decoded.id).toBe(pageRows[49].id);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([makeRow(), makeRevokedRow()]);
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
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT 4 params (userId, roleId, reason, grantedBy)', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: 'Support technique — astreinte semaine 12',
        grantedBy: ADMIN_USER_ID,
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO platform_role_assignments');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        USER_ID,
        ROLE_PLATFORM_ADMIN_ID,
        'Support technique — astreinte semaine 12',
        ADMIN_USER_ID,
      ]);
      expect(result).toEqual(row);
    });

    it('anti-régression : pas de pré-check SELECT avant INSERT (pas de TOCTOU)', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, {
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: 'Motif de test valide',
        grantedBy: ADMIN_USER_ID,
      });

      // queryOne appelé exactement 1 fois (l'INSERT)
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      // query (SELECT helper) jamais appelé → pas de pré-check
      expect(h.query).not.toHaveBeenCalled();
    });

    it('anti-régression : SQL = plain INSERT sans ON CONFLICT (la DB rejette 23505)', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, {
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: 'Motif de test valide',
        grantedBy: ADMIN_USER_ID,
      });

      const [, sql] = h.queryOne.mock.calls[0];
      // Pas de ON CONFLICT (pas d'upsert silencieux — la collision
      // sur l'index partiel DOIT échouer en 23505)
      expect(sql).not.toContain('ON CONFLICT');
      expect(sql).not.toContain('DO NOTHING');
      expect(sql).not.toContain('DO UPDATE');
    });

    it('`reason` passé tel quel (pas de truncation, pas de défaut)', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      const exactReason = 'Motif précis de 32 caractères !';
      await h.repo.create(ctx, {
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: exactReason,
        grantedBy: ADMIN_USER_ID,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      // La valeur est passée telle quelle — c'est la DB (CHECK
      // `>= 5 chars`) qui confirme en dernier recours
      expect(params[2]).toBe(exactReason);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          userId: USER_ID,
          roleId: ROLE_PLATFORM_ADMIN_ID,
          reason: 'Motif de test valide',
          grantedBy: ADMIN_USER_ID,
        }),
      ).rejects.toThrow('platform_role_assignments: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke', () => {
    it('UPDATE SET revoked_at = now(), revoked_by = $1 WHERE id = $2 AND revoked_at IS NULL', async () => {
      const row = makeRevokedRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.revoke(
        ctx,
        ASSIGNMENT_ID,
        ADMIN_USER_ID,
        'Fin de mission',
      );

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE platform_role_assignments');
      expect(sql).toContain('SET revoked_at = now()');
      expect(sql).toContain('revoked_by = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain('AND revoked_at IS NULL');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([ADMIN_USER_ID, ASSIGNMENT_ID]);
      expect(result).toEqual(row);
    });

    it('`reason` N’APPARAÎT PAS dans le SQL (non persisté — audit par le service)', async () => {
      h.queryOne.mockResolvedValue(makeRevokedRow());

      await h.repo.revoke(
        ctx,
        ASSIGNMENT_ID,
        ADMIN_USER_ID,
        'Ce motif ne doit PAS apparaître dans le SQL',
      );

      const [, sql, params] = h.queryOne.mock.calls[0];
      // Le motif n'est PAS une colonne — il ne doit pas être dans le SQL
      expect(sql.split('WHERE')[0]).not.toContain('reason =');
      // Ni dans les paramètres (la requête UPDATE a seulement 2 params)
      expect(params).toHaveLength(2);
      expect(params).toEqual([ADMIN_USER_ID, ASSIGNMENT_ID]);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.revoke(
        ctx,
        'unknown-uuid',
        ADMIN_USER_ID,
        'Motif valide',
      );
      expect(result).toBeNull();
    });

    it('retourne null si déjà révoqué (WHERE revoked_at IS NULL guard)', async () => {
      // La DB ne met à jour aucune row (WHERE id = X AND revoked_at IS NULL
      // ne matche pas car revoked_at est déjà set) → RETURNING vide → null
      h.queryOne.mockResolvedValue(null);

      const result = await h.repo.revoke(
        ctx,
        ASSIGNMENT_ID,
        ADMIN_USER_ID,
        'Motif valide',
      );

      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — revoke-only (pas de delete, pas d'update générique)
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — revoke-only', () => {
    it('le repo n’expose PAS de méthode delete()', () => {
      // Un hard delete détruirait le trail d'audit (violation RGPD)
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode update()', () => {
      // La seule mutation autorisée est revoke() — un update() générique
      // permettrait de changer user_id/role_id (falsification)
      expect(
        (h.repo as unknown as Record<string, unknown>).update,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode unrevoke()', () => {
      // La révocation est TERMINALE — pas de « undo »
      expect(
        (h.repo as unknown as Record<string, unknown>).unrevoke,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode restore()', () => {
      // Re-accorder un rôle = créer une NOUVELLE assignation, pas
      // restaurer l'ancienne
      expect(
        (h.repo as unknown as Record<string, unknown>).restore,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode activate()', () => {
      // Même raison que unrevoke/restore
      expect(
        (h.repo as unknown as Record<string, unknown>).activate,
      ).toBeUndefined();
    });

    it('expose uniquement les méthodes de lecture, attribution conditionnelle et révocation', () => {
      expect(typeof h.repo.findById).toBe('function');
      expect(typeof h.repo.findActiveByUser).toBe('function');
      expect(typeof h.repo.list).toBe('function');
      expect(typeof h.repo.create).toBe('function');
      expect(typeof h.repo.createForUnassignedUser).toBe('function');
      expect(typeof h.repo.revoke).toBe('function');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DTO contracts — Zod enforce les contraintes DB en amont
  // ──────────────────────────────────────────────────────────────────────

  describe('DTO contracts — Zod (reason ≥ 5 chars)', () => {
    it('CreateSchema rejette reason < 5 chars', () => {
      const result = CreatePlatformRoleAssignmentSchema.safeParse({
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: 'abc',
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].path).toContain('reason');
      }
    });

    it('CreateSchema accepte reason >= 5 chars', () => {
      const result = CreatePlatformRoleAssignmentSchema.safeParse({
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: 'abcde', // exactement 5 chars
      });
      expect(result.success).toBe(true);
    });

    it('CreateSchema trim le reason avant de valider', () => {
      // '  abcde  ' → trim → 'abcde' → 5 chars → OK
      const result = CreatePlatformRoleAssignmentSchema.safeParse({
        userId: USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: '  abcde  ',
      });
      expect(result.success).toBe(true);
    });

    it('RevokeSchema rejette reason < 5 chars', () => {
      const result = RevokePlatformRoleAssignmentSchema.safeParse({
        reason: 'abc',
      });
      expect(result.success).toBe(false);
    });

    it('RevokeSchema accepte reason >= 5 chars', () => {
      const result = RevokePlatformRoleAssignmentSchema.safeParse({
        reason: 'abcde',
      });
      expect(result.success).toBe(true);
    });

    it('ListQuerySchema transforme isActive=true en boolean', () => {
      const result = ListPlatformRoleAssignmentsQuerySchema.safeParse({
        isActive: 'true',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.isActive).toBe(true);
      }
    });

    it('ListQuerySchema transforme isActive=false en boolean', () => {
      const result = ListPlatformRoleAssignmentsQuerySchema.safeParse({
        isActive: 'false',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.isActive).toBe(false);
      }
    });

    it('ListQuerySchema accepte isActive boolean direct', () => {
      const result = ListPlatformRoleAssignmentsQuerySchema.safeParse({
        isActive: true,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.isActive).toBe(true);
      }
    });

    it('ListQuerySchema normalise et valide q', () => {
      const result = ListPlatformRoleAssignmentsQuerySchema.safeParse({
        q: '  Amina  ',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.q).toBe('Amina');
      }

      expect(
        ListPlatformRoleAssignmentsQuerySchema.safeParse({ q: '   ' }).success,
      ).toBe(false);
    });
  });
});
