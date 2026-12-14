/**
 * Rôle : Dépôt SQL de la table `devices`. Seul point d’accès SQL à
 * `devices`. Toutes les requêtes passent par `TenantContextRunner`
 * (RLS appliquée par la base).
 *
 * ⚠️ **Particularité `devices`** : user-scoped (FK `user_id`), pas
 * org-scoped. La RLS (migration 0011) autorise SELECT/INSERT/UPDATE
 * où `user_id = current_setting('app.user_id')::uuid`. Le service
 * positionne `ctx.userId = target_user.id` avant tout accès.
 *
 * ⚠️ **Exception cross-table assumée** : `revoke()` et
 * `revokeAllExcept()` touchent aussi `user_sessions` (cascade
 * « révoquer un appareil = déconnecter ses sessions »). Contrairement
 * à une implémentation naïve en deux requêtes, ces méthodes utilisent
 * des **CTE data-modifying PostgreSQL** (`WITH … UPDATE devices …
 * UPDATE user_sessions`) : les deux UPDATE sont **atomiques** dans une
 * seule transaction. Un échec rollback l’ensemble, pas de désynchro.
 *
 * ⚠️ `activeSessionsCount` et `isCurrent` ne sont pas calculés dans les
 * SELECT de ce repository : les policies RLS de `user_sessions` ne sont pas
 * garanties accessibles depuis ce dépôt. En revanche, la liste récupère le
 * User-Agent le plus récent par appareil via une sous-requête liée au même
 * utilisateur; les compteurs restent calculés séparément par le service.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `devices` (principal), `user_sessions`
 * (cascade + comptage + résolution device courant).
 *
 * À implémenter :
 *   - `findByIdForUser(ctx, userId, id)`
 *   - `ensureForLogin(ctx, input)` → appareil reconnu/créé ou limite atteinte
 *   - `listForUser(ctx, userId, { includeRevoked, platform })`
 *   - `countActiveForUser(ctx, userId)` → nombre (limite)
 *   - `create(ctx, input)`
 *   - `update(ctx, userId, id, patch)` (ne bump PAS last_seen_at)
 *   - `touchLastSeen(ctx, userId, id)` (throttlé 1 min)
 *   - `revoke(ctx, userId, id)` → row + cascade atomique
 *   - `revokeAllExcept(ctx, userId, exceptDeviceId, reason)` → comptes
 *   - `findCurrentDeviceId(ctx, sessionId)` → uuid ou null
 *   - `countActiveSessionsByDeviceIds(ctx, userId, deviceIds)` → Map
 *
 * À respecter :
 *   - Jamais d’interpolation : `$1`, `$2`, …
 *   - `SELECT` explicite — jamais `SELECT *` (le service retire
 *     `push_token_reference` avant sérialisation).
 *   - Pas de `row_version`, pas d’`updated_at` — writes idempotents ou
 *     monotones. Les writes concurrents suivent la sémantique
 *     PostgreSQL standard.
 *   - `revoke()` / `revokeAllExcept()` retournent `null`/`0` si déjà
 *     révoqué/introuvable → le service traduit en 404 (uniforme).
 *
 * Migrations d’origine : 0002_identity, 0011_row_level_security,
 *   0019_channels_security
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { DevicePlatform } from './devices.dto';

/**
 * Row d’un appareil, tel que retourné par les SELECT du dépôt.
 *
 * ⚠️ Contient `pushTokenReference` — le service la retire avant
 * sérialisation HTTP.
 */
export interface DeviceRow {
  id: string;
  platform: DevicePlatform;
  label: string | null;
  userAgent?: string | null;
  appVersion: string | null;
  /** ⚠️ Sensible — ne jamais exposer côté API. */
  pushTokenReference: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
}

/**
 * Colonnes sélectionnées par les SELECT.
 */
const SELECT_COLUMNS = `
  id,
  platform::text          AS platform,
  label,
  app_version             AS "appVersion",
  push_token_reference    AS "pushTokenReference",
  created_at              AS "createdAt",
  last_seen_at            AS "lastSeenAt",
  revoked_at              AS "revokedAt"
`;

/**
 * Colonnes de liste avec le User-Agent de la session la plus récemment
 * active associée à l'appareil. Cette donnée est déjà conservée sur les
 * sessions et n'est pas dupliquée dans `devices`.
 */
const LIST_SELECT_COLUMNS = `
  d.id,
  d.platform::text         AS platform,
  d.label,
  d.app_version            AS "appVersion",
  d.push_token_reference  AS "pushTokenReference",
  d.created_at             AS "createdAt",
  d.last_seen_at           AS "lastSeenAt",
  d.revoked_at             AS "revokedAt",
  (
    SELECT s.user_agent
      FROM user_sessions s
     WHERE s.user_id = d.user_id
       AND s.device_id = d.id
       AND s.user_agent IS NOT NULL
     ORDER BY s.last_seen_at DESC, s.created_at DESC
     LIMIT 1
  ) AS "userAgent"
`;

/**
 * Entrée de `create()`. Appelée par `DevicesService.register()`.
 */
export interface CreateDeviceInput {
  clientDeviceId?: string | null;
  userId: string;
  platform: DevicePlatform;
  label: string | null;
  appVersion: string | null;
  pushTokenReference: string | null;
}

export interface LoginDeviceRow extends DeviceRow {
  created: boolean;
}

export interface EnsureLoginDeviceInput extends CreateDeviceInput {
  clientDeviceId: string;
  activeLimit: number;
}

/**
 * Patch partiel accepté par `update()`. Les champs `undefined` ne sont
 * PAS modifiés ; les champs `null` explicites effacent la colonne.
 */
export interface UpdateDevicePatch {
  label?: string | null;
  appVersion?: string | null;
  pushTokenReference?: string | null;
}

/**
 * Filtres de `listForUser()`.
 */
export interface ListDevicesFilter {
  includeRevoked: boolean;
  platform?: DevicePlatform;
}

@Injectable()
export class DevicesRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un device par ID, en vérifiant qu’il appartient bien à
   * l’utilisateur (défense en profondeur — la RLS l’impose aussi).
   *
   * @param ctx    Contexte tenant (RLS : `user_id = app.user_id`)
   * @param userId UUID de l’utilisateur
   * @param id     UUID de `devices.id`
   * @returns La row, ou `null`
   */
  async findByIdForUser(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<DeviceRow | null> {
    return this.queryOne<DeviceRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM devices
        WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
  }

  /**
   * Liste les devices d’un utilisateur.
   *
   * Tri : `last_seen_at DESC` — le device le plus récemment actif en
   * tête. Puis `created_at DESC` en secondaire pour un ordre stable.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l’utilisateur
   * @param filter `{ includeRevoked, platform? }`
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
    filter: ListDevicesFilter,
  ): Promise<DeviceRow[]> {
    const where: string[] = ['d.user_id = $1'];
    const params: unknown[] = [userId];

    if (!filter.includeRevoked) {
      where.push('d.revoked_at IS NULL');
    }
    if (filter.platform) {
      params.push(filter.platform);
      where.push(`d.platform = $${params.length}`);
    }

    return this.query<DeviceRow>(
      ctx,
      `SELECT ${LIST_SELECT_COLUMNS}
         FROM devices d
        WHERE ${where.join(' AND ')}
        ORDER BY d.last_seen_at DESC, d.created_at DESC`,
      params,
    );
  }

  /**
   * Compte les devices actifs (non révoqués) d’un utilisateur.
   *
   * Utilisé par `DevicesService.register()` pour appliquer la limite
   * `DEVICE_LIMIT_PER_USER`.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l’utilisateur
   */
  async countActiveForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<number> {
    const rows = await this.query<{ n: string }>(
      ctx,
      `SELECT COUNT(*)::text AS n
         FROM devices
        WHERE user_id = $1
          AND revoked_at IS NULL`,
      [userId],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /**
   * Reconnaît ou crée l'appareil présenté au login dans une seule
   * transaction. Cela évite de répéter l'acquisition de connexion et la
   * configuration RLS pour la recherche, le comptage et l'upsert.
   *
   * @returns La ligne de l'appareil, ou `null` si sa création dépasserait
   *          la limite active.
   */
  async ensureForLogin(
    ctx: TenantContext,
    input: EnsureLoginDeviceInput,
  ): Promise<LoginDeviceRow | null> {
    return this.withTenant(ctx, async (q) => {
      const { rows: existingRows } = await q.query<LoginDeviceRow>(
        `WITH existing AS (
           SELECT id
             FROM devices
            WHERE user_id = $1
              AND client_device_id = $2
              AND revoked_at IS NULL
         ),
         touched AS (
           UPDATE devices
              SET last_seen_at = now()
            WHERE id IN (SELECT id FROM existing)
              AND (last_seen_at IS NULL
                   OR last_seen_at < now() - interval '1 minute')
            RETURNING id
         )
         SELECT ${SELECT_COLUMNS}, false AS created
           FROM devices
          WHERE id IN (SELECT id FROM existing)`,
        [input.userId, input.clientDeviceId],
      );
      if (existingRows[0]) return existingRows[0];

      const { rows: countRows } = await q.query<{ n: string }>(
        `SELECT COUNT(*)::text AS n
           FROM devices
          WHERE user_id = $1
            AND revoked_at IS NULL`,
        [input.userId],
      );
      if (Number(countRows[0]?.n ?? 0) >= input.activeLimit) return null;

      const { rows } = await q.query<LoginDeviceRow>(
        `INSERT INTO devices
           (user_id, platform, label, app_version, push_token_reference, client_device_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id, client_device_id)
           WHERE client_device_id IS NOT NULL
         DO UPDATE SET last_seen_at = now()
         RETURNING ${SELECT_COLUMNS}, (xmax = 0) AS created`,
        [
          input.userId,
          input.platform,
          input.label,
          input.appVersion,
          input.pushTokenReference,
          input.clientDeviceId,
        ],
      );
      const device = rows[0];
      if (!device) {
        throw new Error('devices: INSERT/UPSERT sans RETURNING');
      }
      return device;
    });
  }

  /**
   * Résout le `device_id` associé à une session (utilisé pour calculer
   * `isCurrent` côté service, sans JOIN cross-table).
   *
   * @param ctx       Contexte tenant
   * @param sessionId UUID de `user_sessions.id` (session qui émet la
   *                  requête) — `null` accepté
   * @returns L’UUID du device, ou `null` si la session n’a pas de
   *          `device_id` (login sans device enregistré, session expirée
   *          avant lecture…)
   */
  async findCurrentDeviceId(
    ctx: TenantContext,
    sessionId: string | null,
  ): Promise<string | null> {
    if (!sessionId) return null;
    const row = await this.queryOne<{ deviceId: string | null }>(
      ctx,
      `SELECT device_id AS "deviceId"
         FROM user_sessions
        WHERE id = $1`,
      [sessionId],
    );
    return row?.deviceId ?? null;
  }

  /**
   * Compte les sessions actives par device (batch, un seul round-trip).
   *
   * Utilisé par `DevicesService.listForUser()` pour enrichir chaque
   * device de son `activeSessionsCount`. Un device sans session active
   * n’apparaît pas dans la Map retournée.
   *
   * @param ctx       Contexte tenant
   * @param userId    UUID de l’utilisateur (défense en profondeur)
   * @param deviceIds IDs à compter (typiquement la page courante)
   * @returns Map `deviceId → count` (0 implicite si absent)
   */
  async countActiveSessionsByDeviceIds(
    ctx: TenantContext,
    userId: string,
    deviceIds: readonly string[],
  ): Promise<Map<string, number>> {
    if (deviceIds.length === 0) return new Map();
    const rows = await this.query<{ deviceId: string; n: string }>(
      ctx,
      `SELECT device_id AS "deviceId", COUNT(*)::text AS n
         FROM user_sessions
        WHERE user_id = $1
          AND device_id = ANY($2::uuid[])
          AND revoked_at IS NULL
        GROUP BY device_id`,
      [userId, deviceIds as unknown as string[]],
    );
    return new Map(rows.map((r) => [r.deviceId, Number(r.n)]));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau device. `created_at` et `last_seen_at` laissés aux
   * DEFAULT `now()`.
   *
   * @throws `Error` (500) si l’INSERT ne retourne pas de ligne (anormal).
   */
  async create(
    ctx: TenantContext,
    input: CreateDeviceInput,
  ): Promise<DeviceRow> {
    const row = await this.queryOne<DeviceRow>(
      ctx,
      `INSERT INTO devices
         (user_id, platform, label, app_version, push_token_reference, client_device_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.userId,
        input.platform,
        input.label,
        input.appVersion,
        input.pushTokenReference,
        input.clientDeviceId ?? null,
      ],
    );
    if (!row) {
      throw new Error('devices: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Met à jour partiellement un device.
   *
   * ⚠️ **Ne bump PAS `last_seen_at`** — c’est le rôle de `touchLastSeen`.
   * Changer un libellé n’est pas une activité.
   *
   * @returns La row mise à jour, ou `null` si le device est introuvable
   *          ou déjà révoqué.
   */
  async update(
    ctx: TenantContext,
    userId: string,
    id: string,
    patch: UpdateDevicePatch,
  ): Promise<DeviceRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (v: unknown): string => {
      params.push(v);
      return `$${params.length}`;
    };

    if (patch.label !== undefined) {
      sets.push(`label = ${addParam(patch.label)}`);
    }
    if (patch.appVersion !== undefined) {
      sets.push(`app_version = ${addParam(patch.appVersion)}`);
    }
    if (patch.pushTokenReference !== undefined) {
      sets.push(`push_token_reference = ${addParam(patch.pushTokenReference)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — pas d’UPDATE inutile, on retourne l’état courant.
      return this.findByIdForUser(ctx, userId, id);
    }

    const idParam = addParam(id);
    const userIdParam = addParam(userId);

    return this.queryOne<DeviceRow>(
      ctx,
      `UPDATE devices
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
          AND user_id = ${userIdParam}
          AND revoked_at IS NULL
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Bump `last_seen_at` (heartbeat léger).
   *
   * Throttle : n’exécute l’UPDATE que si `last_seen_at` date de plus
   * d’une minute — évite un UPDATE par requête HTTP.
   */
  async touchLastSeen(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<void> {
    await this.execute(
      ctx,
      `UPDATE devices
          SET last_seen_at = now()
        WHERE id = $1
          AND user_id = $2
          AND revoked_at IS NULL
          AND (last_seen_at IS NULL
               OR last_seen_at < now() - interval '1 minute')`,
      [id, userId],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RÉVOCATION (avec cascade atomique via CTE)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque un device **et** toutes ses sessions actives, dans **une
   * seule transaction** (CTE data-modifying).
   *
   * Le `EXISTS (SELECT 1 FROM device_update)` dans le CTE
   * `session_update` garantit que les sessions ne sont révoquées que si
   * le device a effectivement été révoqué par cet appel — si le device
   * était déjà révoqué/introuvable, aucune session n’est touchée.
   *
   * @returns La row du device révoqué, ou `null` si introuvable ou
   *          déjà révoqué (uniforme — ne pas révéler l’état).
   */
  async revoke(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<DeviceRow | null> {
    return this.queryOne<DeviceRow>(
      ctx,
      `WITH device_update AS (
         UPDATE devices
            SET revoked_at = now(),
                client_device_id = NULL
          WHERE id = $1
            AND user_id = $2
            AND revoked_at IS NULL
          RETURNING ${SELECT_COLUMNS}
       ),
       session_update AS (
         UPDATE user_sessions
            SET revoked_at = now(),
                revocation_reason = 'device_revoked'
          WHERE device_id = $1
            AND user_id = $2
            AND revoked_at IS NULL
            AND EXISTS (SELECT 1 FROM device_update)
       )
       SELECT * FROM device_update`,
      [id, userId],
    );
  }

  /**
   * Révoque tous les devices d’un utilisateur **sauf** celui identifié
   * par `exceptDeviceId`, avec cascade atomique sur les sessions.
   *
   * @param ctx           Contexte tenant
   * @param userId        UUID de l’utilisateur
   * @param exceptDeviceId Device à conserver (typiquement le device
   *                      courant). Non-null requis — le service refuse
   *                      400 sinon (impossible de deviner).
   * @param reason        Motif optionnel (`device_revoked` par défaut)
   * @returns `{ revokedDevices, revokedSessions }`
   */
  async revokeAllExcept(
    ctx: TenantContext,
    userId: string,
    exceptDeviceId: string,
    reason: string | null,
  ): Promise<{ revokedDevices: number; revokedSessions: number }> {
    const row = await this.queryOne<{
      revokedDevices: string;
      revokedSessions: string;
    }>(
      ctx,
      `WITH revoked_devices AS (
         UPDATE devices
            SET revoked_at = now(),
                client_device_id = NULL
          WHERE user_id = $1
            AND revoked_at IS NULL
            AND id <> $2::uuid
          RETURNING id
       ),
       revoked_sessions AS (
         UPDATE user_sessions
            SET revoked_at = now(),
                revocation_reason = COALESCE($3, 'device_revoked')
          WHERE user_id = $1
            AND revoked_at IS NULL
            AND device_id IN (SELECT id FROM revoked_devices)
          RETURNING id
       )
       SELECT
         (SELECT COUNT(*)::text FROM revoked_devices) AS "revokedDevices",
         (SELECT COUNT(*)::text FROM revoked_sessions) AS "revokedSessions"`,
      [userId, exceptDeviceId, reason],
    );
    return {
      revokedDevices: Number(row?.revokedDevices ?? 0),
      revokedSessions: Number(row?.revokedSessions ?? 0),
    };
  }
}
