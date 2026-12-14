/**
 * Rôle : Dépôt SQL de `user_consents`. Seul point d’accès SQL à la
 * table. Toutes les requêtes passent par `TenantContextRunner`
 * (RLS appliquée par la base).
 *
 * ⚠️ **Particularité `user_consents`** :
 *   - **user-scoped** (FK `user_id`, pas d’`organization_id`).
 *   - **append-only** (trigger `user_consents_append_only` refuse
 *     DELETE et UPDATE).
 *   - **UNIQUE(user_id, consent, document_version)** : une acceptation
 *     donnée ne peut exister qu’une fois → `insert()` est idempotent
 *     par construction (ON CONFLICT DO NOTHING).
 *
 * Conséquence : ce repository n’expose **QUE** des méthodes `SELECT`
 * et `INSERT`. Aucun `UPDATE`, aucun `DELETE` — ils échoueraient au
 * trigger DB de toute façon.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `user_consents`.
 *
 * À implémenter :
 *   - `findAllByUser(ctx, userId)` → historique complet (tous types)
 *   - `findByUserConsentAndVersion(ctx, userId, consent, version)`
 *   - `insert(ctx, userId, consent, version)` → `ConsentRow | null`
 *     (`null` si conflit UNIQUE — l’appelant retombe sur l’existant)
 *
 * À respecter :
 *   - Jamais d’interpolation : `$1`, `$2`, …
 *   - `SELECT` explicite des colonnes.
 *   - `insert()` utilise `ON CONFLICT (user_id, consent, document_version)
 *     DO NOTHING RETURNING …` pour rester atomique sous concurrence.
 *   - Les rows ne contiennent PAS de champ sensible (pas de PII) —
 *     `user_id` reste interne (jamais sérialisé par le service).
 *
 * Migrations d’origine : 0002_identity, 0011_row_level_security
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { ConsentType } from './consents.dto';

/**
 * Row d’une acceptation. Aucun champ sensible — `userId` est retiré
 * par le service avant sérialisation.
 */
export interface ConsentRow {
  id: string;
  userId: string;
  consent: ConsentType;
  documentVersion: string;
  acceptedAt: Date;
}

/**
 * Colonnes sélectionnées par les SELECT — `user_id` inclus pour la
 * défense en profondeur (le service le retire avant sérialisation).
 */
const SELECT_COLUMNS = `
  id,
  user_id          AS "userId",
  consent::text    AS consent,
  document_version AS "documentVersion",
  accepted_at      AS "acceptedAt"
`;

@Injectable()
export class UserConsentsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Récupère TOUTES les acceptations d’un utilisateur, tous types
   * confondus.
   *
   * Tri : `accepted_at DESC` — l’acceptation la plus récente en tête
   * (l’historique par type est reconstitué côté service).
   *
   * @param ctx    Contexte tenant (RLS — `ctx.userId` doit égaler `userId`)
   * @param userId UUID de l’utilisateur
   */
  async findAllByUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<ConsentRow[]> {
    return this.query<ConsentRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM user_consents
        WHERE user_id = $1
        ORDER BY accepted_at DESC, id DESC`,
      [userId],
    );
  }

  /**
   * Cherche une acceptation précise.
   *
   * Utilisé par `recordConsent()` pour l’idempotence : si la ligne
   * existe déjà, on la retourne sans INSERT.
   *
   * @param ctx     Contexte tenant
   * @param userId  UUID de l’utilisateur
   * @param consent Type de consentement
   * @param version Version exacte du document
   * @returns La row, ou `null`
   */
  async findByUserConsentAndVersion(
    ctx: TenantContext,
    userId: string,
    consent: ConsentType,
    version: string,
  ): Promise<ConsentRow | null> {
    return this.queryOne<ConsentRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM user_consents
        WHERE user_id = $1
          AND consent = $2::consent_type
          AND document_version = $3`,
      [userId, consent, version],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une acceptation si elle n’existe pas déjà.
   *
   * ⚠️ Atomique sous concurrence : `ON CONFLICT DO NOTHING` combiné au
   * `RETURNING` permet à deux requêtes concurrentes de la même paire
   * `(user, consent, version)` de ne produire qu’une ligne. La seconde
   * reçoit `null` et doit relire l’existant (le service gère).
   *
   * @param ctx     Contexte tenant (RLS : `user_id = app.user_id`)
   * @param userId  UUID de l’utilisateur
   * @param consent Type de consentement
   * @param version Version du document accepté
   * @returns La row créée, ou `null` si la ligne existait déjà
   */
  async insert(
    ctx: TenantContext,
    userId: string,
    consent: ConsentType,
    version: string,
  ): Promise<ConsentRow | null> {
    return this.queryOne<ConsentRow>(
      ctx,
      `INSERT INTO user_consents (user_id, consent, document_version)
       VALUES ($1, $2::consent_type, $3)
       ON CONFLICT (user_id, consent, document_version) DO NOTHING
       RETURNING ${SELECT_COLUMNS}`,
      [userId, consent, version],
    );
  }
}
