/**
 * Rôle : Tests unitaires de `SuggestProductTypeUseCase` + helpers purs
 * (`buildSystemPrompt`, `buildUserMessage`). Les 4 collaborateurs
 * (`suggestions`, `productTypes`, `llm`, `users`) sont mockés — aucune
 * connexion DB, aucun appel HTTP.
 *
 * Couverture :
 *   - buildSystemPrompt (3) — liste les types, attributs associés, règles strictes
 *   - buildUserMessage (2) — description + images / sans images
 *   - execute — garde-fous ctx (2) :
 *     * userId manquant → 500 InternalServerError
 *     * organizationId manquant → 500 InternalServerError
 *   - execute — vérif user (2) :
 *     * user introuvable → 404 users.not_found
 *     * user non actif → 400 users.not_active
 *   - execute — charge les types (2) :
 *     * list appelé avec isActive=true, limit=100
 *     * aucun type → fallback sans appel LLM
 *   - execute — happy path (2) :
 *     * LLM retourne un type valide → persisté tel quel
 *     * images HTTPS transmises au LLM
 *   - execute — validation LLM (3) :
 *     * type inconnu → null + WARN
 *     * attributs hallucinés → filtrés
 *     * confidence hors [0,1] → null
 *   - execute — fallback LLM (2) :
 *     * LLM échoue (network) → fallback vide tracé
 *     * LLM désactivé (mock) → suggestion vide tracée
 *   - execute — mapper (1) :
 *     * row → response complète avec dates ISO
 *
 * Total : ~19 tests.
 *
 * Dépend de : ./suggest-product-type.use-case.ts, vitest
 */

import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { LlmService } from '../../../common/llm/llm.service';
import type { UsersRepository } from '../../auth/users/users.repository';
import type { ProductTypesRepository } from '../product-types/product-types.repository';
import type { SuggestionsRepository } from '../suggestions/suggestions.repository';
import {
  SuggestProductTypeUseCase,
  buildSystemPrompt,
  buildUserMessage,
} from './suggest-product-type.use-case';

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

const SAMPLE_TYPES = [
  {
    code: 'tshirt',
    label: 'T-shirt',
    scope: 'fashion' as const,
    attributeDefinitionCodes: ['size', 'color'],
    attributeDefinitionCount: 2,
    iconName: 'shirt',
    isActive: true,
    sortOrder: 10,
    createdAt: new Date('2026-01-15T08:00:00Z'),
  },
  {
    code: 'sneaker',
    label: 'Basket',
    scope: 'footwear' as const,
    attributeDefinitionCodes: ['size', 'color'],
    attributeDefinitionCount: 2,
    iconName: 'footprints',
    isActive: true,
    sortOrder: 20,
    createdAt: new Date('2026-01-15T08:00:00Z'),
  },
];

function makeSuggestionRow(overrides: Record<string, unknown> = {}) {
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

const ACTIVE_USER = {
  id: USER_ID,
  status: 'active',
  email: 'admin@acme.com',
};

interface Harness {
  suggestions: { create: ReturnType<typeof vi.fn> };
  productTypes: { list: ReturnType<typeof vi.fn> };
  llm: {
    completeStructured: ReturnType<typeof vi.fn>;
    isAvailable: ReturnType<typeof vi.fn>;
    getProviderCode: ReturnType<typeof vi.fn>;
  };
  users: { findById: ReturnType<typeof vi.fn> };
  useCase: SuggestProductTypeUseCase;
}

function createHarness(): Harness {
  const suggestions = { create: vi.fn() };
  const productTypes = { list: vi.fn() };
  const llm = {
    completeStructured: vi.fn(),
    isAvailable: vi.fn().mockReturnValue(true),
    getProviderCode: vi.fn().mockReturnValue('openai'),
  };
  const users = { findById: vi.fn().mockResolvedValue(ACTIVE_USER) };
  const useCase = new SuggestProductTypeUseCase(
    suggestions as unknown as SuggestionsRepository,
    productTypes as unknown as ProductTypesRepository,
    llm as unknown as LlmService,
    users as unknown as UsersRepository,
  );
  return { suggestions, productTypes, llm, users, useCase };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 1 — buildSystemPrompt
// ══════════════════════════════════════════════════════════════════════════════

describe('buildSystemPrompt', () => {
  it('inclut la liste des types avec code, label, scope', () => {
    const prompt = buildSystemPrompt(SAMPLE_TYPES);
    expect(prompt).toContain('- tshirt (T-shirt, fashion)');
    expect(prompt).toContain('- sneaker (Basket, footwear)');
  });

  it('inclut les attributs associés pour chaque type', () => {
    const prompt = buildSystemPrompt(SAMPLE_TYPES);
    expect(prompt).toContain('attributs associés: size, color');
  });

  it('inclut les règles strictes (JSON, confidence, ambiguïté)', () => {
    const prompt = buildSystemPrompt(SAMPLE_TYPES);
    expect(prompt).toContain('suggestedTypeCode DOIT être');
    expect(prompt).toContain('confidence est un nombre entre 0 et 1');
    expect(prompt).toContain('Ne JAMAIS inventer');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 2 — buildUserMessage
// ══════════════════════════════════════════════════════════════════════════════

describe('buildUserMessage', () => {
  it('inclut la description et le nombre d’images', () => {
    const msg = buildUserMessage({
      inputText: 'T-shirt coton',
      inputImages: ['https://a.com/1.jpg', 'https://a.com/2.jpg'],
    });
    expect(msg).toContain('Description du produit : "T-shirt coton"');
    expect(msg).toContain("Nombre d'images fournies : 2");
  });

  it('indique "Aucune image fournie" si tableau vide', () => {
    const msg = buildUserMessage({ inputText: 'x', inputImages: [] });
    expect(msg).toContain('Aucune image fournie');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 3 — SuggestProductTypeUseCase.execute
// ══════════════════════════════════════════════════════════════════════════════

describe('SuggestProductTypeUseCase.execute', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Garde-fous contexte
  // ──────────────────────────────────────────────────────────────────────

  describe('garde-fous contexte', () => {
    it('throw InternalServerError si ctx.userId absent', async () => {
      const badCtx = { ...ctx, userId: null } as unknown as RequestContext;
      await expect(
        h.useCase.execute(badCtx, { inputText: 'x', inputImages: [] }),
      ).rejects.toThrow(InternalServerErrorException);
      expect(h.users.findById).not.toHaveBeenCalled();
    });

    it('throw InternalServerError si ctx.organizationId absent', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;
      await expect(
        h.useCase.execute(badCtx, { inputText: 'x', inputImages: [] }),
      ).rejects.toThrow(InternalServerErrorException);
      expect(h.users.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Vérif user actif
  // ──────────────────────────────────────────────────────────────────────

  describe('vérif user actif', () => {
    it('user introuvable → 404 users.not_found', async () => {
      h.users.findById.mockResolvedValue(null);

      try {
        await h.useCase.execute(ctx, { inputText: 'x', inputImages: [] });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        const res = (err as NotFoundException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('users.not_found');
      }

      expect(h.productTypes.list).not.toHaveBeenCalled();
      expect(h.llm.completeStructured).not.toHaveBeenCalled();
      expect(h.suggestions.create).not.toHaveBeenCalled();
    });

    it('user non actif → 400 users.not_active', async () => {
      h.users.findById.mockResolvedValue({
        ...ACTIVE_USER,
        status: 'suspended',
      });

      try {
        await h.useCase.execute(ctx, { inputText: 'x', inputImages: [] });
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

      expect(h.productTypes.list).not.toHaveBeenCalled();
      expect(h.suggestions.create).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Charge les types actifs
  // ──────────────────────────────────────────────────────────────────────

  describe('charge les types actifs', () => {
    it('appelle productTypes.list avec isActive=true, limit=100', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: { size: 'M' },
          confidence: 0.87,
        },
        model: 'gpt-4o-mini',
        provider: 'openai',
        usage: null,
      });
      h.suggestions.create.mockResolvedValue(makeSuggestionRow());

      await h.useCase.execute(ctx, {
        inputText: 'T-shirt coton',
        inputImages: [],
      });

      expect(h.productTypes.list).toHaveBeenCalledWith(expect.anything(), {
        limit: 100,
        offset: 0,
        isActive: true,
      });
    });

    it('aucun type actif → fallback sans appel LLM', async () => {
      h.productTypes.list.mockResolvedValue({ items: [], total: 0 });
      h.suggestions.create.mockResolvedValue(
        makeSuggestionRow({
          suggestedTypeCode: null,
          suggestedAttributes: {},
          confidence: null,
        }),
      );

      const result = await h.useCase.execute(ctx, {
        inputText: 'x',
        inputImages: [],
      });

      expect(h.llm.completeStructured).not.toHaveBeenCalled();
      expect(result.suggestedTypeCode).toBeNull();
      expect(result.confidence).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path', () => {
    it('LLM retourne un type valide → persisté tel quel', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: { size: 'M', color: '#000000' },
          confidence: 0.87,
        },
        model: 'gpt-4o-mini',
        provider: 'openai',
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
      });
      h.suggestions.create.mockResolvedValue(makeSuggestionRow());

      const result = await h.useCase.execute(ctx, {
        inputText: 'T-shirt coton noir',
        inputImages: [],
      });

      expect(h.suggestions.create).toHaveBeenCalledWith(
        expect.anything(),
        ORG_ID,
        USER_ID,
        expect.objectContaining({ inputText: 'T-shirt coton noir' }),
        expect.objectContaining({
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: { size: 'M', color: '#000000' },
          confidence: '0.87',
        }),
      );
      expect(result.suggestedTypeCode).toBe('tshirt');
      expect(result.confidence).toBe('0.87');
    });

    it('images HTTPS transmises au LLM', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: {},
          confidence: 0.7,
        },
        model: 'gpt-4o-mini',
        provider: 'openai',
        usage: null,
      });
      h.suggestions.create.mockResolvedValue(makeSuggestionRow());

      const images = ['https://cdn.guc.cm/a.jpg', 'https://cdn.guc.cm/b.jpg'];
      await h.useCase.execute(ctx, {
        inputText: 'x',
        inputImages: images,
      });

      expect(h.llm.completeStructured).toHaveBeenCalledWith(
        expect.objectContaining({ images }),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Validation défensive de la réponse LLM
  // ──────────────────────────────────────────────────────────────────────

  describe('validation réponse LLM', () => {
    it('type inconnu → null + WARN', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: 'unknown_type',
          suggestedAttributes: { foo: 'bar' },
          confidence: 0.9,
        },
        model: 'gpt-4o-mini',
        provider: 'openai',
        usage: null,
      });
      h.suggestions.create.mockResolvedValue(
        makeSuggestionRow({ suggestedTypeCode: null, suggestedAttributes: {} }),
      );

      const result = await h.useCase.execute(ctx, {
        inputText: 'x',
        inputImages: [],
      });

      expect(h.suggestions.create).toHaveBeenCalledWith(
        expect.anything(),
        ORG_ID,
        USER_ID,
        expect.anything(),
        expect.objectContaining({
          suggestedTypeCode: null,
          suggestedAttributes: {},
        }),
      );
      expect(result.suggestedTypeCode).toBeNull();
    });

    it('attributs hallucinés → filtrés aux définitions associées', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: {
            size: 'M',
            color: '#000000',
            hallucinated: 'yes',
          },
          confidence: 0.9,
        },
        model: 'gpt-4o-mini',
        provider: 'openai',
        usage: null,
      });
      h.suggestions.create.mockResolvedValue(
        makeSuggestionRow({
          suggestedAttributes: { size: 'M', color: '#000000' },
        }),
      );

      await h.useCase.execute(ctx, {
        inputText: 'x',
        inputImages: [],
      });

      expect(h.suggestions.create).toHaveBeenCalledWith(
        expect.anything(),
        ORG_ID,
        USER_ID,
        expect.anything(),
        expect.objectContaining({
          suggestedAttributes: { size: 'M', color: '#000000' },
        }),
      );
    });

    it('confidence hors [0,1] → null + WARN', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: { size: 'M' },
          confidence: 5.0,
        },
        model: 'gpt-4o-mini',
        provider: 'openai',
        usage: null,
      });
      h.suggestions.create.mockResolvedValue(
        makeSuggestionRow({ confidence: null }),
      );

      const result = await h.useCase.execute(ctx, {
        inputText: 'x',
        inputImages: [],
      });

      expect(result.confidence).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Fallback LLM
  // ──────────────────────────────────────────────────────────────────────

  describe('fallback LLM', () => {
    it('LLM échoue (network) → fallback suggestion vide tracée', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockRejectedValue(new Error('ECONNREFUSED'));
      h.suggestions.create.mockResolvedValue(
        makeSuggestionRow({
          suggestedTypeCode: null,
          suggestedAttributes: {},
          confidence: null,
        }),
      );

      const result = await h.useCase.execute(ctx, {
        inputText: 'x',
        inputImages: [],
      });

      expect(h.suggestions.create).toHaveBeenCalledWith(
        expect.anything(),
        ORG_ID,
        USER_ID,
        expect.anything(),
        expect.objectContaining({
          suggestedTypeCode: null,
          suggestedAttributes: {},
          confidence: null,
        }),
      );
      expect(result.suggestedTypeCode).toBeNull();
    });

    it('LLM désactivé (mock provider) → suggestion vide tracée', async () => {
      h.llm.isAvailable.mockReturnValue(false);
      h.llm.getProviderCode.mockReturnValue('mock');
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: null,
          suggestedAttributes: {},
          confidence: null,
        },
        model: 'mock',
        provider: 'mock',
        usage: null,
      });
      h.suggestions.create.mockResolvedValue(
        makeSuggestionRow({
          suggestedTypeCode: null,
          suggestedAttributes: {},
          confidence: null,
        }),
      );

      const result = await h.useCase.execute(ctx, {
        inputText: 'x',
        inputImages: [],
      });

      expect(h.llm.completeStructured).toHaveBeenCalledTimes(1);
      expect(result.suggestedTypeCode).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Mapper SuggestionResponse
  // ──────────────────────────────────────────────────────────────────────

  describe('mapper SuggestionResponse', () => {
    it('retourne tous les champs avec dates ISO', async () => {
      h.productTypes.list.mockResolvedValue({ items: SAMPLE_TYPES, total: 2 });
      h.llm.completeStructured.mockResolvedValue({
        parsed: {
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: { size: 'M' },
          confidence: 0.9,
        },
        model: 'gpt-4o-mini',
        provider: 'openai',
        usage: null,
      });
      h.suggestions.create.mockResolvedValue(makeSuggestionRow());

      const result = await h.useCase.execute(ctx, {
        inputText: 'T-shirt coton',
        inputImages: [],
      });

      expect(result.id).toBe(SUGG_ID);
      expect(result.organizationId).toBe(ORG_ID);
      expect(result.accepted).toBeNull();
      expect(result.acceptedAt).toBeNull();
      expect(result.createdAt).toBe('2026-03-15T10:28:15.000Z');
    });
  });
});
