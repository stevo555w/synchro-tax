/**
 * Rôle : Tests unitaires de `OrganizationMembershipsService`. Le
 * `OrganizationMembershipsRepository` est mocké via `vi.fn()`.
 *
 * ⚠️ **Aucune méthode `create`** — la création passe par
 *    `AcceptInvitationUseCase`. Le service n'expose que `list`,
 *    `updateStatus`, `revoke`.
 *
 * ⚠️ **Transitions de statut** : la table `MEMBERSHIP_TRANSITIONS`
 *    définit les transitions valides. Chaque test couvre :
 *      - active → suspended (autorisé)
 *      - suspended → active (autorisé)
 *      - active → revoked (autorisé, via `revoke` uniquement)
 *      - active → active (refusé)
 *      - revoked → active (refusé, terminal)
 *
 * Couverture exhaustive :
 *   - `list` : requireOrgId, happy path, pagination, vide
 *   - `updateStatus` : requireOrgId, 404 (membership absent),
 *     400 (transition invalide), happy path active→suspended,
 *     happy path suspended→active, 404 (modifié entre-temps)
 *   - `revoke` : requireOrgId, 500 (userId manquant), happy path,
 *     404 (déjà révoqué)
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/memberships/memberships.service.ts`
 *   - `apps/api/src/features/organizations/memberships/memberships.repository.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { OrganizationMembershipsService } from './memberships.service';
import type { OrganizationMembershipsRow } from './memberships.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['members.read', 'members.manage']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<OrganizationMembershipsRow> = {},
): OrganizationMembershipsRow {
  return {
    id: 'm-uuid',
    organizationId: 'org-uuid',
    userId: 'user-uuid',
    status: 'active',
    joinedAt: new Date('2026-01-01T00:00:00Z'),
    revokedAt: null,
    revokedBy: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    findByIdForPlatform: ReturnType<typeof vi.fn>;
    findByOrgAndUser: ReturnType<typeof vi.fn>;
    listByOrganization: ReturnType<typeof vi.fn>;
    listForPlatform: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    updateStatus: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      findById: vi.fn(),
      findByIdForPlatform: vi.fn(),
      findByOrgAndUser: vi.fn(),
      listByOrganization: vi.fn(),
      listForPlatform: vi.fn(),
      create: vi.fn(),
      updateStatus: vi.fn(),
      revoke: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationMembershipsService', () => {
  let harness: Harness;
  let service: OrganizationMembershipsService;

  beforeEach(() => {
    harness = createHarness();
    service = new OrganizationMembershipsService(harness.repo as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.list(makeCtx({ organizationId: null }), { limit: 50 }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : items + nextCursor', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'm-2' })],
        nextCursor: 'cursor-abc',
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(harness.repo.listByOrganization).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        { limit: 50 },
      );
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('vide', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [],
        nextCursor: null,
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  describe('listForPlatform', () => {
    it('returns resolved organization metadata and effective roles', async () => {
      harness.repo.listForPlatform.mockResolvedValue({
        rows: [
          {
            ...makeRow(),
            organizationName: 'Maison du bonheur',
            organizationSecondaryName: 'Maison du bonheur SARL',
            organizationLogoUrl: 'https://cdn.guc.cm/logo.png',
            organizationRoles: [
              { roleCode: 'org_owner', roleLabel: 'Propriétaire' },
            ],
            userFullName: 'Ada Lovelace',
            userAvatarUrl: 'https://cdn.guc.cm/ada.png',
            userEmail: 'ada@example.com',
            revokerFullName: null,
            revokerAvatarUrl: null,
          },
        ],
        nextCursor: null,
      });

      const result = await service.listForPlatform('org-uuid', { limit: 50 });

      expect(result.items[0]).toMatchObject({
        organizationName: 'Maison du bonheur',
        organizationSecondaryName: 'Maison du bonheur SARL',
        organizationLogoUrl: 'https://cdn.guc.cm/logo.png',
        organizationRoles: [
          { roleCode: 'org_owner', roleLabel: 'Propriétaire' },
        ],
        userFullName: 'Ada Lovelace',
        userEmail: 'ada@example.com',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // updateStatus
  // ──────────────────────────────────────────────────────────────────────

  describe('updateStatus', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.updateStatus(makeCtx({ organizationId: null }), 'm-uuid', {
          status: 'suspended',
          reason: 'Test',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('404 si membership introuvable', async () => {
      harness.repo.findById.mockResolvedValue(null);

      await expect(
        service.updateStatus(makeCtx(), 'm-uuid', {
          status: 'suspended',
          reason: 'Test',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('400 transition active → active (même statut refusé)', async () => {
      harness.repo.findById.mockResolvedValue(makeRow({ status: 'active' }));

      await expect(
        service.updateStatus(makeCtx(), 'm-uuid', {
          status: 'active',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(harness.repo.updateStatus).not.toHaveBeenCalled();
    });

    it('400 transition revoked → active (terminal)', async () => {
      harness.repo.findById.mockResolvedValue(makeRow({ status: 'revoked' }));

      await expect(
        service.updateStatus(makeCtx(), 'm-uuid', { status: 'active' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('happy path active → suspended', async () => {
      harness.repo.findById.mockResolvedValue(makeRow({ status: 'active' }));
      harness.repo.updateStatus.mockResolvedValue(
        makeRow({ status: 'suspended' }),
      );

      const result = await service.updateStatus(makeCtx(), 'm-uuid', {
        status: 'suspended',
        reason: 'Retard de paiement',
      });

      expect(harness.repo.updateStatus).toHaveBeenCalledWith(
        expect.anything(),
        'm-uuid',
        'suspended',
      );
      expect(result.status).toBe('suspended');
    });

    it('happy path suspended → active', async () => {
      harness.repo.findById.mockResolvedValue(makeRow({ status: 'suspended' }));
      harness.repo.updateStatus.mockResolvedValue(
        makeRow({ status: 'active' }),
      );

      const result = await service.updateStatus(makeCtx(), 'm-uuid', {
        status: 'active',
        reason: 'Réactivé',
      });

      expect(result.status).toBe('active');
    });

    it('404 si modifié entre-temps (repo retourne null)', async () => {
      harness.repo.findById.mockResolvedValue(makeRow({ status: 'active' }));
      harness.repo.updateStatus.mockResolvedValue(null);

      await expect(
        service.updateStatus(makeCtx(), 'm-uuid', { status: 'suspended' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — révocation terminale
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.revoke(makeCtx({ organizationId: null }), 'm-uuid'),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('500 si ctx.userId null (bug de câblage)', async () => {
      await expect(
        service.revoke(makeCtx({ userId: null }), 'm-uuid'),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.repo.revoke).not.toHaveBeenCalled();
    });

    it('happy path : active → revoked avec userId posé', async () => {
      harness.repo.revoke.mockResolvedValue(
        makeRow({
          status: 'revoked',
          revokedAt: new Date('2026-06-01T00:00:00Z'),
          revokedBy: 'admin-uuid',
        }),
      );

      const result = await service.revoke(makeCtx(), 'm-uuid');

      expect(harness.repo.revoke).toHaveBeenCalledWith(
        expect.anything(),
        'm-uuid',
        'admin-uuid',
      );
      expect(result.status).toBe('revoked');
      expect(result.revokedBy).toBe('admin-uuid');
    });

    it('404 si déjà révoqué ou introuvable', async () => {
      harness.repo.revoke.mockResolvedValue(null);

      await expect(service.revoke(makeCtx(), 'm-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
