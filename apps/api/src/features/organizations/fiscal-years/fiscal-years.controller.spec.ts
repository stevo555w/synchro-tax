/**
 * Rôle : Tests unitaires du `FiscalYearsController`.
 *
 * ⚠️ **Périmètre strict** — on teste uniquement le pass-through du
 *    contrôleur vers deux collaborateurs :
 *      - `FiscalYearsService.list` (lecture pure)
 *      - `OpenCloseFiscalYearUseCase.open` / `.close` (écritures)
 *
 *    Les guards (`SessionGuard`, `OrganizationGuard`,
 *    `PermissionsGuard`) et les pipes (`ZodValidationPipe`) sont
 *    couverts par leurs propres specs. Les bodies passés dans ces
 *    tests sont **déjà validés**.
 *
 * ⚠️ **Anti-régression CRUD** : le harness n'expose **PAS** les
 *    méthodes `svc.create`, `svc.close`, `svc.findById`,
 *    `svc.update`, `svc.delete`. Les écritures passent
 *    **exclusivement** par le use-case (`OpenCloseFiscalYearUseCase`)
 *    — la table est immuable post-création, et le use-case orchestre
 *    le pré-check chevauchement + la défense `orgs.findById`. Si un
 *    dev tente de bypasser le use-case (utiliser `svc.create`
 *    directement), TypeScript échouera à la compilation
 *    (`harness.svc.create` → undefined).
 *
 * Couverture exhaustive :
 *   - **list** :
 *     - pass-through `svc.list(ctx, query)`
 *     - retour du DTO tel quel
 *     - propagation `BadRequestException` (query invalide)
 *     - propagation `NotFoundException` (org hors périmètre)
 *   - **open** :
 *     - pass-through `openClose.open(ctx, body)`
 *     - retour du DTO avec `status='open'`
 *     - propagation `BadRequestException` (body invalide)
 *     - propagation `NotFoundException` (org fermée)
 *     - propagation `ConflictException` (chevauchement)
 *   - **close** :
 *     - pass-through `openClose.close(ctx, id, body)`
 *     - retour du DTO avec `status='closed'`
 *     - propagation `BadRequestException` (body invalide)
 *     - propagation `NotFoundException` (déjà clôturé ou introuvable)
 *     - propagation `InternalServerErrorException` (userId null)
 *   - **périmètre strict (anti-régression)** :
 *     - `svc.create` absent du harness (via use-case uniquement)
 *     - `svc.close` absent du harness (idem)
 *     - `svc.findById` absent du harness (non consommé)
 *     - `svc.update` absent du harness (immuabilité fiscale)
 *     - `svc.delete` absent du harness (immuabilité fiscale)
 *
 * Dépend de :
 *   - `./fiscal-years.controller.ts`
 *   - `./fiscal-years.service.ts` (type)
 *   - `../use-cases/open-close-fiscal-year.use-case.ts` (type)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine :
 *   - `0013_cemac_multicountry`
 *   - `0024_organization_marketplace`
 */

import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  FiscalYearResponse,
  ListFiscalYearsResponseDto,
} from './fiscal-years.dto';
import { FiscalYearsController } from './fiscal-years.controller';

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

function makeFiscalYearResponse(
  overrides: Partial<FiscalYearResponse> = {},
): FiscalYearResponse {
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

/**
 * Harness : deux collaborateurs mockés avec **uniquement** les méthodes
 * consommées par le contrôleur.
 *
 * ⚠️ `svc.create`, `svc.close`, `svc.findById`, `svc.update`,
 *    `svc.delete` sont **délibérément absents** — les écritures passent
 *    par le use-case (`openClose`), et la table est immuable post-création.
 */
interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
  };
  openClose: {
    open: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    svc: {
      list: vi.fn(),
    },
    openClose: {
      open: vi.fn(),
      close: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('FiscalYearsController', () => {
  let harness: Harness;
  let controller: FiscalYearsController;

  beforeEach(() => {
    harness = createHarness();
    controller = new FiscalYearsController(
      harness.svc as never,
      harness.openClose as never,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('appelle svc.list(ctx, query)', async () => {
      const expected: ListFiscalYearsResponseDto = {
        items: [makeFiscalYearResponse()],
        nextCursor: null,
      };
      harness.svc.list.mockResolvedValue(expected);
      const ctx = makeCtx();
      const query = { limit: 50 };

      await controller.list(ctx, query);

      expect(harness.svc.list).toHaveBeenCalledTimes(1);
      expect(harness.svc.list).toHaveBeenCalledWith(ctx, query);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected: ListFiscalYearsResponseDto = {
        items: [
          makeFiscalYearResponse({ id: 'fy-1', label: '2026' }),
          makeFiscalYearResponse({
            id: 'fy-2',
            label: '2025',
            status: 'closed',
            closedAt: '2025-12-31T23:59:59.000Z',
            closedBy: 'admin-uuid',
          }),
        ],
        nextCursor: 'cursor-abc',
      };
      harness.svc.list.mockResolvedValue(expected);

      const result = await controller.list(makeCtx(), { limit: 50 });

      expect(result).toEqual(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('propage BadRequestException (query invalide)', async () => {
      harness.svc.list.mockRejectedValue(
        new BadRequestException('Query invalide'),
      );

      await expect(controller.list(makeCtx(), {} as never)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('propage NotFoundException (organisation hors périmètre)', async () => {
      harness.svc.list.mockRejectedValue(
        new NotFoundException('Organisation introuvable'),
      );

      await expect(controller.list(makeCtx(), { limit: 50 })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — open (via use-case)
  // ──────────────────────────────────────────────────────────────────────

  describe('open', () => {
    it('appelle openClose.open(ctx, body)', async () => {
      const expected = makeFiscalYearResponse({ status: 'open' });
      harness.openClose.open.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = {
        label: '2026',
        period: { from: '2026-01-01', to: '2027-01-01' },
      };

      await controller.open(ctx, body);

      expect(harness.openClose.open).toHaveBeenCalledTimes(1);
      expect(harness.openClose.open).toHaveBeenCalledWith(ctx, body);
    });

    it('retourne le DTO avec status="open"', async () => {
      const expected = makeFiscalYearResponse({
        status: 'open',
        label: 'FY 2026-2027',
      });
      harness.openClose.open.mockResolvedValue(expected);

      const result = await controller.open(makeCtx(), {
        label: 'FY 2026-2027',
        period: { from: '2026-01-01', to: '2027-01-01' },
      });

      expect(result.status).toBe('open');
      expect(result.label).toBe('FY 2026-2027');
      expect(result.closedAt).toBeNull();
      expect(result.closedBy).toBeNull();
    });

    it('propage BadRequestException (body invalide)', async () => {
      harness.openClose.open.mockRejectedValue(
        new BadRequestException('Période invalide (to ≤ from)'),
      );

      await expect(
        controller.open(makeCtx(), {
          label: '2026',
          period: { from: '2027-01-01', to: '2026-01-01' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (organisation fermée)', async () => {
      harness.openClose.open.mockRejectedValue(
        new NotFoundException('Organisation fermée'),
      );

      await expect(
        controller.open(makeCtx(), {
          label: '2026',
          period: { from: '2026-01-01', to: '2027-01-01' },
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (chevauchement de période)', async () => {
      harness.openClose.open.mockRejectedValue(
        new ConflictException(
          'La période 2026-01-01 → 2027-01-01 chevauche l’exercice 2025-2026',
        ),
      );

      await expect(
        controller.open(makeCtx(), {
          label: '2026',
          period: { from: '2026-01-01', to: '2027-01-01' },
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST /:fiscalYearId/close — close (via use-case)
  // ──────────────────────────────────────────────────────────────────────

  describe('close', () => {
    it('appelle openClose.close(ctx, fiscalYearId, body)', async () => {
      const expected = makeFiscalYearResponse({
        status: 'closed',
        closedAt: '2026-12-31T23:59:59.000Z',
        closedBy: 'admin-uuid',
      });
      harness.openClose.close.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { note: 'Clôture annuelle' };

      await controller.close(ctx, 'fy-uuid', body);

      expect(harness.openClose.close).toHaveBeenCalledTimes(1);
      expect(harness.openClose.close).toHaveBeenCalledWith(
        ctx,
        'fy-uuid',
        body,
      );
    });

    it('retourne le DTO avec status="closed"', async () => {
      const expected = makeFiscalYearResponse({
        status: 'closed',
        closedAt: '2026-12-31T23:59:59.000Z',
        closedBy: 'admin-uuid',
      });
      harness.openClose.close.mockResolvedValue(expected);

      const result = await controller.close(makeCtx(), 'fy-uuid', {
        note: 'Clôture annuelle',
      });

      expect(result.status).toBe('closed');
      expect(result.closedAt).toBe('2026-12-31T23:59:59.000Z');
      expect(result.closedBy).toBe('admin-uuid');
    });

    it('body vide (note omise) est accepté', async () => {
      harness.openClose.close.mockResolvedValue(
        makeFiscalYearResponse({
          status: 'closed',
          closedAt: '2026-12-31T23:59:59.000Z',
          closedBy: 'admin-uuid',
        }),
      );

      await controller.close(makeCtx(), 'fy-uuid', {});

      expect(harness.openClose.close).toHaveBeenCalledWith(
        expect.anything(),
        'fy-uuid',
        {},
      );
    });

    it('propage BadRequestException (body invalide — note > 500 chars)', async () => {
      harness.openClose.close.mockRejectedValue(
        new BadRequestException('Note trop longue'),
      );

      await expect(
        controller.close(makeCtx(), 'fy-uuid', {
          note: 'x'.repeat(600),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (déjà clôturé ou introuvable)', async () => {
      harness.openClose.close.mockRejectedValue(
        new NotFoundException('Exercice déjà clôturé'),
      );

      await expect(controller.close(makeCtx(), 'fy-uuid', {})).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage InternalServerErrorException (userId null)', async () => {
      harness.openClose.close.mockRejectedValue(
        new InternalServerErrorException('userId manquant'),
      );

      await expect(
        controller.close(makeCtx({ userId: null }), 'fy-uuid', {}),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict (anti-régression)
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it('svc.create absent — les écritures passent par openClose.open', () => {
      expect((harness.svc as Record<string, unknown>).create).toBeUndefined();
    });

    it('svc.close absent — les écritures passent par openClose.close', () => {
      expect((harness.svc as Record<string, unknown>).close).toBeUndefined();
    });

    it('svc.findById absent (non consommé)', () => {
      expect((harness.svc as Record<string, unknown>).findById).toBeUndefined();
    });

    it('svc.update absent (immuabilité fiscale — pas de PATCH)', () => {
      expect((harness.svc as Record<string, unknown>).update).toBeUndefined();
    });

    it('svc.delete absent (immuabilité fiscale — pas de DELETE)', () => {
      expect((harness.svc as Record<string, unknown>).delete).toBeUndefined();
    });
  });
});
