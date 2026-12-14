/**
 * Rôle : Tests unitaires de `RevokeAccessUseCase`. Le
 * `AccessGrantsRepository` est mocké via `vi.fn()` — aucune connexion
 * DB, aucun réseau.
 *
 * Stratégie :
 *   - Un **harness** expose un repo mocké (`revoke` uniquement — c'est
 *     la seule méthode consommée par le use-case).
 *   - Chaque test vérifie (a) les arguments passés au repo, (b) le DTO
 *     retourné mappé, (c) les exceptions typées.
 *
 * Couverture exhaustive :
 *   - **Garde-fous** :
 *     - 500 si `ctx.organizationId` est null (endpoint non protégé)
 *     - 500 si `ctx.userId` est null (SessionGuard absent)
 *     - Aucun appel au repo si l'une des deux gardes échoue
 *   - **Not found** :
 *     - 404 si le repo retourne null (grant introuvable / déjà révoqué /
 *       hors périmètre RLS — les trois cas renvoient null)
 *     - le code d'erreur est bien `access_grants.not_found_or_revoked`
 *   - **Happy path** :
 *     - passe `(ctx, grantId, ctx.userId)` au repo — le motif `dto.reason`
 *       n'est **PAS** transmis (pas de colonne dédiée en base)
 *     - `revokedAt` (Date) → ISO 8601
 *     - `revokedBy` propagé tel quel
 *     - `periodFrom` / `periodTo` (déjà en `string` côté row) préservés
 *     - `validUntil` (Date | null) → ISO 8601 ou null
 *   - **Motif de révocation** :
 *     - le `reason` est loggé mais n'apparaît pas dans l'appel au repo
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/use-cases/revoke-access.use-case.ts`
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AccessGrantsRow } from '../grants/grants.repository';
import { RevokeAccessUseCase } from './revoke-access.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte tenant complet (org-scoped) pour les tests. Les tests qui
 * veulent déclencher `requireOrgId` ou la garde `userId` surchargent
 * le champ concerné.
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

/**
 * Row `access_grants` minimale avec tous les champs du `SELECT_COLUMNS`
 * du repo. Surchargée par test pour les cas spécifiques.
 */
function makeGrantRow(
  overrides: Partial<AccessGrantsRow> = {},
): AccessGrantsRow {
  return {
    id: 'grant-uuid',
    membershipId: 'membership-uuid',
    roleId: 'role-uuid',
    status: 'revoked',
    periodFrom: null,
    periodTo: null,
    validUntil: null,
    grantedBy: 'admin-uuid',
    grantedAt: new Date('2026-01-01T00:00:00Z'),
    revokedAt: new Date('2026-06-01T10:30:00Z'),
    revokedBy: 'admin-uuid',
    ...overrides,
  };
}

/** Harness : `AccessGrantsRepository` mocké. */
interface Harness {
  grants: {
    revoke: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    grants: { revoke: vi.fn() },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('RevokeAccessUseCase', () => {
  let harness: Harness;
  let useCase: RevokeAccessUseCase;

  beforeEach(() => {
    harness = createHarness();
    useCase = new RevokeAccessUseCase(harness.grants as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // Garde-fous d'entrée
  // ──────────────────────────────────────────────────────────────────────

  describe('garde-fous', () => {
    it('500 si organizationId absent (endpoint non protégé)', async () => {
      await expect(
        useCase.execute(makeCtx({ organizationId: null }), 'grant-uuid', {
          reason: 'Mission terminée',
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.grants.revoke).not.toHaveBeenCalled();
    });

    it('500 si userId absent (SessionGuard manquant)', async () => {
      await expect(
        useCase.execute(makeCtx({ userId: null }), 'grant-uuid', {
          reason: 'Mission terminée',
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.grants.revoke).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Not found
  // ──────────────────────────────────────────────────────────────────────

  describe('not found', () => {
    it('404 si le repo retourne null (introuvable / déjà révoqué / RLS)', async () => {
      harness.grants.revoke.mockResolvedValue(null);

      await expect(
        useCase.execute(makeCtx(), 'grant-uuid', {
          reason: 'Mission terminée',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 avec code access_grants.not_found_or_revoked', async () => {
      harness.grants.revoke.mockResolvedValue(null);

      await expect(
        useCase.execute(makeCtx(), 'grant-uuid', {
          reason: 'Mission terminée',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'access_grants.not_found_or_revoked',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path', () => {
    it('passe (ctx, grantId, userId) au repo et retourne le DTO mappé', async () => {
      harness.grants.revoke.mockResolvedValue(makeGrantRow());

      const result = await useCase.execute(makeCtx(), 'grant-uuid', {
        reason: 'Mission terminée',
      });

      // Vérif appel repo : (ctx, grantId, userId) — 3 args exactement,
      // le motif n'est PAS transmis (pas de colonne dédiée).
      expect(harness.grants.revoke).toHaveBeenCalledTimes(1);
      expect(harness.grants.revoke).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-uuid',
          userId: 'admin-uuid',
        }),
        'grant-uuid',
        'admin-uuid',
      );

      // Vérif retour mappé
      expect(result.id).toBe('grant-uuid');
      expect(result.status).toBe('revoked');
      expect(result.revokedBy).toBe('admin-uuid');
      expect(result.revokedAt).toBe('2026-06-01T10:30:00.000Z');
      expect(result.grantedAt).toBe('2026-01-01T00:00:00.000Z');
    });

    it("le motif `reason` n'est pas transmis au repo (3 args seulement)", async () => {
      harness.grants.revoke.mockResolvedValue(makeGrantRow());

      await useCase.execute(makeCtx(), 'grant-uuid', {
        reason: 'Un motif très spécifique qui ne doit pas aller en base',
      });

      const callArgs = harness.grants.revoke.mock.calls[0];
      // Exactly 3 args — pas de 4ᵉ champ pour le reason
      expect(callArgs).toHaveLength(3);
      // Aucun argument ne contient la chaîne du motif
      expect(JSON.stringify(callArgs)).not.toContain('motif très spécifique');
    });

    it('periodFrom / periodTo (strings) préservés', async () => {
      harness.grants.revoke.mockResolvedValue(
        makeGrantRow({
          periodFrom: '2026-01-01',
          periodTo: '2026-12-31',
        }),
      );

      const result = await useCase.execute(makeCtx(), 'grant-uuid', {
        reason: 'Fin de mission',
      });

      expect(result.periodFrom).toBe('2026-01-01');
      expect(result.periodTo).toBe('2026-12-31');
    });

    it('validUntil null → null dans le DTO', async () => {
      harness.grants.revoke.mockResolvedValue(
        makeGrantRow({ validUntil: null }),
      );

      const result = await useCase.execute(makeCtx(), 'grant-uuid', {
        reason: 'Fin de mission',
      });

      expect(result.validUntil).toBeNull();
    });

    it('validUntil (Date) → ISO 8601 dans le DTO', async () => {
      harness.grants.revoke.mockResolvedValue(
        makeGrantRow({ validUntil: new Date('2026-06-30T23:59:59Z') }),
      );

      const result = await useCase.execute(makeCtx(), 'grant-uuid', {
        reason: 'Fin de mission',
      });

      expect(result.validUntil).toBe('2026-06-30T23:59:59.000Z');
    });

    it('revokedAt null (grant edge case) → null dans le DTO', async () => {
      // Cas défensif : le repo ne devrait jamais retourner revokedAt=null
      // après un UPDATE status='revoked' (trigger/CHECK garantit la cohérence),
      // mais on teste le mapping pour être exhaustif.
      harness.grants.revoke.mockResolvedValue(
        makeGrantRow({ revokedAt: null, revokedBy: null }),
      );

      const result = await useCase.execute(makeCtx(), 'grant-uuid', {
        reason: 'Fin de mission',
      });

      expect(result.revokedAt).toBeNull();
      expect(result.revokedBy).toBeNull();
    });
  });
});
