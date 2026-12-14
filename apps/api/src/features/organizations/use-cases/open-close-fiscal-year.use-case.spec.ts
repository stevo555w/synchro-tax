/**
 * Rôle : Tests unitaires de `OpenCloseFiscalYearUseCase`. Les deux
 * repositories (`FiscalYearsRepository`, `OrganizationsRepository`)
 * sont mockés via `vi.fn()` — aucune connexion DB, aucun réseau.
 *
 * Stratégie :
 *   - Un **harness** expose les 2 mocks (`fiscalYears`, `orgs`).
 *   - Deux `describe` séparés : `open` et `close` — chaque méthode a
 *     ses propres scénarios et assertions.
 *   - Chaque test vérifie (a) les arguments passés à chaque repo,
 *     (b) le DTO retourné, (c) les exceptions typées.
 *
 * Couverture exhaustive :
 *   - `open` : 500 (organizationId null), 404 (org introuvable ou
 *     fermée), 409 (chevauchement), happy path
 *   - `close` : 500 (organizationId null), 500 (userId null),
 *     404 (exercice introuvable/déjà clôturé), happy path
 *   - `toResponse` : mapping exhaustif + Date → ISO
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/use-cases/open-close-fiscal-year.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0013_cemac_multicountry`
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { FiscalYearsRow } from '../fiscal-years/fiscal-years.repository';
import type { OrganizationsRow } from '../organizations.repository';
import { OpenCloseFiscalYearUseCase } from './open-close-fiscal-year.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant complet (org-scoped) pour les tests. */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['organization.read', 'accounting.close_period']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Row `organizations` minimale (seuls les champs utilisés sont remplis). */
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

/** Row `fiscal_years` minimale. */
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

/** Harness avec les 2 repositories mockés. */
interface Harness {
  fiscalYears: {
    findOverlapping: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  orgs: {
    findById: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    fiscalYears: {
      findOverlapping: vi.fn(),
      create: vi.fn(),
      close: vi.fn(),
    },
    orgs: {
      findById: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OpenCloseFiscalYearUseCase', () => {
  let harness: Harness;
  let useCase: OpenCloseFiscalYearUseCase;

  beforeEach(() => {
    harness = createHarness();
    useCase = new OpenCloseFiscalYearUseCase(
      harness.fiscalYears as never,
      harness.orgs as never,
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // open()
  // ══════════════════════════════════════════════════════════════════════════

  describe('open', () => {
    const openDto = {
      label: '2026',
      period: { from: '2026-01-01', to: '2027-01-01' },
    };

    it('500 si ctx.organizationId null (endpoint non protégé)', async () => {
      await expect(
        useCase.open(makeCtx({ organizationId: null }), openDto),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.orgs.findById).not.toHaveBeenCalled();
      expect(harness.fiscalYears.findOverlapping).not.toHaveBeenCalled();
      expect(harness.fiscalYears.create).not.toHaveBeenCalled();
    });

    it('404 si org introuvable ou fermée', async () => {
      harness.orgs.findById.mockResolvedValue(null);

      await expect(useCase.open(makeCtx(), openDto)).rejects.toThrow(
        NotFoundException,
      );

      expect(harness.fiscalYears.findOverlapping).not.toHaveBeenCalled();
      expect(harness.fiscalYears.create).not.toHaveBeenCalled();
    });

    it('404 avec code organizations.not_found_or_closed', async () => {
      harness.orgs.findById.mockResolvedValue(null);

      await expect(useCase.open(makeCtx(), openDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'organizations.not_found_or_closed',
        }),
      });
    });

    it('409 si chevauchement détecté (message clair)', async () => {
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.findOverlapping.mockResolvedValue(
        makeFiscalYearRow({
          label: 'Exercice 2025-2026',
          period: { from: '2025-06-01', to: '2026-06-01' },
        }),
      );

      await expect(useCase.open(makeCtx(), openDto)).rejects.toThrow(
        ConflictException,
      );

      expect(harness.fiscalYears.create).not.toHaveBeenCalled();
    });

    it('409 avec code fiscal_years.overlap', async () => {
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.findOverlapping.mockResolvedValue(
        makeFiscalYearRow({ label: 'FY 2025-2026' }),
      );

      await expect(useCase.open(makeCtx(), openDto)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'fiscal_years.overlap',
        }),
      });
    });

    it('happy path : pas de chevauchement, create appelé avec les bons params', async () => {
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.findOverlapping.mockResolvedValue(null);
      harness.fiscalYears.create.mockResolvedValue(makeFiscalYearRow());

      const result = await useCase.open(makeCtx(), openDto);

      // Vérif findOverlapping (params passés dans le bon ordre)
      expect(harness.fiscalYears.findOverlapping).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-uuid' }),
        'org-uuid',
        '2026-01-01',
        '2027-01-01',
      );

      // Vérif create (format [from, to) implicite via repo)
      expect(harness.fiscalYears.create).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-uuid' }),
        {
          organizationId: 'org-uuid',
          label: '2026',
          from: '2026-01-01',
          to: '2027-01-01',
        },
      );

      // Vérif retour mappé
      expect(result.id).toBe('fy-uuid');
      expect(result.label).toBe('2026');
      expect(result.status).toBe('open');
      expect(result.period).toEqual({
        from: '2026-01-01',
        to: '2027-01-01',
      });
      expect(result.closedAt).toBeNull();
      expect(result.closedBy).toBeNull();
    });

    it('passes period.from and period.to en strings brutes (pas Date)', async () => {
      harness.orgs.findById.mockResolvedValue(makeOrgRow());
      harness.fiscalYears.findOverlapping.mockResolvedValue(null);
      harness.fiscalYears.create.mockResolvedValue(makeFiscalYearRow());

      await useCase.open(makeCtx(), openDto);

      // Le DTO est déjà en strings (Zod z.iso.date()) — pas de
      // conversion Date → string côté use-case.
      const createArgs = harness.fiscalYears.create.mock.calls[0][1];
      expect(typeof createArgs.from).toBe('string');
      expect(typeof createArgs.to).toBe('string');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // close()
  // ══════════════════════════════════════════════════════════════════════════

  describe('close', () => {
    const closeDto = { note: 'Clôture annuelle' };

    it('500 si ctx.organizationId null', async () => {
      await expect(
        useCase.close(makeCtx({ organizationId: null }), 'fy-uuid', closeDto),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.fiscalYears.close).not.toHaveBeenCalled();
    });

    it('500 si ctx.userId null', async () => {
      await expect(
        useCase.close(makeCtx({ userId: null }), 'fy-uuid', closeDto),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.fiscalYears.close).not.toHaveBeenCalled();
    });

    it('404 si exercice introuvable ou déjà clôturé', async () => {
      harness.fiscalYears.close.mockResolvedValue(null);

      await expect(
        useCase.close(makeCtx(), 'fy-uuid', closeDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code fiscal_years.not_found_or_closed', async () => {
      harness.fiscalYears.close.mockResolvedValue(null);

      await expect(
        useCase.close(makeCtx(), 'fy-uuid', closeDto),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'fiscal_years.not_found_or_closed',
        }),
      });
    });

    it('happy path : close appelé avec (ctx, id, userId)', async () => {
      harness.fiscalYears.close.mockResolvedValue(
        makeFiscalYearRow({
          status: 'closed',
          closedAt: new Date('2026-12-31T23:59:59Z'),
          closedBy: 'admin-uuid',
        }),
      );

      const result = await useCase.close(makeCtx(), 'fy-uuid', closeDto);

      expect(harness.fiscalYears.close).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-uuid' }),
        'fy-uuid',
        'admin-uuid',
      );

      expect(result.status).toBe('closed');
      expect(result.closedAt).toBe('2026-12-31T23:59:59.000Z');
      expect(result.closedBy).toBe('admin-uuid');
    });

    it("le note de closeDto n'est PAS transmis au repo (journalisé par AuditInterceptor)", async () => {
      harness.fiscalYears.close.mockResolvedValue(
        makeFiscalYearRow({ status: 'closed' }),
      );

      await useCase.close(makeCtx(), 'fy-uuid', {
        note: 'Motif très spécifique',
      });

      // Le repo.close ne reçoit que (ctx, id, userId) — pas le note
      const closeArgs = harness.fiscalYears.close.mock.calls[0];
      expect(closeArgs).toHaveLength(3);
      expect(closeArgs[2]).toBe('admin-uuid');
    });
  });
});
