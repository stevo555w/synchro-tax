/**
 * Rôle : Tests unitaires de `OrganizationVerificationsService`. Le
 * `OrganizationVerificationsRepository` est mocké via `vi.fn()`.
 *
 * ⚠️ **Table append-only** : le service n'expose que `list` et `create`
 *    — aucune méthode update/delete à tester (impossible par conception).
 *
 * ⚠️ **Cohérence `source` ↔ `checkedBy`** : le service positionne
 *    `checkedBy = ctx.userId` quand `source='manual_review'`, et
 *    `checkedBy = null` quand `source='integration'`. Un test dédié
 *    vérifie chaque branche, plus le cas `ctx.userId` null.
 *
 * Couverture exhaustive :
 *   - `list` : requireOrgId, happy path, pagination, vide
 *   - `create` : requireOrgId, happy path manual_review (userId posé),
 *     happy path integration (userId ignoré → null), 500 si
 *     manual_review + userId null
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/organization-verifications/organization-verifications.service.ts`
 *   - `apps/api/src/features/organizations/organization-verifications/organization-verifications.repository.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { OrganizationVerificationsService } from './verifications.service';
import type { OrganizationVerificationsRow } from './verifications.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['organization.read', 'organization.update']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<OrganizationVerificationsRow> = {},
): OrganizationVerificationsRow {
  return {
    id: 'v-uuid',
    organizationId: 'org-uuid',
    checkType: 'niu',
    result: 'verified',
    source: 'manual_review',
    externalReference: 'DGI-001',
    checkedBy: 'admin-uuid',
    checkedAt: new Date('2026-06-01T00:00:00Z'),
    details: { provider: 'cm_dgi_atom', httpStatus: 200 },
    ...overrides,
  };
}

interface Harness {
  repo: {
    listByOrganization: ReturnType<typeof vi.fn>;
    findLatestByType: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      listByOrganization: vi.fn(),
      findLatestByType: vi.fn(),
      create: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationVerificationsService', () => {
  let harness: Harness;
  let service: OrganizationVerificationsService;

  beforeEach(() => {
    harness = createHarness();
    service = new OrganizationVerificationsService(harness.repo as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — lecture paginée
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.list(makeCtx({ organizationId: null }), { limit: 50 }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : retourne items mappés + nextCursor', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'v-2' })],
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

    it('vide → items=[] nextCursor=null', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [],
        nextCursor: null,
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — insertion append-only
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.create(makeCtx({ organizationId: null }), {
          checkType: 'niu',
          result: 'verified',
          source: 'manual_review',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('source=manual_review : checkedBy = ctx.userId', async () => {
      harness.repo.create.mockResolvedValue(makeRow());

      const result = await service.create(makeCtx(), {
        checkType: 'niu',
        result: 'verified',
        source: 'manual_review',
      });

      expect(harness.repo.create).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        'admin-uuid', // ← userId déduit du contexte
        expect.objectContaining({ source: 'manual_review' }),
      );
      expect(result.checkedBy).toBe('admin-uuid');
    });

    it('source=integration : checkedBy = null (userId ignoré)', async () => {
      harness.repo.create.mockResolvedValue(
        makeRow({ source: 'integration', checkedBy: null }),
      );

      await service.create(makeCtx(), {
        checkType: 'niu',
        result: 'verified',
        source: 'integration',
      });

      expect(harness.repo.create).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        null, // ← jamais userId pour integration
        expect.objectContaining({ source: 'integration' }),
      );
    });

    it('500 si source=manual_review mais ctx.userId null', async () => {
      await expect(
        service.create(makeCtx({ userId: null }), {
          checkType: 'niu',
          result: 'verified',
          source: 'manual_review',
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.repo.create).not.toHaveBeenCalled();
    });

    it('source=integration avec userId null : pas de 500', async () => {
      harness.repo.create.mockResolvedValue(
        makeRow({ source: 'integration', checkedBy: null }),
      );

      await service.create(makeCtx({ userId: null }), {
        checkType: 'niu',
        result: 'verified',
        source: 'integration',
      });

      expect(harness.repo.create).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        null,
        expect.anything(),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findLatestByType — dernière vérification d'un type
  // ──────────────────────────────────────────────────────────────────────

  describe('findLatestByType', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.findLatestByType(makeCtx({ organizationId: null }), 'niu'),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.repo.findLatestByType).not.toHaveBeenCalled();
    });

    it('happy path : retourne le DTO de la dernière vérification', async () => {
      harness.repo.findLatestByType.mockResolvedValue(makeRow());

      const result = await service.findLatestByType(makeCtx(), 'niu');

      expect(harness.repo.findLatestByType).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        'niu',
      );
      expect(result.id).toBe('v-uuid');
      expect(result.checkType).toBe('niu');
      expect(result.result).toBe('verified');
      expect(result.checkedAt).toBe('2026-06-01T00:00:00.000Z');
    });

    it('404 avec code verifications.none_for_type si null', async () => {
      harness.repo.findLatestByType.mockResolvedValue(null);

      await expect(
        service.findLatestByType(makeCtx(), 'identity'),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.findLatestByType(makeCtx(), 'identity'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'verifications.none_for_type',
        }),
      });
    });

    it('propage checkType à repo pour chaque type', async () => {
      harness.repo.findLatestByType.mockResolvedValue(makeRow());

      await service.findLatestByType(makeCtx(), 'activity');

      expect(harness.repo.findLatestByType).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        'activity',
      );
    });
  });
});
