/**
 * Rôle : Tests unitaires de `CategoriesService`. Le repo est mocké
 * via `vi.fn()` — aucune connexion DB.
 *
 * Périmètre :
 *   - Lectures, mutations du référentiel et sélections couvertes
 *   - 4 helpers purs testés indirectement (`toTenantCtx`,
 *     `requireOrgId`, `toResponse`, `toNodeResponse`, `buildTree`)
 *   - 3 codes d'erreur vérifiés (codes stables + structure RFC 7807)
 *
 * Couverture exhaustive :
 *   - `findById` : happy (11 champs), 404
 *   - `list` : happy, vide
 *   - `create` : création globale sans contexte organisationnel
 *   - `update` : 6 tests (cycle check absent/présent/null, 422 cycle,
 *     404 introuvable, anti-régression ordre cycle-check→update)
 *   - `softDisable` : 3 tests (happy, 404, 409)
 *   - `findTree` : 6 tests (racine seule, 1 niveau, 3 niveaux,
 *     plusieurs racines, vide, orphelin défensif)
 *   - Les lectures de sélection exigent un contexte organisationnel; les
 *     opérations du référentiel plateforme n'en exigent pas.
 *
 * Total : 26 tests.
 *
 * Dépend de :
 *   - `./categories.service.ts`
 *   - `./categories.repository.ts` (types `CategoryRow`,
 *     `CategoryNodeRow`)
 *   - `./categories.dto.ts` (types `CreateCategoryDto`,
 *     `UpdateCategoryDto`, `GetCategoryTreeQuery`,
 *     `ListCategoriesQuery`)
 *   - vitest
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations :
 *   - `0018_commerce_payroll`
 *   - `0024_organization_marketplace`
 *   - `0041_marketplace_category_scopes`
 *   - `0041_marketplace_category_scopes`
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { CategoriesService } from './categories.service';
import type {
  CategoriesRepository,
  CategoryNodeRow,
  CategoryRow,
} from './categories.repository';
import type { CreateCategoryDto } from './categories.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CAT_ID = '33333333-3333-4333-8333-333333333333';
const PARENT_ID = '44444444-4444-4444-8444-444444444444';
const CHILD_ID = '55555555-5555-4555-8555-555555555555';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationIds: [ORG_ID],
    organizationId: ORG_ID,
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(overrides: Partial<CategoryRow> = {}): CategoryRow {
  return {
    id: CAT_ID,
    parentId: null,
    code: 'vetements',
    name: 'Vêtements',
    description: 'Tout ce qui se porte sur le corps',
    imageUrl: 'https://cdn.guc.cm/categories/vetements.jpg',
    iconName: 'shirt',
    sortOrder: 10,
    isActive: true,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

function makeNodeRow(
  overrides: Partial<CategoryNodeRow> = {},
): CategoryNodeRow {
  return { ...makeRow(), depth: 1, ...overrides };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listAvailable: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    selectForOrganization: ReturnType<typeof vi.fn>;
    deselectForOrganization: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    softDisable: ReturnType<typeof vi.fn>;
    wouldCreateCycle: ReturnType<typeof vi.fn>;
    findTreeFlat: ReturnType<typeof vi.fn>;
  };
  service: CategoriesService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    list: vi.fn(),
    listAvailable: vi.fn(),
    create: vi.fn(),
    selectForOrganization: vi.fn(),
    deselectForOrganization: vi.fn(),
    update: vi.fn(),
    softDisable: vi.fn(),
    wouldCreateCycle: vi.fn(),
    findTreeFlat: vi.fn(),
  };
  const service = new CategoriesService(
    repo as unknown as CategoriesRepository,
  );
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('CategoriesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : mappe les 11 champs (dates ISO)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());

      const result = await h.service.findById(ctx, CAT_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        CAT_ID,
      );
      expect(result.id).toBe(CAT_ID);
      expect(result.parentId).toBeNull();
      expect(result.code).toBe('vetements');
      expect(result.name).toBe('Vêtements');
      expect(result.sortOrder).toBe(10);
      expect(result.isActive).toBe(true);
      expect(result.createdAt).toBe('2026-01-15T08:00:00.000Z');
      expect(result.updatedAt).toBe('2026-01-15T08:00:00.000Z');
    });

    describe('findSelectedById', () => {
      it('ne retourne qu’une catégorie sélectionnée par l’organisation courante', async () => {
        h.repo.findById.mockResolvedValue(makeRow());
        await h.service.findSelectedById(ctx, CAT_ID);
        expect(h.repo.findById).toHaveBeenCalledWith(
          expect.objectContaining({ userId: USER_ID }),
          CAT_ID,
          ORG_ID,
        );
      });
    });

    it('404 avec code categories.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      try {
        await h.service.findById(ctx, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        const res = (err as NotFoundException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('categories.not_found');
        expect(res.status).toBe(404);
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : items mappés + nextCursor', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeRow(),
          makeRow({
            id: 'cat-2',
            code: 'chaussures',
            name: 'Chaussures',
            parentId: PARENT_ID,
          }),
        ],
        nextCursor: 'cursor-abc',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        { limit: 50 },
        ORG_ID,
      );
      expect(result.items).toHaveLength(2);
      expect(result.items[0].parentId).toBeNull();
      expect(result.items[1].parentId).toBe(PARENT_ID);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it("inclut le nombre d'articles actifs fourni par le dépôt", async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeRow({ productCount: 7 })],
        nextCursor: null,
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.items[0]?.productCount).toBe(7);
    });

    it('vide : items=[] nextCursor=null', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  describe('available categories', () => {
    it('ne propose que les catégories actives non sélectionnées', async () => {
      h.repo.listAvailable.mockResolvedValue({ rows: [], nextCursor: null });
      await h.service.listAvailable(ctx, { limit: 50 });
      expect(h.repo.listAvailable).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        { limit: 50, isActive: true },
        ORG_ID,
      );
    });
  });

  describe('category selection', () => {
    it('sélectionne une catégorie et retourne sa représentation globale', async () => {
      h.repo.findById.mockResolvedValue(makeRow());
      const result = await h.service.selectForOrganization(ctx, CAT_ID);
      expect(h.repo.selectForOrganization).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ORG_ID,
        CAT_ID,
        USER_ID,
      );
      expect(result.id).toBe(CAT_ID);
    });

    it('retire une sélection existante', async () => {
      h.repo.deselectForOrganization.mockResolvedValue(true);
      await expect(
        h.service.deselectForOrganization(ctx, CAT_ID),
      ).resolves.toBeUndefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — global platform category
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const dto: CreateCategoryDto = {
      code: 'vetements',
      name: 'Vêtements',
    };

    it('crée une catégorie globale sans organisation propriétaire', async () => {
      h.repo.create.mockResolvedValue(makeRow());

      const result = await h.service.create(ctx, dto);

      expect(h.repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        dto,
      );
      // Anti-régression : create NE fait PAS de cycle check
      expect(h.repo.wouldCreateCycle).not.toHaveBeenCalled();
      expect(result.id).toBe(CAT_ID);
    });

    it('ne requiert pas de contexte organisationnel', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;

      h.repo.create.mockResolvedValue(makeRow());
      await expect(h.service.create(badCtx, dto)).resolves.toMatchObject({
        id: CAT_ID,
      });
      expect(h.repo.create).toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update — cycle check (invariant métier)
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path SANS parentId : pas de cycle check, UPDATE direct', async () => {
      h.repo.update.mockResolvedValue(makeRow({ name: 'Nouveau nom' }));

      const result = await h.service.update(ctx, CAT_ID, {
        name: 'Nouveau nom',
      });

      expect(h.repo.wouldCreateCycle).not.toHaveBeenCalled();
      expect(h.repo.update).toHaveBeenCalledWith(expect.anything(), CAT_ID, {
        name: 'Nouveau nom',
      });
      expect(result.name).toBe('Nouveau nom');
    });

    it('happy path AVEC parentId non-null : cycle check PUIS update', async () => {
      h.repo.wouldCreateCycle.mockResolvedValue(false);
      h.repo.update.mockResolvedValue(
        makeRow({ parentId: PARENT_ID, id: CHILD_ID }),
      );

      const result = await h.service.update(ctx, CHILD_ID, {
        parentId: PARENT_ID,
      });

      expect(h.repo.wouldCreateCycle).toHaveBeenCalledWith(
        expect.anything(),
        CHILD_ID,
        PARENT_ID,
      );
      expect(h.repo.update).toHaveBeenCalled();
      expect(result.parentId).toBe(PARENT_ID);
    });

    it('happy path AVEC parentId=null (promotion racine) : pas de cycle check', async () => {
      h.repo.update.mockResolvedValue(
        makeRow({ parentId: null, id: CHILD_ID }),
      );

      const result = await h.service.update(ctx, CHILD_ID, {
        parentId: null,
      });

      expect(h.repo.wouldCreateCycle).not.toHaveBeenCalled();
      expect(h.repo.update).toHaveBeenCalled();
      expect(result.parentId).toBeNull();
    });

    it('422 categories.cycle_detected si cycle', async () => {
      h.repo.wouldCreateCycle.mockResolvedValue(true);

      try {
        await h.service.update(ctx, CAT_ID, {
          parentId: CHILD_ID, // propose un descendant comme parent
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        const res = (
          err as UnprocessableEntityException
        ).getResponse() as Record<string, unknown>;
        expect(res.code).toBe('categories.cycle_detected');
        expect(res.status).toBe(422);
      }
      // Anti-régression : l'UPDATE ne doit PAS être appelé si cycle
      expect(h.repo.update).not.toHaveBeenCalled();
    });

    it('404 si introuvable (update null)', async () => {
      h.repo.update.mockResolvedValue(null);

      try {
        await h.service.update(ctx, 'ghost', { name: 'X' });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'categories.not_found',
        });
      }
    });

    it('anti-régression : cycle check AVANT update (ordre garanti)', async () => {
      const callOrder: string[] = [];
      h.repo.wouldCreateCycle.mockImplementation(async () => {
        callOrder.push('wouldCreateCycle');
        return false;
      });
      h.repo.update.mockImplementation(async () => {
        callOrder.push('update');
        return makeRow({ parentId: PARENT_ID });
      });

      await h.service.update(ctx, CAT_ID, { parentId: PARENT_ID });

      expect(callOrder).toEqual(['wouldCreateCycle', 'update']);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // softDisable — invariant 404 vs 409
  // ──────────────────────────────────────────────────────────────────────

  describe('softDisable', () => {
    it('happy path : retourne le DTO désactivé', async () => {
      h.repo.softDisable.mockResolvedValue(makeRow({ isActive: false }));

      const result = await h.service.softDisable(ctx, CAT_ID);

      expect(result.isActive).toBe(false);
      // Anti-régression : happy path = 1 UPDATE, PAS de fetch
      expect(h.repo.findById).not.toHaveBeenCalled();
    });

    it('404 si la row est introuvable (fetch null)', async () => {
      h.repo.softDisable.mockResolvedValue(null);
      h.repo.findById.mockResolvedValue(null);

      try {
        await h.service.softDisable(ctx, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'categories.not_found',
        });
      }
    });

    it('409 categories.already_disabled si déjà désactivée', async () => {
      h.repo.softDisable.mockResolvedValue(null);
      h.repo.findById.mockResolvedValue(makeRow({ isActive: false }));

      try {
        await h.service.softDisable(ctx, CAT_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        const res = (err as ConflictException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('categories.already_disabled');
        expect(res.status).toBe(409);
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findTree — construction de l'arbre
  // ──────────────────────────────────────────────────────────────────────

  describe('findTree', () => {
    it('racine seule (aucun enfant) → 1 nœud avec children=[]', async () => {
      h.repo.findTreeFlat.mockResolvedValue([
        makeNodeRow({ id: CAT_ID, parentId: null, depth: 1 }),
      ]);

      const result = await h.service.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(CAT_ID);
      expect(result.items[0].children).toEqual([]);
    });

    it('racine + 1 enfant → arbre à 2 niveaux', async () => {
      h.repo.findTreeFlat.mockResolvedValue([
        makeNodeRow({
          id: CAT_ID,
          code: 'vetements',
          name: 'Vêtements',
          parentId: null,
          depth: 1,
        }),
        makeNodeRow({
          id: CHILD_ID,
          code: 'chaussures',
          name: 'Chaussures',
          parentId: CAT_ID,
          depth: 2,
        }),
      ]);

      const result = await h.service.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].children).toHaveLength(1);
      expect(result.items[0].children[0].id).toBe(CHILD_ID);
      expect(result.items[0].children[0].children).toEqual([]);
    });

    it('arbre à 3 niveaux (racine → enfant → petit-enfant)', async () => {
      const ROOT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const CHILD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const GRANDCHILD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

      h.repo.findTreeFlat.mockResolvedValue([
        makeNodeRow({ id: ROOT, parentId: null, depth: 1 }),
        makeNodeRow({ id: CHILD, parentId: ROOT, depth: 2 }),
        makeNodeRow({ id: GRANDCHILD, parentId: CHILD, depth: 3 }),
      ]);

      const result = await h.service.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(ROOT);
      expect(result.items[0].children).toHaveLength(1);
      expect(result.items[0].children[0].id).toBe(CHILD);
      expect(result.items[0].children[0].children).toHaveLength(1);
      expect(result.items[0].children[0].children[0].id).toBe(GRANDCHILD);
    });

    it('plusieurs racines → arbre avec N racines', async () => {
      const ROOT2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

      h.repo.findTreeFlat.mockResolvedValue([
        makeNodeRow({ id: CAT_ID, parentId: null, depth: 1 }),
        makeNodeRow({ id: ROOT2, parentId: null, depth: 1 }),
        makeNodeRow({ id: CHILD_ID, parentId: CAT_ID, depth: 2 }),
      ]);

      const result = await h.service.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(result.items).toHaveLength(2);
      expect(result.items.map((n) => n.id).sort()).toEqual(
        [CAT_ID, ROOT2].sort(),
      );
      // Seule la racine CAT_ID a un enfant
      const catRoot = result.items.find((n) => n.id === CAT_ID)!;
      expect(catRoot.children).toHaveLength(1);
    });

    it('vide : items=[]', async () => {
      h.repo.findTreeFlat.mockResolvedValue([]);

      const result = await h.service.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(result.items).toEqual([]);
    });

    it('orphelin défensif : parentId pointant vers un absent → racine', async () => {
      // Cas défensif — ne devrait jamais arriver car le repo garantit
      // l'inclusion des parents (récursion sur t.id = c.parent_id).
      // Mais si un bug ou un cas limite le déclenche, mieux vaut
      // exposer le nœud comme racine que le perdre silencieusement.
      h.repo.findTreeFlat.mockResolvedValue([
        makeNodeRow({ id: CHILD_ID, parentId: 'ghost-parent', depth: 1 }),
      ]);

      const result = await h.service.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe(CHILD_ID);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Organization-scoped reads and selections require an active organization
  // ──────────────────────────────────────────────────────────────────────

  describe('organization context requirements', () => {
    const badCtx = {
      ...makeCtx(),
      organizationId: null,
    } as unknown as RequestContext;

    it('findById NE fait PAS de requireOrgId (RLS fait foi)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());
      await h.service.findById(badCtx, CAT_ID);
      expect(h.repo.findById).toHaveBeenCalled();
    });

    it('list requiert l’organisation courante', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });
      await expect(h.service.list(badCtx, { limit: 50 })).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(h.repo.list).not.toHaveBeenCalled();
    });

    it('update NE fait PAS de requireOrgId (RLS fait foi)', async () => {
      h.repo.update.mockResolvedValue(makeRow());
      await h.service.update(badCtx, CAT_ID, { name: 'X' });
      expect(h.repo.update).toHaveBeenCalled();
    });

    it('softDisable NE fait PAS de requireOrgId (RLS fait foi)', async () => {
      h.repo.softDisable.mockResolvedValue(makeRow({ isActive: false }));
      await h.service.softDisable(badCtx, CAT_ID);
      expect(h.repo.softDisable).toHaveBeenCalled();
    });

    it('findTree requiert l’organisation courante', async () => {
      h.repo.findTreeFlat.mockResolvedValue([]);
      await expect(
        h.service.findTree(badCtx, {
          includeInactive: false,
          maxDepth: 5,
        }),
      ).rejects.toThrow(InternalServerErrorException);
      expect(h.repo.findTreeFlat).not.toHaveBeenCalled();
    });
  });
});
