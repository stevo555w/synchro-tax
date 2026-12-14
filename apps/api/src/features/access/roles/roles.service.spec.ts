/**
 * Rôle : Tests unitaires du `RolesService`.
 *
 * Périmètre :
 *   - Pass-through repo pour les lectures (`findById`, `findByCode`,
 *     `list`, `listSystem`, `listCustom`)
 *   - 404 sur `findById`, `findByCode`, `update`, `delete`,
 *     `setPermissions` si introuvable
 *   - Le libellé et les permissions sont modifiables sur un rôle système;
 *     sa suppression reste refusée par le service.
 *   - `setPermissions` : délègue au `RolePermissionsRepository`
 *
 * ⚠️ **Pas de test sur les guards** — couvert par les specs de
 *    contrôleur (`PlatformRoleGuard` metadata).
 *
 * Dépend de :
 *   - `./roles.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { RolesRow } from './roles.repository';
import { RolesService } from './roles.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_users']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

const ROLE_SYSTEM_ID = '33333333-3333-4333-8333-333333333333';
const ROLE_CUSTOM_ID = '44444444-4444-4444-8444-444444444444';
const ORG_ID = '11111111-1111-4111-8111-111111111111';

function makeSystemRole(overrides: Partial<RolesRow> = {}): RolesRow {
  return {
    id: ROLE_SYSTEM_ID,
    code: 'org_owner',
    label: 'Propriétaire',
    scopeKind: 'organization',
    organizationId: null,
    isSystem: true,
    createdAt: new Date('2026-01-01T08:00:00Z'),
    ...overrides,
  };
}

function makeCustomRole(overrides: Partial<RolesRow> = {}): RolesRow {
  return {
    id: ROLE_CUSTOM_ID,
    code: 'custom_billing_viewer',
    label: 'Lecteur des factures',
    scopeKind: 'organization',
    organizationId: ORG_ID,
    isSystem: false,
    createdAt: new Date('2026-02-15T10:30:00Z'),
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listForPlatform: ReturnType<typeof vi.fn>;
    listSystem: ReturnType<typeof vi.fn>;
    listCustom: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  rolePermissions: {
    listByRole: ReturnType<typeof vi.fn>;
    setPermissions: ReturnType<typeof vi.fn>;
  };
  service: RolesService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    findByCode: vi.fn(),
    list: vi.fn(),
    listForPlatform: vi.fn(),
    listSystem: vi.fn(),
    listCustom: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const rolePermissions = { listByRole: vi.fn(), setPermissions: vi.fn() };
  const service = new RolesService(repo as never, rolePermissions as never);
  return { repo, rolePermissions, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('RolesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('listOrganizationForPlatform', () => {
    it('mappe les rôles personnalisés retournés par le dépôt plateforme', async () => {
      const row = makeCustomRole();
      h.repo.listForPlatform.mockResolvedValue({
        rows: [row],
        nextCursor: 'next-page',
      });

      await expect(
        h.service.listOrganizationForPlatform(ctx, ORG_ID, { limit: 25 }),
      ).resolves.toEqual({
        items: [
          {
            id: ROLE_CUSTOM_ID,
            code: 'custom_billing_viewer',
            label: 'Lecteur des factures',
            scopeKind: 'organization',
            organizationId: ORG_ID,
            isSystem: false,
            createdAt: '2026-02-15T10:30:00.000Z',
          },
        ],
        nextCursor: 'next-page',
      });
      expect(h.repo.listForPlatform).toHaveBeenCalledWith(ctx, ORG_ID, {
        limit: 25,
      });
    });
  });

  describe('listByRole', () => {
    it('vérifie le rôle puis retourne ses codes dans l’ordre du dépôt', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      h.rolePermissions.listByRole.mockResolvedValue([
        { roleId: ROLE_CUSTOM_ID, permissionCode: 'accounting.read' },
        { roleId: ROLE_CUSTOM_ID, permissionCode: 'members.manage' },
      ]);

      await expect(h.service.listByRole(ctx, ROLE_CUSTOM_ID)).resolves.toEqual({
        roleId: ROLE_CUSTOM_ID,
        permissionCodes: ['accounting.read', 'members.manage'],
      });
      expect(h.rolePermissions.listByRole).toHaveBeenCalledWith(
        ctx,
        ROLE_CUSTOM_ID,
      );
    });

    it('retourne un tableau vide pour un rôle existant sans permissions', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      h.rolePermissions.listByRole.mockResolvedValue([]);

      await expect(h.service.listByRole(ctx, ROLE_CUSTOM_ID)).resolves.toEqual({
        roleId: ROLE_CUSTOM_ID,
        permissionCodes: [],
      });
    });

    it('lève 404 sans lire les associations si le rôle est absent', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.listByRole(ctx, ROLE_CUSTOM_ID)).rejects.toThrow(
        NotFoundException,
      );
      expect(h.rolePermissions.listByRole).not.toHaveBeenCalled();
    });
  });

  describe('organization role mutations', () => {
    it('rejects platform-only context even when the target organization is set', async () => {
      const platformContext = makeCtx({
        organizationId: ORG_ID,
        membershipId: null,
      });

      await expect(
        h.service.updateOrganizationRole(
          platformContext,
          ORG_ID,
          ROLE_CUSTOM_ID,
          { label: 'Updated label' },
        ),
      ).rejects.toThrow(NotFoundException);
      expect(h.repo.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : DTO mappé (createdAt ISO)', async () => {
      h.repo.findById.mockResolvedValue(makeSystemRole());

      const result = await h.service.findById(ctx, ROLE_SYSTEM_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, ROLE_SYSTEM_ID);
      expect(result).toEqual({
        id: ROLE_SYSTEM_ID,
        code: 'org_owner',
        label: 'Propriétaire',
        scopeKind: 'organization',
        organizationId: null,
        isSystem: true,
        createdAt: '2026-01-01T08:00:00.000Z',
      });
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);
      await expect(h.service.findById(ctx, ROLE_SYSTEM_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code roles.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);
      await expect(
        h.service.findById(ctx, ROLE_SYSTEM_ID),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'roles.not_found' }),
      });
    });
  });

  describe('Access catalogue reads', () => {
    it('does not expose custom roles from the global role detail route', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());

      await expect(
        h.service.findSystemById(ctx, ROLE_CUSTOM_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('does not expose custom role permissions from the global route', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());

      await expect(
        h.service.listSystemRolePermissions(ctx, ROLE_CUSTOM_ID),
      ).rejects.toThrow(NotFoundException);
      expect(h.rolePermissions.listByRole).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('happy path mode système (orgId omis)', async () => {
      h.repo.findByCode.mockResolvedValue(makeSystemRole());

      const result = await h.service.findByCode(ctx, 'org_owner');

      expect(h.repo.findByCode).toHaveBeenCalledWith(
        ctx,
        'org_owner',
        undefined,
      );
      expect(result.code).toBe('org_owner');
    });

    it('happy path mode custom (orgId fourni)', async () => {
      h.repo.findByCode.mockResolvedValue(makeCustomRole());

      const result = await h.service.findByCode(
        ctx,
        'custom_billing_viewer',
        ORG_ID,
      );

      expect(h.repo.findByCode).toHaveBeenCalledWith(
        ctx,
        'custom_billing_viewer',
        ORG_ID,
      );
      expect(result.organizationId).toBe(ORG_ID);
    });

    it('404 si introuvable', async () => {
      h.repo.findByCode.mockResolvedValue(null);
      await expect(h.service.findByCode(ctx, 'unknown')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeSystemRole(), makeCustomRole()],
        nextCursor: 'cursor-opaque',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-opaque');
    });

    it('items vide → { items: [], nextCursor: null }', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });
      const result = await h.service.list(ctx, { limit: 50 });
      expect(result).toEqual({ items: [], nextCursor: null });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listSystem
  // ──────────────────────────────────────────────────────────────────────

  describe('listSystem', () => {
    it('happy path : tableau mappé (9 rôles seed)', async () => {
      const rows = Array.from({ length: 9 }, (_, i) =>
        makeSystemRole({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          code: `role_${i}`,
        }),
      );
      h.repo.listSystem.mockResolvedValue(rows);

      const result = await h.service.listSystem(ctx);
      expect(result).toHaveLength(9);
    });

    it('vide OK', async () => {
      h.repo.listSystem.mockResolvedValue([]);
      const result = await h.service.listSystem(ctx);
      expect(result).toEqual([]);
    });
  });

  describe('listOrganization', () => {
    it('allows platform admins without an active organization context', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeCustomRole()],
        nextCursor: null,
      });

      await expect(
        h.service.listOrganization(ctx, ORG_ID, { limit: 50 }),
      ).resolves.toMatchObject({
        items: [{ id: ROLE_CUSTOM_ID }],
        nextCursor: null,
      });
      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 50,
        organizationId: ORG_ID,
        isSystem: false,
      });
    });

    it('rejects organization contexts that do not match the path', async () => {
      const orgContext = makeCtx({
        organizationId: '22222222-2222-4222-8222-222222222222',
        permissions: new Set(['members.manage']),
      });

      await expect(
        h.service.listOrganization(orgContext, ORG_ID, { limit: 50 }),
      ).rejects.toThrow(NotFoundException);
      expect(h.repo.list).not.toHaveBeenCalled();
    });

    it('rejects an unscoped context without platform role-management permission', async () => {
      const unscopedContext = makeCtx({ permissions: new Set() });

      await expect(
        h.service.listOrganization(unscopedContext, ORG_ID, { limit: 50 }),
      ).rejects.toThrow(NotFoundException);
      expect(h.repo.list).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path système : passe (ctx, input) au repo', async () => {
      h.repo.create.mockResolvedValue(makeSystemRole());

      const input = {
        code: 'new_builtin',
        label: 'Nouveau',
        scopeKind: 'organization' as const,
        organizationId: null,
        isSystem: true,
      };
      const result = await h.service.create(ctx, input);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, input);
      expect(result.isSystem).toBe(true);
    });

    it('happy path custom : organizationId propagé', async () => {
      h.repo.create.mockResolvedValue(makeCustomRole());

      const input = {
        code: 'custom_billing_viewer',
        label: 'Lecteur',
        scopeKind: 'organization' as const,
        organizationId: ORG_ID,
        isSystem: false,
      };
      await h.service.create(ctx, input);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, input);
    });

    describe('createSystem', () => {
      it('creates a platform-scoped system role', async () => {
        h.repo.create.mockResolvedValue(
          makeSystemRole({ code: 'new_org_template', scopeKind: 'platform' }),
        );

        await expect(
          h.service.createSystem(ctx, {
            code: 'new_org_template',
            label: 'New organization template',
            scopeKind: 'platform',
            organizationId: null,
            isSystem: true,
          }),
        ).resolves.toMatchObject({
          isSystem: true,
          scopeKind: 'platform',
          organizationId: null,
        });
        expect(h.repo.create).toHaveBeenCalledOnce();
      });

      it('rejects organization-scoped system roles on the platform route', async () => {
        await expect(
          h.service.createSystem(ctx, {
            code: 'org_template',
            label: 'Organization template',
            scopeKind: 'organization',
            organizationId: null,
            isSystem: true,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(h.repo.create).not.toHaveBeenCalled();
      });

      it('rejects organization-owned roles on the platform route', async () => {
        await expect(
          h.service.createSystem(ctx, {
            code: 'custom_role',
            label: 'Custom role',
            scopeKind: 'organization',
            organizationId: ORG_ID,
            isSystem: false,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(h.repo.create).not.toHaveBeenCalled();
      });
    });

    it('propagation 409 (code existant)', async () => {
      h.repo.create.mockRejectedValue(
        new ConflictException('Code déjà existant'),
      );

      await expect(
        h.service.create(ctx, {
          code: 'org_owner',
          label: 'Doublon',
          scopeKind: 'organization',
          organizationId: null,
          isSystem: true,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('refuse la mise à jour plateforme d’un rôle personnalisé', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      await expect(
        h.service.update(ctx, ROLE_CUSTOM_ID, { label: 'Nouveau label' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'roles.system_role_required',
        }),
      });
      expect(h.repo.update).not.toHaveBeenCalled();
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'unknown', { label: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('happy path système : seul le libellé est transmis au dépôt', async () => {
      h.repo.findById.mockResolvedValue(makeSystemRole());
      h.repo.update.mockResolvedValue(
        makeSystemRole({ label: 'Propriétaire principal' }),
      );

      const result = await h.service.update(ctx, ROLE_SYSTEM_ID, {
        label: 'Propriétaire principal',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, ROLE_SYSTEM_ID, {
        label: 'Propriétaire principal',
      });
      expect(result.isSystem).toBe(true);
      expect(result.code).toBe('org_owner');
      expect(result.label).toBe('Propriétaire principal');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('refuse la suppression plateforme d’un rôle personnalisé', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      await expect(h.service.delete(ctx, ROLE_CUSTOM_ID)).rejects.toThrow(
        NotFoundException,
      );
      expect(h.repo.delete).not.toHaveBeenCalled();
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.delete(ctx, 'unknown')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('409 si is_system=true (repo.delete jamais appelé)', async () => {
      h.repo.findById.mockResolvedValue(makeSystemRole());

      await expect(h.service.delete(ctx, ROLE_SYSTEM_ID)).rejects.toThrow(
        ConflictException,
      );

      expect(h.repo.delete).not.toHaveBeenCalled();
    });

    it('ne tente pas de supprimer un rôle personnalisé via la route plateforme', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      await expect(h.service.delete(ctx, ROLE_CUSTOM_ID)).rejects.toThrow(
        NotFoundException,
      );
      expect(h.repo.delete).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // setPermissions
  // ──────────────────────────────────────────────────────────────────────

  describe('setPermissions', () => {
    it('refuse les permissions plateforme d’un rôle personnalisé', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      await expect(
        h.service.setPermissions(ctx, ROLE_CUSTOM_ID, {
          permissionCodes: ['organization.read', 'accounting.read'],
        }),
      ).rejects.toThrow(NotFoundException);
      expect(h.rolePermissions.setPermissions).not.toHaveBeenCalled();
    });

    it('refuse le dépouillement plateforme d’un rôle personnalisé', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      await expect(
        h.service.setPermissions(ctx, ROLE_CUSTOM_ID, { permissionCodes: [] }),
      ).rejects.toThrow(NotFoundException);
      expect(h.rolePermissions.setPermissions).not.toHaveBeenCalled();
    });

    it('404 si rôle introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(
        h.service.setPermissions(ctx, 'unknown', {
          permissionCodes: ['organization.read'],
        }),
      ).rejects.toThrow(NotFoundException);

      expect(h.rolePermissions.setPermissions).not.toHaveBeenCalled();
    });

    it('happy path système : remplace les permissions sans modifier son identité', async () => {
      h.repo.findById.mockResolvedValue(makeSystemRole());
      h.rolePermissions.setPermissions.mockResolvedValue([
        'organization.read',
        'organization.update',
      ]);

      const result = await h.service.setPermissions(ctx, ROLE_SYSTEM_ID, {
        permissionCodes: ['organization.read', 'organization.update'],
      });

      expect(h.rolePermissions.setPermissions).toHaveBeenCalledWith(
        ctx,
        ROLE_SYSTEM_ID,
        ['organization.read', 'organization.update'],
      );
      expect(result).toEqual({
        roleId: ROLE_SYSTEM_ID,
        permissionCodes: ['organization.read', 'organization.update'],
      });
    });

    it('ne délègue aucun code d’un rôle personnalisé', async () => {
      h.repo.findById.mockResolvedValue(makeCustomRole());
      await expect(
        h.service.setPermissions(ctx, ROLE_CUSTOM_ID, {
          permissionCodes: ['unknown.permission'],
        }),
      ).rejects.toThrow(NotFoundException);
      expect(h.rolePermissions.setPermissions).not.toHaveBeenCalled();
    });
  });
});
