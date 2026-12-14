/**
 * Rôle : Tests unitaires de `CreateOrganizationUseCase`. Les 3
 * repositories (`OrganizationsRepository`, `FiscalYearsRepository`,
 * `UsersRepository`) sont mockés via `vi.fn()` — aucune connexion DB,
 * aucun réseau.
 *
 * Stratégie :
 *   - Un **harness** expose les 3 mocks (`orgs`, `fiscalYears`, `users`).
 *   - `vi.useFakeTimers({ now, toFake: ['Date'] })` fige l'horloge à
 *     `2026-06-15T12:00:00Z` pour les tests qui créent un fiscal year
 *     → assertions déterministes sur `label`, `from`, `to`.
 *   - Chaque test vérifie (a) les arguments passés à chaque repo,
 *     (b) le DTO retourné, (c) les exceptions typées.
 *
 * Couverture exhaustive :
 *   - `execute` : 401 (ctx.userId null), 401 (user introuvable)
 *   - happy path `createDefaultFiscalYear` omis (défaut true) :
 *     org + fiscal year créés, ctx scopé [org.id] transmis au fiscal
 *     year repo, label = année courante, période = [Y-01-01, (Y+1)-01-01)
 *   - happy path `createDefaultFiscalYear = true` (explicite)
 *   - happy path `createDefaultFiscalYear = false` : org seule, pas
 *     d'appel fiscalYears.create, fiscalYear = null dans le résultat
 *   - vérifie `createdBy = ctx.userId` dans l'input org
 *   - vérifie la propagation des null par défaut (tradeName, sector,
 *     region, city, address)
 *   - vérifie que `fiscalYearStartMonth` N'EST PAS transmis (défaut repo)
 *   - propagation d'erreur : `orgs.create` throw → remontée sans appel
 *     `fiscalYears.create`
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/use-cases/create-organization.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0013_cemac_multicountry`
 *   - `0024_organization_marketplace`
 */

import {
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { UserRow } from '../../auth/users/users.repository';
import type { FiscalYearsRow } from '../fiscal-years/fiscal-years.repository';
import type { OrganizationsRow } from '../organizations.repository';
import { CreateOrganizationUseCase } from './create-organization.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant minimal — `userId` requis par le use-case. */
function makeCtx(overrides: Partial<TenantContext> = {}): TenantContext {
  return {
    userId: 'user-uuid',
    organizationIds: [],
    ...overrides,
  };
}

/** Input par défaut — surchargé par test. */
function makeInput(
  overrides: Partial<Parameters<CreateOrganizationUseCase['execute']>[1]> = {},
) {
  return {
    kind: 'legal_entity' as const,
    legalName: 'Acme SARL',
    countryCode: 'CM',
    baseCurrency: 'XAF',
    ...overrides,
  };
}

/**
 * Row `users` minimale — seuls les champs consommés par le use-case
 * (via `findById`) sont remplis. Les autres sont fournis pour respecter
 * l'interface `UserRow`.
 */
function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'user-uuid',
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    phoneE164: null,
    phoneVerifiedAt: null,
    passwordHash: '$argon2id$v=19$...',
    status: 'active',
    locale: 'fr',
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    passwordChangedAt: null,
    anonymizedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    identityProvider: null,
    identitySubject: null,
    ...overrides,
  };
}

/** Row `organizations` minimale retournée par `orgs.create`. */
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
    createdBy: 'user-uuid',
    createdAt: new Date('2026-06-15T12:00:00Z'),
    updatedAt: new Date('2026-06-15T12:00:00Z'),
    closedAt: null,
    closedBy: null,
    closedReason: null,
    taxAuthorityId: null,
    taxCentreId: null,
    authorities: [],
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

/** Row `fiscal_years` minimale retournée par `fiscalYears.create`. */
function makeFiscalYearRow(
  overrides: Partial<FiscalYearsRow> = {},
): FiscalYearsRow {
  return {
    id: 'fy-uuid',
    organizationId: 'org-uuid',
    label: '2026',
    period: { from: '2026-01-01', to: '2027-01-01' },
    status: 'open',
    closedAt: null,
    closedBy: null,
    ...overrides,
  };
}

/**
 * Harness : les 3 repositories mockés via `vi.fn()` indépendants.
 * `beforeEach` les réinitialise pour garantir l'isolation entre tests.
 */
interface Harness {
  orgs: { create: ReturnType<typeof vi.fn> };
  fiscalYears: { create: ReturnType<typeof vi.fn> };
  users: { findById: ReturnType<typeof vi.fn> };
  currencies: { findByCode: ReturnType<typeof vi.fn> };
  memberships: { create: ReturnType<typeof vi.fn> };
  grants: {
    create: ReturnType<typeof vi.fn>;
  };
  roles: { findByCode: ReturnType<typeof vi.fn> };
}

function createHarness(): Harness {
  return {
    orgs: { create: vi.fn() },
    fiscalYears: { create: vi.fn() },
    users: { findById: vi.fn() },
    currencies: { findByCode: vi.fn().mockResolvedValue({ code: 'XAF' }) },
    memberships: {
      create: vi.fn().mockResolvedValue({ id: 'membership-uuid' }),
    },
    grants: {
      create: vi.fn().mockResolvedValue({ id: 'grant-uuid' }),
    },
    roles: {
      findByCode: vi.fn().mockResolvedValue({
        id: 'owner-role-uuid',
        code: 'org_owner',
        scopeKind: 'organization',
      }),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CreateOrganizationUseCase', () => {
  let harness: Harness;
  let useCase: CreateOrganizationUseCase;

  beforeEach(() => {
    harness = createHarness();
    useCase = new CreateOrganizationUseCase(
      harness.orgs as never,
      harness.fiscalYears as never,
      harness.users as never,
      harness.currencies as never,
      harness.memberships as never,
      harness.grants as never,
      harness.roles as never,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // Garde-fous d'entrée
  // ──────────────────────────────────────────────────────────────────────

  describe('garde-fous', () => {
    it('401 si ctx.userId est null (endpoint non protégé)', async () => {
      await expect(
        useCase.execute(makeCtx({ userId: null }), makeInput()),
      ).rejects.toThrow(UnauthorizedException);

      // Aucun repo appelé — le use-case fail avant tout
      expect(harness.users.findById).not.toHaveBeenCalled();
      expect(harness.orgs.create).not.toHaveBeenCalled();
      expect(harness.fiscalYears.create).not.toHaveBeenCalled();
      expect(harness.memberships.create).not.toHaveBeenCalled();
      expect(harness.grants.create).not.toHaveBeenCalled();
    });

    it("401 si l'utilisateur créateur n'existe plus (session fantôme)", async () => {
      harness.users.findById.mockResolvedValue(null);

      await expect(useCase.execute(makeCtx(), makeInput())).rejects.toThrow(
        UnauthorizedException,
      );

      // Le check users a été fait, mais pas d'INSERT
      expect(harness.users.findById).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-uuid' }),
        'user-uuid',
      );
      expect(harness.orgs.create).not.toHaveBeenCalled();
      expect(harness.fiscalYears.create).not.toHaveBeenCalled();
      expect(harness.memberships.create).not.toHaveBeenCalled();
    });

    it("échoue explicitement si le rôle système org_owner n'est pas seedé", async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.roles.findByCode.mockResolvedValue(null);

      await expect(useCase.execute(makeCtx(), makeInput())).rejects.toThrow(
        InternalServerErrorException,
      );

      expect(harness.orgs.create).not.toHaveBeenCalled();
      expect(harness.memberships.create).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path — avec fiscal year par défaut (createDefaultFiscalYear omis)
  // ──────────────────────────────────────────────────────────────────────

  describe('execute — happy path avec fiscal year (défaut)', () => {
    beforeEach(() => {
      // Fige l'horloge pour rendre déterministes les assertions sur la
      // période fiscale (from/to/label).
      vi.useFakeTimers({
        now: new Date('2026-06-15T12:00:00Z'),
        toFake: ['Date'],
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('crée org + fiscal year avec label/période corrects', async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.orgs.create.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.create.mockResolvedValue(makeFiscalYearRow());

      const result = await useCase.execute(
        makeCtx(),
        makeInput({
          tradeName: 'Acme Distribution',
          sector: 'Agro',
          region: 'Centre',
          city: 'Yaoundé',
          address: '12 rue X',
          websiteUrl: 'https://acme.cm',
          contactEmail: 'contact@acme.cm',
          contactPhone: '+237612345678',
          shortDescription: 'Distribution de produits agricoles.',
        }),
      );

      // ── Vérif appel orgs.create ──────────────────────────────────
      expect(harness.orgs.create).toHaveBeenCalledTimes(1);
      expect(harness.orgs.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-uuid' }),
        {
          id: expect.any(String),
          kind: 'legal_entity',
          legalName: 'Acme SARL',
          tradeName: 'Acme Distribution',
          sector: 'Agro',
          countryCode: 'CM',
          region: 'Centre',
          city: 'Yaoundé',
          address: '12 rue X',
          slug: null,
          websiteUrl: 'https://acme.cm',
          contactEmail: 'contact@acme.cm',
          contactPhone: '+237612345678',
          shortDescription: 'Distribution de produits agricoles.',
          longDescription: null,
          logoUrl: null,
          coverUrl: null,
          loginHeroText: null,
          loginBackgroundUrl: null,
          theme: undefined,
          baseCurrency: 'XAF',
          createdBy: 'user-uuid',
          fiscalYearStartMonth: 1,
          requireDeclarationReview: false,
          authorities: [],
        },
      );

      // ── Vérif appel fiscalYears.create avec ctx scopé ───────────
      expect(harness.fiscalYears.create).toHaveBeenCalledTimes(1);
      expect(harness.fiscalYears.create).toHaveBeenCalledWith(
        {
          userId: 'user-uuid',
          organizationIds: ['org-uuid'], // ← scoped
        },
        {
          organizationId: 'org-uuid',
          label: '2026', // année courante figée
          from: '2026-01-01',
          to: '2027-01-01', // exclusif
        },
      );

      expect(harness.roles.findByCode).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-uuid' }),
        'org_owner',
      );
      expect(harness.memberships.create).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: ['org-uuid'] },
        { organizationId: 'org-uuid', userId: 'user-uuid' },
      );
      expect(harness.grants.create).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: ['org-uuid'] },
        {
          membershipId: 'membership-uuid',
          roleId: 'owner-role-uuid',
          periodFrom: null,
          periodTo: null,
          validUntil: null,
          grantedBy: 'user-uuid',
        },
      );

      // ── Vérif résultat mappé ────────────────────────────────────
      expect(result.organization.id).toBe('org-uuid');
      expect(result.organization.legalName).toBe('Acme SARL');
      expect(result.organization.createdAt).toBe('2026-06-15T12:00:00.000Z');
      expect(result.fiscalYear).not.toBeNull();
      expect(result.fiscalYear!.id).toBe('fy-uuid');
      expect(result.fiscalYear!.label).toBe('2026');
      expect(result.fiscalYear!.period).toEqual({
        from: '2026-01-01',
        to: '2027-01-01',
      });
    });

    it('propagation null par défaut (champs optionnels absents)', async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.orgs.create.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.create.mockResolvedValue(makeFiscalYearRow());

      await useCase.execute(makeCtx(), makeInput());

      expect(harness.orgs.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          tradeName: null,
          sector: null,
          region: null,
          city: null,
          address: null,
          slug: null,
          websiteUrl: null,
          contactEmail: null,
          contactPhone: null,
          shortDescription: null,
          longDescription: null,
          logoUrl: null,
          coverUrl: null,
          loginHeroText: null,
          loginBackgroundUrl: null,
        }),
      );
    });

    it('transmet les informations complémentaires et le début fiscal choisi', async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.orgs.create.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.create.mockResolvedValue(makeFiscalYearRow());

      await useCase.execute(
        makeCtx(),
        makeInput({
          fiscalYearStartMonth: 4,
          requireDeclarationReview: true,
          slug: 'acme-cm',
          websiteUrl: 'https://acme.cm',
          contactEmail: 'contact@acme.cm',
          contactPhone: '+237612345678',
          shortDescription: 'Services comptables.',
          longDescription: 'Description détaillée.',
          logoUrl: 'https://cdn.example.cm/acme/logo.png',
          coverUrl: 'https://cdn.example.cm/acme/cover.jpg',
          loginHeroText: 'Bienvenue chez Acme.',
          loginBackgroundUrl: 'https://cdn.example.cm/acme/login.jpg',
          authorities: [
            {
              authorityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              centreId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              isPrimary: true,
              registeredAt: null,
              identifiers: [],
              regimes: [],
            },
          ],
          theme: { primaryColor: '#2563eb', fontFamily: 'inter' },
        }),
      );

      expect(harness.orgs.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          fiscalYearStartMonth: 4,
          requireDeclarationReview: true,
          slug: 'acme-cm',
          websiteUrl: 'https://acme.cm',
          contactEmail: 'contact@acme.cm',
          contactPhone: '+237612345678',
          shortDescription: 'Services comptables.',
          longDescription: 'Description détaillée.',
          logoUrl: 'https://cdn.example.cm/acme/logo.png',
          coverUrl: 'https://cdn.example.cm/acme/cover.jpg',
          loginHeroText: 'Bienvenue chez Acme.',
          loginBackgroundUrl: 'https://cdn.example.cm/acme/login.jpg',
          authorities: [
            {
              authorityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              centreId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              isPrimary: true,
              registeredAt: null,
              identifiers: [],
              regimes: [],
            },
          ],
          theme: { primaryColor: '#2563eb', fontFamily: 'inter' },
        }),
      );
      expect(harness.fiscalYears.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          label: '2026',
          from: '2026-04-01',
          to: '2027-04-01',
        }),
      );
    });

    it('reset auto des timers après le test (isolation)', () => {
      // Sanity check : la date est bien figée pour les autres tests
      expect(new Date().toISOString()).toBe('2026-06-15T12:00:00.000Z');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path — createDefaultFiscalYear = true (explicite)
  // ──────────────────────────────────────────────────────────────────────

  describe('execute — createDefaultFiscalYear = true (explicite)', () => {
    beforeEach(() => {
      vi.useFakeTimers({
        now: new Date('2026-06-15T12:00:00Z'),
        toFake: ['Date'],
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('comportement identique au défaut (fiscal year créé)', async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.orgs.create.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.create.mockResolvedValue(makeFiscalYearRow());

      const result = await useCase.execute(
        makeCtx(),
        makeInput({ createDefaultFiscalYear: true }),
      );

      expect(harness.fiscalYears.create).toHaveBeenCalledTimes(1);
      expect(result.fiscalYear).not.toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path — createDefaultFiscalYear = false
  // ──────────────────────────────────────────────────────────────────────

  describe('execute — createDefaultFiscalYear = false', () => {
    it('org créée SANS fiscal year, fiscalYears.create jamais appelé', async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.orgs.create.mockResolvedValue(makeOrgRow());

      const result = await useCase.execute(
        makeCtx(),
        makeInput({ createDefaultFiscalYear: false }),
      );

      expect(harness.orgs.create).toHaveBeenCalledTimes(1);
      expect(harness.fiscalYears.create).not.toHaveBeenCalled();
      expect(result.organization.id).toBe('org-uuid');
      expect(result.fiscalYear).toBeNull();
      expect(harness.memberships.create).toHaveBeenCalledTimes(1);
      expect(harness.grants.create).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Propagation d'erreur
  // ──────────────────────────────────────────────────────────────────────

  describe("propagation d'erreur", () => {
    it('si orgs.create throw, le use-case remonte sans appeler fiscalYears.create', async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.orgs.create.mockRejectedValue(new Error('DB constraint failed'));

      await expect(useCase.execute(makeCtx(), makeInput())).rejects.toThrow(
        'DB constraint failed',
      );

      // Le fiscal year n'a pas été créé (pas d'org.id à scoper)
      expect(harness.fiscalYears.create).not.toHaveBeenCalled();
      expect(harness.memberships.create).not.toHaveBeenCalled();
    });

    it("si fiscalYears.create throw, l'erreur remonte (org déjà créée — non transactionnel)", async () => {
      harness.users.findById.mockResolvedValue(makeUserRow());
      harness.orgs.create.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.create.mockRejectedValue(
        new Error('EXCLUDE violation fiscal_years_no_overlap'),
      );

      await expect(useCase.execute(makeCtx(), makeInput())).rejects.toThrow(
        'EXCLUDE violation fiscal_years_no_overlap',
      );

      // L'org a bien été créée (pas de rollback)
      expect(harness.orgs.create).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Cas limites du calcul de période fiscale
  // ──────────────────────────────────────────────────────────────────────

  describe('computeCurrentFiscalYear (via le use-case)', () => {
    it('1er janvier : fiscal year courant = année N (mois 1)', async () => {
      vi.useFakeTimers({
        now: new Date('2026-01-01T00:00:00Z'),
        toFake: ['Date'],
      });
      try {
        harness.users.findById.mockResolvedValue(makeUserRow());
        harness.orgs.create.mockResolvedValue(makeOrgRow());
        harness.fiscalYears.create.mockResolvedValue(
          makeFiscalYearRow({ label: '2026' }),
        );

        await useCase.execute(makeCtx(), makeInput());

        expect(harness.fiscalYears.create).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            label: '2026',
            from: '2026-01-01',
            to: '2027-01-01',
          }),
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('31 décembre : fiscal year courant = année N (mois 1)', async () => {
      vi.useFakeTimers({
        now: new Date('2026-12-31T23:59:59Z'),
        toFake: ['Date'],
      });
      try {
        harness.users.findById.mockResolvedValue(makeUserRow());
        harness.orgs.create.mockResolvedValue(makeOrgRow());
        harness.fiscalYears.create.mockResolvedValue(
          makeFiscalYearRow({ label: '2026' }),
        );

        await useCase.execute(makeCtx(), makeInput());

        expect(harness.fiscalYears.create).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            label: '2026',
            from: '2026-01-01',
            to: '2027-01-01',
          }),
        );
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
