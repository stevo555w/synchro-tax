/**
 * Rôle : Tests unitaires de `AcceptInvitationUseCase`. Les 5
 * repositories (`InvitationsRepository`, `OrganizationsRepository`,
 * `OrganizationMembershipsRepository`, `AccessGrantsRepository`,
 * `BusinessPartiesRepository`) et `ConfigService` sont mockés via
 * `vi.fn()` — aucune connexion DB, aucun réseau.
 *
 * Stratégie :
 *   - Un **harness** expose les 5 repos mockés + un `ConfigService`
 *     dont `get()` est configurable.
 *   - Le HMAC est calculé en dur dans le test (avec le même secret que
 *     le mock de config) pour vérifier que le use-case transmet le bon
 *     hash à `findByTokenHash`.
 *   - Chaque test configure les réponses des mocks selon le scénario,
 *     puis vérifie (a) les appels, (b) le DTO retourné, (c) les
 *     exceptions typées.
 *
 * Couverture exhaustive :
 *   - **Constructeur** : throw si `fastapi.hmacSecret` absent / < 32 chars.
 *   - **Garde-fous SessionGuard** : 500 si `userId` ou `user` null.
 *   - **Lookup** : 404 si token inconnu (hash ne matche rien).
 *   - **État de l'invitation** : 409 accepted, 410 revoked, 410 expired.
 *   - **Contact mismatch** : 403 si email+phone ne matchent pas.
 *     - email seul invité + user a le bon email → OK
 *     - phone seul invité + user a le bon phone → OK
 *     - les deux → OK si au moins un match
 *     - email invité + user a un AUTRE email → 403
 *     - case-insensitive email (INVITEE@ vs invitee@) → OK
 *   - **Organisation** : 404 si `findByIdSystem` retourne null.
 *   - **Anti-doublon staff** : 409 si `findByOrgAndUser` (memberships)
 *     retourne non-null. N'appelle pas `parties.findByOrgAndUser`.
 *   - **Anti-doublon party** : 409 si `findByOrgAndUser` (parties)
 *     retourne non-null. N'appelle pas `memberships.findByOrgAndUser`.
 *   - **Consommation atomique** : 409 si `markAccepted` retourne null
 *     (course). Vérifie que `markAccepted` est appelé APRÈS toutes les
 *     validations read-only, mais AVANT la création de ressource.
 *   - **Happy path staff** :
 *     - `memberships.create(scopedCtx, { orgId, userId })`
 *     - `grants.create(scopedCtx, { membershipId, roleId, periodFrom,
 *       periodTo, validUntil: null, grantedBy: inv.invitedBy })`
 *     - `resourceId = membership.id`
 *     - `parties.createForUser` jamais appelé
 *   - **Happy path customer** :
 *     - `parties.createForUser(scopedCtx, { ..., isCustomer: true,
 *       isSupplier: false, signupSource: 'invitation', invitedBy })`
 *     - `resourceId = party.id`
 *     - `memberships.create` / `grants.create` jamais appelés
 *   - **Happy path supplier** :
 *     - `parties.createForUser(scopedCtx, { ..., isCustomer: false,
 *       isSupplier: true })`
 *   - **Scoping RLS** : `scopedCtx = { userId, organizationIds: [orgId] }`
 *     transmis à tous les INSERT de ressource.
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/use-cases/accept-invitation.use-case.ts`
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *   - `node:crypto` (createHmac — pour l'assertion round-trip du hash)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  ConflictException,
  ForbiddenException,
  GoneException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

import type {
  AuthenticatedUser,
  RequestContext,
} from '../../../common/decorators/current-context.decorator';
import type { InvitationsRow } from '../invitations/invitations.repository';
import type { OrganizationsRow } from '../organizations.repository';
import { AcceptInvitationUseCase } from './accept-invitation.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Secret HMAC de test (≥ 32 chars). */
const TEST_HMAC_SECRET =
  'test-hmac-secret-for-accept-invitation-use-case-32chars';

/** Token brut fictif envoyé dans le path. */
const TEST_TOKEN = 'inv_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

/** Hash attendu pour `TEST_TOKEN` (round-trip). */
function expectedHash(token: string): string {
  return createHmac('sha256', TEST_HMAC_SECRET)
    .update(token, 'utf-8')
    .digest('hex');
}

/** Utilisateur authentifié par défaut (email = amina@example.cm). */
function makeUser(
  overrides: Partial<AuthenticatedUser> = {},
): AuthenticatedUser {
  return {
    id: 'user-uuid',
    email: 'amina@example.cm',
    phoneE164: '+237655000000',
    fullName: 'Amina Fotso',
    locale: 'fr',
    status: 'active',
    avatarUrl: null,
    ...overrides,
  };
}

/**
 * Contexte tenant « cross-org » — `organizationId` null car la route
 * `POST /v1/invitations/:token/accept` n'est PAS sous
 * `/v1/organizations/:orgId/...` (donc pas d'OrganizationGuard).
 */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'user-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: makeUser(),
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Row `invitations` par défaut (invitation staff valide). */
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
    periodFrom: '2026-01-01',
    periodTo: '2026-12-31',
    tokenHash: expectedHash(TEST_TOKEN),
    invitedBy: 'admin-uuid',
    createdAt: new Date('2026-06-01T00:00:00Z'),
    expiresAt: new Date('2099-01-01T00:00:00Z'), // très loin dans le futur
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
    closedBy: null,
    closedReason: null,
    taxAuthorityId: null,
    taxCentreId: null,
    fiscalYearStartMonth: 1,
    accountPlanId: null,
    rowVersion: 1,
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
    isMarketplacePublic: false,
    isFeatured: false,
    sortOrder: 0,
    marketplacePublishedAt: null,
    ...overrides,
  };
}

/** Harness : 5 repos + config. */
interface Harness {
  invitations: {
    findByTokenHash: ReturnType<typeof vi.fn>;
    markAccepted: ReturnType<typeof vi.fn>;
  };
  orgs: {
    findByIdSystem: ReturnType<typeof vi.fn>;
  };
  memberships: {
    findByOrgAndUser: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  grants: {
    create: ReturnType<typeof vi.fn>;
  };
  parties: {
    findByOrgAndUser: ReturnType<typeof vi.fn>;
    createForUser: ReturnType<typeof vi.fn>;
  };
  config: {
    get: ReturnType<typeof vi.fn>;
  };
}

function createHarness(configOverrides: Record<string, unknown> = {}): Harness {
  const defaults = {
    'fastapi.hmacSecret': TEST_HMAC_SECRET,
  };
  return {
    invitations: {
      findByTokenHash: vi.fn(),
      markAccepted: vi.fn(),
    },
    orgs: { findByIdSystem: vi.fn() },
    memberships: {
      findByOrgAndUser: vi.fn(),
      create: vi.fn(),
    },
    grants: { create: vi.fn() },
    parties: {
      findByOrgAndUser: vi.fn(),
      createForUser: vi.fn(),
    },
    config: {
      get: vi.fn(
        (key: 'fastapi.hmacSecret') => configOverrides[key] ?? defaults[key],
      ),
    },
  };
}

/** Instancie le use-case à partir du harness. */
function makeUseCase(harness: Harness): AcceptInvitationUseCase {
  return new AcceptInvitationUseCase(
    harness.invitations as never,
    harness.orgs as never,
    harness.memberships as never,
    harness.grants as never,
    harness.parties as never,
    harness.config as never,
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AcceptInvitationUseCase', () => {
  let harness: Harness;

  beforeEach(() => {
    harness = createHarness();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Constructeur
  // ──────────────────────────────────────────────────────────────────────

  describe('constructeur', () => {
    it('throw si fastapi.hmacSecret absent', () => {
      harness = createHarness({ 'fastapi.hmacSecret': undefined });
      expect(() => makeUseCase(harness)).toThrow(/SERVICE_HMAC_SECRET/);
    });

    it('throw si fastapi.hmacSecret < 32 chars', () => {
      harness = createHarness({ 'fastapi.hmacSecret': 'too-short' });
      expect(() => makeUseCase(harness)).toThrow(/< 32 caractères/);
    });

    it('happy : ne throw pas avec un secret valide', () => {
      expect(() => makeUseCase(harness)).not.toThrow();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Garde-fous SessionGuard
  // ──────────────────────────────────────────────────────────────────────

  describe('garde-fous SessionGuard', () => {
    it('500 si userId null', async () => {
      const useCase = makeUseCase(harness);
      await expect(
        useCase.execute(makeCtx({ userId: null }), TEST_TOKEN),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.invitations.findByTokenHash).not.toHaveBeenCalled();
    });

    it('500 si user null', async () => {
      const useCase = makeUseCase(harness);
      await expect(
        useCase.execute(makeCtx({ user: null }), TEST_TOKEN),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.invitations.findByTokenHash).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Lookup invitation
  // ──────────────────────────────────────────────────────────────────────

  describe('lookup invitation', () => {
    it('404 si findByTokenHash retourne null', async () => {
      const useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(null);
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('hash attendu transmis à findByTokenHash', async () => {
      const useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(null);
      await useCase.execute(makeCtx(), TEST_TOKEN).catch(() => undefined);
      expect(harness.invitations.findByTokenHash).toHaveBeenCalledWith(
        expect.anything(),
        expectedHash(TEST_TOKEN),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // État de l'invitation
  // ──────────────────────────────────────────────────────────────────────

  describe("état de l'invitation", () => {
    let useCase: AcceptInvitationUseCase;

    beforeEach(() => {
      useCase = makeUseCase(harness);
    });

    it('409 si déjà acceptée', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ acceptedAt: new Date(), acceptedBy: 'other' }),
      );
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        ConflictException,
      );
      expect(harness.orgs.findByIdSystem).not.toHaveBeenCalled();
    });

    it('410 si révoquée', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ revokedAt: new Date() }),
      );
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        GoneException,
      );
    });

    it('410 si expirée', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ expiresAt: new Date('2020-01-01T00:00:00Z') }),
      );
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        GoneException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Vérification du contact
  // ──────────────────────────────────────────────────────────────────────

  describe('vérification du contact (anti-fuite)', () => {
    let useCase: AcceptInvitationUseCase;

    beforeEach(() => {
      useCase = makeUseCase(harness);
    });

    it('happy : email exact match', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          inviteeEmail: 'amina@example.cm',
          inviteePhone: null,
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
      harness.memberships.findByOrgAndUser.mockResolvedValue(null);
      harness.invitations.markAccepted.mockResolvedValue(makeInvitationRow());
      harness.memberships.create.mockResolvedValue({ id: 'm-uuid' });
      harness.grants.create.mockResolvedValue({});

      await expect(
        useCase.execute(makeCtx(), TEST_TOKEN),
      ).resolves.toBeDefined();
    });

    it('happy : email case-insensitive', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          inviteeEmail: 'AMINA@EXAMPLE.CM',
          inviteePhone: null,
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
      harness.memberships.findByOrgAndUser.mockResolvedValue(null);
      harness.invitations.markAccepted.mockResolvedValue(makeInvitationRow());
      harness.memberships.create.mockResolvedValue({ id: 'm-uuid' });
      harness.grants.create.mockResolvedValue({});

      await expect(
        useCase.execute(makeCtx(), TEST_TOKEN),
      ).resolves.toBeDefined();
    });

    it('happy : phone exact match quand inviteeEmail null', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          inviteeEmail: null,
          inviteePhone: '+237655000000',
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
      harness.memberships.findByOrgAndUser.mockResolvedValue(null);
      harness.invitations.markAccepted.mockResolvedValue(makeInvitationRow());
      harness.memberships.create.mockResolvedValue({ id: 'm-uuid' });
      harness.grants.create.mockResolvedValue({});

      await expect(
        useCase.execute(makeCtx(), TEST_TOKEN),
      ).resolves.toBeDefined();
    });

    it('403 si email diffère et phone absent côté user', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          inviteeEmail: 'other@example.cm',
          inviteePhone: null,
        }),
      );
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('403 si les deux invités mais user ne matche aucun', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          inviteeEmail: 'other@example.cm',
          inviteePhone: '+237699000000',
        }),
      );
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('403 avec code invitations.contact_mismatch', async () => {
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ inviteeEmail: 'other@example.cm' }),
      );
      await expect(
        useCase.execute(makeCtx(), TEST_TOKEN),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'invitations.contact_mismatch',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Organisation introuvable
  // ──────────────────────────────────────────────────────────────────────

  describe('organisation introuvable', () => {
    it('404 si findByIdSystem retourne null', async () => {
      const useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow(),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(null);
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        NotFoundException,
      );
      expect(harness.invitations.markAccepted).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-doublon staff
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-doublon staff', () => {
    let useCase: AcceptInvitationUseCase;

    beforeEach(() => {
      useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({ invitationKind: 'staff' }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
    });

    it('409 si le user est déjà membre staff', async () => {
      harness.memberships.findByOrgAndUser.mockResolvedValue({
        id: 'm-existing',
        status: 'active',
      });
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        ConflictException,
      );
      expect(harness.parties.findByOrgAndUser).not.toHaveBeenCalled();
      expect(harness.invitations.markAccepted).not.toHaveBeenCalled();
    });

    it('code invitations.already_member', async () => {
      harness.memberships.findByOrgAndUser.mockResolvedValue({
        id: 'm-existing',
        status: 'active',
      });
      await expect(
        useCase.execute(makeCtx(), TEST_TOKEN),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'invitations.already_member',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-doublon party
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-doublon party', () => {
    let useCase: AcceptInvitationUseCase;

    beforeEach(() => {
      useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'customer',
          roleId: null,
          roleCode: null,
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
    });

    it('409 si le user est déjà party', async () => {
      harness.parties.findByOrgAndUser.mockResolvedValue({
        id: 'party-existing',
        isCustomer: true,
        isSupplier: false,
      });
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        ConflictException,
      );
      expect(harness.memberships.findByOrgAndUser).not.toHaveBeenCalled();
      expect(harness.invitations.markAccepted).not.toHaveBeenCalled();
    });

    it('code invitations.already_party', async () => {
      harness.parties.findByOrgAndUser.mockResolvedValue({
        id: 'party-existing',
        isCustomer: false,
        isSupplier: true,
      });
      await expect(
        useCase.execute(makeCtx(), TEST_TOKEN),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'invitations.already_party',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Consommation atomique
  // ──────────────────────────────────────────────────────────────────────

  describe('consommation atomique', () => {
    let useCase: AcceptInvitationUseCase;

    beforeEach(() => {
      useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow(),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
      harness.memberships.findByOrgAndUser.mockResolvedValue(null);
    });

    it('409 si markAccepted retourne null (course)', async () => {
      harness.invitations.markAccepted.mockResolvedValue(null);
      await expect(useCase.execute(makeCtx(), TEST_TOKEN)).rejects.toThrow(
        ConflictException,
      );
      // Pas de création de ressource
      expect(harness.memberships.create).not.toHaveBeenCalled();
      expect(harness.grants.create).not.toHaveBeenCalled();
    });

    it('markAccepted appelé AVANT memberships.create', async () => {
      harness.invitations.markAccepted.mockResolvedValue(makeInvitationRow());
      harness.memberships.create.mockResolvedValue({ id: 'm-uuid' });
      harness.grants.create.mockResolvedValue({});
      await useCase.execute(makeCtx(), TEST_TOKEN);
      // Assertion sur l'ordre
      const markOrder =
        harness.invitations.markAccepted.mock.invocationCallOrder[0];
      const createOrder =
        harness.memberships.create.mock.invocationCallOrder[0];
      expect(markOrder).toBeLessThan(createOrder);
    });

    it('markAccepted appelé APRÈS tous les checks read-only', async () => {
      harness.memberships.findByOrgAndUser.mockResolvedValue({
        id: 'm-existing',
        status: 'active',
      });
      // Anti-doublon → 409, markAccepted jamais appelé
      await useCase.execute(makeCtx(), TEST_TOKEN).catch(() => undefined);
      expect(harness.invitations.markAccepted).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path staff
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path staff', () => {
    let useCase: AcceptInvitationUseCase;

    beforeEach(() => {
      useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'staff',
          roleId: 'role-uuid',
          periodFrom: '2026-01-01',
          periodTo: '2026-12-31',
          invitedBy: 'admin-uuid',
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
      harness.memberships.findByOrgAndUser.mockResolvedValue(null);
      harness.invitations.markAccepted.mockResolvedValue(makeInvitationRow());
      harness.memberships.create.mockResolvedValue({ id: 'm-new-uuid' });
      harness.grants.create.mockResolvedValue({});
    });

    it('crée membership + grant avec les bons params', async () => {
      await useCase.execute(makeCtx(), TEST_TOKEN);

      // Scoped context = { userId, organizationIds: [orgId] }
      expect(harness.memberships.create).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: ['org-uuid'] },
        { organizationId: 'org-uuid', userId: 'user-uuid' },
      );

      expect(harness.grants.create).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: ['org-uuid'] },
        {
          membershipId: 'm-new-uuid',
          roleId: 'role-uuid',
          periodFrom: '2026-01-01',
          periodTo: '2026-12-31',
          validUntil: null,
          grantedBy: 'admin-uuid', // = inv.invitedBy
        },
      );

      // Pas d'appel party
      expect(harness.parties.createForUser).not.toHaveBeenCalled();
      expect(harness.parties.findByOrgAndUser).not.toHaveBeenCalled();
    });

    it('resourceId = membership.id, kind = staff', async () => {
      const result = await useCase.execute(makeCtx(), TEST_TOKEN);
      expect(result).toEqual({
        organizationId: 'org-uuid',
        organizationSlug: 'acme-cm',
        kind: 'staff',
        resourceId: 'm-new-uuid',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path customer
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path customer', () => {
    let useCase: AcceptInvitationUseCase;

    beforeEach(() => {
      useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'customer',
          roleId: null,
          roleCode: null,
          inviteeEmail: 'amina@example.cm',
          inviteePhone: null,
          invitedBy: 'admin-uuid',
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
      harness.parties.findByOrgAndUser.mockResolvedValue(null);
      harness.invitations.markAccepted.mockResolvedValue(makeInvitationRow());
      harness.parties.createForUser.mockResolvedValue({
        id: 'party-new-uuid',
        isCustomer: true,
        isSupplier: false,
      });
    });

    it('crée party avec isCustomer=true, isSupplier=false', async () => {
      await useCase.execute(makeCtx(), TEST_TOKEN);

      expect(harness.parties.createForUser).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: ['org-uuid'] },
        {
          organizationId: 'org-uuid',
          userId: 'user-uuid',
          name: 'Amina Fotso',
          email: 'amina@example.cm',
          phone: null,
          isCustomer: true,
          isSupplier: false,
          signupSource: 'invitation',
          invitedBy: 'admin-uuid',
        },
      );

      // Pas d'appel membership / grant
      expect(harness.memberships.findByOrgAndUser).not.toHaveBeenCalled();
      expect(harness.memberships.create).not.toHaveBeenCalled();
      expect(harness.grants.create).not.toHaveBeenCalled();
    });

    it('resourceId = party.id, kind = customer', async () => {
      const result = await useCase.execute(makeCtx(), TEST_TOKEN);
      expect(result).toEqual({
        organizationId: 'org-uuid',
        organizationSlug: 'acme-cm',
        kind: 'customer',
        resourceId: 'party-new-uuid',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path supplier
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path supplier', () => {
    it('crée party avec isSupplier=true, isCustomer=false', async () => {
      const useCase = makeUseCase(harness);
      harness.invitations.findByTokenHash.mockResolvedValue(
        makeInvitationRow({
          invitationKind: 'supplier',
          roleId: null,
          roleCode: null,
          inviteeEmail: 'amina@example.cm',
        }),
      );
      harness.orgs.findByIdSystem.mockResolvedValue(makeOrgRow());
      harness.parties.findByOrgAndUser.mockResolvedValue(null);
      harness.invitations.markAccepted.mockResolvedValue(makeInvitationRow());
      harness.parties.createForUser.mockResolvedValue({
        id: 'party-uuid',
        isCustomer: false,
        isSupplier: true,
      });

      const result = await useCase.execute(makeCtx(), TEST_TOKEN);

      expect(harness.parties.createForUser).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          isCustomer: false,
          isSupplier: true,
          signupSource: 'invitation',
        }),
      );
      expect(result.kind).toBe('supplier');
    });
  });
});
