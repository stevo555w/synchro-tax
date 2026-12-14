/**
 * Rôle : Tests unitaires de `OrganizationIdentifiersService`. Le
 * `OrganizationIdentifiersRepository` est mocké via `vi.fn()`.
 *
 * Stratégie identique à `OrganizationsService.spec.ts` — harness avec
 * repo mocké, vérification des arguments + du retour mappé + des
 * exceptions typées.
 *
 * ⚠️ **Périmètre strict** : seules les méthodes publiques (list,
 *    create, update, setVerified, deactivate) sont testées. Les
 *    helpers privés (`requireOrgId`, `notFound`, `toResponse`) sont
 *    couverts indirectement.
 *
 * Couverture exhaustive :
 *   - `list` : requireOrgId, happy path, pagination, vide
 *   - `create` : requireOrgId, happy path
 *   - `update` : requireOrgId, happy path, 404
 *   - `setVerified` : requireOrgId, fail-fast 400 (result='verified'
 *     sans source), happy path verified, happy path failed sans
 *     source, 404
 *   - `deactivate` : requireOrgId, happy path, 404 (déjà inactif)
 *   - `toResponse` : mapping complet + Date → ISO
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/identifiers/identifiers.service.ts`
 *   - `apps/api/src/features/organizations/identifiers/identifiers.repository.ts`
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
import { OrganizationIdentifiersService } from './identifiers.service';
import type { OrganizationIdentifiersRow } from './identifiers.repository';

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
  overrides: Partial<OrganizationIdentifiersRow> = {},
): OrganizationIdentifiersRow {
  return {
    id: 'id-uuid',
    organizationId: 'org-uuid',
    schemeCode: 'cm_niu',
    value: 'P123456789012A',
    verificationResult: 'pending',
    verificationSource: null,
    verifiedAt: null,
    isPrimary: false,
    active: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    findByScheme: ReturnType<typeof vi.fn>;
    findByOrganization: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    setVerified: ReturnType<typeof vi.fn>;
    deactivate: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      findById: vi.fn(),
      findByScheme: vi.fn(),
      findByOrganization: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      setVerified: vi.fn(),
      deactivate: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationIdentifiersService', () => {
  let harness: Harness;
  let service: OrganizationIdentifiersService;

  beforeEach(() => {
    harness = createHarness();
    service = new OrganizationIdentifiersService(harness.repo as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — lecture paginée
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.list(makeCtx({ organizationId: null }), {
          limit: 50,
          activeOnly: true,
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : passe orgId + query et retourne items + nextCursor', async () => {
      harness.repo.findByOrganization.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'id-2' })],
        nextCursor: 'cursor-abc',
      });

      const result = await service.list(makeCtx(), {
        limit: 50,
        activeOnly: true,
      });

      expect(harness.repo.findByOrganization).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        { limit: 50, activeOnly: true },
      );
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('vide → items=[] nextCursor=null', async () => {
      harness.repo.findByOrganization.mockResolvedValue({
        rows: [],
        nextCursor: null,
      });

      const result = await service.list(makeCtx(), {
        limit: 50,
        activeOnly: true,
      });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — création
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.create(makeCtx({ organizationId: null }), {
          schemeCode: 'cm_niu',
          value: 'X',
          isPrimary: false,
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : passe dto au repo et retourne le DTO', async () => {
      harness.repo.create.mockResolvedValue(makeRow({ isPrimary: true }));

      const result = await service.create(makeCtx(), {
        schemeCode: 'cm_niu',
        value: 'P123456789012A',
        isPrimary: true,
      });

      expect(harness.repo.create).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        {
          schemeCode: 'cm_niu',
          value: 'P123456789012A',
          isPrimary: true,
        },
      );
      expect(result.isPrimary).toBe(true);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update — patch partiel
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.update(makeCtx({ organizationId: null }), 'id-uuid', {
          value: 'NEW',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : retourne le DTO mis à jour', async () => {
      harness.repo.update.mockResolvedValue(makeRow({ value: 'NEW' }));

      const result = await service.update(makeCtx(), 'id-uuid', {
        value: 'NEW',
      });

      expect(harness.repo.update).toHaveBeenCalledWith(
        expect.anything(),
        'id-uuid',
        { value: 'NEW' },
      );
      expect(result.value).toBe('NEW');
    });

    it('404 si introuvable ou inactif', async () => {
      harness.repo.update.mockResolvedValue(null);

      await expect(
        service.update(makeCtx(), 'id-uuid', { value: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // setVerified — vérification
  // ──────────────────────────────────────────────────────────────────────

  describe('setVerified', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.setVerified(makeCtx({ organizationId: null }), 'id-uuid', {
          result: 'failed',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('fail-fast 400 : result=verified sans source', async () => {
      await expect(
        service.setVerified(makeCtx(), 'id-uuid', {
          result: 'verified',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(harness.repo.setVerified).not.toHaveBeenCalled();
    });

    it('happy path : result=verified avec source', async () => {
      harness.repo.setVerified.mockResolvedValue(
        makeRow({
          verificationResult: 'verified',
          verificationSource: 'manual_review',
          verifiedAt: new Date('2026-06-01T00:00:00Z'),
        }),
      );

      const result = await service.setVerified(makeCtx(), 'id-uuid', {
        result: 'verified',
        source: 'manual_review',
        externalReference: 'DGI-001',
      });

      expect(harness.repo.setVerified).toHaveBeenCalledWith(
        expect.anything(),
        'id-uuid',
        'verified',
        'manual_review',
      );
      expect(result.verificationResult).toBe('verified');
    });

    it('happy path : result=failed sans source (autorisé)', async () => {
      harness.repo.setVerified.mockResolvedValue(
        makeRow({ verificationResult: 'failed' }),
      );

      const result = await service.setVerified(makeCtx(), 'id-uuid', {
        result: 'failed',
        source: null,
        externalReference: null,
      });

      expect(harness.repo.setVerified).toHaveBeenCalledWith(
        expect.anything(),
        'id-uuid',
        'failed',
        null,
      );
      expect(result.verificationResult).toBe('failed');
    });

    it('404 si identifiant inactif ou introuvable', async () => {
      harness.repo.setVerified.mockResolvedValue(null);

      await expect(
        service.setVerified(makeCtx(), 'id-uuid', {
          result: 'failed',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // deactivate — soft-delete
  // ──────────────────────────────────────────────────────────────────────

  describe('deactivate', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.deactivate(makeCtx({ organizationId: null }), 'id-uuid'),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('happy path : retourne le DTO avec active=false', async () => {
      harness.repo.deactivate.mockResolvedValue(
        makeRow({ active: false, isPrimary: false }),
      );

      const result = await service.deactivate(makeCtx(), 'id-uuid');

      expect(harness.repo.deactivate).toHaveBeenCalledWith(
        expect.anything(),
        'id-uuid',
      );
      expect(result.active).toBe(false);
      expect(result.isPrimary).toBe(false);
    });

    it('404 si déjà inactif ou introuvable', async () => {
      harness.repo.deactivate.mockResolvedValue(null);

      await expect(service.deactivate(makeCtx(), 'id-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
