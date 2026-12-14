/**
 * Rôle : Tests unitaires du `AccountingCategoriesService`.
 *
 * Périmètre :
 *   - Pass-through repo pour les lectures (`findById`, `list`)
 *   - 404 sur `findById`, `update`, `delete` si introuvable
 *   - `create` — `organizationId` déduit de `ctx` (500 si absent)
 *   - Propagation 23505 (code existant) et 23503 (FK référencée)
 *   - Mapping row → DTO (Date → ISO)
 *
 * Dépend de :
 *   - `./accounting-categories.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AccountingCategoriesRow } from './accounting-categories.repository';
import { AccountingCategoriesService } from './accounting-categories.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.read', 'accounting.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<AccountingCategoriesRow> = {},
): AccountingCategoriesRow {
  return {
    id: CATEGORY_ID,
    organizationId: ORG_ID,
    isSystem: false,
    kind: 'expense',
    code: 'supplies_office',
    label: 'Fournitures bureau',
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

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    findByIdForPlatform: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listForPlatform: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    createForPlatform: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: AccountingCategoriesService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    findByIdForPlatform: vi.fn(),
    list: vi.fn(),
    listForPlatform: vi.fn(),
    create: vi.fn(),
    createForPlatform: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new AccountingCategoriesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingCategoriesService', () => {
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
    it('happy path : DTO mappé (createdAt ISO)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());

      const result = await h.service.findById(ctx, CATEGORY_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, CATEGORY_ID);
      expect(result).toEqual({
        id: CATEGORY_ID,
        organizationId: ORG_ID,
        isSystem: false,
        kind: 'expense',
        code: 'supplies_office',
        label: 'Fournitures bureau',
        defaultAccountNumber: null,
        accountClass: null,
        description: null,
        counterpartyAccountNumber: null,
        ledgerKind: null,
        isActive: true,
        createdAt: '2026-01-15T08:00:00.000Z',
      });
    });

    it('mappe les paramètres comptables configurés dans la réponse', async () => {
      h.repo.findById.mockResolvedValue(
        makeRow({
          defaultAccountNumber: '4110',
          accountClass: 4,
          description: 'Achats auprès des fournisseurs.',
          counterpartyAccountNumber: '4010',
          ledgerKind: 'expense',
        }),
      );

      const result = await h.service.findById(ctx, CATEGORY_ID);

      expect(result).toMatchObject({
        defaultAccountNumber: '4110',
        accountClass: 4,
        description: 'Achats auprès des fournisseurs.',
        counterpartyAccountNumber: '4010',
        ledgerKind: 'expense',
      });
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, CATEGORY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code accounting_categories.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, CATEGORY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_categories.not_found',
        }),
      });
    });

    describe('findByIdForPlatform', () => {
      it('inclut le nom lisible de l’organisation dans la réponse plateforme', async () => {
        h.repo.findByIdForPlatform.mockResolvedValue(
          makeRow({ organizationName: 'Organisation Démo' }),
        );

        const result = await h.service.findByIdForPlatform(ctx, CATEGORY_ID);

        expect(h.repo.findByIdForPlatform).toHaveBeenCalledWith(
          ctx,
          CATEGORY_ID,
        );
        expect(result.organizationName).toBe('Organisation Démo');
      });

      it('404 si la catégorie est introuvable', async () => {
        h.repo.findByIdForPlatform.mockResolvedValue(null);

        await expect(
          h.service.findByIdForPlatform(ctx, CATEGORY_ID),
        ).rejects.toThrow(NotFoundException);
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'aaaa-aaaa' })],
        nextCursor: 'cursor-opaque',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-opaque');
    });

    it('items vide → { items: [], nextCursor: null }', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('filtres passés tels quels au repo', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        kind: 'income',
        isActive: true,
        q: 'salaire',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        kind: 'income',
        isActive: true,
        q: 'salaire',
      });
    });
  });

  describe('listForPlatform', () => {
    it('demande au repo les catégories toutes portées et mappe la réponse', async () => {
      h.repo.listForPlatform.mockResolvedValue({
        rows: [makeRow({ organizationId: null, isSystem: true })],
        nextCursor: null,
      });

      const query = { limit: 50, scopeKind: 'system' as const };
      const result = await h.service.listForPlatform(ctx, query);

      expect(h.repo.listForPlatform).toHaveBeenCalledWith(ctx, query);
      expect(result.items[0]).toMatchObject({
        organizationId: null,
        isSystem: true,
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, orgId, input) au repo', async () => {
      h.repo.create.mockResolvedValue(
        makeRow({ code: 'sales_food', kind: 'income' }),
      );

      const result = await h.service.create(ctx, {
        kind: 'income',
        code: 'sales_food',
        label: 'Ventes restauration',
        isActive: true,
      });

      expect(h.repo.create).toHaveBeenCalledWith(ctx, ORG_ID, {
        kind: 'income',
        code: 'sales_food',
        label: 'Ventes restauration',
        isActive: true,
      });
      expect(result.code).toBe('sales_food');
    });

    it('500 si ctx.organizationId absent', async () => {
      await expect(
        h.service.create(
          makeCtx({ organizationId: null, organizationIds: [] }),
          {
            kind: 'expense',
            code: 'x',
            label: 'X',
            isActive: true,
          },
        ),
      ).rejects.toThrow(InternalServerErrorException);

      expect(h.repo.create).not.toHaveBeenCalled();
    });

    it('propagation ConflictException (code existant — 23505)', async () => {
      h.repo.create.mockRejectedValue(new ConflictException('duplicate'));

      await expect(
        h.service.create(ctx, {
          kind: 'expense',
          code: 'supplies_office',
          label: 'Doublon',
          isActive: true,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('createForPlatform', () => {
    it('crée une catégorie système sans exiger d’organisation de session', async () => {
      const row = makeRow({ organizationId: null, isSystem: true });
      h.repo.createForPlatform.mockResolvedValue(row);
      const input = {
        kind: 'income' as const,
        code: 'system_sales',
        label: 'Ventes',
        isActive: true,
      };

      const result = await h.service.createForPlatform(
        makeCtx({ organizationId: null, organizationIds: [] }),
        input,
      );

      expect(h.repo.createForPlatform).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: null }),
        input,
      );
      expect(result.isSystem).toBe(true);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : patch label', async () => {
      h.repo.update.mockResolvedValue(
        makeRow({ label: 'Fournitures mise à jour' }),
      );

      const result = await h.service.update(ctx, CATEGORY_ID, {
        label: 'Fournitures mise à jour',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, CATEGORY_ID, {
        label: 'Fournitures mise à jour',
      });
      expect(result.label).toBe('Fournitures mise à jour');
    });

    it('404 si introuvable', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, CATEGORY_ID, { label: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete → void', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(h.service.delete(ctx, CATEGORY_ID)).resolves.toBeUndefined();
    });

    it('404 si introuvable (repo.delete → false)', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, CATEGORY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propagation 409 (FK bloquante — catégorie référencée)', async () => {
      h.repo.delete.mockRejectedValue(new ConflictException('referenced'));

      await expect(h.service.delete(ctx, CATEGORY_ID)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('deleteForPlatform', () => {
    it('refuse explicitement la suppression d’une catégorie système', async () => {
      h.repo.findById.mockResolvedValue(
        makeRow({ organizationId: null, isSystem: true }),
      );

      await expect(
        h.service.deleteForPlatform(ctx, CATEGORY_ID),
      ).rejects.toThrow(ConflictException);
      expect(h.repo.delete).not.toHaveBeenCalled();
    });

    it('supprime une catégorie organisationnelle', async () => {
      h.repo.findById.mockResolvedValue(makeRow());
      h.repo.delete.mockResolvedValue(true);

      await expect(
        h.service.deleteForPlatform(ctx, CATEGORY_ID),
      ).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(ctx, CATEGORY_ID);
    });
  });
});
