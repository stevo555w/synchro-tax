/**
 * Rôle : Tests unitaires du `TaxAuthoritiesService`. Le
 * `TaxAuthoritiesRepository` est mocké via `vi.fn()` — aucune
 * connexion DB, aucun réseau.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT :
 *   - La délégation au repo (7 méthodes : findById, findByCode,
 *     listByCountry, list, create, update, delete)
 *   - Le mapping `TaxAuthoritiesRow → TaxAuthorityResponse` (8 champs
 *     dont `createdAt` Date → ISO string)
 *   - Les exceptions typées (404 `tax_authorities.not_found`)
 *   - La propagation des erreurs PG (le service ne les catch PAS)
 *
 * ⚠️ **Première table avec UUID PK** — `findById` ET `findByCode`
 *    coexistent (contrairement aux tables `code`-PK où `findByCode`
 *    est l'unique lookup). Les messages 404 diffèrent selon la lookup
 *    (`id` vs `code`) — testés séparément.
 *
 * ⚠️ **Pas de `isEnabled`** — cette table n'a pas de flag
 *    d'activation. Contrairement à `countries` / `currencies` /
 *    `locales`, il n'y a pas de `listEnabled`. Le retrait d'une
 *    administration passe uniquement par `delete` (bloqué sur FK).
 *
 * ⚠️ **`createdAt: Date → string`** — test dédié pour vérifier la
 *    conversion ISO 8601.
 *
 * Stratégie :
 *   - Instanciation directe : `new TaxAuthoritiesService(mockRepo)`.
 *   - Un harness expose 7 méthodes mockées.
 *
 * Couverture exhaustive :
 *   - **findById** :
 *     - happy : retourne le DTO mappé
 *     - 404 si repo retourne null
 *     - 404 code `tax_authorities.not_found` + message "identifiant"
 *     - propagation erreur inattendue
 *   - **findByCode** :
 *     - happy : retourne le DTO mappé
 *     - 404 si repo retourne null
 *     - 404 code `tax_authorities.not_found` + message "code technique"
 *   - **listByCountry** :
 *     - happy : tableau mappé
 *     - vide → `[]` (pas de 404)
 *   - **list** :
 *     - happy : `{ items, nextCursor }` mappé
 *     - items vide → `{ items: [], nextCursor: null }` (pas de 404)
 *     - nextCursor propagé (opaque base64url, pas décodé)
 *     - filtres `countryCode` + `kind` + `cursor` + `limit` passés
 *   - **create** :
 *     - happy : passe `(ctx, input)` au repo
 *     - propagation 409 (code existant)
 *     - propagation 400 (countryCode invalide)
 *   - **update** :
 *     - happy : passe `(ctx, id, dto)` au repo
 *     - 404 si repo retourne null
 *     - body vide : passe `{}` au repo
 *   - **delete** :
 *     - happy : delete retourne true → void
 *     - 404 si delete retourne false
 *     - propagation 409 (FK bloquante)
 *   - **mapping `toResponse`** :
 *     - exhaustif 8 champs préservés
 *     - `createdAt: Date → ISO 8601 string`
 *     - `logoUrl`/`websiteUrl` null préservé
 *     - `kind` énumération préservée (5 valeurs testées)
 *
 * Dépend de :
 *   - `./tax-authorities.service.ts`
 *   - `./tax-authorities.repository.ts` (type `TaxAuthoritiesRow`)
 *   - `./tax-authorities.dto.ts` (type `TaxAuthorityResponse`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  TaxAuthorityKind,
  TaxAuthorityResponse,
} from './tax-authorities.dto';
import type { TaxAuthoritiesRow } from './tax-authorities.repository';
import { TaxAuthoritiesService } from './tax-authorities.service';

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
const UUID_DGI_CM = '11111111-1111-4111-8111-111111111111';
const UUID_DGI_GA = '22222222-2222-4222-8222-222222222222';

/** Row `tax_authorities` factice — DGI Cameroun (default). */
function makeTaxAuthorityRow(
  overrides: Partial<TaxAuthoritiesRow> = {},
): TaxAuthoritiesRow {
  return {
    id: UUID_DGI_CM,
    countryCode: 'CM',
    code: 'cm_dgi',
    name: 'Direction Générale des Impôts (Cameroun)',
    kind: 'tax',
    logoUrl: 'https://cdn.guc.cm/dgi-cm.svg',
    websiteUrl: 'https://impots.cm',
    createdAt: new Date('2026-01-01T08:00:00Z'),
    ...overrides,
  };
}

/**
 * Harness : `TaxAuthoritiesRepository` entièrement mocké avec les 7
 * méthodes consommées par le service.
 */
interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    findByCode: ReturnType<typeof vi.fn>;
    listByCountry: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: TaxAuthoritiesService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    findByCode: vi.fn(),
    listByCountry: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new TaxAuthoritiesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('TaxAuthoritiesService', () => {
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
      h.repo.findById.mockResolvedValue(makeTaxAuthorityRow());

      const result = await h.service.findById(ctx, UUID_DGI_CM);

      expect(h.repo.findById).toHaveBeenCalledTimes(1);
      expect(h.repo.findById).toHaveBeenCalledWith(ctx, UUID_DGI_CM);
      expect(result.id).toBe(UUID_DGI_CM);
      expect(result.code).toBe('cm_dgi');
      expect(result.kind).toBe('tax');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, UUID_DGI_CM)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code tax_authorities.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, UUID_DGI_CM)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'tax_authorities.not_found',
        }),
      });
    });

    it('404 message mentionne "identifiant" (lookup par id)', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, UUID_DGI_CM)).rejects.toMatchObject({
        response: expect.objectContaining({
          detail: expect.stringContaining('identifiant'),
        }),
      });
    });

    it('propagation d’une erreur inattendue (panne DB)', async () => {
      h.repo.findById.mockRejectedValue(new Error('connection lost'));

      await expect(h.service.findById(ctx, UUID_DGI_CM)).rejects.toThrow(
        'connection lost',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('happy path : retourne le DTO mappé', async () => {
      h.repo.findByCode.mockResolvedValue(makeTaxAuthorityRow());

      const result = await h.service.findByCode(ctx, 'cm_dgi');

      expect(h.repo.findByCode).toHaveBeenCalledWith(ctx, 'cm_dgi');
      expect(result.code).toBe('cm_dgi');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(h.service.findByCode(ctx, 'xx_unknown')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 code tax_authorities.not_found', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(
        h.service.findByCode(ctx, 'xx_unknown'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'tax_authorities.not_found',
        }),
      });
    });

    it('404 message mentionne "code technique" (lookup par code)', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(
        h.service.findByCode(ctx, 'xx_unknown'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          detail: expect.stringContaining('code technique'),
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listByCountry
  // ──────────────────────────────────────────────────────────────────────

  describe('listByCountry', () => {
    it('happy path : tableau mappé', async () => {
      h.repo.listByCountry.mockResolvedValue([
        makeTaxAuthorityRow(),
        makeTaxAuthorityRow({
          id: UUID_DGI_GA,
          countryCode: 'CM',
          code: 'cm_douanes',
          kind: 'customs',
        }),
      ]);

      const result = await h.service.listByCountry(ctx, 'CM');

      expect(h.repo.listByCountry).toHaveBeenCalledWith(ctx, 'CM');
      expect(result).toHaveLength(2);
      expect(result[0].kind).toBe('tax');
      expect(result[1].kind).toBe('customs');
    });

    it('vide → [] (pas de 404)', async () => {
      h.repo.listByCountry.mockResolvedValue([]);

      const result = await h.service.listByCountry(ctx, 'XX');

      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeTaxAuthorityRow(),
          makeTaxAuthorityRow({
            id: UUID_DGI_GA,
            countryCode: 'GA',
            code: 'ga_dgi',
          }),
        ],
        nextCursor: 'cursor-abc-base64url',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('cm_dgi');
      expect(result.items[1].code).toBe('ga_dgi');
      expect(result.nextCursor).toBe('cursor-abc-base64url');
    });

    it('items vide → { items: [], nextCursor: null } (pas de 404)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('nextCursor propagé tel quel (opaque base64url, pas décodé)', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeTaxAuthorityRow()],
        nextCursor: 'eyJjcmVhdGVkQXQiOiIyMDI2LTAxLTAxVDA4OjAwOjAwWiJ9',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.nextCursor).toBe(
        'eyJjcmVhdGVkQXQiOiIyMDI2LTAxLTAxVDA4OjAwOjAwWiJ9',
      );
    });

    it('filtres countryCode + kind + cursor + limit passés tels quels', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        countryCode: 'CM',
        kind: 'customs',
        cursor: 'abc',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        countryCode: 'CM',
        kind: 'customs',
        cursor: 'abc',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, input) au repo', async () => {
      const row = makeTaxAuthorityRow({
        id: UUID_DGI_GA,
        countryCode: 'GA',
        code: 'ga_dgi',
        name: 'Direction Générale des Impôts (Gabon)',
      });
      h.repo.create.mockResolvedValue(row);

      const input = {
        countryCode: 'GA',
        code: 'ga_dgi',
        name: 'Direction Générale des Impôts (Gabon)',
        kind: 'tax' as TaxAuthorityKind,
        logoUrl: null,
        websiteUrl: null,
      };

      const result = await h.service.create(ctx, input);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, input);
      expect(result.code).toBe('ga_dgi');
      expect(result.countryCode).toBe('GA');
    });

    it('propagation 409 (code existant — SQLSTATE 23505 mappé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Code déjà utilisé',
        status: 409,
        code: 'pg.unique_violation',
      });
      h.repo.create.mockRejectedValue(conflict);

      await expect(
        h.service.create(ctx, {
          countryCode: 'CM',
          code: 'cm_dgi',
          name: 'Doublon',
          kind: 'tax',
          logoUrl: null,
          websiteUrl: null,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propagation 400 (countryCode invalide — SQLSTATE 23503 mappé)', async () => {
      const badRequest = new Error('foreign key violation');
      (badRequest as unknown as { code: string }).code = '23503';
      h.repo.create.mockRejectedValue(badRequest);

      await expect(
        h.service.create(ctx, {
          countryCode: 'XX',
          code: 'xx_dgi',
          name: 'Test',
          kind: 'other',
          logoUrl: null,
          websiteUrl: null,
        }),
      ).rejects.toThrow('foreign key violation');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe (ctx, id, dto) au repo', async () => {
      const row = makeTaxAuthorityRow({
        name: 'DGI (Cameroun) — MAJ',
      });
      h.repo.update.mockResolvedValue(row);

      const result = await h.service.update(ctx, UUID_DGI_CM, {
        name: 'DGI (Cameroun) — MAJ',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, UUID_DGI_CM, {
        name: 'DGI (Cameroun) — MAJ',
      });
      expect(result.name).toBe('DGI (Cameroun) — MAJ');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, UUID_DGI_CM, { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code tax_authorities.not_found', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, UUID_DGI_CM, { name: 'Test' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'tax_authorities.not_found',
        }),
      });
    });

    it('body vide → passe {} au repo', async () => {
      h.repo.update.mockResolvedValue(makeTaxAuthorityRow());

      await h.service.update(ctx, UUID_DGI_CM, {});

      expect(h.repo.update).toHaveBeenCalledWith(ctx, UUID_DGI_CM, {});
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete retourne true → void', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(h.service.delete(ctx, UUID_DGI_CM)).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(ctx, UUID_DGI_CM);
    });

    it('404 si delete retourne false', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, UUID_DGI_CM)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code tax_authorities.not_found', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, UUID_DGI_CM)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'tax_authorities.not_found',
        }),
      });
    });

    it('propagation 409 (FK bloquante — administration référencée)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Administration référencée',
        status: 409,
        code: 'pg.foreign_key_violation',
      });
      h.repo.delete.mockRejectedValue(conflict);

      await expect(h.service.delete(ctx, UUID_DGI_CM)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — mapping exhaustif
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — mapping toResponse', () => {
    it('tous les champs de TaxAuthorityResponse sont peuplés', async () => {
      h.repo.findById.mockResolvedValue(makeTaxAuthorityRow());

      const result: TaxAuthorityResponse = await h.service.findById(
        ctx,
        UUID_DGI_CM,
      );

      // Vérifie TOUS les champs (8 au total) — un oubli dans le mapper
      // casserait ce test avant la prod.
      expect(result).toEqual({
        id: UUID_DGI_CM,
        countryCode: 'CM',
        code: 'cm_dgi',
        name: 'Direction Générale des Impôts (Cameroun)',
        kind: 'tax',
        logoUrl: 'https://cdn.guc.cm/dgi-cm.svg',
        websiteUrl: 'https://impots.cm',
        createdAt: '2026-01-01T08:00:00.000Z',
      });
    });

    it('`createdAt` : Date → string ISO 8601', async () => {
      h.repo.findById.mockResolvedValue(
        makeTaxAuthorityRow({
          createdAt: new Date('2026-06-15T14:30:45.123Z'),
        }),
      );

      const result = await h.service.findById(ctx, UUID_DGI_CM);

      expect(typeof result.createdAt).toBe('string');
      expect(result.createdAt).toBe('2026-06-15T14:30:45.123Z');
    });

    it('`logoUrl` / `websiteUrl` : null préservé', async () => {
      h.repo.findById.mockResolvedValue(
        makeTaxAuthorityRow({ logoUrl: null, websiteUrl: null }),
      );

      const result = await h.service.findById(ctx, UUID_DGI_CM);

      expect(result.logoUrl).toBeNull();
      expect(result.websiteUrl).toBeNull();
      // null !== '' — sémantique différente pour le frontend
      expect(result.logoUrl).not.toBe('');
      expect(result.websiteUrl).not.toBe('');
    });

    it('`kind` : 5 valeurs distinctes préservées', async () => {
      const kinds: TaxAuthorityKind[] = [
        'tax',
        'customs',
        'social_security',
        'treasury',
        'other',
      ];

      for (const kind of kinds) {
        h.repo.findById.mockResolvedValueOnce(makeTaxAuthorityRow({ kind }));
        const result = await h.service.findById(ctx, UUID_DGI_CM);
        expect(result.kind).toBe(kind);
      }
    });
  });
});
