/**
 * Rôle : Dépôt SQL de la table `invitations`. Seul point d'accès SQL à
 * la table depuis l'API.
 *
 * ⚠️ **Deux méthodes contournent la RLS** :
 *   - `findByTokenHash` — appelé par `PreviewInvitationUseCase` et
 *     `AcceptInvitationUseCase` sur des endpoints PUBLICS (avant
 *     authentification). Le hash HMAC du jeton EST la preuve
 *     d'autorisation.
 *   - `markAccepted` — consommation atomique via `WHERE accepted_at IS
 *     NULL`.
 *
 *   Les deux utilisent `queryOneAsSystem` (pool admin,
 *   `row_security = off`).
 *
 * ⚠️ **Consommation atomique** : `markAccepted` retourne `null` si la
 *    ligne a été consommée entre-temps (double-clic) → 409 côté service.
 *
 * ⚠️ **Le hash du jeton n'est JAMAIS retourné en sortie d'API** — seul
 *    `InvitationsRow.tokenHash` permet la lookup interne. Le jeton brut
 *    est calculé par `InviteMemberUseCase` et retourné une seule fois
 *    au client (`CreateInvitationResponse.token`).
 *
 * ⚠️ **`findRoleInOrg`** : vérifie qu'un `role_id` est utilisable par
 *    une organisation — évite qu'une invitation staff référence un
 *    rôle custom d'une AUTRE organisation (aucune contrainte DB ne
 *    l'empêche).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *   - `apps/api/src/common/pagination/cursor.ts`
 *   - `./invitations.dto.ts` (`InvitationKind`, `InvitationStatus`,
 *     `ListInvitationsQuery`)
 *
 * Ressources DB touchées : `invitations`, `roles` (jointure).
 *
 * Migrations d'origine : `0003_organizations_access`,
 *   `0024_organization_marketplace`
 */

import { Injectable } from '@nestjs/common';

import { decodeCursor, encodeCursor } from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  InvitationKind,
  InvitationStatus,
  ListInvitationsQuery,
} from './invitations.dto';
import type { PlatformListOrganizationInvitationsQuery } from '../platform.dto';

/**
 * Row typée d'une invitation.
 *
 * ⚠️ Contient `tokenHash` (HMAC du jeton brut) — jamais exposé en API.
 *    Uniquement utilisé pour la lookup par jeton.
 */
export interface InvitationsRow {
  id: string;
  organizationId: string;
  invitationKind: InvitationKind;
  inviteeEmail: string | null;
  inviteePhone: string | null;
  roleId: string | null;
  roleCode: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  /** ⚠️ Sensible — HMAC du jeton brut. Jamais exposé. */
  tokenHash: string;
  invitedBy: string;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedBy: string | null;
  revokedAt: Date | null;
}

/** Invitation row for global listings; intentionally excludes tokenHash. */
export type PlatformInvitationsRow = Omit<InvitationsRow, 'tokenHash'> & {
  organizationName: string;
  status: InvitationStatus;
};

/** Colonnes sélectionnées par les SELECT du dépôt. */
const SELECT_COLUMNS = `
  i.id,
  i.organization_id     AS "organizationId",
  i.invitation_kind     AS "invitationKind",
  i.invitee_email       AS "inviteeEmail",
  i.invitee_phone       AS "inviteePhone",
  i.role_id             AS "roleId",
  r.code                AS "roleCode",
  i.period_from::text   AS "periodFrom",
  i.period_to::text     AS "periodTo",
  i.token_hash          AS "tokenHash",
  i.invited_by          AS "invitedBy",
  i.created_at          AS "createdAt",
  i.expires_at          AS "expiresAt",
  i.accepted_at         AS "acceptedAt",
  i.accepted_by         AS "acceptedBy",
  i.revoked_at          AS "revokedAt"
`;

/** Columns safe for audit listings; the secret token hash is not selected. */
const PLATFORM_SELECT_COLUMNS = `
  i.id,
  i.organization_id     AS "organizationId",
  i.invitation_kind     AS "invitationKind",
  i.invitee_email       AS "inviteeEmail",
  i.invitee_phone       AS "inviteePhone",
  i.role_id             AS "roleId",
  r.code                AS "roleCode",
  i.period_from::text   AS "periodFrom",
  i.period_to::text     AS "periodTo",
  i.invited_by          AS "invitedBy",
  i.created_at          AS "createdAt",
  i.expires_at          AS "expiresAt",
  i.accepted_at         AS "acceptedAt",
  i.accepted_by         AS "acceptedBy",
  i.revoked_at          AS "revokedAt",
  (SELECT COALESCE(NULLIF(o.trade_name, ''), o.legal_name)
     FROM organizations o
    WHERE o.id = i.organization_id
  )                     AS "organizationName",
  CASE
    WHEN i.accepted_at IS NOT NULL THEN 'accepted'
    WHEN i.revoked_at IS NOT NULL THEN 'revoked'
    WHEN i.expires_at <= now() THEN 'expired'
    ELSE 'pending'
  END                   AS status
`;

const FROM_WITH_ROLES = `FROM invitations i LEFT JOIN roles r ON r.id = i.role_id`;

@Injectable()
export class InvitationsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une invitation par ID (RLS normale — org-scoped).
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<InvitationsRow | null> {
    return this.queryOne<InvitationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} ${FROM_WITH_ROLES} WHERE i.id = $1`,
      [id],
    );
  }

  /**
   * Charge une invitation pour l'audit plateforme sans exposer le token.
   *
   * @param id UUID de l'invitation.
   * @returns Ligne enrichie de l'organisation et du statut calculé, ou `null`.
   * @remarks `PLATFORM_SELECT_COLUMNS` exclut volontairement `token_hash`.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformInvitationsRow | null> {
    return this.queryOne<PlatformInvitationsRow>(
      ctx,
      `SELECT ${PLATFORM_SELECT_COLUMNS}
         FROM invitations i
         LEFT JOIN roles r ON r.id = i.role_id
        WHERE i.id = $1`,
      [id],
    );
  }

  /**
   * Résout une invitation par le **hash** de son jeton (HMAC-SHA256 hex).
   *
   * ⚠️ **Endpoint PUBLIC** (preview + accept) — bypass RLS via
   *    `queryOneAsSystem`. Le hash est la seule preuve d'autorisation.
   *
   * @param _ctx Ignoré (bypass RLS) — conservé pour cohérence
   * @param hash HMAC-SHA256 hex du jeton brut
   * @returns La row ou `null` si le hash est inconnu
   */
  async findByTokenHash(
    _ctx: TenantContext,
    hash: string,
  ): Promise<InvitationsRow | null> {
    return this.queryOneAsSystem<InvitationsRow>(
      `SELECT ${SELECT_COLUMNS} ${FROM_WITH_ROLES} WHERE i.token_hash = $1`,
      [hash],
    );
  }

  /**
   * Vérifie qu'un rôle est utilisable par une organisation donnée.
   *
   * Un rôle est valide s'il est système (`organization_id IS NULL`,
   * `is_system = TRUE`) OU custom de cette organisation.
   *
   * @returns `{ id, code, scopeKind }` si valide, `null` sinon
   */
  async findRoleInOrg(
    ctx: TenantContext,
    roleId: string,
    organizationId: string,
  ): Promise<{
    id: string;
    code: string;
    scopeKind: 'organization' | 'platform';
  } | null> {
    return this.queryOne<{
      id: string;
      code: string;
      scopeKind: 'organization' | 'platform';
    }>(
      ctx,
      `SELECT id, code, scope_kind::text AS "scopeKind"
         FROM roles
        WHERE id = $1
          AND (organization_id = $2 OR (organization_id IS NULL AND is_system = TRUE))`,
      [roleId, organizationId],
    );
  }

  /**
   * Cherche une invitation **pending** pour un contact donné dans une
   * organisation (anti-doublon).
   *
   * @returns La row pending la plus récente, ou `null`
   */
  async findPendingByOrgAndContact(
    ctx: TenantContext,
    organizationId: string,
    email: string | null,
    phone: string | null,
  ): Promise<InvitationsRow | null> {
    if (!email && !phone) return null;

    const where: string[] = [
      'i.organization_id = $1',
      'i.accepted_at IS NULL',
      'i.revoked_at IS NULL',
      'i.expires_at > now()',
    ];
    const params: unknown[] = [organizationId];

    if (email && phone) {
      params.push(email, phone);
      where.push(`(i.invitee_email = $2 OR i.invitee_phone = $3)`);
    } else if (email) {
      params.push(email);
      where.push(`i.invitee_email = $2`);
    } else {
      params.push(phone);
      where.push(`i.invitee_phone = $2`);
    }

    return this.queryOne<InvitationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         ${FROM_WITH_ROLES}
        WHERE ${where.join(' AND ')}
        ORDER BY i.created_at DESC
        LIMIT 1`,
      params,
    );
  }

  /**
   * Liste paginée des invitations d'une organisation.
   *
   * Le statut `pending / accepted / revoked / expired` est **calculé**
   * côté SQL (pas de colonne dédiée en base).
   *
   * @returns `{ rows, nextCursor }`
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListInvitationsQuery,
  ): Promise<{ rows: InvitationsRow[]; nextCursor: string | null }> {
    const where: string[] = ['i.organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.kind) {
      where.push(`i.invitation_kind = ${addParam(query.kind)}`);
    }

    if (query.status === 'pending') {
      where.push(
        'i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()',
      );
    } else if (query.status === 'accepted') {
      where.push('i.accepted_at IS NOT NULL');
    } else if (query.status === 'revoked') {
      where.push('i.revoked_at IS NOT NULL');
    } else if (query.status === 'expired') {
      where.push(
        'i.expires_at <= now() AND i.accepted_at IS NULL AND i.revoked_at IS NULL',
      );
    }
    if (query.cursor) {
      where.push(`i.id > ${addParam(query.cursor)}`);
    }

    const limitParam = addParam(query.limit + 1);

    const rows = await this.query<InvitationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         ${FROM_WITH_ROLES}
        WHERE ${where.join(' AND ')}
        ORDER BY i.created_at DESC, i.id DESC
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
   * Liste les invitations de toutes les organisations pour l'audit
   * plateforme. Le hash de jeton n'est jamais sélectionné ni retourné.
   *
   * @param ctx Contexte plateforme autorisé.
   * @param query Filtres transversaux et pagination keyset.
   * @returns Une page d'invitations privées de tokenHash.
   */
  async listForPlatform(
    ctx: TenantContext,
    organizationId: string,
    query: PlatformListOrganizationInvitationsQuery,
  ): Promise<{ rows: PlatformInvitationsRow[]; nextCursor: string | null }> {
    const where: string[] = ['i.organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.kind) {
      where.push(`i.invitation_kind = ${addParam(query.kind)}`);
    }
    if (query.status === 'pending') {
      where.push(
        'i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()',
      );
    } else if (query.status === 'accepted') {
      where.push('i.accepted_at IS NOT NULL');
    } else if (query.status === 'revoked') {
      where.push('i.revoked_at IS NOT NULL');
    } else if (query.status === 'expired') {
      where.push(
        'i.expires_at <= now() AND i.accepted_at IS NULL AND i.revoked_at IS NULL',
      );
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      const searchParam = addParam(pattern);
      where.push(
        `(i.invitee_email ILIKE ${searchParam} ESCAPE '\\'
          OR i.invitee_phone ILIKE ${searchParam} ESCAPE '\\'
          OR r.code ILIKE ${searchParam} ESCAPE '\\')`,
      );
    }

    if (query.cursor) {
      const { createdAt, id } = decodeCursor(query.cursor);
      const createdAtParam = addParam(createdAt);
      const idParam = addParam(id);
      where.push(`(i.created_at, i.id) < (${createdAtParam}, ${idParam})`);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<PlatformInvitationsRow>(
      ctx,
      `SELECT ${PLATFORM_SELECT_COLUMNS}
         ${FROM_WITH_ROLES}
         ${whereSql}
        ORDER BY i.created_at DESC, i.id DESC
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

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une invitation (utilisé par `InviteMemberUseCase`).
   *
   * ⚠️ `expiresAt` calculé par le use-case à partir de
   *    `expiresInSeconds` — cette méthode reçoit la date absolue.
   *
   * @throws Error si INSERT sans RETURNING
   */
  async create(
    ctx: TenantContext,
    input: {
      organizationId: string;
      invitationKind: InvitationKind;
      inviteeEmail: string | null;
      inviteePhone: string | null;
      roleId: string | null;
      periodFrom: string | null;
      periodTo: string | null;
      tokenHash: string;
      invitedBy: string;
      expiresAt: Date;
    },
  ): Promise<InvitationsRow> {
    const row = await this.queryOne<{ id: string }>(
      ctx,
      `INSERT INTO invitations
         (organization_id, invitation_kind, invitee_email, invitee_phone,
          role_id, period_from, period_to, token_hash, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        input.organizationId,
        input.invitationKind,
        input.inviteeEmail,
        input.inviteePhone,
        input.roleId,
        input.periodFrom,
        input.periodTo,
        input.tokenHash,
        input.invitedBy,
        input.expiresAt,
      ],
    );
    if (!row) {
      throw new Error('invitations: INSERT sans RETURNING');
    }
    const full = await this.findById(ctx, row.id);
    if (!full) {
      throw new Error('invitations: row introuvable après INSERT');
    }
    return full;
  }

  /**
   * Met à jour la période / le TTL d'une invitation **encore actionnable**.
   *
   * ⚠️ La clause `accepted_at IS NULL AND revoked_at IS NULL AND
   *    expires_at > now()` garantit qu'une invitation consommée ne peut
   *    pas être modifiée (→ `null` retourné, mappé 409 par le service).
   *
   * ⚠️ `expiresAt` calculé par le use-case (relatif à `now()`).
   *
   * @returns La row mise à jour, ou `null` si introuvable ou non modifiable
   */
  async updatePeriod(
    ctx: TenantContext,
    id: string,
    patch: {
      periodFrom?: string | null;
      periodTo?: string | null;
      expiresAt?: Date;
    },
  ): Promise<InvitationsRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (v: unknown): string => {
      params.push(v);
      return `$${params.length}`;
    };

    if (patch.periodFrom !== undefined) {
      sets.push(`period_from = ${addParam(patch.periodFrom)}`);
    }
    if (patch.periodTo !== undefined) {
      sets.push(`period_to = ${addParam(patch.periodTo)}`);
    }
    if (patch.expiresAt !== undefined) {
      sets.push(`expires_at = ${addParam(patch.expiresAt)}`);
    }

    if (sets.length === 0) {
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<InvitationsRow>(
      ctx,
      `UPDATE invitations
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
          AND accepted_at IS NULL
          AND revoked_at IS NULL
          AND expires_at > now()
        RETURNING id`,
      params,
    ).then(async (row) => (row ? this.findById(ctx, row.id) : null));
  }

  /**
   * Marque une invitation comme **acceptée** de manière atomique.
   *
   * ⚠️ **Bypass RLS** via `queryOneAsSystem` — appelé par
   *    `AcceptInvitationUseCase` sur un endpoint authentifié mais
   *    cross-org (l'utilisateur n'est pas encore membre de l'org).
   *
   * ⚠️ **Consommation atomique** : `WHERE accepted_at IS NULL AND
   *    revoked_at IS NULL AND expires_at > now()`. En cas de
   *    double-clic, la 2ᵉ requête retourne `null` → 409 côté service.
   *
   * @param _ctx       Ignoré (bypass RLS)
   * @param id         UUID de l'invitation
   * @param acceptedBy UUID de l'utilisateur qui accepte
   * @returns La row mise à jour, ou `null` si déjà consommée
   */
  async markAccepted(
    _ctx: TenantContext,
    id: string,
    acceptedBy: string,
  ): Promise<InvitationsRow | null> {
    const updated = await this.queryOneAsSystem<{ id: string }>(
      `UPDATE invitations
          SET accepted_at = now(), accepted_by = $2
        WHERE id = $1
          AND accepted_at IS NULL
          AND revoked_at IS NULL
          AND expires_at > now()
        RETURNING id`,
      [id, acceptedBy],
    );
    if (!updated) return null;

    return this.queryOneAsSystem<InvitationsRow>(
      `SELECT ${SELECT_COLUMNS} ${FROM_WITH_ROLES} WHERE i.id = $1`,
      [updated.id],
    );
  }

  /**
   * Révoque une invitation **encore actionnable** (soft-revoke).
   *
   * Idempotent : une invitation déjà acceptée/révoquée retourne `null`.
   *
   * @returns La row révoquée, ou `null`
   */
  async revoke(ctx: TenantContext, id: string): Promise<InvitationsRow | null> {
    const updated = await this.queryOne<{ id: string }>(
      ctx,
      `UPDATE invitations
          SET revoked_at = now()
        WHERE id = $1
          AND revoked_at IS NULL
          AND accepted_at IS NULL
        RETURNING id`,
      [id],
    );
    if (!updated) return null;
    return this.findById(ctx, updated.id);
  }
}
