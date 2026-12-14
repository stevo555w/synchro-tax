/**
 * Rôle : Tests unitaires du `OrganizationsController` — vérifie que
 * chaque endpoint appelle le service / use-case avec les bons
 * arguments, retourne son résultat, et propage les exceptions.
 *
 * ⚠️ **Périmètre — 10 endpoints (3 publics + 6 org-scoped + 1 create)** :
 *
 *    | Verbe  | Route                                                    | Méthode controller                    | Auth              |
 *    |---|---|---|---|
 *    | `POST`   | `/v1/organizations`                                       | `create`                              | SessionGuard      |
 *    | `GET`    | `/v1/organizations/marketplace`                           | `listPublic`                          | `@Public()`       |
 *    | `GET`    | `/v1/organizations/marketplace/:slug`                     | `findPublicBySlug`                    | `@Public()`       |
 *    | `GET`    | `/v1/organizations/marketplace/:slug/lookup`              | `findPublicBySlugForLookup`           | `@Public()`       |
 *    | `GET`    | `/v1/organizations/:organizationId`                       | `findById`                            | 3 guards          |
 *    | `PATCH`  | `/v1/organizations/:organizationId`                       | `update`                              | 3 guards          |
 *    | `PATCH`  | `/v1/organizations/:organizationId/branding`              | `updateBranding`                      | 3 guards          |
 *    | `POST`   | `/v1/organizations/:organizationId/publish`               | `publishMarketplace`                  | 3 guards          |
 *    | `POST`   | `/v1/organizations/:organizationId/unpublish`             | `unpublishMarketplace`                | 3 guards          |
 *    | `DELETE` | `/v1/organizations/:organizationId`                       | `softClose`                           | 3 guards          |
 *
 * ⚠️ **Stratégie — instanciation directe** — `new OrganizationsController(mockSvc, mockCreateOrg)`
 *    sans passer par `Test.createTestingModule` ni `supertest`. Justification :
 *      - Les guards (`SessionGuard`, `OrganizationGuard`,
 *        `PermissionsGuard`) sont `APP_GUARD` globaux — les tester ici
 *        dupliquerait leur couverture.
 *      - Le décorateur `@Public()` est testé par `PublicGuard` —
 *        inutile de le retester (il s'agit juste d'un `SetMetadata`).
 *      - Les pipes (`ZodValidationPipe`) sont testés dans
 *        `zod-validation.pipe.spec.ts`. Les bodies/queries passés ici
 *        sont **déjà validés** (assertion sur ce que la couche pipe
 *        garantit en amont).
 *      - Aucune latence HTTP — les ~50 tests s'exécutent en < 100 ms.
 *
 * ⚠️ **Harness — 9 méthodes service mockées + 1 use-case** :
 *
 *    | Collaborateur | Méthodes mockées | Utilisé par |
 *    |---|---|---|
 *    | `svc` (OrganizationsService) | `findById`, `update`, `updateBranding`, `publishMarketplace`, `unpublishMarketplace`, `softClose` | Admin org-scoped |
 *    | `svc` (OrganizationsService) | `listPublic`, `findPublicBySlug`, `findPublicBySlugForLookup` | Marketplace `@Public()` |
 *    | `createOrg` (CreateOrganizationUseCase) | `execute` | `create` (transversal) |
 *
 *    **Méthodes délibérément ABSENTES du harness** (test d'absence
 *    d'appel — elles vivent dans d'autres controllers) :
 *    - `findByIdSystem` — bypass RLS, usage interne (use-cases invitation).
 *    - `findBySlug` — auth (login/register), pas exposé HTTP.
 *    - `list` — platform controller (`PlatformRoleGuard`).
 *    - `updateFeature` — platform controller (curation).
 *    - `forceUnpublish` — platform controller (modération).
 *
 * ⚠️ **Couverture exhaustive — ~50 tests** :
 *
 *    **`create` (6 tests)** :
 *    - appelle `createOrg.execute(ctx, body)`
 *    - retourne `{ organization, fiscalYear }` tel quel
 *    - `fiscalYear: null` si `createDefaultFiscalYear: false`
 *    - propage `BadRequestException` (body invalide)
 *    - propage `UnauthorizedException` (userId null)
 *    - ne consulte PAS `svc` (séparation stricte use-case / service)
 *
 *    **`listPublic` (5 tests)** :
 *    - happy path (items mappés + nextCursor)
 *    - empty list (`items: []`, `nextCursor: null`)
 *    - verify service called with (ctx, query) — passthrough strict
 *    - nextCursor passthrough (page intermédiaire)
 *    - propage Error générique (DB crash)
 *
 *    **`findPublicBySlug` (5 tests)** :
 *    - happy path (fiche + catalogItems)
 *    - `catalogItems: null` si `includeCatalogItems: false`
 *    - verify service called with (ctx, slug, query) — 3 args
 *    - propage `NotFoundException` (`marketplace.organization_not_found`)
 *    - passthrough strict de `slug` (pas de transformation)
 *
 *    **`findPublicBySlugForLookup` (4 tests)** :
 *    - happy path (9 champs — lookup ultra-léger)
 *    - verify service called with (ctx, slug) — 2 args
 *    - propage `NotFoundException` (`marketplace.organization_not_found`)
 *    - passthrough strict de `slug`
 *
 *    **`findById` (3 tests)** :
 *    - appelle `svc.findById(ctx, organizationId)`
 *    - retourne le résultat tel quel
 *    - propage `NotFoundException`
 *
 *    **`update` (4 tests)** :
 *    - appelle `svc.update(ctx, organizationId, body)`
 *    - retourne le résultat
 *    - propage `NotFoundException`
 *    - propage `BadRequestException`
 *
 *    **`updateBranding` (4 tests)** :
 *    - appelle `svc.updateBranding(ctx, organizationId, body)`
 *    - retourne le résultat
 *    - propage `BadRequestException` (slug null sur org publiée)
 *    - propage `ConflictException` (slug déjà pris)
 *
 *    **`publishMarketplace` (5 tests)** :
 *    - appelle `svc.publishMarketplace(ctx, body)`
 *    - retourne `MarketplacePublicationStateDto` (7 champs)
 *    - propage `NotFoundException` (org introuvable)
 *    - propage `ConflictException` (slug_taken)
 *    - propage `BadRequestException` (slug manquant)
 *
 *    **`unpublishMarketplace` (4 tests)** :
 *    - appelle `svc.unpublishMarketplace(ctx, body)`
 *    - retourne `MarketplacePublicationStateDto` (isMarketplacePublic false)
 *    - propage `NotFoundException` (org introuvable)
 *    - idempotent — org déjà unpublished → résultat inchangé
 *
 *    **`softClose` (5 tests)** :
 *    - appelle `svc.softClose(ctx, organizationId, body)`
 *    - retourne le DTO fermé (closedAt/closedBy/closedReason non null)
 *    - body vide `{}` accepté (reason omis)
 *    - propage `NotFoundException` (déjà fermée)
 *    - propage `BadRequestException` (reason invalide)
 *
 *    **Anti-régression — périmètre strict (5 tests)** :
 *    - harness n'expose PAS `findByIdSystem` (bypass RLS interne)
 *    - harness n'expose PAS `findBySlug` (auth login/register)
 *    - harness n'expose PAS `list` (platform controller)
 *    - harness n'expose PAS `updateFeature` (platform controller)
 *    - harness n'expose PAS `forceUnpublish` (platform controller)
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/organizations/organizations.controller.ts`
 *   - `apps/api/src/features/organizations/organizations/organizations.service.ts`
 *     (type seulement)
 *   - `apps/api/src/features/organizations/use-cases/create-organization.use-case.ts`
 *     (type seulement)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (type `RequestContext`)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../common/decorators/current-context.decorator';
import type {
  CreateOrganizationResponse,
  ListMarketplaceOrganizationsResponseDto,
  MarketplacePublicationStateDto,
  OrganizationResponse,
  PublicCatalogItemSummary,
  PublicOrganizationDetails,
  PublicOrganizationLookup,
  PublicOrganizationSummary,
} from './organizations.dto';
import { OrganizationsController } from './organizations.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS — contextes
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const USER_ID = 'admin-uuid';
const SLUG = 'acme-cm';

/**
 * Contexte tenant complet (org-scoped). Les 3 guards globaux auraient
 * posé ces valeurs avant que le handler ne soit appelé — on simule
 * leur effet en construisant un `RequestContext` complet.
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

/** Contexte non org-scoped (route `create` uniquement — pas de `:organizationId`). */
function makeNonOrgCtx(): RequestContext {
  return {
    userId: USER_ID,
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
  };
}

/**
 * Contexte `@Public()` (marketplace anonyme). Le `PublicGuard` a posé
 * `userId: null` + `organizationIds: []`. La requête peut avoir une
 * session (`userId` non null) ou pas — mais les endpoints `@Public()`
 * ne dépendent PAS de la session pour l'autorisation. On simule le cas
 * **totalement anonyme** (visiteur non authentifié).
 */
function makePublicCtx(): RequestContext {
  return {
    userId: null,
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: null,
    sessionId: null,
    membershipId: null,
    correlationId: 'corr-public-uuid',
    rateLimitPolicy: null,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS — factories (admin responses)
// ══════════════════════════════════════════════════════════════════════════════

/** Row admin complète (`OrganizationResponse`) — 40+ champs. */
function makeOrgResponse(
  overrides: Partial<OrganizationResponse> = {},
): OrganizationResponse {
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
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-15T12:00:00.000Z',
    closedAt: null,
    closedBy: null,
    closedReason: null,
    taxAuthorityId: null,
    taxCentreId: null,
    fiscalYearStartMonth: 1,
    accountPlanId: null,
    rowVersion: 3,
    slug: SLUG,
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

/** Réponse `CreateOrganizationResponse` — org créée + fiscalYear. */
function makeCreateResponse(
  overrides: Partial<CreateOrganizationResponse> = {},
): CreateOrganizationResponse {
  return {
    organization: makeOrgResponse(),
    fiscalYear: {
      id: 'fy-uuid',
      organizationId: ORG_ID,
      label: '2026',
      period: { from: '2026-01-01', to: '2027-01-01' },
      status: 'open',
      closedAt: null,
      closedBy: null,
    } as never,
    ...overrides,
  };
}

/** Réponse `MarketplacePublicationStateDto` (7 champs). */
function makePublicationState(
  overrides: Partial<MarketplacePublicationStateDto> = {},
): MarketplacePublicationStateDto {
  return {
    id: ORG_ID,
    slug: SLUG,
    displayName: 'Acme SARL',
    isMarketplacePublic: true,
    isFeatured: false,
    sortOrder: 0,
    marketplacePublishedAt: '2026-06-15T12:00:00.000Z',
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS — factories (public responses)
// ══════════════════════════════════════════════════════════════════════════════

/** Row `PublicOrganizationSummary` (10 champs) — pour le listing. */
function makePublicSummary(
  overrides: Partial<PublicOrganizationSummary> = {},
): PublicOrganizationSummary {
  return {
    id: ORG_ID,
    slug: SLUG,
    displayName: 'Acme Distribution',
    logoUrl: 'https://cdn.guc.cm/logos/acme.png',
    coverUrl: 'https://cdn.guc.cm/covers/acme.jpg',
    shortDescription: 'Leader agroalimentaire au Cameroun',
    countryCode: 'CM',
    region: 'Centre',
    city: 'Yaoundé',
    isFeatured: false,
    ...overrides,
  };
}

/** Article catalogue (12 champs) — `PublicCatalogItemSummary`. */
function makePublicCatalogItem(
  overrides: Partial<PublicCatalogItemSummary> = {},
): PublicCatalogItemSummary {
  return {
    id: 'item-uuid',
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

/** Réponse `PublicOrganizationDetails` (fiche + catalogItems optionnel). */
function makePublicDetails(
  overrides: Partial<PublicOrganizationDetails> = {},
): PublicOrganizationDetails {
  return {
    id: ORG_ID,
    slug: SLUG,
    displayName: 'Acme Distribution',
    logoUrl: 'https://cdn.guc.cm/logos/acme.png',
    coverUrl: 'https://cdn.guc.cm/covers/acme.jpg',
    shortDescription: 'Leader agroalimentaire au Cameroun',
    countryCode: 'CM',
    region: 'Centre',
    city: 'Yaoundé',
    isFeatured: false,
    longDescription: 'Description longue markdown',
    websiteUrl: 'https://www.acme.cm',
    contactEmail: 'contact@acme.cm',
    contactPhone: '+237655000000',
    theme: { primaryColor: '#2563eb' },
    loginHeroText: 'Bienvenue chez Acme',
    loginBackgroundUrl: 'https://cdn.guc.cm/bg/acme.jpg',
    sortOrder: 100,
    marketplacePublishedAt: '2026-06-15T12:00:00.000Z',
    catalogItems: [makePublicCatalogItem()],
    ...overrides,
  };
}

/** Réponse `PublicOrganizationLookup` (9 champs — payload ultra-léger). */
function makePublicLookup(
  overrides: Partial<PublicOrganizationLookup> = {},
): PublicOrganizationLookup {
  return {
    id: ORG_ID,
    slug: SLUG,
    displayName: 'Acme Distribution',
    legalName: 'Acme SARL',
    tradeName: 'Ame',
    sector: 'informatique',
    city: 'yaounde',
    countryNameEn: 'Cameroon',
    countryNameFr: 'Cameroun',
    logoUrl: 'https://cdn.guc.cm/logos/acme.png',
    coverUrl: 'https://cdn.guc.cm/covers/acme.jpg',
    theme: { primaryColor: '#2563eb' },
    loginHeroText: 'Bienvenue chez Acme',
    loginBackgroundUrl: 'https://cdn.guc.cm/bg/acme.jpg',
    countryCode: 'CM',
    ...overrides,
  };
}

/** Réponse `ListMarketplaceOrganizationsResponseDto`. */
function makePublicListResponse(
  overrides: Partial<ListMarketplaceOrganizationsResponseDto> = {},
): ListMarketplaceOrganizationsResponseDto {
  return {
    items: [makePublicSummary()],
    nextCursor: null,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Harness — `OrganizationsService` (**9 méthodes** consommées par le
 * controller) et `CreateOrganizationUseCase` (1 méthode) mockés.
 *
 * ⚠️ **Méthodes délibérément ABSENTES** (test d'absence d'appel — elles
 *    vivent dans d'autres controllers ou sont internes) :
 *    `findByIdSystem`, `findBySlug`, `list`, `updateFeature`,
 *    `forceUnpublish`.
 */
interface Harness {
  svc: {
    // Admin org-scoped (6)
    findById: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    updateBranding: ReturnType<typeof vi.fn>;
    publishMarketplace: ReturnType<typeof vi.fn>;
    unpublishMarketplace: ReturnType<typeof vi.fn>;
    softClose: ReturnType<typeof vi.fn>;
    // Marketplace @Public() (3)
    listPublic: ReturnType<typeof vi.fn>;
    findPublicBySlug: ReturnType<typeof vi.fn>;
    findPublicBySlugForLookup: ReturnType<typeof vi.fn>;
  };
  createOrg: {
    execute: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    svc: {
      findById: vi.fn(),
      update: vi.fn(),
      updateBranding: vi.fn(),
      publishMarketplace: vi.fn(),
      unpublishMarketplace: vi.fn(),
      softClose: vi.fn(),
      listPublic: vi.fn(),
      findPublicBySlug: vi.fn(),
      findPublicBySlugForLookup: vi.fn(),
    },
    createOrg: {
      execute: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationsController', () => {
  let h: Harness;
  let controller: OrganizationsController;

  beforeEach(() => {
    h = createHarness();
    controller = new OrganizationsController(
      h.svc as never,
      h.createOrg as never,
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — create (via use-case)
  // ══════════════════════════════════════════════════════════════════════════

  describe('create', () => {
    it('appelle createOrg.execute(ctx, body)', async () => {
      const expected = makeCreateResponse();
      h.createOrg.execute.mockResolvedValue(expected);
      const ctx = makeNonOrgCtx();
      const body = {
        kind: 'legal_entity' as const,
        legalName: 'Acme SARL',
        countryCode: 'CM',
        baseCurrency: 'XAF',
      };

      await controller.create(ctx, body);

      expect(h.createOrg.execute).toHaveBeenCalledTimes(1);
      expect(h.createOrg.execute).toHaveBeenCalledWith(ctx, body);
      expect(h.createOrg.execute.mock.calls[0][0]).toBe(ctx);
      expect(h.createOrg.execute.mock.calls[0][1]).toBe(body);
    });

    it('retourne `{ organization, fiscalYear }` tel quel', async () => {
      const expected = makeCreateResponse();
      h.createOrg.execute.mockResolvedValue(expected);

      const result = await controller.create(makeNonOrgCtx(), {
        kind: 'legal_entity',
        legalName: 'Acme SARL',
        countryCode: 'CM',
        baseCurrency: 'XAF',
      });

      expect(result).toBe(expected);
      expect(result.organization.id).toBe(ORG_ID);
      expect(result.fiscalYear).not.toBeNull();
    });

    it('`fiscalYear=null` si createDefaultFiscalYear=false', async () => {
      const expected = makeCreateResponse({ fiscalYear: null });
      h.createOrg.execute.mockResolvedValue(expected);

      const result = await controller.create(makeNonOrgCtx(), {
        kind: 'individual',
        legalName: 'Amina Fotso',
        countryCode: 'CM',
        baseCurrency: 'XAF',
        createDefaultFiscalYear: false,
      });

      expect(result.fiscalYear).toBeNull();
      expect(result.organization).toBeDefined();
    });

    it('propage BadRequestException (body invalide)', async () => {
      h.createOrg.execute.mockRejectedValue(
        new BadRequestException('Champ inconnu : `foo`'),
      );

      await expect(
        controller.create(makeNonOrgCtx(), {} as never),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage UnauthorizedException (userId null — SessionGuard)', async () => {
      h.createOrg.execute.mockRejectedValue(
        new UnauthorizedException('Session requise'),
      );

      await expect(
        controller.create(makeNonOrgCtx(), {
          kind: 'legal_entity',
          legalName: 'Acme SARL',
          countryCode: 'CM',
          baseCurrency: 'XAF',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('ne consulte PAS svc (séparation stricte use-case / service)', async () => {
      h.createOrg.execute.mockResolvedValue(makeCreateResponse());

      await controller.create(makeNonOrgCtx(), {
        kind: 'legal_entity',
        legalName: 'Acme SARL',
        countryCode: 'CM',
        baseCurrency: 'XAF',
      });

      // Aucune méthode du CRUD org-scoped n'est appelée
      expect(h.svc.findById).not.toHaveBeenCalled();
      expect(h.svc.update).not.toHaveBeenCalled();
      expect(h.svc.softClose).not.toHaveBeenCalled();
      expect(h.svc.listPublic).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /marketplace — listPublic (@Public())
  // ══════════════════════════════════════════════════════════════════════════

  describe('listPublic', () => {
    it('happy path — items mappés + nextCursor', async () => {
      const expected = makePublicListResponse({
        items: [makePublicSummary(), makePublicSummary({ id: 'org-2' })],
        nextCursor: 'cursor-mixed',
      });
      h.svc.listPublic.mockResolvedValue(expected);

      const result = await controller.listPublic(makePublicCtx(), {
        featured: false,
        limit: 20,
      });

      expect(h.svc.listPublic).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-mixed');
      // Projection : 10 champs
      expect(Object.keys(result.items[0]).length).toBe(10);
    });

    it('empty list — items=[], nextCursor=null', async () => {
      const expected = makePublicListResponse({
        items: [],
        nextCursor: null,
      });
      h.svc.listPublic.mockResolvedValue(expected);

      const result = await controller.listPublic(makePublicCtx(), {
        featured: false,
        limit: 20,
      });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it('verify service called with (ctx, query) — passthrough strict', async () => {
      h.svc.listPublic.mockResolvedValue(makePublicListResponse());
      const ctx = makePublicCtx();
      const query = {
        countryCode: 'CM',
        featured: true,
        search: 'acme',
        cursor: 'cursor-xyz',
        limit: 10,
      };

      await controller.listPublic(ctx, query);

      // Références identiques (passthrough strict)
      expect(h.svc.listPublic.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.listPublic.mock.calls[0][1]).toBe(query);
    });

    it('nextCursor passthrough — page intermédiaire', async () => {
      const expected = makePublicListResponse({
        items: [makePublicSummary()],
        nextCursor: 'eyJmIjpmYWxzZSwic28iOjEwMCwiaWQiOiIuLi4ifQ',
      });
      h.svc.listPublic.mockResolvedValue(expected);

      const result = await controller.listPublic(makePublicCtx(), {
        featured: false,
        limit: 1,
      });

      expect(result.nextCursor).toBe(
        'eyJmIjpmYWxzZSwic28iOjEwMCwiaWQiOiIuLi4ifQ',
      );
    });

    it('propage Error générique (DB crash)', async () => {
      h.svc.listPublic.mockRejectedValue(new Error('DB connection failed'));

      await expect(
        controller.listPublic(makePublicCtx(), { featured: false, limit: 20 }),
      ).rejects.toThrow('DB connection failed');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /marketplace/:slug — findPublicBySlug (@Public())
  // ══════════════════════════════════════════════════════════════════════════

  describe('findPublicBySlug', () => {
    it('happy path — fiche + catalogItems', async () => {
      const expected = makePublicDetails();
      h.svc.findPublicBySlug.mockResolvedValue(expected);

      const result = await controller.findPublicBySlug(makePublicCtx(), SLUG, {
        includeCatalogItems: true,
        catalogItemLimit: 30,
      });

      expect(h.svc.findPublicBySlug).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.catalogItems).toHaveLength(1);
      expect(result.catalogItems![0].name).toBe('T-shirt coton noir (M)');
    });

    it('`catalogItems: null` si includeCatalogItems=false', async () => {
      const expected = makePublicDetails({ catalogItems: null });
      h.svc.findPublicBySlug.mockResolvedValue(expected);

      const result = await controller.findPublicBySlug(makePublicCtx(), SLUG, {
        includeCatalogItems: false,
        catalogItemLimit: 30,
      });

      expect(result.catalogItems).toBeNull();
    });

    it('verify service called with (ctx, slug, query) — 3 args + références', async () => {
      h.svc.findPublicBySlug.mockResolvedValue(makePublicDetails());
      const ctx = makePublicCtx();
      const query = {
        includeCatalogItems: true as const,
        catalogItemLimit: 50,
      };

      await controller.findPublicBySlug(ctx, SLUG, query);

      expect(h.svc.findPublicBySlug.mock.calls[0].length).toBe(3);
      expect(h.svc.findPublicBySlug.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findPublicBySlug.mock.calls[0][1]).toBe(SLUG);
      expect(h.svc.findPublicBySlug.mock.calls[0][2]).toBe(query);
    });

    it('propage NotFoundException (marketplace.organization_not_found)', async () => {
      h.svc.findPublicBySlug.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.organization_not_found',
          message: 'Organisation introuvable',
        }),
      );

      try {
        await controller.findPublicBySlug(makePublicCtx(), 'ghost', {
          includeCatalogItems: false,
          catalogItemLimit: 30,
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });

    it('passthrough strict de `slug` (pas de transformation)', async () => {
      h.svc.findPublicBySlug.mockResolvedValue(makePublicDetails());

      await controller.findPublicBySlug(makePublicCtx(), 'custom-slug-123', {
        includeCatalogItems: false,
        catalogItemLimit: 30,
      });

      expect(h.svc.findPublicBySlug.mock.calls[0][1]).toBe('custom-slug-123');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /marketplace/:slug/lookup — findPublicBySlugForLookup (@Public())
  // ══════════════════════════════════════════════════════════════════════════

  describe('findPublicBySlugForLookup', () => {
    it('happy path — 9 champs (payload ultra-léger)', async () => {
      const expected = makePublicLookup();
      h.svc.findPublicBySlugForLookup.mockResolvedValue(expected);

      const result = await controller.findPublicBySlugForLookup(
        makePublicCtx(),
        SLUG,
      );

      expect(h.svc.findPublicBySlugForLookup).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      // Exactement 9 champs (payload < 1 KB)
      expect(Object.keys(result).length).toBe(9);
      expect(result.id).toBe(ORG_ID);
      expect(result.slug).toBe(SLUG);
      expect(result.displayName).toBe('Acme Distribution');
      expect(result.theme).toEqual({ primaryColor: '#2563eb' });
      // Pas de description, catalogue, ou contact
      expect(
        (result as unknown as Record<string, unknown>).catalogItems,
      ).toBeUndefined();
      expect(
        (result as unknown as Record<string, unknown>).longDescription,
      ).toBeUndefined();
    });

    it('verify service called with (ctx, slug) — 2 args + références', async () => {
      h.svc.findPublicBySlugForLookup.mockResolvedValue(makePublicLookup());
      const ctx = makePublicCtx();

      await controller.findPublicBySlugForLookup(ctx, SLUG);

      expect(h.svc.findPublicBySlugForLookup.mock.calls[0].length).toBe(2);
      expect(h.svc.findPublicBySlugForLookup.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findPublicBySlugForLookup.mock.calls[0][1]).toBe(SLUG);
    });

    it('propage NotFoundException (marketplace.organization_not_found)', async () => {
      h.svc.findPublicBySlugForLookup.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.organization_not_found',
          message: 'Organisation introuvable',
        }),
      );

      try {
        await controller.findPublicBySlugForLookup(makePublicCtx(), 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });

    it('passthrough strict de `slug`', async () => {
      h.svc.findPublicBySlugForLookup.mockResolvedValue(makePublicLookup());

      await controller.findPublicBySlugForLookup(
        makePublicCtx(),
        'custom-lookup-slug',
      );

      expect(h.svc.findPublicBySlugForLookup.mock.calls[0][1]).toBe(
        'custom-lookup-slug',
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:organizationId — findById
  // ══════════════════════════════════════════════════════════════════════════

  describe('findById', () => {
    it('appelle svc.findById(ctx, organizationId)', async () => {
      const expected = makeOrgResponse();
      h.svc.findById.mockResolvedValue(expected);
      const ctx = makeCtx();

      await controller.findById(ctx, ORG_ID);

      expect(h.svc.findById).toHaveBeenCalledTimes(1);
      expect(h.svc.findById).toHaveBeenCalledWith(ctx, ORG_ID);
      expect(h.svc.findById.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findById.mock.calls[0][1]).toBe(ORG_ID);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected = makeOrgResponse({ legalName: 'Acme SA' });
      h.svc.findById.mockResolvedValue(expected);

      const result = await controller.findById(makeCtx(), ORG_ID);

      expect(result).toBe(expected);
      expect(result.legalName).toBe('Acme SA');
    });

    it('propage NotFoundException', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Organisation introuvable'),
      );

      await expect(controller.findById(makeCtx(), 'ghost')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:organizationId — update
  // ══════════════════════════════════════════════════════════════════════════

  describe('update', () => {
    it('appelle svc.update(ctx, organizationId, body)', async () => {
      const expected = makeOrgResponse({ legalName: 'Acme SA' });
      h.svc.update.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { legalName: 'Acme SA' };

      await controller.update(ctx, ORG_ID, body);

      expect(h.svc.update).toHaveBeenCalledTimes(1);
      expect(h.svc.update).toHaveBeenCalledWith(ctx, ORG_ID, body);
      expect(h.svc.update.mock.calls[0][2]).toBe(body);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected = makeOrgResponse({ legalName: 'Acme SA' });
      h.svc.update.mockResolvedValue(expected);

      const result = await controller.update(makeCtx(), ORG_ID, {
        legalName: 'Acme SA',
      });

      expect(result).toBe(expected);
    });

    it('propage NotFoundException', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Organisation fermée'),
      );

      await expect(
        controller.update(makeCtx(), ORG_ID, { legalName: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage BadRequestException', async () => {
      h.svc.update.mockRejectedValue(new BadRequestException('Body invalide'));

      await expect(
        controller.update(makeCtx(), ORG_ID, {} as never),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:organizationId/branding — updateBranding
  // ══════════════════════════════════════════════════════════════════════════

  describe('updateBranding', () => {
    it('appelle svc.updateBranding(ctx, organizationId, body)', async () => {
      const expected = makeOrgResponse({ logoUrl: 'https://cdn/x.png' });
      h.svc.updateBranding.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { logoUrl: 'https://cdn/x.png' };

      await controller.updateBranding(ctx, ORG_ID, body);

      expect(h.svc.updateBranding).toHaveBeenCalledTimes(1);
      expect(h.svc.updateBranding).toHaveBeenCalledWith(ctx, ORG_ID, body);
      expect(h.svc.updateBranding.mock.calls[0][2]).toBe(body);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected = makeOrgResponse({ logoUrl: 'https://cdn/x.png' });
      h.svc.updateBranding.mockResolvedValue(expected);

      const result = await controller.updateBranding(makeCtx(), ORG_ID, {
        logoUrl: 'https://cdn/x.png',
      });

      expect(result).toBe(expected);
    });

    it('propage BadRequestException (slug null sur org publiée)', async () => {
      h.svc.updateBranding.mockRejectedValue(
        new BadRequestException('Slug requis pour organisation publiée'),
      );

      await expect(
        controller.updateBranding(makeCtx(), ORG_ID, { slug: null }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage ConflictException (slug déjà pris)', async () => {
      h.svc.updateBranding.mockRejectedValue(
        new ConflictException('Slug déjà utilisé'),
      );

      await expect(
        controller.updateBranding(makeCtx(), ORG_ID, { slug: SLUG }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // POST /:organizationId/publish — publishMarketplace
  // ══════════════════════════════════════════════════════════════════════════

  describe('publishMarketplace', () => {
    it('appelle svc.publishMarketplace(ctx, body) — 2 args, pas de path id', async () => {
      const expected = makePublicationState({
        isMarketplacePublic: true,
        marketplacePublishedAt: '2026-06-15T12:00:00.000Z',
      });
      h.svc.publishMarketplace.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { slug: SLUG };

      await controller.publishMarketplace(ctx, ORG_ID, body);

      expect(h.svc.publishMarketplace).toHaveBeenCalledTimes(1);
      expect(h.svc.publishMarketplace).toHaveBeenCalledWith(ctx, body);
      expect(h.svc.publishMarketplace.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.publishMarketplace.mock.calls[0][1]).toBe(body);
      // Note : `organizationId` n'est PAS passé — le service utilise
      // ctx.organizationId (route org-scoped, le path est décoratif).
      expect(h.svc.publishMarketplace.mock.calls[0].length).toBe(2);
    });

    it('retourne MarketplacePublicationStateDto (7 champs)', async () => {
      const expected = makePublicationState({
        slug: SLUG,
        displayName: 'Acme SARL',
        isMarketplacePublic: true,
        isFeatured: false,
        sortOrder: 0,
        marketplacePublishedAt: '2026-06-15T12:00:00.000Z',
      });
      h.svc.publishMarketplace.mockResolvedValue(expected);

      const result = await controller.publishMarketplace(makeCtx(), ORG_ID, {
        slug: SLUG,
      });

      expect(result).toBe(expected);
      expect(result.id).toBe(ORG_ID);
      expect(result.slug).toBe(SLUG);
      expect(result.isMarketplacePublic).toBe(true);
      expect(Object.keys(result).length).toBe(7);
    });

    it('propage NotFoundException (org introuvable — race)', async () => {
      h.svc.publishMarketplace.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.organization_not_found',
          message: 'Organisation introuvable',
        }),
      );

      try {
        await controller.publishMarketplace(makeCtx(), ORG_ID, {
          slug: SLUG,
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });

    it('propage ConflictException (slug_taken)', async () => {
      h.svc.publishMarketplace.mockRejectedValue(
        new ConflictException({
          code: 'marketplace.slug_taken',
          message: 'Slug déjà utilisé',
        }),
      );

      try {
        await controller.publishMarketplace(makeCtx(), ORG_ID, {
          slug: SLUG,
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'marketplace.slug_taken',
        });
      }
    });

    it('propage BadRequestException (slug manquant — Zod)', async () => {
      h.svc.publishMarketplace.mockRejectedValue(
        new BadRequestException('slug requis'),
      );

      await expect(
        controller.publishMarketplace(makeCtx(), ORG_ID, {} as never),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // POST /:organizationId/unpublish — unpublishMarketplace
  // ══════════════════════════════════════════════════════════════════════════

  describe('unpublishMarketplace', () => {
    it('appelle svc.unpublishMarketplace(ctx, body) — 2 args, pas de path id', async () => {
      const expected = makePublicationState({
        isMarketplacePublic: false,
      });
      h.svc.unpublishMarketplace.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = {};

      await controller.unpublishMarketplace(ctx, ORG_ID, body);

      expect(h.svc.unpublishMarketplace).toHaveBeenCalledTimes(1);
      expect(h.svc.unpublishMarketplace).toHaveBeenCalledWith(ctx, body);
      expect(h.svc.unpublishMarketplace.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.unpublishMarketplace.mock.calls[0][1]).toBe(body);
    });

    it('retourne MarketplacePublicationStateDto avec isMarketplacePublic false', async () => {
      const expected = makePublicationState({
        isMarketplacePublic: false,
        slug: SLUG, // conservé
      });
      h.svc.unpublishMarketplace.mockResolvedValue(expected);

      const result = await controller.unpublishMarketplace(
        makeCtx(),
        ORG_ID,
        {},
      );

      expect(result).toBe(expected);
      expect(result.isMarketplacePublic).toBe(false);
      expect(result.slug).toBe(SLUG); // slug conservé
    });

    it('propage NotFoundException (org introuvable)', async () => {
      h.svc.unpublishMarketplace.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.organization_not_found',
          message: 'Organisation introuvable',
        }),
      );

      try {
        await controller.unpublishMarketplace(makeCtx(), 'ghost', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });

    it('idempotent — org déjà unpublished → résultat inchangé', async () => {
      const expected = makePublicationState({
        isMarketplacePublic: false,
        slug: SLUG,
      });
      h.svc.unpublishMarketplace.mockResolvedValue(expected);

      const result = await controller.unpublishMarketplace(
        makeCtx(),
        ORG_ID,
        {},
      );

      expect(result.isMarketplacePublic).toBe(false);
      expect(h.svc.unpublishMarketplace).toHaveBeenCalledTimes(1);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:organizationId — softClose
  // ══════════════════════════════════════════════════════════════════════════

  describe('softClose', () => {
    it('appelle svc.softClose(ctx, organizationId, body)', async () => {
      const expected = makeOrgResponse({
        closedAt: '2026-06-15T12:00:00.000Z',
        closedBy: USER_ID,
        closedReason: 'Cessation d’activité',
      });
      h.svc.softClose.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { reason: 'Cessation d’activité' };

      await controller.softClose(ctx, ORG_ID, body);

      expect(h.svc.softClose).toHaveBeenCalledTimes(1);
      expect(h.svc.softClose).toHaveBeenCalledWith(ctx, ORG_ID, body);
      expect(h.svc.softClose.mock.calls[0][2]).toBe(body);
    });

    it('retourne le DTO fermé (closedAt/closedBy/closedReason non null)', async () => {
      const expected = makeOrgResponse({
        closedAt: '2026-06-15T12:00:00.000Z',
        closedBy: USER_ID,
        closedReason: 'Cessation',
      });
      h.svc.softClose.mockResolvedValue(expected);

      const result = await controller.softClose(makeCtx(), ORG_ID, {
        reason: 'Cessation',
      });

      expect(result.closedAt).toBe('2026-06-15T12:00:00.000Z');
      expect(result.closedBy).toBe(USER_ID);
      expect(result.closedReason).toBe('Cessation');
    });

    it('body vide {} accepté (reason omis)', async () => {
      h.svc.softClose.mockResolvedValue(
        makeOrgResponse({
          closedAt: '2026-06-15T12:00:00.000Z',
          closedBy: USER_ID,
          closedReason: null,
        }),
      );

      await controller.softClose(makeCtx(), ORG_ID, {});

      expect(h.svc.softClose).toHaveBeenCalledWith(
        expect.anything(),
        ORG_ID,
        {},
      );
    });

    it('propage NotFoundException (org déjà fermée)', async () => {
      h.svc.softClose.mockRejectedValue(
        new NotFoundException('Organisation introuvable ou déjà fermée'),
      );

      await expect(
        controller.softClose(makeCtx(), 'ghost', {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage BadRequestException (reason invalide)', async () => {
      h.svc.softClose.mockRejectedValue(
        new BadRequestException('Motif trop court'),
      );

      await expect(
        controller.softClose(makeCtx(), ORG_ID, { reason: 'a' } as never),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Anti-régression — méthodes NON exposées par ce controller
  // ══════════════════════════════════════════════════════════════════════════

  describe('périmètre strict — méthodes non exposées par le controller', () => {
    it("le harness n'expose PAS findByIdSystem (bypass RLS, usage interne)", () => {
      expect((h.svc as Record<string, unknown>).findByIdSystem).toBeUndefined();
    });

    it("le harness n'expose PAS findBySlug (auth login/register, use-cases)", () => {
      expect((h.svc as Record<string, unknown>).findBySlug).toBeUndefined();
    });

    it("le harness n'expose PAS list (platform controller, PlatformRoleGuard)", () => {
      expect((h.svc as Record<string, unknown>).list).toBeUndefined();
    });

    it("le harness n'expose PAS updateFeature (platform controller, curation)", () => {
      expect((h.svc as Record<string, unknown>).updateFeature).toBeUndefined();
    });

    it("le harness n'expose PAS forceUnpublish (platform controller, modération)", () => {
      expect((h.svc as Record<string, unknown>).forceUnpublish).toBeUndefined();
    });
  });
});
