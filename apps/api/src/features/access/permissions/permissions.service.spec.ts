/**
 * Rôle : Tests unitaires du `PermissionsService`.
 *
 * Périmètre : délégation au repo + mapping row → DTO + 404 sur les
 * méthodes unitaires (`findByCode`, `update`, `delete`). La propagation
 * des erreurs PG (23505, 23503, 42501) est testée indirectement — le
 * service ne les catch PAS.
 *
 * Couverture exhaustive :
 *   - **findByCode** : happy, 404
 *   - **list** : pass-through `{ items, nextCursor }`, vide OK
 *   - **listAll** : pass-through `[]`, non-vide
 *   - **create** : pass-through, propagation 409 (code existant)
 *   - **update** : patch description, body vide (fallback
 *     `findByCode`), 404 si absent
 *   - **delete** : happy (void), 404 si absent (repo retourne false),
 *     propagation 409 (FK bloquante)
 *
 * Dépend de :
 *   - `./permissions.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { PermissionResponse } from './permissions.dto';
import type { PermissionsRow } from './permissions.repository';
import { PermissionsService } from './permissions.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_references']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makePermissionRow(
  overrides: Partial<PermissionsRow> = {},
): PermissionsRow {
  return {
    code: 'organization.read',
    scopeKind: 'organization',
    description: 'Consulter le profil de l’organisation',
    ...overrides,
  };
}

interface Harness {
  repo: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listAll: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: PermissionsService;
}

function createHarness(): Harness {
  const repo = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new PermissionsService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PermissionsService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('happy path : retourne le DTO mappé', async () => {
      h.repo.findByCode.mockResolvedValue(makePermissionRow());

      const result = await h.service.findByCode(ctx, 'organization.read');

      expect(h.repo.findByCode).toHaveBeenCalledWith(ctx, 'organization.read');
      expect(result).toEqual<PermissionResponse>({
        code: 'organization.read',
        scopeKind: 'organization',
        description: 'Consulter le profil de l’organisation',
      });
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(
        h.service.findByCode(ctx, 'unknown.permission'),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code permissions.not_found', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(
        h.service.findByCode(ctx, 'unknown.permission'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'permissions.not_found',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makePermissionRow(),
          makePermissionRow({
            code: 'members.manage',
            description: 'Inviter et révoquer des membres',
          }),
        ],
        nextCursor: 'members.manage',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('organization.read');
      expect(result.items[1].code).toBe('members.manage');
      expect(result.nextCursor).toBe('members.manage');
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
        scopeKind: 'platform',
        q: 'manage',
        cursor: 'organization.read',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        scopeKind: 'platform',
        q: 'manage',
        cursor: 'organization.read',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listAll
  // ──────────────────────────────────────────────────────────────────────

  describe('listAll', () => {
    it('happy path : tableau mappé (36 entrées seed)', async () => {
      const rows = Array.from({ length: 36 }, (_, i) =>
        makePermissionRow({
          code: `domain_${i}.perm_${i}`,
          description: `Description ${i}`,
        }),
      );
      h.repo.listAll.mockResolvedValue(rows);

      const result = await h.service.listAll(ctx);

      expect(result).toHaveLength(36);
      expect(result[0].code).toBe('domain_0.perm_0');
      expect(result[35].code).toBe('domain_35.perm_35');
    });

    it('vide → [] (théoriquement impossible mais accepté)', async () => {
      h.repo.listAll.mockResolvedValue([]);
      const result = await h.service.listAll(ctx);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, input) au repo, retourne le DTO', async () => {
      const row = makePermissionRow({
        code: 'reports.read',
        description: 'Consulter les rapports',
      });
      h.repo.create.mockResolvedValue(row);

      const result = await h.service.create(ctx, {
        code: 'reports.read',
        scopeKind: 'organization',
        description: 'Consulter les rapports',
      });

      expect(h.repo.create).toHaveBeenCalledWith(ctx, {
        code: 'reports.read',
        scopeKind: 'organization',
        description: 'Consulter les rapports',
      });
      expect(result.code).toBe('reports.read');
    });

    it('propagation 409 (code existant — SQLSTATE 23505 mappé)', async () => {
      h.repo.create.mockRejectedValue(
        new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Permission déjà existante',
          status: 409,
          code: 'pg.unique_violation',
        }),
      );

      await expect(
        h.service.create(ctx, {
          code: 'organization.read',
          scopeKind: 'organization',
          description: 'Doublon',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : patch description', async () => {
      h.repo.update.mockResolvedValue(
        makePermissionRow({ description: 'Nouvelle description' }),
      );

      const result = await h.service.update(ctx, 'organization.read', {
        description: 'Nouvelle description',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'organization.read', {
        description: 'Nouvelle description',
      });
      expect(result.description).toBe('Nouvelle description');
    });

    it('body vide : passe {} au repo (fallback findByCode côté repo)', async () => {
      h.repo.update.mockResolvedValue(makePermissionRow());

      await h.service.update(ctx, 'organization.read', {});

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'organization.read', {});
    });

    it('404 si le repo retourne null', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'unknown.permission', { description: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete retourne true → void', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(
        h.service.delete(ctx, 'reports.read'),
      ).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(ctx, 'reports.read');
    });

    it('404 si delete retourne false', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, 'unknown.permission')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propagation 409 (FK bloquante — permission référencée par un rôle)', async () => {
      h.repo.delete.mockRejectedValue(
        new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Permission référencée',
          status: 409,
          code: 'pg.foreign_key_violation',
        }),
      );

      await expect(h.service.delete(ctx, 'organization.read')).rejects.toThrow(
        ConflictException,
      );
    });
  });
});
