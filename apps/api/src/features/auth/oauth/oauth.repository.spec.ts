/**
 * Rôle : Tests unitaires du `OAuthRepository`. Vérifie :
 *   - **Méthodes `*System`** (bypass RLS) — `findByProviderAndSubjectSystem`,
 *     `createSystem`, `markLastUsedSystem` :
 *     - happy path (row retournée / INSERT / UPDATE)
 *     - not found → null / no-op
 *     - traduction UNIQUE 23505 → ConflictException (`already_linked` /
 *       `identity_linked_elsewhere`)
 *     - propagation erreurs génériques
 *   - **Méthodes scopées** (RLS) — `findByUserId`, `findByUserAndProvider`,
 *     `countForUser`, `create`, `delete` :
 *     - happy path
 *     - not found → null / 0 / false
 *     - traduction UNIQUE 23505 (idem)
 *     - vérification `WHERE user_id = $1` (défense en profondeur)
 *   - **SQL passthrough** — chaque test vérifie les paramètres effectifs
 *     (provider, subject, userId, id, etc.).
 *
 * ⚠️ **Stratégie de mock — `clientQuery` unique** — le repository étend
 *    `SqlRepository` et utilise ses helpers `query/queryOne/execute`
 *    (protected) qui délèguent à `runner.run(ctx, fn)` → `fn(client)`.
 *    Les méthodes `*System` appellent directement `runner.runAsSystem(fn)`
 *    → `fn(client)`.
 *
 *    **On mocke donc `runner.run` et `runner.runAsSystem` pour invoquer
 *    le callback avec un fake `client = { query: clientQuery }`.**
 *    `clientQuery` est LE point d'entrée unique pour toutes les requêtes
 *    SQL (system + scoped). Un seul mock par test suffit.
 *
 *    ⚠️ **Ne JAMAIS `vi.spyOn(SqlRepository.prototype, 'query')`** —
 *       `query` est `protected`, TypeScript infère `never` et refuse
 *       le `keyof`. Le mock via `clientQuery` est le pattern officiel
 *       (cf. `SessionsRepository` — `this.query(ctx, sql, params)` est
 *       testé via le runner mocké).
 *
 * ⚠️ **Isolation par `beforeEach`** — un nouveau harness complet
 *    (`clientQuery`, `runner.run`, `runner.runAsSystem`) est créé à
 *    chaque test. Aucune fuite de mock entre tests.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/oauth/oauth.repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : AUCUNE (runner mocké).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security
 */

import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import {
  OAuthRepository,
  type UserIdentityProviderRow,
} from './oauth.repository';

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const LINK_ID = '33333333-3333-4333-8333-333333333333';

/** Contexte tenant user-scoped. */
function makeCtx(overrides: Partial<TenantContext> = {}): TenantContext {
  return {
    userId: USER_ID,
    organizationIds: [ORG_ID],
    ...overrides,
  };
}

/** Row `user_identity_providers` (projection complète, camelCase). */
function makeRow(
  overrides: Partial<UserIdentityProviderRow> = {},
): UserIdentityProviderRow {
  return {
    id: LINK_ID,
    userId: USER_ID,
    provider: 'google',
    subject: 'google-sub-123',
    email: 'amina@example.com',
    displayName: 'Amina Fotso',
    avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
    linkedAt: new Date('2026-03-15T10:30:00.000Z'),
    lastUsedAt: new Date('2026-06-01T14:22:00.000Z'),
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  repo: OAuthRepository;
  /** Mock de `pg.Client.query` — LE point d'entrée SQL unique. */
  clientQuery: ReturnType<typeof vi.fn>;
  /** Mock de `TenantContextRunner` — méthodes `run` et `runAsSystem`. */
  runner: {
    run: ReturnType<typeof vi.fn>;
    runAsSystem: ReturnType<typeof vi.fn>;
  };
}

/**
 * Crée un harness frais par test.
 *
 * ⚠️ **`runner.runAsSystem` — PAS `runSystem`** — le nom exact de la
 *    méthode sur `TenantContextRunner` est `runAsSystem` (voir
 *    `tenant-context.ts`). Le repo l'appelle directement. Une typo
 *    (ex. `runSystem`) produirait `TypeError: not a function` au runtime.
 *
 * ⚠️ **Le callback reçoit `client`** — `run` et `runAsSystem` sont
 *    mockés pour invoquer `fn(client)`. `SqlRepository.query/queryOne/
 *    execute` et les méthodes `*System` du repo passent tous par `client.query`
 *    (unique).
 */
function createHarness(): Harness {
  const clientQuery = vi.fn();
  const client = { query: clientQuery };

  const runner = {
    run: vi.fn(async (...args: unknown[]) => {
      // `run(ctx, fn)` — le callback est toujours le DERNIER arg.
      const fn = args[args.length - 1] as (c: unknown) => Promise<unknown>;
      return fn(client);
    }),
    runAsSystem: vi.fn(async (...args: unknown[]) => {
      // `runAsSystem(fn)` — le callback est toujours le DERNIER arg.
      const fn = args[args.length - 1] as (c: unknown) => Promise<unknown>;
      return fn(client);
    }),
  };

  const repo = new OAuthRepository(runner as unknown as TenantContextRunner);
  return { repo, clientQuery, runner };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OAuthRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findByProviderAndSubjectSystem (system — runAsSystem)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findByProviderAndSubjectSystem', () => {
    it('retourne la row si trouvée', async () => {
      const row = makeRow();
      h.clientQuery.mockResolvedValueOnce({ rows: [row], rowCount: 1 });

      const result = await h.repo.findByProviderAndSubjectSystem(
        ctx,
        'google',
        'google-sub-123',
      );

      expect(result).toEqual(row);
      expect(h.runner.runAsSystem).toHaveBeenCalledTimes(1);
      expect(h.runner.run).not.toHaveBeenCalled();
      const [sql, params] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('FROM user_identity_providers');
      expect(sql).toContain('WHERE provider = $1');
      expect(sql).toContain('AND subject = $2');
      expect(sql).toContain('LIMIT 1');
      expect(params).toEqual(['google', 'google-sub-123']);
    });

    it('retourne null si absent', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      const result = await h.repo.findByProviderAndSubjectSystem(
        ctx,
        'apple',
        'unknown-sub',
      );

      expect(result).toBeNull();
    });

    it('propage l’erreur si client.query échoue', async () => {
      h.clientQuery.mockRejectedValueOnce(new Error('DB down'));

      await expect(
        h.repo.findByProviderAndSubjectSystem(ctx, 'google', 's'),
      ).rejects.toThrow('DB down');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // createSystem (system — runAsSystem)
  // ══════════════════════════════════════════════════════════════════════════

  describe('createSystem', () => {
    const params = {
      userId: USER_ID,
      provider: 'google' as const,
      subject: 'google-sub-123',
      email: 'amina@example.com',
      displayName: 'Amina Fotso',
      avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
    };

    it('happy path — INSERT avec userId explicite', async () => {
      const row = makeRow();
      h.clientQuery.mockResolvedValueOnce({ rows: [row], rowCount: 1 });

      const result = await h.repo.createSystem(ctx, params);

      expect(result).toEqual(row);
      expect(h.runner.runAsSystem).toHaveBeenCalledTimes(1);
      expect(h.runner.run).not.toHaveBeenCalled();
      const [sql, args] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('INSERT INTO user_identity_providers');
      expect(sql).toContain('RETURNING');
      expect(args).toEqual([
        USER_ID,
        'google',
        'google-sub-123',
        'amina@example.com',
        'Amina Fotso',
        'https://lh3.googleusercontent.com/a/xxx',
      ]);
    });

    it('traduit UNIQUE (user_id, provider) → 409 already_linked', async () => {
      h.clientQuery.mockRejectedValueOnce({
        code: '23505',
        constraint: 'user_identity_providers_user_provider_key',
      });

      try {
        await h.repo.createSystem(ctx, params);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.already_linked',
          status: 409,
        });
      }
    });

    it('traduit UNIQUE (provider, subject) → 409 identity_linked_elsewhere', async () => {
      h.clientQuery.mockRejectedValueOnce({
        code: '23505',
        constraint: 'user_identity_providers_provider_subject_key',
      });

      try {
        await h.repo.createSystem(ctx, params);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.identity_linked_elsewhere',
          status: 409,
        });
      }
    });

    it('propage les erreurs non-UNIQUE', async () => {
      h.clientQuery.mockRejectedValueOnce(new Error('serialization failure'));

      await expect(h.repo.createSystem(ctx, params)).rejects.toThrow(
        'serialization failure',
      );
    });

    it('propage les erreurs 23505 sur une AUTRE contrainte (fallback générique)', async () => {
      h.clientQuery.mockRejectedValueOnce({
        code: '23505',
        constraint: 'some_other_unique_key',
      });

      await expect(h.repo.createSystem(ctx, params)).rejects.toMatchObject({
        code: '23505',
        constraint: 'some_other_unique_key',
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // markLastUsedSystem (system — runAsSystem)
  // ══════════════════════════════════════════════════════════════════════════

  describe('markLastUsedSystem', () => {
    it('exécute l’UPDATE avec l’id', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      await h.repo.markLastUsedSystem(ctx, LINK_ID);

      expect(h.runner.runAsSystem).toHaveBeenCalledTimes(1);
      const [sql, params] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('UPDATE user_identity_providers');
      expect(sql).toContain('SET last_used_at = now()');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([LINK_ID]);
    });

    it('no-op silencieux si la row n’existe plus (rowCount = 0)', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(
        h.repo.markLastUsedSystem(ctx, LINK_ID),
      ).resolves.toBeUndefined();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findByUserId (scoped — run via SqlRepository.query)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findByUserId', () => {
    it('retourne les rows triées', async () => {
      const rows = [
        makeRow({ provider: 'google' }),
        makeRow({ provider: 'facebook', id: 'link-2' }),
        makeRow({ provider: 'apple', id: 'link-3' }),
      ];
      h.clientQuery.mockResolvedValueOnce({ rows, rowCount: rows.length });

      const result = await h.repo.findByUserId(ctx);

      expect(result).toEqual(rows);
      expect(h.runner.run).toHaveBeenCalledTimes(1);
      expect(h.runner.runAsSystem).not.toHaveBeenCalled();
      // Le premier arg de runner.run est le ctx (RLS)
      expect((h.runner.run.mock.calls[0] as unknown[])[0]).toBe(ctx);

      const [sql, params] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('FROM user_identity_providers');
      expect(sql).toContain('WHERE user_id = $1');
      expect(sql).toMatch(/WHEN 'google'\s+THEN 1/);
      expect(sql).toMatch(/WHEN 'facebook'\s+THEN 2/);
      expect(sql).toMatch(/WHEN 'apple'\s+THEN 3/);
      expect(params).toEqual([USER_ID]);
    });

    it('retourne [] si aucun lien', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      const result = await h.repo.findByUserId(ctx);

      expect(result).toEqual([]);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findByUserAndProvider (scoped — queryOne)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findByUserAndProvider', () => {
    it('retourne la row si trouvée', async () => {
      const row = makeRow();
      h.clientQuery.mockResolvedValueOnce({ rows: [row], rowCount: 1 });

      const result = await h.repo.findByUserAndProvider(ctx, 'google');

      expect(result).toEqual(row);
      expect(h.runner.run).toHaveBeenCalledTimes(1);
      const [sql, params] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('WHERE user_id = $1');
      expect(sql).toContain('AND provider = $2');
      expect(params).toEqual([USER_ID, 'google']);
    });

    it('retourne null si absent', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      const result = await h.repo.findByUserAndProvider(ctx, 'facebook');

      expect(result).toBeNull();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // countForUser (scoped — queryOne)
  // ══════════════════════════════════════════════════════════════════════════

  describe('countForUser', () => {
    it('retourne le nombre parsé', async () => {
      h.clientQuery.mockResolvedValueOnce({
        rows: [{ count: '3' }],
        rowCount: 1,
      });

      const result = await h.repo.countForUser(ctx);

      expect(result).toBe(3);
      const [sql, params] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('COUNT(*)::text');
      expect(sql).toContain('WHERE user_id = $1');
      expect(params).toEqual([USER_ID]);
    });

    it('retourne 0 si aucun lien', async () => {
      h.clientQuery.mockResolvedValueOnce({
        rows: [{ count: '0' }],
        rowCount: 1,
      });

      expect(await h.repo.countForUser(ctx)).toBe(0);
    });

    it('retourne 0 si queryOne retourne null (défense)', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      expect(await h.repo.countForUser(ctx)).toBe(0);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // create (scoped — queryOne)
  // ══════════════════════════════════════════════════════════════════════════

  describe('create', () => {
    const params = {
      provider: 'google' as const,
      subject: 'google-sub-123',
      email: 'amina@example.com',
      displayName: 'Amina Fotso',
      avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
    };

    it('happy path — INSERT avec app_user_id() implicite', async () => {
      const row = makeRow();
      h.clientQuery.mockResolvedValueOnce({ rows: [row], rowCount: 1 });

      const result = await h.repo.create(ctx, params);

      expect(result).toEqual(row);
      expect(h.runner.run).toHaveBeenCalledTimes(1);
      const [sql, args] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('INSERT INTO user_identity_providers');
      expect(sql).toContain('VALUES (app_user_id()');
      expect(args).toEqual([
        'google',
        'google-sub-123',
        'amina@example.com',
        'Amina Fotso',
        'https://lh3.googleusercontent.com/a/xxx',
      ]);
    });

    it('traduit UNIQUE (user_id, provider) → 409 already_linked', async () => {
      h.clientQuery.mockRejectedValueOnce({
        code: '23505',
        constraint: 'user_identity_providers_user_provider_key',
      });

      try {
        await h.repo.create(ctx, params);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.already_linked',
        });
      }
    });

    it('traduit UNIQUE (provider, subject) → 409 identity_linked_elsewhere', async () => {
      h.clientQuery.mockRejectedValueOnce({
        code: '23505',
        constraint: 'user_identity_providers_provider_subject_key',
      });

      try {
        await h.repo.create(ctx, params);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.identity_linked_elsewhere',
        });
      }
    });

    it('propage les erreurs non-UNIQUE', async () => {
      h.clientQuery.mockRejectedValueOnce(new Error('boom'));

      await expect(h.repo.create(ctx, params)).rejects.toThrow('boom');
    });

    it('propage les erreurs 23505 sur une AUTRE contrainte', async () => {
      h.clientQuery.mockRejectedValueOnce({
        code: '23505',
        constraint: 'other_key',
      });

      await expect(h.repo.create(ctx, params)).rejects.toMatchObject({
        code: '23505',
        constraint: 'other_key',
      });
    });

    it('throw si queryOne retourne null (INSERT sans RETURNING)', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(h.repo.create(ctx, params)).rejects.toThrow(
        /INSERT sans RETURNING/,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // delete (scoped — execute)
  // ══════════════════════════════════════════════════════════════════════════

  describe('delete', () => {
    it('retourne true si une row a été supprimée', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      const result = await h.repo.delete(ctx, LINK_ID);

      expect(result).toBe(true);
      expect(h.runner.run).toHaveBeenCalledTimes(1);
      const [sql, params] = h.clientQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('DELETE FROM user_identity_providers');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('AND user_id = $2');
      expect(params).toEqual([LINK_ID, USER_ID]);
    });

    it('retourne false si aucune row (déjà supprimée ou autre user)', async () => {
      h.clientQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      const result = await h.repo.delete(ctx, 'ghost-id');

      expect(result).toBe(false);
    });
  });
});
