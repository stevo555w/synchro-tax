/**
 * Rôle : Tests unitaires du `BusinessPartiesRepository`. Les méthodes
 * héritées de `SqlRepository` (`query`, `queryOne`, `execute`) sont
 * espionnées via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Table la plus riche du module accounting** — 22 colonnes,
 *    soft-delete (`archived_at`), verrou optimiste (`row_version`),
 *    `user_id` nullable, pair `tax_identifier`/`tax_identifier_scheme`,
 *    `signup_source` enum, `invited_by` + `signup_at` traçabilité.
 *
 * ⚠️ **Deux modes de création** :
 *      - `create` (admin) → retourne la row full, `signupSource='manual'`
 *      - `createForUser` (use-case) → retourne `{id, isCustomer, isSupplier}`,
 *        `signupSource` explicite
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur keyset est construit en test via
 *     `Buffer.from(JSON.stringify({createdAt, id}), 'utf-8').toString('base64url')`
 *     — même format que `buildCursorClause` / `encodeCursor`.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b)
 *     les paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** : happy (full row), not found, retourne les
 *     archivés (pas de filtre)
 *   - **findByOrgAndUser** : happy (linked active), not found si non
 *     lié, not found si archivé (filtre `archived_at IS NULL`)
 *   - **list** :
 *     - sans filtre : `WHERE archived_at IS NULL` + ORDER BY + LIMIT 51
 *     - `includeArchived: true` → pas de filtre archivés
 *     - filtre `isCustomer=true`, `isSupplier=true`
 *     - filtre `hasUser=true` → `user_id IS NOT NULL`
 *     - filtre `hasUser=false` → `user_id IS NULL`
 *     - recherche `q` (escape `%` / `_`)
 *     - filtre `countryCode`
 *     - curseur keyset (createdAt, id)
 *     - filtres combinés + curseur
 *     - pagination : rows > limit → nextCursor encodé
 *     - dernière page → nextCursor = null
 *     - page vide → nextCursor = null
 *   - **create** (admin) :
 *     - INSERT 13 params, `signupSource='manual'`, `userId=null`,
 *       `invitedBy=null`, `signupAt=null`
 *     - customer only, supplier only, both
 *     - throws si RETURNING vide
 *   - **createForUser** :
 *     - INSERT 9 params avec `signupSource` explicite,
 *       `signup_at=now()` hardcodé
 *     - retourne `{id, isCustomer, isSupplier}` (minimal)
 *     - throws si RETURNING vide
 *   - **update** :
 *     - patch name seul (sans verrou)
 *     - patch avec verrou optimiste (`AND row_version = $N`)
 *     - patch partiel (name + isCustomer)
 *     - patch avec `phone = null` (retrait)
 *     - body vide → pas d'UPDATE, appelle `findById`
 *     - retour null si introuvable / version périmée
 *     - anti-régression : `organization_id`, `user_id`, `signup_source`,
 *       `invited_by`, `signup_at`, `created_at`, `archived_at` JAMAIS
 *       dans les SET
 *   - **archive** :
 *     - happy : SET archived_at = now() WHERE id = $1 AND archived_at IS NULL
 *     - retour null si déjà archivé / introuvable (idempotence SQL)
 *   - **delete** (hard) :
 *     - happy : DELETE WHERE id = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *   - **anti-régression — workflow soft-delete** :
 *     - pas de `unarchive()` (archivage terminal V1)
 *     - `archive()` contient la garde `AND archived_at IS NULL`
 *
 * Total : **42 tests**.
 *
 * Dépend de :
 *   - `./business-parties.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0024_organization_marketplace`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  BusinessPartiesRepository,
  type BusinessPartiesRow,
} from './business-parties.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return {
    userId: 'admin-org-uuid',
    organizationIds: ['11111111-1111-4111-8111-111111111111'],
  };
}

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const PARTY_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';
const INVITED_BY = '55555555-5555-4555-8555-555555555555';

/**
 * Row `business_parties` factice — tier `manual` sans compte (par
 * défaut). Tous les champs nullables = null.
 */
function makeRow(
  overrides: Partial<BusinessPartiesRow> = {},
): BusinessPartiesRow {
  return {
    id: PARTY_ID,
    organizationId: ORG_ID,
    name: 'Atelier Nguemo Couture',
    isCustomer: true,
    isSupplier: false,
    phone: null,
    email: null,
    city: null,
    address: null,
    logoUrl: null,
    taxIdentifier: null,
    taxIdentifierScheme: null,
    countryCode: null,
    notes: null,
    userId: null,
    signupSource: 'manual',
    invitedBy: null,
    signupAt: null,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    archivedAt: null,
    rowVersion: 1,
    ...overrides,
  };
}

interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: BusinessPartiesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new BusinessPartiesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

/**
 * Encode un curseur `{createdAt, id}` au format base64url — même
 * format que `encodeCursor` / `buildCursorClause`.
 */
function encodePartyCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id }), 'utf-8').toString(
    'base64url',
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('BusinessPartiesRepository', () => {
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
    it('SELECT par id = $1, retourne la row complète', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, PARTY_ID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM business_parties');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([PARTY_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });

    it('retourne un tiers archivé (pas de filtre archived_at)', async () => {
      h.queryOne.mockResolvedValue(
        makeRow({ archivedAt: new Date('2026-02-01T08:00:00Z') }),
      );

      const result = await h.repo.findById(ctx, PARTY_ID);

      expect(result?.archivedAt).toBeInstanceOf(Date);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toContain('archived_at IS NULL');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByOrgAndUser — lookup portail (minimal)
  // ──────────────────────────────────────────────────────────────────────

  describe('findByOrgAndUser', () => {
    it('happy : SELECT triplet (org, user, archived_at IS NULL)', async () => {
      const row = {
        id: PARTY_ID,
        isCustomer: true,
        isSupplier: false,
      };
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByOrgAndUser(ctx, ORG_ID, USER_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM business_parties');
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('user_id = $2');
      expect(sql).toContain('archived_at IS NULL');
      expect(params).toEqual([ORG_ID, USER_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si le compte n’est pas lié', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByOrgAndUser(ctx, ORG_ID, USER_ID);
      expect(result).toBeNull();
    });

    it('retourne null si le tiers est archivé (filtre archived_at IS NULL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByOrgAndUser(ctx, ORG_ID, USER_ID);
      expect(result).toBeNull();
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('archived_at IS NULL');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : WHERE archived_at IS NULL + ORDER BY + LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE archived_at IS NULL');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('includeArchived=true → PAS de filtre archived_at', async () => {
      await h.repo.list(ctx, { limit: 50, includeArchived: true });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).not.toContain('archived_at IS NULL');
    });

    it('filtre isCustomer=true', async () => {
      await h.repo.list(ctx, { limit: 50, isCustomer: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_customer = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtre isSupplier=true', async () => {
      await h.repo.list(ctx, { limit: 50, isSupplier: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_supplier = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtre hasUser=true → user_id IS NOT NULL', async () => {
      await h.repo.list(ctx, { limit: 50, hasUser: true });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('user_id IS NOT NULL');
    });

    it('filtre hasUser=false → user_id IS NULL', async () => {
      await h.repo.list(ctx, { limit: 50, hasUser: false });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('user_id IS NULL');
    });

    it('recherche q : ILIKE sur name (escape)', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'nguemo%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`name ILIKE $1 ESCAPE '\\'`);
      expect(params[0]).toBe('%nguemo\\%%');
    });

    it('filtre countryCode', async () => {
      await h.repo.list(ctx, { limit: 50, countryCode: 'CM' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('country_code = $1');
      expect(params).toEqual(['CM', 51]);
    });

    it('curseur keyset (createdAt, id)', async () => {
      const cursor = encodePartyCursor(
        new Date('2026-01-15T00:00:00Z'),
        PARTY_ID,
      );

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(/created_at/);
      expect(sql).toMatch(/id/);
      expect(params[params.length - 1]).toBe(51);
      expect(params).toContain(PARTY_ID);
    });

    it('filtres combinés isCustomer + countryCode + q + curseur', async () => {
      const cursor = encodePartyCursor(
        new Date('2026-01-15T00:00:00Z'),
        PARTY_ID,
      );

      await h.repo.list(ctx, {
        limit: 50,
        isCustomer: true,
        countryCode: 'CM',
        q: 'nguemo',
        cursor,
      });

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('archived_at IS NULL');
      expect(sql).toContain('is_customer = $');
      expect(sql).toContain('country_code = $');
      expect(sql).toContain('name ILIKE $');
      expect(sql).toMatch(/created_at/);
    });

    it('pagination : rows > limit → nextCursor encodé base64url', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRow({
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
      expect(decoded.id).toBe(pageRows[49].id);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([makeRow()]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });
      expect(rows).toHaveLength(1);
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
  // create (admin) — signupSource='manual', userId=null
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const validDto = {
      name: 'Atelier Nguemo Couture',
      isCustomer: true,
      isSupplier: false,
      phone: '+237612345678',
      email: 'contact@atelier-nguemo.cm',
      city: 'Douala',
      address: '12 rue de la Réunification',
      logoUrl: 'https://cdn.example.com/logo.png',
      taxIdentifier: 'P012345678912M',
      taxIdentifierScheme: 'cm_niu',
      countryCode: 'CM',
      notes: 'Client historique',
    };

    it('INSERT 13 params, signupSource=manual, userId/invitedBy/signupAt NULL', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, ORG_ID, validDto);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO business_parties');
      expect(sql).toContain("'manual'");
      expect(sql).toContain('NULL, NULL, NULL');
      expect(sql).toContain('RETURNING');
      expect(params).toHaveLength(13);
      expect(params[0]).toBe(ORG_ID);
      expect(params[1]).toBe('Atelier Nguemo Couture');
      expect(params[2]).toBe(true);
      expect(params[3]).toBe(false);
      expect(result).toEqual(row);
    });

    it('customer only (isSupplier=false)', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, {
        ...validDto,
        isCustomer: true,
        isSupplier: false,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[2]).toBe(true);
      expect(params[3]).toBe(false);
    });

    it('supplier only (isCustomer=false)', async () => {
      h.queryOne.mockResolvedValue(
        makeRow({ isCustomer: false, isSupplier: true }),
      );

      await h.repo.create(ctx, ORG_ID, {
        ...validDto,
        isCustomer: false,
        isSupplier: true,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[2]).toBe(false);
      expect(params[3]).toBe(true);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(h.repo.create(ctx, ORG_ID, validDto)).rejects.toThrow(
        'business_parties: INSERT sans RETURNING',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // createForUser — signupSource explicite, signup_at=now()
  // ──────────────────────────────────────────────────────────────────────

  describe('createForUser', () => {
    it('INSERT 9 params, signup_at=now() hardcodé, projection minimale', async () => {
      const minimal = {
        id: PARTY_ID,
        isCustomer: true,
        isSupplier: false,
      };
      h.queryOne.mockResolvedValue(minimal);

      const result = await h.repo.createForUser(ctx, {
        organizationId: ORG_ID,
        userId: USER_ID,
        name: 'Nouveau Client',
        email: 'new@client.cm',
        phone: '+237612345678',
        isCustomer: true,
        isSupplier: false,
        signupSource: 'invitation',
        invitedBy: INVITED_BY,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO business_parties');
      expect(sql).toContain('now()');
      expect(sql).toContain(
        'ON CONFLICT (organization_id, user_id)\n         WHERE user_id IS NOT NULL AND archived_at IS NULL\n       DO NOTHING',
      );
      expect(params).toEqual([
        ORG_ID,
        USER_ID,
        'Nouveau Client',
        'new@client.cm',
        '+237612345678',
        true,
        false,
        'invitation',
        INVITED_BY,
      ]);
      expect(result).toEqual(minimal);
    });

    it('signupSource=landing sans invitation', async () => {
      h.queryOne.mockResolvedValue({
        id: PARTY_ID,
        isCustomer: true,
        isSupplier: false,
      });

      await h.repo.createForUser(ctx, {
        organizationId: ORG_ID,
        userId: USER_ID,
        name: 'Nouveau',
        email: null,
        phone: null,
        isCustomer: true,
        isSupplier: false,
        signupSource: 'landing',
        invitedBy: null,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[7]).toBe('landing');
      expect(params[8]).toBeNull();
    });

    it('retourne la fiche active créée par une requête concurrente', async () => {
      const existing = {
        id: PARTY_ID,
        isCustomer: true,
        isSupplier: false,
      };
      h.queryOne.mockResolvedValueOnce(null).mockResolvedValueOnce(existing);

      const result = await h.repo.createForUser(ctx, {
        organizationId: ORG_ID,
        userId: USER_ID,
        name: 'Nouveau',
        email: null,
        phone: null,
        isCustomer: true,
        isSupplier: false,
        signupSource: 'landing',
        invitedBy: null,
      });

      expect(result).toEqual(existing);
      expect(h.queryOne).toHaveBeenCalledTimes(2);
      expect(h.queryOne.mock.calls[1][1]).toContain('archived_at IS NULL');
    });

    it('throws si RETURNING est vide et qu’aucune fiche active ne correspond', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.createForUser(ctx, {
          organizationId: ORG_ID,
          userId: USER_ID,
          name: 'X',
          email: null,
          phone: null,
          isCustomer: true,
          isSupplier: false,
          signupSource: 'landing',
          invitedBy: null,
        }),
      ).rejects.toThrow(
        'business_parties: INSERT sans RETURNING ni fiche active existante',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update — verrou optimiste optionnel
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch name seul (sans verrou)', async () => {
      const row = makeRow({ name: 'Nouveau nom' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, PARTY_ID, {
        name: 'Nouveau nom',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE business_parties');
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).not.toContain('row_version =');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['Nouveau nom', PARTY_ID]);
      expect(result).toEqual(row);
    });

    it('patch avec verrou optimiste (`AND row_version = $N`)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ rowVersion: 2 }));

      await h.repo.update(
        ctx,
        PARTY_ID,
        { name: 'Nouveau nom' },
        1, // expectedRowVersion
      );

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE business_parties');
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain('AND row_version = $3');
      expect(params).toEqual(['Nouveau nom', PARTY_ID, 1]);
    });

    it('patch partiel (name + isCustomer)', async () => {
      h.queryOne.mockResolvedValue(
        makeRow({ name: 'Nouveau', isCustomer: false, isSupplier: true }),
      );

      await h.repo.update(ctx, PARTY_ID, {
        name: 'Nouveau',
        isCustomer: false,
        isSupplier: true,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('is_customer = $2');
      expect(sql).toContain('is_supplier = $3');
      expect(params).toEqual(['Nouveau', false, true, PARTY_ID]);
    });

    it('patch avec `phone = null` (retrait)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ phone: null }));

      await h.repo.update(ctx, PARTY_ID, { phone: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('phone = $1');
      expect(params[0]).toBeNull();
      expect(params[1]).toBe(PARTY_ID);
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, PARTY_ID, {});

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM business_parties');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable (0 rows)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'unknown-uuid', {
        name: 'X',
      });
      expect(result).toBeNull();
    });

    it('retourne null si version périmée (0 rows malgré id valide)', async () => {
      // L'UPDATE a bien tenté avec `AND row_version = $N` mais
      // aucune row ne matche → null. Le service distingue 404 vs 409
      // via un findById préalable.
      h.queryOne.mockResolvedValue(null);

      const result = await h.repo.update(
        ctx,
        PARTY_ID,
        { name: 'X' },
        99, // version obsolète
      );
      expect(result).toBeNull();
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND row_version = $3');
    });

    it('anti-régression : champs immuables JAMAIS dans les SET', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.update(ctx, PARTY_ID, {
        name: 'Test',
        // Champs qui NE DOIVENT PAS apparaître dans le SET — le DTO
        // les exclut par construction, mais on vérifie la défense en
        // profondeur côté SQL.
      });

      const [, sql] = h.queryOne.mock.calls[0];
      // Ces colonnes sont soit posées à l'INSERT, soit gérées par
      // trigger (`bump_row_version`, `set_updated_at`), soit
      // immuables par design (userId, signupSource, invitedBy,
      // signupAt, createdAt, organizationId, archivedAt).
      expect(sql).not.toMatch(/SET[^W]*\borganization_id\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\buser_id\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bsignup_source\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\binvited_by\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bsignup_at\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bcreated_at\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\barchived_at\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\brow_version\s*=/); // géré par trigger
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // archive — soft-delete terminal V1
  // ──────────────────────────────────────────────────────────────────────

  describe('archive', () => {
    it('UPDATE SET archived_at = now() WHERE id = $1 AND archived_at IS NULL', async () => {
      const row = makeRow({
        archivedAt: new Date('2026-02-01T08:00:00Z'),
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.archive(ctx, PARTY_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE business_parties');
      expect(sql).toContain('SET archived_at = now()');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('AND archived_at IS NULL');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([PARTY_ID]);
      expect(result?.archivedAt).toBeInstanceOf(Date);
    });

    it('retourne null si déjà archivé (garde SQL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.archive(ctx, PARTY_ID);
      expect(result).toBeNull();
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND archived_at IS NULL');
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.archive(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete — hard DELETE (usage rare, FK bloquante)
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE id = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, PARTY_ID);

      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM business_parties');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([PARTY_ID]);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'unknown-uuid');
      expect(result).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow soft-delete
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow soft-delete', () => {
    it('le repo n’expose PAS de méthode unarchive() (archivage terminal V1)', () => {
      // L'archivage est terminal — aucune réactivation via l'API.
      // Un ticket admin + UPDATE manuel en base reste possible, mais
      // ce n'est PAS exposé par le repo.
      expect(
        (h.repo as unknown as Record<string, unknown>).unarchive,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode restore() (idem)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).restore,
      ).toBeUndefined();
    });

    it('archive() contient la garde `AND archived_at IS NULL`', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.archive(ctx, PARTY_ID);

      const [, sql] = h.queryOne.mock.calls[0];
      // Anti-régression : sans cette garde, un double-archive
      // réécrirait `archived_at` (perte du timestamp original) —
      // cassant la traçabilité.
      expect(sql).toContain('AND archived_at IS NULL');
    });

    it("create() force `signupSource = 'manual'` et `userId = NULL` (admin only)", async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, {
        name: 'Test',
        isCustomer: true,
        isSupplier: false,
      });

      const [, sql] = h.queryOne.mock.calls[0];
      // Anti-régression : le `create` admin NE DOIT PAS exposer
      // `signupSource` ni `userId` — ces champs sont réservés à
      // `createForUser` (use-cases d'inscription / invitation).
      expect(sql).toContain("'manual'");
      expect(sql).toMatch(/NULL,\s*NULL,\s*NULL/); // user_id, invited_by, signup_at
    });

    it('findByOrgAndUser filtre `archived_at IS NULL` (un tiers archivé n’est pas « déjà inscrit »)', async () => {
      h.queryOne.mockResolvedValue(null);

      await h.repo.findByOrgAndUser(ctx, ORG_ID, USER_ID);

      const [, sql] = h.queryOne.mock.calls[0];
      // Anti-régression : si ce filtre disparaît, l'anti-doublon
      // d'`AcceptInvitationUseCase` rejetterait la ré-acceptation
      // d'une invitation après archivage du tiers précédent.
      expect(sql).toContain('archived_at IS NULL');
    });
  });
});
