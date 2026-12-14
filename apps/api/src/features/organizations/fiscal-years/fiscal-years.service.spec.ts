/**
 * Rôle : Tests unitaires de `FiscalYearsService`. Le
 * `FiscalYearsRepository` est mocké via `vi.fn()`.
 *
 * ⚠️ **Pas de `update`** : un exercice fiscal est immuable une fois
 *    créé. Le service n'expose que `list`, `create`, `close`.
 *
 * ⚠️ **`create` — pré-check chevauchement** : le service appelle
 *    `findOverlapping` AVANT `create` pour un message clair → 409. En
 *    cas de race, la contrainte EXCLUDE DB rattrape côté filtre
 *    global (non testée en unitaire).
 *
 * Couverture exhaustive :
 *   - `list` : requireOrgId, happy path, vide
 *   - `create` : requireOrgId, 409 (chevauchement détecté), happy path
 *   - `close` : requireOrgId, 500 (userId null), happy path, 404
 *     (déjà clôturé)
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/fiscal-years/fiscal-years.service.ts`
 *   - `apps/api/src/features/organizations/fiscal-years/fiscal-years.repository.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0013_cemac_multicountry`
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { FiscalYearsService } from './fiscal-years.service';
import type { FiscalYearsRow } from './fiscal-years.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['organization.read', 'accounting.close_period']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(overrides: Partial<FiscalYearsRow> = {}): FiscalYearsRow {
  return {
    id: 'fy-uuid',
    organizationId: 'org-uuid',
    label: '2026',
    period: { from: '2026-01-01', to: '2027-01-01' },
    status: 'open',
    closedAt: null,
    closedBy: null,
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    listByOrganization: ReturnType<typeof vi.fn>;
    findOverlapping: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      findById: vi.fn(),
      listByOrganization: vi.fn(),
      findOverlapping: vi.fn(),
      create: vi.fn(),
      close: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('FiscalYearsService', () => {
  let harness: Harness;
  let service: FiscalYearsService;

  beforeEach(() => {
    harness = createHarness();
    service = new FiscalYearsService(harness.repo as never);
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
        rows: [makeRow(), makeRow({ id: 'fy-2' })],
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

  // ──────────────────────────────────────────────────────────────────────
  // create — pré-check chevauchement
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.create(makeCtx({ organizationId: null }), {
          label: '2026',
          period: { from: '2026-01-01', to: '2027-01-01' },
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('409 si chevauchement détecté (message clair)', async () => {
      harness.repo.findOverlapping.mockResolvedValue(
        makeRow({
          label: 'Exercice 2025-2026',
          period: { from: '2025-06-01', to: '2026-06-01' },
        }),
      );

      await expect(
        service.create(makeCtx(), {
          label: '2026',
          period: { from: '2026-01-01', to: '2027-01-01' },
        }),
      ).rejects.toThrow(ConflictException);

      // Le repo.create NE doit PAS être appelé si chevauchement
      expect(harness.repo.create).not.toHaveBeenCalled();
    });

    it('happy path : pas de chevauchement, create appelé', async () => {
      harness.repo.findOverlapping.mockResolvedValue(null);
      harness.repo.create.mockResolvedValue(makeRow());

      const result = await service.create(makeCtx(), {
        label: '2026',
        period: { from: '2026-01-01', to: '2027-01-01' },
      });

      expect(harness.repo.create).toHaveBeenCalledWith(expect.anything(), {
        organizationId: 'org-uuid',
        label: '2026',
        from: '2026-01-01',
        to: '2027-01-01',
      });
      expect(result.label).toBe('2026');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // close — clôture terminale
  // ──────────────────────────────────────────────────────────────────────

  describe('close', () => {
    it('requireOrgId : throws si organizationId null', async () => {
      await expect(
        service.close(makeCtx({ organizationId: null }), 'fy-uuid', {}),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('500 si userId null (bug de câblage)', async () => {
      await expect(
        service.close(makeCtx({ userId: null }), 'fy-uuid', {}),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.repo.close).not.toHaveBeenCalled();
    });

    it('happy path : closed_at + closed_by posés ensemble', async () => {
      harness.repo.close.mockResolvedValue(
        makeRow({
          status: 'closed',
          closedAt: new Date('2026-12-31T23:59:59Z'),
          closedBy: 'admin-uuid',
        }),
      );

      const result = await service.close(makeCtx(), 'fy-uuid', {});

      expect(harness.repo.close).toHaveBeenCalledWith(
        expect.anything(),
        'fy-uuid',
        'admin-uuid',
      );
      expect(result.status).toBe('closed');
      expect(result.closedBy).toBe('admin-uuid');
    });

    it('404 si déjà clôturé ou introuvable', async () => {
      harness.repo.close.mockResolvedValue(null);

      await expect(service.close(makeCtx(), 'fy-uuid', {})).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
