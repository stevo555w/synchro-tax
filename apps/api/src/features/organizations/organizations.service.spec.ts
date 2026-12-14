/**
 * Rôle : Tests unitaires de `OrganizationsService` — **service canonique
 * unique** de `organizations` + `v_public_organizations` +
 * `v_public_catalog_items`. Le `OrganizationsRepository` est mocké via
 * `vi.fn()` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Périmètre consolidé — spec unique** — couvre les 15 méthodes
 *    publiques du service (fusion de 3 anciens services marketplace) :
 *
 *    **ADMIN — LECTURE (4 méthodes)** :
 *    - `findById(ctx, id)` — RLS normale, org-scoped.
 *    - `findByIdSystem(ctx, id)` — bypass RLS (interne use-cases).
 *    - `findBySlug(ctx, slug)` — auth (login/register).
 *    - `list(ctx, query)` — admin + plateforme (méthode unifiée).
 *
 *    **ADMIN — ÉCRITURE (3 méthodes)** :
 *    - `update(ctx, id, dto)` — profil fiscal.
 *    - `updateBranding(ctx, id, dto)` — branding + fail-fast slug null.
 *    - `softClose(ctx, id, dto)` — soft-delete terminal.
 *
 *    **PUBLICATION MARKETPLACE (2 méthodes)** :
 *    - `publishMarketplace(ctx, dto)` — 2 calls repo ordonnés.
 *    - `unpublishMarketplace(ctx, _dto)` — 1 call repo.
 *
 *    **MARKETPLACE PUBLIQUE (3 méthodes)** :
 *    - `listPublic(ctx, query)` — projection summary.
 *    - `findPublicBySlug(ctx, slug, query)` — details + catalogue optionnel.
 *    - `findPublicBySlugForLookup(ctx, slug)` — lookup ultra-léger.
 *
 *    **MODÉRATION PLATEFORME (2 méthodes)** :
 *    - `updateFeature(ctx, id, dto)` — curation (isFeatured + sortOrder).
 *    - `forceUnpublish(ctx, id, dto)` — retrait forcé avec motif.
 *
 * ⚠️ **Stratégie harness** — 13 mocks indépendants (un par méthode
 *    repo consommée) :
 *
 *    | Mock repo | Consommé par |
 *    |---|---|
 *    | `findById` | `findById`, `updateBranding` (fail-fast), `updateFeature`, `forceUnpublish` |
 *    | `findByIdSystem` | `findByIdSystem` |
 *    | `findBySlug` | `findBySlug` |
 *    | `list` | `list` |
 *    | `update` | `update` |
 *    | `updateBranding` | `updateBranding`, `publishMarketplace` |
 *    | `setMarketplacePublished` | `publishMarketplace`, `unpublishMarketplace`, `forceUnpublish` |
 *    | `softClose` | `softClose` |
 *    | `updateFeature` | `updateFeature` |
 *    | `listPublic` | `listPublic` |
 *    | `findPublicBySlug` | `findPublicBySlug` |
 *    | `findPublicBySlugForLookup` | `findPublicBySlugForLookup` |
 *    | `listCatalogItemsForOrg` | `findPublicBySlug` (si includeCatalogItems) |
 *
 * ⚠️ **Tests structurés par méthode** — chaque méthode publique a son
 *    propre bloc `describe(...)` avec tests : garde-fous, happy path,
 *    404, cas d'erreur, vérification des arguments passés au repo
 *    (`toHaveBeenCalledWith`), ordre d'appel (`mock.invocationCallOrder`
 *    ou vérification séquentielle), et retour mappé.
 *
 * ⚠️ **Pas d'intégration DB** — les erreurs PG (23505, 23503, 23514)
 *    ne sont PAS testées ici. Elles remontent au service (via le repo
 *    throw) et sont mappées par le filtre global. Couverture d'intégration
 *    dans les tests e2e.
 *
 * ⚠️ **Couverture exhaustive — ~60 tests** :
 *
 *    | Section | Tests | Méthodes couvertes |
 *    |---|---|---|
 *    | ADMIN — LECTURE | 14 | findById (3), findByIdSystem (2), findBySlug (3), list (6) |
 *    | ADMIN — ÉCRITURE | 16 | update (4), updateBranding (7), softClose (5) |
 *    | PUBLICATION | 11 | publishMarketplace (6), unpublishMarketplace (5) |
 *    | PUBLIC MARKETPLACE | 12 | listPublic (4), findPublicBySlug (6), findPublicBySlugForLookup (2) |
 *    | MODÉRATION PLATEFORME | 10 | updateFeature (4), forceUnpublish (6) |
 *    | **Total** | **~60 tests** | 15 méthodes |
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/organizations/organizations.service.ts`
 *   - `apps/api/src/features/organizations/organizations/organizations.repository.ts`
 *     (`OrganizationsRow`, `PublicOrganizationRow`,
 *     `PublicOrganizationDetailsRow`, `PublicOrganizationLookupRow`,
 *     `PublicCatalogItemForOrgRow`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`)
 *   - `vitest` (`describe`, `it`, `expect`, `vi`, `beforeEach`)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0013_cemac_multicountry`
 *   - `0024_organization_marketplace`
 */

import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../database/tenant-context';
import { OrganizationsService } from './organizations.service';
import type {
  OrganizationsRow,
  PublicCatalogItemForOrgRow,
  PublicOrganizationDetailsRow,
  PublicOrganizationLookupRow,
  PublicOrganizationRow,
} from './organizations.repository';
import { ThemeDto } from './organizations.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS — contextes, rows, harness
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = 'org-uuid';
const USER_ID = 'admin-uuid';
const ITEM_ID = 'item-uuid';

/**
 * Construit un `RequestContext` complet (org-scoped) pour les tests.
 * `organizationId` par défaut non null — les tests de `requireOrgId`
 * passent `{ organizationId: null }`.
 */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationIds: [ORG_ID],
    organizationId: ORG_ID,
    permissions: new Set(['organization.read', 'organization.update']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Contexte tenant minimal (public / system). */
function makeTenantCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

/**
 * Row `organizations` par défaut — surchargée par test. Tous les
 * champs fournis pour garantir un `toResponse` complet.
 */
function makeOrgRow(
  overrides: Partial<OrganizationsRow> = {},
): OrganizationsRow {
  return {
    id: ORG_ID,
    kind: 'legal_entity',
    legalName: 'Acme SARL',
    tradeName: null,
    sector: null,
    countryCode: 'CM',
    region: null,
    city: null,
    address: null,
    baseCurrency: 'XAF',
    verificationStatus: 'to_complete',
    verifiedAt: null,
    requireDeclarationReview: false,
    createdBy: USER_ID,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-15T00:00:00Z'),
    closedAt: null,
    closedBy: null,
    closedReason: null,
    taxAuthorityId: null,
    taxCentreId: null,
    fiscalYearStartMonth: 1,
    accountPlanId: null,
    rowVersion: 3,
    slug: null,
    logoUrl: null,
    coverUrl: null,
    websiteUrl: null,
    contactEmail: null,
    contactPhone: null,
    shortDescription: null,
    longDescription: null,
    loginHeroText: null,
    loginBackgroundUrl: null,
    theme: {},
    isMarketplacePublic: false,
    isFeatured: false,
    sortOrder: 0,
    marketplacePublishedAt: null,
    ...overrides,
  };
}

/** Row `v_public_organizations` — projection liste publique. */
function makePublicListRow(
  overrides: Partial<PublicOrganizationRow> = {},
): PublicOrganizationRow {
  return {
    id: ORG_ID,
    slug: 'acme-cm',
    displayName: 'Acme Distribution',
    logoUrl: 'https://cdn.guc.cm/logos/acme.png',
    coverUrl: 'https://cdn.guc.cm/covers/acme.jpg',
    shortDescription: 'Leader agroalimentaire au Cameroun',
    countryCode: 'CM',
    region: 'Centre',
    city: 'Yaoundé',
    isFeatured: false,
    sortOrder: 100,
    ...overrides,
  };
}

/** Row `v_public_organizations` — projection détails publique. */
function makePublicDetailsRow(
  overrides: Partial<PublicOrganizationDetailsRow> = {},
): PublicOrganizationDetailsRow {
  return {
    ...makePublicListRow(),
    longDescription: 'Description longue markdown',
    websiteUrl: 'https://www.acme.cm',
    contactEmail: 'contact@acme.cm',
    contactPhone: '+237655000000',
    theme: { primaryColor: '#2563eb' },
    loginHeroText: 'Bienvenue chez Acme',
    loginBackgroundUrl: 'https://cdn.guc.cm/bg/acme.jpg',
    marketplacePublishedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

/** Row `v_public_organizations` — projection lookup. */
function makePublicLookupRow(
  overrides: Partial<PublicOrganizationLookupRow> = {},
): PublicOrganizationLookupRow {
  return {
    id: ORG_ID,
    slug: 'acme-cm',
    displayName: 'Acme Distribution',
    logoUrl: 'https://cdn.guc.cm/logos/acme.png',
    coverUrl: 'https://cdn.guc.cm/covers/acme.jpg',
    legalName: 'Acme SARL',
    tradeName: 'Acme Distribution',
    sector: 'commerce',
    city: 'Douala',
    countryNameFr: 'Cameroun',
    countryNameEn: 'Cameroon',
    theme: { primaryColor: '#2563eb' },
    loginHeroText: 'Bienvenue chez Acme',
    loginBackgroundUrl: 'https://cdn.guc.cm/bg/acme.jpg',
    countryCode: 'CM',
    ...overrides,
  };
}

/** Row `v_public_catalog_items` — projection fiche org. */
function makeCatalogRow(
  overrides: Partial<PublicCatalogItemForOrgRow> = {},
): PublicCatalogItemForOrgRow {
  return {
    id: ITEM_ID,
    slug: 'tshirt-noir-m',
    name: 'T-shirt coton noir (M)',
    kind: 'product',
    unit: 'pièce',
    unitPrice: '12500.0000',
    currency: 'XAF',
    primaryImageUrl: 'https://cdn.guc.cm/items/tshirt.jpg',
    categoryCode: 'vetements',
    productTypeCode: 'tshirt',
    tags: ['coton', 'homme'],
    isFeatured: false,
    ...overrides,
  };
}

/**
 * Harness : repo mocké avec **13 méthodes** consommées par le service.
 * Chaque méthode est un `vi.fn()` indépendant — les tests configurent
 * le retour attendu avant l'appel.
 */
interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    findByIdSystem: ReturnType<typeof vi.fn>;
    findBySlug: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    updateBranding: ReturnType<typeof vi.fn>;
    setMarketplacePublished: ReturnType<typeof vi.fn>;
    softClose: ReturnType<typeof vi.fn>;
    updateFeature: ReturnType<typeof vi.fn>;
    listPublic: ReturnType<typeof vi.fn>;
    findPublicBySlug: ReturnType<typeof vi.fn>;
    findPublicBySlugForLookup: ReturnType<typeof vi.fn>;
    listCatalogItemsForOrg: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      findById: vi.fn(),
      findByIdSystem: vi.fn(),
      findBySlug: vi.fn(),
      list: vi.fn(),
      update: vi.fn(),
      updateBranding: vi.fn(),
      setMarketplacePublished: vi.fn(),
      softClose: vi.fn(),
      updateFeature: vi.fn(),
      listPublic: vi.fn(),
      findPublicBySlug: vi.fn(),
      findPublicBySlugForLookup: vi.fn(),
      listCatalogItemsForOrg: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationsService', () => {
  let h: Harness;
  let service: OrganizationsService;

  beforeEach(() => {
    h = createHarness();
    service = new OrganizationsService(h.repo as never, {} as never);
  });

  it('accepts JPG uploads reported as image/jpg and stores them as canonical JPEG', async () => {
    const storage = {
      upload: vi.fn().mockResolvedValue(undefined),
      publicUrl: vi.fn().mockReturnValue('https://storage.example/image.jpg'),
    };
    const imageService = new OrganizationsService(
      h.repo as never,
      storage as never,
    );
    const buffer = Buffer.from([0xff, 0xd8, 0xff]);

    const result = await imageService.uploadOrganizationImage(
      makeCtx({ userId: '123e4567-e89b-42d3-a456-426614174000' }),
      {
        buffer,
        mimetype: 'image/jpg',
        originalname: 'organization.jpg',
        size: buffer.length,
      },
    );

    expect(result.mimeType).toBe('image/jpeg');
    expect(storage.upload).toHaveBeenCalledWith(
      expect.any(String),
      expect.anything(),
      expect.objectContaining({ contentType: 'image/jpeg' }),
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  describe('ADMIN — LECTURE', () => {
    // ──────────────────────────────────────────────────────────────────────
    // findById
    // ──────────────────────────────────────────────────────────────────────

    describe('findById', () => {
      it('requireOrgId : throws InternalServerErrorException si organizationId null', async () => {
        await expect(
          service.findById(makeCtx({ organizationId: null }), ORG_ID),
        ).rejects.toThrow(InternalServerErrorException);
        expect(h.repo.findById).not.toHaveBeenCalled();
      });

      it('happy path : retourne le DTO mappé avec dates ISO', async () => {
        h.repo.findById.mockResolvedValue(makeOrgRow());

        const result = await service.findById(makeCtx(), ORG_ID);

        expect(h.repo.findById).toHaveBeenCalledWith(
          expect.objectContaining({ organizationId: ORG_ID }),
          ORG_ID,
        );
        expect(result.id).toBe(ORG_ID);
        expect(result.legalName).toBe('Acme SARL');
        // Conversion Date → ISO string
        expect(result.createdAt).toBe('2026-01-01T00:00:00.000Z');
        expect(result.updatedAt).toBe('2026-01-15T00:00:00.000Z');
        // Nullables préservés
        expect(result.closedAt).toBeNull();
        expect(result.verifiedAt).toBeNull();
      });

      it('404 organizations.not_found si repo retourne null', async () => {
        h.repo.findById.mockResolvedValue(null);

        try {
          await service.findById(makeCtx(), 'ghost');
          expect.fail('should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(NotFoundException);
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'organizations.not_found',
            status: 404,
          });
        }
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findByIdSystem
    // ──────────────────────────────────────────────────────────────────────

    describe('findByIdSystem', () => {
      it('happy path : pas de requireOrgId (TenantContext accepté)', async () => {
        h.repo.findByIdSystem.mockResolvedValue(makeOrgRow());

        const result = await service.findByIdSystem(makeTenantCtx(), ORG_ID);

        expect(h.repo.findByIdSystem).toHaveBeenCalledWith(
          expect.objectContaining({ userId: null }),
          ORG_ID,
        );
        expect(result.id).toBe(ORG_ID);
      });

      it('404 organizations.not_found si org introuvable (bypass RLS)', async () => {
        h.repo.findByIdSystem.mockResolvedValue(null);

        try {
          await service.findByIdSystem(makeTenantCtx(), 'ghost');
          expect.fail('should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(NotFoundException);
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'organizations.not_found',
          });
        }
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findBySlug
    // ──────────────────────────────────────────────────────────────────────

    describe('findBySlug', () => {
      it('happy path : retourne le DTO admin complet', async () => {
        h.repo.findBySlug.mockResolvedValue(
          makeOrgRow({ slug: 'acme-cm', isMarketplacePublic: true }),
        );

        const result = await service.findBySlug(makeTenantCtx(), 'acme-cm');

        expect(h.repo.findBySlug).toHaveBeenCalledWith(
          expect.anything(),
          'acme-cm',
        );
        expect(result.slug).toBe('acme-cm');
        expect(result.isMarketplacePublic).toBe(true);
      });

      it('404 marketplace.organization_not_found si slug inconnu', async () => {
        h.repo.findBySlug.mockResolvedValue(null);

        try {
          await service.findBySlug(makeTenantCtx(), 'ghost');
          expect.fail('should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(NotFoundException);
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
      });

      it('pas de requireOrgId (TenantContext)', async () => {
        h.repo.findBySlug.mockResolvedValue(makeOrgRow({ slug: 'acme-cm' }));

        // makeTenantCtx() a organizationId absent — doit passer
        await expect(
          service.findBySlug(makeTenantCtx(), 'acme-cm'),
        ).resolves.toBeDefined();
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // list
    // ──────────────────────────────────────────────────────────────────────

    describe('list', () => {
      it('happy path : items mappés + nextCursor', async () => {
        h.repo.list.mockResolvedValue({
          rows: [makeOrgRow(), makeOrgRow({ id: 'org-2' })],
          nextCursor: 'cursor-abc',
        });

        const result = await service.list(makeCtx(), {
          limit: 50,
          includeClosed: false,
        });

        expect(h.repo.list).toHaveBeenCalledWith(
          expect.objectContaining({ userId: USER_ID }),
          { limit: 50, includeClosed: false },
        );
        expect(result.items).toHaveLength(2);
        expect(result.nextCursor).toBe('cursor-abc');
        // Chaque item mappé en DTO complet (dates ISO)
        expect(result.items[0].createdAt).toBe('2026-01-01T00:00:00.000Z');
      });

      it('listForPlatform inclut les références résolues dans un appel dédié', async () => {
        h.repo.list.mockResolvedValue({
          rows: [
            makeOrgRow({
              createdByName: 'Admin Example',
              taxAuthorityName: 'DGI',
              taxAuthorityLogoUrl: 'https://example.test/dgi.svg',
            }),
          ],
          nextCursor: null,
        });
        const query = { limit: 50, includeClosed: false };

        const result = await service.listForPlatform(makeCtx(), query);

        expect(h.repo.list).toHaveBeenCalledWith(
          expect.anything(),
          query,
          true,
        );
        expect(result.items[0]).toMatchObject({
          createdByName: 'Admin Example',
          taxAuthorityName: 'DGI',
          taxAuthorityLogoUrl: 'https://example.test/dgi.svg',
        });
      });

      it('vide → items=[], nextCursor=null', async () => {
        h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

        const result = await service.list(makeCtx(), {
          limit: 50,
          includeClosed: false,
        });

        expect(result.items).toEqual([]);
        expect(result.nextCursor).toBeNull();
      });

      it('pas de requireOrgId — admin plateforme sans organizationId', async () => {
        const platformCtx = makeCtx({ organizationId: null });
        h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

        // Ne doit PAS throw (contrairement à findById/update/etc.)
        await expect(
          service.list(platformCtx, { limit: 50, includeClosed: false }),
        ).resolves.toBeDefined();
      });

      it('query passthrough : tous les filtres transmis au repo', async () => {
        h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

        const query = {
          limit: 10,
          includeClosed: true,
          kind: 'legal_entity' as const,
          verificationStatus: 'verified' as const,
          countryCode: 'CM',
          q: 'acme',
          isPublished: true,
          isFeatured: false,
        };

        await service.list(makeCtx(), query);

        expect(h.repo.list).toHaveBeenCalledWith(expect.anything(), query);
      });

      it('audit log implicite : aucun throw même sur org fermée', async () => {
        // list retourne TOUTES les orgs (y compris fermées si includeClosed)
        h.repo.list.mockResolvedValue({
          rows: [makeOrgRow({ closedAt: new Date('2026-06-01') })],
          nextCursor: null,
        });

        const result = await service.list(makeCtx(), {
          limit: 50,
          includeClosed: true,
        });

        expect(result.items).toHaveLength(1);
        expect(result.items[0].closedAt).toBe('2026-06-01T00:00:00.000Z');
      });

      it('nextCursor null sur dernière page', async () => {
        h.repo.list.mockResolvedValue({
          rows: [makeOrgRow()],
          nextCursor: null,
        });

        const result = await service.list(makeCtx(), {
          limit: 50,
          includeClosed: false,
        });

        expect(result.nextCursor).toBeNull();
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  describe('ADMIN — ÉCRITURE', () => {
    // ──────────────────────────────────────────────────────────────────────
    // update
    // ──────────────────────────────────────────────────────────────────────

    describe('update', () => {
      it('requireOrgId : throws si organizationId null', async () => {
        await expect(
          service.update(makeCtx({ organizationId: null }), ORG_ID, {
            legalName: 'X',
          }),
        ).rejects.toThrow(InternalServerErrorException);
        expect(h.repo.update).not.toHaveBeenCalled();
      });

      it('happy path : passe le dto au repo et retourne le DTO', async () => {
        h.repo.update.mockResolvedValue(makeOrgRow({ legalName: 'Acme SA' }));

        const result = await service.update(makeCtx(), ORG_ID, {
          legalName: 'Acme SA',
        });

        expect(h.repo.update).toHaveBeenCalledWith(expect.anything(), ORG_ID, {
          legalName: 'Acme SA',
        });
        expect(result.legalName).toBe('Acme SA');
      });

      it('404 organizations.not_found si org fermée / introuvable', async () => {
        h.repo.update.mockResolvedValue(null);

        try {
          await service.update(makeCtx(), ORG_ID, { legalName: 'X' });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'organizations.not_found',
          });
        }
      });

      it('body vide {} accepté (idempotence)', async () => {
        h.repo.update.mockResolvedValue(makeOrgRow());

        const result = await service.update(makeCtx(), ORG_ID, {});

        expect(h.repo.update).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          {},
        );
        expect(result.id).toBe(ORG_ID);
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // updateBranding
    // ──────────────────────────────────────────────────────────────────────

    describe('updateBranding', () => {
      it('requireOrgId : throws si organizationId null', async () => {
        await expect(
          service.updateBranding(makeCtx({ organizationId: null }), ORG_ID, {
            slug: 'acme',
          }),
        ).rejects.toThrow(InternalServerErrorException);
      });

      it('fail-fast 400 slug_required_for_published si slug=null sur org publiée', async () => {
        h.repo.findById.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: true, slug: 'acme' }),
        );

        try {
          await service.updateBranding(makeCtx(), ORG_ID, { slug: null });
          expect.fail('should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(BadRequestException);
          expect((err as BadRequestException).getResponse()).toMatchObject({
            code: 'organizations.slug_required_for_published',
            status: 400,
          });
        }
        // Le repo.updateBranding NE doit PAS avoir été appelé
        expect(h.repo.updateBranding).not.toHaveBeenCalled();
      });

      it('slug=null autorisé si org NON publiée', async () => {
        h.repo.findById.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: false }),
        );
        h.repo.updateBranding.mockResolvedValue(makeOrgRow({ slug: null }));

        const result = await service.updateBranding(makeCtx(), ORG_ID, {
          slug: null,
        });

        expect(h.repo.findById).toHaveBeenCalled();
        expect(h.repo.updateBranding).toHaveBeenCalled();
        expect(result.slug).toBeNull();
      });

      it('slug=null sur org introuvable → 404 organizations.not_found', async () => {
        h.repo.findById.mockResolvedValue(null);

        try {
          await service.updateBranding(makeCtx(), ORG_ID, { slug: null });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'organizations.not_found',
          });
        }
      });

      it('happy path sans slug : pas de findById pré-check', async () => {
        h.repo.updateBranding.mockResolvedValue(
          makeOrgRow({ logoUrl: 'https://cdn/x.png' }),
        );

        const result = await service.updateBranding(makeCtx(), ORG_ID, {
          logoUrl: 'https://cdn/x.png',
        });

        // Fail-fast UNIQUEMENT pour slug=null
        expect(h.repo.findById).not.toHaveBeenCalled();
        expect(h.repo.updateBranding).toHaveBeenCalled();
        expect(result.logoUrl).toBe('https://cdn/x.png');
      });

      it('404 si org fermée (repo retourne null)', async () => {
        h.repo.updateBranding.mockResolvedValue(null);

        try {
          await service.updateBranding(makeCtx(), ORG_ID, {
            logoUrl: 'https://cdn/x.png',
          });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'organizations.not_found',
          });
        }
      });

      it('thème JSONB passthrough (objet Record)', async () => {
        h.repo.updateBranding.mockResolvedValue(
          makeOrgRow({ theme: { primaryColor: '#2563eb' } }),
        );

        const theme: ThemeDto = {
          primaryColor: '#2563eb',
          fontFamily: 'inter',
        };
        const result = await service.updateBranding(makeCtx(), ORG_ID, {
          theme,
        });

        expect(h.repo.updateBranding).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          { theme },
        );
        expect(result.theme).toEqual({ primaryColor: '#2563eb' });
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // softClose
    // ──────────────────────────────────────────────────────────────────────

    describe('softClose', () => {
      it('requireOrgId : throws si organizationId null', async () => {
        await expect(
          service.softClose(makeCtx({ organizationId: null }), ORG_ID, {}),
        ).rejects.toThrow(InternalServerErrorException);
      });

      it('userId manquant → 500 (SessionGuard manquant)', async () => {
        try {
          await service.softClose(makeCtx({ userId: null }), ORG_ID, {});
          expect.fail('should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(InternalServerErrorException);
          expect((err as Error).message).toContain('userId manquant');
        }
        expect(h.repo.softClose).not.toHaveBeenCalled();
      });

      it('happy path : passe ctx.userId comme closedBy + reason', async () => {
        const closedRow = makeOrgRow({
          closedAt: new Date('2026-06-01T00:00:00Z'),
          closedBy: USER_ID,
          closedReason: 'Cessation',
        });
        h.repo.softClose.mockResolvedValue(closedRow);

        const result = await service.softClose(makeCtx(), ORG_ID, {
          reason: 'Cessation',
        });

        expect(h.repo.softClose).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          USER_ID,
          'Cessation',
        );
        expect(result.closedAt).toBe('2026-06-01T00:00:00.000Z');
        expect(result.closedBy).toBe(USER_ID);
      });

      it('reason absent → null passé au repo', async () => {
        h.repo.softClose.mockResolvedValue(
          makeOrgRow({ closedAt: new Date(), closedReason: null }),
        );

        await service.softClose(makeCtx(), ORG_ID, {});

        expect(h.repo.softClose).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          USER_ID,
          null,
        );
      });

      it('404 si org déjà fermée (repo retourne null)', async () => {
        h.repo.softClose.mockResolvedValue(null);

        try {
          await service.softClose(makeCtx(), ORG_ID, {});
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'organizations.not_found',
          });
        }
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLICATION MARKETPLACE (org admin)
  // ══════════════════════════════════════════════════════════════════════════

  describe('PUBLICATION MARKETPLACE', () => {
    // ──────────────────────────────────────────────────────────────────────
    // publishMarketplace
    // ──────────────────────────────────────────────────────────────────────

    describe('publishMarketplace', () => {
      it('requireOrgId : throws si organizationId null', async () => {
        await expect(
          service.publishMarketplace(makeCtx({ organizationId: null }), {
            slug: 'acme-cm',
          }),
        ).rejects.toThrow(InternalServerErrorException);
      });

      it('happy path : 2 calls ordonnés (slug puis flag)', async () => {
        const afterSlug = makeOrgRow({ slug: 'acme-cm' });
        const afterPublish = makeOrgRow({
          slug: 'acme-cm',
          isMarketplacePublic: true,
          marketplacePublishedAt: new Date('2026-06-01T00:00:00Z'),
        });
        h.repo.updateBranding.mockResolvedValue(afterSlug);
        h.repo.setMarketplacePublished.mockResolvedValue(afterPublish);

        const result = await service.publishMarketplace(makeCtx(), {
          slug: 'acme-cm',
        });

        // 1. updateBranding appelé AVANT setMarketplacePublished
        expect(h.repo.updateBranding).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          { slug: 'acme-cm' },
        );
        expect(h.repo.setMarketplacePublished).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          { publish: true },
        );
        expect(h.repo.updateBranding.mock.invocationCallOrder[0]).toBeLessThan(
          h.repo.setMarketplacePublished.mock.invocationCallOrder[0],
        );

        // Retourne le MarketplacePublicationStateDto
        expect(result.id).toBe(ORG_ID);
        expect(result.slug).toBe('acme-cm');
        expect(result.displayName).toBe('Acme SARL'); // tradeName null → legalName
        expect(result.isMarketplacePublic).toBe(true);
        expect(result.marketplacePublishedAt).toBe('2026-06-01T00:00:00.000Z');
      });

      it('404 marketplace.organization_not_found si updateBranding retourne null (org introuvable)', async () => {
        h.repo.updateBranding.mockResolvedValue(null);

        try {
          await service.publishMarketplace(makeCtx(), { slug: 'acme-cm' });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
        // setMarketplacePublished NE doit PAS être appelé
        expect(h.repo.setMarketplacePublished).not.toHaveBeenCalled();
      });

      it('404 si setMarketplacePublished retourne null (race condition)', async () => {
        h.repo.updateBranding.mockResolvedValue(makeOrgRow({ slug: 'acme' }));
        h.repo.setMarketplacePublished.mockResolvedValue(null);

        try {
          await service.publishMarketplace(makeCtx(), { slug: 'acme' });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
      });

      it('displayName calculé : tradeName prime sur legalName', async () => {
        h.repo.updateBranding.mockResolvedValue(
          makeOrgRow({
            slug: 'acme',
            tradeName: 'Acme Distribution',
            legalName: 'Acme SARL',
          }),
        );
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({
            slug: 'acme',
            tradeName: 'Acme Distribution',
            legalName: 'Acme SARL',
            isMarketplacePublic: true,
          }),
        );

        const result = await service.publishMarketplace(makeCtx(), {
          slug: 'acme',
        });

        expect(result.displayName).toBe('Acme Distribution');
      });

      it('isFeatured et sortOrder préservés (non touchés par publish)', async () => {
        h.repo.updateBranding.mockResolvedValue(
          makeOrgRow({ slug: 'acme', isFeatured: true, sortOrder: 50 }),
        );
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({
            slug: 'acme',
            isFeatured: true,
            sortOrder: 50,
            isMarketplacePublic: true,
          }),
        );

        const result = await service.publishMarketplace(makeCtx(), {
          slug: 'acme',
        });

        expect(result.isFeatured).toBe(true);
        expect(result.sortOrder).toBe(50);
        // Vérifie qu'aucun isFeatured/sortOrder n'est passé à setMarketplacePublished
        expect(h.repo.setMarketplacePublished).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          { publish: true },
        );
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // unpublishMarketplace
    // ──────────────────────────────────────────────────────────────────────

    describe('unpublishMarketplace', () => {
      it('requireOrgId : throws si organizationId null', async () => {
        await expect(
          service.unpublishMarketplace(makeCtx({ organizationId: null }), {}),
        ).rejects.toThrow(InternalServerErrorException);
      });

      it('happy path : 1 call repo avec publish=false', async () => {
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({
            slug: 'acme-cm', // conservé
            isMarketplacePublic: false,
            marketplacePublishedAt: new Date('2026-06-01T00:00:00Z'),
          }),
        );

        const result = await service.unpublishMarketplace(makeCtx(), {});

        expect(h.repo.setMarketplacePublished).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          { publish: false },
        );
        expect(result.isMarketplacePublic).toBe(false);
        // Slug conservé
        expect(result.slug).toBe('acme-cm');
        // marketplacePublishedAt conservé (première publication)
        expect(result.marketplacePublishedAt).toBe('2026-06-01T00:00:00.000Z');
      });

      it('404 marketplace.organization_not_found si repo retourne null', async () => {
        h.repo.setMarketplacePublished.mockResolvedValue(null);

        try {
          await service.unpublishMarketplace(makeCtx(), {});
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
      });

      it('ctx.organizationId utilisé (pas de body)', async () => {
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: false }),
        );

        await service.unpublishMarketplace(
          makeCtx({ organizationId: 'other-org' }),
          {},
        );

        expect(h.repo.setMarketplacePublished).toHaveBeenCalledWith(
          expect.anything(),
          'other-org', // ← ctx.organizationId, pas ORG_ID
          { publish: false },
        );
      });

      it('isFeatured et sortOrder préservés', async () => {
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({
            isMarketplacePublic: false,
            isFeatured: true,
            sortOrder: 50,
          }),
        );

        const result = await service.unpublishMarketplace(makeCtx(), {});

        expect(result.isFeatured).toBe(true);
        expect(result.sortOrder).toBe(50);
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // MARKETPLACE PUBLIQUE (@Public())
  // ══════════════════════════════════════════════════════════════════════════

  describe('MARKETPLACE PUBLIQUE', () => {
    // ──────────────────────────────────────────────────────────────────────
    // listPublic
    // ──────────────────────────────────────────────────────────────────────

    describe('listPublic', () => {
      it('happy path : items mappés + nextCursor', async () => {
        h.repo.listPublic.mockResolvedValue({
          rows: [makePublicListRow(), makePublicListRow({ id: 'org-2' })],
          nextCursor: 'cursor-abc',
        });

        const result = await service.listPublic(makeTenantCtx(), {
          featured: false,
          limit: 20,
        });

        expect(h.repo.listPublic).toHaveBeenCalledWith(expect.anything(), {
          featured: false,
          limit: 20,
        });
        expect(result.items).toHaveLength(2);
        expect(result.items[0].displayName).toBe('Acme Distribution');
        expect(result.nextCursor).toBe('cursor-abc');
      });

      it('vide → items=[], nextCursor=null', async () => {
        h.repo.listPublic.mockResolvedValue({
          rows: [],
          nextCursor: null,
        });

        const result = await service.listPublic(makeTenantCtx(), {
          featured: false,
          limit: 20,
        });

        expect(result.items).toEqual([]);
        expect(result.nextCursor).toBeNull();
      });

      it('mapper : sortOrder EXCLU du summary (détail interne)', async () => {
        h.repo.listPublic.mockResolvedValue({
          rows: [makePublicListRow()],
          nextCursor: null,
        });

        const result = await service.listPublic(makeTenantCtx(), {
          featured: false,
          limit: 20,
        });

        const item = result.items[0];
        // sortOrder présent dans la row mais PAS dans le DTO
        expect(item).not.toHaveProperty('sortOrder');
        expect(item).toHaveProperty('id');
        expect(item).toHaveProperty('slug');
        expect(item).toHaveProperty('displayName');
        expect(item).toHaveProperty('isFeatured');
      });

      it('query passthrough', async () => {
        h.repo.listPublic.mockResolvedValue({ rows: [], nextCursor: null });

        const query = {
          countryCode: 'CM',
          featured: true,
          search: 'acme',
          cursor: 'cursor-xyz',
          limit: 10,
        };

        await service.listPublic(makeTenantCtx(), query);

        expect(h.repo.listPublic).toHaveBeenCalledWith(
          expect.anything(),
          query,
        );
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findPublicBySlug
    // ──────────────────────────────────────────────────────────────────────

    describe('findPublicBySlug', () => {
      it('happy path avec catalogue (includeCatalogItems=true défaut)', async () => {
        h.repo.findPublicBySlug.mockResolvedValue(makePublicDetailsRow());
        h.repo.listCatalogItemsForOrg.mockResolvedValue([makeCatalogRow()]);

        const result = await service.findPublicBySlug(
          makeTenantCtx(),
          'acme-cm',
          { includeCatalogItems: true, catalogItemLimit: 30 },
        );

        expect(h.repo.findPublicBySlug).toHaveBeenCalledWith(
          expect.anything(),
          'acme-cm',
        );
        expect(h.repo.listCatalogItemsForOrg).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID, // ← row.id
          30, // ← query.catalogItemLimit
        );
        expect(result.catalogItems).toHaveLength(1);
        expect(result.catalogItems![0].name).toBe('T-shirt coton noir (M)');
      });

      it('includeCatalogItems=false → catalogItems null, pas de 2ᵉ requête', async () => {
        h.repo.findPublicBySlug.mockResolvedValue(makePublicDetailsRow());

        const result = await service.findPublicBySlug(
          makeTenantCtx(),
          'acme-cm',
          { includeCatalogItems: false, catalogItemLimit: 30 },
        );

        expect(h.repo.findPublicBySlug).toHaveBeenCalled();
        expect(h.repo.listCatalogItemsForOrg).not.toHaveBeenCalled();
        expect(result.catalogItems).toBeNull();
      });

      it('404 marketplace.organization_not_found si slug inconnu', async () => {
        h.repo.findPublicBySlug.mockResolvedValue(null);

        try {
          await service.findPublicBySlug(makeTenantCtx(), 'ghost', {
            includeCatalogItems: false,
            catalogItemLimit: 30,
          });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
        // listCatalogItemsForOrg PAS appelé si org introuvable
        expect(h.repo.listCatalogItemsForOrg).not.toHaveBeenCalled();
      });

      it('mapper : details + sortOrder EXPOSÉ (contrairement à summary)', async () => {
        h.repo.findPublicBySlug.mockResolvedValue(makePublicDetailsRow());
        h.repo.listCatalogItemsForOrg.mockResolvedValue([]);

        const result = await service.findPublicBySlug(
          makeTenantCtx(),
          'acme-cm',
          { includeCatalogItems: true, catalogItemLimit: 30 },
        );

        expect(result.sortOrder).toBe(100);
        expect(result.marketplacePublishedAt).toBe('2026-01-15T08:00:00.000Z');
      });

      it('catalogue vide → catalogItems=[]', async () => {
        h.repo.findPublicBySlug.mockResolvedValue(makePublicDetailsRow());
        h.repo.listCatalogItemsForOrg.mockResolvedValue([]);

        const result = await service.findPublicBySlug(
          makeTenantCtx(),
          'acme-cm',
          { includeCatalogItems: true, catalogItemLimit: 30 },
        );

        expect(result.catalogItems).toEqual([]);
      });

      it('mapper : article catalogue mappé en summary (12 champs)', async () => {
        h.repo.findPublicBySlug.mockResolvedValue(makePublicDetailsRow());
        h.repo.listCatalogItemsForOrg.mockResolvedValue([
          makeCatalogRow({
            id: ITEM_ID,
            slug: 'tshirt',
            name: 'T-shirt',
            unitPrice: '12500.0000',
            currency: 'XAF',
            tags: ['coton'],
            isFeatured: true,
          }),
        ]);

        const result = await service.findPublicBySlug(
          makeTenantCtx(),
          'acme-cm',
          { includeCatalogItems: true, catalogItemLimit: 30 },
        );

        const item = result.catalogItems![0];
        expect(item.id).toBe(ITEM_ID);
        expect(item.unitPrice).toBe('12500.0000');
        expect(item.currency).toBe('XAF');
        expect(item.tags).toEqual(['coton']);
        expect(item.isFeatured).toBe(true);
        // Vérifie qu'il n'y a pas de champ supplémentaire
        expect(Object.keys(item).length).toBe(12);
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // findPublicBySlugForLookup
    // ──────────────────────────────────────────────────────────────────────

    describe('findPublicBySlugForLookup', () => {
      it('happy path : retourne le DTO lookup avec le profil public autorisé', async () => {
        h.repo.findPublicBySlugForLookup.mockResolvedValue(
          makePublicLookupRow(),
        );

        const result = await service.findPublicBySlugForLookup(
          makeTenantCtx(),
          'acme-cm',
        );

        expect(h.repo.findPublicBySlugForLookup).toHaveBeenCalledWith(
          expect.anything(),
          'acme-cm',
        );
        expect(result.id).toBe(ORG_ID);
        expect(result.slug).toBe('acme-cm');
        expect(result.displayName).toBe('Acme Distribution');
        expect(result.legalName).toBe('Acme SARL');
        expect(result.tradeName).toBe('Acme Distribution');
        expect(result.sector).toBe('commerce');
        expect(result.city).toBe('Douala');
        expect(result.countryNameFr).toBe('Cameroun');
        expect(result.countryNameEn).toBe('Cameroon');
        expect(result.theme).toEqual({ primaryColor: '#2563eb' });
        expect(Object.keys(result).length).toBe(15);
      });

      it('404 marketplace.organization_not_found si slug inconnu', async () => {
        h.repo.findPublicBySlugForLookup.mockResolvedValue(null);

        try {
          await service.findPublicBySlugForLookup(makeTenantCtx(), 'ghost');
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
      });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // MODÉRATION PLATEFORME
  // ══════════════════════════════════════════════════════════════════════════

  describe('MODÉRATION PLATEFORME', () => {
    // ──────────────────────────────────────────────────────────────────────
    // updateFeature
    // ──────────────────────────────────────────────────────────────────────

    describe('updateFeature', () => {
      it('404 marketplace.organization_not_found si findById retourne null', async () => {
        h.repo.findById.mockResolvedValue(null);

        try {
          await service.updateFeature(makeCtx(), ORG_ID, {
            isFeatured: true,
          });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
        // updateFeature PAS appelé si org introuvable
        expect(h.repo.updateFeature).not.toHaveBeenCalled();
      });

      it('404 si updateFeature retourne null (race condition)', async () => {
        h.repo.findById.mockResolvedValue(makeOrgRow());
        h.repo.updateFeature.mockResolvedValue(null);

        try {
          await service.updateFeature(makeCtx(), ORG_ID, {
            isFeatured: true,
          });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
      });

      it('happy path : retourne OrganizationResponse (40+ champs)', async () => {
        h.repo.findById.mockResolvedValue(makeOrgRow());
        h.repo.updateFeature.mockResolvedValue(
          makeOrgRow({ isFeatured: true, sortOrder: 50 }),
        );

        const result = await service.updateFeature(makeCtx(), ORG_ID, {
          isFeatured: true,
          sortOrder: 50,
        });

        expect(h.repo.findById).toHaveBeenCalled();
        expect(h.repo.updateFeature).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          { isFeatured: true, sortOrder: 50 },
        );
        expect(result.isFeatured).toBe(true);
        expect(result.sortOrder).toBe(50);
      });

      it('ordre : findById AVANT updateFeature (capture previous pour audit)', async () => {
        h.repo.findById.mockResolvedValue(makeOrgRow());
        h.repo.updateFeature.mockResolvedValue(
          makeOrgRow({ isFeatured: true }),
        );

        await service.updateFeature(makeCtx(), ORG_ID, { isFeatured: true });

        expect(h.repo.findById.mock.invocationCallOrder[0]).toBeLessThan(
          h.repo.updateFeature.mock.invocationCallOrder[0],
        );
      });
    });

    // ──────────────────────────────────────────────────────────────────────
    // forceUnpublish
    // ──────────────────────────────────────────────────────────────────────

    describe('forceUnpublish', () => {
      it('404 marketplace.organization_not_found si findById retourne null', async () => {
        h.repo.findById.mockResolvedValue(null);

        try {
          await service.forceUnpublish(makeCtx(), ORG_ID, {
            reason: 'Contenu illicite',
          });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
        // setMarketplacePublished PAS appelé
        expect(h.repo.setMarketplacePublished).not.toHaveBeenCalled();
      });

      it('404 si setMarketplacePublished retourne null', async () => {
        h.repo.findById.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: true }),
        );
        h.repo.setMarketplacePublished.mockResolvedValue(null);

        try {
          await service.forceUnpublish(makeCtx(), ORG_ID, {
            reason: 'Modération',
          });
          expect.fail('should have thrown');
        } catch (err) {
          expect((err as NotFoundException).getResponse()).toMatchObject({
            code: 'marketplace.organization_not_found',
          });
        }
      });

      it('happy path : 2 calls ordonnés (findById puis unpublish)', async () => {
        h.repo.findById.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: true, slug: 'acme' }),
        );
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({
            isMarketplacePublic: false,
            slug: 'acme', // slug conservé
          }),
        );

        const result = await service.forceUnpublish(makeCtx(), ORG_ID, {
          reason: 'Contenu illicite signalé',
        });

        // 1. findById AVANT setMarketplacePublished
        expect(h.repo.findById.mock.invocationCallOrder[0]).toBeLessThan(
          h.repo.setMarketplacePublished.mock.invocationCallOrder[0],
        );
        // 2. publish=false
        expect(h.repo.setMarketplacePublished).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          { publish: false },
        );
        expect(result.isMarketplacePublic).toBe(false);
      });

      it('slug NON effacé (cohérent avec /me/unpublish)', async () => {
        h.repo.findById.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: true, slug: 'acme' }),
        );
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: false, slug: 'acme' }),
        );

        const result = await service.forceUnpublish(makeCtx(), ORG_ID, {
          reason: 'Test',
        });

        expect(result.slug).toBe('acme');
      });

      it('idempotent : org déjà unpublished → no-op 200', async () => {
        h.repo.findById.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: false, slug: 'acme' }),
        );
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({ isMarketplacePublic: false, slug: 'acme' }),
        );

        const result = await service.forceUnpublish(makeCtx(), ORG_ID, {
          reason: 'Test idempotence',
        });

        // Pas d'erreur, état final = déjà unpublished
        expect(result.isMarketplacePublic).toBe(false);
        // La mutation est appelée quand même (le repo est idempotent)
        expect(h.repo.setMarketplacePublished).toHaveBeenCalled();
      });

      it('isFeatured et sortOrder préservés', async () => {
        h.repo.findById.mockResolvedValue(
          makeOrgRow({
            isMarketplacePublic: true,
            isFeatured: true,
            sortOrder: 50,
          }),
        );
        h.repo.setMarketplacePublished.mockResolvedValue(
          makeOrgRow({
            isMarketplacePublic: false,
            isFeatured: true,
            sortOrder: 50,
          }),
        );

        const result = await service.forceUnpublish(makeCtx(), ORG_ID, {
          reason: 'Test',
        });

        expect(result.isFeatured).toBe(true);
        expect(result.sortOrder).toBe(50);
      });
    });
  });
});
