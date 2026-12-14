/**
 * Rôle : Tests unitaires du `AccountingCategoriesRepository`. Les
 * méthodes héritées de `SqlRepository` (`query`, `queryOne`,
 * `execute`) sont espionnées via `vi.spyOn` — aucune connexion DB,
 * aucun réseau.
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur est construit en test via `encodeCursor` (fonction
 *     réelle importée) pour garantir le round-trip.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b) les
 *     paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** : happy, not found
 *   - **findByCode** :
 *     - happy : WHERE triplet (organizationId, kind, code)
 *     - not found
 *     - vérifie le cast `$2::entry_kind`
 *   - **list** :
 *     - sans filtre : ORDER BY created_at DESC, id DESC, LIMIT 51
 *     - filtre kind : WHERE kind = $1::entry_kind
 *     - filtre isActive=true : WHERE is_active = $1
 *     - filtre isActive=false : WHERE is_active = $1
 *     - recherche q : ILIKE sur label + code (escape)
 *     - curseur keyset
 *     - filtres combinés + curseur
 *     - pagination : rows > limit → nextCursor encodé
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **create** :
 *     - happy path : INSERT métier et configuration comptable
 *     - isActive=false explicite
 *     - throws si RETURNING vide
 *   - **update** :
 *     - patch label : SET label = $1, WHERE id = $2
 *     - patch isActive : SET is_active = $1, WHERE id = $2
 *     - body vide → pas d'UPDATE, appelle findById
 *     - retour null si introuvable
 *     - anti-régression : `code` et `kind` JAMAIS dans les SET
 *   - **delete** :
 *     - happy : DELETE WHERE id = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *
 * Dépend de :
 *   - `./accounting-categories.repository.ts`
 *   - `apps/api/src/common/pagination/cursor.ts` (`encodeCursor`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCursor } from '../../../common/pagination/cursor';
import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  AccountingCategoriesRepository,
  type AccountingCategoriesRow,
} from './accounting-categories.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant org-scoped — `organizationIds` contient l'org active. */
function makeCtx(): TenantContext {
  return {
    userId: 'admin-org-uuid',
    organizationIds: ['11111111-1111-4111-8111-111111111111'],
  };
}

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_ID = '22222222-2222-4222-8222-222222222222';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';

/** Row `accounting_categories` factice — catégorie `income`. */
function makeRow(
  overrides: Partial<AccountingCategoriesRow> = {},
): AccountingCategoriesRow {
  return {
    id: CATEGORY_ID,
    organizationId: ORG_ID,
    isSystem: false,
    kind: 'income',
    code: 'sales_food',
    label: 'Ventes restauration',
    defaultAccountNumber: null,
    accountClass: null,
    description: null,
    counterpartyAccountNumber: null,
    ledgerKind: null,
    isActive: true,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: AccountingCategoriesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new AccountingCategoriesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingCategoriesRepository', () => {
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

      const result = await h.repo.findById(ctx, CATEGORY_ID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM accounting_categories');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toMatch(/default_account_number\s+AS "defaultAccountNumber"/);
      expect(sql).toMatch(/account_class\s+AS "accountClass"/);
      expect(sql).toMatch(
        /counterparty_account_number\s+AS "counterpartyAccountNumber"/,
      );
      expect(sql).toMatch(/ledger_kind::text\s+AS "ledgerKind"/);
      expect(params).toEqual([CATEGORY_ID]);
      expect(result).toEqual(row);
    });

    describe('findByIdForPlatform', () => {
      it('inclut le nom résolu de l’organisation dans le détail plateforme', async () => {
        const row = makeRow({
          organizationName: 'Organisation de démonstration',
        });
        h.queryOne.mockResolvedValue(row);

        const result = await h.repo.findByIdForPlatform(ctx, CATEGORY_ID);

        const [, sql, params] = h.queryOne.mock.calls[0];
        expect(sql).toContain('AS "organizationName"');
        expect(sql).toContain('FROM organizations o');
        expect(params).toEqual([CATEGORY_ID]);
        expect(result).toEqual(row);
      });
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode — triplet unique (organizationId, kind, code)
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('SELECT par triplet (organization_id, kind, code)', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(
        ctx,
        ORG_ID,
        'income',
        'sales_food',
      );

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM accounting_categories');
      expect(sql).toContain('organization_id = $1 OR is_system');
      expect(sql).toContain('kind = $2::entry_kind');
      expect(sql).toContain('code = $3');
      expect(sql).toContain('LIMIT 1');
      expect(params).toEqual([ORG_ID, 'income', 'sales_food']);
      expect(result).toEqual(row);
    });

    it('cast `::entry_kind` sur $2', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.findByCode(ctx, ORG_ID, 'expense', 'supplies_office');

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('$2::entry_kind');
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(
        ctx,
        ORG_ID,
        'income',
        'unknown_code',
      );
      expect(result).toBeNull();
    });

    it('orgId différent → 2 lookups distincts', async () => {
      h.queryOne
        .mockResolvedValueOnce(makeRow())
        .mockResolvedValueOnce(makeRow({ organizationId: OTHER_ORG_ID }));

      await h.repo.findByCode(ctx, ORG_ID, 'income', 'sales_food');
      await h.repo.findByCode(ctx, OTHER_ORG_ID, 'income', 'sales_food');

      expect(h.queryOne.mock.calls[0][2]).toEqual([
        ORG_ID,
        'income',
        'sales_food',
      ]);
      expect(h.queryOne.mock.calls[1][2]).toEqual([
        OTHER_ORG_ID,
        'income',
        'sales_food',
      ]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — paginé keyset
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

    it('filtre kind : WHERE kind = $1::entry_kind', async () => {
      await h.repo.list(ctx, { limit: 50, kind: 'income' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1::entry_kind');
      expect(params).toEqual(['income', 51]);
    });

    it('filtre isActive=true : WHERE is_active = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isActive: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtre isActive=false : WHERE is_active = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isActive: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([false, 51]);
    });

    it('filtre les catégories système dans la liste organisationnelle', async () => {
      await h.repo.list(ctx, { limit: 50, scopeKind: 'system' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_system = TRUE');
      expect(params).toEqual([51]);
    });

    it('filtre sur la classe et le type de compte du grand livre', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        accountClass: 4,
        ledgerKind: 'asset',
      });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('account_class = $1');
      expect(sql).toContain('ledger_kind = $2::ledger_account_kind');
      expect(params).toEqual([4, 'asset', 51]);
    });

    it('recherche q : tous les champs textuels avec escape', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'vente%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`label ILIKE $1 ESCAPE '\\'`);
      expect(sql).toContain(`code ILIKE $1 ESCAPE '\\'`);
      expect(sql).toContain(`COALESCE(description, '') ILIKE $1 ESCAPE '\\'`);
      expect(sql).toContain(
        `COALESCE(default_account_number, '') ILIKE $1 ESCAPE '\\'`,
      );
      expect(sql).toContain(
        `COALESCE(counterparty_account_number, '') ILIKE $1 ESCAPE '\\'`,
      );
      expect(params[0]).toBe('%vente\\%%');
    });

    it('curseur keyset : WHERE (created_at, id) < (cursor)', async () => {
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-15T00:00:00Z'),
        id: CATEGORY_ID,
      });

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(/created_at/);
      expect(sql).toMatch(/id/);
      expect(params[params.length - 1]).toBe(51);
      expect(params).toContain(CATEGORY_ID);
    });

    it('filtres combinés kind + isActive + curseur', async () => {
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        id: CATEGORY_ID,
      });

      await h.repo.list(ctx, {
        limit: 50,
        kind: 'expense',
        isActive: true,
        cursor,
      });

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1::entry_kind');
      expect(sql).toContain('is_active = $2');
      expect(sql).toMatch(/created_at/);
    });

    it('pagination : rows > limit → nextCursor encodé base64url', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          createdAt: new Date(Date.UTC(2026, 0, i + 1)),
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
      h.query.mockResolvedValue([
        makeRow(),
        makeRow({ id: CATEGORY_ID + 'x' }),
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

    it('listForPlatform filtre portée et organisation', async () => {
      h.query.mockResolvedValue([]);

      await h.repo.listForPlatform(ctx, {
        limit: 25,
        scopeKind: 'organization',
        organizationId: OTHER_ORG_ID,
      });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_system = FALSE');
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('AS "organizationName"');
      expect(params).toEqual([OTHER_ORG_ID, 26]);
    });

    it('listForPlatform filtre les catégories système', async () => {
      h.query.mockResolvedValue([]);

      await h.repo.listForPlatform(ctx, {
        limit: 25,
        scopeKind: 'system',
      });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_system = TRUE');
      expect(sql).toContain('AS "organizationName"');
      expect(params).toEqual([26]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT les champs de catégorie et leurs paramètres comptables', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, ORG_ID, {
        kind: 'income',
        code: 'sales_food',
        label: 'Ventes restauration',
        isActive: true,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO accounting_categories');
      expect(sql).toContain(
        'default_account_number, account_class, description',
      );
      expect(sql).toContain('counterparty_account_number, ledger_kind');
      expect(sql).toContain('$1, FALSE, $2::entry_kind');
      expect(sql).toContain('$10::ledger_account_kind');
      expect(sql).toContain('$2::entry_kind');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        ORG_ID,
        'income',
        'sales_food',
        'Ventes restauration',
        true,
        null,
        null,
        null,
        null,
        null,
      ]);
      expect(result).toEqual(row);
    });

    it('transmet la configuration comptable fournie', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, {
        kind: 'income',
        code: 'sales_food',
        label: 'Ventes restauration',
        defaultAccountNumber: '4110',
        accountClass: 4,
        description: 'Ventes aux clients.',
        counterpartyAccountNumber: '7010',
        ledgerKind: 'income',
        isActive: true,
      });

      expect(h.queryOne.mock.calls[0][2]).toEqual([
        ORG_ID,
        'income',
        'sales_food',
        'Ventes restauration',
        true,
        '4110',
        4,
        'Ventes aux clients.',
        '7010',
        'income',
      ]);
    });

    it('isActive=false explicite (création désactivée)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));

      await h.repo.create(ctx, ORG_ID, {
        kind: 'expense',
        code: 'legacy',
        label: 'Catégorie legacy',
        isActive: false,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[4]).toBe(false);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, ORG_ID, {
          kind: 'income',
          code: 'test',
          label: 'Test',
          isActive: true,
        }),
      ).rejects.toThrow('accounting_categories: INSERT sans RETURNING');
    });

    it('crée une catégorie système sans organisation', async () => {
      const row = makeRow({ organizationId: null, isSystem: true });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.createForPlatform(ctx, {
        kind: 'income',
        code: 'system_sales',
        label: 'Ventes',
        isActive: true,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('organization_id, is_system, kind');
      expect(sql).toContain('$9::ledger_account_kind');
      expect(params).toEqual([
        'income',
        'system_sales',
        'Ventes',
        true,
        null,
        null,
        null,
        null,
        null,
      ]);
      expect(result).toEqual(row);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch label : SET label = $1, WHERE id = $2', async () => {
      const row = makeRow({ label: 'Ventes restauration (MAJ)' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, CATEGORY_ID, {
        label: 'Ventes restauration (MAJ)',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE accounting_categories');
      expect(sql).toContain('SET label = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['Ventes restauration (MAJ)', CATEGORY_ID]);
      expect(result).toEqual(row);
    });

    it('patch isActive : SET is_active = $1, WHERE id = $2', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));

      await h.repo.update(ctx, CATEGORY_ID, { isActive: false });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET is_active = $1');
      expect(params).toEqual([false, CATEGORY_ID]);
    });

    it('patch les propriétés comptables, y compris les valeurs nulles', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.update(ctx, CATEGORY_ID, {
        defaultAccountNumber: null,
        accountClass: null,
        description: 'Nouvelle description',
        counterpartyAccountNumber: null,
        ledgerKind: 'expense',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('default_account_number = $1');
      expect(sql).toContain('account_class = $2');
      expect(sql).toContain('description = $3');
      expect(sql).toContain('counterparty_account_number = $4');
      expect(sql).toContain('ledger_kind = $5::ledger_account_kind');
      expect(params).toEqual([
        null,
        null,
        'Nouvelle description',
        null,
        'expense',
        CATEGORY_ID,
      ]);
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, CATEGORY_ID, {});

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM accounting_categories');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('retourne null si la catégorie est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'unknown-uuid', {
        label: 'Test',
      });
      expect(result).toBeNull();
    });

    it('anti-régression : `code` et `kind` JAMAIS dans les SET', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.update(ctx, CATEGORY_ID, { label: 'Test' });

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toMatch(/SET[^W]*\bcode\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bkind\s*=/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE id = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, CATEGORY_ID);

      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM accounting_categories');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([CATEGORY_ID]);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'unknown-uuid');
      expect(result).toBe(false);
    });
  });
});
