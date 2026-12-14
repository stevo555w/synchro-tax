/**
 * Rôle : Règles métier de `devices` :
 *   - enregistrement (limite `DEVICE_LIMIT_PER_USER` appliquée) ;
 *   - mise à jour partielle (config) ;
 *   - heartbeat (`last_seen_at` uniquement) ;
 *   - révocation ciblée + bulk (`revokeAllExceptCurrent`) avec
 *     cascade atomique sur les sessions ;
 *   - enrichissement des réponses (`isCurrent`, `activeSessionsCount`,
 *     `ageInDays`) ;
 *   - helper cross-use-case `requireDeviceForSession()`.
 *
 * Ne fait aucun SQL — toutes les requêtes passent par
 * `DevicesRepository`.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/devices/devices.repository.ts`
 *   - `apps/api/src/features/auth/devices/devices.dto.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `devices`, `user_sessions` (via repo).
 *
 * À implémenter :
 *   - `listForUser(ctx, userId, query, currentSessionId)`
 *   - `register(ctx, userId, dto)` → 201 `DeviceResponse`
 *   - `update(ctx, userId, id, dto)` → `DeviceResponse`
 *   - `heartbeat(ctx, userId, id, dto)` → `DeviceResponse`
 *   - `revoke(ctx, userId, id, dto)` → `DeviceResponse`
 *   - `revokeAllExceptCurrent(ctx, userId, currentSessionId, dto)`
 *   - `requireDeviceForSession(ctx, sessionId)` → `DeviceRow` (helper)
 *
 * À respecter :
 *   - **`pushTokenReference` jamais sérialisé** — exposé sous forme
 *     `pushEnabled: boolean`.
 *   - **`platform` immuable** — PATCH ne l’expose pas.
 *   - **PATCH ≠ heartbeat** — `update()` ne bump PAS `last_seen_at`.
 *     Seul `heartbeat()` le fait (et `POST /` initialise par DEFAULT
 *     DB).
 *   - **Limite `DEVICE_LIMIT_PER_USER`** — `register()` refuse si
 *     `countActiveForUser >= DEVICE_LIMIT_PER_USER` (409
 *     `auth.device_limit_reached`).
 *   - **Idempotence de révocation** — révoquer un device déjà
 *     révoqué → 404 (ne pas révéler l’état — pattern uniforme).
 *   - **`revokeAllExceptCurrent` exige `currentSessionId` non-null
 *     ET la session doit avoir un `device_id`** → 400
 *     `auth.device_current_unknown` sinon (impossible de deviner quoi
 *     exclure).
 *   - **`isCurrent`** : calculé via `findCurrentDeviceId(sessionId)` —
 *     faux si la session n’a pas de device (login sans device).
 *   - `activeSessionsCount` : un seul round-trip batch pour toute la
 *     page (`countActiveSessionsByDeviceIds`).
 *   - `ageInDays` : `floor((now() - created_at) / 1 jour)`.
 *
 * Migrations d’origine : 0002_identity, 0019_channels_security
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import {
  DEVICE_LIMIT_PER_USER,
  DeviceResponseDto,
  type HeartbeatDeviceDto,
  type ListDevicesQuery,
  type RegisterDeviceDto,
  type RevokeAllExceptCurrentDto,
  type RevokeDeviceDto,
  type UpdateDeviceDto,
} from './devices.dto';
import { DevicesRepository, type DeviceRow } from './devices.repository';

/** Millisecondes dans une journée (pour `ageInDays`). */
const MS_PER_DAY = 86_400_000;

export interface LoginDeviceResult {
  deviceId: string | null;
  isNew: boolean;
}

@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(private readonly repo: DevicesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les devices d’un utilisateur avec enrichissement :
   * `isCurrent`, `activeSessionsCount`, `ageInDays` et User-Agent de la
   * session la plus récemment active associée à chaque appareil.
   *
   * @param ctx              Contexte tenant
   * @param userId           UUID de l’utilisateur (typiquement `ctx.userId`)
   * @param query            Filtre (`includeRevoked`, `platform`)
   * @param currentSessionId Session qui émet la requête (pour
   *                         `isCurrent`) — `null` accepté
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
    query: ListDevicesQuery,
    currentSessionId: string | null,
  ): Promise<DeviceResponseDto[]> {
    const [rows, currentDeviceId] = await Promise.all([
      this.repo.listForUser(ctx, userId, {
        includeRevoked: query.includeRevoked,
        platform: query.platform,
      }),
      this.repo.findCurrentDeviceId(ctx, currentSessionId),
    ]);

    // Comptage batch des sessions actives (1 round-trip).
    const ids = rows.map((r) => r.id);
    const sessionCounts = await this.repo.countActiveSessionsByDeviceIds(
      ctx,
      userId,
      ids,
    );

    return rows.map((row) =>
      this.toResponse(row, {
        isCurrent: currentDeviceId !== null && row.id === currentDeviceId,
        activeSessionsCount: sessionCounts.get(row.id) ?? 0,
      }),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENREGISTREMENT
  // ══════════════════════════════════════════════════════════════════════════

  async ensureForLogin(
    ctx: TenantContext,
    userId: string,
    deviceId: string | null,
  ): Promise<LoginDeviceResult> {
    if (!deviceId) return { deviceId: null, isNew: false };

    const device = await this.repo.ensureForLogin(ctx, {
      clientDeviceId: deviceId,
      userId,
      platform: 'web',
      label: null,
      appVersion: null,
      pushTokenReference: null,
      activeLimit: DEVICE_LIMIT_PER_USER,
    });
    if (!device) this.throwDeviceLimitReached();

    this.logger.log(
      `Device ${device.created ? 'créé' : 'reconnu'} au login ` +
        `(user=${userId}, id=${device.id})`,
    );
    return { deviceId: device.id, isNew: device.created };
  }

  /**
   * Enregistre un nouveau device.
   *
   * Applique la limite `DEVICE_LIMIT_PER_USER`. Refuse (409) si
   * l’utilisateur a déjà atteint la limite — le client doit révoquer un
   * device inutilisé avant d’en créer un nouveau.
   *
   * ⚠️ Pas d’upsert : le client doit stocker l’`id` retourné localement
   *    et utiliser `PATCH /:id` pour les mises à jour ultérieures. Le
   *    `POST` crée toujours.
   *
   * @throws ConflictException (409 `auth.device_limit_reached`) si la
   *         limite est atteinte.
   */
  async register(
    ctx: TenantContext,
    userId: string,
    dto: RegisterDeviceDto,
  ): Promise<DeviceResponseDto> {
    // 1. Vérifie la limite AVANT l'INSERT (course acceptée — la limite
    //    peut être dépassée de 1 en cas de POST concurrents).
    const count = await this.repo.countActiveForUser(ctx, userId);
    this.assertDeviceCapacity(count);

    // 2. INSERT.
    const row = await this.repo.create(ctx, {
      userId,
      platform: dto.platform,
      label: dto.label ?? null,
      appVersion: dto.appVersion ?? null,
      pushTokenReference: dto.pushTokenReference ?? null,
    });

    this.logger.log(
      `Device créé (user=${userId}, id=${row.id}, platform=${row.platform})`,
    );

    return this.toResponse(row, {
      isCurrent: true, // le client qui appelle POST est nécessairement sur ce device
      activeSessionsCount: 0,
    });
  }

  private assertDeviceCapacity(count: number): void {
    if (count < DEVICE_LIMIT_PER_USER) return;

    this.throwDeviceLimitReached();
  }

  private throwDeviceLimitReached(): never {
    throw new ConflictException({
      type: 'https://guc.cm/errors/auth-device-limit-reached',
      title: 'Limite d’appareils atteinte',
      status: 409,
      code: 'auth.device_limit_reached',
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MISE À JOUR (config — ne bump PAS last_seen_at)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement un device (label, appVersion, ref push).
   *
   * ⚠️ **Ne bump PAS `last_seen_at`** — c’est le rôle de `heartbeat()`.
   * Changer un libellé n’est pas une activité.
   *
   * @throws NotFoundException (404) si le device n’existe pas, est déjà
   *         révoqué, ou appartient à un autre utilisateur.
   */
  async update(
    ctx: TenantContext,
    userId: string,
    id: string,
    dto: UpdateDeviceDto,
  ): Promise<DeviceResponseDto> {
    const updated = await this.repo.update(ctx, userId, id, {
      label: dto.label,
      appVersion: dto.appVersion,
      pushTokenReference: dto.pushTokenReference,
    });
    if (!updated) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Appareil introuvable',
        status: 404,
        detail:
          'Aucun appareil actif ne correspond à cet identifiant pour ce compte.',
        code: 'device.not_found',
      });
    }
    // `activeSessionsCount` et `isCurrent` ne sont pas recalculés ici —
    // le client les a déjà (il vient de lister, ou c’est le device
    // courant). Les mettre à 0/false serait trompeur.
    return this.toResponse(updated, {
      isCurrent: false,
      activeSessionsCount: 0,
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HEARTBEAT (last_seen_at uniquement)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Heartbeat léger — met à jour `last_seen_at` (throttlé 1 min côté
   * repo) et, si fourni et différent, `app_version`.
   *
   * Appelé au démarrage d’app ou au retour au premier plan. Ne fait pas
   * de `SELECT` préalable (best-effort).
   *
   * @throws NotFoundException (404) si le device n’existe pas ou est
   *         déjà révoqué.
   */
  async heartbeat(
    ctx: TenantContext,
    userId: string,
    id: string,
    dto: HeartbeatDeviceDto,
  ): Promise<DeviceResponseDto> {
    // 1. Charge le device (validation existence + état).
    const current = await this.repo.findByIdForUser(ctx, userId, id);
    if (!current || current.revokedAt) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Appareil introuvable',
        status: 404,
        code: 'device.not_found',
      });
    }

    // 2. Bump `last_seen_at` (throttlé côté repo).
    await this.repo.touchLastSeen(ctx, userId, id);

    // 3. Si `appVersion` fourni et différent, met à jour.
    if (dto.appVersion && dto.appVersion !== current.appVersion) {
      const updated = await this.repo.update(ctx, userId, id, {
        appVersion: dto.appVersion,
      });
      if (updated) {
        return this.toResponse(updated, {
          isCurrent: true,
          activeSessionsCount: 0,
        });
      }
    }

    // 4. Relit pour renvoyer `last_seen_at` à jour.
    const refreshed = await this.repo.findByIdForUser(ctx, userId, id);
    return this.toResponse(refreshed ?? current, {
      isCurrent: true,
      activeSessionsCount: 0,
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RÉVOCATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque un device. Cascade atomique sur ses sessions actives
   * (`revocation_reason = 'device_revoked'`) via le CTE du repo.
   *
   * @throws NotFoundException (404) si le device est introuvable, déjà
   *         révoqué, ou appartient à un autre utilisateur.
   */
  async revoke(
    ctx: TenantContext,
    userId: string,
    id: string,
    dto: RevokeDeviceDto,
  ): Promise<DeviceResponseDto> {
    const revoked = await this.repo.revoke(ctx, userId, id);
    if (!revoked) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Appareil introuvable',
        status: 404,
        detail:
          'Aucun appareil actif ne correspond à cet identifiant pour ce compte.',
        code: 'device.not_found',
      });
    }
    this.logger.log(
      `Device révoqué + sessions cascade (user=${userId}, device=${id}, reason=${dto.reason ?? '∅'})`,
    );
    return this.toResponse(revoked, {
      isCurrent: false,
      activeSessionsCount: 0,
    });
  }

  /**
   * Révoque tous les devices **sauf** celui de la session courante.
   *
   * Détermine le device courant via `ctx.sessionId` (session qui émet
   * la requête). Refuse (400 `auth.device_current_unknown`) si la
   * session n’a pas de `device_id` — impossible de deviner quoi exclure.
   *
   * @returns `{ revokedDevices, revokedSessions }`
   */
  async revokeAllExceptCurrent(
    ctx: TenantContext,
    userId: string,
    currentSessionId: string | null,
    dto: RevokeAllExceptCurrentDto,
  ): Promise<{ revokedDevices: number; revokedSessions: number }> {
    const currentDeviceId = await this.repo.findCurrentDeviceId(
      ctx,
      currentSessionId,
    );
    if (!currentDeviceId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-device-current-unknown',
        title: 'Appareil courant inconnu',
        status: 400,
        detail:
          'Impossible de déterminer l’appareil associé à cette session. ' +
          'Pour tout déconnecter, utilisez `DELETE /v1/me/sessions`.',
        code: 'auth.device_current_unknown',
      });
    }
    const result = await this.repo.revokeAllExcept(
      ctx,
      userId,
      currentDeviceId,
      dto.reason ?? null,
    );
    this.logger.log(
      `Bulk revoke devices (user=${userId}, except=${currentDeviceId}, ` +
        `devices=${result.revokedDevices}, sessions=${result.revokedSessions})`,
    );
    return result;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPER CROSS-USE-CASE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Résout le device associé à une session — utilitaire pour les
   * use-cases qui ont besoin du `deviceId` (e.g. `login.use-case` peut
   * vérifier qu’un device existe pour la session qu’il vient de créer).
   *
   * @param ctx       Contexte tenant
   * @param sessionId UUID de la session
   * @returns La row du device, ou `null` si la session n’a pas de
   *          `device_id` OU si le device est introuvable (défense
   *          silencieuse — l’appelant décide s’il doit échouer).
   */
  async requireDeviceForSession(
    ctx: TenantContext,
    sessionId: string | null,
  ): Promise<DeviceRow | null> {
    const deviceId = await this.repo.findCurrentDeviceId(ctx, sessionId);
    if (!deviceId) return null;
    // `findCurrentDeviceId` ne remonte pas le userId — on cherche par ID
    // via la policy self (le device appartient à l’utilisateur de la session).
    const row = await this.repo.findByIdForUser(
      ctx,
      ctx.userId ?? '',
      deviceId,
    );
    return row;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MAPPING
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mappe `DeviceRow` → `DeviceResponse` en retirant
   * `pushTokenReference` (secret) et en exposant :
   *   - `pushEnabled` (booléen)
   *   - `userAgent` de la session associée la plus récente, ou `null`
   *   - `isCurrent` (passé en override)
   *   - `activeSessionsCount` (passé en override)
   *   - `ageInDays` (calculé depuis `createdAt`)
   */
  private toResponse(
    row: DeviceRow,
    overrides: { isCurrent: boolean; activeSessionsCount: number },
  ): DeviceResponseDto {
    const ageInDays = Math.floor(
      (Date.now() - row.createdAt.getTime()) / MS_PER_DAY,
    );
    return {
      id: row.id,
      platform: row.platform,
      label: row.label,
      userAgent: row.userAgent ?? null,
      appVersion: row.appVersion,
      pushEnabled: row.pushTokenReference !== null,
      isCurrent: overrides.isCurrent,
      activeSessionsCount: overrides.activeSessionsCount,
      ageInDays: Math.max(0, ageInDays),
      createdAt: row.createdAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
    };
  }
}
