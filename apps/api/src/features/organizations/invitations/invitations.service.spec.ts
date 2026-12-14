/**
 * Rôle : Tests unitaires de `InvitationsService`. Le
 * `InvitationsRepository` est mocké via `vi.fn()`.
 *
 * ⚠️ **Périmètre strict** : le service n'expose que le CRUD admin
 *    (findById, list, update, revoke). Les flux PUBLICS (preview,
 *    accept) sont orchestrés par `PreviewInvitationUseCase` et
 *    `AcceptInvitationUseCase` — non testés ici.
 *
 * ⚠️ **`assertPending`** : sur `update`, une invitation déjà
 *    acceptée/révoquée/expirée déclenche 409. Trois cas distincts
 *    testés séparément pour éviter les faux positifs.
 *
 * Couverture exhaustive :
 *   - `findById` : requireOrgId, happy path, 404
 *   - `list` : requireOrgId, happy path, vide
 *   - `update` : requireOrgId, 404, 409 (accepted/revoked/expired),
 *     happy path (expiresInSeconds → expiresAt calculé), 404 si
 *     modifié entre-temps
 *   - `revoke` : requireOrgId, happy path, 404 (déjà consommée)
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/invitations/invitations.service.ts`
 *   - `apps/api/src/features/organizations/invitations/invitations.repository.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { InvitationsService } from './invitations.service';
import type { InvitationsRow } from './invitations.repository';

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

function makeRow(overrides: Partial<InvitationsRow> = {}): InvitationsRow {
  return {
    id: 'inv-uuid',
    organizationId: 'org-uuid',
    invitationKind: 'staff',
    inviteeEmail: 'amina@example.cm',
    inviteePhone: null,
    roleId: 'role-uuid',
    roleCode: 'accountant',
    periodFrom: null,
    periodTo: null,
    tokenHash: 'hash',
    invitedBy: 'admin-uuid',
    createdAt: new Date('2026-06-01T00:00:00Z'),
    expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000), // future
    acceptedAt: null,
    acceptedBy: null,
    revokedAt: null,
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    updatePeriod: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      findById: vi.fn(),
      list: vi.fn(),
      updatePeriod: vi.fn(),
      revoke: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('InvitationsService', () => {
  let harness: Harness;
  let service: InvitationsService;

  beforeEach(() => {
    harness = createHarness();
    service = new InvitationsService(harness.repo as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.findById(makeCtx({ organizationId: null }), 'inv-uuid'),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : retourne le DTO', async () => {
      harness.repo.findById.mockResolvedValue(makeRow());

      const result = await service.findById(makeCtx(), 'inv-uuid');

      expect(harness.repo.findById).toHaveBeenCalledWith(
        expect.anything(),
        'inv-uuid',
      );
      expect(result.id).toBe('inv-uuid');
      expect(result.invitationKind).toBe('staff');
    });

    it('404 si introuvable', async () => {
      harness.repo.findById.mockResolvedValue(null);

      await expect(service.findById(makeCtx(), 'ghost')).rejects.toThrow(
        NotFoundException,
      );
    });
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
      harness.repo.list.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'inv-2' })],
        nextCursor: 'cursor-abc',
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(harness.repo.list).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        { limit: 50 },
      );
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('vide', async () => {
      harness.repo.list.mockResolvedValue({
        rows: [],
        nextCursor: null,
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update — assertPending en pré-check
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.update(makeCtx({ organizationId: null }), 'inv-uuid', {
          periodFrom: '2026-01-01',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('404 si invitation introuvable', async () => {
      harness.repo.findById.mockResolvedValue(null);

      await expect(
        service.update(makeCtx(), 'inv-uuid', { periodFrom: '2026-01-01' }),
      ).rejects.toThrow(NotFoundException);

      expect(harness.repo.updatePeriod).not.toHaveBeenCalled();
    });

    it('409 si invitation déjà acceptée', async () => {
      harness.repo.findById.mockResolvedValue(
        makeRow({ acceptedAt: new Date() }),
      );

      await expect(
        service.update(makeCtx(), 'inv-uuid', { periodFrom: '2026-01-01' }),
      ).rejects.toThrow(ConflictException);

      expect(harness.repo.updatePeriod).not.toHaveBeenCalled();
    });

    it('409 si invitation déjà révoquée', async () => {
      harness.repo.findById.mockResolvedValue(
        makeRow({ revokedAt: new Date() }),
      );

      await expect(
        service.update(makeCtx(), 'inv-uuid', { periodFrom: '2026-01-01' }),
      ).rejects.toThrow(ConflictException);
    });

    it('409 si invitation expirée', async () => {
      harness.repo.findById.mockResolvedValue(
        makeRow({ expiresAt: new Date(Date.now() - 3600 * 1000) }),
      );

      await expect(
        service.update(makeCtx(), 'inv-uuid', { periodFrom: '2026-01-01' }),
      ).rejects.toThrow(ConflictException);
    });

    it('happy path : expiresInSeconds converti en date absolue', async () => {
      harness.repo.findById.mockResolvedValue(makeRow());
      harness.repo.updatePeriod.mockResolvedValue(makeRow());

      const before = Date.now();
      await service.update(makeCtx(), 'inv-uuid', {
        expiresInSeconds: 86400,
      });
      const after = Date.now();

      const callArgs = harness.repo.updatePeriod.mock.calls[0][2];
      const expiresAtMs = callArgs.expiresAt.getTime();

      // expiresAt ≈ now() + 86400s (±50ms pour le temps de test)
      expect(expiresAtMs).toBeGreaterThanOrEqual(before + 86400 * 1000);
      expect(expiresAtMs).toBeLessThanOrEqual(after + 86400 * 1000 + 50);
    });

    it('404 si modifié entre-temps (repo retourne null)', async () => {
      harness.repo.findById.mockResolvedValue(makeRow());
      harness.repo.updatePeriod.mockResolvedValue(null);

      await expect(
        service.update(makeCtx(), 'inv-uuid', { periodFrom: '2026-01-01' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — soft-revoke
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.revoke(makeCtx({ organizationId: null }), 'inv-uuid'),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : retourne la row révoquée', async () => {
      harness.repo.revoke.mockResolvedValue(makeRow({ revokedAt: new Date() }));

      const result = await service.revoke(makeCtx(), 'inv-uuid');

      expect(harness.repo.revoke).toHaveBeenCalledWith(
        expect.anything(),
        'inv-uuid',
      );
      expect(result.revokedAt).not.toBeNull();
    });

    it("404 si déjà consommée ou introuvable (ne pas révéler l'état)", async () => {
      harness.repo.revoke.mockResolvedValue(null);

      await expect(service.revoke(makeCtx(), 'inv-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
