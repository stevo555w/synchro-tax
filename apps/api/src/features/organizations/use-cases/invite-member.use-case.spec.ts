/**
 * Rôle : Tests unitaires de `InviteMemberUseCase`. Les deux
 * repositories (`InvitationsRepository`, `OrganizationsRepository`) et
 * `ConfigService` sont mockés via `vi.fn()` — aucune connexion DB,
 * aucun réseau.
 *
 * Stratégie :
 *   - Un **harness** expose les deux repos mockés (`invitations`,
 *     `orgs`) et un `ConfigService` dont `get()` est configurable.
 *   - Le HMAC est calculé en dur dans le test (avec le même secret que
 *     le mock de config) pour vérifier que le `tokenHash` transmis au
 *     repo correspond bien à `HMAC-SHA256(token)`.
 *   - L'horloge est figée via `vi.useFakeTimers({ toFake: ['Date'] })`
 *     pour rendre déterministes les assertions sur `expiresAt`.
 *
 * Couverture exhaustive :
 *   - **Constructeur** :
 *     - throw si `fastapi.hmacSecret` absent
 *     - throw si `fastapi.hmacSecret` < 32 caractères
 *     - throw si `web.publicUrl` absent
 *     - happy path : ne throw pas avec config valide
 *     - strip trailing slash sur `web.publicUrl` (testé via previewUrl)
 *   - **Garde-fous** :
 *     - 500 si `organizationId` absent
 *     - 500 si `userId` absent
 *   - **Organisation** :
 *     - 404 si org introuvable ou fermée
 *   - **Défenses `kind ↔ roleId`** (Zod l'a validé, on re-vérifie) :
 *     - 400 si `kind='staff'` sans `roleId`
 *     - 400 si `kind='customer'` avec `roleId`
 *     - 400 si `kind='supplier'` avec `roleId`
 *   - **Rôle (`kind='staff'`)** :
 *     - 404 si rôle introuvable ou d'une autre org
 *     - 400 si rôle scope='platform'
 *     - pas d'appel `findRoleInOrg` pour `kind='customer'|'supplier'`
 *   - **Anti-doublon** :
 *     - 409 si invitation pending existe (email ou phone)
 *     - appel `findPendingByOrgAndContact` avec (orgId, email, phone)
 *     - passe si aucune pending
 *   - **Happy paths** :
 *     - staff : tous les checks, INSERT avec les bons args
 *     - customer : pas de validation rôle
 *     - supplier : pas de validation rôle
 *   - **Token** :
 *     - format `inv_<43 chars base64url>`
 *     - `tokenHash = HMAC-SHA256(token, secret)` (round-trip)
 *     - `token` n'apparaît PAS dans `invitations.create` (seul le hash)
 *   - **expiresAt** : maintenant + `expiresInSeconds` secondes
 *   - **previewUrl** : `{webPublicUrl}/{fr}/invitations/{token}`
 *   - **Response** : tous les champs présents, null-ifiés si absents
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/use-cases/invite-member.use-case.ts`
 *   - `vitest` (describe, it, expect, vi, beforeEach, afterEach)
 *   - `node:crypto` (createHmac — pour l'assertion round-trip du hash)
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
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { InvitationsRow } from '../invitations/invitations.repository';
import type { OrganizationsRow } from '../organizations.repository';
import { InviteMemberUseCase } from './invite-member.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Secret HMAC de test (≥ 32 chars). */
const TEST_HMAC_SECRET = 'test-hmac-secret-for-invite-member-use-case-32chars';

/** URL frontend de test. */
const TEST_WEB_URL = 'https://guc.cm';

/**
 * Contexte tenant complet (org-scoped). Les tests de garde-fou
 * surchargent `organizationId` ou `userId` à `null`.
 */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['members.read', 'members.manage']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** DTO par défaut pour `kind='staff'` — surchargé par test. */
function makeStaffDto(
  overrides: Partial<Parameters<InviteMemberUseCase['execute']>[1]> = {},
) {
  return {
    invitationKind: 'staff' as const,
    inviteeEmail: 'amina@example.cm',
    roleId: 'role-uuid',
    expiresInSeconds: 7 * 24 * 3600, // 7 j
    ...overrides,
  };
}

/** DTO par défaut pour `kind='customer'` — surchargé par test. */
function makeCustomerDto(
  overrides: Partial<Parameters<InviteMemberUseCase['execute']>[1]> = {},
) {
  return {
    invitationKind: 'customer' as const,
    inviteeEmail: 'amina@example.cm',
    expiresInSeconds: 7 * 24 * 3600,
    ...overrides,
  };
}

/** Row `organizations` minimale — non fermée par défaut. */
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
    closedBy: null,
    closedReason: null,
    taxAuthorityId: null,
    taxCentreId: null,
    fiscalYearStartMonth: 1,
    accountPlanId: null,
    rowVersion: 1,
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

/** Row `invitations` minimale (retour de `create`). */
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
    tokenHash: 'placeholder-hash',
    invitedBy: 'admin-uuid',
    createdAt: new Date('2026-06-15T12:00:00Z'),
    expiresAt: new Date('2026-06-22T12:00:00Z'),
    acceptedAt: null,
    acceptedBy: null,
    revokedAt: null,
    ...overrides,
  };
}

/** Harness : 2 repos mockés + ConfigService configurable. */
interface Harness {
  invitations: {
    create: ReturnType<typeof vi.fn>;
    findPendingByOrgAndContact: ReturnType<typeof vi.fn>;
    findRoleInOrg: ReturnType<typeof vi.fn>;
  };
  orgs: {
    findById: ReturnType<typeof vi.fn>;
  };
  config: {
    get: ReturnType<typeof vi.fn>;
  };
}

function createHarness(configOverrides: Record<string, unknown> = {}): Harness {
  const defaults = {
    'fastapi.hmacSecret': TEST_HMAC_SECRET,
    'web.publicUrl': TEST_WEB_URL,
  };
  return {
    invitations: {
      create: vi.fn(),
      findPendingByOrgAndContact: vi.fn(),
      findRoleInOrg: vi.fn(),
    },
    orgs: { findById: vi.fn() },
    config: {
      get: vi.fn(
        (key: 'fastapi.hmacSecret' | 'web.publicUrl') =>
          configOverrides[key] ?? defaults[key],
      ),
    },
  };
}

/** Recalcule le HMAC attendu pour un token (round-trip). */
function expectedHash(token: string): string {
  return createHmac('sha256', TEST_HMAC_SECRET)
    .update(token, 'utf-8')
    .digest('hex');
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('InviteMemberUseCase', () => {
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
    it('throw si fastapi.hmacSecret absent', () => {
      harness = createHarness({ 'fastapi.hmacSecret': undefined });
      expect(
        () =>
          new InviteMemberUseCase(
            harness.invitations as never,
            harness.orgs as never,
            harness.config as never,
          ),
      ).toThrow(/SERVICE_HMAC_SECRET/);
    });

    it('throw si fastapi.hmacSecret < 32 chars', () => {
      harness = createHarness({ 'fastapi.hmacSecret': 'too-short' });
      expect(
        () =>
          new InviteMemberUseCase(
            harness.invitations as never,
            harness.orgs as never,
            harness.config as never,
          ),
      ).toThrow(/< 32 caractères/);
    });

    it('throw si web.publicUrl absent', () => {
      harness = createHarness({ 'web.publicUrl': undefined });
      expect(
        () =>
          new InviteMemberUseCase(
            harness.invitations as never,
            harness.orgs as never,
            harness.config as never,
          ),
      ).toThrow(/WEB_PUBLIC_URL/);
    });

    it('happy : ne throw pas avec une config valide', () => {
      expect(
        () =>
          new InviteMemberUseCase(
            harness.invitations as never,
            harness.orgs as never,
            harness.config as never,
          ),
      ).not.toThrow();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Garde-fous contexte
  // ──────────────────────────────────────────────────────────────────────

  describe('garde-fous contexte', () => {
    let useCase: InviteMemberUseCase;

    beforeEach(() => {
      useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
    });

    it('500 si organizationId absent', async () => {
      await expect(
        useCase.execute(makeCtx({ organizationId: null }), makeStaffDto()),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.orgs.findById).not.toHaveBeenCalled();
    });

    it('500 si userId absent', async () => {
      await expect(
        useCase.execute(makeCtx({ userId: null }), makeStaffDto()),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.orgs.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Organisation introuvable ou fermée
  // ──────────────────────────────────────────────────────────────────────

  describe('organisation', () => {
    let useCase: InviteMemberUseCase;

    beforeEach(() => {
      useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
    });

    it('404 si org introuvable', async () => {
      harness.orgs.findById.mockResolvedValue(null);
      await expect(useCase.execute(makeCtx(), makeStaffDto())).rejects.toThrow(
        NotFoundException,
      );
      expect(harness.invitations.create).not.toHaveBeenCalled();
    });

    it('404 avec code organizations.not_found_or_closed', async () => {
      harness.orgs.findById.mockResolvedValue(null);
      await expect(
        useCase.execute(makeCtx(), makeStaffDto()),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'organizations.not_found_or_closed',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Défenses kind ↔ roleId (Zod l'a déjà validé, on re-vérifie)
  // ──────────────────────────────────────────────────────────────────────

  describe('défenses kind ↔ roleId', () => {
    let useCase: InviteMemberUseCase;

    beforeEach(() => {
      useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
    });

    it('400 si kind=staff sans roleId', async () => {
      await expect(
        useCase.execute(
          makeCtx(),
          makeStaffDto({ roleId: null, inviteeEmail: 'a@b.cm' }),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(harness.invitations.create).not.toHaveBeenCalled();
    });

    it('400 si kind=customer avec roleId', async () => {
      await expect(
        useCase.execute(
          makeCtx(),
          makeCustomerDto({ roleId: 'should-not-be-here' }),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(harness.invitations.findRoleInOrg).not.toHaveBeenCalled();
    });

    it('400 si kind=supplier avec roleId', async () => {
      await expect(
        useCase.execute(makeCtx(), {
          invitationKind: 'supplier',
          inviteeEmail: 'a@b.cm',
          roleId: 'should-not-be-here',
          expiresInSeconds: 3600,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Validation du rôle (kind=staff uniquement)
  // ──────────────────────────────────────────────────────────────────────

  describe('rôle (kind=staff)', () => {
    let useCase: InviteMemberUseCase;

    beforeEach(() => {
      useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
    });

    it("404 si rôle introuvable (ou d'une autre org)", async () => {
      harness.invitations.findRoleInOrg.mockResolvedValue(null);
      await expect(useCase.execute(makeCtx(), makeStaffDto())).rejects.toThrow(
        NotFoundException,
      );
      expect(harness.invitations.create).not.toHaveBeenCalled();
    });

    it('404 avec code roles.not_found_or_wrong_scope', async () => {
      harness.invitations.findRoleInOrg.mockResolvedValue(null);
      await expect(
        useCase.execute(makeCtx(), makeStaffDto()),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'roles.not_found_or_wrong_scope',
        }),
      });
    });

    it('400 si role scope="platform"', async () => {
      harness.invitations.findRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'platform_admin',
        scopeKind: 'platform',
      });
      await expect(useCase.execute(makeCtx(), makeStaffDto())).rejects.toThrow(
        BadRequestException,
      );
      expect(harness.invitations.create).not.toHaveBeenCalled();
    });

    it('400 avec code invitations.platform_role_forbidden', async () => {
      harness.invitations.findRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'platform_admin',
        scopeKind: 'platform',
      });
      await expect(
        useCase.execute(makeCtx(), makeStaffDto()),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'invitations.platform_role_forbidden',
        }),
      });
    });

    it("n'appelle PAS findRoleInOrg pour kind=customer|supplier", async () => {
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(null);
      harness.invitations.create.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'customer',
          roleId: null,
          roleCode: null,
        }),
      );

      await useCase.execute(makeCtx(), makeCustomerDto());

      expect(harness.invitations.findRoleInOrg).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-doublon
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-doublon', () => {
    let useCase: InviteMemberUseCase;

    beforeEach(() => {
      useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.invitations.findRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
    });

    it('409 si invitation pending existe (email)', async () => {
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(
        makeInvitationRow({ expiresAt: new Date('2026-07-01T00:00:00Z') }),
      );
      await expect(useCase.execute(makeCtx(), makeStaffDto())).rejects.toThrow(
        ConflictException,
      );
      expect(harness.invitations.create).not.toHaveBeenCalled();
    });

    it('409 avec code invitations.duplicate_pending', async () => {
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(
        makeInvitationRow(),
      );
      await expect(
        useCase.execute(makeCtx(), makeStaffDto()),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'invitations.duplicate_pending',
        }),
      });
    });

    it('appelle findPendingByOrgAndContact avec (orgId, email, phone)', async () => {
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(null);
      harness.invitations.create.mockResolvedValue(makeInvitationRow());

      await useCase.execute(
        makeCtx(),
        makeStaffDto({
          inviteeEmail: 'a@b.cm',
          inviteePhone: '+237655000000',
        }),
      );

      expect(
        harness.invitations.findPendingByOrgAndContact,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-uuid' }),
        'org-uuid',
        'a@b.cm',
        '+237655000000',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy paths
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path kind=staff', () => {
    let useCase: InviteMemberUseCase;

    beforeEach(() => {
      vi.useFakeTimers({
        now: new Date('2026-06-15T12:00:00Z'),
        toFake: ['Date'],
      });
      useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.invitations.findRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(null);
      harness.invitations.create.mockImplementation(async (_ctx, input) =>
        makeInvitationRow({
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          invitationKind: input.invitationKind,
          inviteeEmail: input.inviteeEmail,
          inviteePhone: input.inviteePhone,
          roleId: input.roleId,
          periodFrom: input.periodFrom,
          periodTo: input.periodTo,
        }),
      );
    });

    it('passe les bons args à invitations.create', async () => {
      await useCase.execute(
        makeCtx(),
        makeStaffDto({ periodFrom: '2026-01-01', periodTo: '2026-12-31' }),
      );

      expect(harness.invitations.create).toHaveBeenCalledTimes(1);
      const createArgs = harness.invitations.create.mock.calls[0][1];
      expect(createArgs).toMatchObject({
        organizationId: 'org-uuid',
        invitationKind: 'staff',
        inviteeEmail: 'amina@example.cm',
        inviteePhone: null,
        roleId: 'role-uuid',
        periodFrom: '2026-01-01',
        periodTo: '2026-12-31',
        invitedBy: 'admin-uuid',
      });
    });

    it("le token en clair n'est PAS passé à create (seul le hash)", async () => {
      const result = await useCase.execute(makeCtx(), makeStaffDto());

      const createArgs = harness.invitations.create.mock.calls[0][1];
      // La colonne stockée est `tokenHash`, pas `token`
      expect(createArgs).not.toHaveProperty('token');
      expect(createArgs.tokenHash).not.toBe(result.token);
    });

    it('token format inv_<43 base64url chars>', async () => {
      const result = await useCase.execute(makeCtx(), makeStaffDto());
      // 4 chars préfixe + 43 chars base64url
      expect(result.token).toMatch(/^inv_[A-Za-z0-9_-]{43}$/);
    });

    it('tokenHash = HMAC-SHA256(token, secret) — round-trip', async () => {
      const result = await useCase.execute(makeCtx(), makeStaffDto());
      const createArgs = harness.invitations.create.mock.calls[0][1];
      expect(createArgs.tokenHash).toBe(expectedHash(result.token));
    });

    it('expiresAt = now + 7 jours (fake timers)', async () => {
      await useCase.execute(makeCtx(), makeStaffDto());
      const createArgs = harness.invitations.create.mock.calls[0][1];
      expect(createArgs.expiresAt.toISOString()).toBe(
        '2026-06-22T12:00:00.000Z',
      );
    });

    it('response contient tous les champs attendus', async () => {
      const result = await useCase.execute(makeCtx(), makeStaffDto());

      expect(result).toEqual({
        invitationId: 'inv-uuid',
        organizationId: 'org-uuid',
        kind: 'staff',
        inviteeEmail: 'amina@example.cm',
        inviteePhone: null,
        expiresAt: '2026-06-22T12:00:00.000Z',
        token: expect.stringMatching(/^inv_/),
        previewUrl: expect.stringMatching(
          /^https:\/\/guc\.cm\/fr\/invitations\/inv_/,
        ),
      });
    });

    it('previewUrl = {webPublicUrl}/fr/invitations/{token}', async () => {
      const result = await useCase.execute(makeCtx(), makeStaffDto());
      expect(result.previewUrl).toBe(
        `https://guc.cm/fr/invitations/${result.token}`,
      );
    });
  });

  describe('happy path kind=customer', () => {
    let useCase: InviteMemberUseCase;

    beforeEach(() => {
      vi.useFakeTimers({
        now: new Date('2026-06-15T12:00:00Z'),
        toFake: ['Date'],
      });
      useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(null);
      harness.invitations.create.mockImplementation(async (_ctx, input) =>
        makeInvitationRow({
          invitationKind: input.invitationKind,
          inviteeEmail: input.inviteeEmail,
          inviteePhone: input.inviteePhone,
          roleId: null,
          roleCode: null,
          expiresAt: input.expiresAt,
          tokenHash: input.tokenHash,
        }),
      );
    });

    it('kind=customer sans rôle : INSERT avec roleId=null', async () => {
      await useCase.execute(makeCtx(), makeCustomerDto());

      const createArgs = harness.invitations.create.mock.calls[0][1];
      expect(createArgs.roleId).toBeNull();
      expect(createArgs.invitationKind).toBe('customer');
    });

    it("kind=supplier : pas d'appel findRoleInOrg", async () => {
      harness.invitations.create.mockResolvedValue(
        makeInvitationRow({ invitationKind: 'supplier', roleId: null }),
      );
      await useCase.execute(makeCtx(), {
        invitationKind: 'supplier',
        inviteeEmail: 'supplier@example.cm',
        expiresInSeconds: 3600,
      });
      expect(harness.invitations.findRoleInOrg).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // previewUrl : trailing slash strip
  // ──────────────────────────────────────────────────────────────────────

  describe('previewUrl — trailing slash strip', () => {
    it('https://guc.cm/ → previewUrl sans double slash', async () => {
      harness = createHarness({ 'web.publicUrl': 'https://guc.cm/' });
      const useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.invitations.findRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(null);
      harness.invitations.create.mockImplementation(async (_ctx, input) =>
        makeInvitationRow({ tokenHash: input.tokenHash }),
      );

      const result = await useCase.execute(makeCtx(), makeStaffDto());
      expect(result.previewUrl).toMatch(/^https:\/\/guc\.cm\/fr\//);
      expect(result.previewUrl).not.toContain('//fr');
    });

    it('https://guc.cm/// (multi-slash) → strip complet', async () => {
      harness = createHarness({ 'web.publicUrl': 'https://guc.cm///' });
      const useCase = new InviteMemberUseCase(
        harness.invitations as never,
        harness.orgs as never,
        harness.config as never,
      );
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.invitations.findRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
      harness.invitations.findPendingByOrgAndContact.mockResolvedValue(null);
      harness.invitations.create.mockImplementation(async (_ctx, input) =>
        makeInvitationRow({ tokenHash: input.tokenHash }),
      );

      const result = await useCase.execute(makeCtx(), makeStaffDto());
      expect(result.previewUrl).toMatch(/^https:\/\/guc\.cm\/fr\//);
    });
  });
});
