/**
 * Rôle : Tests unitaires de `PreviewInvitationUseCase`. Les deux
 * repositories (`InvitationsRepository`, `OrganizationsRepository`) et
 * `ConfigService` sont mockés via `vi.fn()` — aucune connexion DB,
 * aucun réseau.
 *
 * Stratégie :
 *   - Le HMAC est calculé en dur dans le test (avec le même secret que
 *     le mock de config) pour vérifier que le use-case transmet bien le
 *     bon hash à `findByTokenHash`.
 *   - L'horloge est figée (`vi.useFakeTimers`) pour les tests qui
 *     dépendent de l'expiration.
 *
 * Couverture exhaustive :
 *   - Constructeur : throw si hmacSecret absent ou < 32 chars
 *   - `execute` :
 *     - 404 si le hash ne correspond à aucune ligne
 *     - 410 si l'invitation est expirée / acceptée / révoquée (3 cas)
 *     - 404 si l'organisation émettrice est introuvable
 *     - happy path staff : roleCode non null, kind='staff'
 *     - happy path customer : roleCode null, kind='customer'
 *     - happy path supplier : roleCode null, kind='supplier'
 *     - utilise bien `findByTokenHash` (bypass) et `findByIdSystem` (bypass)
 *     - mappe `tradeName ?? legalName` pour displayName
 *     - `expiresAt` converti en ISO 8601
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/use-cases/preview-invitation.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import { GoneException, NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

import type { TenantContext } from '../../../database/tenant-context';
import type { InvitationsRow } from '../invitations/invitations.repository';
import type { OrganizationsRow } from '../organizations.repository';
import { PreviewInvitationUseCase } from './preview-invitation.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Secret de test (≥ 32 chars). */
const TEST_HMAC_SECRET =
  'test-hmac-secret-for-preview-invitation-use-case-32chars';

/** Contexte tenant anonyme. */
function makeCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

/** Row `invitations` minimale (défauts = invitation staff valide). */
function makeInvitationRow(
  overrides: Partial<InvitationsRow> = {},
): InvitationsRow {
  return {
    id: 'inv-uuid',
    organizationId: 'org-uuid',
    invitationKind: 'staff',
    inviteeEmail: 'amina@example.cm',
    inviteePhone: null,
    roleId: 'role-uuid',
    roleCode: 'accountant',
    periodFrom: null,
    periodTo: null,
    tokenHash: 'hash',
    invitedBy: 'admin-uuid',
    createdAt: new Date('2026-06-01T00:00:00Z'),
    expiresAt: new Date('2026-06-08T00:00:00Z'),
    acceptedAt: null,
    acceptedBy: null,
    revokedAt: null,
    ...overrides,
  };
}

/** Row `organizations` minimale. */
function makeOrgRow(
  overrides: Partial<OrganizationsRow> = {},
): OrganizationsRow {
  return {
    id: 'org-uuid',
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
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    closedAt: null,
    taxAuthorityId: null,
    taxCentreId: null,
    fiscalYearStartMonth: 1,
    accountPlanId: null,
    rowVersion: 1,
    slug: 'acme-cm',
    logoUrl: 'https://cdn.guc.cm/acme.png',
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
    marketplacePublishedAt: new Date('2026-02-01T00:00:00Z'),
    ...overrides,
  };
}

/** Harness avec les 2 repos + ConfigService mockés. */
interface Harness {
  invitations: { findByTokenHash: ReturnType<typeof vi.fn> };
  orgs: { findByIdSystem: ReturnType<typeof vi.fn> };
  config: { get: ReturnType<typeof vi.fn> };
}

function createHarness(): Harness {
  return {
    invitations: { findByTokenHash: vi.fn() },
    orgs: { findByIdSystem: vi.fn() },
    config: {
      get: vi.fn((key: string) => {
        if (key === 'fastapi.hmacSecret') return TEST_HMAC_SECRET;
        return undefined;
      }),
    },
  };
}

/** Recalcule le HMAC attendu pour un token donné. */
function expectedHash(token: string): string {
  return createHmac('sha256', TEST_HMAC_SECRET).update(token).digest('hex');
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PreviewInvitationUseCase', () => {
  let harness: Harness;

  beforeEach(() => {
    harness = createHarness();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Constructeur
  // ──────────────────────────────────────────────────────────────────────

  describe('constructeur', () => {
    it('throw si hmacSecret absent', () => {
      harness.config.get.mockReturnValue(undefined);
      expect(
        () =>
          new PreviewInvitationUseCase(
            harness.invitations as never,
            harness.orgs as never,
            harness.config as never,
          ),
      ).toThrow(/SERVICE_HMAC_SECRET/);
    });

    it('throw si hmacSecret < 32 chars', () => {
      harness.config.get.mockReturnValue('too-short');
      expect(
        () =>
          new PreviewInvitationUseCase(
            harness.invitations as never,
            harness.orgs as never,
            harness.config as never,
          ),
      ).toThrow(/< 32 caractères/);
    });

    it('happy : ne throw pas avec un secret valide', () => {
      expect(
        () =>
          new PreviewInvitationUseCase(
            harness.invitations as never,
            harness.orgs as never,
            harness.config as never,
          ),
      ).not.toThrow();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // execute()
  // ──────────────────────────────────────────────────────────────────────

  describe('execute', () => {
    let useCase: PreviewInvitationUseCase;

    beforeEach(() => {
      useCase = new PreviewInvitationUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
    });

    it('404 si le hash ne correspond à aucune invitation', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(null);

      await expect(useCase.execute(makeCtx(), 'unknown-token')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('utilise bien findByTokenHash avec le HMAC attendu', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(null);

      await useCase.execute(makeCtx(), 'my-raw-token').catch(() => undefined);

      expect(harness.invitations.findByTokenHash).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null }),
        expectedHash('my-raw-token'),
      );
    });

    it("410 si l'invitation est expirée", async () => {
      vi.useFakeTimers({
        now: new Date('2026-07-01T00:00:00Z'), // après expiresAt
        toFake: ['Date'],
      });
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ expiresAt: new Date('2026-06-08T00:00:00Z') }),
      );

      await expect(useCase.execute(makeCtx(), 'token')).rejects.toThrow(
        GoneException,
      );
    });

    it("410 si l'invitation est déjà acceptée", async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ acceptedAt: new Date('2026-06-05T00:00:00Z') }),
      );

      await expect(useCase.execute(makeCtx(), 'token')).rejects.toThrow(
        GoneException,
      );
    });

    it("410 si l'invitation est révoquée", async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ revokedAt: new Date('2026-06-05T00:00:00Z') }),
      );

      await expect(useCase.execute(makeCtx(), 'token')).rejects.toThrow(
        GoneException,
      );
    });

    it('410 avec code invitations.expired', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ revokedAt: new Date() }),
      );

      await expect(useCase.execute(makeCtx(), 'token')).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'invitations.expired' }),
      });
    });

    it("404 si l'organisation émettrice est introuvable", async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow(),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(null);

      await expect(useCase.execute(makeCtx(), 'token')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('utilise bien findByIdSystem (bypass RLS)', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow(),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());

      await useCase.execute(makeCtx(), 'token');

      expect(harness.orgs.findByIdSystem).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
      );
    });

    it('happy path staff : kind=staff, roleCode=accountant', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'staff',
          roleId: 'role-uuid',
          roleCode: 'accountant',
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());

      const result = await useCase.execute(makeCtx(), 'token');

      expect(result.kind).toBe('staff');
      expect(result.roleCode).toBe('accountant');
      expect(result.organizationName).toBe('Acme SARL');
      expect(result.organizationSlug).toBe('acme-cm');
      expect(result.organizationLogoUrl).toBe('https://cdn.guc.cm/acme.png');
    });

    it('happy path customer : kind=customer, roleCode=null', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'customer',
          roleId: null,
          roleCode: null,
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());

      const result = await useCase.execute(makeCtx(), 'token');

      expect(result.kind).toBe('customer');
      expect(result.roleCode).toBeNull();
    });

    it('happy path supplier : kind=supplier, roleCode=null', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'supplier',
          roleId: null,
          roleCode: null,
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());

      const result = await useCase.execute(makeCtx(), 'token');

      expect(result.kind).toBe('supplier');
      expect(result.roleCode).toBeNull();
    });

    it('préfère tradeName à legalName pour organizationName', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow(),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(
        makeOrgRow({ legalName: 'Acme SARL', tradeName: 'Acme Distribution' }),
      );

      const result = await useCase.execute(makeCtx(), 'token');

      expect(result.organizationName).toBe('Acme Distribution');
    });

    it('fallback legalName quand tradeName est null', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow(),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(
        makeOrgRow({ legalName: 'Acme SARL', tradeName: null }),
      );

      const result = await useCase.execute(makeCtx(), 'token');

      expect(result.organizationName).toBe('Acme SARL');
    });

    it('expiresAt converti en ISO 8601', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          expiresAt: new Date('2026-06-08T12:30:00Z'),
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());

      const result = await useCase.execute(makeCtx(), 'token');

      expect(result.expiresAt).toBe('2026-06-08T12:30:00.000Z');
    });

    it('passe les inviteeEmail/Phone du row au DTO', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          inviteeEmail: 'amina@example.cm',
          inviteePhone: '+237655000000',
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());

      const result = await useCase.execute(makeCtx(), 'token');

      expect(result.inviteeEmail).toBe('amina@example.cm');
      expect(result.inviteePhone).toBe('+237655000000');
    });
  });
});
