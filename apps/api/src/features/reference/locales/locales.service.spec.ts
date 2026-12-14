/**
 * Rôle : Tests unitaires du `LocalesService`. Le `LocalesRepository`
 * est mocké via `vi.fn()` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT :
 *   - La délégation au repo (`findByCode`, `list`, `listEnabled`,
 *     `create`, `update`, `delete`)
 *   - Le mapping `LocalesRow → LocaleResponse` (5 champs dont
 *     `logoUrl` nullable et `isRtl` boolean)
 *   - Les exceptions typées (404 `locales.not_found`)
 *   - La propagation des erreurs PG (le service ne les catch PAS)
 *
 * ⚠️ **`@Public()` — aucune vérification `userId`** :
 *    Contrairement aux autres services du module qui sont
 *    SessionGuard-only en lecture, `LocalesService` est appelé depuis
 *    des routes publiques (login, register). Les tests simulent
 *    `ctx.userId = null` (anonyme) pour prouver qu'aucun check n'est
 *    fait.
 *
 * ⚠️ **Services sans `requireOrgId`** — la table `locales` est
 *    plateforme-globale (pas d'`organizationId`). `ctx.organizationId`
 *    est `null` dans tous les tests, c'est normal.
 *
 * ⚠️ **`isEnabled` défaut `TRUE`** — comme `currencies`. Test dédié
 *    pour vérifier qu'une locale créée via le DTO Zod est bien
 *    activée.
 *
 * ⚠️ **`isRtl` défaut `FALSE`** — une nouvelle locale est LTR par
 *    défaut. Seul l'arabe (et éventuellement l'hébreu/persan) passe
 *    `isRtl: true` explicitement.
 *
 * Stratégie :
 *   - Instanciation directe : `new LocalesService(mockRepo)`.
 *   - Un harness expose 6 méthodes mockées (les seules consommées par
 *     le service).
 *   - Chaque test vérifie (a) les args passés au repo, (b) le retour
 *     mappé, (c) les exceptions.
 *
 * Couverture exhaustive :
 *   - **findByCode** :
 *     - happy : retourne le DTO mappé (LTR)
 *     - happy : retourne le DTO mappé (RTL — `ar`)
 *     - happy avec `ctx.userId = null` (route publique) → pas d'erreur
 *     - 404 si le repo retourne null
 *     - 404 code `locales.not_found`
 *   - **list** :
 *     - happy : `{ items, nextCursor }` mappé
 *     - items vide → `{ items: [], nextCursor: null }` (pas de 404)
 *     - filtres passés tels quels (isEnabled + isRtl)
 *   - **listEnabled** :
 *     - happy : tableau mappé
 *     - vide → `[]` (pas de 404)
 *     - `ctx.userId = null` → pas d'erreur
 *   - **create** :
 *     - happy : passe `(ctx, input)` au repo, retourne le DTO
 *     - `isEnabled: true` par défaut (via Zod, pas le service)
 *     - `isRtl: false` par défaut (via Zod, pas le service)
 *     - happy avec `isRtl: true` (arabe)
 *     - propagation 409 (code existant)
 *   - **update** :
 *     - happy : passe `(ctx, code, dto)` au repo
 *     - 404 si le repo retourne null
 *     - body vide : passe `{}` au repo
 *     - `isRtl` toggle : true → false (et false → true)
 *     - `logoUrl: null` explicite (clear) — préservé
 *   - **delete** :
 *     - happy : `delete` retourne true → `void`
 *     - 404 si `delete` retourne false
 *     - propagation 409 (FK bloquante — locale référencée)
 *   - **mapping `toResponse`** :
 *     - tous les champs peuplés
 *     - `logoUrl: null` préservé (pas de `''`)
 *     - `isRtl` booléen préservé (pas de string)
 *     - `logoUrl` URL HTTPS préservée
 *
 * Dépend de :
 *   - `./locales.service.ts`
 *   - `./locales.repository.ts` (type `LocalesRow`)
 *   - `./locales.dto.ts` (type `LocaleResponse`)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { LocaleResponse } from './locales.dto';
import type { LocalesRow } from './locales.repository';
import { LocalesService } from './locales.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte tenant **plateforme anonyme** — `userId: null` car cette
 * table est `@Public()` en lecture (login/register/liste des langues).
 * L'écriture passera par un contexte admin (test dédié si nécessaire).
 */
function makeAnonymousCtx(
  overrides: Partial<RequestContext> = {},
): RequestContext {
  return {
    userId: null,
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: null,
    sessionId: null,
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/**
 * Contexte tenant **plateforme admin** — utilisé pour les tests
 * d'écriture (`create`/`update`/`delete`) où `userId` est requis par
 * la policy RLS `locales_platform_admin_write`.
 */
function makeAdminCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return makeAnonymousCtx({
    userId: 'admin-platform-uuid',
    permissions: new Set(['platform.manage_users']),
    sessionId: 'session-uuid',
    ...overrides,
  });
}

/** Row `locales` factice — locale `fr` (LTR, avec drapeau). */
function makeLocaleRow(overrides: Partial<LocalesRow> = {}): LocalesRow {
  return {
    code: 'fr',
    name: 'Français',
    logoUrl: 'https://cdn.guc.cm/flags/fr.svg',
    isRtl: false,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `LocalesRepository` entièrement mocké avec les 6 méthodes
 * consommées par le service.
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
  service: LocalesService;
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
  const service = new LocalesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('LocalesService', () => {
  let h: Harness;

  beforeEach(() => {
    h = createHarness();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode — @Public()
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('happy path : retourne le DTO mappé (LTR)', async () => {
      h.repo.findByCode.mockResolvedValue(makeLocaleRow());

      const result = await h.service.findByCode(makeAnonymousCtx(), 'fr');

      expect(h.repo.findByCode).toHaveBeenCalledTimes(1);
      expect(h.repo.findByCode).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null }),
        'fr',
      );
      expect(result).toEqual({
        code: 'fr',
        name: 'Français',
        logoUrl: 'https://cdn.guc.cm/flags/fr.svg',
        isRtl: false,
        isEnabled: true,
      });
    });

    it('happy path : retourne le DTO mappé (RTL — ar)', async () => {
      h.repo.findByCode.mockResolvedValue(
        makeLocaleRow({
          code: 'ar',
          name: 'العربية',
          logoUrl: null,
          isRtl: true,
        }),
      );

      const result = await h.service.findByCode(makeAnonymousCtx(), 'ar');

      expect(result.code).toBe('ar');
      expect(result.isRtl).toBe(true);
      expect(result.logoUrl).toBeNull();
    });

    it('happy path avec ctx.userId = null (route publique) — pas d’erreur', async () => {
      h.repo.findByCode.mockResolvedValue(makeLocaleRow());

      // Ne doit pas throw malgré userId null — c'est une route @Public
      await expect(
        h.service.findByCode(makeAnonymousCtx({ userId: null }), 'fr'),
      ).resolves.toBeDefined();
    });

    it('404 si le repo retourne null', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(
        h.service.findByCode(makeAnonymousCtx(), 'xx'),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code locales.not_found', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      await expect(
        h.service.findByCode(makeAnonymousCtx(), 'xx'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'locales.not_found',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — @Public()
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeLocaleRow(),
          makeLocaleRow({
            code: 'en',
            name: 'English',
            logoUrl: 'https://cdn.guc.cm/flags/en.svg',
          }),
        ],
        nextCursor: 'en',
      });

      const result = await h.service.list(makeAnonymousCtx(), { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null }),
        { limit: 50 },
      );
      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('fr');
      expect(result.items[1].code).toBe('en');
      expect(result.nextCursor).toBe('en');
    });

    it('items vide → { items: [], nextCursor: null } (pas de 404)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(makeAnonymousCtx(), { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('filtres isEnabled + isRtl passés tels quels', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(makeAnonymousCtx(), {
        limit: 100,
        isEnabled: true,
        isRtl: true,
        cursor: 'ar',
      });

      expect(h.repo.list).toHaveBeenCalledWith(expect.anything(), {
        limit: 100,
        isEnabled: true,
        isRtl: true,
        cursor: 'ar',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listEnabled — @Public() (endpoint critique pour login/register)
  // ──────────────────────────────────────────────────────────────────────

  describe('listEnabled', () => {
    it('happy path : tableau mappé', async () => {
      h.repo.listEnabled.mockResolvedValue([
        makeLocaleRow(),
        makeLocaleRow({ code: 'en', name: 'English' }),
      ]);

      const result = await h.service.listEnabled(makeAnonymousCtx());

      expect(h.repo.listEnabled).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null }),
      );
      expect(result).toHaveLength(2);
      expect(result[0].isEnabled).toBe(true);
    });

    it('vide → [] (pas de 404)', async () => {
      h.repo.listEnabled.mockResolvedValue([]);

      const result = await h.service.listEnabled(makeAnonymousCtx());

      expect(result).toEqual([]);
    });

    it('ctx.userId = null → pas d’erreur (route publique critique)', async () => {
      h.repo.listEnabled.mockResolvedValue([makeLocaleRow()]);

      await expect(
        h.service.listEnabled(makeAnonymousCtx({ userId: null })),
      ).resolves.toBeDefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — admin plateforme
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('happy path : passe (ctx, input) au repo, retourne le DTO', async () => {
      const row = makeLocaleRow({
        code: 'swa',
        name: 'Kiswahili',
        logoUrl: null,
        isRtl: false,
        isEnabled: true,
      });
      h.repo.create.mockResolvedValue(row);

      const input = {
        code: 'swa',
        name: 'Kiswahili',
        logoUrl: null,
        isRtl: false,
        isEnabled: true,
      };

      const result = await h.service.create(makeAdminCtx(), input);

      expect(h.repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'admin-platform-uuid' }),
        input,
      );
      expect(result.code).toBe('swa');
      expect(result.isRtl).toBe(false);
      expect(result.isEnabled).toBe(true);
    });

    it('`isEnabled: true` par défaut (via Zod, pas le service)', async () => {
      h.repo.create.mockResolvedValue(
        makeLocaleRow({ code: 'de', name: 'Deutsch' }),
      );

      await h.service.create(makeAdminCtx(), {
        code: 'de',
        name: 'Deutsch',
        isRtl: false,
        isEnabled: true, // ← post-Zod default
      });

      const callArg = h.repo.create.mock.calls[0][1];
      expect(callArg.isEnabled).toBe(true);
    });

    it('`isRtl: false` par défaut (via Zod, pas le service)', async () => {
      h.repo.create.mockResolvedValue(
        makeLocaleRow({ code: 'it', name: 'Italiano' }),
      );

      await h.service.create(makeAdminCtx(), {
        code: 'it',
        name: 'Italiano',
        isRtl: false, // ← post-Zod default
        isEnabled: true,
      });

      const callArg = h.repo.create.mock.calls[0][1];
      expect(callArg.isRtl).toBe(false);
    });

    it('happy path avec isRtl: true (arabe)', async () => {
      h.repo.create.mockResolvedValue(
        makeLocaleRow({
          code: 'he',
          name: 'עברית',
          isRtl: true,
          logoUrl: null,
        }),
      );

      const result = await h.service.create(makeAdminCtx(), {
        code: 'he',
        name: 'עברית',
        isRtl: true,
        isEnabled: true,
      });

      expect(result.isRtl).toBe(true);
    });

    it('propagation 409 (code existant — SQLSTATE 23505 mappé)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Locale déjà existante',
        status: 409,
        code: 'pg.unique_violation',
      });
      h.repo.create.mockRejectedValue(conflict);

      await expect(
        h.service.create(makeAdminCtx(), {
          code: 'fr',
          name: 'Doublon',
          isRtl: false,
          isEnabled: true,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update — admin plateforme
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe (ctx, code, dto) au repo, retourne le DTO', async () => {
      const row = makeLocaleRow({ name: 'Français (France)' });
      h.repo.update.mockResolvedValue(row);

      const result = await h.service.update(makeAdminCtx(), 'fr', {
        name: 'Français (France)',
      });

      expect(h.repo.update).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'admin-platform-uuid' }),
        'fr',
        { name: 'Français (France)' },
      );
      expect(result.name).toBe('Français (France)');
    });

    it('404 si le repo retourne null', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(makeAdminCtx(), 'xx', { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code locales.not_found', async () => {
      h.repo.update.mockResolvedValue(null);

      await expect(
        h.service.update(makeAdminCtx(), 'xx', { name: 'Test' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'locales.not_found',
        }),
      });
    });

    it('body vide → passe {} au repo', async () => {
      h.repo.update.mockResolvedValue(makeLocaleRow());

      await h.service.update(makeAdminCtx(), 'fr', {});

      expect(h.repo.update).toHaveBeenCalledWith(expect.anything(), 'fr', {});
    });

    it('`isRtl` toggle : false → true (activation RTL)', async () => {
      h.repo.update.mockResolvedValue(makeLocaleRow({ isRtl: true }));

      const result = await h.service.update(makeAdminCtx(), 'ar', {
        isRtl: true,
      });

      expect(result.isRtl).toBe(true);
    });

    it('`isRtl` toggle : true → false (désactivation RTL)', async () => {
      h.repo.update.mockResolvedValue(makeLocaleRow({ isRtl: false }));

      const result = await h.service.update(makeAdminCtx(), 'ar', {
        isRtl: false,
      });

      expect(result.isRtl).toBe(false);
    });

    it('`logoUrl: null` explicite (clear) — préservé', async () => {
      h.repo.update.mockResolvedValue(makeLocaleRow({ logoUrl: null }));

      const result = await h.service.update(makeAdminCtx(), 'fr', {
        logoUrl: null,
      });

      expect(h.repo.update).toHaveBeenCalledWith(expect.anything(), 'fr', {
        logoUrl: null,
      });
      expect(result.logoUrl).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete — admin plateforme
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : delete retourne true → void', async () => {
      h.repo.delete.mockResolvedValue(true);

      await expect(
        h.service.delete(makeAdminCtx(), 'swa'),
      ).resolves.toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(expect.anything(), 'swa');
    });

    it('404 si delete retourne false', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(h.service.delete(makeAdminCtx(), 'xx')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code locales.not_found', async () => {
      h.repo.delete.mockResolvedValue(false);

      await expect(
        h.service.delete(makeAdminCtx(), 'xx'),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'locales.not_found',
        }),
      });
    });

    it('propagation 409 (FK bloquante — locale référencée par users/pays)', async () => {
      const conflict = new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Locale référencée',
        status: 409,
        code: 'pg.foreign_key_violation',
      });
      h.repo.delete.mockRejectedValue(conflict);

      await expect(h.service.delete(makeAdminCtx(), 'fr')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — mapping exhaustif
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — mapping toResponse', () => {
    it('tous les champs de LocaleResponse sont peuplés', async () => {
      h.repo.findByCode.mockResolvedValue(
        makeLocaleRow({
          code: 'ar',
          name: 'العربية',
          logoUrl: 'https://cdn.guc.cm/flags/ar.svg',
          isRtl: true,
          isEnabled: true,
        }),
      );

      const result: LocaleResponse = await h.service.findByCode(
        makeAnonymousCtx(),
        'ar',
      );

      // Vérifie TOUS les champs (5 au total) — un oubli dans le mapper
      // casserait ce test avant la prod.
      expect(result).toEqual({
        code: 'ar',
        name: 'العربية',
        logoUrl: 'https://cdn.guc.cm/flags/ar.svg',
        isRtl: true,
        isEnabled: true,
      });
    });

    it('`logoUrl: null` préservé (pas de conversion en string vide)', async () => {
      h.repo.findByCode.mockResolvedValue(makeLocaleRow({ logoUrl: null }));

      const result = await h.service.findByCode(makeAnonymousCtx(), 'fr');

      // null !== '' — le frontend distingue les deux (null = pas de
      // drapeau, '' = URL vide)
      expect(result.logoUrl).toBeNull();
      expect(result.logoUrl).not.toBe('');
    });

    it('`isRtl` booléen préservé (pas de string)', async () => {
      h.repo.findByCode.mockResolvedValueOnce(makeLocaleRow({ isRtl: true }));
      const rtl = await h.service.findByCode(makeAnonymousCtx(), 'ar');
      expect(rtl.isRtl).toBe(true);
      expect(typeof rtl.isRtl).toBe('boolean');

      h.repo.findByCode.mockResolvedValueOnce(makeLocaleRow({ isRtl: false }));
      const ltr = await h.service.findByCode(makeAnonymousCtx(), 'fr');
      expect(ltr.isRtl).toBe(false);
      expect(typeof ltr.isRtl).toBe('boolean');
    });

    it('`logoUrl` URL HTTPS préservée (pas de normalisation)', async () => {
      h.repo.findByCode.mockResolvedValue(
        makeLocaleRow({
          logoUrl: 'https://cdn.guc.cm/flags/fr.svg?v=2',
        }),
      );

      const result = await h.service.findByCode(makeAnonymousCtx(), 'fr');

      // URL préservée telle quelle (le service ne touche pas au logo)
      expect(result.logoUrl).toBe('https://cdn.guc.cm/flags/fr.svg?v=2');
    });
  });
});
