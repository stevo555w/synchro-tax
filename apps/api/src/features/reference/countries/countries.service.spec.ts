/**
 * Rôle : Tests unitaires du `CountriesService`. Le `CountriesRepository`
 * est mocké via `vi.fn()` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT :
 *   - La délégation au repo (`findByCode`, `list`, `listEnabled`,
 *     `listCemac`, `create`, `update`, `delete`)
 *   - Le mapping `CountriesRow → CountryResponse`
 *   - Les exceptions typées (404 `countries.not_found`)
 *   - La propagation des erreurs PG (le service ne les catch PAS —
 *     c'est le filtre global qui les mappe)
 *
 *   Les scénarios de conflit DB (409, 400, 403) sont couverts par
 *   `countries.repository.spec.ts` (SQL émis) et par les tests
 *   d'intégration (filtre global) — pas dupliqués ici.
 *
 * ⚠️ **Services sans `requireOrgId`** — la table `countries` est
 *    plateforme-globale (pas d'`organizationId`). `ctx.organizationId`
 *    est `null` dans tous les tests, c'est normal.
 *
 * Stratégie :
 *   - Instanciation directe : `new CountriesService(mockRepo)`.
 *   - Un harness expose 7 méthodes mockées (les seules consommées par
 *     le service).
 *   - Chaque test vérifie (a) les args passés au repo, (b) le retour
 *     mappé, (c) les exceptions.
 *
 * Couverture exhaustive :
 *   - **findByCode** :
 *     - happy : retourne le DTO mappé
 *     - 404 si le repo retourne null
 *     - 404 code `countries.not_found` (vérification du code ProblemDetails)
 *   - **list** :
 *     - happy : `{ items, nextCursor }` mappé, nextCursor propagé
 *     - items vide → `{ items: [], nextCursor: null }` (pas de 404)
 *     - nextCursor propagé tel quel (pas d'encodage côté service)
 *   - **listEnabled** :
 *     - happy : tableau mappé
 *     - vide → `[]` (pas de 404)
 *   - **listCemac** :
 *     - happy : tableau mappé
 *     - vide → `[]`
 *   - **create** :
 *     - happy : passe `(ctx, input)` au repo, retourne le DTO mappé
 *     - propagation 409 (SQLSTATE 23505 mappé par le filtre — le
 *       service ne catch PAS, il laisse remonter)
 *     - propagation 400 (FK invalide)
 *   - **update** :
 *     - happy : passe `(ctx, code, dto)` au repo, retourne le DTO
 *     - 404 si le repo retourne null
 *     - body vide : passe `{}` au repo (le repo gère l'idempotence)
 *   - **delete** :
 *     - happy : `delete` retourne true → `void` (pas de throw)
 *     - 404 si `delete` retourne false
 *   - **mapping `toResponse`** :
 *     - Vérifie que TOUS les champs de `CountryResponse` sont peuplés
 *       (via un `toEqual` sur un objet complet)
 *     - `logoUrl: null` préservé
 *     - `isCemac/isOhada/isEnabled` : booléens préservés
 *
 * Dépend de :
 *   - `./countries.service.ts`
 *   - `./countries.repository.ts` (type `CountriesRow`)
 *   - `./countries.dto.ts` (type `CountryResponse`)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { CountryResponse } from './countries.dto';
import type { CountriesRow } from './countries.repository';
import { CountriesService } from './countries.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte tenant **plateforme** — `organizationId: null` (les routes
 * `/reference/*` ne sont PAS org-scoped). `userId` reste non-null car
 * requis par la policy RLS `countries_platform_admin_write` en écriture.
 */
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

/** Row `countries` factice — pays CEMAC complet. */
function makeCountryRow(overrides: Partial<CountriesRow> = {}): CountriesRow {
  return {
    code: 'CM',
    nameFr: 'Cameroun',
    nameEn: 'Cameroon',
    phonePrefix: '+237',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Douala',
    logoUrl: 'https://cdn.guc.cm/flags/cm.svg',
    isCemac: true,
    isOhada: true,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `CountriesRepository` entièrement mocké avec les 7
 * méthodes consommées par le service. Toute autre méthode du repo
 * (s'il en existe) est absente — un dev qui tenterait d'en utiliser
 * une autre aurait une erreur TS.
 */
interface Harness {
  repo: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listEnabled: ReturnType<typeof vi.fn>;
    listCemac: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: CountriesService;
}

function createHarness(): Harness {
  const repo = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listEnabled: vi.fn(),
    listCemac: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new CountriesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CountriesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('happy path : retourne le DTO mappé', async () => {
      h.repo.findByCode.mockResolvedValue(makeCountryRow());

      const result = await h.service.findByCode(ctx, 'CM');

      expect(h.repo.findByCode).toHaveBeenCalledTimes(1);
      expect(h.repo.findByCode).toHaveBeenCalledWith(ctx, 'CM');
      expect(result).toEqual({
        code: 'CM',
        nameFr: 'Cameroun',
        nameEn: 'Cameroon',
        phonePrefix: '+237',
        defaultCurrency: 'XAF',
        defaultLocale: 'fr',
        timezone: 'Africa/Douala',
        logoUrl: 'https://cdn.guc.cm/flags/cm.svg',
        isCemac: true,
        isOhada: true,
        isEnabled: true,
      });
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(h.service.findByCode(ctx, 'XX')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code countries.not_found', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(h.service.findByCode(ctx, 'XX')).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'countries.not_found',
        }),
      });
    });

    it('propagation d’une erreur inattendue du repo (panne DB)', async () => {
      h.repo.findByCode.mockRejectedValue(new Error('connection lost'));

      await expect(h.service.findByCode(ctx, 'CM')).rejects.toThrow(
        'connection lost',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeCountryRow(),
          makeCountryRow({ code: 'GA', nameFr: 'Gabon' }),
        ],
        nextCursor: 'GA',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('CM');
      expect(result.items[1].code).toBe('GA');
      expect(result.nextCursor).toBe('GA');
    });

    it('items vide → { items: [], nextCursor: null } (pas de 404)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('nextCursor propagé tel quel (pas d’encodage côté service)', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeCountryRow()],
        nextCursor: 'ZZ',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.nextCursor).toBe('ZZ');
    });

    it('filtres passés tels quels au repo', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        isCemac: true,
        isEnabled: true,
        q: 'camer',
        cursor: 'CM',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        isCemac: true,
        isEnabled: true,
        q: 'camer',
        cursor: 'CM',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listEnabled
  // ──────────────────────────────────────────────────────────────────────

  describe('listEnabled', () => {
    it('happy path : tableau mappé', async () => {
      h.repo.listEnabled.mockResolvedValue([
        makeCountryRow(),
        makeCountryRow({ code: 'GA', nameFr: 'Gabon' }),
      ]);

      const result = await h.service.listEnabled(ctx);

      expect(h.repo.listEnabled).toHaveBeenCalledWith(ctx);
      expect(result).toHaveLength(2);
      expect(result[0].isEnabled).toBe(true);
    });

    it('vide → [] (pas de 404)', async () => {
      h.repo.listEnabled.mockResolvedValue([]);

      const result = await h.service.listEnabled(ctx);

      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listCemac
  // ──────────────────────────────────────────────────────────────────────

  describe('listCemac', () => {
    it('happy path : tableau mappé', async () => {
      h.repo.listCemac.mockResolvedValue([makeCountryRow()]);

      const result = await h.service.listCemac(ctx);

      expect(h.repo.listCemac).toHaveBeenCalledWith(ctx);
      expect(result).toHaveLength(1);
      expect(result[0].isCemac).toBe(true);
    });

    it('vide → []', async () => {
      h.repo.listCemac.mockResolvedValue([]);

      const result = await h.service.listCemac(ctx);

      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, input) au repo, retourne le DTO', async () => {
      const row = makeCountryRow({
        code: 'GA',
        nameFr: 'Gabon',
        nameEn: 'Gabon',
        phonePrefix: '+241',
        timezone: 'Africa/Libreville',
        isEnabled: false,
      });
      h.repo.create.mockResolvedValue(row);

      const input = {
        code: 'GA',
        nameFr: 'Gabon',
        nameEn: 'Gabon',
        phonePrefix: '+241',
        defaultCurrency: 'XAF',
        defaultLocale: 'fr',
        timezone: 'Africa/Libreville',
        logoUrl: null,
        isCemac: true,
        isOhada: true,
        isEnabled: false,
      };

      const result = await h.service.create(ctx, input);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, input);
      expect(result.code).toBe('GA');
      expect(result.isEnabled).toBe(false);
    });

    it('propagation 409 (code existant — SQLSTATE 23505 mappé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Pays déjà existant',
        status: 409,
        code: 'pg.unique_violation',
      });
      h.repo.create.mockRejectedValue(conflict);

      await expect(
        h.service.create(ctx, {
          code: 'CM',
          nameFr: 'Cameroun',
          nameEn: 'Cameroon',
          phonePrefix: '+237',
          defaultCurrency: 'XAF',
          defaultLocale: 'fr',
          timezone: 'Africa/Douala',
          isCemac: true,
          isOhada: true,
          isEnabled: false,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propagation 400 (FK defaultCurrency invalide)', async () => {
      const badRequest = new Error('foreign key violation');
      (badRequest as unknown as { code: string }).code = '23503';
      h.repo.create.mockRejectedValue(badRequest);

      await expect(
        h.service.create(ctx, {
          code: 'XX',
          nameFr: 'Test',
          nameEn: 'Test',
          phonePrefix: '+999',
          defaultCurrency: 'ZZZ',
          defaultLocale: 'fr',
          timezone: 'UTC',
          isCemac: false,
          isOhada: false,
          isEnabled: false,
        }),
      ).rejects.toThrow('foreign key violation');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe (ctx, code, dto) au repo, retourne le DTO', async () => {
      const row = makeCountryRow({ nameFr: 'Cameroun (rép.)' });
      h.repo.update.mockResolvedValue(row);

      const result = await h.service.update(ctx, 'CM', {
        nameFr: 'Cameroun (rép.)',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'CM', {
        nameFr: 'Cameroun (rép.)',
      });
      expect(result.nameFr).toBe('Cameroun (rép.)');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'XX', { nameFr: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code countries.not_found', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'XX', { nameFr: 'Test' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'countries.not_found',
        }),
      });
    });

    it('body vide → passe {} au repo (le repo gère l’idempotence)', async () => {
      h.repo.update.mockResolvedValue(makeCountryRow());

      await h.service.update(ctx, 'CM', {});

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'CM', {});
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete retourne true → void (pas de throw)', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(h.service.delete(ctx, 'CM')).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(ctx, 'CM');
    });

    it('404 si delete retourne false', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, 'XX')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code countries.not_found', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, 'XX')).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'countries.not_found',
        }),
      });
    });

    it('propagation 409 (FK bloquante — pays référencé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Pays référencé',
        status: 409,
        code: 'pg.foreign_key_violation',
      });
      h.repo.delete.mockRejectedValue(conflict);

      await expect(h.service.delete(ctx, 'CM')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — mapping exhaustif
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — mapping toResponse', () => {
    it('tous les champs de CountryResponse sont peuplés', async () => {
      const row = makeCountryRow({
        logoUrl: 'https://cdn.guc.cm/flags/cm.svg',
      });
      h.repo.findByCode.mockResolvedValue(row);

      const result: CountryResponse = await h.service.findByCode(ctx, 'CM');

      // Vérifie TOUS les champs (11 au total) — un oubli dans le mapper
      // casserait ce test avant la prod.
      expect(result).toEqual({
        code: 'CM',
        nameFr: 'Cameroun',
        nameEn: 'Cameroon',
        phonePrefix: '+237',
        defaultCurrency: 'XAF',
        defaultLocale: 'fr',
        timezone: 'Africa/Douala',
        logoUrl: 'https://cdn.guc.cm/flags/cm.svg',
        isCemac: true,
        isOhada: true,
        isEnabled: true,
      });
    });

    it('logoUrl: null préservé (pas de valeur par défaut)', async () => {
      h.repo.findByCode.mockResolvedValue(makeCountryRow({ logoUrl: null }));

      const result = await h.service.findByCode(ctx, 'CM');

      expect(result.logoUrl).toBeNull();
    });

    it('booléens isCemac/isOhada/isEnabled préservés (pas de cast)', async () => {
      h.repo.findByCode.mockResolvedValue(
        makeCountryRow({
          isCemac: false,
          isOhada: true,
          isEnabled: false,
        }),
      );

      const result = await h.service.findByCode(ctx, 'CM');

      expect(result.isCemac).toBe(false);
      expect(result.isOhada).toBe(true);
      expect(result.isEnabled).toBe(false);
      // Vérification du type — pas de string 'true'/'false'
      expect(typeof result.isCemac).toBe('boolean');
    });
  });
});
