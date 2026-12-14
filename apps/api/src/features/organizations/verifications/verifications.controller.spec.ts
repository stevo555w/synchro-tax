/**
 * Rôle : Tests unitaires du `OrganizationVerificationsController`.
 *
 * ⚠️ **Périmètre strict** — on teste uniquement le pass-through du
 *    contrôleur vers `OrganizationVerificationsService`, plus la
 *    validation manuelle de `checkType` (path param). Les guards
 *    (`SessionGuard`, `OrganizationGuard`, `PermissionsGuard`) et les
 *    pipes (`ZodValidationPipe`) sont couverts par leurs propres specs.
 *
 * Couverture exhaustive :
 *   - **findLatestByType** :
 *     - appelle `svc.findLatestByType(ctx, checkType)` avec le bon type
 *     - retourne le DTO du service tel quel
 *     - **400** si `checkType` invalide (3 valeurs testées)
 *     - propage `NotFoundException` (aucune vérification de ce type)
 *   - **list** :
 *     - appelle `svc.list(ctx, query)`
 *     - retourne le résultat
 *     - propage `BadRequestException` (query invalide)
 *   - **create** :
 *     - appelle `svc.create(ctx, body)`
 *     - retourne le résultat
 *     - propage `BadRequestException` (body invalide)
 *     - propage `InternalServerErrorException` (manual_review + userId null)
 *   - **périmètre strict** :
 *     - `svc.update` absent du harness (table append-only)
 *     - `svc.delete` absent du harness
 *     - `svc.findById` absent du harness
 *
 * Dépend de :
 *   - `./organization-verifications.controller.ts`
 *   - `./organization-verifications.service.ts` (type)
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
import type {
  ListVerificationsResponseDto,
  VerificationResponse,
} from './verifications.dto';
import { OrganizationVerificationsController } from './verifications.controller';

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

function makeVerificationResponse(
  overrides: Partial<VerificationResponse> = {},
): VerificationResponse {
  return {
    id: 'v-uuid',
    organizationId: 'org-uuid',
    checkType: 'niu',
    result: 'verified',
    source: 'manual_review',
    externalReference: 'DGI-2026-001',
    checkedBy: 'admin-uuid',
    checkedAt: '2026-06-01T00:00:00.000Z',
    details: { provider: 'cm_dgi_atom', httpStatus: 200 },
    ...overrides,
  };
}

/**
 * Harness : uniquement les méthodes publiques consommées. Les méthodes
 * `update`, `delete`, `findById` sont **délibérément absentes** — la
 * table est append-only, le contrôleur ne doit jamais les appeler.
 */
interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    findLatestByType: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    svc: {
      list: vi.fn(),
      findLatestByType: vi.fn(),
      create: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationVerificationsController', () => {
  let harness: Harness;
  let controller: OrganizationVerificationsController;

  beforeEach(() => {
    harness = createHarness();
    controller = new OrganizationVerificationsController(harness.svc as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /latest/:checkType — findLatestByType
  // ──────────────────────────────────────────────────────────────────────

  describe('findLatestByType', () => {
    it('appelle svc.findLatestByType(ctx, checkType)', async () => {
      const expected = makeVerificationResponse();
      harness.svc.findLatestByType.mockResolvedValue(expected);
      const ctx = makeCtx();

      await controller.findLatestByType(ctx, 'niu');

      expect(harness.svc.findLatestByType).toHaveBeenCalledTimes(1);
      expect(harness.svc.findLatestByType).toHaveBeenCalledWith(ctx, 'niu');
    });

    it('retourne le DTO du service tel quel', async () => {
      const expected = makeVerificationResponse({
        result: 'verified',
        externalReference: 'DGI-2026-001',
      });
      harness.svc.findLatestByType.mockResolvedValue(expected);

      const result = await controller.findLatestByType(makeCtx(), 'niu');

      expect(result).toEqual(expected);
      expect(result.checkType).toBe('niu');
      expect(result.result).toBe('verified');
    });

    it('happy path : checkType="identity" propagé', async () => {
      harness.svc.findLatestByType.mockResolvedValue(
        makeVerificationResponse({ checkType: 'identity' }),
      );

      await controller.findLatestByType(makeCtx(), 'identity');

      expect(harness.svc.findLatestByType).toHaveBeenCalledWith(
        expect.anything(),
        'identity',
      );
    });

    it('happy path : checkType="activity" propagé', async () => {
      harness.svc.findLatestByType.mockResolvedValue(
        makeVerificationResponse({ checkType: 'activity' }),
      );

      await controller.findLatestByType(makeCtx(), 'activity');

      expect(harness.svc.findLatestByType).toHaveBeenCalledWith(
        expect.anything(),
        'activity',
      );
    });

    it('400 si checkType="invalid" (hors enum)', async () => {
      await expect(
        controller.findLatestByType(makeCtx(), 'invalid'),
      ).rejects.toThrow(BadRequestException);
      expect(harness.svc.findLatestByType).not.toHaveBeenCalled();
    });

    it('400 si checkType="" (chaîne vide)', async () => {
      await expect(controller.findLatestByType(makeCtx(), '')).rejects.toThrow(
        BadRequestException,
      );
      expect(harness.svc.findLatestByType).not.toHaveBeenCalled();
    });

    it('400 si checkType="NIU" (majuscules rejetées)', async () => {
      await expect(
        controller.findLatestByType(makeCtx(), 'NIU'),
      ).rejects.toThrow(BadRequestException);
      expect(harness.svc.findLatestByType).not.toHaveBeenCalled();
    });

    it('400 avec code verifications.invalid_check_type', async () => {
      await expect(
        controller.findLatestByType(makeCtx(), 'nope'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'verifications.invalid_check_type',
        }),
      });
    });

    it('propage NotFoundException (aucune vérification de ce type)', async () => {
      harness.svc.findLatestByType.mockRejectedValue(
        new NotFoundException('Aucune vérification'),
      );

      await expect(
        controller.findLatestByType(makeCtx(), 'identity'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('appelle svc.list(ctx, query)', async () => {
      const expected: ListVerificationsResponseDto = {
        items: [makeVerificationResponse()],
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
      const expected: ListVerificationsResponseDto = {
        items: [
          makeVerificationResponse({ id: 'v-1' }),
          makeVerificationResponse({ id: 'v-2' }),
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
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('appelle svc.create(ctx, body)', async () => {
      const expected = makeVerificationResponse();
      harness.svc.create.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = {
        checkType: 'niu' as const,
        result: 'verified' as const,
        source: 'manual_review' as const,
        externalReference: 'DGI-2026-001',
      };

      await controller.create(ctx, body);

      expect(harness.svc.create).toHaveBeenCalledTimes(1);
      expect(harness.svc.create).toHaveBeenCalledWith(ctx, body);
    });

    it('retourne le DTO créé tel quel', async () => {
      const expected = makeVerificationResponse({
        result: 'failed',
        externalReference: 'DGI-2026-002',
      });
      harness.svc.create.mockResolvedValue(expected);

      const result = await controller.create(makeCtx(), {
        checkType: 'niu',
        result: 'failed',
        source: 'manual_review',
        externalReference: 'DGI-2026-002',
      });

      expect(result).toEqual(expected);
      expect(result.result).toBe('failed');
    });

    it('happy path : source="integration" propagé', async () => {
      harness.svc.create.mockResolvedValue(
        makeVerificationResponse({
          source: 'integration',
          checkedBy: null,
        }),
      );

      await controller.create(makeCtx(), {
        checkType: 'niu',
        result: 'verified',
        source: 'integration',
      });

      expect(harness.svc.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ source: 'integration' }),
      );
    });

    it('propage BadRequestException (body invalide)', async () => {
      harness.svc.create.mockRejectedValue(
        new BadRequestException('Body invalide'),
      );

      await expect(controller.create(makeCtx(), {} as never)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('propage InternalServerErrorException (manual_review + userId null)', async () => {
      harness.svc.create.mockRejectedValue(
        new InternalServerErrorException(
          'checkedBy requis pour source="manual_review"',
        ),
      );

      await expect(
        controller.create(makeCtx({ userId: null }), {
          checkType: 'niu',
          result: 'verified',
          source: 'manual_review',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict — table append-only
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict — append-only', () => {
    it("le harness n'expose PAS svc.update (table append-only)", () => {
      expect((harness.svc as Record<string, unknown>).update).toBeUndefined();
    });

    it("le harness n'expose PAS svc.delete (table append-only)", () => {
      expect((harness.svc as Record<string, unknown>).delete).toBeUndefined();
    });

    it("le harness n'expose PAS svc.findById (non consommé)", () => {
      expect((harness.svc as Record<string, unknown>).findById).toBeUndefined();
    });
  });
});
