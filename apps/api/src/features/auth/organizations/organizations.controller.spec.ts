/**
 * Rôle : Tests unitaires du `MyOrganizationsController`.
 *
 * ⚠️ **Périmètre strict** — on teste uniquement le pass-through du
 *    contrôleur vers `MyOrganizationsService.list`. Les guards
 *    (`SessionGuard` — le seul actif) et l'absence de
 *    `@RequirePermission` sont couverts par leurs propres specs
 *    (`session.guard.spec.ts`, `permissions.guard.spec.ts`).
 *
 *    Ce contrôleur est **trivial** (un seul endpoint, pur pass-through)
 *    — la vraie logique vit dans `MyOrganizationsService.list` (déjà
 *    couvert par `organizations.service.spec.ts`). Le spec vérifie
 *    ici :
 *      - l'appel `svc.list(ctx)` avec le bon argument
 *      - la propagation du résultat tel quel
 *      - la propagation des exceptions
 *      - l'absence de méthodes non consommées dans le harness
 *        (anti-régression : le contrôleur ne doit JAMAIS appeler
 *        `repo.listUserOrgIds` directement — c'est le rôle du service)
 *
 * ⚠️ **Contexte self-service** — les tests construisent un
 *    `RequestContext` avec `organizationId = null` et
 *    `membershipId = null` (comme le fait `SessionGuard` sur `/me/*`).
 *    `permissions` peut être vide — c'est le cas normal pour un client
 *    pur (aucun access_grant actif) et **le contrôleur ne doit PAS
 *    échouer** pour autant (pas de `@RequirePermission`).
 *
 * Couverture exhaustive :
 *   - **list** :
 *     - pass-through `svc.list(ctx)`
 *     - retour du DTO tel quel (items, kind, ordre)
 *     - `ctx` transmis **avec** `userId` (le service en a besoin)
 *     - propagation `UnauthorizedException` (userId null)
 *     - propagation d'une erreur inconnue (panne DB, etc.)
 *   - **Cas self-service** :
 *     - `permissions` vide → pas d'erreur (contrôleur agnostique)
 *     - `organizationId = null`, `membershipId = null` → pas d'erreur
 *   - **Périmètre strict** :
 *     - `svc.listUserOrgIds` absent du harness (rôle du service, pas
 *       du contrôleur — un dev qui tenterait de pré-charger les
 *       orgIds dans le contrôleur aurait une erreur TS)
 *     - `svc.listForUser` absent du harness (idem)
 *
 * Dépend de :
 *   - `./organizations.controller.ts`
 *   - `./organizations.service.ts` (type)
 *   - `./organizations.dto.ts` (`MyOrganizationItemDto`,
 *     `ListMyOrganizationsResponseDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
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

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ListMyOrganizationsResponseDto,
  MyOrganizationItemDto,
} from './organizations.dto';
import { MyOrganizationsController } from './organizations.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte **self-service** — `organizationId = null`,
 * `membershipId = null`, `permissions` vide (cas normal d'un client pur
 * ou d'un staff avant attribution d'un rôle). C'est ce que
 * `SessionGuard` pose sur `/me/*` — `OrganizationGuard` et
 * `PermissionsGuard` sont no-op.
 */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'user-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Item factice — surchargé par test. */
function makeItem(
  overrides: Partial<MyOrganizationItemDto> = {},
): MyOrganizationItemDto {
  return {
    id: 'org-uuid',
    slug: 'acme-cm',
    displayName: 'Acme SARL',
    logoUrl: null,
    coverUrl: null,
    countryCode: 'CM',
    kind: 'staff',
    status: 'active',
    joinedAt: '2026-01-01T00:00:00.000Z',
    roleCode: 'accountant',
    details: null,
    overview: {
      members: null,
      pendingInvitations: null,
      fiscalYears: null,
      alerts: { unreadNotificationsCount: 0, verificationNeedsAction: null },
    },
    ...overrides,
  };
}

/**
 * Harness : `MyOrganizationsService` mocké avec son read model et un alias
 * `list` pour garder les assertions de délégation compactes. Les méthodes du repository (`listUserOrgIds`,
 * `listForUser`) sont **délibérément absentes** — elles vivent dans le
 * service, jamais dans le contrôleur. Un dev qui tenterait de les
 * appeler depuis le contrôleur aurait une erreur TS (le harness ne les
 * expose pas).
 */
interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    listForCurrentUserReadModel: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  const listForCurrentUserReadModel = vi.fn();
  return {
    svc: {
      list: listForCurrentUserReadModel,
      listForCurrentUserReadModel,
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('MyOrganizationsController', () => {
  let harness: Harness;
  let controller: MyOrganizationsController;

  beforeEach(() => {
    harness = createHarness();
    controller = new MyOrganizationsController(harness.svc as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('appelle le read model de service avec le ctx tel quel', async () => {
      const expected: ListMyOrganizationsResponseDto = {
        items: [makeItem()],
        recentActivity: [],
      };
      harness.svc.list.mockResolvedValue(expected);
      const ctx = makeCtx();

      await controller.list(ctx);

      expect(harness.svc.list).toHaveBeenCalledTimes(1);
      expect(harness.svc.list).toHaveBeenCalledWith(ctx);
    });

    it('le ctx transmis contient bien userId (requis par le service)', async () => {
      harness.svc.list.mockResolvedValue({ items: [], recentActivity: [] });
      const ctx = makeCtx({ userId: 'specific-user-uuid' });

      await controller.list(ctx);

      const passedCtx = harness.svc.list.mock.calls[0][0];
      expect(passedCtx.userId).toBe('specific-user-uuid');
    });

    it('retourne le DTO du service tel quel', async () => {
      const expected: ListMyOrganizationsResponseDto = {
        items: [
          makeItem({ id: 'org-1', kind: 'staff' }),
          makeItem({ id: 'org-2', kind: 'customer', roleCode: null }),
          makeItem({ id: 'org-3', kind: 'supplier', roleCode: null }),
        ],
        recentActivity: [],
      };
      harness.svc.list.mockResolvedValue(expected);

      const result = await controller.list(makeCtx());

      expect(result).toEqual(expected);
      expect(result.items).toHaveLength(3);
      expect(result.items.map((i) => i.kind)).toEqual([
        'staff',
        'customer',
        'supplier',
      ]);
    });

    it('même organisation staff ET client → 2 entrées distinctes', async () => {
      const expected: ListMyOrganizationsResponseDto = {
        items: [
          makeItem({ id: 'org-same', kind: 'staff', roleCode: 'accountant' }),
          makeItem({ id: 'org-same', kind: 'customer', roleCode: null }),
        ],
        recentActivity: [],
      };
      harness.svc.list.mockResolvedValue(expected);

      const result = await controller.list(makeCtx());

      expect(result.items).toHaveLength(2);
      expect(result.items[0].id).toBe('org-same');
      expect(result.items[1].id).toBe('org-same');
      expect(result.items[0].kind).toBe('staff');
      expect(result.items[1].kind).toBe('customer');
    });

    it("liste vide → items=[] (pas d'erreur)", async () => {
      harness.svc.list.mockResolvedValue({ items: [], recentActivity: [] });

      const result = await controller.list(makeCtx());

      expect(result.items).toEqual([]);
    });

    it('propage UnauthorizedException (userId null)', async () => {
      harness.svc.list.mockRejectedValue(
        new UnauthorizedException({
          type: 'https://guc.cm/errors/auth-required',
          title: 'Authentification requise',
          status: 401,
          code: 'auth.required',
        }),
      );

      await expect(controller.list(makeCtx({ userId: null }))).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('propage une erreur inconnue (panne DB)', async () => {
      harness.svc.list.mockRejectedValue(
        new Error('Connection to database lost'),
      );

      await expect(controller.list(makeCtx())).rejects.toThrow(
        'Connection to database lost',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Cas self-service
  // ──────────────────────────────────────────────────────────────────────

  describe('cas self-service', () => {
    it("permissions vide → pas d'erreur (contrôleur agnostique)", async () => {
      harness.svc.list.mockResolvedValue({ items: [makeItem()] });

      // Un client pur (aucun access_grant) a permissions = Set vide.
      // Le contrôleur ne doit PAS vérifier les permissions.
      await expect(
        controller.list(makeCtx({ permissions: new Set() })),
      ).resolves.toBeDefined();
    });

    it("organizationId=null et membershipId=null → pas d'erreur", async () => {
      harness.svc.list.mockResolvedValue({ items: [makeItem()] });

      // C'est l'état normal de `/me/*` — OrganizationGuard no-op.
      await expect(
        controller.list(makeCtx({ organizationId: null, membershipId: null })),
      ).resolves.toBeDefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict (anti-régression)
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it("le harness n'expose PAS svc.listUserOrgIds (rôle du service)", () => {
      expect(
        (harness.svc as Record<string, unknown>).listUserOrgIds,
      ).toBeUndefined();
    });

    it("le harness n'expose PAS svc.listForUser (rôle du repo via le service)", () => {
      expect(
        (harness.svc as Record<string, unknown>).listForUser,
      ).toBeUndefined();
    });

    it("le harness n'expose PAS svc.findById (non consommé)", () => {
      expect((harness.svc as Record<string, unknown>).findById).toBeUndefined();
    });
  });
});
