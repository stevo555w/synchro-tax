/**
 * Rôle : Tests unitaires du `SuggestionsController` — **4 endpoints**
 * (aucun public, tous org-scoped, orchestrés par 3 collaborateurs).
 *
 * ⚠️ **Périmètre — 4 endpoints** :
 *
 *    | Verbe | Route                                              | Orchestrateur                | Auth                | Code HTTP |
 *    |---|---|---|---|---|
 *    | `POST`  | `/v1/marketplace/suggestions/suggest`             | `SuggestProductTypeUseCase.execute` | `marketplace.write` | **201**   |
 *    | `POST`  | `/v1/marketplace/suggestions/:id/accept`          | `AcceptSuggestionUseCase.accept`    | `marketplace.write` | **200**   |
 *    | `POST`  | `/v1/marketplace/suggestions/:id/reject`          | `AcceptSuggestionUseCase.reject`    | `marketplace.write` | **200**   |
 *    | `GET`   | `/v1/marketplace/suggestions`                     | `SuggestionsService.list`           | `marketplace.read`  | 200       |
 *
 * ⚠️ **Stratégie — instanciation directe** — `new SuggestionsController(mockSvc, mockSuggestUC, mockAcceptUC)`
 *    sans `Test.createTestingModule` ni `supertest`. Justification :
 *      - Les guards globaux sont `APP_GUARD` et testés séparément.
 *      - Les pipes (`ZodValidationPipe`, `ParseUUIDPipe`) testés
 *        séparément.
 *      - Les use-cases ont leurs propres specs — ici on teste
 *        UNIQUEMENT le pass-through controller → collaborateur.
 *
 * ⚠️ **Harness — 3 collaborateurs + 4 méthodes mockées** :
 *
 *    | Collaborateur | Méthodes mockées | Utilisé par |
 *    |---|---|---|
 *    | `svc` (SuggestionsService) | `list` | GET / |
 *    | `suggestUseCase` (SuggestProductTypeUseCase) | `execute` | POST /suggest |
 *    | `acceptUseCase` (AcceptSuggestionUseCase) | `accept`, `reject` | POST /:id/accept, POST /:id/reject |
 *
 * ⚠️ **Couverture exhaustive — ~30 tests** :
 *
 *    **`suggest` (5 tests)** :
 *    - happy path (201 + SuggestionResponse)
 *    - suggestion vide (`suggestedTypeCode: null` — fallback LLM)
 *    - verify use-case called with (ctx, body) — 2 args + références
 *    - propage NotFoundException (`users.not_found`)
 *    - propage BadRequestException (`users.not_active`)
 *
 *    **`accept` (4 tests)** :
 *    - happy path (`accepted=true`)
 *    - verify use-case called with (ctx, id) — 2 args
 *    - propage NotFoundException (`suggestions.not_found`)
 *    - propage ConflictException (`suggestions.already_resolved`)
 *
 *    **`reject` (4 tests)** :
 *    - happy path (`accepted=false`)
 *    - verify use-case called with (ctx, id) — 2 args
 *    - propage NotFoundException (`suggestions.not_found`)
 *    - propage ConflictException (`suggestions.already_resolved`)
 *
 *    **`list` (4 tests)** :
 *    - happy path (items + nextCursor)
 *    - empty list (`items: []`, `nextCursor: null`)
 *    - verify service called with (ctx, query) — passthrough strict
 *    - propage Error générique (DB crash)
 *
 *    **Metadata — permissions + http codes (7 tests)** :
 *    - `suggest` : `@RequirePermission(marketplace.write)` + PAS de
 *      `@HttpCode` explicite (201 par défaut).
 *    - `accept` : `@RequirePermission(marketplace.write)` + `@HttpCode(200)`.
 *    - `reject` : `@RequirePermission(marketplace.write)` + `@HttpCode(200)`.
 *    - `list` : `@RequirePermission(marketplace.read)`.
 *    - Aucun endpoint n'est `@Public()`.
 *    - Aucun endpoint n'a de `@UseGuards` local.
 *
 *    **Anti-régression (3 tests)** :
 *    - exactement 4 méthodes publiques (suggest, accept, reject, list).
 *    - n'expose PAS `findById` (pas d'endpoint détail par design).
 *    - n'expose PAS `create` / `update` / `delete` (append-only sur
 *      inputs, seules les décisions évoluent).
 *
 * Dépend de :
 *   - `apps/api/src/features/marketplace/suggestions/suggestions.controller.ts`
 *   - `apps/api/src/features/marketplace/suggestions/suggestions.service.ts`
 *     (type seulement)
 *   - `apps/api/src/features/marketplace/use-cases/suggest-product-type.use-case.ts`
 *     (type seulement)
 *   - `apps/api/src/features/marketplace/use-cases/accept-suggestion.use-case.ts`
 *     (type seulement)
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *     (`PERMISSION_METADATA_KEY`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (type `RequestContext`)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll`
 *   - `0021_rls_supabase_hardening`
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type {
  ListSuggestionsResponseDto,
  SuggestProductTypeDto,
  SuggestionResponse,
} from './suggestions.dto';
import { SuggestionsController } from './suggestions.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const SUGGESTION_ID = '33333333-3333-4333-8333-333333333333';

/** Contexte admin org-scoped. */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Row `SuggestionResponse` — 11 champs. */
function makeSuggestion(
  overrides: Partial<SuggestionResponse> = {},
): SuggestionResponse {
  return {
    id: SUGGESTION_ID,
    organizationId: ORG_ID,
    inputText: 'T-shirt coton noir homme taille M',
    inputImages: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
    suggestedTypeCode: 'tshirt',
    suggestedAttributes: { size: 'M', color: '#000000' },
    confidence: '0.87',
    accepted: null,
    acceptedAt: null,
    createdBy: USER_ID,
    createdAt: '2026-03-15T10:28:15.000Z',
    ...overrides,
  };
}

/** Réponse `ListSuggestionsResponseDto`. */
function makeListResponse(
  overrides: Partial<ListSuggestionsResponseDto> = {},
): ListSuggestionsResponseDto {
  return {
    items: [makeSuggestion()],
    nextCursor: null,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
  };
  suggestUseCase: {
    execute: ReturnType<typeof vi.fn>;
  };
  acceptUseCase: {
    accept: ReturnType<typeof vi.fn>;
    reject: ReturnType<typeof vi.fn>;
  };
  controller: SuggestionsController;
}

function createHarness(): Harness {
  const svc = {
    list: vi.fn(),
  };
  const suggestUseCase = {
    execute: vi.fn(),
  };
  const acceptUseCase = {
    accept: vi.fn(),
    reject: vi.fn(),
  };
  const controller = new SuggestionsController(
    svc as never,
    suggestUseCase as never,
    acceptUseCase as never,
  );
  return { svc, suggestUseCase, acceptUseCase, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('SuggestionsController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // suggest (POST /suggest)
  // ══════════════════════════════════════════════════════════════════════════

  describe('suggest', () => {
    const body: SuggestProductTypeDto = {
      inputText: 'T-shirt coton noir homme taille M',
      inputImages: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
    };

    it('happy path — retourne la suggestion créée (201)', async () => {
      const expected = makeSuggestion();
      h.suggestUseCase.execute.mockResolvedValue(expected);

      const result = await h.controller.suggest(ctx, body);

      expect(h.suggestUseCase.execute).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.id).toBe(SUGGESTION_ID);
      expect(result.suggestedTypeCode).toBe('tshirt');
      expect(result.accepted).toBeNull();
      // 11 champs
      expect(Object.keys(result).length).toBe(11);
    });

    it('suggestion vide (fallback LLM) — suggestedTypeCode null', async () => {
      const emptySuggestion = makeSuggestion({
        suggestedTypeCode: null,
        suggestedAttributes: {},
        confidence: null,
      });
      h.suggestUseCase.execute.mockResolvedValue(emptySuggestion);

      const result = await h.controller.suggest(ctx, body);

      expect(result.suggestedTypeCode).toBeNull();
      expect(result.suggestedAttributes).toEqual({});
      expect(result.confidence).toBeNull();
    });

    it('verify use-case called with (ctx, body) — 2 args + références', async () => {
      h.suggestUseCase.execute.mockResolvedValue(makeSuggestion());

      await h.controller.suggest(ctx, body);

      expect(h.suggestUseCase.execute.mock.calls[0].length).toBe(2);
      expect(h.suggestUseCase.execute.mock.calls[0][0]).toBe(ctx);
      expect(h.suggestUseCase.execute.mock.calls[0][1]).toBe(body);
    });

    it('propage NotFoundException (users.not_found)', async () => {
      h.suggestUseCase.execute.mockRejectedValue(
        new NotFoundException({
          code: 'users.not_found',
          message: 'Utilisateur introuvable',
        }),
      );

      try {
        await h.controller.suggest(ctx, body);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'users.not_found',
        });
      }
    });

    it('propage BadRequestException (users.not_active)', async () => {
      h.suggestUseCase.execute.mockRejectedValue(
        new BadRequestException({
          code: 'users.not_active',
          message: 'Utilisateur non actif',
        }),
      );

      try {
        await h.controller.suggest(ctx, body);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          code: 'users.not_active',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // accept (POST /:id/accept)
  // ══════════════════════════════════════════════════════════════════════════

  describe('accept', () => {
    it('happy path — retourne la suggestion acceptée (200)', async () => {
      const expected = makeSuggestion({
        accepted: true,
        acceptedAt: '2026-03-15T10:30:00.000Z',
      });
      h.acceptUseCase.accept.mockResolvedValue(expected);

      const result = await h.controller.accept(ctx, SUGGESTION_ID, {});

      expect(h.acceptUseCase.accept).toHaveBeenCalledTimes(1);
      expect(result.accepted).toBe(true);
      expect(result.acceptedAt).toBe('2026-03-15T10:30:00.000Z');
    });

    it('verify use-case called with (ctx, id) — 2 args + références', async () => {
      h.acceptUseCase.accept.mockResolvedValue(makeSuggestion());

      await h.controller.accept(ctx, SUGGESTION_ID, {});

      expect(h.acceptUseCase.accept.mock.calls[0].length).toBe(2);
      expect(h.acceptUseCase.accept.mock.calls[0][0]).toBe(ctx);
      expect(h.acceptUseCase.accept.mock.calls[0][1]).toBe(SUGGESTION_ID);
    });

    it('propage NotFoundException (suggestions.not_found)', async () => {
      h.acceptUseCase.accept.mockRejectedValue(
        new NotFoundException({
          code: 'suggestions.not_found',
          message: 'Suggestion introuvable',
        }),
      );

      try {
        await h.controller.accept(ctx, 'ghost', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'suggestions.not_found',
        });
      }
    });

    it('propage ConflictException (suggestions.already_resolved)', async () => {
      h.acceptUseCase.accept.mockRejectedValue(
        new ConflictException({
          code: 'suggestions.already_resolved',
          message: 'Suggestion déjà résolue',
        }),
      );

      try {
        await h.controller.accept(ctx, SUGGESTION_ID, {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'suggestions.already_resolved',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // reject (POST /:id/reject)
  // ══════════════════════════════════════════════════════════════════════════

  describe('reject', () => {
    it('happy path — retourne la suggestion refusée (200)', async () => {
      const expected = makeSuggestion({
        accepted: false,
        acceptedAt: '2026-03-15T10:31:00.000Z',
      });
      h.acceptUseCase.reject.mockResolvedValue(expected);

      const result = await h.controller.reject(ctx, SUGGESTION_ID, {});

      expect(h.acceptUseCase.reject).toHaveBeenCalledTimes(1);
      expect(result.accepted).toBe(false);
      expect(result.acceptedAt).toBe('2026-03-15T10:31:00.000Z');
    });

    it('verify use-case called with (ctx, id) — 2 args + références', async () => {
      h.acceptUseCase.reject.mockResolvedValue(makeSuggestion());

      await h.controller.reject(ctx, SUGGESTION_ID, {});

      expect(h.acceptUseCase.reject.mock.calls[0].length).toBe(2);
      expect(h.acceptUseCase.reject.mock.calls[0][0]).toBe(ctx);
      expect(h.acceptUseCase.reject.mock.calls[0][1]).toBe(SUGGESTION_ID);
    });

    it('propage NotFoundException (suggestions.not_found)', async () => {
      h.acceptUseCase.reject.mockRejectedValue(
        new NotFoundException({
          code: 'suggestions.not_found',
          message: 'Suggestion introuvable',
        }),
      );

      try {
        await h.controller.reject(ctx, 'ghost', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'suggestions.not_found',
        });
      }
    });

    it('propage ConflictException (suggestions.already_resolved)', async () => {
      h.acceptUseCase.reject.mockRejectedValue(
        new ConflictException({
          code: 'suggestions.already_resolved',
          message: 'Suggestion déjà résolue',
        }),
      );

      try {
        await h.controller.reject(ctx, SUGGESTION_ID, {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'suggestions.already_resolved',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // list (GET /)
  // ══════════════════════════════════════════════════════════════════════════

  describe('list', () => {
    it('happy path — items mappés + nextCursor', async () => {
      const expected = makeListResponse({
        items: [
          makeSuggestion(),
          makeSuggestion({ id: 'sug-2', accepted: true }),
        ],
        nextCursor: 'cursor-abc',
      });
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 20 });

      expect(h.svc.list).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
      // 11 champs par suggestion
      expect(Object.keys(result.items[0]).length).toBe(11);
    });

    it('empty list — items=[], nextCursor=null', async () => {
      h.svc.list.mockResolvedValue({
        items: [],
        nextCursor: null,
      });

      const result = await h.controller.list(ctx, { limit: 20 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it('verify service called with (ctx, query) — passthrough strict', async () => {
      h.svc.list.mockResolvedValue(makeListResponse());
      const query = {
        accepted: 'pending' as const,
        hasSuggestion: true,
        suggestedTypeCode: 'tshirt',
        search: 'shirt',
        cursor: 'cursor-xyz',
        limit: 50,
      };

      await h.controller.list(ctx, query);

      expect(h.svc.list.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.list.mock.calls[0][1]).toBe(query);
    });

    it('propage Error générique (DB crash)', async () => {
      h.svc.list.mockRejectedValue(new Error('DB connection failed'));

      await expect(h.controller.list(ctx, { limit: 20 })).rejects.toThrow(
        'DB connection failed',
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Metadata — permissions + http codes
  // ══════════════════════════════════════════════════════════════════════════

  describe('metadata — @RequirePermission + @HttpCode', () => {
    it('suggest : @RequirePermission(marketplace.write) + PAS de @HttpCode explicite (201 par défaut)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        SuggestionsController.prototype.suggest,
      );
      expect(perm).toEqual(['marketplace.write']);

      // POST → 201 par défaut NestJS (création). Pas d'override.
      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        SuggestionsController.prototype.suggest,
      );
      expect(httpCode).toBeUndefined();
    });

    it('accept : @RequirePermission(marketplace.write) + @HttpCode(200)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        SuggestionsController.prototype.accept,
      );
      expect(perm).toEqual(['marketplace.write']);

      // ⚠️ POST mais @HttpCode(200) — action terminale, PAS une création
      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        SuggestionsController.prototype.accept,
      );
      expect(httpCode).toBe(200);
    });

    it('reject : @RequirePermission(marketplace.write) + @HttpCode(200)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        SuggestionsController.prototype.reject,
      );
      expect(perm).toEqual(['marketplace.write']);

      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        SuggestionsController.prototype.reject,
      );
      expect(httpCode).toBe(200);
    });

    it('list : @RequirePermission(marketplace.read)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        SuggestionsController.prototype.list,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('aucun endpoint n’est @Public() — suggestions admin-only', () => {
      const methods = ['suggest', 'accept', 'reject', 'list'] as const;
      for (const m of methods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          SuggestionsController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });

    it('aucun endpoint n’a de @UseGuards local (guards globaux)', () => {
      const methods = ['suggest', 'accept', 'reject', 'list'] as const;
      for (const m of methods) {
        const guards = Reflect.getMetadata(
          'guards',
          SuggestionsController.prototype[m],
        );
        expect(guards).toBeUndefined();
      }
    });

    it('accept/reject ne sont PAS @HttpCode(201) — actions, pas créations', () => {
      const httpCodeAccept = Reflect.getMetadata(
        '__httpCode__',
        SuggestionsController.prototype.accept,
      );
      const httpCodeReject = Reflect.getMetadata(
        '__httpCode__',
        SuggestionsController.prototype.reject,
      );
      expect(httpCodeAccept).not.toBe(201);
      expect(httpCodeReject).not.toBe(201);
      expect(httpCodeAccept).toBe(200);
      expect(httpCodeReject).toBe(200);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Anti-régression
  // ══════════════════════════════════════════════════════════════════════════

  describe('anti-régression — API stabilisée', () => {
    it('expose exactement 4 méthodes publiques (suggest, accept, reject, list)', () => {
      const proto = Object.getOwnPropertyNames(
        SuggestionsController.prototype,
      ).filter((n) => n !== 'constructor');
      expect(proto.sort()).toEqual(['accept', 'list', 'reject', 'suggest']);
    });

    it('n’expose PAS findById (pas d’endpoint détail par design)', () => {
      expect(
        (h.controller as unknown as Record<string, unknown>).findById,
      ).toBeUndefined();
    });

    it('n’expose PAS create / update / delete (append-only sur inputs)', () => {
      const forbidden = ['create', 'update', 'delete', 'remove'];
      for (const m of forbidden) {
        expect(
          (h.controller as unknown as Record<string, unknown>)[m],
        ).toBeUndefined();
      }
    });
  });
});
