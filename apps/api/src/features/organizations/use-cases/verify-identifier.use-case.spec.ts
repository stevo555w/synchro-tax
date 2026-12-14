/**
 * Rôle : Tests unitaires de `VerifyIdentifierUseCase`. Les deux
 * repositories (`OrganizationIdentifiersRepository`,
 * `OrganizationVerificationsRepository`) sont mockés via `vi.fn()` —
 * aucune connexion DB, aucun réseau.
 *
 * Couverture exhaustive :
 *   - `execute` :
 *     - 500 si `organizationId` absent
 *     - 500 si `userId` absent
 *     - 400 si `result='verified'` sans `source`
 *     - 404 si l'identifiant est introuvable/inactif
 *     - 404 si `setVerified` retourne null (race entre findById et setVerified)
 *     - happy path verified : update + audit row avec `checkedBy=userId`
 *     - happy path failed sans source : défaut `manual_review` sur l'audit
 *     - happy path integration : `checkedBy=null` sur l'audit
 *     - `checkType` inféré : 'niu', 'activity', 'identity'
 *     - audit row échoue → best-effort (n'empêche pas la réponse)
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/use-cases/verify-identifier.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { OrganizationIdentifiersRow } from '../identifiers/identifiers.repository';
import { VerifyIdentifierUseCase } from './verify-identifier.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['organization.read', 'organization.update']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeIdentifierRow(
  overrides: Partial<OrganizationIdentifiersRow> = {},
): OrganizationIdentifiersRow {
  return {
    id: 'id-uuid',
    organizationId: 'org-uuid',
    schemeCode: 'cm_niu',
    value: 'P123456789012A',
    verificationResult: 'pending',
    verificationSource: null,
    verifiedAt: null,
    isPrimary: false,
    active: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  identifiers: {
    findById: ReturnType<typeof vi.fn>;
    setVerified: ReturnType<typeof vi.fn>;
  };
  verifications: {
    create: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    identifiers: {
      findById: vi.fn(),
      setVerified: vi.fn(),
    },
    verifications: {
      create: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('VerifyIdentifierUseCase', () => {
  let harness: Harness;
  let useCase: VerifyIdentifierUseCase;

  beforeEach(() => {
    harness = createHarness();
    useCase = new VerifyIdentifierUseCase(
      harness.identifiers as never,
      harness.verifications as never,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // Garde-fous
  // ──────────────────────────────────────────────────────────────────────

  describe('garde-fous', () => {
    it('500 si organizationId absent', async () => {
      await expect(
        useCase.execute(makeCtx({ organizationId: null }), 'id-uuid', {
          result: 'failed',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.identifiers.findById).not.toHaveBeenCalled();
    });

    it('500 si userId absent', async () => {
      await expect(
        useCase.execute(makeCtx({ userId: null }), 'id-uuid', {
          result: 'failed',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(harness.identifiers.findById).not.toHaveBeenCalled();
    });

    it('400 si result=verified sans source', async () => {
      await expect(
        useCase.execute(makeCtx(), 'id-uuid', {
          result: 'verified',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(harness.identifiers.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Not found
  // ──────────────────────────────────────────────────────────────────────

  describe('not found', () => {
    it('404 si identifiant introuvable', async () => {
      harness.identifiers.findById.mockResolvedValue(null);

      await expect(
        useCase.execute(makeCtx(), 'id-uuid', {
          result: 'failed',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(NotFoundException);

      expect(harness.identifiers.setVerified).not.toHaveBeenCalled();
    });

    it('404 si setVerified retourne null (race)', async () => {
      harness.identifiers.findById.mockResolvedValue(makeIdentifierRow());
      harness.identifiers.setVerified.mockResolvedValue(null);

      await expect(
        useCase.execute(makeCtx(), 'id-uuid', {
          result: 'failed',
          source: null,
          externalReference: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy paths
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path verified + manual_review', () => {
    it('UPDATE identifier + INSERT audit avec checkedBy=userId', async () => {
      harness.identifiers.findById.mockResolvedValue(
        makeIdentifierRow({ schemeCode: 'cm_niu' }),
      );
      harness.identifiers.setVerified.mockResolvedValue(
        makeIdentifierRow({
          verificationResult: 'verified',
          verificationSource: 'manual_review',
          verifiedAt: new Date('2026-06-01T00:00:00Z'),
        }),
      );
      harness.verifications.create.mockResolvedValue({});

      const result = await useCase.execute(makeCtx(), 'id-uuid', {
        result: 'verified',
        source: 'manual_review',
        externalReference: 'DGI-2026-001',
      });

      // setVerified appelé avec (id, result, source)
      expect(harness.identifiers.setVerified).toHaveBeenCalledWith(
        expect.anything(),
        'id-uuid',
        'verified',
        'manual_review',
      );

      // create audit : checkType='niu' (scheme contains 'niu'), checkedBy=userId
      expect(harness.verifications.create).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        'admin-uuid', // ← checkedBy = userId pour manual_review
        {
          checkType: 'niu',
          result: 'verified',
          source: 'manual_review',
          externalReference: 'DGI-2026-001',
        },
      );

      expect(result.verificationResult).toBe('verified');
      expect(result.verificationSource).toBe('manual_review');
      expect(result.verifiedAt).toBe('2026-06-01T00:00:00.000Z');
    });
  });

  describe('happy path failed sans source', () => {
    it("défaut source=manual_review sur l'audit + checkedBy=userId", async () => {
      harness.identifiers.findById.mockResolvedValue(makeIdentifierRow());
      harness.identifiers.setVerified.mockResolvedValue(
        makeIdentifierRow({ verificationResult: 'failed' }),
      );
      harness.verifications.create.mockResolvedValue({});

      await useCase.execute(makeCtx(), 'id-uuid', {
        result: 'failed',
        source: null,
        externalReference: null,
      });

      // setVerified avec source=null (autorisé pour result=failed)
      expect(harness.identifiers.setVerified).toHaveBeenCalledWith(
        expect.anything(),
        'id-uuid',
        'failed',
        null,
      );

      // audit : source défaut = manual_review, checkedBy = userId
      expect(harness.verifications.create).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        'admin-uuid',
        expect.objectContaining({
          result: 'failed',
          source: 'manual_review',
        }),
      );
    });
  });

  describe('happy path integration', () => {
    it("checkedBy=null sur l'audit", async () => {
      harness.identifiers.findById.mockResolvedValue(makeIdentifierRow());
      harness.identifiers.setVerified.mockResolvedValue(
        makeIdentifierRow({
          verificationResult: 'verified',
          verificationSource: 'integration',
        }),
      );
      harness.verifications.create.mockResolvedValue({});

      await useCase.execute(makeCtx(), 'id-uuid', {
        result: 'verified',
        source: 'integration',
        externalReference: null,
      });

      // audit : checkedBy = null pour integration
      expect(harness.verifications.create).toHaveBeenCalledWith(
        expect.anything(),
        'org-uuid',
        null, // ← checkedBy = null pour integration
        expect.objectContaining({ source: 'integration' }),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // checkType inféré
  // ──────────────────────────────────────────────────────────────────────

  describe('checkType inféré', () => {
    it('schemeCode contenant "niu" → checkType="niu"', async () => {
      harness.identifiers.findById.mockResolvedValue(
        makeIdentifierRow({ schemeCode: 'cm_niu' }),
      );
      harness.identifiers.setVerified.mockResolvedValue(
        makeIdentifierRow({ verificationResult: 'failed' }),
      );
      harness.verifications.create.mockResolvedValue({});

      await useCase.execute(makeCtx(), 'id-uuid', {
        result: 'failed',
        source: 'manual_review',
        externalReference: null,
      });

      expect(harness.verifications.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ checkType: 'niu' }),
      );
    });

    it('schemeCode contenant "rccm" → checkType="activity"', async () => {
      harness.identifiers.findById.mockResolvedValue(
        makeIdentifierRow({ schemeCode: 'cm_rccm' }),
      );
      harness.identifiers.setVerified.mockResolvedValue(
        makeIdentifierRow({ verificationResult: 'failed' }),
      );
      harness.verifications.create.mockResolvedValue({});

      await useCase.execute(makeCtx(), 'id-uuid', {
        result: 'failed',
        source: 'manual_review',
        externalReference: null,
      });

      expect(harness.verifications.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ checkType: 'activity' }),
      );
    });

    it('autre schemeCode → checkType="identity" (défaut)', async () => {
      harness.identifiers.findById.mockResolvedValue(
        makeIdentifierRow({ schemeCode: 'ga_cni' }),
      );
      harness.identifiers.setVerified.mockResolvedValue(
        makeIdentifierRow({ verificationResult: 'failed' }),
      );
      harness.verifications.create.mockResolvedValue({});

      await useCase.execute(makeCtx(), 'id-uuid', {
        result: 'failed',
        source: 'manual_review',
        externalReference: null,
      });

      expect(harness.verifications.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ checkType: 'identity' }),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Audit best-effort
  // ──────────────────────────────────────────────────────────────────────

  describe('audit best-effort', () => {
    it('si verifications.create throw, la réponse reste OK', async () => {
      harness.identifiers.findById.mockResolvedValue(makeIdentifierRow());
      harness.identifiers.setVerified.mockResolvedValue(
        makeIdentifierRow({ verificationResult: 'failed' }),
      );
      harness.verifications.create.mockRejectedValue(
        new Error('Transient DB error'),
      );

      // Ne throw pas — l'audit est best-effort
      const result = await useCase.execute(makeCtx(), 'id-uuid', {
        result: 'failed',
        source: 'manual_review',
        externalReference: null,
      });

      expect(result.verificationResult).toBe('failed');
      // L'identifiant a bien été mis à jour même si l'audit a échoué
      expect(harness.identifiers.setVerified).toHaveBeenCalledTimes(1);
    });
  });
});
