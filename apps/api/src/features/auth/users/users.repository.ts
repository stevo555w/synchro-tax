/**
 * Rôle : Dépôt SQL de la table `users`. Seul point d'accès SQL à `users`
 * depuis l'API. Toutes les requêtes passent par `TenantContextRunner`
 * (RLS appliquée par la base).
 *
 * ⚠️ **Particularité `users`** : la table est **platform-level**, pas
 * scoping par organisation. La RLS de `users` (migration 0011) autorise :
 *   - chaque utilisateur → sa propre ligne (`id = app.user_id`)
 *   - les admins plateforme → toutes les lignes (via
 *     `platform_role_assignments.scope_kind = 'platform'`)
 * `ctx.organizationIds` n'est pas utilisé par les policies de `users`,
 * mais on le pose quand même (contrat uniforme du `TenantContextRunner`).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`, `encodeCursor`)
 *
 * Ressources DB touchées : `users`.
 *
 * À implémenter :
 *   - `findById(ctx, id)` → ligne ou null
 *   - `findByEmail(ctx, email)` → ligne ou null (login)
 *   - `findByPhone(ctx, phoneE164)` → ligne ou null (USSD)
 *   - `list(ctx, query)` → `{ rows, nextCursor }`
 *   - `update(ctx, id, dto)` → ligne mise à jour (patch partiel)
 *   - `changeStatus(ctx, id, status)` → ligne mise à jour
 *   - `anonymize(ctx, id)` → ligne mise à jour (RGPD, irréversible)
 *   - `updatePasswordHash(ctx, id, hash)` → void
 *   - `recordFailedLogin(ctx, id, maxAttempts, lockSeconds)` → ligne
 *   - `resetFailedLogin(ctx, id)` → void
 *   - `touchLastLogin(ctx, id)` → void
 *
 * À respecter :
 *   - Jamais d'interpolation — toujours `$1`, `$2`, … (protection injection).
 *   - `SELECT` explicite des colonnes (jamais `SELECT *` — évite de
 *     renvoyer `password_hash` accidentellement).
 *   - Un `UPDATE` ne touche qu'un utilisateur (`WHERE id = $1`) — pas de
 *     risque de masse.
 *   - Les erreurs PG ne sont **pas** catchées ici : elles remontent au
 *     service, qui les traduit (ou laisse le filtre les traduire via
 *     `SQLSTATE_TO_HTTP`).
 *   - `row_version` n'existe PAS sur `users` — pas de verrou optimiste.
 *     Les writes concurrents suivent la sémantique PostgreSQL standard
 *     (dernier write gagne) : acceptable car les mutations admin sont
 *     rares et sérialisées par audit.
 *
 * Migrations d'origine : 0002_identity, 0003_organizations_access,
 *   0011_row_level_security, 0019_channels_security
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
  AdminStatusTarget,
  ListUsersQuery,
  PlatformRoleCode,
  UpdateUserDto,
  UserStatus,
} from './users.dto';

/**
 * Row typé d'un utilisateur, tel que retourné par les SELECT du dépôt.
 *
 * ⚠️ Contient `passwordHash` pour permettre au `LoginUseCase` de vérifier
 * le mot de passe. **Ne jamais** sérialiser cette row directement — le
 * service la mappe vers `UserResponse` avant de renvoyer au controller.
 */
export interface UserRow {
  id: string;
  fullName: string;
  email: string | null;
  emailVerifiedAt: Date | null;
  avatarUrl: string | null;
  phoneE164: string | null;
  phoneVerifiedAt: Date | null;
  /** ⚠️ Sensible — ne jamais exposer côté API. */
  passwordHash: string | null;
  status: UserStatus;
  locale: string;
  failedLoginCount: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  anonymizedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  identityProvider: string | null;
  identitySubject: string | null;
}

/** Rôle d'organisation actuellement effectif, enrichi de son tenant. */
export interface OrganizationRoleSummaryRow {
  roleCode: string;
  roleLabel: string;
  organizationId: string;
  organizationName: string;
}

/** Description d'une permission héritée d'un rôle effectif. */
export interface UserRolePermissionRow {
  code: string;
  description: string;
}

/** Attribution effective chargée pour la page de permissions d'un compte. */
export interface UserRolePermissionAssignmentRow {
  assignmentId: string;
  source: 'platform' | 'organization';
  roleId: string;
  roleCode: string;
  roleLabel: string;
  membershipId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  reason: string | null;
  grantedBy: string;
  grantedByFullName: string;
  grantedAt: Date;
  periodFrom: string | null;
  periodTo: string | null;
  validUntil: Date | null;
  permissions: UserRolePermissionRow[];
}

/** Projection réservée à l'administration, enrichie des rôles des deux scopes. */
export interface UserListRow extends UserRow {
  platformRoles: PlatformRoleCode[];
  organizationRoles: OrganizationRoleSummaryRow[];
}

/**
 * Colonnes sélectionnées par les SELECT du dépôt. Centralisé pour
 * garantir qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une
 * sensible par accident.
 */
const SELECT_COLUMNS = `
  id,
  full_name             AS "fullName",
  email,
  email_verified_at     AS "emailVerifiedAt",
  avatar_url            AS "avatarUrl",
  phone_e164            AS "phoneE164",
  phone_verified_at     AS "phoneVerifiedAt",
  password_hash         AS "passwordHash",
  status::text          AS status,
  locale,
  failed_login_count    AS "failedLoginCount",
  locked_until          AS "lockedUntil",
  last_login_at         AS "lastLoginAt",
  password_changed_at   AS "passwordChangedAt",
  anonymized_at         AS "anonymizedAt",
  created_at            AS "createdAt",
  updated_at            AS "updatedAt",
  identity_provider     AS "identityProvider",
  identity_subject      AS "identitySubject"
`;

/**
 * Rôles d'organisation dont le membership et le grant sont actifs.
 * `period_from` / `period_to` limitent le périmètre des données accessibles,
 * pas l'existence de l'attribution. Les codes sont conservés avec le nom du
 * tenant pour éviter toute ambiguïté entre des rôles personnalisés de même code.
 */
const ORGANIZATION_ROLES_SELECT = `
  COALESCE((
    SELECT jsonb_agg(
             jsonb_build_object(
               'roleCode', active_roles.code,
               'roleLabel', active_roles.label,
               'organizationId', active_roles.organization_id,
               'organizationName', active_roles.organization_name
             )
             ORDER BY active_roles.organization_name, active_roles.label, active_roles.code
           )
      FROM (
        SELECT DISTINCT
               r.code,
               r.label,
               o.id AS organization_id,
               COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS organization_name
          FROM organization_memberships m
          JOIN access_grants ag ON ag.membership_id = m.id
          JOIN roles r ON r.id = ag.role_id
          JOIN organizations o ON o.id = m.organization_id
         WHERE m.user_id = users.id
           AND m.status = 'active'
           AND ag.status = 'active'
           AND (ag.valid_until IS NULL OR ag.valid_until > now())
           AND r.scope_kind = 'organization'
           AND (r.organization_id = m.organization_id OR (r.organization_id IS NULL AND r.is_system))
      ) AS active_roles
  ), '[]'::jsonb) AS "organizationRoles"
`;

/** Expression réutilisée par les filtres de portée de la liste des comptes. */
const HAS_ACTIVE_PLATFORM_ROLE = `EXISTS (
  SELECT 1
    FROM platform_role_assignments pra
    JOIN roles platform_role ON platform_role.id = pra.role_id
   WHERE pra.user_id = users.id
     AND pra.revoked_at IS NULL
     AND platform_role.scope_kind = 'platform'
     AND platform_role.is_system = TRUE
)`;

/**
 * Expression réutilisée pour tester les attributions organisationnelles
 * actives. Les dates de période bornent les données accessibles, pas le grant.
 */
const HAS_ACTIVE_ORGANIZATION_ROLE = `EXISTS (
  SELECT 1
    FROM organization_memberships m
    JOIN access_grants ag ON ag.membership_id = m.id
    JOIN roles organization_role ON organization_role.id = ag.role_id
   WHERE m.user_id = users.id
     AND m.status = 'active'
     AND ag.status = 'active'
     AND (ag.valid_until IS NULL OR ag.valid_until > now())
     AND organization_role.scope_kind = 'organization'
     AND (organization_role.organization_id = m.organization_id
          OR (organization_role.organization_id IS NULL AND organization_role.is_system))
)`;

@Injectable()
export class UsersRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /** Crée un nouvel utilisateur (utilisé par RegisterUseCase). */
  async create(
    ctx: TenantContext,
    input: {
      fullName: string;
      email: string | null;
      phoneE164: string | null;
      passwordHash: string;
      locale: string;
      status: UserStatus;
    },
  ): Promise<UserRow> {
    const row = await this.queryOne<UserRow>(
      ctx,
      `INSERT INTO users (full_name, email, phone_e164, password_hash, locale, status)
      VALUES ($1, $2, $3, $4, $5, $6::user_status)
      RETURNING ${SELECT_COLUMNS}`,
      [
        input.fullName,
        input.email,
        input.phoneE164,
        input.passwordHash,
        input.locale,
        input.status,
      ],
    );
    if (!row) throw new Error('users: INSERT sans RETURNING');
    return row;
  }

  /** Pose `email_verified_at` ou `phone_verified_at` = now(). */
  async markContactVerified(
    ctx: TenantContext,
    id: string,
    channel: 'email' | 'phone',
  ): Promise<void> {
    const column =
      channel === 'email' ? 'email_verified_at' : 'phone_verified_at';
    await this.execute(
      ctx,
      `UPDATE users SET ${column} = now() WHERE id = $1`,
      [id],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un utilisateur par identifiant.
   *
   * @param ctx Contexte tenant (RLS : self read autorisé, admin via policy)
   * @param id  UUID de `users.id`
   * @returns La ligne, ou `null`
   */
  async findById(ctx: TenantContext, id: string): Promise<UserRow | null> {
    return this.queryOne<UserRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM users WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche un compte pour la fiche d'administration, avec ses rôles
   * plateforme et organisation actuellement effectifs. Cette projection
   * reste distincte de `findById`, utilisé par les parcours d'authentification
   * qui n'ont pas besoin de ces rôles.
   *
   * @param ctx Contexte tenant soumis à la RLS.
   * @param id UUID du compte plateforme.
   * @returns La ligne et ses rôles globaux actifs, ou `null`.
   */
  async findAdminById(
    ctx: TenantContext,
    id: string,
  ): Promise<UserListRow | null> {
    return this.queryOne<UserListRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              COALESCE((
                SELECT array_agg(r.code ORDER BY r.code)
                  FROM platform_role_assignments pra
                  JOIN roles r ON r.id = pra.role_id
                 WHERE pra.user_id = users.id
                   AND pra.revoked_at IS NULL
                   AND r.scope_kind = 'platform'
              ), ARRAY[]::text[]) AS "platformRoles",
              ${ORGANIZATION_ROLES_SELECT}
         FROM users
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche un utilisateur par email (normalisé minuscules).
   *
   * Utilisé par `LoginUseCase` et `PasswordResetUseCase`. La RLS de
   * `users` doit autoriser un lookup par email AVANT authentification
   * (email non encore vérifié comme appartenant à l'appelant).
   * Hypothèse validée : policy `users_email_lookup` du type
   * `USING (email = current_setting('app.login_email', true))` ou
   * lookup via `SECURITY DEFINER` — à vérifier en migration si erreur.
   *
   * ⚠️ En pratique, ce lookup est fait dans le `LoginUseCase` avec
   * `ctx.userId = null` — la RLS doit donc être permissive sur cette
   * colonne. Sinon le use-case utilisera une fonction dédiée.
   *
   * @param ctx   Contexte tenant (userId = null en login)
   * @param email Email en minuscules
   * @returns La ligne, ou `null`
   */
  async findByEmail(
    ctx: TenantContext,
    email: string,
  ): Promise<UserRow | null> {
    return this.queryOne<UserRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM users WHERE email = $1 LIMIT 1`,
      [email.toLowerCase()],
    );
  }

  /**
   * Cherche un utilisateur par téléphone E.164 (USSD).
   *
   * @param ctx       Contexte tenant
   * @param phoneE164 Téléphone au format E.164 (ex. `+237655000000`)
   * @returns La ligne, ou `null`
   */
  async findByPhone(
    ctx: TenantContext,
    phoneE164: string,
  ): Promise<UserRow | null> {
    return this.queryOne<UserRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM users WHERE phone_e164 = $1 LIMIT 1`,
      [phoneE164],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE SYSTÈME (bypass RLS) — flow OAuth non authentifié
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ Ces méthodes utilisent `queryOneAsSystem` / `executeAsSystem` — pool
  //    admin, `row_security = off`. Réservées au callback OAuth où
  //    `ctx.userId === null` (pas encore de session). Les policies
  //    `users_self_read` / `users_email_lookup` (migration 0011) ne
  //    s'appliquent PAS.
  //
  // ⚠️ **JAMAIS** utiliser ces méthodes pour une lecture/écriture liée à
  //    la session utilisateur — préférer `findById` / `findByEmail` /
  //    `create` (RLS active, défense en profondeur contre les IDOR).

  /**
   * Cherche un utilisateur par ID en **bypass RLS** (pool admin).
   *
   * ⚠️ **Usage strictement limité au callback OAuth** — l'identité
   *    `(provider, subject)` retourne un `userId`, mais aucune session
   *    n'existe encore (`ctx.userId === null`). Le pool admin permet de
   *    charger le user pour créer la session.
   *
   * ⚠️ **JAMAIS** pour une lecture liée à la session — utiliser
   *    `findById` (RLS `id = app.user_id`).
   *
   * @param _ctx Contexte tenant (ignoré — bypass RLS)
   * @param id   UUID de `users.id`
   * @returns    La ligne complète, ou `null` si introuvable
   */
  async findByIdSystem(
    _ctx: TenantContext,
    id: string,
  ): Promise<UserRow | null> {
    return this.queryOneAsSystem<UserRow>(
      `SELECT ${SELECT_COLUMNS} FROM users WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche un utilisateur par email en **bypass RLS** (pool admin).
   *
   * ⚠️ **Usage strictement limité au callback OAuth** — lookup pour
   *    décider entre « link_required » (email existant → anti-takeover)
   *    et « création compte OAuth-only » (email absent).
   *
   * ⚠️ **JAMAIS** pour un lookup authentifié — utiliser `findByEmail`
   *    (RLS `users_email_lookup`).
   *
   * ⚠️ **Normalisation** — l'email est passé en minuscules (cohérent
   *    avec `findByEmail`). La contrainte `users_email_lowercase`
   *    garantit déjà la normalisation côté DB, mais on la refait
   *    explicitement pour éviter un mismatch si un appelant passe
   *    `Amina@Example.com`.
   *
   * @param _ctx  Contexte tenant (ignoré — bypass RLS)
   * @param email Email (normalisé minuscules)
   * @returns     La ligne complète, ou `null` si introuvable
   */
  async findByEmailSystem(
    _ctx: TenantContext,
    email: string,
  ): Promise<UserRow | null> {
    return this.queryOneAsSystem<UserRow>(
      `SELECT ${SELECT_COLUMNS} FROM users WHERE email = $1 LIMIT 1`,
      [email.toLowerCase()],
    );
  }

  /**
   * Crée un utilisateur en **bypass RLS** (pool admin) — utilisé pour le
   * signup OAuth-only (compte créé à la volée au callback).
   *
   * ⚠️ **Différent de `create`** (RLS normale) sur 2 points :
   *    - `passwordHash` peut être `null` (OAuth-only) ;
   *    - `emailVerifiedAt` peut être fourni (l'email est vérifié par le
   *      provider) ;
   *    - `identityProvider` / `identitySubject` renseignés.
   *
   * ⚠️ **Usage strictement limité au callback OAuth** — le flow login
   *    password utilise `create` (RLS active).
   *
   * @param _ctx  Contexte tenant (ignoré — bypass RLS)
   * @param input Champs OAuth-only (passwordHash nullable,
   *              identityProvider/Subject nullable, emailVerifiedAt
   *              nullable)
   * @returns     La ligne créée
   *
   * @throws Error si l'INSERT ne retourne pas de ligne (bug schéma/RLS)
   */
  async createSystem(
    _ctx: TenantContext,
    input: {
      fullName: string;
      email: string;
      phoneE164: string | null;
      /** `null` = compte 100% OAuth (`LoginUseCase` refusera password). */
      passwordHash: string | null;
      locale: string;
      status: UserStatus;
      /** Date de vérification email (le provider a déjà validé). */
      emailVerifiedAt: Date | null;
      /** Provider OAuth (`google`|`facebook`|`apple`) — dénormalisation. */
      identityProvider: string | null;
      /** Subject OAuth (champ `sub` ou `id`) — dénormalisation. */
      identitySubject: string | null;
    },
  ): Promise<UserRow> {
    const row = await this.queryOneAsSystem<UserRow>(
      `INSERT INTO users
        (full_name, email, phone_e164, password_hash, locale, status,
          email_verified_at, identity_provider, identity_subject)
      VALUES ($1, $2, $3, $4, $5, $6::user_status, $7, $8, $9)
      RETURNING ${SELECT_COLUMNS}`,
      [
        input.fullName,
        input.email,
        input.phoneE164,
        input.passwordHash,
        input.locale,
        input.status,
        input.emailVerifiedAt,
        input.identityProvider,
        input.identitySubject,
      ],
    );
    if (!row) {
      throw new Error('users: INSERT (system) sans RETURNING');
    }
    return row;
  }

  /**
   * Liste paginée avec filtres admin.
   *
   * Tri : `created_at DESC, id DESC` — clé composite stable et opaque.
   * Le curseur encode `{createdAt, id}` en base64url.
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * ⚠️ `search` fait un ILIKE sur `full_name`, `email`, `phone_e164`.
   * Pas d'index trigram sur `users` → scan séquentiel. Acceptable pour
   * des volumes admin B2B (< 100 k users). À optimiser (index GIN
   * trigram) si le volume grossit.
   *
   * @param ctx   Contexte tenant (admin doit avoir `platform.manage_users`)
   * @param query Filtres + pagination (validés par Zod côté controller)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListUsersQuery,
  ): Promise<{ rows: UserListRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(`status = ${addParam(query.status)}::user_status`);
    }
    if (query.roleCode === 'none' || query.roleScopeKind === 'none') {
      where.push(`NOT (${HAS_ACTIVE_PLATFORM_ROLE})`);
      where.push(`NOT (${HAS_ACTIVE_ORGANIZATION_ROLE})`);
    } else if (query.roleScopeKind === 'platform') {
      where.push(HAS_ACTIVE_PLATFORM_ROLE);
    } else if (query.roleScopeKind === 'organization') {
      where.push(HAS_ACTIVE_ORGANIZATION_ROLE);
    }

    if (query.roleCode && query.roleCode !== 'none') {
      const roleCode = addParam(query.roleCode);
      const roleCodePredicates: string[] = [];

      if (query.roleScopeKind !== 'organization') {
        roleCodePredicates.push(`EXISTS (
          SELECT 1
            FROM platform_role_assignments pra
            JOIN roles role ON role.id = pra.role_id
           WHERE pra.user_id = users.id
             AND pra.revoked_at IS NULL
             AND role.scope_kind = 'platform'
             AND role.code = ${roleCode}
        )`);
      }

      if (query.roleScopeKind !== 'platform') {
        roleCodePredicates.push(`EXISTS (
          SELECT 1
            FROM organization_memberships m
            JOIN access_grants ag ON ag.membership_id = m.id
            JOIN roles role ON role.id = ag.role_id
           WHERE m.user_id = users.id
             AND m.status = 'active'
             AND ag.status = 'active'
             AND (ag.valid_until IS NULL OR ag.valid_until > now())
             AND role.scope_kind = 'organization'
             AND role.code = ${roleCode}
             AND (role.organization_id = m.organization_id
                  OR (role.organization_id IS NULL AND role.is_system))
        )`);
      }

      where.push(`(${roleCodePredicates.join(' OR ')})`);
    }
    if (query.locale) {
      where.push(`locale = ${addParam(query.locale)}`);
    }
    if (query.hasEmail === true) {
      where.push(`email IS NOT NULL`);
    } else if (query.hasEmail === false) {
      where.push(`email IS NULL`);
    }
    if (query.hasPhone === true) {
      where.push(`phone_e164 IS NOT NULL`);
    } else if (query.hasPhone === false) {
      where.push(`phone_e164 IS NULL`);
    }
    if (query.emailVerified === true) {
      where.push(`email IS NOT NULL AND email_verified_at IS NOT NULL`);
    } else if (query.emailVerified === false) {
      where.push(`email IS NOT NULL AND email_verified_at IS NULL`);
    }
    if (query.phoneVerified === true) {
      where.push(`phone_e164 IS NOT NULL AND phone_verified_at IS NOT NULL`);
    } else if (query.phoneVerified === false) {
      where.push(`phone_e164 IS NOT NULL AND phone_verified_at IS NULL`);
    }
    if (query.search) {
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(full_name ILIKE ${p} ESCAPE '\\' ` +
          `OR email ILIKE ${p} ESCAPE '\\' ` +
          `OR phone_e164 ILIKE ${p} ESCAPE '\\')`,
      );
    }
    if (query.createdAfter) {
      where.push(`created_at >= ${addParam(query.createdAfter)}`);
    }
    if (query.createdBefore) {
      where.push(`created_at < ${addParam(query.createdBefore)}`);
    }

    // Pagination keyset (created_at, id) DESC
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<UserListRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              COALESCE((
                SELECT array_agg(r.code ORDER BY r.code)
                  FROM platform_role_assignments pra
                  JOIN roles r ON r.id = pra.role_id
                 WHERE pra.user_id = users.id
                   AND pra.revoked_at IS NULL
                   AND r.scope_kind = 'platform'
              ), ARRAY[]::text[]) AS "platformRoles",
              ${ORGANIZATION_ROLES_SELECT}
         FROM users
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Liste les attributions et permissions actuellement effectives d'un
   * utilisateur, toutes organisations confondues.
   *
   * Les lignes plateforme proviennent de `platform_role_assignments`;
   * les lignes organisationnelles partent du `membership_id` de
   * `access_grants`, puis vérifient l'état du membership, les dates de
   * validité et la cohérence du scope du rôle. L'appelant doit être une
   * route plateforme autorisée par `platform.manage_users`; les policies
   * dédiées de lecture permettent alors cette projection sans désactiver la RLS.
   *
   * @param ctx Contexte tenant de l'administrateur.
   * @param userId UUID du compte dont les droits effectifs sont consultés.
   * @returns Une ligne par attribution effective, avec les permissions décrites.
   */
  async listEffectiveRolePermissions(
    ctx: TenantContext,
    userId: string,
  ): Promise<UserRolePermissionAssignmentRow[]> {
    return this.query<UserRolePermissionAssignmentRow>(
      ctx,
      `SELECT
         'platform'::text AS source,
         pra.id AS "assignmentId",
         r.id AS "roleId",
         r.code AS "roleCode",
         r.label AS "roleLabel",
         NULL::uuid AS "membershipId",
         NULL::uuid AS "organizationId",
         NULL::text AS "organizationName",
         pra.reason,
         pra.granted_by AS "grantedBy",
         grantor.full_name AS "grantedByFullName",
         pra.granted_at AS "grantedAt",
         NULL::date::text AS "periodFrom",
         NULL::date::text AS "periodTo",
         NULL::timestamptz AS "validUntil",
         COALESCE((
           SELECT jsonb_agg(
                    jsonb_build_object('code', p.code, 'description', p.description)
                    ORDER BY p.code
                  )
             FROM role_permissions rp
             JOIN permissions p ON p.code = rp.permission_code
            WHERE rp.role_id = r.id
              AND p.scope_kind = r.scope_kind
         ), '[]'::jsonb) AS permissions
        FROM platform_role_assignments pra
        JOIN roles r ON r.id = pra.role_id
        JOIN users grantor ON grantor.id = pra.granted_by
       WHERE pra.user_id = $1
         AND pra.revoked_at IS NULL
         AND r.scope_kind = 'platform'
         AND r.is_system = TRUE

       UNION ALL

      SELECT
         'organization'::text AS source,
         ag.id AS "assignmentId",
         r.id AS "roleId",
         r.code AS "roleCode",
         r.label AS "roleLabel",
         m.id AS "membershipId",
         o.id AS "organizationId",
         COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS "organizationName",
         NULL::text AS reason,
         ag.granted_by AS "grantedBy",
         grantor.full_name AS "grantedByFullName",
         ag.granted_at AS "grantedAt",
         ag.period_from::text AS "periodFrom",
         ag.period_to::text AS "periodTo",
         ag.valid_until AS "validUntil",
         COALESCE((
           SELECT jsonb_agg(
                    jsonb_build_object('code', p.code, 'description', p.description)
                    ORDER BY p.code
                  )
             FROM role_permissions rp
             JOIN permissions p ON p.code = rp.permission_code
            WHERE rp.role_id = r.id
              AND p.scope_kind = r.scope_kind
         ), '[]'::jsonb) AS permissions
        FROM access_grants ag
        JOIN organization_memberships m ON m.id = ag.membership_id
        JOIN organizations o ON o.id = m.organization_id
        JOIN roles r ON r.id = ag.role_id
        JOIN users grantor ON grantor.id = ag.granted_by
       WHERE m.user_id = $1
         AND m.status = 'active'
         AND ag.status = 'active'
         AND (ag.valid_until IS NULL OR ag.valid_until > now())
         AND (ag.period_from IS NULL OR ag.period_from <= CURRENT_DATE)
         AND (ag.period_to IS NULL OR ag.period_to >= CURRENT_DATE)
         AND r.scope_kind = 'organization'
         AND (r.organization_id = m.organization_id
              OR (r.organization_id IS NULL AND r.is_system))
       ORDER BY source, "organizationName" NULLS FIRST, "roleLabel", "grantedAt" DESC`,
      [userId],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement un utilisateur (patch).
   *
   * Chaque champ fourni devient un `SET` explicite. Aucun champ non
   * listé n'est modifié. L'`updated_at` est bumpé par le trigger
   * `users_set_updated_at` (pas besoin de le poser ici).
   *
   * @param ctx Contexte tenant (RLS)
   * @param id  UUID de la ligne à modifier
   * @param dto Champs à modifier (validés par `UpdateUserSchema`)
   * @returns La ligne mise à jour, ou `null` si l'utilisateur n'existe pas
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateUserDto,
  ): Promise<UserRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.fullName !== undefined) {
      sets.push(`full_name = ${addParam(dto.fullName)}`);
    }

    if (dto.locale !== undefined) {
      sets.push(`locale = ${addParam(dto.locale)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<UserRow>(
      ctx,
      `UPDATE users
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Met à jour la valeur de contact (`email` OU `phone_e164`) d'un
   * utilisateur ET positionne le `*_verified_at` correspondant à
   * `now()` — le contact a été vérifié par le flow `contact_change`
   * (code OTP reçu sur la nouvelle valeur + challenge consommé).
   *
   * **Séquence interne (2 queries)** :
   *   1. `SELECT email, phone_e164` — lecture de l'ANCIENNE valeur
   *      (pour la notification à l'ancien contact + audit).
   *   2. `UPDATE users SET <channel> = $1, <channel>_verified_at =
   *      now(), updated_at = now() WHERE id = $2` — écriture atomique.
   *
   * ⚠️ **Unicité re-vérifiée** — même si `RequestContactChangeUseCase`
   *    a vérifié `findByEmail`/`findByPhone` avant de créer le
   *    challenge, une course entre 2 changements simultanés sur le
   *    même email peut se produire (rare — 2 comptes différents
   *    demandant le même newEmail en parallèle). La contrainte
   *    `users_email_key` / `users_phone_key` protège (SQLSTATE
   *    23505 → remonté au caller comme `409 auth.email_taken`).
   *    **On ne cache PAS ce cas** — c'est le caller qui décide.
   *
   * ⚠️ **Pas de `FOR UPDATE`** — le challenge est déjà consommé
   *    (via `challenges.consumeIfActive`), donc aucun autre flow
   *    contact-change ne peut tourner pour cet user jusqu'à nouvelle
   *    demande. La race est gérée par la contrainte UNIQUE.
   *
   * ⚠️ **`oldValue` peut être `null`** — un compte créé uniquement
   *    par téléphone (email = null) changeant son phone aura
   *    `oldValue === phone_e164` (non-null) ; un compte changeant
   *    d'email aura `oldValue === email` (non-null si compte
   *    email+mobile, null si compte phone-only changeant phone vers
   *    ... impossible car `RequestContactChangeUseCase` refuse si
   *    `newValue === currentValue`).
   *
   * ⚠️ **RLS** — `ctx.userId` doit être défini (self-service ou
   *    admin). Le caller passe `{ ...ctx, userId: targetUserId }`
   *    pour les flows publics (Mode B verify token).
   *
   * @param ctx       Contexte tenant (RLS — `ctx.userId` doit
   *                  correspondre à `userId`).
   * @param userId    UUID de `users.id`.
   * @param channel   `'email'` ou `'phone'`.
   * @param newValue  Nouvelle valeur (déjà normalisée : lowercase
   *                  pour email, E.164 pour phone).
   * @returns `{ oldValue }` — l'ancienne valeur (pour la
   *          notification `email-change-confirmed` / audit).
   *
   * @throws `Error` — si l'utilisateur n'existe pas (bug de câblage
   *         — ne devrait jamais arriver après un challenge consommé).
   *
   * @example Verify contact change
   *   ```ts
   *   const { oldValue } = await this.usersRepo.updateContactValue(
   *     { ...ctx, userId }, userId, channel, newValue,
   *   );
   *   await this.notifyOldContact({ userId, channel, oldValue, newValue });
   *   ```
   */
  async updateContactValue(
    ctx: TenantContext,
    userId: string,
    channel: 'email' | 'phone',
    newValue: string,
  ): Promise<{ oldValue: string | null }> {
    // ── 1. Lire l'ancienne valeur ────────────────────────────────────
    const old = await this.queryOne<{
      email: string | null;
      phone_e164: string | null;
    }>(ctx, `SELECT email, phone_e164 FROM users WHERE id = $1`, [userId]);

    if (!old) {
      throw new Error(`users.updateContactValue: user ${userId} introuvable`);
    }

    const oldValue = channel === 'email' ? old.email : old.phone_e164;

    // ── 2. UPDATE atomique selon le canal ────────────────────────────
    if (channel === 'email') {
      await this.execute(
        ctx,
        `UPDATE users
            SET email = $1,
                email_verified_at = now(),
                updated_at = now()
          WHERE id = $2`,
        [newValue, userId],
      );
    } else {
      await this.execute(
        ctx,
        `UPDATE users
            SET phone_e164 = $1,
                phone_verified_at = now(),
                updated_at = now()
          WHERE id = $2`,
        [newValue, userId],
      );
    }

    return { oldValue };
  }

  /**
   * Change le statut d'un utilisateur.
   *
   * ⚠️ La validation des transitions est la responsabilité du service
   * (`UsersService.changeStatus`) — cette méthode applique le changement
   * sans vérifier l'état courant. Utiliser uniquement après validation.
   *
   * @param ctx       Contexte tenant
   * @param id        UUID
   * @param newStatus `active` | `locked` | `disabled`
   * @returns La ligne mise à jour, ou `null`
   */
  async changeStatus(
    ctx: TenantContext,
    id: string,
    newStatus: AdminStatusTarget,
  ): Promise<UserRow | null> {
    return this.queryOne<UserRow>(
      ctx,
      `UPDATE users
          SET status = $1::user_status,
              -- Un déverrouillage explicite efface la date de lock.
              locked_until = CASE WHEN $1 = 'active' THEN NULL ELSE locked_until END,
              -- Un verrouillage admin efface le compteur d'échecs.
              failed_login_count = CASE WHEN $1 = 'locked' THEN 0 ELSE failed_login_count END
        WHERE id = $2
        RETURNING ${SELECT_COLUMNS}`,
      [newStatus, id],
    );
  }

  /**
   * Anonymise un utilisateur (RGPD / droit à l'effacement).
   *
   * Opération **irréversible** :
   *   - `email`, `phone_e164`, `password_hash` → NULL
   *   - `email_verified_at`, `phone_verified_at` → NULL
   *   - `identity_provider`, `identity_subject` → NULL
   *   - `status` → `anonymized`
   *   - `anonymized_at` → now()
   *
   * La contrainte `users_anonymized_is_cleared` valide la cohérence.
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'utilisateur à anonymiser
   * @returns La ligne anonymisée, ou `null` si introuvable
   */
  async anonymize(ctx: TenantContext, id: string): Promise<UserRow | null> {
    return this.queryOne<UserRow>(
      ctx,
      `UPDATE users
          SET status = 'anonymized'::user_status,
              email = NULL,
              email_verified_at = NULL,
              phone_e164 = NULL,
              phone_verified_at = NULL,
              password_hash = NULL,
              identity_provider = NULL,
              identity_subject = NULL,
              anonymized_at = now(),
              locked_until = NULL,
              failed_login_count = 0
        WHERE id = $1
          AND status <> 'anonymized'::user_status
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /**
   * Met à jour `password_hash` (changement de mot de passe ou rehash
   * silencieux après login).
   *
   * Le service appelant est responsable de la validation de la politique
   * (`PasswordService.validate()`) et du hachage (`PasswordService.hash()`).
   *
   * @param ctx  Contexte tenant
   * @param id   UUID
   * @param hash Nouveau hash argon2id PHC
   * @returns `true` si la ligne a été mise à jour
   */
  async updatePasswordHash(
    ctx: TenantContext,
    id: string,
    hash: string,
  ): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `UPDATE users
          SET password_hash = $1,
              password_changed_at = now()
        WHERE id = $2`,
      [hash, id],
    );
    return count > 0;
  }

  /**
   * Incrémente `failed_login_count` et verrouille le compte si le seuil
   * est atteint.
   *
   * ⚠️ Appelé par `LoginUseCase` sur échec de mot de passe. Le seuil et
   * la durée de lock sont décidés par le use-case (paramétrables).
   *
   * @param ctx            Contexte tenant (userId = null en login)
   * @param id             UUID de l'utilisateur
   * @param maxAttempts    Nombre d'échecs avant lock (ex. 5)
   * @param lockSeconds    Durée du lock en secondes (ex. 900 = 15 min)
   * @returns La ligne après mise à jour, ou `null`
   */
  async recordFailedLogin(
    ctx: TenantContext,
    id: string,
    maxAttempts: number,
    lockSeconds: number,
  ): Promise<UserRow | null> {
    return this.queryOne<UserRow>(
      ctx,
      `UPDATE users
          SET failed_login_count = failed_login_count + 1,
              status = CASE
                WHEN status = 'active'
                  AND failed_login_count + 1 >= $2::int
                THEN 'locked'::user_status
                ELSE status
              END,
              locked_until = CASE
                WHEN status = 'active'
                  AND failed_login_count + 1 >= $2::int
                THEN now() + make_interval(secs => $3::int)
                ELSE locked_until
              END
        WHERE id = $1
        RETURNING ${SELECT_COLUMNS}`,
      [id, maxAttempts, lockSeconds],
    );
  }

  /**
   * Réinitialise `failed_login_count` et `locked_until` après une
   * authentification réussie.
   *
   * @param ctx Contexte tenant
   * @param id  UUID
   */
  async resetFailedLogin(ctx: TenantContext, id: string): Promise<void> {
    await this.execute(
      ctx,
      `UPDATE users
          SET failed_login_count = 0,
              locked_until = NULL
        WHERE id = $1
          AND (failed_login_count > 0 OR locked_until IS NOT NULL)`,
      [id],
    );
  }

  /**
   * Met à jour `last_login_at` (throttle 5 min — best-effort).
   *
   * @param ctx Contexte tenant
   * @param id  UUID
   */
  async touchLastLogin(ctx: TenantContext, id: string): Promise<void> {
    await this.execute(
      ctx,
      `UPDATE users
          SET last_login_at = now()
        WHERE id = $1
          AND (last_login_at IS NULL
               OR last_login_at < now() - interval '5 minutes')`,
      [id],
    );
  }
}
