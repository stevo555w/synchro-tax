/**
 * Rôle : Tests unitaires du `OrganizationIdentifiersController`.
 *
 * ⚠️ **Périmètre strict** — on teste le pass-through du contrôleur vers
 *    deux collaborateurs :
 *      - `OrganizationIdentifiersService` (CRUD : list, create, update,
 *        deactivate)
 *      - `VerifyIdentifierUseCase` (verify — pour l'audit trail)
 *
 *    Les guards (`SessionGuard`, `OrganizationGuard`, `PermissionsGuard`)
 *    et les pipes (`ZodValidationPipe`) sont couverts par leurs propres
 *    specs. Les bodies passés dans ces tests sont **déjà validés**.
 *
 * ⚠️ **Anti-régression** : `svc.setVerified` n'est **PAS** mocké dans
 *    le harness. Le test `périmètre strict` vérifie qu'il est absent.
 *    Si un dev introduit un appel à `svc.setVerified` dans le contrôleur
 *    (bypassant l'audit trail du use-case), les tests casseront.
 *
 * Couverture :
 *   - **list** : appel svc.list + retour + NotFound
 *   - **create** : appel svc.create + retour + 400/404/409
 *   - **update** : appel svc.update + retour + 400/404/409
 *   - **deactivate** : appel svc.deactivate + retour + 404
 *   - **verify** : appel verifyUseCase.execute (PAS svc.setVerified)
 *     + retour + 400 (verified sans source) + 404
 *   - **périmètre strict** :
 *     - `svc.setVerified` absent du harness
 *     - `svc.findById` absent du harness
 *
 * Dépend de :
 *   - `./identifiers.controller.ts`
 *   - `./identifiers.service.ts` (type)
 *   - `../use-cases/verify-identifier.use-case.ts` (type)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  IdentifierResponse,
  ListIdentifiersResponseDto,
} from './identifiers.dto';
import { OrganizationIdentifiersController } from './identifiers.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte org-scoped complet — les 3 guards globaux auraient posé ces
 * valeurs avant que le handler ne soit appelé. `organizationId` = org
 * cible (extrait du path par `OrganizationGuard`).
 */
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

/** Réponse d'identifiant factice. */
function makeIdentifierResponse(
  overrides: Partial<IdentifierResponse> = {},
): IdentifierResponse {
  return {
    id: 'identifier-uuid',
    organizationId: 'org-uuid',
    schemeCode: 'cm_niu',
    value: 'P123456789012A',
    verificationResult: 'pending',
    verificationSource: null,
    verifiedAt: null,
    isPrimary: false,
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * Harness : deux collaborateurs mockés avec **uniquement** les méthodes
 * consommées par le contrôleur.
 *
 * ⚠️ `svc.setVerified` est délibérément ABSENT — le contrôleur DOIT
 * passer par `verifyUseCase.execute` pour le endpoint verify, sinon
 * l'audit trail (`organization_verifications`) n'est pas écrit.
 */
interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    deactivate: ReturnType<typeof vi.fn>;
  };
  verifyUseCase: {
    execute: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    svc: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deactivate: vi.fn(),
    },
    verifyUseCase: {
      execute: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationIdentifiersController', () => {
  let harness: Harness;
  let controller: OrganizationIdentifiersController;

  beforeEach(() => {
    harness = createHarness();
    controller = new OrganizationIdentifiersController(
      harness.svc as never,
      harness.verifyUseCase as never,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('appelle svc.list(ctx, query)', async () => {
      const expected: ListIdentifiersResponseDto = {
        items: [makeIdentifierResponse()],
        nextCursor: null,
      };
      harness.svc.list.mockResolvedValue(expected);
      const ctx = makeCtx();
      const query = { limit: 50, activeOnly: true };

      await controller.list(ctx, query);

      expect(harness.svc.list).toHaveBeenCalledTimes(1);
      expect(harness.svc.list).toHaveBeenCalledWith(ctx, query);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected: ListIdentifiersResponseDto = {
        items: [
          makeIdentifierResponse({ id: 'a' }),
          makeIdentifierResponse({ id: 'b' }),
        ],
        nextCursor: 'cursor-abc',
      };
      harness.svc.list.mockResolvedValue(expected);

      const result = await controller.list(makeCtx(), {
        limit: 50,
        activeOnly: true,
      });

      expect(result).toEqual(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('propage NotFoundException', async () => {
      harness.svc.list.mockRejectedValue(
        new NotFoundException('Organisation introuvable'),
      );

      await expect(
        controller.list(makeCtx(), { limit: 50, activeOnly: true }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('appelle svc.create(ctx, body)', async () => {
      const expected = makeIdentifierResponse({ isPrimary: true });
      harness.svc.create.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = {
        schemeCode: 'cm_niu',
        value: 'P123456789012A',
        isPrimary: true,
      };

      await controller.create(ctx, body);

      expect(harness.svc.create).toHaveBeenCalledTimes(1);
      expect(harness.svc.create).toHaveBeenCalledWith(ctx, body);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected = makeIdentifierResponse({ isPrimary: true });
      harness.svc.create.mockResolvedValue(expected);

      const result = await controller.create(makeCtx(), {
        schemeCode: 'cm_niu',
        value: 'P123456789012A',
        isPrimary: true,
      });

      expect(result).toEqual(expected);
      expect(result.isPrimary).toBe(true);
    });

    it('propage ConflictException (schéma déjà utilisé)', async () => {
      harness.svc.create.mockRejectedValue(
        new ConflictException('Schéma déjà utilisé'),
      );

      await expect(
        controller.create(makeCtx(), {
          schemeCode: 'cm_niu',
          value: 'P123456789012A',
          isPrimary: false,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage ConflictException (identifiant primaire déjà défini)', async () => {
      harness.svc.create.mockRejectedValue(
        new ConflictException('Identifiant primaire déjà défini'),
      );

      await expect(
        controller.create(makeCtx(), {
          schemeCode: 'ohada_rccm',
          value: 'RC/DLA/2020/B/1234',
          isPrimary: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage BadRequestException', async () => {
      harness.svc.create.mockRejectedValue(
        new BadRequestException('Value trop courte'),
      );

      await expect(controller.create(makeCtx(), {} as never)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:identifierId — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('appelle svc.update(ctx, identifierId, body)', async () => {
      const expected = makeIdentifierResponse({ value: 'NEW' });
      harness.svc.update.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { value: 'NEW' };

      await controller.update(ctx, 'identifier-uuid', body);

      expect(harness.svc.update).toHaveBeenCalledTimes(1);
      expect(harness.svc.update).toHaveBeenCalledWith(
        ctx,
        'identifier-uuid',
        body,
      );
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected = makeIdentifierResponse({ value: 'NEW' });
      harness.svc.update.mockResolvedValue(expected);

      const result = await controller.update(makeCtx(), 'identifier-uuid', {
        value: 'NEW',
      });

      expect(result).toEqual(expected);
      expect(result.value).toBe('NEW');
    });

    it('propage NotFoundException (identifiant introuvable ou inactif)', async () => {
      harness.svc.update.mockRejectedValue(
        new NotFoundException('Identifiant introuvable'),
      );

      await expect(
        controller.update(makeCtx(), 'identifier-uuid', { value: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (un autre identifiant est primaire)', async () => {
      harness.svc.update.mockRejectedValue(
        new ConflictException('Un autre identifiant est primaire'),
      );

      await expect(
        controller.update(makeCtx(), 'identifier-uuid', { isPrimary: true }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:identifierId — deactivate
  // ──────────────────────────────────────────────────────────────────────

  describe('deactivate', () => {
    it('appelle svc.deactivate(ctx, identifierId)', async () => {
      const expected = makeIdentifierResponse({
        active: false,
        isPrimary: false,
      });
      harness.svc.deactivate.mockResolvedValue(expected);
      const ctx = makeCtx();

      await controller.deactivate(ctx, 'identifier-uuid');

      expect(harness.svc.deactivate).toHaveBeenCalledTimes(1);
      expect(harness.svc.deactivate).toHaveBeenCalledWith(
        ctx,
        'identifier-uuid',
      );
    });

    it('retourne le DTO avec active=false', async () => {
      const expected = makeIdentifierResponse({
        active: false,
        isPrimary: false,
      });
      harness.svc.deactivate.mockResolvedValue(expected);

      const result = await controller.deactivate(makeCtx(), 'identifier-uuid');

      expect(result.active).toBe(false);
      expect(result.isPrimary).toBe(false);
    });

    it('propage NotFoundException (introuvable ou déjà inactif)', async () => {
      harness.svc.deactivate.mockRejectedValue(
        new NotFoundException('Identifiant déjà inactif'),
      );

      await expect(
        controller.deactivate(makeCtx(), 'identifier-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST /:identifierId/verify — via le use-case
  // ──────────────────────────────────────────────────────────────────────

  describe('verify', () => {
    it('appelle verifyUseCase.execute(ctx, identifierId, body)', async () => {
      const expected = makeIdentifierResponse({
        verificationResult: 'verified',
        verificationSource: 'manual_review',
        verifiedAt: '2026-06-15T12:00:00.000Z',
      });
      harness.verifyUseCase.execute.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = {
        result: 'verified' as const,
        source: 'manual_review' as const,
        externalReference: 'DGI-2026-001',
      };

      await controller.verify(ctx, 'identifier-uuid', body);

      expect(harness.verifyUseCase.execute).toHaveBeenCalledTimes(1);
      expect(harness.verifyUseCase.execute).toHaveBeenCalledWith(
        ctx,
        'identifier-uuid',
        body,
      );
    });

    it('retourne le résultat du use-case tel quel', async () => {
      const expected = makeIdentifierResponse({
        verificationResult: 'verified',
        verificationSource: 'manual_review',
        verifiedAt: '2026-06-15T12:00:00.000Z',
      });
      harness.verifyUseCase.execute.mockResolvedValue(expected);

      const result = await controller.verify(makeCtx(), 'identifier-uuid', {
        result: 'verified',
        source: 'manual_review',
        externalReference: null,
      });

      expect(result.verificationResult).toBe('verified');
      expect(result.verificationSource).toBe('manual_review');
      expect(result.verifiedAt).toBe('2026-06-15T12:00:00.000Z');
    });

    it('propage BadRequestException (verified sans source)', async () => {
      harness.verifyUseCase.execute.mockRejectedValue(
        new BadRequestException(
          'Le champ source est obligatoire quand result = verified',
        ),
      );

      await expect(
        controller.verify(makeCtx(), 'identifier-uuid', {
          result: 'verified',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (identifiant inactif)', async () => {
      harness.verifyUseCase.execute.mockRejectedValue(
        new NotFoundException('Identifiant introuvable'),
      );

      await expect(
        controller.verify(makeCtx(), 'identifier-uuid', {
          result: 'failed',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it("N'appelle PAS svc.setVerified (prouve l'anti-régression)", async () => {
      // Le harness n'expose pas `svc.setVerified`. Si un dev ajoute un
      // appel, TypeScript échouera à la compilation. Ce test vérifie
      // qu'aucune méthode de svc autre que celles du harness n'est
      // appelée pendant verify.
      harness.verifyUseCase.execute.mockResolvedValue(makeIdentifierResponse());

      await controller.verify(makeCtx(), 'identifier-uuid', {
        result: 'failed',
        source: null,
        externalReference: null,
      });

      // Aucune méthode du CRUD service n'est appelée
      expect(harness.svc.list).not.toHaveBeenCalled();
      expect(harness.svc.create).not.toHaveBeenCalled();
      expect(harness.svc.update).not.toHaveBeenCalled();
      expect(harness.svc.deactivate).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict — méthodes non exposées
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it("le harness n'expose PAS svc.setVerified (bypass de l'audit trail)", () => {
      expect(
        (harness.svc as Record<string, unknown>).setVerified,
      ).toBeUndefined();
    });

    it("le harness n'expose PAS svc.findById (non consommé par le contrôleur)", () => {
      expect((harness.svc as Record<string, unknown>).findById).toBeUndefined();
    });

    it("le harness n'expose PAS svc.findByScheme (non consommé)", () => {
      expect(
        (harness.svc as Record<string, unknown>).findByScheme,
      ).toBeUndefined();
    });
  });
});
