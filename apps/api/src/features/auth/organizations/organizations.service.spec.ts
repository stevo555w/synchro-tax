/**
 * Rôle : Tests unitaires de `MyOrganizationsService` (NEW — n'existait
 * pas avant Vague 3).
 *
 * ⚠️ **Fix RLS `/v1/me/*`** : le service pré-charge les IDs d'orgs via
 *    `repo.listUserOrgIds(ctx, userId)` (RLS-safe), puis construit un
 *    `TenantContext` scopé pour `repo.listForUser`. Les tests
 *    vérifient cette séquence en deux étapes — c'est le contrat qui
 *    garantit que le JOIN sur `organizations` retourne des lignes.
 *
 * ⚠️ **Un user peut apparaître DEUX FOIS** pour la même org (staff
 *    ET client). Le tri est appliqué par le repo (`joinedAt DESC,
 *    displayName ASC`) — le service ne le réordonne pas.
 *
 * Couverture exhaustive :
 *   - `list` : 401 (userId null), user sans org (2 appels repo avec
 *     orgIds vide), staff seul, client seul, mixte (staff + client),
 *     mapping Date → ISO 8601 pour joinedAt, propagation exacte des
 *     orgIds entre les 2 appels repo
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/organizations/organizations.service.ts`
 *   - `apps/api/src/features/organizations/organizations/organizations.repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import { UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { MyOrganizationsService } from './organizations.service';
import type { MyOrganizationRow } from './organizations.repository';
import type {
  MyOrganizationDetailsDto,
  MyOrganizationOverviewDto,
} from './organizations.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<TenantContext> = {}): TenantContext {
  return {
    userId: 'user-uuid',
    organizationIds: [],
    ...overrides,
  };
}

function makeDetails(): MyOrganizationDetailsDto {
  return {
    organizationKind: 'legal_entity',
    legalName: 'Acme SARL',
    tradeName: null,
    sector: null,
    region: null,
    city: null,
    address: null,
    baseCurrency: 'XAF',
    verificationStatus: 'verified',
    verificationProgress: {
      percentage: 100,
      completedCount: 5,
      totalCount: 5,
      missingFields: [],
    },
    verifiedAt: '2026-01-01T00:00:00.000Z',
    requireDeclarationReview: false,
    fiscalYearStartMonth: 1,
    contactEmail: null,
    contactPhone: null,
    websiteUrl: null,
    shortDescription: null,
    longDescription: null,
    isMarketplacePublic: false,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeOverview(): MyOrganizationOverviewDto {
  return {
    members: { active: 3, suspended: 1 },
    pendingInvitations: { total: 1, staff: 1, customer: 0, supplier: 0 },
    fiscalYears: {
      open: 1,
      closed: 2,
      current: {
        id: 'fiscal-year-uuid',
        label: 'Exercice 2026',
        startsAt: '2026-01-01',
        endsAt: '2026-12-31',
      },
    },
    alerts: { unreadNotificationsCount: 2, verificationNeedsAction: false },
  };
}

function makeRow(
  overrides: Partial<MyOrganizationRow> = {},
): MyOrganizationRow {
  return {
    id: 'org-uuid',
    organizationKind: 'legal_entity',
    slug: 'acme-cm',
    displayName: 'Acme SARL',
    logoUrl: null,
    coverUrl: null,
    countryCode: 'CM',
    kind: 'staff',
    status: 'active',
    joinedAt: new Date('2026-01-01T00:00:00Z'),
    roleCode: 'accountant',
    details: makeDetails(),
    overview: makeOverview(),
    ...overrides,
  };
}

interface Harness {
  repo: {
    listForUser: ReturnType<typeof vi.fn>;
    listUserOrgIds: ReturnType<typeof vi.fn>;
    listRecentActivity: ReturnType<typeof vi.fn>;
    isOrganizationOpen: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      listForUser: vi.fn(),
      listUserOrgIds: vi.fn(),
      listRecentActivity: vi.fn().mockResolvedValue([]),
      isOrganizationOpen: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('MyOrganizationsService', () => {
  let harness: Harness;
  let service: MyOrganizationsService;

  beforeEach(() => {
    harness = createHarness();
    service = new MyOrganizationsService(harness.repo as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('401 si userId null (SessionGuard absent)', async () => {
      await expect(service.list(makeCtx({ userId: null }))).rejects.toThrow(
        UnauthorizedException,
      );

      // Aucun appel repo — le service fail avant
      expect(harness.repo.listUserOrgIds).not.toHaveBeenCalled();
      expect(harness.repo.listForUser).not.toHaveBeenCalled();
    });

    it('user sans org : orgIds vide → 2 appels repo, items=[]', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue([]);
      harness.repo.listForUser.mockResolvedValue([]);

      const result = await service.list(makeCtx());

      // Étape 1 : pré-chargement des IDs
      expect(harness.repo.listUserOrgIds).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-uuid' }),
        'user-uuid',
      );
      // Étape 2 : listForUser avec scopedCtx { userId, organizationIds: [] }
      expect(harness.repo.listForUser).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: [] },
        'user-uuid',
      );
      expect(result.items).toEqual([]);
      expect(result.recentActivity).toEqual([]);
      expect(harness.repo.listRecentActivity).not.toHaveBeenCalled();
    });

    it('staff seul : 1 item mappé', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid']);
      harness.repo.listForUser.mockResolvedValue([
        makeRow({ coverUrl: 'https://cdn.example.com/acme-cover.webp' }),
      ]);

      const result = await service.list(makeCtx());

      expect(result.items).toHaveLength(1);
      expect(result.items[0].kind).toBe('staff');
      expect(result.items[0].roleCode).toBe('accountant');
      expect(result.items[0].coverUrl).toBe(
        'https://cdn.example.com/acme-cover.webp',
      );
      expect(result.recentActivity).toEqual([]);
    });

    it('inclut les événements de toutes les organisations autorisées sans filtre par acteur', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid']);
      harness.repo.listForUser.mockResolvedValue([makeRow()]);
      harness.repo.listRecentActivity.mockResolvedValue([
        {
          id: '42',
          organizationName: 'Acme SARL',
          action: 'invitations.create',
          actorType: 'user',
          occurredAt: new Date('2026-06-15T10:30:00Z'),
        },
      ]);

      const result = await service.list(makeCtx());

      expect(harness.repo.listRecentActivity).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: ['org-uuid'] },
        'user-uuid',
      );
      expect(result.recentActivity).toEqual([
        {
          id: '42',
          organizationName: 'Acme SARL',
          action: 'invitations.create',
          actorType: 'user',
          occurredAt: '2026-06-15T10:30:00.000Z',
        },
      ]);
    });

    it('client seul : roleCode null', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid']);
      harness.repo.listForUser.mockResolvedValue([
        makeRow({ kind: 'customer', roleCode: null }),
      ]);

      const result = await service.list(makeCtx());

      expect(result.items).toHaveLength(1);
      expect(result.items[0].kind).toBe('customer');
      expect(result.items[0].roleCode).toBeNull();
    });

    it('mixte staff + client : 2 items (une même org peut apparaître 2 fois)', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid']);
      harness.repo.listForUser.mockResolvedValue([
        makeRow({ kind: 'staff', roleCode: 'accountant' }),
        makeRow({ kind: 'customer', roleCode: null }),
      ]);

      const result = await service.list(makeCtx());

      expect(result.items).toHaveLength(2);
      expect(result.items.map((r) => r.kind)).toEqual(['staff', 'customer']);
    });

    it('scopedCtx passé à listForUser contient les orgIds chargés', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue([
        'org-a',
        'org-b',
        'org-c',
      ]);
      harness.repo.listForUser.mockResolvedValue([]);

      await service.list(makeCtx());

      // Vérifie que le ctx scopé est bien { userId, organizationIds: [3 ids] }
      expect(harness.repo.listForUser).toHaveBeenCalledWith(
        {
          userId: 'user-uuid',
          organizationIds: ['org-a', 'org-b', 'org-c'],
        },
        'user-uuid',
      );
    });

    it('joinedAt converti en ISO 8601', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid']);
      harness.repo.listForUser.mockResolvedValue([
        makeRow({ joinedAt: new Date('2026-06-15T10:30:00Z') }),
      ]);

      const result = await service.list(makeCtx());

      expect(result.items[0].joinedAt).toBe('2026-06-15T10:30:00.000Z');
    });

    it('transmet les détails et la synthèse calculée', async () => {
      const details = makeDetails();
      const overview = makeOverview();
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid']);
      harness.repo.listForUser.mockResolvedValue([
        makeRow({ details, overview }),
      ]);

      const result = await service.list(makeCtx());

      expect(result.items[0].details).toEqual(details);
      expect(result.items[0].overview).toEqual(overview);
    });

    it('ne transmet pas les détails internes aux accès client/fournisseur', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid']);
      harness.repo.listForUser.mockResolvedValue([
        makeRow({
          kind: 'customer',
          roleCode: null,
          details: null,
          overview: {
            members: null,
            pendingInvitations: null,
            fiscalYears: null,
            alerts: {
              unreadNotificationsCount: 1,
              verificationNeedsAction: null,
            },
          },
        }),
      ]);

      const result = await service.list(makeCtx());

      expect(result.items[0].details).toBeNull();
      expect(result.items[0].overview.members).toBeNull();
      expect(result.items[0].overview.pendingInvitations).toBeNull();
      expect(result.items[0].overview.fiscalYears).toBeNull();
      expect(result.items[0].overview.alerts).toEqual({
        unreadNotificationsCount: 1,
        verificationNeedsAction: null,
      });
    });
  });

  describe('hasAccessToOrganization', () => {
    it('returns false when the user has no active relationship with the organization', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['other-org']);

      await expect(
        service.hasAccessToOrganization(makeCtx(), 'user-uuid', 'org-uuid'),
      ).resolves.toBe(false);
      expect(harness.repo.isOrganizationOpen).not.toHaveBeenCalled();
    });

    it('checks that a related organization is still open within the user scope', async () => {
      harness.repo.listUserOrgIds.mockResolvedValue(['org-uuid', 'other-org']);
      harness.repo.isOrganizationOpen.mockResolvedValue(true);

      await expect(
        service.hasAccessToOrganization(makeCtx(), 'user-uuid', 'org-uuid'),
      ).resolves.toBe(true);
      expect(harness.repo.isOrganizationOpen).toHaveBeenCalledWith(
        { userId: 'user-uuid', organizationIds: ['org-uuid', 'other-org'] },
        'org-uuid',
      );
    });

    it('rejects a missing authenticated user', async () => {
      await expect(
        service.hasAccessToOrganization(
          makeCtx({ userId: null }),
          'user-uuid',
          'org-uuid',
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(harness.repo.listUserOrgIds).not.toHaveBeenCalled();
    });
  });
});
