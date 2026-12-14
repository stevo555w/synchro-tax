/**
 * Rôle : Tests unitaires du `AccountingEntriesRepository`. Les
 * méthodes héritées de `SqlRepository` (`query`, `queryOne`,
 * `execute`) sont espionnées via `vi.spyOn` — aucune connexion DB,
 * aucun réseau.
 *
 * ⚠️ **Table la plus complexe du module** — 26 colonnes, workflow
 *    append-only après `validated`, curseur **custom** `{d, i}`
 *    (≠ `{createdAt, id}` commun car `entry_date` est un SQL `date`).
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur est construit en test via `Buffer.from(JSON.stringify(...),
 *     'utf-8').toString('base64url')` pour matcher exactement le
 *     format `{d, i}` attendu par `decodeEntryCursor`.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b)
 *     les paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** : happy, not found
 *   - **findByEntryNumber** : happy (triplet unique), not found
 *   - **list** :
 *     - sans filtre : ORDER BY entry_date DESC, id DESC, LIMIT 51
 *     - chaque filtre : kind, status, categoryId, partyId,
 *       entryDateFrom, entryDateTo, q (escape)
 *     - curseur keyset `{d, i}` : WHERE (entry_date, id) < (…, …)
 *     - filtres combinés + curseur
 *     - pagination : rows > limit → nextCursor encodé
 *     - dernière page → nextCursor = null
 *     - page vide → nextCursor = null
 *   - **findPotentialDuplicates** :
 *     - happy path avec `excludeId` fourni
 *     - `partyId = null` → `IS NOT DISTINCT FROM`
 *     - `excludeId = null` → `id IS DISTINCT FROM NULL` (aucune
 *       exclusion, SQL renvoie tout)
 *     - exclut `cancelled`
 *     - retour vide si aucune candidate
 *   - **create** :
 *     - happy path : 15 params dans le bon ordre, `status` hardcodé
 *       `'draft'::entry_status`, casts `::entry_kind` / `::date` /
 *       `::numeric` / `::payment_method`
 *     - throws si RETURNING vide
 *   - **updateDraft** :
 *     - patch entryDate seul : `SET entry_date = $1::date`
 *     - patch amount + currency + FX : `SET amount = $1::numeric`,
 *       `currency = $2`, `exchange_rate = $3::numeric`,
 *       `amount_base = $4::numeric`, `exchange_rate_id = $5`
 *     - patch partyId = null : `SET party_id = $1` (param null)
 *     - body vide → pas d'UPDATE, appelle findById
 *     - retour null si introuvable / non-draft
 *     - anti-régression : `kind`, `entry_number`, `organization_id`,
 *       `status`, `created_by` JAMAIS dans les SET
 *     - clause `AND status = 'draft'::entry_status` présente dans le SQL
 *   - **markValidated** :
 *     - happy : UPDATE SET status='validated', validated_at=now(),
 *       validated_by=$1 WHERE id=$2 AND status='draft'
 *     - retour null si déjà validée / introuvable
 *   - **markCorrected** :
 *     - happy : UPDATE SET status='corrected' WHERE id=$1 AND
 *       status='validated'
 *     - retour null si non-validated
 *   - **markCancelled** :
 *     - happy : UPDATE SET status='cancelled', cancelled_at=now(),
 *       cancelled_by=$1, cancellation_reason=$2 WHERE id=$3 AND
 *       status IN ('validated','corrected')
 *     - retour null si draft ou déjà cancelled
 *   - **anti-régression — workflow append-only** :
 *     - le repo n'expose PAS de `delete()`
 *     - le repo n'expose PAS de `update()` générique (seulement
 *       `updateDraft` avec garde `WHERE status = 'draft'`)
 *     - le repo n'expose PAS de `unvalidate`, `uncancel`
 *
 * Dépend de :
 *   - `./accounting-entries.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  AccountingEntriesRepository,
  type AccountingEntriesRow,
  type CreatePreparedAccountingEntryInput,
} from './accounting-entries.repository';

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
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
const PARTY_ID = '55555555-5555-4555-8555-555555555555';
const USER_ID = '66666666-6666-4666-8666-666666666666';
const FINANCIAL_ACCOUNT_ID = '77777777-7777-4777-8777-777777777777';
const EXCHANGE_RATE_ID = '88888888-8888-4888-8888-888888888888';

/**
 * Row `accounting_entries` factice — écriture `draft`, devise = XAF
 * (= devise org, donc `amount_base = amount`, `exchange_rate = 1`).
 */
function makeRow(
  overrides: Partial<AccountingEntriesRow> = {},
): AccountingEntriesRow {
  return {
    id: ENTRY_ID,
    organizationId: ORG_ID,
    entryNumber: 'TRX-2026-0042',
    kind: 'expense',
    entryDate: '2026-01-15',
    amount: '150000.00',
    currency: 'XAF',
    categoryId: CATEGORY_ID,
    description: 'Achat fournitures bureau',
    paymentMethod: 'mobile_money',
    partyId: null,
    status: 'draft',
    createdBy: USER_ID,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    validatedAt: null,
    validatedBy: null,
    correctsEntryId: null,
    correctionReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    exchangeRate: '1.0000000000',
    amountBase: '150000.00',
    exchangeRateId: null,
    financialAccountId: null,
    journalEntryId: null,
    rowVersion: 1,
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
  repo: AccountingEntriesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new AccountingEntriesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

/**
 * Encode un curseur `{d, i}` au format base64url — doit matcher
 * exactement ce que `decodeEntryCursor` attend.
 */
function encodeEntryCursor(d: string, i: string): string {
  return Buffer.from(JSON.stringify({ d, i }), 'utf-8').toString('base64url');
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingEntriesRepository', () => {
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

      const result = await h.repo.findById(ctx, ENTRY_ID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM accounting_entries');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('entry_date::text');
      expect(params).toEqual([ENTRY_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByEntryNumber — triplet unique (organizationId, entryNumber)
  // ──────────────────────────────────────────────────────────────────────

  describe('findByEntryNumber', () => {
    it('SELECT par triplet (organization_id, entry_number)', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByEntryNumber(
        ctx,
        ORG_ID,
        'TRX-2026-0042',
      );

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM accounting_entries');
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('entry_number = $2');
      expect(sql).toContain('LIMIT 1');
      expect(params).toEqual([ORG_ID, 'TRX-2026-0042']);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByEntryNumber(
        ctx,
        ORG_ID,
        'TRX-9999-9999',
      );
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — paginé keyset (entry_date DESC, id DESC)
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY entry_date DESC, id DESC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY entry_date DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre kind : WHERE kind = $1::entry_kind', async () => {
      await h.repo.list(ctx, { limit: 50, kind: 'expense' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1::entry_kind');
      expect(params).toEqual(['expense', 51]);
    });

    it('filtre status : WHERE status = $1::entry_status', async () => {
      await h.repo.list(ctx, { limit: 50, status: 'validated' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('status = $1::entry_status');
      expect(params).toEqual(['validated', 51]);
    });

    it('filtre categoryId', async () => {
      await h.repo.list(ctx, { limit: 50, categoryId: CATEGORY_ID });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('category_id = $1');
      expect(params).toEqual([CATEGORY_ID, 51]);
    });

    it('filtre partyId', async () => {
      await h.repo.list(ctx, { limit: 50, partyId: PARTY_ID });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('party_id = $1');
      expect(params).toEqual([PARTY_ID, 51]);
    });

    it('filtre entryDateFrom : WHERE entry_date >= $1::date', async () => {
      await h.repo.list(ctx, { limit: 50, entryDateFrom: '2026-01-01' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('entry_date >= $1::date');
      expect(params).toEqual(['2026-01-01', 51]);
    });

    it('filtre entryDateTo : WHERE entry_date <= $1::date', async () => {
      await h.repo.list(ctx, { limit: 50, entryDateTo: '2026-12-31' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('entry_date <= $1::date');
      expect(params).toEqual(['2026-12-31', 51]);
    });

    it('recherche q : ILIKE sur description + entry_number (escape)', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'fourniture%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`description ILIKE $1 ESCAPE '\\'`);
      expect(sql).toContain(`entry_number ILIKE $1 ESCAPE '\\'`);
      expect(params[0]).toBe('%fourniture\\%%');
    });

    it('curseur {d, i} : WHERE (entry_date, id) < ($1::date, $2::uuid)', async () => {
      const cursor = encodeEntryCursor('2026-01-15', ENTRY_ID);

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(/\(entry_date, id\) < \(\$\d+::date, \$\d+::uuid\)/);
      expect(params[params.length - 1]).toBe(51);
      expect(params).toContain('2026-01-15');
      expect(params).toContain(ENTRY_ID);
    });

    it('filtres combinés kind + status + plage de dates + curseur', async () => {
      const cursor = encodeEntryCursor('2026-01-15', ENTRY_ID);

      await h.repo.list(ctx, {
        limit: 50,
        kind: 'expense',
        status: 'validated',
        entryDateFrom: '2026-01-01',
        entryDateTo: '2026-12-31',
        cursor,
      });

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1::entry_kind');
      expect(sql).toContain('status = $2::entry_status');
      expect(sql).toContain('entry_date >= $3::date');
      expect(sql).toContain('entry_date <= $4::date');
      expect(sql).toMatch(/\(entry_date, id\) < /);
    });

    it('pagination : rows > limit → nextCursor encodé {d, i}', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          entryDate: '2026-01-15',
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
      expect(decoded.d).toBe('2026-01-15');
      expect(decoded.i).toBe(pageRows[49].id);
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
  // findPotentialDuplicates
  // ──────────────────────────────────────────────────────────────────────

  describe('findPotentialDuplicates', () => {
    it('happy : entry_date ±1j, amount, kind, party_id, excludeId fourni', async () => {
      h.query.mockResolvedValue([]);

      await h.repo.findPotentialDuplicates(
        ctx,
        ORG_ID,
        '2026-01-15',
        '150000.00',
        'expense',
        PARTY_ID,
        ENTRY_ID,
      );

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain(`entry_date BETWEEN ($2::date - INTERVAL '1 day')`);
      expect(sql).toContain(`AND ($2::date + INTERVAL '1 day')`);
      expect(sql).toContain('amount = $3::numeric');
      expect(sql).toContain('kind = $4::entry_kind');
      expect(sql).toContain('party_id IS NOT DISTINCT FROM $5::uuid');
      expect(sql).toContain(`status <> 'cancelled'::entry_status`);
      expect(sql).toContain('id IS DISTINCT FROM $6::uuid');
      expect(params).toEqual([
        ORG_ID,
        '2026-01-15',
        '150000.00',
        'expense',
        PARTY_ID,
        ENTRY_ID,
      ]);
    });

    it('party_id = null : IS NOT DISTINCT FROM null (matche null)', async () => {
      h.query.mockResolvedValue([]);

      await h.repo.findPotentialDuplicates(
        ctx,
        ORG_ID,
        '2026-01-15',
        '150000.00',
        'expense',
        null,
        null,
      );

      const [, , params] = h.query.mock.calls[0];
      expect(params[4]).toBeNull();
      expect(params[5]).toBeNull();
    });

    it('excludeId = null → id IS DISTINCT FROM NULL → aucune exclusion', async () => {
      h.query.mockResolvedValue([]);

      await h.repo.findPotentialDuplicates(
        ctx,
        ORG_ID,
        '2026-01-15',
        '150000.00',
        'expense',
        PARTY_ID,
        null,
      );

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('id IS DISTINCT FROM $6::uuid');
    });

    it('retourne les rows candidates si présentes', async () => {
      const rows = [
        makeRow(),
        makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.findPotentialDuplicates(
        ctx,
        ORG_ID,
        '2026-01-15',
        '150000.00',
        'expense',
        null,
        null,
      );

      expect(result).toHaveLength(2);
    });

    it('retourne [] si aucune candidate', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.findPotentialDuplicates(
        ctx,
        ORG_ID,
        '2026-01-15',
        '150000.00',
        'expense',
        null,
        null,
      );
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const preparedInput: CreatePreparedAccountingEntryInput = {
      entryNumber: 'TRX-2026-0042',
      createdBy: USER_ID,
      kind: 'expense',
      entryDate: '2026-01-15',
      amount: '150000.00',
      currency: 'XAF',
      categoryId: CATEGORY_ID,
      description: 'Achat fournitures bureau',
      paymentMethod: 'mobile_money',
      partyId: null,
      exchangeRate: '1.0000000000',
      amountBase: '150000.00',
      exchangeRateId: null,
      financialAccountId: null,
    };

    it('INSERT 15 params, status hardcodé draft, casts explicites', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, ORG_ID, preparedInput);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO accounting_entries');
      expect(sql).toContain("'draft'::entry_status");
      expect(sql).toContain('$3::entry_kind');
      expect(sql).toContain('$4::date');
      expect(sql).toContain('$5::numeric');
      expect(sql).toContain('$9::payment_method');
      expect(sql).toContain('$12::numeric');
      expect(sql).toContain('$13::numeric');
      expect(sql).toContain('RETURNING');
      expect(params).toHaveLength(15);
      expect(params[0]).toBe(ORG_ID);
      expect(params[1]).toBe('TRX-2026-0042');
      expect(params[2]).toBe('expense');
      expect(params[3]).toBe('2026-01-15');
      expect(params[4]).toBe('150000.00');
      expect(params[10]).toBe(USER_ID); // createdBy
      expect(result).toEqual(row);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(h.repo.create(ctx, ORG_ID, preparedInput)).rejects.toThrow(
        'accounting_entries: INSERT sans RETURNING',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // updateDraft
  // ──────────────────────────────────────────────────────────────────────

  describe('updateDraft', () => {
    it('patch entryDate seul : SET entry_date = $1::date, WHERE id=$2 AND status=draft', async () => {
      const row = makeRow({ entryDate: '2026-02-01' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.updateDraft(ctx, ENTRY_ID, {
        entryDate: '2026-02-01',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE accounting_entries');
      expect(sql).toContain('SET entry_date = $1::date');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain("AND status = 'draft'::entry_status");
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['2026-02-01', ENTRY_ID]);
      expect(result).toEqual(row);
    });

    it('patch amount + currency + FX : tous les SET présents', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.updateDraft(ctx, ENTRY_ID, {
        amount: '200000.00',
        currency: 'EUR',
        exchangeRate: '655.9570000000',
        amountBase: '131191400.00',
        exchangeRateId: EXCHANGE_RATE_ID,
      });

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('amount = $1::numeric');
      expect(sql).toContain('currency = $2');
      expect(sql).toContain('exchange_rate = $3::numeric');
      expect(sql).toContain('amount_base = $4::numeric');
      expect(sql).toContain('exchange_rate_id = $5');
    });

    it('patch partyId=null (retrait) : SET party_id = $1 (param null)', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.updateDraft(ctx, ENTRY_ID, { partyId: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('party_id = $1');
      expect(params[0]).toBeNull();
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.updateDraft(ctx, ENTRY_ID, {});

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM accounting_entries');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable / non-draft (garde SQL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.updateDraft(ctx, 'unknown-uuid', {
        description: 'X',
      });
      expect(result).toBeNull();
    });

    it('anti-régression : `kind`, `entry_number`, `organization_id`, `status`, `created_by` JAMAIS dans les SET', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.updateDraft(ctx, ENTRY_ID, {
        description: 'Nouvelle description',
      });

      const [, sql] = h.queryOne.mock.calls[0];
      // Le SET ne doit jamais toucher aux champs immuables
      expect(sql).not.toMatch(/SET[^W]*\bkind\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bentry_number\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\borganization_id\s*=/);
      // `status` est dans le WHERE (garde) mais JAMAIS dans le SET
      expect(sql).not.toMatch(/SET[^W]*\bstatus\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bcreated_by\s*=/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // markValidated
  // ──────────────────────────────────────────────────────────────────────

  describe('markValidated', () => {
    it('UPDATE draft → validated, WHERE status = draft (idempotence)', async () => {
      const row = makeRow({
        status: 'validated',
        validatedAt: new Date('2026-01-20T10:00:00Z'),
        validatedBy: USER_ID,
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.markValidated(ctx, ENTRY_ID, USER_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE accounting_entries');
      expect(sql).toContain("SET status = 'validated'::entry_status");
      expect(sql).toContain('validated_at = now()');
      expect(sql).toContain('validated_by = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain("AND status = 'draft'::entry_status");
      expect(params).toEqual([USER_ID, ENTRY_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si déjà validée / introuvable (garde SQL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.markValidated(ctx, ENTRY_ID, USER_ID);
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // markCorrected
  // ──────────────────────────────────────────────────────────────────────

  describe('markCorrected', () => {
    it('UPDATE validated → corrected, WHERE status = validated', async () => {
      const row = makeRow({ status: 'corrected' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.markCorrected(ctx, ENTRY_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE accounting_entries');
      expect(sql).toContain("SET status = 'corrected'::entry_status");
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain("AND status = 'validated'::entry_status");
      expect(params).toEqual([ENTRY_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si statut ≠ validated', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.markCorrected(ctx, ENTRY_ID);
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // markCancelled
  // ──────────────────────────────────────────────────────────────────────

  describe('markCancelled', () => {
    it('UPDATE validated|corrected → cancelled avec trace complète', async () => {
      const row = makeRow({
        status: 'cancelled',
        cancelledAt: new Date('2026-01-22T10:00:00Z'),
        cancelledBy: USER_ID,
        cancellationReason: 'Doublon détecté',
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.markCancelled(
        ctx,
        ENTRY_ID,
        USER_ID,
        'Doublon détecté',
      );

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE accounting_entries');
      expect(sql).toContain("SET status = 'cancelled'::entry_status");
      expect(sql).toContain('cancelled_at = now()');
      expect(sql).toContain('cancelled_by = $1');
      expect(sql).toContain('cancellation_reason = $2');
      expect(sql).toContain('WHERE id = $3');
      expect(sql).toContain('AND status IN (');
      expect(sql).toContain("'validated'::entry_status");
      expect(sql).toContain("'corrected'::entry_status");
      expect(params).toEqual([USER_ID, 'Doublon détecté', ENTRY_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si draft ou déjà cancelled (garde SQL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.markCancelled(
        ctx,
        ENTRY_ID,
        USER_ID,
        'Motif',
      );
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow append-only
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow append-only', () => {
    it('le repo n’expose PAS de méthode delete() (interdit par workflow)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode update() générique (uniquement updateDraft)', () => {
      // update() sans garde `WHERE status = 'draft'` permettrait de
      // modifier une écriture validée — violation du workflow.
      expect(
        (h.repo as unknown as Record<string, unknown>).update,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode unvalidate() (validated est immuable)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).unvalidate,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode uncancel() (cancelled est terminal)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).uncancel,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode uncorrect() (corrected est terminal)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).uncorrect,
      ).toBeUndefined();
    });

    it("updateDraft contient la garde `AND status = 'draft'::entry_status` dans le SQL", async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.updateDraft(ctx, ENTRY_ID, { description: 'X' });

      const [, sql] = h.queryOne.mock.calls[0];
      // Cette garde est LA protection contre les modifications post-validation.
      // Si elle disparaît, un UPDATE sur une écriture `validated` réussirait
      // silencieusement côté repo (le trigger DB le rejetterait, mais
      // l'intention défensive doit rester dans le SQL).
      expect(sql).toContain("AND status = 'draft'::entry_status");
    });
  });
});
