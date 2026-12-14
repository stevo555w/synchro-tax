/**
 * Rôle : Tests unitaires des routes catégories globales et organisationnelles.
 *
 * ⚠️ **Périmètre — référentiel global, consultation et sélection** :
 *
 *    | Verbe  | Route                                              | Méthode service  | Permission          |
 *    |---|---|---|---|
 *    | `GET`    | `/v1/marketplace/categories/tree`                 | `findTree`       | `marketplace.read`  |
 *    | `GET`    | `/v1/marketplace/categories/available`            | `listAvailable`  | `marketplace.read`  |
 *    | `GET`    | `/v1/marketplace/categories/:id`                  | `findSelectedById` | `marketplace.read`  |
 *    | `GET`    | `/v1/marketplace/categories`                      | `list`           | `marketplace.read`  |
 *    | `POST`   | `/v1/marketplace/categories/:id/selection`        | `select`         | `marketplace.write` |
 *    | `DELETE` | `/v1/marketplace/categories/:id/selection`        | `deselect`       | `marketplace.write` |
 *    | `GET`    | `/v1/marketplace/global-categories[/*]`           | routes globales  | `platform.manage_references` |
 *    | `POST/PATCH/DELETE` | `/v1/marketplace/global-categories[/:id]` | `create/update/softDisable` | `platform.manage_references` |
 *
 * ⚠️ **Stratégie — instanciation directe** — `new CategoriesController(mockSvc)`
 *    sans passer par `Test.createTestingModule` ni `supertest`. Justification :
 *      - Les guards (`SessionGuard`, `OrganizationGuard`,
 *        `PermissionsGuard`) sont `APP_GUARD` globaux — les tester ici
 *        dupliquerait leur couverture.
 *      - Les pipes (`ZodValidationPipe`, `ParseUUIDPipe`) sont testés
 *        dans leurs specs dédiées. Les bodies/queries passés ici sont
 *        **déjà validés**.
 *      - Aucune latence HTTP — les ~40 tests s'exécutent en < 100 ms.
 *
 * ⚠️ **Harness — méthodes service mockées** :
 *
 *    | Méthode | Utilisé par |
 *    |---|---|
 *    | `findTree` | GET /tree |
 *    | `findSelectedById` | GET /:id |
 *    | `list` | GET / |
 *    | `listAvailable` | GET /available |
 *    | `selectForOrganization` | POST /:id/selection |
 *    | `deselectForOrganization` | DELETE /:id/selection |
 *
 * ⚠️ **Couverture exhaustive — ~40 tests** :
 *
 *    **`findTree` (5 tests)** :
 *    - happy path (arbre + enfants récursifs)
 *    - arbre vide (`items: []`)
 *    - verify service called with (ctx, query) — passthrough strict
 *    - includeInactive/maxDepth passthrough
 *    - propage Error générique
 *
 *    **`findById` (3 tests)** :
 *    - happy path
 *    - verify service called with (ctx, id) — 2 args
 *    - propage NotFoundException (`categories.not_found`)
 *
 *    **`list` (4 tests)** :
 *    - happy path (items mappés + nextCursor)
 *    - empty list (`items: []`, `nextCursor: null`)
 *    - verify service called with (ctx, query) — passthrough strict
 *    - propage Error générique
 *
 *    **`create` (5 tests)** :
 *    - happy path (retourne le DTO créé)
 *    - verify service called with (ctx, body) — 2 args
 *    - propage validation exception for an invalid parent
 *    - propage ForbiddenException (permission absente)
 *
 *    **`update` (7 tests)** :
 *    - happy path (patch name)
 *    - happy path (patch parentId — cycle check OK)
 *    - verify service called with (ctx, id, body) — 3 args
 *    - propage NotFoundException (introuvable)
 *    - propage UnprocessableEntityException (cycle_detected)
 *    - propage validation exception for an incompatible parent
 *    - body vide accepté (passthrough strict)
 *
 *    **`softDisable` (4 tests)** :
 *    - happy path (retourne le DTO désactivé)
 *    - verify service called with (ctx, id) — 2 args
 *    - propage NotFoundException
 *    - propage ConflictException (`categories.already_disabled`)
 *
 *    **Metadata — @RequirePermission + @HttpCode (7 tests)** :
 *    - 6 endpoints : permissions correctes (READ vs WRITE)
 *    - `softDisable` : PAS de `@HttpCode(204)` (retourne 200 avec body)
 *
 *    **Anti-régression (3 tests)** :
 *    - Les routes du référentiel global ont `PlatformRoleGuard`
 *    - Aucune méthode n'est `@Public()` (catégories = admin-only)
 *    - Toutes les méthodes ont `@RequirePermission`
 *
 * Dépend de :
 *   - `apps/api/src/features/marketplace/categories/categories.controller.ts`
 *   - `apps/api/src/features/marketplace/categories/categories.service.ts`
 *     (type seulement)
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *     (`PERMISSION_METADATA_KEY`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (type `RequestContext`)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll`
 *   - `0024_organization_marketplace`
 */

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import type {
  CategoryNode,
  CategoryResponse,
  CategoryTreeResponseDto,
  CreateCategoryDto,
  ListCategoriesResponseDto,
  UpdateCategoryDto,
} from './categories.dto';
import { CategoriesController } from './categories.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CAT_ID = '33333333-3333-4333-8333-333333333333';
const PARENT_ID = '44444444-4444-4444-8444-444444444444';

/** Contexte admin org-scoped (3 guards globaux auront posé ces valeurs). */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: null,
    organizationIds: [ORG_ID],
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Row plate (`CategoryResponse`) — 11 champs. */
function makeCategory(
  overrides: Partial<CategoryResponse> = {},
): CategoryResponse {
  return {
    id: CAT_ID,
    parentId: null,
    code: 'vetements',
    name: 'Vêtements',
    description: 'Tout ce qui se porte sur le corps.',
    imageUrl: 'https://cdn.guc.cm/categories/vetements.jpg',
    iconName: 'shirt',
    sortOrder: 10,
    isActive: true,
    createdAt: '2026-01-15T08:00:00.000Z',
    updatedAt: '2026-06-15T12:00:00.000Z',
    ...overrides,
  };
}

/** Nœud d'arbre (`CategoryNode`) — category + children[]. */
function makeNode(overrides: Partial<CategoryNode> = {}): CategoryNode {
  return {
    ...makeCategory(),
    children: [],
    ...overrides,
  };
}

/** Réponse paginée de `GET /categories`. */
function makeListResponse(
  overrides: Partial<ListCategoriesResponseDto> = {},
): ListCategoriesResponseDto {
  return {
    items: [makeCategory()],
    nextCursor: null,
    ...overrides,
  };
}

/** Réponse de `GET /categories/tree`. */
function makeTreeResponse(
  overrides: Partial<CategoryTreeResponseDto> = {},
): CategoryTreeResponseDto {
  return {
    items: [makeNode()],
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  svc: {
    findTreeForPlatform: ReturnType<typeof vi.fn>;
    listForPlatform: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findTree: ReturnType<typeof vi.fn>;
    findSelectedById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listAvailable: ReturnType<typeof vi.fn>;
    selectForOrganization: ReturnType<typeof vi.fn>;
    deselectForOrganization: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    softDisable: ReturnType<typeof vi.fn>;
  };
  controller: CategoriesController;
}

function createHarness(): Harness {
  const svc = {
    findTreeForPlatform: vi.fn(),
    listForPlatform: vi.fn(),
    findById: vi.fn(),
    findTree: vi.fn(),
    findSelectedById: vi.fn(),
    list: vi.fn(),
    listAvailable: vi.fn(),
    selectForOrganization: vi.fn(),
    deselectForOrganization: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDisable: vi.fn(),
  };
  const controller = new CategoriesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('CategoriesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('chemins HTTP du référentiel global', () => {
    it('sépare le CRUD global des routes de sélection organisationnelle', () => {
      const prototype = CategoriesController.prototype;

      expect(Reflect.getMetadata(PATH_METADATA, prototype.create)).toBe(
        'marketplace/global-categories',
      );
      expect(Reflect.getMetadata(PATH_METADATA, prototype.update)).toBe(
        'marketplace/global-categories/:id',
      );
      expect(Reflect.getMetadata(PATH_METADATA, prototype.softDisable)).toBe(
        'marketplace/global-categories/:id',
      );
      expect(Reflect.getMetadata(PATH_METADATA, prototype.select)).toBe(
        'marketplace/categories/:id/selection',
      );
    });
  });

  describe('routes globales', () => {
    it('délègue l’arbre global au service sans filtre organisationnel', async () => {
      const query = { includeInactive: true, maxDepth: 3 };
      const expected = makeTreeResponse();
      h.svc.findTreeForPlatform.mockResolvedValue(expected);

      await expect(h.controller.findGlobalTree(ctx, query)).resolves.toBe(
        expected,
      );
      expect(h.svc.findTreeForPlatform).toHaveBeenCalledWith(ctx, query);
    });

    it('délègue la liste globale au service plateforme', async () => {
      const query = { limit: 25 };
      const expected = makeListResponse();
      h.svc.listForPlatform.mockResolvedValue(expected);

      await expect(h.controller.listGlobal(ctx, query)).resolves.toBe(expected);
      expect(h.svc.listForPlatform).toHaveBeenCalledWith(ctx, query);
    });

    it('charge le détail global sans exiger une sélection organisationnelle', async () => {
      const expected = makeCategory();
      h.svc.findById.mockResolvedValue(expected);

      await expect(h.controller.findGlobalById(ctx, CAT_ID)).resolves.toBe(
        expected,
      );
      expect(h.svc.findById).toHaveBeenCalledWith(ctx, CAT_ID);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findTree (GET /tree)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findTree', () => {
    it('happy path — arbre avec enfants récursifs', async () => {
      const expected = makeTreeResponse({
        items: [
          makeNode({
            id: CAT_ID,
            parentId: null,
            children: [
              makeNode({ id: 'child-1', parentId: CAT_ID }),
              makeNode({ id: 'child-2', parentId: CAT_ID }),
            ],
          }),
        ],
      });
      h.svc.findTree.mockResolvedValue(expected);

      const result = await h.controller.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(h.svc.findTree).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].children).toHaveLength(2);
      // Projection : 12 champs par nœud (11 + children)
      expect(Object.keys(result.items[0]).length).toBe(12);
    });

    it('arbre vide — items=[]', async () => {
      h.svc.findTree.mockResolvedValue({ items: [] });

      const result = await h.controller.findTree(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      expect(result.items).toEqual([]);
    });

    it('verify service called with (ctx, query) — passthrough strict', async () => {
      h.svc.findTree.mockResolvedValue(makeTreeResponse());
      const query = { includeInactive: true, maxDepth: 10 };

      await h.controller.findTree(ctx, query);

      expect(h.svc.findTree.mock.calls[0].length).toBe(2);
      expect(h.svc.findTree.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findTree.mock.calls[0][1]).toBe(query);
    });

    it('includeInactive/maxDepth passthrough — 2 configs', async () => {
      h.svc.findTree.mockResolvedValue({ items: [] });

      await h.controller.findTree(ctx, {
        includeInactive: true,
        maxDepth: 2,
      });
      expect(h.svc.findTree.mock.calls[0][1]).toEqual({
        includeInactive: true,
        maxDepth: 2,
      });

      h.svc.findTree.mockClear();
      await h.controller.findTree(ctx, {
        includeInactive: false,
        maxDepth: 8,
      });
      expect(h.svc.findTree.mock.calls[0][1]).toEqual({
        includeInactive: false,
        maxDepth: 8,
      });
    });

    it('propage Error générique (DB crash)', async () => {
      h.svc.findTree.mockRejectedValue(new Error('recursive query failed'));

      await expect(
        h.controller.findTree(ctx, { includeInactive: false, maxDepth: 5 }),
      ).rejects.toThrow('recursive query failed');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findById (GET /:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findById', () => {
    it('happy path — retourne le DTO complet', async () => {
      const expected = makeCategory();
      h.svc.findSelectedById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, CAT_ID);

      expect(h.svc.findSelectedById).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.id).toBe(CAT_ID);
    });

    it('verify service called with (ctx, id) — 2 args + références', async () => {
      h.svc.findSelectedById.mockResolvedValue(makeCategory());

      await h.controller.findById(ctx, CAT_ID);

      expect(h.svc.findSelectedById.mock.calls[0].length).toBe(2);
      expect(h.svc.findSelectedById.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findSelectedById.mock.calls[0][1]).toBe(CAT_ID);
    });

    it('propage NotFoundException (categories.not_found)', async () => {
      h.svc.findSelectedById.mockRejectedValue(
        new NotFoundException({
          code: 'categories.not_found',
          message: 'Catégorie introuvable',
        }),
      );

      try {
        await h.controller.findById(ctx, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'categories.not_found',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // list (GET /)
  // ══════════════════════════════════════════════════════════════════════════

  describe('list', () => {
    it('happy path — items mappés + nextCursor', async () => {
      const expected = makeListResponse({
        items: [makeCategory(), makeCategory({ id: 'cat-2' })],
        nextCursor: 'cursor-abc',
      });

      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
      // Projection plate : 11 champs (pas de children)
      expect(Object.keys(result.items[0]).length).toBe(11);
      expect(
        (result.items[0] as unknown as Record<string, unknown>).children,
      ).toBeUndefined();
    });

    describe('sélection organisationnelle', () => {
      it('liste les catégories globales disponibles', async () => {
        const expected = makeListResponse();
        const query = { limit: 50 };
        h.svc.listAvailable.mockResolvedValue(expected);

        await expect(h.controller.listAvailable(ctx, query)).resolves.toBe(
          expected,
        );
        expect(h.svc.listAvailable).toHaveBeenCalledWith(ctx, query);
      });

      it('sélectionne une catégorie globale pour le contexte organisationnel', async () => {
        const expected = makeCategory();
        h.svc.selectForOrganization.mockResolvedValue(expected);

        await expect(h.controller.select(ctx, CAT_ID)).resolves.toBe(expected);
        expect(h.svc.selectForOrganization).toHaveBeenCalledWith(ctx, CAT_ID);
      });

      it('retire la sélection organisationnelle', async () => {
        h.svc.deselectForOrganization.mockResolvedValue(undefined);

        await expect(
          h.controller.deselect(ctx, CAT_ID),
        ).resolves.toBeUndefined();
        expect(h.svc.deselectForOrganization).toHaveBeenCalledWith(ctx, CAT_ID);
      });
    });

    it('empty list — items=[], nextCursor=null', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it('verify service called with (ctx, query) — passthrough strict', async () => {
      h.svc.list.mockResolvedValue(makeListResponse());
      const query = {
        parentId: PARENT_ID,
        isActive: true,
        search: 'vetements',
        limit: 100,
      };

      await h.controller.list(ctx, query);

      expect(h.svc.list.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.list.mock.calls[0][1]).toBe(query);
    });

    it('propage Error générique (DB crash)', async () => {
      h.svc.list.mockRejectedValue(new Error('DB connection failed'));

      await expect(h.controller.list(ctx, { limit: 50 })).rejects.toThrow(
        'DB connection failed',
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // create (POST /)
  // ══════════════════════════════════════════════════════════════════════════

  describe('create', () => {
    const body: CreateCategoryDto = {
      code: 'vetements',
      name: 'Vêtements',
    };

    it('happy path — retourne le DTO créé', async () => {
      const expected = makeCategory();
      h.svc.create.mockResolvedValue(expected);

      const result = await h.controller.create(ctx, body);

      expect(h.svc.create).toHaveBeenCalledTimes(1);
      expect(result.id).toBe(CAT_ID);
      expect(result.code).toBe('vetements');
    });

    it('verify service called with (ctx, body) — 2 args + références', async () => {
      h.svc.create.mockResolvedValue(makeCategory());

      await h.controller.create(ctx, body);

      expect(h.svc.create.mock.calls[0].length).toBe(2);
      expect(h.svc.create.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.create.mock.calls[0][1]).toBe(body);
    });

    it('propage une erreur de validation du parent', async () => {
      h.svc.create.mockRejectedValue(
        new UnprocessableEntityException('Catégorie parente introuvable'),
      );

      await expect(
        h.controller.create(ctx, { ...body, parentId: PARENT_ID }),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('propage ForbiddenException (permission absente)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('platform.manage_references absente'),
      );

      await expect(h.controller.create(ctx, body)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // update (PATCH /:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('update', () => {
    it('happy path — patch name (pas de cycle check)', async () => {
      const expected = makeCategory({ name: 'Nouveau nom' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, CAT_ID, {
        name: 'Nouveau nom',
      });

      expect(h.svc.update).toHaveBeenCalledTimes(1);
      expect(result.name).toBe('Nouveau nom');
    });

    it('happy path — patch parentId (cycle check OK)', async () => {
      const expected = makeCategory({ parentId: PARENT_ID });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, CAT_ID, {
        parentId: PARENT_ID,
      });

      expect(result.parentId).toBe(PARENT_ID);
    });

    it('verify service called with (ctx, id, body) — 3 args + références', async () => {
      h.svc.update.mockResolvedValue(makeCategory());
      const body: UpdateCategoryDto = { name: 'X' };

      await h.controller.update(ctx, CAT_ID, body);

      expect(h.svc.update.mock.calls[0].length).toBe(3);
      expect(h.svc.update.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.update.mock.calls[0][1]).toBe(CAT_ID);
      expect(h.svc.update.mock.calls[0][2]).toBe(body);
    });

    it('propage NotFoundException (introuvable)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException({
          code: 'categories.not_found',
          message: 'Catégorie introuvable',
        }),
      );

      await expect(
        h.controller.update(ctx, 'ghost', { name: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage UnprocessableEntityException (cycle_detected)', async () => {
      h.svc.update.mockRejectedValue(
        new UnprocessableEntityException({
          code: 'categories.cycle_detected',
          message: 'Cycle hiérarchique détecté',
        }),
      );

      try {
        await h.controller.update(ctx, CAT_ID, { parentId: PARENT_ID });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(
          (err as UnprocessableEntityException).getResponse(),
        ).toMatchObject({
          code: 'categories.cycle_detected',
        });
      }
    });

    it('propage une erreur de validation pour un parent incompatible', async () => {
      h.svc.update.mockRejectedValue(
        new UnprocessableEntityException('Parent incompatible'),
      );

      await expect(
        h.controller.update(ctx, CAT_ID, { parentId: PARENT_ID }),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('body vide accepté — passthrough strict', async () => {
      h.svc.update.mockResolvedValue(makeCategory());

      await h.controller.update(ctx, CAT_ID, {});

      expect(h.svc.update.mock.calls[0][2]).toEqual({});
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // softDisable (DELETE /:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('softDisable', () => {
    it('happy path — retourne le DTO désactivé (200 avec body)', async () => {
      const expected = makeCategory({ isActive: false });
      h.svc.softDisable.mockResolvedValue(expected);

      const result = await h.controller.softDisable(ctx, CAT_ID);

      expect(h.svc.softDisable).toHaveBeenCalledTimes(1);
      expect(result.isActive).toBe(false);
      expect(result.id).toBe(CAT_ID);
    });

    it('verify service called with (ctx, id) — 2 args + références', async () => {
      h.svc.softDisable.mockResolvedValue(makeCategory({ isActive: false }));

      await h.controller.softDisable(ctx, CAT_ID);

      expect(h.svc.softDisable.mock.calls[0].length).toBe(2);
      expect(h.svc.softDisable.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.softDisable.mock.calls[0][1]).toBe(CAT_ID);
    });

    it('propage NotFoundException (introuvable)', async () => {
      h.svc.softDisable.mockRejectedValue(
        new NotFoundException({
          code: 'categories.not_found',
          message: 'Catégorie introuvable',
        }),
      );

      await expect(h.controller.softDisable(ctx, 'ghost')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (categories.already_disabled)', async () => {
      h.svc.softDisable.mockRejectedValue(
        new ConflictException({
          code: 'categories.already_disabled',
          message: 'Déjà désactivée',
        }),
      );

      try {
        await h.controller.softDisable(ctx, CAT_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'categories.already_disabled',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Metadata — @RequirePermission + @HttpCode
  // ══════════════════════════════════════════════════════════════════════════

  describe('metadata — @RequirePermission + @HttpCode', () => {
    it('findTree : @RequirePermission(marketplace.read)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CategoriesController.prototype.findTree,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('findById : @RequirePermission(marketplace.read)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CategoriesController.prototype.findById,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('list : @RequirePermission(marketplace.read)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CategoriesController.prototype.list,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('create : @RequirePermission(platform.manage_references)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CategoriesController.prototype.create,
      );
      expect(perm).toEqual(['platform.manage_references']);
    });

    it('update : @RequirePermission(platform.manage_references)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CategoriesController.prototype.update,
      );
      expect(perm).toEqual(['platform.manage_references']);
    });

    it('softDisable : @RequirePermission(platform.manage_references)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CategoriesController.prototype.softDisable,
      );
      expect(perm).toEqual(['platform.manage_references']);
    });

    it('softDisable : PAS de @HttpCode(204) — retourne 200 avec body', () => {
      // Contrairement à CatalogItemsController.softDisable qui renvoie
      // `void` → @HttpCode(204), ici le service renvoie `CategoryResponse`
      // → NestJS retourne 200 par défaut sur DELETE avec body.
      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        CategoriesController.prototype.softDisable,
      );
      expect(httpCode).toBeUndefined();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Anti-régression
  // ══════════════════════════════════════════════════════════════════════════

  describe('anti-régression', () => {
    const allMethods = [
      'findGlobalTree',
      'listGlobal',
      'findGlobalById',
      'findTree',
      'listAvailable',
      'findById',
      'list',
      'select',
      'deselect',
      'create',
      'update',
      'softDisable',
    ] as const;

    it('seules les mutations globales exigent aussi un rôle plateforme', () => {
      for (const m of allMethods) {
        const guards = Reflect.getMetadata(
          'guards',
          CategoriesController.prototype[m],
        );
        if (
          m === 'findGlobalTree' ||
          m === 'listGlobal' ||
          m === 'findGlobalById' ||
          m === 'create' ||
          m === 'update' ||
          m === 'softDisable'
        ) {
          expect(guards).toContain(PlatformRoleGuard);
        } else {
          expect(guards).toBeUndefined();
        }
      }
    });

    it('aucune méthode n’est @Public() — catégories = admin-only', () => {
      for (const m of allMethods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          CategoriesController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });

    it('toutes les méthodes ont @RequirePermission', () => {
      for (const m of allMethods) {
        const perm = Reflect.getMetadata(
          PERMISSION_METADATA_KEY,
          CategoriesController.prototype[m],
        );
        expect(perm).toBeDefined();
        expect(Array.isArray(perm)).toBe(true);
        expect((perm as string[]).length).toBeGreaterThan(0);
      }
    });
  });
});
