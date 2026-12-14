/**
 * Rôle : Tests unitaires du `DocumentSequencesController`.
 *
 * Périmètre :
 *   - Pass-through service pour `peek`
 *   - Propagation d'exceptions (500 si orgId manquant)
 *   - Metadata `@RequirePermission(accounting.read)` sur `peek`
 *   - Absence de `@UseGuards` local (guards globaux)
 *   - Absence de `@Public()` (session obligatoire)
 *   - Anti-régression : PAS de route POST/PATCH/DELETE/PUT exposée
 *     (aucun endpoint de mutation — `nextValue()` reste internal)
 *
 * Dépend de :
 *   - `./document-sequences.controller.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import { InternalServerErrorException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentSequencesController } from './document-sequences.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.read']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

interface Harness {
  svc: {
    peek: ReturnType<typeof vi.fn>;
  };
  controller: DocumentSequencesController;
}

function createHarness(): Harness {
  const svc = { peek: vi.fn() };
  const controller = new DocumentSequencesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('DocumentSequencesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /peek — peek
  // ──────────────────────────────────────────────────────────────────────

  describe('peek', () => {
    it('pass-through : svc.peek(ctx, query)', async () => {
      const expected = { nextValue: '43' };
      h.svc.peek.mockResolvedValue(expected);

      const result = await h.controller.peek(ctx, {
        key: 'entry_number',
        year: 2026,
      });

      expect(h.svc.peek).toHaveBeenCalledWith(ctx, {
        key: 'entry_number',
        year: 2026,
      });
      expect(result).toBe(expected);
    });

    it('query (key, year) transmis tel quel', async () => {
      h.svc.peek.mockResolvedValue({ nextValue: '1' });

      await h.controller.peek(ctx, {
        key: 'invoice',
        year: 2027,
      });

      expect(h.svc.peek).toHaveBeenCalledWith(ctx, {
        key: 'invoice',
        year: 2027,
      });
    });

    it('propage InternalServerErrorException (500 — orgId manquant)', async () => {
      h.svc.peek.mockRejectedValue(
        new InternalServerErrorException('organizationId manquant'),
      );

      await expect(
        h.controller.peek(
          makeCtx({ organizationId: null, organizationIds: [] }),
          { key: 'entry_number', year: 2026 },
        ),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — pas de route de mutation
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — pas de route de mutation', () => {
    it('le controller n’expose PAS nextValue (incrément internal-only)', () => {
      expect(
        (h.controller as unknown as Record<string, unknown>).nextValue,
      ).toBeUndefined();
    });

    it('seule méthode publique = peek (whitelist stricte)', () => {
      // Liste explicite — toute nouvelle méthode doit être ajoutée
      // ici. C'est un garde-fou pour empêcher un ajout accidentel
      // d'endpoint de mutation (ex. `next()` ou `create()`).
      const publicMethods = Object.getOwnPropertyNames(
        DocumentSequencesController.prototype,
      ).filter((m) => m !== 'constructor');
      expect(publicMethods.sort()).toEqual(['peek']);
    });

    it('peek porte @RequirePermission(accounting.read)', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        DocumentSequencesController.prototype.peek,
      );
      expect(perm).toContain('accounting.read');
    });

    it('aucune méthode n’a de @UseGuards local (guards globaux)', () => {
      const guards = Reflect.getMetadata(
        'guards',
        DocumentSequencesController.prototype.peek,
      );
      expect(guards).toBeUndefined();
    });

    it('aucune méthode n’est @Public()', () => {
      const isPublic = Reflect.getMetadata(
        'isPublic',
        DocumentSequencesController.prototype.peek,
      );
      expect(isPublic).toBeUndefined();
    });

    it('peek porte @Get() — pas de @Post/@Patch/@Delete', () => {
      // `@Get('peek')` pose un metadata `method: RequestMethod.GET`
      // (= 0) sur la méthode.
      const method = Reflect.getMetadata(
        'method',
        DocumentSequencesController.prototype.peek,
      );
      // RequestMethod.GET = 0 (enum NestJS : GET=0, POST=1, PUT=2, DELETE=3, PATCH=4)
      expect(method).toBe(0);
    });
  });
});
