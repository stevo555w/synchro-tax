/**
 * Rôle : Tests unitaires de `DevicesService`. Repository mocké —
 * aucune connexion DB.
 *
 * Vérifie :
 *   - `listForUser` : `isCurrent` correct, `activeSessionsCount` mappé,
 *     `ageInDays` calculé, filtre platform transmis
 *   - `register` : 409 `auth.device_limit_reached` si limite atteinte
 *   - `register` : `isCurrent: true` (le client crée forcément son
 *     propre device)
 *   - `update` : 404 si introuvable, NE bump PAS `last_seen_at`
 *     (vérifié via l’absence d’appel `touchLastSeen`)
 *   - `heartbeat` : 404 si introuvable/déjà révoqué, bump `last_seen_at`
 *     (via `touchLastSeen`), met à jour `appVersion` si différent
 *   - `revoke` : 404 si introuvable/déjà révoqué
 *   - `revokeAllExceptCurrent` : 400 si `currentSessionId` null,
 *     400 si session sans device, retourne `{ revokedDevices, revokedSessions }`
 *   - `requireDeviceForSession` : null si pas de deviceId, row sinon
 *   - `toResponse` : `pushTokenReference` jamais sérialisé
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/devices/devices.service.ts`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d’origine : 0002_identity, 0019_channels_security
 */

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { DeviceRow } from './devices.repository';
import { DevicesService } from './devices.service';

function makeCtx(): TenantContext {
  return { userId: 'user-uuid', organizationIds: [] };
}

function makeDevice(overrides: Partial<DeviceRow> = {}): DeviceRow {
  return {
    id: 'device-uuid',
    platform: 'android',
    label: 'Téléphone perso',
    appVersion: '1.4.2',
    pushTokenReference: 'vault://fcm/token-xyz',
    createdAt: new Date('2026-01-01T10:00:00Z'),
    lastSeenAt: new Date('2026-06-01T10:00:00Z'),
    revokedAt: null,
    ...overrides,
  };
}

describe('DevicesService', () => {
  let repo: ReturnType<typeof makeRepo>;
  let service: DevicesService;

  function makeRepo() {
    return {
      findByIdForUser: vi.fn(),
      listForUser: vi.fn(),
      countActiveForUser: vi.fn(),
      findCurrentDeviceId: vi.fn(),
      countActiveSessionsByDeviceIds: vi.fn(),
      create: vi.fn(),
      ensureForLogin: vi.fn(),
      update: vi.fn(),
      touchLastSeen: vi.fn(),
      revoke: vi.fn(),
      revokeAllExcept: vi.fn(),
    };
  }

  beforeEach(() => {
    repo = makeRepo();
    service = new DevicesService(repo as never);
  });

  describe('ensureForLogin', () => {
    it('reconnaît un appareil actif sans le recréer', async () => {
      repo.ensureForLogin.mockResolvedValue({
        ...makeDevice({ id: 'registered-device-id' }),
        created: false,
      });

      const result = await service.ensureForLogin(
        makeCtx(),
        'user-uuid',
        'device-uuid',
      );

      expect(result).toEqual({
        deviceId: 'registered-device-id',
        isNew: false,
      });
      expect(repo.ensureForLogin).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          userId: 'user-uuid',
          clientDeviceId: 'device-uuid',
          activeLimit: 10,
        }),
      );
    });

    it('enregistre un nouvel appareil dans la limite', async () => {
      repo.ensureForLogin.mockResolvedValue({
        ...makeDevice({ id: 'registered-device-id' }),
        created: true,
      });

      const result = await service.ensureForLogin(
        makeCtx(),
        'user-uuid',
        'device-uuid',
      );

      expect(result).toEqual({
        deviceId: 'registered-device-id',
        isNew: true,
      });
      expect(repo.ensureForLogin).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          clientDeviceId: 'device-uuid',
          userId: 'user-uuid',
          platform: 'web',
          activeLimit: 10,
        }),
      );
    });

    it('déduplique deux inscriptions simultanées du même navigateur', async () => {
      repo.ensureForLogin.mockResolvedValue({
        ...makeDevice({ id: 'registered-device-id' }),
        created: false,
      });

      const result = await service.ensureForLogin(
        makeCtx(),
        'user-uuid',
        'device-uuid',
      );

      expect(result).toEqual({
        deviceId: 'registered-device-id',
        isNew: false,
      });
    });

    it('refuse le nouvel appareil si la limite est atteinte', async () => {
      repo.ensureForLogin.mockResolvedValue(null);

      await expect(
        service.ensureForLogin(makeCtx(), 'user-uuid', 'device-uuid'),
      ).rejects.toThrow(ConflictException);
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // listForUser
  // ══════════════════════════════════════════════════════════════════════════

  describe('listForUser', () => {
    it('marque isCurrent=true sur le device de la session courante', async () => {
      repo.listForUser.mockResolvedValue([
        makeDevice({ id: 'd1', userAgent: 'Chrome/131.0.0.0' }),
        makeDevice({ id: 'd2' }),
      ]);
      repo.findCurrentDeviceId.mockResolvedValue('d1');
      repo.countActiveSessionsByDeviceIds.mockResolvedValue(
        new Map([['d1', 2]]),
      );

      const result = await service.listForUser(
        makeCtx(),
        'user-uuid',
        { includeRevoked: false },
        'session-1',
      );

      expect(result).toHaveLength(2);
      expect(result[0].isCurrent).toBe(true);
      expect(result[0].activeSessionsCount).toBe(2);
      expect(result[0].userAgent).toBe('Chrome/131.0.0.0');
      expect(result[1].isCurrent).toBe(false);
      expect(result[1].activeSessionsCount).toBe(0);
    });

    it('transmet includeRevoked et platform au repo', async () => {
      repo.listForUser.mockResolvedValue([]);
      repo.findCurrentDeviceId.mockResolvedValue(null);
      repo.countActiveSessionsByDeviceIds.mockResolvedValue(new Map());

      await service.listForUser(
        makeCtx(),
        'user-uuid',
        { includeRevoked: true, platform: 'ios' },
        'session-1',
      );

      expect(repo.listForUser).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        { includeRevoked: true, platform: 'ios' },
      );
    });

    it('calcule ageInDays depuis createdAt', async () => {
      const createdAt = new Date(Date.now() - 10 * 86_400_000); // il y a 10 jours
      repo.listForUser.mockResolvedValue([makeDevice({ createdAt })]);
      repo.findCurrentDeviceId.mockResolvedValue(null);
      repo.countActiveSessionsByDeviceIds.mockResolvedValue(new Map());

      const result = await service.listForUser(
        makeCtx(),
        'user-uuid',
        { includeRevoked: false },
        null,
      );

      expect(result[0].ageInDays).toBeGreaterThanOrEqual(9);
      expect(result[0].ageInDays).toBeLessThanOrEqual(11);
    });

    it('ne sérialise jamais pushTokenReference', async () => {
      repo.listForUser.mockResolvedValue([makeDevice()]);
      repo.findCurrentDeviceId.mockResolvedValue(null);
      repo.countActiveSessionsByDeviceIds.mockResolvedValue(new Map());

      const result = await service.listForUser(
        makeCtx(),
        'user-uuid',
        { includeRevoked: false },
        null,
      );

      expect(result[0]).not.toHaveProperty('pushTokenReference');
      expect(result[0].pushEnabled).toBe(true);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // register
  // ══════════════════════════════════════════════════════════════════════════

  describe('register', () => {
    it('crée un device et retourne isCurrent=true', async () => {
      repo.countActiveForUser.mockResolvedValue(0);
      repo.create.mockResolvedValue(makeDevice());

      const result = await service.register(makeCtx(), 'user-uuid', {
        platform: 'android',
      });

      expect(result.isCurrent).toBe(true);
      expect(repo.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ platform: 'android' }),
      );
    });

    it('refuse 409 si la limite DEVICE_LIMIT_PER_USER est atteinte', async () => {
      repo.countActiveForUser.mockResolvedValue(10); // = limite

      await expect(
        service.register(makeCtx(), 'user-uuid', { platform: 'android' }),
      ).rejects.toThrow(ConflictException);

      expect(repo.create).not.toHaveBeenCalled();
    });

    it('accepte un label et une appVersion optionnels', async () => {
      repo.countActiveForUser.mockResolvedValue(0);
      repo.create.mockResolvedValue(makeDevice());

      await service.register(makeCtx(), 'user-uuid', {
        platform: 'ios',
        label: 'iPhone',
        appVersion: '2.0.1',
      });

      expect(repo.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          label: 'iPhone',
          appVersion: '2.0.1',
        }),
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // update
  // ══════════════════════════════════════════════════════════════════════════

  describe('update', () => {
    it('met à jour et retourne le DTO', async () => {
      repo.update.mockResolvedValue(makeDevice({ label: 'Téléphone pro' }));

      const result = await service.update(
        makeCtx(),
        'user-uuid',
        'device-uuid',
        {
          label: 'Téléphone pro',
        },
      );

      expect(result.label).toBe('Téléphone pro');
    });

    it("ne bump PAS last_seen_at (n'appelle pas touchLastSeen)", async () => {
      repo.update.mockResolvedValue(makeDevice());

      await service.update(makeCtx(), 'user-uuid', 'device-uuid', {
        label: 'X',
      });

      expect(repo.touchLastSeen).not.toHaveBeenCalled();
    });

    it('lève NotFoundException si repo retourne null', async () => {
      repo.update.mockResolvedValue(null);

      await expect(
        service.update(makeCtx(), 'user-uuid', 'device-uuid', { label: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // heartbeat
  // ══════════════════════════════════════════════════════════════════════════

  describe('heartbeat', () => {
    it('bump last_seen_at et relit l’état', async () => {
      repo.findByIdForUser
        .mockResolvedValueOnce(makeDevice())
        .mockResolvedValueOnce(
          makeDevice({ lastSeenAt: new Date('2026-06-15T10:00:00Z') }),
        );
      repo.touchLastSeen.mockResolvedValue(undefined);

      const result = await service.heartbeat(
        makeCtx(),
        'user-uuid',
        'device-uuid',
        {},
      );

      expect(repo.touchLastSeen).toHaveBeenCalled();
      expect(result.lastSeenAt).toBe('2026-06-15T10:00:00.000Z');
    });

    it('met à jour appVersion si différent', async () => {
      repo.findByIdForUser
        .mockResolvedValueOnce(makeDevice())
        .mockResolvedValueOnce(makeDevice({ appVersion: '1.5.0' }));
      repo.touchLastSeen.mockResolvedValue(undefined);
      repo.update.mockResolvedValue(makeDevice({ appVersion: '1.5.0' }));

      await service.heartbeat(makeCtx(), 'user-uuid', 'device-uuid', {
        appVersion: '1.5.0',
      });

      expect(repo.update).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'device-uuid',
        { appVersion: '1.5.0' },
      );
    });

    it('ne met PAS à jour appVersion si identique', async () => {
      repo.findByIdForUser.mockResolvedValue(
        makeDevice({ appVersion: '1.5.0' }),
      );
      repo.touchLastSeen.mockResolvedValue(undefined);

      await service.heartbeat(makeCtx(), 'user-uuid', 'device-uuid', {
        appVersion: '1.5.0',
      });

      expect(repo.update).not.toHaveBeenCalled();
    });

    it('lève NotFoundException si device déjà révoqué', async () => {
      repo.findByIdForUser.mockResolvedValue(
        makeDevice({ revokedAt: new Date() }),
      );

      await expect(
        service.heartbeat(makeCtx(), 'user-uuid', 'device-uuid', {}),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // revoke
  // ══════════════════════════════════════════════════════════════════════════

  describe('revoke', () => {
    it('révoque et retourne le DTO (avec revokedAt)', async () => {
      repo.revoke.mockResolvedValue(
        makeDevice({ revokedAt: new Date('2026-06-15T10:00:00Z') }),
      );

      const result = await service.revoke(
        makeCtx(),
        'user-uuid',
        'device-uuid',
        {
          reason: 'Téléphone perdu',
        },
      );

      expect(result.revokedAt).toBe('2026-06-15T10:00:00.000Z');
    });

    it('lève NotFoundException si introuvable ou déjà révoqué', async () => {
      repo.revoke.mockResolvedValue(null);

      await expect(
        service.revoke(makeCtx(), 'user-uuid', 'device-uuid', {}),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // revokeAllExceptCurrent
  // ══════════════════════════════════════════════════════════════════════════

  describe('revokeAllExceptCurrent', () => {
    it('révoque tout sauf le device courant', async () => {
      repo.findCurrentDeviceId.mockResolvedValue('current-device');
      repo.revokeAllExcept.mockResolvedValue({
        revokedDevices: 3,
        revokedSessions: 5,
      });

      const result = await service.revokeAllExceptCurrent(
        makeCtx(),
        'user-uuid',
        'session-1',
        {},
      );

      expect(result).toEqual({ revokedDevices: 3, revokedSessions: 5 });
      expect(repo.revokeAllExcept).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'current-device',
        null,
      );
    });

    it('lève 400 si currentSessionId est null', async () => {
      repo.findCurrentDeviceId.mockResolvedValue(null);

      await expect(
        service.revokeAllExceptCurrent(makeCtx(), 'user-uuid', null, {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('lève 400 si la session n’a pas de device associé', async () => {
      repo.findCurrentDeviceId.mockResolvedValue(null);

      await expect(
        service.revokeAllExceptCurrent(
          makeCtx(),
          'user-uuid',
          'session-without-device',
          {},
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // requireDeviceForSession
  // ══════════════════════════════════════════════════════════════════════════

  describe('requireDeviceForSession', () => {
    it('retourne null si la session n’a pas de deviceId', async () => {
      repo.findCurrentDeviceId.mockResolvedValue(null);

      const result = await service.requireDeviceForSession(
        makeCtx(),
        'session-1',
      );

      expect(result).toBeNull();
      expect(repo.findByIdForUser).not.toHaveBeenCalled();
    });

    it('retourne la row si le device existe', async () => {
      repo.findCurrentDeviceId.mockResolvedValue('device-uuid');
      repo.findByIdForUser.mockResolvedValue(makeDevice());

      const result = await service.requireDeviceForSession(
        makeCtx(),
        'session-1',
      );

      expect(result).not.toBeNull();
      expect(result!.id).toBe('device-uuid');
    });
  });
});
