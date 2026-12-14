/**
 * Rôle : Tests unitaires du `CountriesController`.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT :
 *   - La délégation au service (7 méthodes)
 *   - La propagation des exceptions typées (404, 409, 400, 403)
 *   - Le contrat `@UseGuards(PlatformRoleGuard)` sur les écritures
 *
 *   Les guards (`SessionGuard`, `PlatformRoleGuard`) et les pipes
 *   (`ZodValidationPipe`) sont couverts par leurs propres specs.
 *
 * ⚠️ **`@Public()` non testé en unitaire** — cette métadonnée est lue
 *    par `SessionGuard` au runtime HTTP. En unit test (`new
 *    CountriesController(mockSvc)`), aucun guard ne s'exécute — le
 *    test vérifie uniquement le comportement du handler.
 *
 * ⚠️ **`@UseGuards(PlatformRoleGuard)` testé via metadata** — on
 *    utilise `Reflect.getMetadata(GUARDS_METADATA, ...)` pour prouver
 *    que les méthodes d'écriture sont bien protégées. Anti-régression
 *    contre un refactor qui retirerait le decorator par mégarde.
 *
 * Couverture exhaustive :
 *   - **list** : pass-through + propagation 400
 *   - **listEnabled** : pass-through (retour tableau vide OK)
 *   - **listCemac** : pass-through
 *   - **findByCode** : pass-through + propagation 404
 *   - **create** : pass-through + propagation 409/400/403 + guard metadata
 *   - **update** : pass-through + propagation 404 + guard metadata
 *   - **delete** : pass-through → void + propagation 404/409 + guard metadata
 *   - **périmètre strict** : harness n'expose PAS de méthode non consommée
 *
 * Dépend de :
 *   - `./countries.controller.ts`
 *   - `./countries.service.ts` (type)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import type { CountryResponse } from './countries.dto';
import { CountriesController } from './countries.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant plateforme (`organizationId = null`). */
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

/** Réponse d'un pays (fixture). */
function makeCountryResponse(
  overrides: Partial<CountryResponse> = {},
): CountryResponse {
  return {
    code: 'CM',
    nameFr: 'Cameroun',
    nameEn: 'Cameroon',
    phonePrefix: '+237',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Douala',
    logoUrl: null,
    isCemac: true,
    isOhada: true,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `CountriesService` entièrement mocké avec les 7 méthodes
 * consommées par le contrôleur.
 */
interface Harness {
  svc: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listEnabled: ReturnType<typeof vi.fn>;
    listCemac: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  controller: CountriesController;
}

function createHarness(): Harness {
  const svc = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listEnabled: vi.fn(),
    listCemac: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new CountriesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CountriesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('pass-through : appelle svc.list(ctx, query)', async () => {
      const expected = {
        items: [makeCountryResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });

    it('propage BadRequestException (query invalide)', async () => {
      h.svc.list.mockRejectedValue(new BadRequestException('Query invalide'));

      await expect(h.controller.list(ctx, {} as never)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /enabled — listEnabled
  // ──────────────────────────────────────────────────────────────────────

  describe('listEnabled', () => {
    it('pass-through : retourne le tableau du service', async () => {
      const expected = [makeCountryResponse()];
      h.svc.listEnabled.mockResolvedValue(expected);

      const result = await h.controller.listEnabled(ctx);

      expect(h.svc.listEnabled).toHaveBeenCalledWith(ctx);
      expect(result).toBe(expected);
    });

    it('tableau vide OK (config error côté admin, pas 404)', async () => {
      h.svc.listEnabled.mockResolvedValue([]);

      const result = await h.controller.listEnabled(ctx);

      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /cemac — listCemac
  // ──────────────────────────────────────────────────────────────────────

  describe('listCemac', () => {
    it('pass-through : retourne le tableau CEMAC', async () => {
      const expected = [makeCountryResponse({ isCemac: true })];
      h.svc.listCemac.mockResolvedValue(expected);

      const result = await h.controller.listCemac(ctx);

      expect(h.svc.listCemac).toHaveBeenCalledWith(ctx);
      expect(result).toBe(expected);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:code — findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('pass-through : appelle svc.findByCode(ctx, code)', async () => {
      const expected = makeCountryResponse();
      h.svc.findByCode.mockResolvedValue(expected);

      const result = await h.controller.findByCode(ctx, 'CM');

      expect(h.svc.findByCode).toHaveBeenCalledWith(ctx, 'CM');
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.findByCode.mockRejectedValue(
        new NotFoundException('Pays introuvable'),
      );

      await expect(h.controller.findByCode(ctx, 'XX')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('pass-through : appelle svc.create(ctx, body)', async () => {
      const expected = makeCountryResponse();
      h.svc.create.mockResolvedValue(expected);

      const body = {
        code: 'GA',
        nameFr: 'Gabon',
        nameEn: 'Gabon',
        phonePrefix: '+241',
        defaultCurrency: 'XAF',
        defaultLocale: 'fr',
        timezone: 'Africa/Libreville',
        isCemac: false,
        isOhada: false,
        isEnabled: false,
      };

      const result = await h.controller.create(ctx, body);

      expect(h.svc.create).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage ConflictException (code existant)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException('Code déjà existant'),
      );

      await expect(
        h.controller.create(ctx, {
          code: 'CM',
          nameFr: 'Doublon',
          nameEn: 'Doublon',
          phonePrefix: '+237',
          defaultCurrency: 'XAF',
          defaultLocale: 'fr',
          timezone: 'Africa/Douala',
          isCemac: false,
          isOhada: false,
          isEnabled: false,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage ForbiddenException (rôle plateforme absent)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('Rôle plateforme requis'),
      );

      await expect(h.controller.create(ctx, {} as never)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        CountriesController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:code — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('pass-through : appelle svc.update(ctx, code, body)', async () => {
      const expected = makeCountryResponse({ nameFr: 'Cameroun (rép.)' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, 'CM', {
        nameFr: 'Cameroun (rép.)',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, 'CM', {
        nameFr: 'Cameroun (rép.)',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.update.mockRejectedValue(new NotFoundException('Pays introuvable'));

      await expect(
        h.controller.update(ctx, 'XX', { nameFr: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        CountriesController.prototype.update,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:code — delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('pass-through : appelle svc.delete(ctx, code) → void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, 'GA');

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, 'GA');
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.delete.mockRejectedValue(new NotFoundException('Pays introuvable'));

      await expect(h.controller.delete(ctx, 'XX')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (pays référencé)', async () => {
      h.svc.delete.mockRejectedValue(new ConflictException('Pays référencé'));

      await expect(h.controller.delete(ctx, 'CM')).rejects.toThrow(
        ConflictException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        CountriesController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it('harness n’expose PAS de méthode findById (n’existe pas sur le service)', () => {
      expect((h.svc as Record<string, unknown>).findById).toBeUndefined();
    });

    it('harness n’expose PAS de méthode softClose', () => {
      expect((h.svc as Record<string, unknown>).softClose).toBeUndefined();
    });
  });
});
