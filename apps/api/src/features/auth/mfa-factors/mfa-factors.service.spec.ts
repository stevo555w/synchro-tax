/**
 * Rôle : Tests unitaires de `MfaFactorsService`. Repository + services
 * mockés — aucune connexion DB ni résolution réelle de Vault.
 *
 *
 * Vérifie :
 *   - enrôlement : refus 409 si TOTP confirmé existe déjà
 *   - enrôlement : révocation des orphelins non confirmés
 *   - enrôlement : secret écrit dans Vault avant `repo.create()`
 *   - enrôlement : retourne factorId + secret + otpauthUri + recoveryCodes
 *   - confirmation : refus 400 si code TOTP invalide
 *   - confirmation : refus 404 si facteur introuvable
 *   - confirmation : Vault résolu avant `totp.verifyCode()`
 *   - confirmation : marque `confirmed_at` en cas de succès
 *   - révocation : supprime les codes de secours si kind=totp
 *   - révocation : refus 404 si déjà révoqué/introuvable
 *   - verifyTotpForLogin : Vault résolu, retourne ok si code valide
 *   - verifyTotpForLogin : retourne !ok si aucun facteur
 *   - verifyTotpForLogin : retourne !ok si la résolution Vault échoue
 *   - hasConfirmedTotp : `true`/`false` selon présence
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/mfa-factors/mfa-factors.service.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity, 0019_channels_security
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { MfaFactorRow } from './mfa-factors.repository';
import { MfaFactorsService } from './mfa-factors.service';

function makeCtx(): TenantContext {
  return { userId: 'user-uuid', organizationIds: [] };
}

/**
 * Ligne `mfa_factors` — le secret est référencé par une URI Vault opaque.
 */
function makeFactor(overrides: Partial<MfaFactorRow> = {}): MfaFactorRow {
  return {
    id: 'factor-uuid',
    kind: 'totp',
    label: 'Google Authenticator',
    secretReference: 'vault://123e4567-e89b-42d3-a456-426614174000',
    credentialId: null,
    confirmedAt: new Date('2026-06-01T10:00:00Z'),
    lastUsedAt: null,
    createdAt: new Date('2026-06-01T09:55:00Z'),
    revokedAt: null,
    ...overrides,
  };
}

describe('MfaFactorsService', () => {
  let repo: ReturnType<typeof makeRepo>;
  let totp: ReturnType<typeof makeTotp>;
  let recoveryCodes: ReturnType<typeof makeRecoveryCodes>;
  let secretVault: ReturnType<typeof makeSecretVault>;
  let service: MfaFactorsService;

  function makeRepo() {
    return {
      findByIdForUser: vi.fn(),
      listForUser: vi.fn(),
      findConfirmedTotpForUser: vi.fn(),
      create: vi.fn(),
      confirm: vi.fn(),
      revoke: vi.fn(),
      touchLastUsed: vi.fn(),
    };
  }

  function makeTotp() {
    return {
      generateSecret: vi.fn(),
      buildOtpAuthUri: vi.fn(),
      verifyCode: vi.fn(),
    };
  }

  function makeRecoveryCodes() {
    return {
      generateForUser: vi.fn(),
      deleteAllForUser: vi.fn(),
    };
  }

  function makeSecretVault() {
    return {
      store: vi
        .fn()
        .mockResolvedValue('vault://123e4567-e89b-42d3-a456-426614174000'),
      resolve: vi.fn().mockResolvedValue('mock-totp-secret'),
      delete: vi.fn().mockResolvedValue(undefined),
    };
  }

  beforeEach(() => {
    repo = makeRepo();
    totp = makeTotp();
    recoveryCodes = makeRecoveryCodes();
    secretVault = makeSecretVault();
    service = new MfaFactorsService(
      repo as never,
      totp as never,
      recoveryCodes as never,
      secretVault as never,
      { findById: vi.fn().mockResolvedValue(null) } as never,
      { send: vi.fn(), commonText: vi.fn(() => 'inconnu') } as never,
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // enrollTotp
  // ══════════════════════════════════════════════════════════════════════════

  describe('enrollTotp', () => {
    it('refuse 409 si un TOTP confirmé existe déjà', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(makeFactor());

      await expect(
        service.enrollTotp(makeCtx(), 'user-uuid', {}),
      ).rejects.toThrow(ConflictException);

      expect(repo.create).not.toHaveBeenCalled();
    });

    it('révoque les orphelins non confirmés avant insertion', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(null);
      repo.listForUser.mockResolvedValue([
        makeFactor({ id: 'orphan-1', confirmedAt: null }),
        makeFactor({ id: 'orphan-2', confirmedAt: null }),
      ]);
      totp.generateSecret.mockReturnValue('SECRET32');
      totp.buildOtpAuthUri.mockReturnValue('otpauth://totp/...');
      recoveryCodes.generateForUser.mockResolvedValue(['A1B2C-3D4E5']);
      repo.create.mockResolvedValue(makeFactor({ confirmedAt: null }));

      await service.enrollTotp(makeCtx(), 'user-uuid', {});

      expect(repo.revoke).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'orphan-1',
      );
      expect(repo.revoke).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'orphan-2',
      );
    });

    it('stocke le secret dans Vault AVANT repo.create()', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(null);
      repo.listForUser.mockResolvedValue([]);
      totp.generateSecret.mockReturnValue('SECRET32');
      totp.buildOtpAuthUri.mockReturnValue('otpauth://totp/...');
      recoveryCodes.generateForUser.mockResolvedValue([]);
      repo.create.mockResolvedValue(makeFactor({ confirmedAt: null }));

      await service.enrollTotp(makeCtx(), 'user-uuid', {});

      expect(secretVault.store).toHaveBeenCalledWith(
        'SECRET32',
        'mfa-totp-factor',
        'TOTP secret for an MFA factor',
      );
      expect(repo.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          secretReference: 'vault://123e4567-e89b-42d3-a456-426614174000',
        }),
      );
      // ⚠️ Assertion défensive : le secret en clair ne doit JAMAIS
      // apparaître dans les arguments de repo.create.
      const createArgs = JSON.stringify(repo.create.mock.calls[0]);
      expect(createArgs).not.toContain('"SECRET32"');
    });

    it('retourne factorId + secret + otpauthUri + recoveryCodes', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(null);
      repo.listForUser.mockResolvedValue([]);
      totp.generateSecret.mockReturnValue('SECRET32');
      totp.buildOtpAuthUri.mockReturnValue('otpauth://totp/...');
      recoveryCodes.generateForUser.mockResolvedValue([
        'A1B2C-3D4E5',
        'F6G7H-8J9K0',
      ]);
      repo.create.mockResolvedValue(makeFactor({ confirmedAt: null }));

      const result = await service.enrollTotp(makeCtx(), 'user-uuid', {});

      expect(result.factorId).toBe('factor-uuid');
      // ⚠️ Le retour au client contient le secret EN CLAIR (une fois)
      expect(result.secret).toBe('SECRET32');
      expect(result.otpauthUri).toBe('otpauth://totp/...');
      expect(result.recoveryCodes).toEqual(['A1B2C-3D4E5', 'F6G7H-8J9K0']);
    });

    it('traduit 23505 en 409 (course sur contrainte)', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(null);
      repo.listForUser.mockResolvedValue([]);
      totp.generateSecret.mockReturnValue('SECRET32');
      recoveryCodes.generateForUser.mockResolvedValue([]);
      repo.create.mockRejectedValue(
        Object.assign(new Error(), { code: '23505' }),
      );

      await expect(
        service.enrollTotp(makeCtx(), 'user-uuid', {}),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // confirmTotp
  // ══════════════════════════════════════════════════════════════════════════

  describe('confirmTotp', () => {
    it('refuse 404 si le facteur est introuvable', async () => {
      repo.findByIdForUser.mockResolvedValue(null);

      await expect(
        service.confirmTotp(makeCtx(), 'user-uuid', 'factor-uuid', {
          code: '123456',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('résout le secret Vault AVANT totp.verifyCode()', async () => {
      repo.findByIdForUser.mockResolvedValue(makeFactor());
      repo.findConfirmedTotpForUser.mockResolvedValue(makeFactor());
      totp.verifyCode.mockReturnValue(false);

      await expect(
        service.confirmTotp(makeCtx(), 'user-uuid', 'factor-uuid', {
          code: '999999',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(secretVault.resolve).toHaveBeenCalledWith(
        'vault://123e4567-e89b-42d3-a456-426614174000',
      );
      expect(totp.verifyCode).toHaveBeenCalledWith(
        'mock-totp-secret',
        '999999',
      );
      expect(repo.confirm).not.toHaveBeenCalled();
    });

    it('marque confirmed_at si le code est valide', async () => {
      repo.findByIdForUser.mockResolvedValue(makeFactor());
      repo.findConfirmedTotpForUser.mockResolvedValue(makeFactor());
      totp.verifyCode.mockReturnValue(true);
      repo.confirm.mockResolvedValue(makeFactor());

      const result = await service.confirmTotp(
        makeCtx(),
        'user-uuid',
        'factor-uuid',
        { code: '123456' },
      );

      expect(repo.confirm).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'factor-uuid',
      );
      expect(result.confirmedAt).not.toBeNull();
    });

    it('refuse 400 si le secret est introuvable (facteur orphelin)', async () => {
      repo.findByIdForUser.mockResolvedValue(makeFactor());
      repo.findConfirmedTotpForUser.mockResolvedValue(null);

      await expect(
        service.confirmTotp(makeCtx(), 'user-uuid', 'factor-uuid', {
          code: '123456',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(secretVault.resolve).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // revoke
  // ══════════════════════════════════════════════════════════════════════════

  describe('revoke', () => {
    it('refuse 404 si le facteur est introuvable/déjà révoqué', async () => {
      repo.revoke.mockResolvedValue(null);

      await expect(
        service.revoke(makeCtx(), 'user-uuid', 'factor-uuid', {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('supprime les codes de secours si kind=totp', async () => {
      repo.revoke.mockResolvedValue(makeFactor({ revokedAt: new Date() }));

      await service.revoke(makeCtx(), 'user-uuid', 'factor-uuid', {});

      expect(recoveryCodes.deleteAllForUser).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
      );
    });

    it('ne supprime PAS les codes de secours si kind != totp', async () => {
      repo.revoke.mockResolvedValue(
        makeFactor({ kind: 'webauthn', revokedAt: new Date() }),
      );

      await service.revoke(makeCtx(), 'user-uuid', 'factor-uuid', {});

      expect(recoveryCodes.deleteAllForUser).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // verifyTotpForLogin
  // ══════════════════════════════════════════════════════════════════════════

  describe('verifyTotpForLogin', () => {
    it('retourne { ok: false } si aucun TOTP confirmé', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(null);

      const result = await service.verifyTotpForLogin(
        makeCtx(),
        'user-uuid',
        '123456',
      );

      expect(result).toEqual({ ok: false });
      expect(secretVault.resolve).not.toHaveBeenCalled();
    });

    it.each(['legacy-secret-value', 'vault://not-an-id'])(
      'refuse la référence non Vault/UUID invalide (%s)',
      async (secretReference) => {
        repo.findConfirmedTotpForUser.mockResolvedValue(
          makeFactor({ secretReference }),
        );

        const result = await service.verifyTotpForLogin(
          makeCtx(),
          'user-uuid',
          '123456',
        );

        expect(result).toEqual({ ok: false });
        expect(secretVault.resolve).not.toHaveBeenCalled();
      },
    );

    it('retourne { ok: false } si code invalide', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(makeFactor());
      totp.verifyCode.mockReturnValue(false);

      const result = await service.verifyTotpForLogin(
        makeCtx(),
        'user-uuid',
        '999999',
      );

      expect(result).toEqual({ ok: false });
      expect(secretVault.resolve).toHaveBeenCalled();
    });

    it('retourne { ok: true, factorId } et touche last_used_at', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(makeFactor());
      totp.verifyCode.mockReturnValue(true);

      const result = await service.verifyTotpForLogin(
        makeCtx(),
        'user-uuid',
        '123456',
      );

      expect(result).toEqual({ ok: true, factorId: 'factor-uuid' });
      expect(repo.touchLastUsed).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'factor-uuid',
      );
    });

    it('retourne { ok: false } si la résolution Vault échoue', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(makeFactor());
      secretVault.resolve.mockRejectedValue(new Error('Vault unavailable'));

      const result = await service.verifyTotpForLogin(
        makeCtx(),
        'user-uuid',
        '123456',
      );

      // Pas de propagation — le service retourne { ok: false } pour ne
      // pas exposer l'état interne (compromission DB) au client.
      expect(result).toEqual({ ok: false });
      // verifyCode n'est PAS appelé (le secret est illisible)
      expect(totp.verifyCode).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // hasConfirmedTotp
  // ══════════════════════════════════════════════════════════════════════════

  describe('hasConfirmedTotp', () => {
    it('retourne true si un TOTP confirmé existe', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(makeFactor());

      const result = await service.hasConfirmedTotp(makeCtx(), 'user-uuid');

      expect(result).toBe(true);
    });

    it('retourne false si aucun TOTP confirmé', async () => {
      repo.findConfirmedTotpForUser.mockResolvedValue(null);

      const result = await service.hasConfirmedTotp(makeCtx(), 'user-uuid');

      expect(result).toBe(false);
    });
  });
});
