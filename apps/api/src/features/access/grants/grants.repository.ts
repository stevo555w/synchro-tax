/**
 * Rôle : Dépôt SQL de la table `platform_role_assignments`. Seul point
 * d'accès à la table depuis l'API. Toutes les requêtes passent par
 * `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table append-only avec révocation sémantique** :
 *    - **AUCUN `delete()`** — un hard delete détruirait le trail
 *      d'audit (qui doit être permanent, même après révocation).
 *    - **AUCUN `update()`** générique — la seule mutation autorisée
 *      est `revoke()`, qui positionne `revoked_at` + `revoked_by`.
 *    - **AUCUN `unrevoke()`** — la révocation est **terminale**. Pour
 *      re-accorder le rôle, créer une nouvelle assignation.
 *    Ces règles sont des **invariants de sécurité** (audit RGPD,
 *    traçabilité des accès plateforme). Un dev qui tenterait d'ajouter
 *    un `delete()` casserait la conformité.
 *
 * ⚠️ **Unicité partielle par utilisateur actif**
 *    — garantie par l'index `platform_role_assignments_one_active_per_user_key`.
 *    Un utilisateur ne peut donc avoir qu'un rôle plateforme actif à la fois;
 *    l'API refuse de révoquer ou remplacer implicitement son rôle existant.
 *
 *    ⚠️ **Le repo NE FAIT PAS de pré-check** — pas de `SELECT`
 *    préalable avant l'INSERT. Un pré-check créerait un TOCTOU
 *    (deux requêtes concurrentes passeraient le check et l'une
 *    échouerait à l'INSERT). Laisser la DB rejeter est la seule
 *    approche correcte.
 *
 * ⚠️ **`create()` — `reason` ≥ 5 chars** — CHECK DB
 *    `platform_role_assignments_reason_check` (`char_length(btrim(reason)) >= 5`).
 *    Le repo **NE FAIT PAS** de pré-check — Zod rejette en amont
 *    (400), la DB confirme (23514 → 409) si un appel direct bypass le
 *    pipe. Défense en profondeur.
 *
 * ⚠️ **`revoke()` — paramètre `reason` NON persisté** — la table n'a
 *    **pas** de colonne `revocation_reason`. Le motif est journalisé
 *    par le **service** dans `audit_events.reason` (action
 *    `access.platform_role.revoked`). Le repo accepte `reason` pour
 *    la **symétrie d'interface** avec le service (qui le valide via
 *    Zod) mais ne le stocke pas. Voir JSDoc de `revoke()`.
 *
 * ⚠️ **`revoke()` idempotent côté SQL** — utilise
 *    `WHERE id = $1 AND revoked_at IS NULL`. Un second `revoke()` sur
 *    la même row retourne `null` (rien n'est mis à jour). Le service
 *    décide du mapping (404 si id introuvable, 409 si déjà révoqué).
 *
 * ⚠️ **FK NO ACTION sur `user_id`, `role_id`, `granted_by`,
 *    `revoked_by`** — impossible de supprimer un user ou un rôle
 *    référencé par une assignation (même révoquée). C'est volontaire :
 *    l'audit trail doit rester exploitable.
 *
 * ⚠️ **Pagination keyset `(granted_at DESC, id DESC)`** — curseur
 *    opaque base64url (via `buildCursorClause` / `encodeCursor`),
 *    comme `users.repository.ts` et `roles.repository.ts`. La clé
 *    composite garantit la stabilité même quand plusieurs
 *    assignations partagent le même timestamp (seed massif).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`, `encodeCursor`)
 *   - `./grants.dto.ts` (`ListPlatformRoleAssignmentsQuery`)
 *
 * Ressources DB touchées : `platform_role_assignments`.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreatePlatformRoleAssignmentDto,
  ListPlatformRoleAssignmentsQuery,
} from './grants.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `platform_role_assignments` — projection
 * exacte des colonnes métier (camelCase). Aucun champ sensible.
 */
export interface PlatformRoleAssignmentsRow {
  /** UUID PK (server-generated). */
  id: string;
  /** UUID de l'utilisateur (FK `users.id`). */
  userId: string;
  /** UUID du rôle plateforme (FK `roles.id`, scope=`platform`). */
  roleId: string;
  /** Pays fiscal fixe de l'affectation; `null` signifie supranational. */
  taxScopeCountryCode: string | null;
  /** Motif d'attribution (persisté, ≥ 5 chars). */
  reason: string;
  /** UUID de l'admin plateforme qui a créé (FK `users.id`). */
  grantedBy: string;
  grantedAt: Date;
  /** Date de révocation, ou `null` si active. */
  revokedAt: Date | null;
  /** UUID de l'admin qui a révoqué, ou `null` si active. */
  revokedBy: string | null;
}

/**
 * Liste-only projection with human-readable user and role metadata.
 *
 * This enriched row is returned only by the platform-guarded list endpoint;
 * detail and mutation responses retain the minimal assignment contract.
 */
export interface PlatformRoleAssignmentListRow extends PlatformRoleAssignmentsRow {
  userFullName: string;
  userEmail: string | null;
  roleCode: string;
  roleLabel: string;
  grantedByFullName: string;
  revokedByFullName: string | null;
}

/** Résultat atomique de l’attribution d’un rôle à un compte sans rôle actif. */
export type CreatePlatformRoleAssignmentResult =
  | {
      /** Attribution créée après vérification d’éligibilité. */
      assignment: PlatformRoleAssignmentsRow;
      conflictScope?: never;
    }
  | {
      /** Scope du rôle actif qui rend le compte inéligible. */
      conflictScope: 'platform' | 'organization';
      assignment?: never;
    };

/**
 * Rôle d’affectation actif trouvé pendant la vérification transactionnelle.
 */
interface ExistingRoleAssignmentRow {
  scopeKind: 'platform' | 'organization';
}

/**
 * Résultat atomique de l’attribution d’un rôle à un compte sans rôle actif.
 *
 * Le compte est verrouillé avant toute vérification; aucune attribution
 * précédente n’est révoquée ou remplacée implicitement.
 */
export type CreatePlatformRoleAssignmentOutcome =
  CreatePlatformRoleAssignmentResult | null;

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  id,
  user_id     AS "userId",
  role_id     AS "roleId",
  tax_scope_country_code AS "taxScopeCountryCode",
  reason,
  granted_by  AS "grantedBy",
  granted_at  AS "grantedAt",
  revoked_at  AS "revokedAt",
  revoked_by  AS "revokedBy"
`;

/**
 * List-only projections resolve foreign keys to readable labels without
 * changing the assignment detail/create/revoke response contract.
 */
const LIST_SELECT_COLUMNS = `
  ${SELECT_COLUMNS},
  (SELECT full_name FROM users WHERE id = platform_role_assignments.user_id)
    AS "userFullName",
  (SELECT email FROM users WHERE id = platform_role_assignments.user_id)
    AS "userEmail",
  (SELECT code FROM roles WHERE id = platform_role_assignments.role_id)
    AS "roleCode",
  (SELECT label FROM roles WHERE id = platform_role_assignments.role_id)
    AS "roleLabel",
  (SELECT full_name FROM users WHERE id = platform_role_assignments.granted_by)
    AS "grantedByFullName",
  (SELECT full_name FROM users WHERE id = platform_role_assignments.revoked_by)
    AS "revokedByFullName"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `platform_role_assignments`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class PlatformRoleAssignmentsRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une assignation par son UUID (PK).
   *
   * Utilisé par le service pour :
   *   - vérifier l'existence avant un `revoke` (distinguer 404 vs 409
   *     « already revoked ») ;
   *   - alimenter `GET /v1/access/platform-roles/:id`.
   *
   * @param ctx Contexte tenant (RLS)
   * @param id  UUID de l'assignation
   * @returns La ligne, ou `null`
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformRoleAssignmentsRow | null> {
    return this.queryOne<PlatformRoleAssignmentsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM platform_role_assignments
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Liste **toutes les assignations actives** d'un utilisateur
   * (`user_id = $1 AND revoked_at IS NULL`), triées par
   * `granted_at DESC` (les plus récentes d'abord).
   *
   * Utilisé par `PlatformRoleGuard` pour déterminer si le compte possède
   * une attribution plateforme active et par le endpoint de profil pour
   * exposer son rôle courant.
   *
   * La contrainte `platform_role_assignments_one_active_per_user_key`
   * garantit une ligne active au maximum. Le type reste un tableau pour
   * préserver les consommateurs historiques du dépôt.
   *
   * ⚠️ **`revoked_at IS NULL` strict** — les assignations révoquées
   *    sont exclues. Pour l'historique complet, utiliser `list` avec
   *    `isActive=false` (ou sans filtre).
   *
   * ⚠️ **Tri `granted_at DESC`** — la plus récemment attribuée en
   *    premier. L'ordre demeure déterministe et compatible avec les
   *    consommateurs qui traitent encore la réponse comme une liste.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur
   * @returns Tableau de rows (vide si l'utilisateur n'a aucune
   *          assignation active — `PlatformRoleGuard` traite ce cas
   *          comme « pas d'accès plateforme » → 403)
   */
  async findActiveByUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<PlatformRoleAssignmentsRow[]> {
    return this.query<PlatformRoleAssignmentsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM platform_role_assignments
        WHERE user_id = $1
          AND revoked_at IS NULL
        ORDER BY granted_at DESC`,
      [userId],
    );
  }

  /**
   * Attribue atomiquement un rôle plateforme à un compte éligible.
   *
   * La ligne `users` est verrouillée avant de vérifier les affectations
   * plateforme et organisationnelles actives puis d'insérer la nouvelle.
   * Les attributions concurrentes de scopes différents sont ainsi
   * sérialisées; un rôle existant n'est jamais révoqué implicitement.
   *
   * @param ctx Contexte tenant de l'administrateur.
   * @param input Attribution cible et acteur fourni par le serveur.
   * @returns L’attribution créée, le scope qui bloque l’affectation, ou
   *          `null` si le compte n'existe plus ou n'est plus actif.
   */
  async createForUnassignedUser(
    ctx: TenantContext,
    input: CreatePlatformRoleAssignmentDto & { grantedBy: string },
  ): Promise<CreatePlatformRoleAssignmentOutcome> {
    return this.withTenant(ctx, async (q) => {
      const { rows: users } = await q.query<{ id: string }>(
        `SELECT id
           FROM users
          WHERE id = $1
            AND status = 'active'
          FOR UPDATE`,
        [input.userId],
      );
      if (users.length === 0) return null;

      const { rows: existingAssignments } =
        await q.query<ExistingRoleAssignmentRow>(
          `SELECT 'platform'::text AS "scopeKind"
           FROM platform_role_assignments
          WHERE user_id = $1
            AND revoked_at IS NULL
         UNION ALL
         SELECT 'organization'::text AS "scopeKind"
           FROM organization_memberships m
           JOIN access_grants ag ON ag.membership_id = m.id
           JOIN roles r ON r.id = ag.role_id
          WHERE m.user_id = $1
            AND m.status = 'active'
            AND ag.status = 'active'
            AND (ag.valid_until IS NULL OR ag.valid_until > now())
            AND r.scope_kind = 'organization'
          LIMIT 1`,
          [input.userId],
        );
      const existing = existingAssignments[0];
      if (existing) return { conflictScope: existing.scopeKind };

      const { rows: assignments } = await q.query<PlatformRoleAssignmentsRow>(
        `INSERT INTO platform_role_assignments
           (user_id, role_id, tax_scope_country_code, reason, granted_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${SELECT_COLUMNS}`,
        [
          input.userId,
          input.roleId,
          input.taxScopeCountryCode ?? null,
          input.reason,
          input.grantedBy,
        ],
      );
      const assignment = assignments[0];
      if (!assignment) {
        throw new Error('platform_role_assignments: INSERT sans RETURNING');
      }

      return { assignment };
    });
  }

  /**
   * Liste paginée avec filtres (admin plateforme).
   *
   * Tri : `granted_at DESC, id DESC` — clé composite stable. Le
   * curseur encode `{grantedAt, id}` en base64url (via
   * `encodeCursor`).
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * ⚠️ **`isActive` traduit en `revoked_at IS NULL` / `revoked_at IS
   *    NOT NULL`** — pas de colonne physique `is_active` sur cette
   *    table (l'état est dérivé de `revoked_at`). Le filtre est
   *    appliqué en SQL (index-friendly pour `IS NULL`).
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod côté controller)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListPlatformRoleAssignmentsQuery,
  ): Promise<{
    rows: PlatformRoleAssignmentListRow[];
    nextCursor: string | null;
  }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.userId) {
      where.push(`user_id = ${addParam(query.userId)}`);
    }
    if (query.roleId) {
      where.push(`role_id = ${addParam(query.roleId)}`);
    }
    if (query.isActive === true) {
      where.push(`revoked_at IS NULL`);
    } else if (query.isActive === false) {
      where.push(`revoked_at IS NOT NULL`);
    }
    if (query.q) {
      const escapedQuery = query.q.replace(/[\\%_]/g, '\\$&');
      const searchParam = addParam(`%${escapedQuery}%`);
      where.push(
        `(
          id::text ILIKE ${searchParam} ESCAPE '\\'
          OR reason ILIKE ${searchParam} ESCAPE '\\'
          OR EXISTS (
            SELECT 1
              FROM users AS assigned_user
             WHERE assigned_user.id = platform_role_assignments.user_id
               AND (
                 assigned_user.full_name ILIKE ${searchParam} ESCAPE '\\'
                 OR assigned_user.email ILIKE ${searchParam} ESCAPE '\\'
               )
          )
          OR EXISTS (
            SELECT 1
              FROM roles AS assigned_role
             WHERE assigned_role.id = platform_role_assignments.role_id
               AND (
                 assigned_role.code ILIKE ${searchParam} ESCAPE '\\'
                 OR assigned_role.label ILIKE ${searchParam} ESCAPE '\\'
               )
          )
        )`,
      );
    }

    // Pagination keyset (granted_at, id) DESC
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<PlatformRoleAssignmentListRow>(
      ctx,
      `SELECT ${LIST_SELECT_COLUMNS}
         FROM platform_role_assignments
         ${whereSql}
         ORDER BY granted_at DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.grantedAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — APPEND-ONLY + RÉVOCATION SÉMANTIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle assignation (INSERT pur, jamais d'UPDATE).
   *
   * ⚠️ **RLS** : policy admin plateforme (`platform_role_assignments_write`,
   *    voir migration `0011_row_level_security`). Un appel non-admin
   *    échoue avec `42501 insufficient_privilege` → 403 via le filtre.
   *
   * ⚠️ **PAS de pré-check d'unicité côté repo** — l'index partiel
   *    `platform_role_assignments_one_active_per_user_key` interdit plusieurs
   *    rôles plateforme actifs pour le même compte. Un pré-check `SELECT`
   *    avant l'INSERT créerait un **TOCTOU** : deux requêtes concurrentes
   *    pourraient passer le check, puis une échouerait à l'INSERT (23505).
   *    Laisser la DB rejeter est atomique et correct.
   *
   * ⚠️ **`reason` ≥ 5 chars** — CHECK DB
   *    `platform_role_assignments_reason_check`. Le repo ne fait aucun
   *    pré-check applicatif (Zod a déjà rejeté en amont via
   *    `CreatePlatformRoleAssignmentSchema` ; la DB confirme en dernier
   *    recours si un appel direct bypass le pipe).
   *
   * ⚠️ **`grantedBy` DOIT être `ctx.userId`** — la responsabilité est
   *    au service. Le repo ne l'impose pas (il prend `input.grantedBy`
   *    tel quel), mais le service ne doit JAMAIS passer autre chose.
   *
   * ⚠️ **`roleId` DOIT être un rôle `scope_kind = 'platform'`** — le
   *    trigger DB `platform_role_assignments_scope` rejette un rôle
   *    org-scoped (SQLSTATE 23514 → 409). Le repo laisse la DB
   *    trancher (le service fait une pré-validation via
   *    `RolesRepository.findById`).
   *
   * ⚠️ **Conflits DB mappés par le filtre global** :
   *    - doublon actif `(userId, roleId)` → 23505 → **409 Conflict**
   *    - `userId` inexistant → 23503 → **400/409**
   *    - `roleId` inexistant → 23503 → **400/409**
   *    - `grantedBy` inexistant → 23503 → **400/409**
   *    - rôle org-scoped → 23514 (trigger) → **409**
   *    - `reason` < 5 chars → 23514 → **409** (mais Zod a déjà rejeté
   *      en 400 si le pipe a été utilisé)
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreatePlatformRoleAssignmentSchema`
   *              + `grantedBy` ajouté par le service (déduit de
   *              `ctx.userId` — jamais fourni par le client)
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    input: {
      userId: string;
      roleId: string;
      taxScopeCountryCode?: string | null;
      reason: string;
      grantedBy: string;
    },
  ): Promise<PlatformRoleAssignmentsRow> {
    const row = await this.queryOne<PlatformRoleAssignmentsRow>(
      ctx,
      `INSERT INTO platform_role_assignments (
         user_id, role_id, tax_scope_country_code, reason, granted_by
       ) VALUES ($1, $2, $3, $4, $5)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.userId,
        input.roleId,
        input.taxScopeCountryCode ?? null,
        input.reason,
        input.grantedBy,
      ],
    );
    if (!row)
      throw new Error('platform_role_assignments: INSERT sans RETURNING');
    return row;
  }

  /**
   * Révoque une assignation (UPDATE ciblé : `revoked_at`, `revoked_by`).
   *
   * **Contrat** :
   *   - `WHERE id = $1 AND revoked_at IS NULL` — un second `revoke`
   *     sur la même row retourne `null` (idempotent au niveau SQL).
   *   - `revoked_at = now()` — timestamp serveur, jamais client.
   *   - `revoked_by = $2` — UUID de l'admin qui révoque. **DOIT être
   *     `ctx.userId`** — la responsabilité est au service.
   *
   * ⚠️ **`reason` NON persisté dans la ligne** — la table
   *    `platform_role_assignments` n'a **pas** de colonne
   *    `revocation_reason`. Le motif est **journalisé** par le service
   *    dans `audit_events.reason` (action `access.platform_role.revoked`).
   *
   *    **Pourquoi garder `reason` dans la signature ?**
   *      - **Symétrie d'interface** avec `create` — un dev qui lit
   *        les deux méthodes voit immédiatement que le motif est
   *        requis dans les deux sens.
   *      - **Contrat de service** — le service est forcé de penser
   *        au motif (il le valide via `RevokePlatformRoleAssignmentSchema`,
   *        puis l'insère dans `audit_events`) même si le repo ne le
   *        stocke pas.
   *      - **Documentation** — l'absence physique du motif dans la
   *        ligne est contre-intuitive ; la JSDoc du repo explique
   *        pourquoi.
   *
   *    ⚠️ **Ne PAS ajouter une colonne `revocation_reason`** sans
   *    revoir toute la conception : le motif de révocation doit vivre
   *    dans `audit_events` (source de vérité pour les audits RGPD),
   *    pas dans la row métier. Un ajout de colonne créerait deux
   *    sources de vérité divergentes.
   *
   * ⚠️ **Idempotence / retour `null`** — le repo retourne `null` si :
   *    - `id` n'existe pas (row introuvable) ;
   *    - `id` existe mais `revoked_at IS NOT NULL` (déjà révoquée).
   *    Le service distingue les deux cas via un `findById` préalable
   *    (ou retourne le même code selon la politique retenue — typiquement
   *    404 pour introuvable, 409 pour already-revoked).
   *
   * ⚠️ **RLS** : policy admin plateforme (même contrainte que
   *    `create`).
   *
   * @param ctx       Contexte tenant
   * @param id        UUID de l'assignation à révoquer
   * @param revokedBy UUID de l'admin qui révoque (déduit de
   *                  `ctx.userId` par le service)
   * @param reason    Motif de la révocation (≥ 5 chars, ≤ 500 chars,
   *                  validé par Zod dans `RevokePlatformRoleAssignmentSchema`).
   *                  **NON utilisé dans la requête SQL** (voir
   *                  JSDoc ci-dessus) — journalisé par le service
   *                  dans `audit_events`.
   * @returns La ligne révoquée (`revoked_at` + `revoked_by` renseignés),
   *          ou `null` si introuvable ou déjà révoquée
   */
  async revoke(
    ctx: TenantContext,
    id: string,
    revokedBy: string,
    reason: string,
  ): Promise<PlatformRoleAssignmentsRow | null> {
    // `reason` est accepté pour la symétrie d'interface avec `create`
    // et pour forcer le service à penser au motif d'audit. Il N'EST
    // PAS stocké dans la ligne (pas de colonne `revocation_reason` —
    // la traçabilité de la révocation passe par `audit_events.reason`).
    // Le service DOIT l'insérer dans `audit_events` après ce call.
    void reason;

    return this.queryOne<PlatformRoleAssignmentsRow>(
      ctx,
      `UPDATE platform_role_assignments
          SET revoked_at = now(),
              revoked_by = $1
        WHERE id = $2
          AND revoked_at IS NULL
        RETURNING ${SELECT_COLUMNS}`,
      [revokedBy, id],
    );
  }
}
