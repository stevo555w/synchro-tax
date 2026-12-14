/**
 * Rôle : Tests unitaires de `SuggestionsService`. Le repo est mocké
 * via `vi.fn()` — aucune connexion DB, aucun appel LLM.
 *
 * Périmètre :
 *   - 1 méthode publique couverte (`list`)
 *   - 2 helpers purs testés indirectement (`toTenantCtx`,
 *     `toSuggestionResponse`)
 *   - 0 code d'erreur (aucune méthode ne throw)
 *
 * Couverture exhaustive :
 *   - `list` : 5 tests
 *     * happy path (items mappés + nextCursor)
 *     * vide (items=[], nextCursor=null)
 *     * filtres passthrough (accepted, hasSuggestion, suggestedTypeCode,
 *       search, cursor, limit)
 *     * `accepted` tri-state passthrough (3 valeurs : 'true'/'false'/'pending')
 *     * mapper exhaustif (11 champs, dates ISO, acceptedAt nullable)
 *   - Anti-régression : 7 tests
 *     * pas de méthode create()
 *     * pas de méthode accept()
 *     * pas de méthode reject()
 *     * pas de méthode findById() (DTO dit "pas d'endpoint")
 *     * pas de méthode delete() / softDisable()
 *     * PAS d'appel à LlmService / ProductTypesRepository (service read-only)
 *     * 1 seule méthode publique (vérification structurelle)
 *
 * Total : 12 tests.
 *
 * Dépend de :
 *   - `./suggestions.service.ts`
 *   - `./suggestions.repository.ts` (type `SuggestionRow`)
 *   - `./suggestions.dto.ts` (types `ListSuggestionsQuery`)
 *   - vitest
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll`
 *   - `0021_rls_supabase_hardening`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { SuggestionsService } from './suggestions.service';
import type {
  SuggestionRow,
  SuggestionsRepository,
} from './suggestions.repository';
import type { ListSuggestionsQuery } from './suggestions.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const SUGG_ID = '33333333-3333-4333-8333-333333333333';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationIds: [ORG_ID],
    organizationId: ORG_ID,
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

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
  repo: {
    list: ReturnType<typeof vi.fn>;
  };
  service: SuggestionsService;
}

function createHarness(): Harness {
  const repo = {
    list: vi.fn(),
  };
  const service = new SuggestionsService(
    repo as unknown as SuggestionsRepository,
  );
  return { repo, service };
}

/** Query par défaut — reflete ce que `ListSuggestionsQuerySchema` produit. */
function makeQuery(
  overrides: Partial<ListSuggestionsQuery> = {},
): ListSuggestionsQuery {
  return {
    limit: 20,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('SuggestionsService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — happy paths
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : items mappés + nextCursor', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeRow(),
          makeRow({
            id: 'sugg-2',
            inputText: 'Sac de riz 5 kg',
            suggestedTypeCode: 'rice_bag',
            accepted: true,
            acceptedAt: new Date('2026-03-15T10:30:00Z'),
          }),
        ],
        nextCursor: 'cursor-abc',
      });

      const result = await h.service.list(ctx, makeQuery());

      // Repo reçoit le contexte tenant (userId + organizationIds)
      expect(h.repo.list).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          organizationIds: [ORG_ID],
        }),
        makeQuery(),
      );
      expect(result.items).toHaveLength(2);
      // 1ère suggestion : pending (accepted=null)
      expect(result.items[0].accepted).toBeNull();
      expect(result.items[0].acceptedAt).toBeNull();
      // 2ème suggestion : acceptée
      expect(result.items[1].accepted).toBe(true);
      expect(result.items[1].acceptedAt).toBe('2026-03-15T10:30:00.000Z');
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('vide : items=[], nextCursor=null', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, makeQuery());

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    // ──────────────────────────────────────────────────────────────────
    // Filtres passthrough
    // ──────────────────────────────────────────────────────────────────

    it('filtres passthrough : accepted + hasSuggestion + suggestedTypeCode + search', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const query = makeQuery({
        accepted: 'pending',
        hasSuggestion: true,
        suggestedTypeCode: 'tshirt',
        search: 'coton',
        limit: 10,
        cursor: 'cursor-xyz',
      });
      await h.service.list(ctx, query);

      // Le service NE modifie PAS la query — passthrough intégral
      expect(h.repo.list).toHaveBeenCalledWith(expect.anything(), query);
    });

    it('accepted tri-state : 3 valeurs transmises telles quelles (pas de conversion)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      // 'true'
      await h.service.list(ctx, makeQuery({ accepted: 'true' }));
      expect(h.repo.list).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ accepted: 'true' }),
      );

      // 'false'
      await h.service.list(ctx, makeQuery({ accepted: 'false' }));
      expect(h.repo.list).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ accepted: 'false' }),
      );

      // 'pending'
      await h.service.list(ctx, makeQuery({ accepted: 'pending' }));
      expect(h.repo.list).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ accepted: 'pending' }),
      );
    });

    // ──────────────────────────────────────────────────────────────────
    // Mapper exhaustif
    // ──────────────────────────────────────────────────────────────────

    it('mapper exhaustif : 11 champs + dates ISO + acceptedAt nullable', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeRow()],
        nextCursor: null,
      });

      const result = await h.service.list(ctx, makeQuery());
      const item = result.items[0];

      // Champs présents (11)
      expect(item).toHaveProperty('id');
      expect(item).toHaveProperty('organizationId');
      expect(item).toHaveProperty('inputText');
      expect(item).toHaveProperty('inputImages');
      expect(item).toHaveProperty('suggestedTypeCode');
      expect(item).toHaveProperty('suggestedAttributes');
      expect(item).toHaveProperty('confidence');
      expect(item).toHaveProperty('accepted');
      expect(item).toHaveProperty('acceptedAt');
      expect(item).toHaveProperty('createdBy');
      expect(item).toHaveProperty('createdAt');
      expect(Object.keys(item).length).toBe(11);

      // Dates converties en ISO
      expect(item.createdAt).toBe('2026-03-15T10:28:15.000Z');
      expect(item.acceptedAt).toBeNull();

      // Champs clés
      expect(item.id).toBe(SUGG_ID);
      expect(item.organizationId).toBe(ORG_ID);
      expect(item.confidence).toBe('0.87');
      expect(item.accepted).toBeNull();
    });

    it('mapper : acceptedAt converti en ISO quand non-null', async () => {
      const acceptedAt = new Date('2026-03-15T10:30:00Z');
      h.repo.list.mockResolvedValue({
        rows: [makeRow({ accepted: true, acceptedAt })],
        nextCursor: null,
      });

      const result = await h.service.list(ctx, makeQuery());

      expect(result.items[0].acceptedAt).toBe(acceptedAt.toISOString());
      expect(result.items[0].accepted).toBe(true);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow read-only + architecture
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow read-only', () => {
    it('pas de méthode create() (délégué à SuggestProductTypeUseCase)', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).create,
      ).toBeUndefined();
    });

    it('pas de méthode accept() (délégué à AcceptSuggestionUseCase)', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).accept,
      ).toBeUndefined();
    });

    it('pas de méthode reject() (délégué à AcceptSuggestionUseCase)', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).reject,
      ).toBeUndefined();
    });

    it('pas de méthode findById() (DTO : "pas d\'endpoint /suggestions/:id")', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).findById,
      ).toBeUndefined();
    });

    it('pas de méthode delete() ni softDisable() (append-only, audit trail)', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
      expect(
        (h.service as unknown as Record<string, unknown>).softDisable,
      ).toBeUndefined();
    });

    it('PAS de dépendance LlmService / ProductTypesRepository (service read-only pur)', () => {
      // Vérification structurelle : le service n'a QUE `repo` comme
      // dépendance (injectée via constructor). Si un futur dev ajoute
      // `LlmService` au constructor pour dupliquer `suggest`, cette
      // assertion force à repenser l'architecture.
      const serviceAny = h.service as unknown as {
        repo: unknown;
        llm?: unknown;
        productTypes?: unknown;
        suggestions?: unknown;
      };
      expect(serviceAny.repo).toBe(h.repo);
      expect(serviceAny.llm).toBeUndefined();
      expect(serviceAny.productTypes).toBeUndefined();
    });

    it('expose UNE SEULE méthode publique : list', () => {
      // Anti-régression structurelle : si une méthode est ajoutée plus
      // tard, ce test échoue → force à la tester explicitement.
      const proto = Object.getOwnPropertyNames(
        SuggestionsService.prototype,
      ).filter((n) => n !== 'constructor');
      expect(proto).toEqual(['list']);
    });
  });
});
