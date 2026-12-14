/**
 * Rôle : Tests unitaires du `PlatformOrganizationsController` — endpoints
 * de consultation et de curation des organisations plateforme.
 *
 * ⚠️ **Périmètre strict** — on teste UNIQUEMENT le controller
 *    (pass-through vers `OrganizationsService`). Les guards
 *    (`PlatformRoleGuard`, `SessionGuard`) et les pipes
 *    (`ZodValidationPipe`, `ParseUUIDPipe`) sont couverts par leurs
 *    propres specs. Les décorateurs Swagger ne sont pas testés
 *    (métadonnées OpenAPI).
 *
 * ⚠️ **Harness explicite** — seuls les handlers exposés par ce contrôleur
 *    sont mockés. Les méthodes d'administration d'organisation (`findById`,
 *    `update`, `softClose`, etc.) ne sont pas ajoutées au service de test.
 *
 * ⚠️ **Couverture exhaustive — ~28 tests** :
 *
 *    **`list` — GET /v1/platform/organizations (11 tests)** :
 *    - happy path avec filtres fiscaux (`kind`, `verificationStatus`)
 *    - happy path avec filtres de curation (`isPublished`, `isFeatured`)
 *    - happy path avec tous les filtres
 *    - empty list (`items: []`, `nextCursor: null`)
 *    - nextCursor passthrough (page intermédiaire)
 *    - verify service called with `ctx` (same reference)
 *    - verify service called with `query` (same reference, passthrough)
 *    - propagation `ForbiddenException` (aucun rôle plateforme)
 *    - propagation `Error` générique (service crash)
 *    - verify aucune autre méthode du service appelée
 *    - anti-régression : les handlers plateforme exposés correspondent
 *      aux routes annuaire, audit et rôles.
 *
 *    **`updateFeature` — PATCH /v1/platform/organizations/:id/marketplace/feature
 *    (10 tests)** :
 *    - happy path `isFeatured: true` seul
 *    - happy path `isFeatured: false` (retirer la mise en avant)
 *    - happy path `sortOrder` seul
 *    - happy path les deux combinés
 *    - verify service called with `(ctx, id, dto)` (ordre + référence)
 *    - verify return passthrough (DTO `OrganizationResponse` complet)
 *    - propagation `NotFoundException` (`marketplace.organization_not_found`)
 *    - propagation `Error` générique
 *    - verify aucune autre méthode du service appelée
 *    - `id` propagé tel quel (pas de transformation)
 *
 *    **`forceUnpublish` — POST /v1/platform/organizations/:id/marketplace/unpublish
 *    (9 tests)** :
 *    - happy path (org publiée → retournée dépubliée)
 *    - idempotent (org déjà unpublished → retournée inchangée)
 *    - reason propagé tel quel (chaîne avec espaces/accents)
 *    - verify service called with `(ctx, id, dto)` (ordre + référence)
 *    - verify return passthrough (DTO `OrganizationResponse` complet)
 *    - propagation `NotFoundException`
 *    - propagation `Error` générique
 *    - verify aucune autre méthode du service appelée
 *    - `id` propagé tel quel
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/organizations/platform.controller.ts`
 *   - `apps/api/src/features/organizations/organizations/organizations.service.ts`
 *     (type)
 *   - `apps/api/src/features/organizations/organizations/organizations.dto.ts`
 *     (`PlatformListOrganizationsResponseDto`, `OrganizationResponse`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../common/decorators/current-context.decorator';
import type { OrganizationResponse } from './organizations.dto';
import type {
  PlatformListOrganizationsResponseDto,
  PlatformOrganizationResponseDto,
} from './platform.dto';
import { PlatformOrganizationsController } from './platform.controller';
import { FiscalYearStatus } from './fiscal-years/fiscal-years.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const PLATFORM_ADMIN_ID = 'admin-platform-uuid';

/**
 * Contexte **plateforme** — `organizationId = null`, `membershipId =
 * null` (route hors org-scope). Le `PlatformRoleGuard` a déjà validé
 * l'accès avant d'atteindre le handler — on simule un `userId` valide
 * + les permissions plateforme habituelles.
 */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: PLATFORM_ADMIN_ID,
    organizationIds: [],
    organizationId: null,
    permissions: new Set([
      'platform.manage_users',
      'platform.manage_marketplace',
    ]),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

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
    createdBy: 'admin-uuid',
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
    slug: 'acme-cm',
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
    isMarketplacePublic: true,
    isFeatured: false,
    sortOrder: 0,
    marketplacePublishedAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  };
}

function makePlatformOrgResponse(
  overrides: Partial<PlatformOrganizationResponseDto> = {},
): PlatformOrganizationResponseDto {
  return {
    ...makeOrgResponse(),
    createdByName: null,
    createdByAvatarUrl: null,
    closedByName: null,
    closedByAvatarUrl: null,
    taxAuthorityName: null,
    taxAuthorityCode: null,
    taxAuthorityLogoUrl: null,
    taxAuthorityWebsiteUrl: null,
    taxCentreName: null,
    taxCentreCode: null,
    accountPlanName: null,
    accountPlanCode: null,
    accountPlanVersion: null,
    ...overrides,
  };
}

/**
 * Harness : **3 méthodes** du service mockées (une par endpoint). Les
 * autres méthodes du service ne sont PAS exposées — un test
 * anti-régression vérifie qu'elles ne sont jamais appelées.
 */
interface Harness {
  svc: {
    listForPlatform: ReturnType<typeof vi.fn>;
    findByIdForPlatform: ReturnType<typeof vi.fn>;
    listOptions: ReturnType<typeof vi.fn>;
    updateFeature: ReturnType<typeof vi.fn>;
    forceUnpublish: ReturnType<typeof vi.fn>;
  };
  verifications: { listForPlatform: ReturnType<typeof vi.fn> };
  identifiers: { listForPlatform: ReturnType<typeof vi.fn> };
  memberships: { listForPlatform: ReturnType<typeof vi.fn> };
  invitations: { listForPlatform: ReturnType<typeof vi.fn> };
  fiscalYears: { listForPlatform: ReturnType<typeof vi.fn> };
  grants: {};
  roles: { listOrganizationForPlatform: ReturnType<typeof vi.fn> };
}

function createHarness(): Harness {
  return {
    svc: {
      listForPlatform: vi.fn(),
      findByIdForPlatform: vi.fn(),
      listOptions: vi.fn(),
      updateFeature: vi.fn(),
      forceUnpublish: vi.fn(),
    },
    verifications: { listForPlatform: vi.fn() },
    identifiers: { listForPlatform: vi.fn() },
    memberships: { listForPlatform: vi.fn() },
    invitations: { listForPlatform: vi.fn() },
    fiscalYears: { listForPlatform: vi.fn() },
    grants: {},
    roles: { listOrganizationForPlatform: vi.fn() },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('PlatformOrganizationsController', () => {
  let h: Harness;
  let controller: PlatformOrganizationsController;

  beforeEach(() => {
    h = createHarness();
    controller = new PlatformOrganizationsController(
      h.svc as never,
      h.identifiers as never,
      h.verifications as never,
      h.memberships as never,
      h.invitations as never,
      h.fiscalYears as never,
      h.grants as never,
      h.roles as never,
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // LIST — GET /v1/platform/organizations
  // ══════════════════════════════════════════════════════════════════════════

  describe('list', () => {
    it('happy path — filtres fiscaux (kind, verificationStatus)', async () => {
      const expected: PlatformListOrganizationsResponseDto = {
        items: [makePlatformOrgResponse({ kind: 'legal_entity' })],
        nextCursor: null,
      };
      h.svc.listForPlatform.mockResolvedValue(expected);

      const result = await controller.list(makeCtx(), {
        limit: 50,
        includeClosed: false,
        kind: 'legal_entity',
        verificationStatus: 'verified',
      });

      expect(h.svc.listForPlatform).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected); // référence identique (passthrough)
      expect(result.items).toHaveLength(1);
      expect(result.nextCursor).toBeNull();
    });

    it('happy path — filtres de curation (isPublished, isFeatured)', async () => {
      const expected: PlatformListOrganizationsResponseDto = {
        items: [
          makePlatformOrgResponse({
            isMarketplacePublic: true,
            isFeatured: true,
          }),
        ],
        nextCursor: 'cursor-curation',
      };
      h.svc.listForPlatform.mockResolvedValue(expected);

      const result = await controller.list(makeCtx(), {
        limit: 20,
        includeClosed: false,
        isPublished: true,
        isFeatured: true,
      });

      expect(result.items[0].isMarketplacePublic).toBe(true);
      expect(result.items[0].isFeatured).toBe(true);
      expect(result.nextCursor).toBe('cursor-curation');
    });

    it('happy path — tous les filtres combinés', async () => {
      h.svc.listForPlatform.mockResolvedValue({
        items: [makePlatformOrgResponse()],
        nextCursor: 'cursor-mixed',
      });

      const query = {
        limit: 100,
        includeClosed: true,
        kind: 'legal_entity' as const,
        verificationStatus: 'verified' as const,
        countryCode: 'CM',
        q: 'acme',
        isPublished: true,
        isFeatured: false,
      };

      await controller.list(makeCtx(), query);

      expect(h.svc.listForPlatform).toHaveBeenCalledWith(
        expect.anything(),
        query,
      );
    });

    it('empty list — items=[], nextCursor=null', async () => {
      h.svc.listForPlatform.mockResolvedValue({ items: [], nextCursor: null });

      const result = await controller.list(makeCtx(), {
        limit: 50,
        includeClosed: false,
      });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it('nextCursor passthrough — page intermédiaire', async () => {
      const expected: PlatformListOrganizationsResponseDto = {
        items: [makePlatformOrgResponse()],
        nextCursor: 'eyJjcmVhdGVkQXQiOiIuLi4ifQ',
      };
      h.svc.listForPlatform.mockResolvedValue(expected);

      const result = await controller.list(makeCtx(), {
        limit: 1,
        includeClosed: false,
      });

      expect(result.nextCursor).toBe('eyJjcmVhdGVkQXQiOiIuLi4ifQ');
    });

    it('verify service called with ctx (same reference)', async () => {
      h.svc.listForPlatform.mockResolvedValue({ items: [], nextCursor: null });
      const ctx = makeCtx();

      await controller.list(ctx, { limit: 50, includeClosed: false });

      expect(h.svc.listForPlatform.mock.calls[0][0]).toBe(ctx); // référence identique
    });

    it('verify service called with query (same reference, passthrough)', async () => {
      h.svc.listForPlatform.mockResolvedValue({ items: [], nextCursor: null });
      const query = { limit: 50, includeClosed: false } as const;

      await controller.list(makeCtx(), query);

      expect(h.svc.listForPlatform.mock.calls[0][1]).toBe(query);
    });

    it('propagation ForbiddenException (aucun rôle plateforme)', async () => {
      h.svc.listForPlatform.mockRejectedValue(
        new ForbiddenException('Rôle plateforme requis'),
      );

      await expect(
        controller.list(makeCtx(), { limit: 50, includeClosed: false }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('propagation Error générique (service crash)', async () => {
      h.svc.listForPlatform.mockRejectedValue(
        new Error('DB connection failed'),
      );

      await expect(
        controller.list(makeCtx(), { limit: 50, includeClosed: false }),
      ).rejects.toThrow('DB connection failed');
    });

    it('verify aucune autre méthode du service appelée', async () => {
      h.svc.listForPlatform.mockResolvedValue({ items: [], nextCursor: null });

      await controller.list(makeCtx(), { limit: 50, includeClosed: false });

      expect(h.svc.updateFeature).not.toHaveBeenCalled();
      expect(h.svc.forceUnpublish).not.toHaveBeenCalled();
    });

    it("anti-régression : harness n'expose PAS findById/update/softClose", () => {
      const svc = h.svc as Record<string, unknown>;
      expect(svc.findById).toBeUndefined();
      expect(svc.update).toBeUndefined();
      expect(svc.softClose).toBeUndefined();
      expect(svc.publishMarketplace).toBeUndefined();
    });
  });

  describe('listOptions', () => {
    it('retourne uniquement les champs du sélecteur et garde le curseur', async () => {
      const expected = {
        items: [
          {
            id: ORG_ID,
            legalName: 'Organisation légale',
            tradeName: 'Enseigne',
          },
        ],
        nextCursor: 'next-page',
      };
      const ctx = makeCtx();
      const query = { limit: 50 };
      h.svc.listOptions.mockResolvedValue(expected);

      const result = await controller.listOptions(ctx, query);

      expect(h.svc.listOptions).toHaveBeenCalledWith(ctx, query);
      expect(result).toBe(expected);
    });
  });

  describe('audit des ressources organisationnelles', () => {
    const ctx = makeCtx();
    const query = { limit: 25, cursor: 'opaque-cursor' };
    const queryIdentifiers = {
      limit: 25,
      cursor: 'opaque-cursor',
      activeOnly: true,
    };
    const queryFiscalYears = {
      limit: 25,
      cursor: 'opaque-cursor',
      status: 'open' as FiscalYearStatus,
    };
    const response = { items: [], nextCursor: null };

    it('transmet les filtres de vérification au service', async () => {
      h.verifications.listForPlatform.mockResolvedValue(response);

      await expect(
        controller.listVerifications(ctx, ORG_ID, query),
      ).resolves.toBe(response);
      expect(h.verifications.listForPlatform).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        query,
      );
    });

    it('transmet les filtres d’identifiants au service', async () => {
      h.identifiers.listForPlatform.mockResolvedValue(response);

      await expect(
        controller.listIdentifiers(ctx, ORG_ID, queryIdentifiers),
      ).resolves.toBe(response);
      expect(h.identifiers.listForPlatform).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        queryIdentifiers,
      );
    });

    it('transmet les filtres de memberships au service', async () => {
      h.memberships.listForPlatform.mockResolvedValue(response);

      await expect(
        controller.listMemberships(ctx, ORG_ID, query),
      ).resolves.toBe(response);
      expect(h.memberships.listForPlatform).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        query,
      );
    });

    it('transmet les filtres d’invitations au service', async () => {
      h.invitations.listForPlatform.mockResolvedValue(response);

      await expect(
        controller.listInvitations(ctx, ORG_ID, query),
      ).resolves.toBe(response);
      expect(h.invitations.listForPlatform).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        query,
      );
    });

    it('transmet les filtres d’exercices fiscaux au service', async () => {
      h.fiscalYears.listForPlatform.mockResolvedValue(response);

      await expect(
        controller.listFiscalYears(ctx, ORG_ID, queryFiscalYears),
      ).resolves.toBe(response);
      expect(h.fiscalYears.listForPlatform).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        queryFiscalYears,
      );
    });

    it('transmet les filtres de rôles au service plateforme', async () => {
      h.roles.listOrganizationForPlatform.mockResolvedValue(response);

      await expect(
        controller.listRoles(ctx, ORG_ID, { limit: 25, q: 'billing' }),
      ).resolves.toBe(response);
      expect(h.roles.listOrganizationForPlatform).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        { limit: 25, q: 'billing' },
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // UPDATE FEATURE — PATCH /v1/platform/organizations/:id/marketplace/feature
  // ══════════════════════════════════════════════════════════════════════════

  describe('updateFeature', () => {
    it('happy path — isFeatured: true seul', async () => {
      const expected = makeOrgResponse({ isFeatured: true });
      h.svc.updateFeature.mockResolvedValue(expected);

      const result = await controller.updateFeature(makeCtx(), ORG_ID, {
        isFeatured: true,
      });

      expect(h.svc.updateFeature).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.isFeatured).toBe(true);
      // sortOrder inchangé
      expect(result.sortOrder).toBe(0);
    });

    it('happy path — isFeatured: false (retirer la mise en avant)', async () => {
      const expected = makeOrgResponse({ isFeatured: false });
      h.svc.updateFeature.mockResolvedValue(expected);

      const result = await controller.updateFeature(makeCtx(), ORG_ID, {
        isFeatured: false,
      });

      expect(result.isFeatured).toBe(false);
    });

    it('happy path — sortOrder seul', async () => {
      const expected = makeOrgResponse({ sortOrder: 42 });
      h.svc.updateFeature.mockResolvedValue(expected);

      const result = await controller.updateFeature(makeCtx(), ORG_ID, {
        sortOrder: 42,
      });

      expect(result.sortOrder).toBe(42);
      // isFeatured inchangé
      expect(result.isFeatured).toBe(false);
    });

    it('happy path — les deux combinés', async () => {
      const expected = makeOrgResponse({
        isFeatured: true,
        sortOrder: 100,
      });
      h.svc.updateFeature.mockResolvedValue(expected);

      const result = await controller.updateFeature(makeCtx(), ORG_ID, {
        isFeatured: true,
        sortOrder: 100,
      });

      expect(result.isFeatured).toBe(true);
      expect(result.sortOrder).toBe(100);
    });

    it('verify service called with (ctx, id, dto) — ordre + référence', async () => {
      h.svc.updateFeature.mockResolvedValue(makeOrgResponse());
      const ctx = makeCtx();
      const dto = { isFeatured: true, sortOrder: 50 };

      await controller.updateFeature(ctx, ORG_ID, dto);

      expect(h.svc.updateFeature).toHaveBeenCalledWith(ctx, ORG_ID, dto);
      // Références identiques (passthrough strict)
      expect(h.svc.updateFeature.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.updateFeature.mock.calls[0][1]).toBe(ORG_ID);
      expect(h.svc.updateFeature.mock.calls[0][2]).toBe(dto);
    });

    it('verify return passthrough — DTO OrganizationResponse complet', async () => {
      const expected = makeOrgResponse({
        isFeatured: true,
        sortOrder: 10,
        slug: 'acme-cm',
        isMarketplacePublic: true,
      });
      h.svc.updateFeature.mockResolvedValue(expected);

      const result = await controller.updateFeature(makeCtx(), ORG_ID, {
        isFeatured: true,
      });

      expect(result).toBe(expected); // même référence
      // Vérifie que le DTO est complet (pas tronqué par le controller)
      expect(result.slug).toBe('acme-cm');
      expect(result.isMarketplacePublic).toBe(true);
      expect(result.createdAt).toBe('2026-01-01T00:00:00.000Z');
    });

    it('propagation NotFoundException (marketplace.organization_not_found)', async () => {
      h.svc.updateFeature.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.organization_not_found',
          message: 'Organisation introuvable',
        }),
      );

      try {
        await controller.updateFeature(makeCtx(), ORG_ID, {
          isFeatured: true,
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });

    it('propagation Error générique (service crash)', async () => {
      h.svc.updateFeature.mockRejectedValue(new Error('Audit write failed'));

      await expect(
        controller.updateFeature(makeCtx(), ORG_ID, { isFeatured: true }),
      ).rejects.toThrow('Audit write failed');
    });

    it('verify aucune autre méthode du service appelée', async () => {
      h.svc.updateFeature.mockResolvedValue(makeOrgResponse());

      await controller.updateFeature(makeCtx(), ORG_ID, { isFeatured: true });

      expect(h.svc.listForPlatform).not.toHaveBeenCalled();
      expect(h.svc.forceUnpublish).not.toHaveBeenCalled();
    });

    it('id propagé tel quel (pas de transformation)', async () => {
      h.svc.updateFeature.mockResolvedValue(makeOrgResponse());
      const customId = '00000000-0000-4000-8000-000000000999';

      await controller.updateFeature(makeCtx(), customId, {
        isFeatured: true,
      });

      expect(h.svc.updateFeature.mock.calls[0][1]).toBe(customId);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // FORCE UNPUBLISH — POST /v1/platform/organizations/:id/marketplace/unpublish
  // ══════════════════════════════════════════════════════════════════════════

  describe('forceUnpublish', () => {
    it('happy path — org publiée → retournée dépubliée', async () => {
      const expected = makeOrgResponse({
        isMarketplacePublic: false,
        slug: 'acme-cm', // slug conservé
        marketplacePublishedAt: '2026-06-01T00:00:00.000Z', // conservé
      });
      h.svc.forceUnpublish.mockResolvedValue(expected);

      const result = await controller.forceUnpublish(makeCtx(), ORG_ID, {
        reason: 'Contenu illicite signalé',
      });

      expect(h.svc.forceUnpublish).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.isMarketplacePublic).toBe(false);
      expect(result.slug).toBe('acme-cm'); // conservé
    });

    it('idempotent — org déjà unpublished → retournée inchangée', async () => {
      const expected = makeOrgResponse({
        isMarketplacePublic: false,
        slug: 'acme-cm',
      });
      h.svc.forceUnpublish.mockResolvedValue(expected);

      const result = await controller.forceUnpublish(makeCtx(), ORG_ID, {
        reason: 'Double retrait',
      });

      expect(result.isMarketplacePublic).toBe(false);
      // Le service écrit l'audit même en no-op, mais le controller ne le sait pas
      expect(h.svc.forceUnpublish).toHaveBeenCalled();
    });

    it('reason propagé tel quel — chaîne avec espaces/accents', async () => {
      h.svc.forceUnpublish.mockResolvedValue(
        makeOrgResponse({ isMarketplacePublic: false }),
      );
      const reason = 'Contenu illicite — décision de modération (accents éàù)';

      await controller.forceUnpublish(makeCtx(), ORG_ID, { reason });

      expect(h.svc.forceUnpublish.mock.calls[0][2]).toEqual({ reason });
    });

    it('verify service called with (ctx, id, dto) — ordre + référence', async () => {
      h.svc.forceUnpublish.mockResolvedValue(makeOrgResponse());
      const ctx = makeCtx();
      const dto = { reason: 'Test modération' };

      await controller.forceUnpublish(ctx, ORG_ID, dto);

      expect(h.svc.forceUnpublish).toHaveBeenCalledWith(ctx, ORG_ID, dto);
      expect(h.svc.forceUnpublish.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.forceUnpublish.mock.calls[0][1]).toBe(ORG_ID);
      expect(h.svc.forceUnpublish.mock.calls[0][2]).toBe(dto);
    });

    it('verify return passthrough — DTO OrganizationResponse complet', async () => {
      const expected = makeOrgResponse({
        isMarketplacePublic: false,
        isFeatured: true, // curation préservée
        sortOrder: 50,
        slug: 'acme-cm',
      });
      h.svc.forceUnpublish.mockResolvedValue(expected);

      const result = await controller.forceUnpublish(makeCtx(), ORG_ID, {
        reason: 'Test',
      });

      expect(result).toBe(expected);
      // Curation préservée
      expect(result.isFeatured).toBe(true);
      expect(result.sortOrder).toBe(50);
    });

    it('propagation NotFoundException (marketplace.organization_not_found)', async () => {
      h.svc.forceUnpublish.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.organization_not_found',
          message: 'Organisation introuvable',
        }),
      );

      try {
        await controller.forceUnpublish(makeCtx(), ORG_ID, {
          reason: 'Test',
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });

    it('propagation Error générique (service crash)', async () => {
      h.svc.forceUnpublish.mockRejectedValue(new Error('Audit write failed'));

      await expect(
        controller.forceUnpublish(makeCtx(), ORG_ID, { reason: 'Test' }),
      ).rejects.toThrow('Audit write failed');
    });

    it('verify aucune autre méthode du service appelée', async () => {
      h.svc.forceUnpublish.mockResolvedValue(makeOrgResponse());

      await controller.forceUnpublish(makeCtx(), ORG_ID, { reason: 'Test' });

      expect(h.svc.listForPlatform).not.toHaveBeenCalled();
      expect(h.svc.updateFeature).not.toHaveBeenCalled();
    });

    it('id propagé tel quel (pas de transformation)', async () => {
      h.svc.forceUnpublish.mockResolvedValue(makeOrgResponse());
      const customId = '00000000-0000-4000-8000-000000000aaa';

      await controller.forceUnpublish(makeCtx(), customId, {
        reason: 'Test',
      });

      expect(h.svc.forceUnpublish.mock.calls[0][1]).toBe(customId);
    });
  });

  describe('findById', () => {
    it('retourne le DTO plateforme enrichi sans le transformer', async () => {
      const expected = makePlatformOrgResponse({
        createdByName: 'Admin Example',
        taxAuthorityName: 'DGI',
      });
      h.svc.findByIdForPlatform.mockResolvedValue(expected);
      const ctx = makeCtx();

      const result = await controller.findById(ctx, ORG_ID);

      expect(result).toBe(expected);
      expect(h.svc.findByIdForPlatform).toHaveBeenCalledWith(ctx, ORG_ID);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Anti-régression — structure du controller
  // ══════════════════════════════════════════════════════════════════════════

  describe('anti-régression — structure du controller', () => {
    it('expose les handlers de la plateforme organizations', () => {
      const proto = Object.getOwnPropertyNames(
        PlatformOrganizationsController.prototype,
      ).filter((n) => n !== 'constructor');
      expect(proto.sort()).toEqual([
        'findById',
        'findFiscalYear',
        'findGrant',
        'findIdentifier',
        'findInvitation',
        'findMembership',
        'findVerification',
        'forceUnpublish',
        'list',
        'listFiscalYears',
        'listGrants',
        'listIdentifiers',
        'listInvitations',
        'listMemberships',
        'listOptions',
        'listRoles',
        'listVerifications',
        'updateFeature',
      ]);
    });

    it('expose le détail plateforme de l’organisation', () => {
      expect(controller.findById).toBeDefined();
    });

    it("n'expose PAS softClose (route admin org, pas plateforme)", () => {
      expect(
        (controller as unknown as Record<string, unknown>).softClose,
      ).toBeUndefined();
    });

    it("n'expose PAS publishMarketplace (route admin org, pas plateforme)", () => {
      expect(
        (controller as unknown as Record<string, unknown>).publishMarketplace,
      ).toBeUndefined();
    });
  });
});
