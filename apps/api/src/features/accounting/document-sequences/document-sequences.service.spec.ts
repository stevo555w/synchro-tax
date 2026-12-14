/**
 * Rôle : Tests unitaires du `DocumentSequencesService`.
 *
 * Périmètre :
 *   - `peek` — pass-through repo + transformation `lastValue` →
 *     `nextValue` (`null → "1"`, `"N" → "N+1"` en BigInt)
 *   - 500 si `ctx.organizationId` absent (bug de câblage)
 *   - Anti-régression : `nextValue()` **JAMAIS** exposée sur le
 *     service (incrément internal-only)
 *   - Anti-régression : pas de méthode `create`, `update`, `delete`,
 *     `reset`
 *   - Précision BigInt : pas de perte au-delà de 2^53
 *
 * Dépend de :
 *   - `./document-sequences.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import { InternalServerErrorException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentSequencesService } from './document-sequences.service';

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
  repo: {
    peek: ReturnType<typeof vi.fn>;
  };
  service: DocumentSequencesService;
}

function createHarness(): Harness {
  const repo = { peek: vi.fn() };
  const service = new DocumentSequencesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('DocumentSequencesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // peek — happy paths
  // ──────────────────────────────────────────────────────────────────────

  describe('peek', () => {
    it('première allocation (lastValue null) → nextValue "1"', async () => {
      h.repo.peek.mockResolvedValue(null);

      const result = await h.service.peek(ctx, {
        key: 'entry_number',
        year: 2026,
      });

      expect(h.repo.peek).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        'entry_number',
        2026,
      );
      expect(result).toEqual({ nextValue: '1' });
    });

    it('allocation existante (lastValue "42") → nextValue "43"', async () => {
      h.repo.peek.mockResolvedValue('42');

      const result = await h.service.peek(ctx, {
        key: 'entry_number',
        year: 2026,
      });

      expect(result).toEqual({ nextValue: '43' });
    });

    it('lastValue "1" → nextValue "2"', async () => {
      h.repo.peek.mockResolvedValue('1');

      const result = await h.service.peek(ctx, {
        key: 'invoice',
        year: 2026,
      });

      expect(result).toEqual({ nextValue: '2' });
    });

    it('lastValue "0" (edge case manuel) → nextValue "1"', async () => {
      h.repo.peek.mockResolvedValue('0');

      const result = await h.service.peek(ctx, {
        key: 'entry_number',
        year: 2026,
      });

      expect(result).toEqual({ nextValue: '1' });
    });

    it('précision BigInt : lastValue > 2^53 → nextValue préservé', async () => {
      // 2^53 = 9007199254740992 (au-delà de Number.MAX_SAFE_INTEGER)
      h.repo.peek.mockResolvedValue('9007199254740993');

      const result = await h.service.peek(ctx, {
        key: 'entry_number',
        year: 2026,
      });

      // Number('9007199254740993') + 1 = 9007199254740992 (perte)
      // BigInt('9007199254740993') + 1n = 9007199254740994n (exact)
      expect(result.nextValue).toBe('9007199254740994');
    });

    it('filtre key + year transmis au repo (pas d’override)', async () => {
      h.repo.peek.mockResolvedValue(null);

      await h.service.peek(ctx, {
        key: 'payment_receipt',
        year: 2027,
      });

      expect(h.repo.peek).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        'payment_receipt',
        2027,
      );
    });

    it('500 si ctx.organizationId absent (repo non appelé)', async () => {
      await expect(
        h.service.peek(makeCtx({ organizationId: null, organizationIds: [] }), {
          key: 'entry_number',
          year: 2026,
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(h.repo.peek).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — nextValue non exposé
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — nextValue non exposé', () => {
    it('le service n’expose PAS nextValue (internal-only use-case)', () => {
      // L'incrément est strictement internal. Exposer nextValue() en
      // HTTP ouvrirait la porte à des numéros orphelins (alloués mais
      // jamais utilisés). Les use-cases appellent le repo directement.
      expect(
        (h.service as unknown as Record<string, unknown>).nextValue,
      ).toBeUndefined();
    });

    it('le service n’expose PAS create/update/delete/reset', () => {
      const forbidden = [
        'create',
        'update',
        'delete',
        'reset',
        'unvalidate',
      ] as const;
      for (const m of forbidden) {
        expect(
          (h.service as unknown as Record<string, unknown>)[m],
        ).toBeUndefined();
      }
    });

    it('seule méthode publique = peek (whitelist stricte)', () => {
      // Liste explicite des méthodes attendues sur le prototype.
      // Toute nouvelle méthode doit être ajoutée ici — c'est un
      // garde-fou pour éviter les ajouts accidentels (mutation sans
      // use-case).
      const publicMethods = Object.getOwnPropertyNames(
        DocumentSequencesService.prototype,
      ).filter(
        (m) =>
          m !== 'constructor' &&
          !m.startsWith('_') &&
          m !== 'requireOrgId' &&
          m !== 'logger',
      );
      expect(publicMethods.sort()).toEqual(['peek']);
    });
  });
});
