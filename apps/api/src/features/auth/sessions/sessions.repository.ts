/**
 * Rôle : Dépôt SQL de `user_sessions`. Seul point d'accès SQL à la table
 * depuis l'API. Toutes les requêtes passent par `TenantContextRunner`
 * (RLS appliquée par la base).
 *
 * ⚠️ Particularité : `user_sessions` est **user-scoped**, pas org-scoped.
 * La RLS (migration 0011) autorise :
 *   - SELECT/UPDATE où `user_id = current_setting('app.user_id')::uuid`
 *   - INSERT où `user_id = current_setting('app.user_id')::uuid`
 * Le `LoginUseCase` positionne `ctx.userId = target_user.id` AVANT
 * l'INSERT pour que la RLS passe.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `user_sessions`.
 *
 * À implémenter :
 *   - `listForUser(ctx, userId, includeRevoked)` → rows triées
 *   - `findByIdForUser(ctx, userId, id)` → row ou null
 *   - `create(ctx, input)` → row créée
 *   - `revoke(ctx, userId, id, reason)` → row ou null
 *   - `revokeAllExcept(ctx, userId, exceptId, reason)` → nombre révoqué
 *   - `deleteExpired(ctx, before)` → nombre supprimé (worker)
 *
 * À respecter :
 *   - Jamais d'interpolation : `$1`, `$2`, …
 *   - Ne JAMAIS sélectionner `token_hash` (jamais exposé en API).
 *   - `SELECT` explicite des colonnes.
 *   - Un `UPDATE` ne touche qu'un utilisateur (`WHERE user_id = $1`).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import { SessionResponseDto } from './sessions.dto';

/**
 * Row typée d'une session — **sans `token_hash`**.
 */
export interface SessionRow {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revocationReason: string | null;
  deviceId: string | null;
  organizationId: string | null;
  taxCountryCode: string | null;
}

/**
 * Colonnes retournées par les SELECT — jamais `token_hash`.
 */
const SELECT_COLUMNS = `
  id,
  host(ip_address)         AS "ipAddress",
  user_agent               AS "userAgent",
  created_at               AS "createdAt",
  last_seen_at             AS "lastSeenAt",
  expires_at               AS "expiresAt",
  revoked_at               AS "revokedAt",
  revocation_reason        AS "revocationReason",
  device_id                AS "deviceId",
  organization_id          AS "organizationId",
  tax_country_code         AS "taxCountryCode"
`;

/**
 * Entrée de `create()`. Appelée par `SessionsService.createForUser()`
 * (lui-même appelé par `LoginUseCase`).
 */
export interface CreateSessionInput {
  /** UUID de l'utilisateur authentifié. */
  userId: string;
  /** Empreinte SHA-256 hex du jeton opaque (calculée par `SessionTokenService`). */
  tokenHash: string;
  /** IP extraite de la requête (`req.ip` — trust proxy activé côté main.ts). */
  ipAddress: string | null;
  /** User-Agent tronqué à 512 caractères (contrainte `user_sessions_user_agent_check`). */
  userAgent: string | null;
  /** UUID de l'appareil (si l'appareil a été enregistré via `devices`). */
  deviceId: string | null;
  /**
   * UUID de l'organisation
   */
  organizationId: string | null;
  /** Expiration absolue de la session. */
  expiresAt: Date;
}

@Injectable()
export class SessionsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les sessions d'un utilisateur.
   *
   * Tri : `last_seen_at DESC` — la session la plus récente en tête
   * (habituellement, celle qui vient de faire la requête).
   *
   * @param ctx            Contexte tenant (RLS)
   * @param userId         UUID de `users.id`
   * @param includeRevoked Inclure l'historique des sessions révoquées
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
    includeRevoked: boolean,
  ): Promise<SessionRow[]> {
    return this.query<SessionRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM user_sessions
        WHERE user_id = $1
          AND ($2::boolean OR (revoked_at IS NULL AND expires_at > now()))
        ORDER BY last_seen_at DESC`,
      [userId, includeRevoked],
    );
  }

  async countActiveForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<number> {
    const rows = await this.query<{ count: string }>(
      ctx,
      `SELECT COUNT(*)::text AS count
         FROM user_sessions
        WHERE user_id = $1
          AND revoked_at IS NULL
          AND expires_at > now()`,
      [userId],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /**
   * Cherche une session par ID, en vérifiant qu'elle appartient bien à
   * l'utilisateur (défense en profondeur — la RLS l'impose aussi).
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur
   * @param id     UUID de `user_sessions.id`
   */
  async findByIdForUser(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<SessionRow | null> {
    return this.queryOne<SessionRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM user_sessions
        WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
  }

  /**
   * Associe ou désassocie une organisation sur une session active de l'utilisateur.
   */
  async setCurrentOrganization(
    ctx: TenantContext,
    userId: string,
    sessionId: string,
    organizationId: string | null,
  ): Promise<SessionRow | null> {
    return this.queryOne<SessionRow>(
      ctx,
      `UPDATE user_sessions
          SET organization_id = $3
        WHERE id = $1
          AND user_id = $2
          AND revoked_at IS NULL
          AND expires_at > now()
        RETURNING ${SELECT_COLUMNS}`,
      [sessionId, userId, organizationId],
    );
  }

  async findLatestOrganizationForDevice(
    ctx: TenantContext,
    userId: string,
    deviceId: string,
  ): Promise<string | null> {
    return this.findLatestOrganizationForDeviceReference(
      ctx,
      userId,
      'deviceId',
      deviceId,
    );
  }

  async findLatestOrganizationForClientDevice(
    ctx: TenantContext,
    userId: string,
    clientDeviceId: string,
  ): Promise<string | null> {
    return this.findLatestOrganizationForDeviceReference(
      ctx,
      userId,
      'clientDeviceId',
      clientDeviceId,
    );
  }

  private async findLatestOrganizationForDeviceReference(
    ctx: TenantContext,
    userId: string,
    deviceReference: 'deviceId' | 'clientDeviceId',
    deviceReferenceValue: string,
  ): Promise<string | null> {
    // Les trois opérations restent dans une transaction afin de ne pas
    // reprendre une connexion du pool pour chaque étape :
    //   1. découverte RLS-safe des memberships de l'utilisateur ;
    //   2. pose de leurs IDs comme scope RLS local ;
    //   3. lecture de la dernière préférence encore ouverte et accessible.
    return this.withTenant(ctx, async (q) => {
      const { rows: accessibleOrganizations } = await q.query<{
        organizationId: string;
      }>(
        `SELECT organization_id AS "organizationId"
           FROM organization_memberships
          WHERE user_id = $1
            AND status = 'active'
         UNION
         SELECT organization_id AS "organizationId"
           FROM business_parties
          WHERE user_id = $1
            AND archived_at IS NULL`,
        [userId],
      );
      const organizationIds = accessibleOrganizations.map(
        (organization) => organization.organizationId,
      );
      if (organizationIds.length === 0) return null;

      await q.query(`SELECT set_config('app.organization_ids', $1, true)`, [
        organizationIds.join(','),
      ]);

      const deviceJoin =
        deviceReference === 'clientDeviceId'
          ? `JOIN devices device
               ON device.id = session.device_id
              AND device.user_id = session.user_id
              AND device.client_device_id = $2`
          : '';
      const deviceFilter =
        deviceReference === 'deviceId' ? 'session.device_id = $2' : 'TRUE';
      const { rows } = await q.query<{ organizationId: string }>(
        `SELECT session.organization_id AS "organizationId"
           FROM user_sessions session
           JOIN organizations organization
             ON organization.id = session.organization_id
            AND organization.closed_at IS NULL
          ${deviceJoin}
          WHERE session.user_id = $1
            AND ${deviceFilter}
            AND session.organization_id = ANY($3::uuid[])
          ORDER BY session.last_seen_at DESC, session.created_at DESC
          LIMIT 1`,
        [userId, deviceReferenceValue, organizationIds],
      );
      return rows[0]?.organizationId ?? null;
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle session. Appelée par `SessionsService.createForUser()`
   * après vérification des identifiants par le `LoginUseCase`.
   *
   * ⚠️ `ctx.userId` DOIT être positionné au `input.userId` AVANT
   * l'appel — la RLS exige `user_sessions.user_id = app.user_id`.
   */
  async create(
    ctx: TenantContext,
    input: CreateSessionInput,
  ): Promise<SessionRow> {
    const row = await this.queryOne<SessionRow>(
      ctx,
      `INSERT INTO user_sessions
         (user_id, token_hash, ip_address, user_agent, device_id, organization_id, expires_at)
       VALUES ($1, $2, $3::inet, $4, $5, $6, $7)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.userId,
        input.tokenHash,
        input.ipAddress,
        input.userAgent,
        input.deviceId,
        input.organizationId,
        input.expiresAt,
      ],
    );
    if (!row) {
      throw new Error('user_sessions: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Révoque une session précise. Idempotent : si déjà révoquée, retourne
   * l'état courant sans erreur.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur (contrôle d'appartenance)
   * @param id     UUID de `user_sessions.id`
   * @param reason Motif (≤ 200 chars) — journalisé
   */
  async revoke(
    ctx: TenantContext,
    userId: string,
    id: string,
    reason: string | null,
  ): Promise<SessionRow | null> {
    return this.queryOne<SessionRow>(
      ctx,
      `UPDATE user_sessions
          SET revoked_at = now(),
              revocation_reason = COALESCE($3, revocation_reason, 'user_revocation')
        WHERE id = $1 AND user_id = $2
        RETURNING ${SELECT_COLUMNS}`,
      [id, userId, reason],
    );
  }

  /**
   * Rotation atomique du token de session + extension du TTL.
   *
   * ⚠️ **Équivalent fonctionnel d'un "refresh"** — l'ancien `token_hash`
   *    devient invalide immédiatement (le client doit utiliser le
   *    nouveau token retourné dans `Set-Cookie`).
   *
   * ⚠️ **`WHERE revoked_at IS NULL`** — si la session a été révoquée
   *    entre le `SELECT` du `SessionGuard` et cet `UPDATE` (course
   *    logout/refresh), 0 ligne affectée → le use-case traduit en
   *    401 `auth.session_required`.
   *
   * ⚠️ **`RETURNING` complet** — on renvoie la ligne mise à jour pour
   *    construire `SessionResponseDto` sans second SELECT (latence
   *    minimale).
   *
   * @param ctx Contexte tenant (RLS — `user_id = app_user_id()`).
   * @param sessionId UUID de la session à rafraîchir.
   * @param newTokenHash SHA-256 hex du nouveau token (via
   *                     `SessionTokenService.generate()`).
   * @param ttlSeconds Nouveau TTL (`session.ttlSeconds`).
   * @returns La ligne mise à jour, ou `null` si la session était
   *          révoquée/absente (race).
   */
  async rotateToken(
    ctx: TenantContext,
    sessionId: string,
    newTokenHash: string,
    ttlSeconds: number,
  ): Promise<SessionRow | null> {
    const rows = await this.query<SessionRow>(
      ctx,
      `
      UPDATE user_sessions
         SET token_hash   = $1,
             expires_at   = now() + ($2 || ' seconds')::interval,
             last_seen_at = now()
       WHERE id = $3
         AND revoked_at IS NULL
      RETURNING
        id,
        user_id              AS "userId",
        ip_address           AS "ipAddress",
        user_agent           AS "userAgent",
        created_at           AS "createdAt",
        last_seen_at         AS "lastSeenAt",
        expires_at           AS "expiresAt",
        revoked_at           AS "revokedAt",
        revocation_reason    AS "revocationReason",
        device_id            AS "deviceId",
        organization_id      AS "organizationId",
        tax_country_code     AS "taxCountryCode"
      `,
      [newTokenHash, ttlSeconds, sessionId],
    );

    return rows[0] ?? null;
  }

  /**
   * Révoque toutes les sessions sauf celle identifiée par `exceptId`.
   *
   * @param ctx       Contexte tenant
   * @param userId    UUID de l'utilisateur
   * @param exceptId  UUID de la session à conserver (session courante)
   * @param reason    Motif optionnel (`logout_other_devices` par défaut)
   * @returns Nombre de sessions révoquées
   */
  async revokeAllExcept(
    ctx: TenantContext,
    userId: string,
    exceptId: string,
    reason: string | null,
  ): Promise<number> {
    return this.execute(
      ctx,
      `UPDATE user_sessions
          SET revoked_at = now(),
              revocation_reason = COALESCE($3, 'logout_other_devices')
        WHERE user_id = $1
          AND revoked_at IS NULL
          AND id <> $2
          AND expires_at > now()`,
      [userId, exceptId, reason],
    );
  }

  /**
   * Révoque TOUTES les sessions actives d'un utilisateur, sans exception.
   *
   * Utilisé après un reset de mot de passe (compromission potentielle :
   * le compte était accessible, toutes les sessions sont suspectes).
   *
   * Contrairement à `revokeAllExcept()`, aucun `currentSessionId` n'est
   * épargné — l'appelant n'a pas de session (endpoint public).
   *
   * @param ctx    Contexte tenant (RLS : `ctx.userId` doit égaler `userId`)
   * @param userId UUID de l'utilisateur
   * @param reason Motif journalisé (`password_reset` par défaut)
   * @returns Nombre de sessions révoquées
   */
  async revokeAllForUser(
    ctx: TenantContext,
    userId: string,
    reason: string | null,
  ): Promise<number> {
    return this.execute(
      ctx,
      `UPDATE user_sessions
          SET revoked_at = now(),
              revocation_reason = COALESCE($2, 'password_reset')
        WHERE user_id = $1
          AND revoked_at IS NULL`,
      [userId, reason],
    );
  }

  /**
   * Supprime physiquement les sessions expirées avant `before` — réservé
   * au worker `expiry-purger` (rétention RGPD).
   *
   * On ne purge que les sessions déjà expirées ou révoquées : une
   * session active dont `expires_at < now()` est éligible, une session
   * active dont `expires_at > now()` ne l'est pas.
   */
  async deleteExpired(ctx: TenantContext, before: Date): Promise<number> {
    return this.execute(
      ctx,
      `DELETE FROM user_sessions
        WHERE expires_at < $1
          AND (revoked_at IS NOT NULL OR expires_at < now())`,
      [before],
    );
  }

  /**
   * Mappe une `SessionRow` vers le DTO public `SessionResponseDto`.
   *
   * ⚠️ **Ne JAMAIS exposer `token_hash`** — jamais dans la réponse HTTP.
   *    Aucune ligne de `SessionRow` ne doit contenir ce champ dans le
   *    DTO retourné (le SELECT l'exclut d'office).
   */
  toDto(row: SessionRow): SessionResponseDto {
    return {
      id: row.id,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
      revocationReason: row.revocationReason,
      deviceId: row.deviceId,
      organizationId: row.organizationId,
      taxCountryCode: row.taxCountryCode,
      isCurrent: true,
    };
  }
}
