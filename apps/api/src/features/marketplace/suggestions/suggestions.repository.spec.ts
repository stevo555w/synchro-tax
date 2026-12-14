/**
 * Rôle : Tests unitaires de `SuggestionsRepository`. `query` et
 * `queryOne` sont espionnés — aucune connexion DB.
 *
 * Couverture :
 *   - findById (3) — happy / not found / autre org
 *   - list (14) — sans filtre / accepted='true' / accepted='false' /
 *     accepted='pending' (IS NULL) / hasSuggestion=true /
 *     hasSuggestion=false / suggestedTypeCode / search escape /
 *     combinés / curseur keyset / curseur malformé → 400 / pagination
 *     / dernière page / ORDER BY
 *   - create (6) — happy 7 params / suggestedTypeCode null (stub) /
 *     confidence null / inputImages [] / suggestedAttributes sérialisé
 *     JSONB / throws si RETURNING vide
 *   - accept (4) — happy / déjà acceptée (accepted IS NULL garde) /
 *     déjà refusée (garde) / not found
 *   - reject (4) — happy / déjà acceptée / déjà refusée / not found
 *   - anti-régression (6) — pas de delete / pas de update générique /
 *     pas de softDisable / accept+reject contiennent WHERE accepted IS
 *     NULL / colonnes input jamais dans SET / DTO input sans champs
 *     décision
 *
 * Total : ~37 tests.
 *
 * Dépend de : ./suggestions.repository.ts, ./suggestions.dto.ts, vitest
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  SuggestionsRepository,
  type SuggestionRow,
} from './suggestions.repository';
import { SuggestProductTypeSchema } from './suggestions.dto';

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
const USER_ID = 'admin-org-uuid';
const SUGG_ID = '44444444-4444-4444-8444-444444444444';

function makeRow(overrides: Partial<SuggestionRow> = {}): SuggestionRow {
  return {
    id: SUGG_ID,
    organizationId: ORG_ID,
    inputText: 'T-shirt coton noir homme taille M',
    inputImages: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
    suggestedTypeCode: 'tshirt',
    suggestedAttributes: { size: 'M', color: '#000000' },
    confidence: '0.87',
    accepted: null,
    acceptedAt: null,
    createdBy: USER_ID,
    createdAt: new Date('2026-03-15T10:28:15Z'),
    ...overrides,
  };
}

interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  repo: SuggestionsRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new SuggestionsRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;

  return { runner, query, queryOne, repo };
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({
      createdAt:
        createdAt instanceof Date ? createdAt.toISOString() : String(createdAt),
      id,
    }),
    'utf-8',
  ).toString('base64url');
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('SuggestionsRepository', () => {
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

      const result = await h.repo.findById(ctx, SUGG_ID);

      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM product_type_suggestions');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('confidence::text');
      expect(sql).toContain('accepted_at');
      expect(params).toEqual([SUGG_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.findById(ctx, 'unknown')).toBeNull();
    });

    it('retourne null si suggestion autre org (RLS)', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.findById(ctx, 'other-org-sugg')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY created_at DESC, id DESC + LIMIT 21', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 20 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([21]);
      expect(nextCursor).toBeNull();
    });

    it("accepted='true' → WHERE accepted = TRUE", async () => {
      await h.repo.list(ctx, { limit: 20, accepted: 'true' });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('accepted = TRUE');
      expect(sql).not.toContain('accepted = $');
    });

    it("accepted='false' → WHERE accepted = FALSE", async () => {
      await h.repo.list(ctx, { limit: 20, accepted: 'false' });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('accepted = FALSE');
    });

    it("accepted='pending' → WHERE accepted IS NULL (PAS = NULL)", async () => {
      await h.repo.list(ctx, { limit: 20, accepted: 'pending' });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('accepted IS NULL');
      // Anti-régression : jamais `= NULL` (toujours false en SQL).
      expect(sql).not.toMatch(/accepted\s*=\s*NULL/);
    });

    it('hasSuggestion=true → suggested_type_code IS NOT NULL', async () => {
      await h.repo.list(ctx, { limit: 20, hasSuggestion: true });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('suggested_type_code IS NOT NULL');
    });

    it('hasSuggestion=false → suggested_type_code IS NULL', async () => {
      await h.repo.list(ctx, { limit: 20, hasSuggestion: false });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('suggested_type_code IS NULL');
    });

    it('suggestedTypeCode → WHERE suggested_type_code = $1', async () => {
      await h.repo.list(ctx, { limit: 20, suggestedTypeCode: 'tshirt' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('suggested_type_code = $1');
      expect(params).toEqual(['tshirt', 21]);
    });

    it('search → ILIKE sur input_text (escape % et _)', async () => {
      await h.repo.list(ctx, { limit: 20, search: 'tshirt_%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`input_text ILIKE $1 ESCAPE '\\'`);
      expect(params[0]).toBe('%tshirt\\_\\%%');
    });

    it('filtres combinés accepted + hasSuggestion + search', async () => {
      await h.repo.list(ctx, {
        limit: 20,
        accepted: 'pending',
        hasSuggestion: true,
        search: 'shirt',
      });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('accepted IS NULL');
      expect(sql).toContain('suggested_type_code IS NOT NULL');
      expect(sql).toContain('input_text ILIKE $1');
    });

    it('curseur keyset (createdAt, id)', async () => {
      const cursor = encodeCursor(new Date('2026-03-15T10:28:15Z'), SUGG_ID);
      await h.repo.list(ctx, { limit: 20, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(created_at, id) < ($1, $2)');
      expect(params).toContain(SUGG_ID);
      expect(params[params.length - 1]).toBe(21);
    });

    it('curseur malformé → BadRequestException (via decodeCursor)', async () => {
      // buildCursorClause → decodeCursor throw sur curseur non base64url.
      await expect(
        h.repo.list(ctx, { limit: 20, cursor: '!!!' }),
      ).rejects.toThrow();
    });

    it('pagination : rows > limit → nextCursor encodé', async () => {
      const rows = Array.from({ length: 21 }, (_, i) =>
        makeRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          createdAt: new Date(
            `2026-03-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
          ),
        }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 20,
      });

      expect(pageRows).toHaveLength(20);
      expect(nextCursor).not.toBeNull();
      const decoded = JSON.parse(
        Buffer.from(nextCursor!, 'base64url').toString('utf-8'),
      );
      expect(decoded.id).toBe(pageRows[19].id);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([makeRow()]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 20 });
      expect(rows).toHaveLength(1);
      expect(nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const input = {
      inputText: 'T-shirt coton noir homme taille M',
      inputImages: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
    };
    const output = {
      suggestedTypeCode: 'tshirt',
      suggestedAttributes: { size: 'M', color: '#000000' },
      confidence: '0.87',
    };

    it('INSERT 7 params, accepted/accepted_at à null par défaut', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, USER_ID, input, output);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO product_type_suggestions');
      expect(sql).toContain('$5::jsonb');
      expect(sql).toContain('$6::numeric');
      expect(sql).toContain('RETURNING');
      expect(params).toHaveLength(7);
      expect(params[0]).toBe(ORG_ID);
      expect(params[1]).toBe('T-shirt coton noir homme taille M');
      expect(params[2]).toEqual(['https://cdn.guc.cm/tmp/suggest-abc.jpg']);
      expect(params[3]).toBe('tshirt');
      expect(params[4]).toBe(JSON.stringify({ size: 'M', color: '#000000' }));
      expect(params[5]).toBe('0.87');
      expect(params[6]).toBe(USER_ID);
      // Anti-régression : accepted/accepted_at JAMAIS dans l'INSERT (NULL par défaut).
      expect(sql).not.toMatch(/accepted\s*=/);
    });

    it('suggestedTypeCode = null (stub IA ou erreur)', async () => {
      h.queryOne.mockResolvedValue(
        makeRow({ suggestedTypeCode: null, confidence: null }),
      );

      await h.repo.create(ctx, ORG_ID, USER_ID, input, {
        suggestedTypeCode: null,
        suggestedAttributes: { __error: 'timeout' },
        confidence: null,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBeNull();
      expect(params[5]).toBeNull();
    });

    it('inputImages vide ([] — classification texte seule)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ inputImages: [] }));

      await h.repo.create(
        ctx,
        ORG_ID,
        USER_ID,
        { inputText: 'Description sans image', inputImages: [] },
        output,
      );

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[2]).toEqual([]);
    });

    it('suggestedAttributes sérialisé JSONB', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, USER_ID, input, {
        suggestedTypeCode: 'tshirt',
        suggestedAttributes: { size: 'M', color: '#000', tags: ['a', 'b'] },
        confidence: '0.92',
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[4]).toBe(
        JSON.stringify({ size: 'M', color: '#000', tags: ['a', 'b'] }),
      );
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);
      await expect(
        h.repo.create(ctx, ORG_ID, USER_ID, input, output),
      ).rejects.toThrow('product_type_suggestions: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // accept
  // ──────────────────────────────────────────────────────────────────────

  describe('accept', () => {
    it('UPDATE accepted = TRUE, accepted_at = now() WHERE id = $1 AND accepted IS NULL', async () => {
      const acceptedRow = makeRow({
        accepted: true,
        acceptedAt: new Date('2026-03-15T10:30:00Z'),
      });
      h.queryOne.mockResolvedValue(acceptedRow);

      const result = await h.repo.accept(ctx, SUGG_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET accepted = TRUE');
      expect(sql).toContain('accepted_at = now()');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('AND accepted IS NULL');
      expect(params).toEqual([SUGG_ID]);
      expect(result).toEqual(acceptedRow);
    });

    it('retourne null si déjà acceptée (garde IS NULL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.accept(ctx, SUGG_ID);
      expect(result).toBeNull();
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND accepted IS NULL');
    });

    it('retourne null si déjà refusée (garde IS NULL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.accept(ctx, SUGG_ID);
      expect(result).toBeNull();
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.accept(ctx, 'unknown')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // reject
  // ──────────────────────────────────────────────────────────────────────

  describe('reject', () => {
    it('UPDATE accepted = FALSE, accepted_at = now() WHERE id = $1 AND accepted IS NULL', async () => {
      const rejectedRow = makeRow({
        accepted: false,
        acceptedAt: new Date('2026-03-15T10:30:00Z'),
      });
      h.queryOne.mockResolvedValue(rejectedRow);

      const result = await h.repo.reject(ctx, SUGG_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET accepted = FALSE');
      expect(sql).toContain('accepted_at = now()');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('AND accepted IS NULL');
      expect(params).toEqual([SUGG_ID]);
      expect(result).toEqual(rejectedRow);
    });

    it('retourne null si déjà acceptée', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.reject(ctx, SUGG_ID)).toBeNull();
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND accepted IS NULL');
    });

    it('retourne null si déjà refusée', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.reject(ctx, SUGG_ID)).toBeNull();
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.reject(ctx, 'unknown')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow', () => {
    it('le repo n’expose PAS de delete() (audit trail)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de update() générique', () => {
      // Pas de PATCH — seulement accept() et reject() comme voies de
      // mutation. L'input reste immuable après INSERT.
      expect(
        (h.repo as unknown as Record<string, unknown>).update,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de softDisable()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).softDisable,
      ).toBeUndefined();
    });

    it('accept() et reject() contiennent WHERE accepted IS NULL', async () => {
      h.queryOne.mockResolvedValue(null);

      await h.repo.accept(ctx, SUGG_ID);
      const acceptSql = h.queryOne.mock.calls[0][1] as string;
      expect(acceptSql).toContain('AND accepted IS NULL');

      h.queryOne.mockClear();
      await h.repo.reject(ctx, SUGG_ID);
      const rejectSql = h.queryOne.mock.calls[0][1] as string;
      expect(rejectSql).toContain('AND accepted IS NULL');
    });

    it('les colonnes input (input_text, suggested_type_code, confidence…) ne sont jamais dans SET', async () => {
      h.queryOne.mockResolvedValue(null);

      await h.repo.accept(ctx, SUGG_ID);
      const acceptSql = h.queryOne.mock.calls[0][1] as string;
      expect(acceptSql).not.toMatch(/SET[^W]*\binput_text\s*=/);
      expect(acceptSql).not.toMatch(/SET[^W]*\binput_images\s*=/);
      expect(acceptSql).not.toMatch(/SET[^W]*\bsuggested_type_code\s*=/);
      expect(acceptSql).not.toMatch(/SET[^W]*\bsuggested_attributes\s*=/);
      expect(acceptSql).not.toMatch(/SET[^W]*\bconfidence\s*=/);
      expect(acceptSql).not.toMatch(/SET[^W]*\borganization_id\s*=/);
      expect(acceptSql).not.toMatch(/SET[^W]*\bcreated_by\s*=/);
      expect(acceptSql).not.toMatch(/SET[^W]*\bcreated_at\s*=/);

      h.queryOne.mockClear();
      await h.repo.reject(ctx, SUGG_ID);
      const rejectSql = h.queryOne.mock.calls[0][1] as string;
      expect(rejectSql).not.toMatch(/SET[^W]*\binput_text\s*=/);
      expect(rejectSql).not.toMatch(/SET[^W]*\bconfidence\s*=/);
    });

    it('DTO SuggestProductTypeSchema n’expose aucun champ de décision', () => {
      const keys = Object.keys(SuggestProductTypeSchema.shape);
      // Champs autorisés : inputText + inputImages uniquement.
      expect(keys.sort()).toEqual(['inputImages', 'inputText'].sort());
      // Anti-régression : accepted, acceptedAt, suggestedTypeCode,
      // suggestedAttributes, confidence NE SONT PAS dans l'input
      // (ils viennent de l'IA, pas de l'utilisateur).
      expect(keys).not.toContain('accepted');
      expect(keys).not.toContain('acceptedAt');
      expect(keys).not.toContain('suggestedTypeCode');
      expect(keys).not.toContain('suggestedAttributes');
      expect(keys).not.toContain('confidence');
    });
  });
});
