/**
 * Rôle : Dépôt SQL de `mfa_factors`. Seul point d'accès SQL à la table
 * depuis l'API. Toutes les requêtes passent par `TenantContextRunner`
 * (RLS appliquée par la base).
 *
 * ⚠️ Particularité : `mfa_factors` est **user-scoped**, pas org-scoped.
 * La RLS (migration 0011) autorise SELECT/INSERT/UPDATE/DELETE où
 * `user_id = current_setting('app.user_id')::uuid`. Le service appelant
 * positionne `ctx.userId = target_user.id` avant tout accès.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `mfa_factors`.
 *
 * Opérations exposées :
 *   - `findByIdForUser(ctx, userId, id)` → row ou null
 *   - `listForUser(ctx, userId, includeRevoked)` → rows
 *   - `findConfirmedTotpForUser(ctx, userId)` → row ou null (login MFA)
 *   - `create(ctx, input)` → row créée
 *   - `confirm(ctx, userId, id)` → row mise à jour (ou null si déjà confirmé)
 *   - `revoke(ctx, userId, id)` → row mise à jour (ou null si déjà révoqué)
 *   - `touchLastUsed(ctx, userId, id)` → void (best-effort)
 *
 * À respecter :
 *   - Jamais d'interpolation : `$1`, `$2`, …
 *   - Ne jamais exposer `secret_reference` dans les réponses. Le dépôt ne le
 *     sélectionne que pour la vérification TOTP et pour supprimer le secret
 *     Vault atomiquement à la révocation.
 *   - Contrainte `mfa_factors_one_totp_key` : un seul TOTP non révoqué
 *     par utilisateur — `create()` catch `23505` et le service traduit
 *     en `409 auth.mfa_already_enrolled`.
 *   - `mfa_factors` n'a PAS de `row_version` — pas de verrou optimiste.
 *     Les writes concurrents suivent la sémantique PostgreSQL standard.
 *   - `mfa_factors` n'a PAS de `updated_at` — pas de trigger
 *     `set_updated_at`. Chaque mutation touche un timestamp dédié
 *     (`confirmed_at`, `revoked_at`, `last_used_at`).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security,
 *   0019_channels_security
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { MfaKind } from './mfa-factors.dto';

/**
 * Row d'un facteur MFA.
 *
 * ⚠️ Contient `secretReference` pour la vérification TOTP côté service
 * (jamais sérialisé en réponse HTTP).
 */
export interface MfaFactorRow {
  id: string;
  kind: MfaKind;
  label: string | null;
  /** ⚠️ Sensible — ne jamais exposer. */
  secretReference: string | null;
  credentialId: string | null;
  confirmedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
  revokedAt: Date | null;
}

/**
 * Colonnes sélectionnées par défaut (sans `secret_reference`).
 * Utilisé pour toutes les lectures qui ne nécessitent pas le secret.
 */
const SELECT_COLUMNS_PUBLIC = `
  id,
  kind::text              AS kind,
  label,
  confirmed_at            AS "confirmedAt",
  last_used_at            AS "lastUsedAt",
  created_at              AS "createdAt",
  revoked_at              AS "revokedAt",
  NULL::text              AS "secretReference",
  NULL::text              AS "credentialId"
`;

/**
 * Colonnes complètes (avec `secret_reference`). Réservé à la
 * vérification TOTP en login MFA.
 */
const SELECT_COLUMNS_FULL = `
  id,
  kind::text              AS kind,
  label,
  secret_reference        AS "secretReference",
  credential_id           AS "credentialId",
  confirmed_at            AS "confirmedAt",
  last_used_at            AS "lastUsedAt",
  created_at              AS "createdAt",
  revoked_at              AS "revokedAt"
`;

/**
 * Entrée de `create()`. Appelée par `MfaFactorsService.enrollTotp()`.
 */
export interface CreateMfaFactorInput {
  /** UUID de l'utilisateur. */
  userId: string;
  /** Type de facteur (seul `totp` est supporté en Phase 3). */
  kind: MfaKind;
  /** Libellé optionnel. */
  label: string | null;
  /**
   * Référence opaque `vault://<uuid>` vers le secret TOTP dans Supabase
   * Vault. Le plaintext ne doit jamais être écrit dans cette colonne.
   */
  secretReference: string;
}

@Injectable()
export class MfaFactorsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un facteur par ID, en vérifiant qu'il appartient à
   * l'utilisateur.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur
   * @param id     UUID de `mfa_factors.id`
   */
  async findByIdForUser(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<MfaFactorRow | null> {
    return this.queryOne<MfaFactorRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS_PUBLIC}
         FROM mfa_factors
        WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
  }

  /**
   * Liste les facteurs d'un utilisateur.
   *
   * Tri : `created_at DESC` — le plus récent en tête.
   *
   * @param ctx            Contexte tenant
   * @param userId         UUID de l'utilisateur
   * @param includeRevoked Inclure l'historique des facteurs révoqués
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
    includeRevoked: boolean,
  ): Promise<MfaFactorRow[]> {
    return this.query<MfaFactorRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS_PUBLIC}
         FROM mfa_factors
        WHERE user_id = $1
          AND ($2::boolean OR revoked_at IS NULL)
        ORDER BY created_at DESC`,
      [userId, includeRevoked],
    );
  }

  /**
   * Cherche le TOTP confirmé et non révoqué d'un utilisateur — utilisé
   * par `MfaChallengeUseCase` au login.
   *
   * ⚠️ Sélectionne `secret_reference` (nécessaire à la vérification
   * TOTP). Le service ne l'expose jamais à l'extérieur.
   *
   * @returns Le row (avec `secretReference`), ou `null` si aucun TOTP
   *          confirmé n'est enrôlé.
   */
  async findConfirmedTotpForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<MfaFactorRow | null> {
    return this.queryOne<MfaFactorRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS_FULL}
         FROM mfa_factors
        WHERE user_id = $1
          AND kind = 'totp'
          AND confirmed_at IS NOT NULL
          AND revoked_at IS NULL
        LIMIT 1`,
      [userId],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère un nouveau facteur MFA.
   *
   * ⚠️ Contrainte `mfa_factors_one_totp_key` : si un TOTP non révoqué
   * existe déjà, PostgreSQL renvoie 23505. Le service traduit en 409.
   *
   * @throws Erreur PG (23505) si un TOTP actif existe déjà
   */
  async create(
    ctx: TenantContext,
    input: CreateMfaFactorInput,
  ): Promise<MfaFactorRow> {
    const row = await this.queryOne<MfaFactorRow>(
      ctx,
      `INSERT INTO mfa_factors
         (user_id, kind, label, secret_reference)
       VALUES ($1, $2, $3, $4)
       RETURNING ${SELECT_COLUMNS_PUBLIC}`,
      [input.userId, input.kind, input.label, input.secretReference],
    );
    if (!row) {
      throw new Error('mfa_factors: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Confirme un facteur (après un premier code TOTP valide).
   *
   * @returns Le row mis à jour, ou `null` si le facteur est introuvable,
   *          déjà confirmé, ou révoqué.
   */
  async confirm(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<MfaFactorRow | null> {
    return this.queryOne<MfaFactorRow>(
      ctx,
      `UPDATE mfa_factors
          SET confirmed_at = now()
        WHERE id = $1
          AND user_id = $2
          AND confirmed_at IS NULL
          AND revoked_at IS NULL
        RETURNING ${SELECT_COLUMNS_PUBLIC}`,
      [id, userId],
    );
  }

  /**
   * Révoque un facteur (soft-delete via `revoked_at`).
   * Si le facteur référence Supabase Vault, son secret est supprimé dans la
   * même transaction PostgreSQL avant le commit.
   *
   * Idempotent : si déjà révoqué, retourne `null` (le service traduit
   * en 404 car l'appelant ne sait pas distinguer "déjà révoqué" de
   * "introuvable" — les deux ne doivent pas révéler l'état à un
   * attaquant).
   */
  async revoke(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<MfaFactorRow | null> {
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<MfaFactorRow>(
        `UPDATE mfa_factors
            SET revoked_at = now()
          WHERE id = $1
            AND user_id = $2
            AND revoked_at IS NULL
          RETURNING ${SELECT_COLUMNS_FULL}`,
        [id, userId],
      );
      const factor = rows[0];
      if (!factor) return null;

      if (factor.secretReference !== null) {
        const match =
          /^vault:\/\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
            factor.secretReference,
          );
        if (!match) {
          throw new Error('mfa_factors contains an invalid Vault reference');
        }
        const secretId = match[1];
        await q.query('SELECT public.delete_secret($1::uuid)', [secretId]);
      }

      return {
        ...factor,
        secretReference: null,
        credentialId: null,
      };
    });
  }

  /**
   * Met à jour `last_used_at` (best-effort — appelé après un login MFA
   * réussi). Throttle 5 min pour éviter un UPDATE par requête.
   */
  async touchLastUsed(
    ctx: TenantContext,
    userId: string,
    id: string,
  ): Promise<void> {
    await this.execute(
      ctx,
      `UPDATE mfa_factors
          SET last_used_at = now()
        WHERE id = $1
          AND user_id = $2
          AND (last_used_at IS NULL
               OR last_used_at < now() - interval '5 minutes')`,
      [id, userId],
    );
  }
}
