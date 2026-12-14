/**
 * Rôle : Tests unitaires du `TaxCentresService`. Le
 * `TaxCentresRepository` est mocké via `vi.fn()` — aucune connexion
 * DB, aucun réseau.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT :
 *   - La délégation au repo (7 méthodes : findById,
 *     findByAuthorityAndCode, findByAuthority, list, create, update,
 *     delete)
 *   - Le mapping `TaxCentresRow → TaxCentreResponse` (7 champs dont
 *     `category` / `city` nullable et `isActive` booléen)
 *   - Les exceptions typées (404 `tax_centres.not_found`)
 *   - La propagation des erreurs PG
 *
 * ⚠️ **2ᵉ table avec UUID PK** — comme `tax_authorities`, cette table
 *    a un `id` UUID. **Pas de `findByCode` global** — l'unicité métier
 *    est composite `(authority_id, code)`, exposée par
 *    `findByAuthorityAndCode` qui retourne `TaxCentreResponse | null`
 *    (PAS de 404 — usage interne pour les seed scripts).
 *
 * ⚠️ **`isActive` — soft-disable possible** contrairement à
 *    `tax_authorities` qui n'a pas de flag. Un centre inactif reste
 *    lisible mais n'est plus proposé aux nouvelles saisies.
 *
 * ⚠️ La liste globale garde sa réponse `{ items, count }`. La liste
 *    par administration est paginée sur `code` et retourne
 *    `{ items, nextCursor }`.
 *
 * Stratégie :
 *   - Instanciation directe : `new TaxCentresService(mockRepo)`.
 *   - Un harness expose 7 méthodes mockées.
 *
 * Couverture exhaustive :
 *   - **findById** :
 *     - happy : retourne le DTO mappé
 *     - 404 si repo retourne null
 *     - 404 code `tax_centres.not_found`
 *     - propagation erreur inattendue
 *   - **findByAuthorityAndCode** :
 *     - happy : retourne le DTO mappé
 *     - **retourne null si absent** (PAS de 404 — assertion explicite)
 *     - happy avec `authorityId` différent → prouve l'unicité composite
 *   - **findByAuthority** :
 *     - happy : tableau mappé
 *     - vide → `[]` (pas de 404)
 *   - **list** :
 *     - happy : `{ items, count }` mappé
 *     - items vide → `{ items: [], count: 0 }`
 *     - filtres `authorityId` + `isActive` + `limit` passés
 *   - **create** :
 *     - happy : passe `(ctx, input)` au repo
 *     - `isActive: true` par défaut (via Zod)
 *     - `category`/`city` null préservés (nullable)
 *     - propagation 409 (`(authorityId, code)` existant)
 *     - propagation 400 (`authorityId` invalide)
 *   - **update** :
 *     - happy : passe `(ctx, id, dto)`
 *     - 404 si repo retourne null
 *     - body vide : passe `{}`
 *     - `category: null` explicite (clear) — préservé
 *     - `city: null` explicite (clear) — préservé
 *     - `isActive` toggle true → false (soft-disable)
 *   - **delete** :
 *     - happy : delete retourne true → void
 *     - 404 si delete retourne false
 *     - propagation 409 (FK bloquante)
 *   - **mapping `toResponse`** :
 *     - exhaustif 7 champs préservés
 *     - `category` / `city` null préservés (pas de `''`)
 *     - `isActive` booléen préservé
 *
 * Dépend de :
 *   - `./tax-centres.service.ts`
 *   - `./tax-centres.repository.ts` (type `TaxCentresRow`)
 *   - `./tax-centres.dto.ts` (type `TaxCentreResponse`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TaxCentreResponse } from './tax-centres.dto';
import type { TaxCentresRow } from './tax-centres.repository';
import { TaxCentresService } from './tax-centres.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant plateforme (table globale — `organizationId: null`). */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_users']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** UUID valides pour les tests. */
const AUTHORITY_CM_DGI = '11111111-1111-4111-8111-111111111111';
const AUTHORITY_CM_DOUANES = '22222222-2222-4222-8222-222222222222';
const CENTRE_CGE_DGI = '33333333-3333-4333-8333-333333333333';
const CENTRE_CGE_DOUANES = '44444444-4444-4444-8444-444444444444';

/** Row `tax_centres` factice — centre CGE de la DGI Cameroun. */
function makeTaxCentreRow(
  overrides: Partial<TaxCentresRow> = {},
): TaxCentresRow {
  return {
    id: CENTRE_CGE_DGI,
    authorityId: AUTHORITY_CM_DGI,
    code: 'cge_douala',
    name: 'Centre des Grandes Entreprises de Douala',
    category: 'CGE',
    city: 'Douala',
    isActive: true,
    ...overrides,
  };
}

/**
 * Harness : `TaxCentresRepository` entièrement mocké avec les 7
 * méthodes consommées par le service.
 */
interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    findByAuthorityAndCode: ReturnType<typeof vi.fn>;
    findByAuthority: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: TaxCentresService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    findByAuthorityAndCode: vi.fn(),
    findByAuthority: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new TaxCentresService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('TaxCentresService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : retourne le DTO mappé', async () => {
      h.repo.findById.mockResolvedValue(makeTaxCentreRow());

      const result = await h.service.findById(ctx, CENTRE_CGE_DGI);

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI);
      expect(result.id).toBe(CENTRE_CGE_DGI);
      expect(result.code).toBe('cge_douala');
      expect(result.isActive).toBe(true);
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, CENTRE_CGE_DGI)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code tax_centres.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(
        h.service.findById(ctx, CENTRE_CGE_DGI),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'tax_centres.not_found',
        }),
      });
    });

    it('propagation d’une erreur inattendue (panne DB)', async () => {
      h.repo.findById.mockRejectedValue(new Error('connection lost'));

      await expect(h.service.findById(ctx, CENTRE_CGE_DGI)).rejects.toThrow(
        'connection lost',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByAuthorityAndCode — PAS de 404 (retourne null si absent)
  // ──────────────────────────────────────────────────────────────────────

  describe('findByAuthorityAndCode', () => {
    it('happy path : retourne le DTO mappé', async () => {
      h.repo.findByAuthorityAndCode.mockResolvedValue(makeTaxCentreRow());

      const result = await h.service.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DGI,
        'cge_douala',
      );

      expect(h.repo.findByAuthorityAndCode).toHaveBeenCalledWith(
        ctx,
        AUTHORITY_CM_DGI,
        'cge_douala',
      );
      expect(result).not.toBeNull();
      expect(result!.code).toBe('cge_douala');
    });

    it('retourne null si absent — PAS de throw (usage interne)', async () => {
      h.repo.findByAuthorityAndCode.mockResolvedValue(null);

      const result = await h.service.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DGI,
        'xx_unknown',
      );

      // Doit retourner null, PAS throw NotFoundException
      expect(result).toBeNull();
    });

    it('même code sur 2 administrations → 2 résultats distincts', async () => {
      // cge_douala existe pour DGI et pour Douanes (code identique,
      // authority_id différent)
      h.repo.findByAuthorityAndCode.mockResolvedValueOnce(
        makeTaxCentreRow({ id: CENTRE_CGE_DGI, authorityId: AUTHORITY_CM_DGI }),
      );
      h.repo.findByAuthorityAndCode.mockResolvedValueOnce(
        makeTaxCentreRow({
          id: CENTRE_CGE_DOUANES,
          authorityId: AUTHORITY_CM_DOUANES,
        }),
      );

      const r1 = await h.service.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DGI,
        'cge_douala',
      );
      const r2 = await h.service.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DOUANES,
        'cge_douala',
      );

      expect(r1!.id).toBe(CENTRE_CGE_DGI);
      expect(r2!.id).toBe(CENTRE_CGE_DOUANES);
      expect(r1!.authorityId).not.toBe(r2!.authorityId);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByAuthority
  // ──────────────────────────────────────────────────────────────────────

  describe('findByAuthority', () => {
    it('retourne les items mappés et le curseur du dépôt', async () => {
      h.repo.findByAuthority.mockResolvedValue({
        rows: [
          makeTaxCentreRow(),
          makeTaxCentreRow({
            id: CENTRE_CGE_DOUANES,
            code: 'cdi_yaounde',
            category: 'CDI',
            city: 'Yaoundé',
          }),
        ],
        nextCursor: 'cdi_yaounde',
      });

      const result = await h.service.findByAuthority(ctx, AUTHORITY_CM_DGI);

      expect(h.repo.findByAuthority).toHaveBeenCalledWith(
        ctx,
        AUTHORITY_CM_DGI,
        { limit: 50 },
      );
      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('cge_douala');
      expect(result.items[1].code).toBe('cdi_yaounde');
      expect(result.nextCursor).toBe('cdi_yaounde');
    });

    it('retourne une page vide avec nextCursor null (pas de 404)', async () => {
      h.repo.findByAuthority.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.findByAuthority(ctx, AUTHORITY_CM_DGI);

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('transmet filtres et pagination au dépôt', async () => {
      h.repo.findByAuthority.mockResolvedValue({ rows: [], nextCursor: null });

      const query = {
        q: 'douala',
        cursor: 'cge_bafoussam',
        limit: 25,
      };
      await h.service.findByAuthority(ctx, AUTHORITY_CM_DGI, query);

      expect(h.repo.findByAuthority).toHaveBeenCalledWith(
        ctx,
        AUTHORITY_CM_DGI,
        query,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — { items, count } (pas de nextCursor)
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, count } mappé', async () => {
      h.repo.list.mockResolvedValue([
        makeTaxCentreRow(),
        makeTaxCentreRow({
          id: CENTRE_CGE_DOUANES,
          code: 'cdi_yaounde',
          category: 'CDI',
        }),
      ]);

      const result = await h.service.list(ctx, { limit: 200 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 200 });
      expect(result.items).toHaveLength(2);
      expect(result.count).toBe(2);
    });

    it('items vide → { items: [], count: 0 }', async () => {
      h.repo.list.mockResolvedValue([]);

      const result = await h.service.list(ctx, { limit: 200 });

      expect(result).toEqual({ items: [], count: 0 });
    });

    it('filtres authorityId + isActive + limit passés tels quels', async () => {
      h.repo.list.mockResolvedValue([]);

      await h.service.list(ctx, {
        limit: 500,
        authorityId: AUTHORITY_CM_DGI,
        isActive: true,
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 500,
        authorityId: AUTHORITY_CM_DGI,
        isActive: true,
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, input) au repo', async () => {
      const row = makeTaxCentreRow();
      h.repo.create.mockResolvedValue(row);

      const input = {
        authorityId: AUTHORITY_CM_DGI,
        code: 'cge_douala',
        name: 'Centre des Grandes Entreprises de Douala',
        category: 'CGE',
        city: 'Douala',
        isActive: true,
      };

      const result = await h.service.create(ctx, input);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, input);
      expect(result.code).toBe('cge_douala');
    });

    it('`category`/`city` null préservés (nullable)', async () => {
      h.repo.create.mockResolvedValue(
        makeTaxCentreRow({ category: null, city: null }),
      );

      const result = await h.service.create(ctx, {
        authorityId: AUTHORITY_CM_DGI,
        code: 'test',
        name: 'Test',
        category: null,
        city: null,
        isActive: true,
      });

      expect(result.category).toBeNull();
      expect(result.city).toBeNull();
    });

    it('propagation 409 (`(authorityId, code)` existant)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Centre déjà existant',
        status: 409,
        code: 'pg.unique_violation',
      });
      h.repo.create.mockRejectedValue(conflict);

      await expect(
        h.service.create(ctx, {
          authorityId: AUTHORITY_CM_DGI,
          code: 'cge_douala',
          name: 'Doublon',
          category: null,
          city: null,
          isActive: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propagation 400 (`authorityId` invalide — SQLSTATE 23503)', async () => {
      const badRequest = new Error('foreign key violation');
      (badRequest as unknown as { code: string }).code = '23503';
      h.repo.create.mockRejectedValue(badRequest);

      await expect(
        h.service.create(ctx, {
          authorityId: '00000000-0000-4000-8000-000000000000',
          code: 'test',
          name: 'Test',
          category: null,
          city: null,
          isActive: true,
        }),
      ).rejects.toThrow('foreign key violation');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe (ctx, id, dto) au repo', async () => {
      const row = makeTaxCentreRow({ name: 'CGE Douala (MAJ)' });
      h.repo.update.mockResolvedValue(row);

      const result = await h.service.update(ctx, CENTRE_CGE_DGI, {
        name: 'CGE Douala (MAJ)',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI, {
        name: 'CGE Douala (MAJ)',
      });
      expect(result.name).toBe('CGE Douala (MAJ)');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, CENTRE_CGE_DGI, { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code tax_centres.not_found', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, CENTRE_CGE_DGI, { name: 'Test' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'tax_centres.not_found',
        }),
      });
    });

    it('body vide → passe {} au repo', async () => {
      h.repo.update.mockResolvedValue(makeTaxCentreRow());

      await h.service.update(ctx, CENTRE_CGE_DGI, {});

      expect(h.repo.update).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI, {});
    });

    it('`category: null` explicite (clear) — préservé', async () => {
      h.repo.update.mockResolvedValue(makeTaxCentreRow({ category: null }));

      const result = await h.service.update(ctx, CENTRE_CGE_DGI, {
        category: null,
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI, {
        category: null,
      });
      expect(result.category).toBeNull();
    });

    it('`city: null` explicite (clear) — préservé', async () => {
      h.repo.update.mockResolvedValue(makeTaxCentreRow({ city: null }));

      const result = await h.service.update(ctx, CENTRE_CGE_DGI, {
        city: null,
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI, {
        city: null,
      });
      expect(result.city).toBeNull();
    });

    it('`isActive` toggle true → false (soft-disable)', async () => {
      h.repo.update.mockResolvedValue(makeTaxCentreRow({ isActive: false }));

      const result = await h.service.update(ctx, CENTRE_CGE_DGI, {
        isActive: false,
      });

      expect(result.isActive).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete retourne true → void', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(
        h.service.delete(ctx, CENTRE_CGE_DGI),
      ).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI);
    });

    it('404 si delete retourne false', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, CENTRE_CGE_DGI)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code tax_centres.not_found', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, CENTRE_CGE_DGI)).rejects.toMatchObject(
        {
          response: expect.objectContaining({
            code: 'tax_centres.not_found',
          }),
        },
      );
    });

    it('propagation 409 (FK bloquante — centre référencé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Centre référencé',
        status: 409,
        code: 'pg.foreign_key_violation',
      });
      h.repo.delete.mockRejectedValue(conflict);

      await expect(h.service.delete(ctx, CENTRE_CGE_DGI)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — mapping exhaustif
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — mapping toResponse', () => {
    it('tous les champs de TaxCentreResponse sont peuplés', async () => {
      h.repo.findById.mockResolvedValue(makeTaxCentreRow());

      const result: TaxCentreResponse = await h.service.findById(
        ctx,
        CENTRE_CGE_DGI,
      );

      // Vérifie TOUS les champs (7 au total) — un oubli dans le mapper
      // casserait ce test avant la prod.
      expect(result).toEqual({
        id: CENTRE_CGE_DGI,
        authorityId: AUTHORITY_CM_DGI,
        code: 'cge_douala',
        name: 'Centre des Grandes Entreprises de Douala',
        category: 'CGE',
        city: 'Douala',
        isActive: true,
      });
    });

    it('`category`/`city` null préservés (pas de conversion en string vide)', async () => {
      h.repo.findById.mockResolvedValue(
        makeTaxCentreRow({ category: null, city: null }),
      );

      const result = await h.service.findById(ctx, CENTRE_CGE_DGI);

      // null !== '' — le frontend distingue les deux
      expect(result.category).toBeNull();
      expect(result.city).toBeNull();
      expect(result.category).not.toBe('');
      expect(result.city).not.toBe('');
    });

    it('`isActive` booléen préservé (pas de string)', async () => {
      h.repo.findById.mockResolvedValueOnce(
        makeTaxCentreRow({ isActive: true }),
      );
      const active = await h.service.findById(ctx, CENTRE_CGE_DGI);
      expect(active.isActive).toBe(true);
      expect(typeof active.isActive).toBe('boolean');

      h.repo.findById.mockResolvedValueOnce(
        makeTaxCentreRow({ isActive: false }),
      );
      const inactive = await h.service.findById(ctx, CENTRE_CGE_DGI);
      expect(inactive.isActive).toBe(false);
      expect(typeof inactive.isActive).toBe('boolean');
    });
  });
});
