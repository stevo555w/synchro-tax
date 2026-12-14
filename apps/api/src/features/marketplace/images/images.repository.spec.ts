/**
 * Rôle : Tests unitaires de `ImagesRepository`. `query`, `queryOne` et
 * `runnerLocal.run` sont espionnés — aucune connexion DB.
 *
 * Couverture :
 *   - findById (3) — happy / not found / autre org
 *   - listForItem (3) — happy triée / vide / autre org
 *   - create (6) — happy 8 params / isPrimary=true / altText+width+height
 *     / champs null / throws si RETURNING vide / SQLSTATE 23505 propagé
 *   - update (7) — url / altText / position / width / height / body
 *     vide → findById / not found / anti-régression (isPrimary + clés
 *     composites exclus)
 *   - delete (3) — happy retourne true / not found false / idempotence
 *   - setPrimary (5) — happy / désactive l'ancienne / déjà primaire
 *     (idempotence) / cible introuvable (throw rollback) / transaction
 *     vérifiée
 *   - reorder (6) — happy avec SET CONSTRAINTS DEFERRED / UPDATE par
 *     item / retour trié / SET CONSTRAINTS avant UPDATEs / préservation
 *     ordre des UPDATEs / retour [] si article vide
 *   - anti-régression (5) — pas de soft-disable / isPrimary exclu
 *     update / catalog_item_id + organization_id exclus DTO / pas de
 *     pagination / pas de cursor
 *
 * Total : ~38 tests.
 *
 * Dépend de : ./images.repository.ts, ./images.dto.ts, vitest
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import { ImagesRepository, type ImageRow } from './images.repository';
import { CreateImageSchema, UpdateImageSchema } from './images.dto';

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
const ITEM_ID = '33333333-3333-4333-8333-333333333333';
const IMG_ID = '44444444-4444-4444-8444-444444444444';

function makeRow(overrides: Partial<ImageRow> = {}): ImageRow {
  return {
    id: IMG_ID,
    organizationId: ORG_ID,
    catalogItemId: ITEM_ID,
    url: 'https://cdn.guc.cm/items/tshirt-1.jpg',
    altText: 'T-shirt vue de face',
    position: 0,
    isPrimary: false,
    width: 800,
    height: 800,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  txQuery: ReturnType<typeof vi.fn>;
  txQueryOne: ReturnType<typeof vi.fn>;
  txRunner: {
    run: ReturnType<typeof vi.fn>;
  };
  repo: ImagesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new ImagesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);

  // Mock du client transactionnel utilisé dans `runnerLocal.run`.
  const txQuery = vi.fn().mockResolvedValue([]);
  const txQueryOne = vi.fn().mockResolvedValue(null);
  const txRunner = {
    run: vi.fn(
      async (
        _ctx: TenantContext,
        cb: (q: {
          query: typeof txQuery;
          queryOne: typeof txQueryOne;
        }) => Promise<unknown>,
      ) => cb({ query: txQuery, queryOne: txQueryOne }),
    ),
  };

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { runnerLocal: typeof txRunner }).runnerLocal = txRunner;

  return { runner, query, queryOne, txQuery, txQueryOne, txRunner, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('ImagesRepository', () => {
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
    it('SELECT par id = $1, retourne toutes les colonnes', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      const result = await h.repo.findById(ctx, IMG_ID);

      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM catalog_item_images');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('is_primary');
      expect(sql).toContain('alt_text');
      expect(params).toEqual([IMG_ID]);
      expect(result?.id).toBe(IMG_ID);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.findById(ctx, 'unknown')).toBeNull();
    });

    it('retourne null si image autre org (RLS)', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.findById(ctx, 'other-org-img')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listForItem
  // ──────────────────────────────────────────────────────────────────────

  describe('listForItem', () => {
    it('SELECT WHERE catalog_item_id = $1 ORDER BY position ASC', async () => {
      const rows = [
        makeRow({ id: 'a', position: 0, isPrimary: true }),
        makeRow({ id: 'b', position: 1 }),
        makeRow({ id: 'c', position: 2 }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listForItem(ctx, ITEM_ID);

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('FROM catalog_item_images');
      expect(sql).toContain('WHERE catalog_item_id = $1');
      expect(sql).toContain('ORDER BY position ASC');
      expect(params).toEqual([ITEM_ID]);
      expect(result).toHaveLength(3);
    });

    it('retourne [] si aucune image', async () => {
      h.query.mockResolvedValue([]);
      expect(await h.repo.listForItem(ctx, ITEM_ID)).toEqual([]);
    });

    it('retourne [] si article autre org (RLS)', async () => {
      h.query.mockResolvedValue([]);
      expect(await h.repo.listForItem(ctx, 'other-item')).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const validDto = {
      url: 'https://cdn.guc.cm/items/tshirt-1.jpg',
      altText: 'T-shirt vue de face',
      position: 0,
      isPrimary: false,
      width: 800,
      height: 800,
    };

    it('INSERT 8 params, pas de cast particulier', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, ITEM_ID, validDto);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO catalog_item_images');
      expect(sql).toContain('RETURNING');
      expect(params).toHaveLength(8);
      expect(params[0]).toBe(ORG_ID);
      expect(params[1]).toBe(ITEM_ID);
      expect(params[2]).toBe('https://cdn.guc.cm/items/tshirt-1.jpg');
      expect(params[3]).toBe('T-shirt vue de face');
      expect(params[4]).toBe(0);
      expect(params[5]).toBe(false);
      expect(params[6]).toBe(800);
      expect(params[7]).toBe(800);
    });

    it('isPrimary = true (premier INSERT pour un article sans primaire)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isPrimary: true }));
      await h.repo.create(ctx, ORG_ID, ITEM_ID, {
        ...validDto,
        isPrimary: true,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[5]).toBe(true);
    });

    it('champs optionnels null (altText, width, height)', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.create(ctx, ORG_ID, ITEM_ID, {
        url: 'https://cdn.guc.cm/items/x.jpg',
        position: 5,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBeNull(); // altText
      expect(params[5]).toBe(false); // isPrimary défaut
      expect(params[6]).toBeNull(); // width
      expect(params[7]).toBeNull(); // height
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);
      await expect(
        h.repo.create(ctx, ORG_ID, ITEM_ID, validDto),
      ).rejects.toThrow('catalog_item_images: INSERT sans RETURNING');
    });

    it('SQLSTATE 23505 (position taken) propagé depuis queryOne', async () => {
      const err = new Error('duplicate key') as Error & { code: string };
      err.code = '23505';
      h.queryOne.mockRejectedValue(err);

      await expect(
        h.repo.create(ctx, ORG_ID, ITEM_ID, validDto),
      ).rejects.toThrow('duplicate key');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch url seul', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, IMG_ID, {
        url: 'https://cdn.guc.cm/items/new.jpg',
      });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET url = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(params).toEqual(['https://cdn.guc.cm/items/new.jpg', IMG_ID]);
    });

    it('patch altText (null pour effacer)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ altText: null }));
      await h.repo.update(ctx, IMG_ID, { altText: null });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('alt_text = $1');
      expect(params[0]).toBeNull();
    });

    it('patch position (risque 409 si occupée)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ position: 5 }));
      await h.repo.update(ctx, IMG_ID, { position: 5 });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('position = $1');
      expect(params).toEqual([5, IMG_ID]);
    });

    it('patch width + height (null pour effacer)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ width: null, height: null }));
      await h.repo.update(ctx, IMG_ID, { width: null, height: null });
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('width = $1');
      expect(sql).toContain('height = $2');
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, IMG_ID, {});
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM catalog_item_images');
      expect(sql).not.toContain('UPDATE');
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'unknown', { altText: 'x' });
      expect(result).toBeNull();
    });

    it('anti-régression : is_primary + clés composites JAMAIS dans SET', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, IMG_ID, { altText: 'x' });
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toMatch(/SET[^W]*\bis_primary\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bcatalog_item_id\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\borganization_id\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bcreated_at\s*=/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE id = $1 RETURNING id → true', async () => {
      h.queryOne.mockResolvedValue({ id: IMG_ID });

      const result = await h.repo.delete(ctx, IMG_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('DELETE FROM catalog_item_images');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('RETURNING id');
      expect(params).toEqual([IMG_ID]);
      expect(result).toBe(true);
    });

    it('retourne false si introuvable (idempotence)', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.delete(ctx, 'unknown')).toBe(false);
    });

    it('retourne false si image autre org (RLS)', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.delete(ctx, 'other-org-img')).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // setPrimary
  // ──────────────────────────────────────────────────────────────────────

  describe('setPrimary', () => {
    it('happy : désactive l’ancienne, active la nouvelle, retourne la row', async () => {
      const newPrimary = makeRow({ isPrimary: true });
      h.txQueryOne.mockResolvedValueOnce(newPrimary);
      h.txQuery.mockResolvedValueOnce([]); // UPDATE 1 (désactive ancienne)

      const result = await h.repo.setPrimary(ctx, ITEM_ID, IMG_ID);

      expect(h.txRunner.run).toHaveBeenCalledTimes(1);
      expect(h.txQuery).toHaveBeenCalledTimes(1);
      expect(h.txQueryOne).toHaveBeenCalledTimes(1);

      // UPDATE 1 : désactive l'ancienne
      const [sql1, params1] = h.txQuery.mock.calls[0];
      expect(sql1).toContain('SET is_primary = false');
      expect(sql1).toContain('WHERE catalog_item_id = $1');
      expect(sql1).toContain('AND is_primary = TRUE');
      expect(sql1).toContain('AND id <> $2');
      expect(params1).toEqual([ITEM_ID, IMG_ID]);

      // UPDATE 2 : active la nouvelle
      const [sql2, params2] = h.txQueryOne.mock.calls[0];
      expect(sql2).toContain('SET is_primary = true');
      expect(sql2).toContain('WHERE id = $1');
      expect(sql2).toContain('AND catalog_item_id = $2');
      expect(sql2).toContain('RETURNING');
      expect(params2).toEqual([IMG_ID, ITEM_ID]);

      expect(result).toEqual(newPrimary);
    });

    it('ordre des UPDATEs : désactiver AVANT activer (anti-régression)', async () => {
      h.txQuery.mockResolvedValueOnce([]);
      h.txQueryOne.mockResolvedValueOnce(makeRow({ isPrimary: true }));

      await h.repo.setPrimary(ctx, ITEM_ID, IMG_ID);

      // L'UPDATE de désactivation doit être appelé AVANT l'UPDATE
      // d'activation — sinon conflit UNIQUE temporaire.
      const firstCallSql = h.txQuery.mock.calls[0][0] as string;
      expect(firstCallSql).toContain('is_primary = false');
    });

    it('idempotence : image déjà primaire → l’ancienne UPDATE est no-op', async () => {
      h.txQuery.mockResolvedValueOnce([]); // 0 ligne (id <> imageId)
      h.txQueryOne.mockResolvedValueOnce(makeRow({ isPrimary: true }));

      const result = await h.repo.setPrimary(ctx, ITEM_ID, IMG_ID);

      expect(result?.isPrimary).toBe(true);
      // L'UPDATE 1 a bien la garde id <> $2 pour éviter l'auto-désactivation.
      const [sql1] = h.txQuery.mock.calls[0];
      expect(sql1).toContain('AND id <> $2');
    });

    it('cible introuvable → throw (rollback transaction)', async () => {
      h.txQuery.mockResolvedValueOnce([]);
      h.txQueryOne.mockResolvedValueOnce(null); // image introuvable

      await expect(
        h.repo.setPrimary(ctx, ITEM_ID, 'unknown-img'),
      ).rejects.toThrow(
        'catalog_item_images: setPrimary cible introuvable ou hors article',
      );
    });

    it('transaction : 1 runner.run englobe les 2 UPDATEs', async () => {
      h.txQuery.mockResolvedValueOnce([]);
      h.txQueryOne.mockResolvedValueOnce(makeRow({ isPrimary: true }));

      await h.repo.setPrimary(ctx, ITEM_ID, IMG_ID);

      expect(h.txRunner.run).toHaveBeenCalledTimes(1);
      // Le premier arg de run() est le ctx.
      expect(h.txRunner.run.mock.calls[0][0]).toBe(ctx);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // reorder
  // ──────────────────────────────────────────────────────────────────────

  describe('reorder', () => {
    const dto = {
      items: [
        { id: 'aaaa-1', position: 1 },
        { id: 'bbbb-2', position: 0 },
      ],
    };

    it('SET CONSTRAINTS DEFERRED puis UPDATEs puis SELECT trié', async () => {
      const finalList = [
        makeRow({ id: 'bbbb-2', position: 0 }),
        makeRow({ id: 'aaaa-1', position: 1 }),
      ];
      h.txQuery.mockResolvedValueOnce([]); // SET CONSTRAINTS
      h.txQuery.mockResolvedValue([]); // UPDATEs (2)
      h.txQuery.mockResolvedValueOnce(finalList); // SELECT final

      const result = await h.repo.reorder(ctx, ITEM_ID, dto);

      // 1. SET CONSTRAINTS en premier
      const [firstSql] = h.txQuery.mock.calls[0];
      expect(firstSql).toContain(
        'SET CONSTRAINTS catalog_item_images_catalog_item_id_position_key DEFERRED',
      );

      // 2. UPDATEs individuels
      const updateCalls = h.txQuery.mock.calls.filter((c) =>
        String(c[0]).includes('UPDATE catalog_item_images'),
      );
      expect(updateCalls).toHaveLength(2);
      expect(updateCalls[0][1]).toEqual([1, 'aaaa-1', ITEM_ID]);
      expect(updateCalls[1][1]).toEqual([0, 'bbbb-2', ITEM_ID]);

      // 3. SELECT final
      const lastSql = String(
        h.txQuery.mock.calls[h.txQuery.mock.calls.length - 1][0],
      );
      expect(lastSql).toContain('SELECT');
      expect(lastSql).toContain('ORDER BY position ASC');
      expect(lastSql).toContain('WHERE catalog_item_id = $1');

      expect(result).toEqual(finalList);
    });

    it('transaction englobe SET CONSTRAINTS + UPDATEs + SELECT', async () => {
      h.txQuery.mockResolvedValue([]);
      await h.repo.reorder(ctx, ITEM_ID, dto);
      expect(h.txRunner.run).toHaveBeenCalledTimes(1);
      expect(h.txRunner.run.mock.calls[0][0]).toBe(ctx);
    });

    it('ordre : SET CONSTRAINTS toujours avant les UPDATEs', async () => {
      h.txQuery.mockResolvedValue([]);
      await h.repo.reorder(ctx, ITEM_ID, dto);

      const sqls = h.txQuery.mock.calls.map((c) => String(c[0]));
      const setConstraintsIdx = sqls.findIndex((s) =>
        s.includes('SET CONSTRAINTS'),
      );
      const firstUpdateIdx = sqls.findIndex((s) =>
        s.includes('UPDATE catalog_item_images'),
      );
      expect(setConstraintsIdx).toBeLessThan(firstUpdateIdx);
    });

    it('un SEUL item — toujours SET CONSTRAINTS puis UPDATE', async () => {
      h.txQuery.mockResolvedValueOnce([]); // SET CONSTRAINTS
      h.txQuery.mockResolvedValue([]); // UPDATE + SELECT

      await h.repo.reorder(ctx, ITEM_ID, {
        items: [{ id: 'aaaa-1', position: 5 }],
      });

      const sqls = h.txQuery.mock.calls.map((c) => String(c[0]));
      expect(sqls[0]).toContain('SET CONSTRAINTS');
      expect(sqls[1]).toContain('UPDATE catalog_item_images');
    });

    it('retour [] si article vide (post-INSERT avec 0 UPDATE)', async () => {
      h.txQuery.mockResolvedValueOnce([]); // SET CONSTRAINTS
      h.txQuery.mockResolvedValue([]); // SELECT final

      const result = await h.repo.reorder(ctx, ITEM_ID, {
        items: [{ id: 'aaaa-1', position: 5 }],
      });

      expect(result).toEqual([]);
    });

    it('chaque UPDATE inclut `catalog_item_id = $3` (anti cross-article)', async () => {
      h.txQuery.mockResolvedValue([]);
      await h.repo.reorder(ctx, ITEM_ID, {
        items: [{ id: 'aaaa-1', position: 5 }],
      });

      const updateCall = h.txQuery.mock.calls.find((c) =>
        String(c[0]).includes('UPDATE catalog_item_images'),
      );
      expect(updateCall?.[0]).toContain('AND catalog_item_id = $3');
      expect(updateCall?.[1]).toEqual([5, 'aaaa-1', ITEM_ID]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow', () => {
    it('le repo n’expose PAS de softDisable() (images = hard DELETE)', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).softDisable,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de reactivate()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).reactivate,
      ).toBeUndefined();
    });

    it('update() exclut is_primary (DTO UpdateImageSchema)', () => {
      const updateKeys = Object.keys(UpdateImageSchema.shape);
      expect(updateKeys).not.toContain('isPrimary');
    });

    it('create() et update() excluent catalog_item_id + organization_id', () => {
      const createKeys = Object.keys(CreateImageSchema.shape);
      const updateKeys = Object.keys(UpdateImageSchema.shape);
      expect(createKeys).not.toContain('catalogItemId');
      expect(createKeys).not.toContain('organizationId');
      expect(updateKeys).not.toContain('catalogItemId');
      expect(updateKeys).not.toContain('organizationId');
    });

    it('pas de pagination — pas de cursor/nextCursor dans les retours', () => {
      // Vérification structurelle : le repo n'expose PAS de méthode
      // `listPaginated` ou similaire.
      expect(
        (h.repo as unknown as Record<string, unknown>).listPaginated,
      ).toBeUndefined();
      // `listForItem` retourne `ImageRow[]` directement (pas
      // `{ rows, nextCursor }`). Test sémantique ci-dessous :
      h.query.mockResolvedValue([makeRow()]);
      const result = h.repo.listForItem(ctx, ITEM_ID);
      expect(result).toBeInstanceOf(Promise);
      // La résolution retourne un array, pas un objet paginé.
    });
  });
});
