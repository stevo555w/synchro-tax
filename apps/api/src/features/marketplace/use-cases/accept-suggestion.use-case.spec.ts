/**
 * Rôle : Tests unitaires de `AcceptSuggestionUseCase`. Les 2
 * collaborateurs (`suggestions`, `users`) sont mockés — aucune
 * connexion DB.
 *
 * Couverture :
 *   - accept happy path (1) — UPDATE OK, row retournée
 *   - reject happy path (1) — UPDATE OK, row retournée
 *   - garde-fous contexte (2) :
 *     * userId manquant → 500 InternalServerError
 *     * organizationId manquant → 500 InternalServerError
 *   - vérif user actif (2) :
 *     * user introuvable → 404 users.not_found
 *     * user non actif → 400 users.not_active
 *   - 404 — introuvable (2) :
 *     * accept : UPDATE 0 + findById null → 404
 *     * reject : idem → 404
 *   - 409 — déjà résolue (4) :
 *     * accept sur DÉJÀ ACCEPTÉE → 409 already_resolved
 *     * accept sur DÉJÀ REFUSÉE → 409 already_resolved
 *     * reject sur DÉJÀ ACCEPTÉE → 409
 *     * reject sur DÉJÀ REFUSÉE → 409
 *   - 409 — race condition impossible (1) :
 *     * UPDATE 0 + findById pending → 409 race_condition
 *   - mapper SuggestionResponse (1) — conversion complète
 *   - sémantique accept/reject (2) — méthodes distinctes
 *   - RLS scope (1) — pas de check cross-org
 *   - format erreurs RFC 7807 (3) :
 *     * NotFoundException contient type + title + status + detail + code
 *     * ConflictException contient type + title + status + detail + code
 *     * BadRequestException contient type + title + status + detail + code
 *
 * Total : ~21 tests.
 *
 * Dépend de : ./accept-suggestion.use-case.ts, vitest
 */

import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { UsersRepository } from '../../auth/users/users.repository';
import type {
  SuggestionRow,
  SuggestionsRepository,
} from '../suggestions/suggestions.repository';
import { AcceptSuggestionUseCase } from './accept-suggestion.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const SUGG_ID = '44444444-4444-4444-8444-444444444444';

function makeCtx(): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
  } as unknown as RequestContext;
}

const ACTIVE_USER = {
  id: USER_ID,
  status: 'active',
  email: 'admin@acme.com',
};

function makeRow(overrides: Partial<SuggestionRow> = {}): SuggestionRow {
  return {
    id: SUGG_ID,
    organizationId: ORG_ID,
    inputText: 'T-shirt coton noir homme taille M',
    inputImages: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
    suggestedTypeCode: 'tshirt',
    suggestedAttributes: { size: 'M', color: '#000000' },
    confidence: '0.87',
    accepted: null,
    acceptedAt: null,
    createdBy: USER_ID,
    createdAt: new Date('2026-03-15T10:28:15Z'),
    ...overrides,
  };
}

interface Harness {
  suggestions: {
    accept: ReturnType<typeof vi.fn>;
    reject: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
  };
  users: { findById: ReturnType<typeof vi.fn> };
  useCase: AcceptSuggestionUseCase;
}

function createHarness(): Harness {
  const suggestions = {
    accept: vi.fn(),
    reject: vi.fn(),
    findById: vi.fn(),
  };
  const users = { findById: vi.fn().mockResolvedValue(ACTIVE_USER) };
  const useCase = new AcceptSuggestionUseCase(
    suggestions as unknown as SuggestionsRepository,
    users as unknown as UsersRepository,
  );
  return { suggestions, users, useCase };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AcceptSuggestionUseCase', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy paths
  // ──────────────────────────────────────────────────────────────────────

  describe('accept — happy path', () => {
    it('UPDATE OK → SuggestionResponse complet', async () => {
      const acceptedRow = makeRow({
        accepted: true,
        acceptedAt: new Date('2026-03-15T10:30:00Z'),
      });
      h.suggestions.accept.mockResolvedValue(acceptedRow);

      const result = await h.useCase.accept(ctx, SUGG_ID);

      expect(h.suggestions.accept).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID, organizationIds: [ORG_ID] }),
        SUGG_ID,
      );
      expect(h.suggestions.reject).not.toHaveBeenCalled();
      expect(h.suggestions.findById).not.toHaveBeenCalled();
      expect(result.id).toBe(SUGG_ID);
      expect(result.accepted).toBe(true);
      expect(result.acceptedAt).toBe('2026-03-15T10:30:00.000Z');
      // Input inchangé
      expect(result.suggestedTypeCode).toBe('tshirt');
      expect(result.confidence).toBe('0.87');
    });
  });

  describe('reject — happy path', () => {
    it('UPDATE OK → SuggestionResponse complet', async () => {
      const rejectedRow = makeRow({
        accepted: false,
        acceptedAt: new Date('2026-03-15T10:31:00Z'),
      });
      h.suggestions.reject.mockResolvedValue(rejectedRow);

      const result = await h.useCase.reject(ctx, SUGG_ID);

      expect(h.suggestions.reject).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID, organizationIds: [ORG_ID] }),
        SUGG_ID,
      );
      expect(h.suggestions.accept).not.toHaveBeenCalled();
      expect(h.suggestions.findById).not.toHaveBeenCalled();
      expect(result.accepted).toBe(false);
      expect(result.acceptedAt).toBe('2026-03-15T10:31:00.000Z');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Garde-fous contexte
  // ──────────────────────────────────────────────────────────────────────

  describe('garde-fous contexte', () => {
    it('throw InternalServerError si ctx.userId absent', async () => {
      const badCtx = { ...ctx, userId: null } as unknown as RequestContext;
      await expect(h.useCase.accept(badCtx, SUGG_ID)).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(h.users.findById).not.toHaveBeenCalled();
      expect(h.suggestions.accept).not.toHaveBeenCalled();
    });

    it('throw InternalServerError si ctx.organizationId absent', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;
      await expect(h.useCase.reject(badCtx, SUGG_ID)).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(h.users.findById).not.toHaveBeenCalled();
      expect(h.suggestions.reject).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Vérif user actif
  // ──────────────────────────────────────────────────────────────────────

  describe('vérif user actif', () => {
    it('user introuvable → 404 users.not_found', async () => {
      h.users.findById.mockResolvedValue(null);

      try {
        await h.useCase.accept(ctx, SUGG_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        const res = (err as NotFoundException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('users.not_found');
      }

      expect(h.suggestions.accept).not.toHaveBeenCalled();
      expect(h.suggestions.reject).not.toHaveBeenCalled();
    });

    it('user non actif → 400 users.not_active', async () => {
      h.users.findById.mockResolvedValue({
        ...ACTIVE_USER,
        status: 'suspended',
      });

      try {
        await h.useCase.reject(ctx, SUGG_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        const res = (err as BadRequestException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('users.not_active');
        expect(String(res.detail)).toContain('suspended');
      }

      expect(h.suggestions.accept).not.toHaveBeenCalled();
      expect(h.suggestions.reject).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // 404 — introuvable
  // ──────────────────────────────────────────────────────────────────────

  describe('introuvable → 404', () => {
    it('accept : UPDATE 0 + findById null → NotFoundException', async () => {
      h.suggestions.accept.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(null);

      await expect(h.useCase.accept(ctx, SUGG_ID)).rejects.toThrow(
        NotFoundException,
      );

      try {
        await h.useCase.accept(ctx, SUGG_ID);
      } catch (err) {
        const res = (err as NotFoundException).getResponse() as {
          code: string;
          detail: string;
        };
        expect(res.code).toBe('suggestions.not_found');
        expect(res.detail).toContain(SUGG_ID);
      }
    });

    it('reject : idem → NotFoundException', async () => {
      h.suggestions.reject.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(null);

      await expect(h.useCase.reject(ctx, SUGG_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // 409 — déjà résolue
  // ──────────────────────────────────────────────────────────────────────

  describe('déjà résolue → 409', () => {
    it('accept sur suggestion DÉJÀ ACCEPTÉE → 409 already_resolved', async () => {
      h.suggestions.accept.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(
        makeRow({
          accepted: true,
          acceptedAt: new Date('2026-03-15T10:00:00Z'),
        }),
      );

      await expect(h.useCase.accept(ctx, SUGG_ID)).rejects.toThrow(
        ConflictException,
      );

      try {
        await h.useCase.accept(ctx, SUGG_ID);
      } catch (err) {
        const res = (err as ConflictException).getResponse() as {
          code: string;
          detail: string;
        };
        expect(res.code).toBe('suggestions.already_resolved');
        expect(res.detail).toContain('acceptée');
      }
    });

    it('accept sur suggestion DÉJÀ REFUSÉE → 409 already_resolved', async () => {
      h.suggestions.accept.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(
        makeRow({
          accepted: false,
          acceptedAt: new Date('2026-03-15T10:00:00Z'),
        }),
      );

      await expect(h.useCase.accept(ctx, SUGG_ID)).rejects.toThrow(
        ConflictException,
      );

      try {
        await h.useCase.accept(ctx, SUGG_ID);
      } catch (err) {
        const res = (err as ConflictException).getResponse() as {
          code: string;
          detail: string;
        };
        expect(res.code).toBe('suggestions.already_resolved');
        expect(res.detail).toContain('refusée');
      }
    });

    it('reject sur suggestion DÉJÀ ACCEPTÉE → 409', async () => {
      h.suggestions.reject.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(makeRow({ accepted: true }));

      await expect(h.useCase.reject(ctx, SUGG_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it('reject sur suggestion DÉJÀ REFUSÉE → 409', async () => {
      h.suggestions.reject.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(makeRow({ accepted: false }));

      await expect(h.useCase.reject(ctx, SUGG_ID)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // 409 — race condition impossible (filet de sécurité)
  // ──────────────────────────────────────────────────────────────────────

  describe('race condition impossible → 409 race_condition', () => {
    it('UPDATE 0 + findById pending (accepted IS NULL) → 409 race_condition', async () => {
      // État incohérent : UPDATE n'a rien fait MAIS la row est encore
      // pending. Ne devrait jamais arriver si le SQL du repo est
      // correct. Filet de sécurité.
      h.suggestions.accept.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(makeRow({ accepted: null }));

      await expect(h.useCase.accept(ctx, SUGG_ID)).rejects.toThrow(
        ConflictException,
      );

      try {
        await h.useCase.accept(ctx, SUGG_ID);
      } catch (err) {
        const res = (err as ConflictException).getResponse() as {
          code: string;
        };
        expect(res.code).toBe('suggestions.race_condition');
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Mapper SuggestionResponse
  // ──────────────────────────────────────────────────────────────────────

  describe('mapper SuggestionResponse', () => {
    it('conversion complète row → response', async () => {
      const acceptedRow = makeRow({
        accepted: true,
        acceptedAt: new Date('2026-03-15T10:30:00Z'),
      });
      h.suggestions.accept.mockResolvedValue(acceptedRow);

      const result = await h.useCase.accept(ctx, SUGG_ID);

      expect(result).toEqual({
        id: SUGG_ID,
        organizationId: ORG_ID,
        inputText: 'T-shirt coton noir homme taille M',
        inputImages: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
        suggestedTypeCode: 'tshirt',
        suggestedAttributes: { size: 'M', color: '#000000' },
        confidence: '0.87',
        accepted: true,
        acceptedAt: '2026-03-15T10:30:00.000Z',
        createdBy: USER_ID,
        createdAt: '2026-03-15T10:28:15.000Z',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Sémantique des méthodes publiques
  // ──────────────────────────────────────────────────────────────────────

  describe('sémantique accept() vs reject()', () => {
    it('accept() n’appelle JAMAIS reject()', async () => {
      h.suggestions.accept.mockResolvedValue(
        makeRow({ accepted: true, acceptedAt: new Date() }),
      );

      await h.useCase.accept(ctx, SUGG_ID);

      expect(h.suggestions.accept).toHaveBeenCalledTimes(1);
      expect(h.suggestions.reject).not.toHaveBeenCalled();
    });

    it('reject() n’appelle JAMAIS accept()', async () => {
      h.suggestions.reject.mockResolvedValue(
        makeRow({ accepted: false, acceptedAt: new Date() }),
      );

      await h.useCase.reject(ctx, SUGG_ID);

      expect(h.suggestions.reject).toHaveBeenCalledTimes(1);
      expect(h.suggestions.accept).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // RLS — pas de check cross-org explicite
  // ──────────────────────────────────────────────────────────────────────

  describe('RLS scope', () => {
    it('pas de check cross-org côté use-case (RLS fait foi)', async () => {
      // Scénario : suggestion d'une autre org. Le repo (RLS) retourne
      // null comme si elle n'existait pas → 404. Le use-case ne
      // contient AUCUNE comparaison d'organization_id.
      h.suggestions.accept.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(null); // RLS a filtré

      await expect(h.useCase.accept(ctx, SUGG_ID)).rejects.toThrow(
        NotFoundException,
      );

      // Aucune fuite d'information : 404 identique à un ID inexistant.
      expect(h.suggestions.accept).toHaveBeenCalledTimes(2); // une fois par appel (dû à try/catch du test précédent)
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Format des erreurs (RFC 7807 — structuré NestJS)
  // ──────────────────────────────────────────────────────────────────────

  describe('format erreurs — RFC 7807', () => {
    it('NotFoundException contient type + title + status + detail + code', async () => {
      h.suggestions.accept.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(null);

      try {
        await h.useCase.accept(ctx, SUGG_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        const res = (err as NotFoundException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.type).toBe('https://guc.cm/errors/not-found');
        expect(res.title).toBe('Suggestion introuvable');
        expect(res.status).toBe(404);
        expect(typeof res.detail).toBe('string');
        expect(res.code).toBe('suggestions.not_found');
      }
    });

    it('ConflictException contient type + title + status + detail + code + timestamp décision', async () => {
      const decidedAt = new Date('2026-03-15T10:00:00Z');
      h.suggestions.reject.mockResolvedValue(null);
      h.suggestions.findById.mockResolvedValue(
        makeRow({ accepted: true, acceptedAt: decidedAt }),
      );

      try {
        await h.useCase.reject(ctx, SUGG_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        const res = (err as ConflictException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.type).toBe('https://guc.cm/errors/conflict');
        expect(res.title).toBe('Suggestion déjà résolue');
        expect(res.status).toBe(409);
        expect(res.code).toBe('suggestions.already_resolved');
        expect(String(res.detail)).toContain(decidedAt.toISOString());
      }
    });

    it('BadRequestException (user non actif) contient type + title + status + detail + code', async () => {
      h.users.findById.mockResolvedValue({
        ...ACTIVE_USER,
        status: 'suspended',
      });

      try {
        await h.useCase.accept(ctx, SUGG_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        const res = (err as BadRequestException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.type).toBe('https://guc.cm/errors/bad-request');
        expect(res.title).toBe('Utilisateur non actif');
        expect(res.status).toBe(400);
        expect(res.code).toBe('users.not_active');
      }
    });
  });
});
