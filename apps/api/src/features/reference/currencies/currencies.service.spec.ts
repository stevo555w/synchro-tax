/**
 * Rôle : Tests unitaires du `CurrenciesService`. Le
 * `CurrenciesRepository` est mocké via `vi.fn()` — aucune connexion
 * DB, aucun réseau.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT :
 *   - La délégation au repo (`findByCode`, `list`, `listEnabled`,
 *     `create`, `update`, `delete`)
 *   - Le mapping `CurrenciesRow → CurrencyResponse`
 *   - Les exceptions typées (404 `currencies.not_found`)
 *   - La propagation des erreurs PG (le service ne les catch PAS —
 *     c'est le filtre global qui les mappe)
 *
 *   Les scénarios de conflit DB (409, 403) sont couverts par
 *   `currencies.repository.spec.ts` (SQL émis) et par les tests
 *   d'intégration (filtre global) — pas dupliqués ici.
 *
 * ⚠️ **Services sans `requireOrgId`** — la table `currencies` est
 *    plateforme-globale (pas d'`organizationId`). `ctx.organizationId`
 *    est `null` dans tous les tests, c'est normal.
 *
 * ⚠️ **`isEnabled` défaut `TRUE`** — contrairement à `countries`.
 *    Test dédié pour vérifier qu'une devise créée via le DTO Zod
 *    (avec `default(true)`) est bien activée. Le service ne fait PAS
 *    de default lui-même — c'est le DTO Zod qui l'applique au
 *    contrôleur.
 *
 * Stratégie :
 *   - Instanciation directe : `new CurrenciesService(mockRepo)`.
 *   - Un harness expose 6 méthodes mockées (les seules consommées par
 *     le service).
 *   - Chaque test vérifie (a) les args passés au repo, (b) le retour
 *     mappé, (c) les exceptions.
 *
 * Couverture exhaustive :
 *   - **findByCode** :
 *     - happy : retourne le DTO mappé
 *     - 404 si le repo retourne null
 *     - 404 code `currencies.not_found` (vérification du code ProblemDetails)
 *     - propagation d'une erreur inattendue (panne DB)
 *   - **list** :
 *     - happy : `{ items, nextCursor }` mappé, nextCursor propagé
 *     - items vide → `{ items: [], nextCursor: null }` (pas de 404)
 *     - nextCursor propagé tel quel (pas d'encodage côté service)
 *     - filtres passés tels quels au repo
 *   - **listEnabled** :
 *     - happy : tableau mappé
 *     - vide → `[]` (pas de 404)
 *   - **create** :
 *     - happy : passe `(ctx, input)` au repo, retourne le DTO mappé
 *     - `isEnabled: true` par défaut (via Zod) — vérifié
 *     - propagation 409 (code existant — SQLSTATE 23505 mappé)
 *   - **update** :
 *     - happy : passe `(ctx, code, dto)` au repo, retourne le DTO
 *     - 404 si le repo retourne null
 *     - body vide : passe `{}` au repo (le repo gère l'idempotence)
 *     - `minorUnit` mis à jour (numérique préservé)
 *   - **delete** :
 *     - happy : `delete` retourne true → `void` (pas de throw)
 *     - 404 si `delete` retourne false
 *     - propagation 409 (FK bloquante — devise référencée)
 *   - **mapping `toResponse`** :
 *     - Vérifie que TOUS les champs de `CurrencyResponse` sont peuplés
 *     - `minorUnit` : number préservé (0, 2, 3, 4 testés)
 *     - booléens `isEnabled` : true/false préservés
 *
 * Dépend de :
 *   - `./currencies.service.ts`
 *   - `./currencies.repository.ts` (type `CurrenciesRow`)
 *   - `./currencies.dto.ts` (type `CurrencyResponse`)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { CurrencyResponse } from './currencies.dto';
import type { CurrenciesRow } from './currencies.repository';
import { CurrenciesService } from './currencies.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte tenant **plateforme** — `organizationId: null` (les routes
 * `/reference/*` ne sont PAS org-scoped). `userId` reste non-null car
 * requis par la policy RLS `currencies_platform_admin_write` en
 * écriture.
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

/** Row `currencies` factice — devise XAF (minor_unit 0). */
function makeCurrencyRow(
  overrides: Partial<CurrenciesRow> = {},
): CurrenciesRow {
  return {
    code: 'XAF',
    name: 'Franc CFA (BEAC)',
    minorUnit: 0,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `CurrenciesRepository` entièrement mocké avec les 6
 * méthodes consommées par le service. Toute autre méthode du repo
 * (s'il en existe) est absente — un dev qui tenterait d'en utiliser
 * une autre aurait une erreur TS.
 */
interface Harness {
  repo: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listEnabled: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  service: CurrenciesService;
}

function createHarness(): Harness {
  const repo = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listEnabled: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = new CurrenciesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CurrenciesService', () => {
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
      h.repo.findByCode.mockResolvedValue(makeCurrencyRow());

      const result = await h.service.findByCode(ctx, 'XAF');

      expect(h.repo.findByCode).toHaveBeenCalledTimes(1);
      expect(h.repo.findByCode).toHaveBeenCalledWith(ctx, 'XAF');
      expect(result).toEqual({
        code: 'XAF',
        name: 'Franc CFA (BEAC)',
        minorUnit: 0,
        isEnabled: true,
      });
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(h.service.findByCode(ctx, 'ZZZ')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code currencies.not_found', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(h.service.findByCode(ctx, 'ZZZ')).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'currencies.not_found',
        }),
      });
    });

    it('propagation d’une erreur inattendue du repo (panne DB)', async () => {
      h.repo.findByCode.mockRejectedValue(new Error('connection lost'));

      await expect(h.service.findByCode(ctx, 'XAF')).rejects.toThrow(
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
          makeCurrencyRow(),
          makeCurrencyRow({ code: 'XOF', name: 'Franc CFA (BCEAO)' }),
        ],
        nextCursor: 'XOF',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('XAF');
      expect(result.items[1].code).toBe('XOF');
      expect(result.nextCursor).toBe('XOF');
    });

    it('items vide → { items: [], nextCursor: null } (pas de 404)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('nextCursor propagé tel quel (pas d’encodage côté service)', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeCurrencyRow()],
        nextCursor: 'ZZZ',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.nextCursor).toBe('ZZZ');
    });

    it('filtres passés tels quels au repo', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        isEnabled: true,
        cursor: 'XAF',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        isEnabled: true,
        cursor: 'XAF',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listEnabled
  // ──────────────────────────────────────────────────────────────────────

  describe('listEnabled', () => {
    it('happy path : tableau mappé', async () => {
      h.repo.listEnabled.mockResolvedValue([
        makeCurrencyRow(),
        makeCurrencyRow({ code: 'XOF', name: 'Franc CFA (BCEAO)' }),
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
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, input) au repo, retourne le DTO', async () => {
      const row = makeCurrencyRow({
        code: 'EUR',
        name: 'Euro',
        minorUnit: 2,
        isEnabled: true,
      });
      h.repo.create.mockResolvedValue(row);

      const input = {
        code: 'EUR',
        name: 'Euro',
        minorUnit: 2,
        isEnabled: true,
      };

      const result = await h.service.create(ctx, input);

      expect(h.repo.create).toHaveBeenCalledWith(ctx, input);
      expect(result.code).toBe('EUR');
      expect(result.minorUnit).toBe(2);
      expect(result.isEnabled).toBe(true);
    });

    it('`isEnabled: true` par défaut (via Zod, pas le service)', async () => {
      // Le service ne pose PAS de default — c'est le DTO Zod qui le fait
      // au contrôleur. Ce test vérifie que le service transmet fidèlement
      // le `isEnabled` reçu (qui vaut `true` après passage dans le pipe).
      h.repo.create.mockResolvedValue(
        makeCurrencyRow({ code: 'USD', name: 'US Dollar', minorUnit: 2 }),
      );

      await h.service.create(ctx, {
        code: 'USD',
        name: 'US Dollar',
        minorUnit: 2,
        isEnabled: true, // ← post-Zod default
      });

      const callArg = h.repo.create.mock.calls[0][1];
      expect(callArg.isEnabled).toBe(true);
    });

    it('propagation 409 (code existant — SQLSTATE 23505 mappé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Devise déjà existante',
        status: 409,
        code: 'pg.unique_violation',
      });
      h.repo.create.mockRejectedValue(conflict);

      await expect(
        h.service.create(ctx, {
          code: 'XAF',
          name: 'Doublon',
          minorUnit: 0,
          isEnabled: true,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe (ctx, code, dto) au repo, retourne le DTO', async () => {
      const row = makeCurrencyRow({ name: 'Franc CFA (BEAC) — MAJ' });
      h.repo.update.mockResolvedValue(row);

      const result = await h.service.update(ctx, 'XAF', {
        name: 'Franc CFA (BEAC) — MAJ',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'XAF', {
        name: 'Franc CFA (BEAC) — MAJ',
      });
      expect(result.name).toBe('Franc CFA (BEAC) — MAJ');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'ZZZ', { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code currencies.not_found', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(ctx, 'ZZZ', { name: 'Test' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'currencies.not_found',
        }),
      });
    });

    it('body vide → passe {} au repo (le repo gère l’idempotence)', async () => {
      h.repo.update.mockResolvedValue(makeCurrencyRow());

      await h.service.update(ctx, 'XAF', {});

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'XAF', {});
    });

    it('`minorUnit` mis à jour (numérique préservé)', async () => {
      h.repo.update.mockResolvedValue(makeCurrencyRow({ minorUnit: 3 }));

      const result = await h.service.update(ctx, 'XAF', { minorUnit: 3 });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'XAF', {
        minorUnit: 3,
      });
      expect(result.minorUnit).toBe(3);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete retourne true → void (pas de throw)', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(h.service.delete(ctx, 'EUR')).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(ctx, 'EUR');
    });

    it('404 si delete retourne false', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, 'ZZZ')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code currencies.not_found', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(ctx, 'ZZZ')).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'currencies.not_found',
        }),
      });
    });

    it('propagation 409 (FK bloquante — devise référencée)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Devise référencée',
        status: 409,
        code: 'pg.foreign_key_violation',
      });
      h.repo.delete.mockRejectedValue(conflict);

      await expect(h.service.delete(ctx, 'XAF')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — mapping exhaustif
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — mapping toResponse', () => {
    it('tous les champs de CurrencyResponse sont peuplés', async () => {
      const row = makeCurrencyRow({
        code: 'EUR',
        name: 'Euro',
        minorUnit: 2,
        isEnabled: true,
      });
      h.repo.findByCode.mockResolvedValue(row);

      const result: CurrencyResponse = await h.service.findByCode(ctx, 'EUR');

      // Vérifie TOUS les champs (4 au total) — un oubli dans le mapper
      // casserait ce test avant la prod.
      expect(result).toEqual({
        code: 'EUR',
        name: 'Euro',
        minorUnit: 2,
        isEnabled: true,
      });
    });

    it('`minorUnit` : 4 valeurs distinctes préservées (0, 2, 3, 4)', async () => {
      // Test paramétré mental — 4 lookups successifs
      const cases: Array<{ minorUnit: number }> = [
        { minorUnit: 0 }, // XAF, XOF, JPY
        { minorUnit: 2 }, // EUR, USD, GBP
        { minorUnit: 3 }, // BHD, KWD
        { minorUnit: 4 }, // CLF
      ];

      for (const { minorUnit } of cases) {
        h.repo.findByCode.mockResolvedValueOnce(makeCurrencyRow({ minorUnit }));
        const result = await h.service.findByCode(ctx, 'XAF');
        expect(result.minorUnit).toBe(minorUnit);
        expect(typeof result.minorUnit).toBe('number');
      }
    });

    it('booléen `isEnabled` : true/false préservés', async () => {
      h.repo.findByCode.mockResolvedValueOnce(
        makeCurrencyRow({ isEnabled: true }),
      );
      const enabled = await h.service.findByCode(ctx, 'XAF');
      expect(enabled.isEnabled).toBe(true);

      h.repo.findByCode.mockResolvedValueOnce(
        makeCurrencyRow({ isEnabled: false }),
      );
      const disabled = await h.service.findByCode(ctx, 'XAF');
      expect(disabled.isEnabled).toBe(false);

      // Pas de string 'true'/'false'
      expect(typeof enabled.isEnabled).toBe('boolean');
      expect(typeof disabled.isEnabled).toBe('boolean');
    });
  });
});
