/**
 * Rôle : Dépôt SQL de la table `organization_identifiers`. Seul point
 * d'accès SQL à la table depuis l'API.
 *
 * ⚠️ **Table org-scoped** — chaque identifiant rejoint son
 *    `organization_authority_id`; RLS résout l'organisation par cette relation.
 *
 * ⚠️ **Unicité `(organization_authority_id, scheme_code)`** — un seul
 *    identifiant par schéma et rattachement d'autorité.
 *
 * ⚠️ **`is_primary` unique par org** — index
 *    `organization_identifiers_primary_key` UNIQUE WHERE is_primary
 *    → 23505 → 409.
 *
 * ⚠️ **`active`** est piloté par le trigger
 *    `organizations_close_identifiers` (migration 0003) — passe à
 *    `false` automatiquement quand l'organisation est clôturée. NE
 *    JAMAIS l'exposer en écriture côté service.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *   - `apps/api/src/common/pagination/cursor.ts`
 *   - `./identifiers.dto.ts`
 *
 * Ressources DB touchées : `organization_identifiers`.
 *
 * Migrations d'origine : `0003_organizations_access`,
 * `0057_organization_authorites`
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreateIdentifierDto,
  ListIdentifiersQuery,
  UpdateIdentifierDto,
  VerificationResult,
  VerificationSource,
} from './identifiers.dto';
import type { PlatformListOrganizationIdentifiersQuery } from '../platform.dto';

/**
 * Row typée d'un identifiant.
 */
export interface OrganizationIdentifiersRow {
  id: string;
  organizationId: string;
  schemeCode: string;
  value: string;
  verificationResult: VerificationResult;
  verificationSource: VerificationSource | null;
  verifiedAt: Date | null;
  isPrimary: boolean;
  active: boolean;
  createdAt: Date;
}

/** Colonnes sélectionnées par les SELECT du dépôt. */
const SELECT_COLUMNS = `
  oi.id,
  oa.organization_id AS "organizationId",
  oi.scheme_code AS "schemeCode",
  oi.value,
  oi.verification_result::text AS "verificationResult",
  oi.verification_source::text AS "verificationSource",
  oi.verified_at AS "verifiedAt",
  oi.is_primary AS "isPrimary",
  oi.active,
  oi.created_at AS "createdAt"
`;

@Injectable()
export class OrganizationIdentifiersRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un identifiant par ID.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<OrganizationIdentifiersRow | null> {
    return this.queryOne<OrganizationIdentifiersRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_identifiers oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id
        WHERE oi.id = $1`,
      [id],
    );
  }

  /**
   * Charge un identifiant pour l'audit plateforme.
   *
   * @param id UUID de l'identifiant.
   * @returns Identifiant enrichi du nom lisible de l'organisation, ou `null`.
   * @remarks Le lookup contourne la RLS avec `queryOneAsSystem` puis le service
   * vérifie explicitement que l'identifiant appartient à l'organisation du path.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
  ): Promise<
    (OrganizationIdentifiersRow & { organizationName: string }) | null
  > {
    return this.queryOne<
      OrganizationIdentifiersRow & { organizationName: string }
    >(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS "organizationName"
         FROM organization_identifiers oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id
         JOIN organizations o ON o.id = oa.organization_id
        WHERE oi.id = $1`,
      [id],
    );
  }

  /**
   * Cherche un identifiant par schéma dans une organisation.
   */
  async findByScheme(
    ctx: TenantContext,
    organizationId: string,
    schemeCode: string,
  ): Promise<OrganizationIdentifiersRow | null> {
    return this.queryOne<OrganizationIdentifiersRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_identifiers oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id
        WHERE oa.organization_id = $1
          AND oi.scheme_code = $2`,
      [organizationId, schemeCode],
    );
  }

  /**
   * Liste paginée des identifiants d'une organisation.
   */
  async findByOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListIdentifiersQuery,
  ): Promise<{
    rows: OrganizationIdentifiersRow[];
    nextCursor: string | null;
  }> {
    const where: string[] = ['oa.organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.activeOnly) {
      where.push('oi.active = TRUE');
    }
    if (query.schemeCode) {
      where.push(`oi.scheme_code = ${addParam(query.schemeCode)}`);
    }
    if (query.result) {
      where.push(
        `oi.verification_result = ${addParam(query.result)}::verification_result`,
      );
    }
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where.replace(
          '(created_at, id)',
          '(oi.created_at, oi.id)',
        ),
      );
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);

    const rows = await this.query<OrganizationIdentifiersRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_identifiers oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id
        WHERE ${where.join(' AND ')}
        ORDER BY oi.created_at DESC, oi.id DESC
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
   * Liste les identifiants de toutes les organisations pour l'audit
   * plateforme. Les identifiants inactifs restent visibles par défaut
   * afin de préserver l'historique de conformité.
   *
   * @param ctx Contexte plateforme autorisé.
   * @param query Filtres transversaux et pagination keyset.
   * @returns Une page d'identifiants et son curseur opaque.
   */
  async listForPlatform(
    ctx: TenantContext,
    organizationId: string,
    query: PlatformListOrganizationIdentifiersQuery,
  ): Promise<{
    rows: (OrganizationIdentifiersRow & { organizationName: string })[];
    nextCursor: string | null;
  }> {
    const where: string[] = ['oa.organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.activeOnly) {
      where.push('oi.active = TRUE');
    }
    if (query.schemeCode) {
      where.push(`oi.scheme_code = ${addParam(query.schemeCode)}`);
    }
    if (query.result) {
      where.push(
        `oi.verification_result = ${addParam(query.result)}::verification_result`,
      );
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      const searchParam = addParam(pattern);
      where.push(
        `(oi.scheme_code ILIKE ${searchParam} ESCAPE '\\' OR oi.value ILIKE ${searchParam} ESCAPE '\\')`,
      );
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where.replace(
          '(created_at, id)',
          '(oi.created_at, oi.id)',
        ),
      );
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<
      OrganizationIdentifiersRow & { organizationName: string }
    >(
      ctx,
      `SELECT ${SELECT_COLUMNS}
             , COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS "organizationName"
         FROM organization_identifiers oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id
         JOIN organizations o ON o.id = oa.organization_id
         ${whereSql}
        ORDER BY oi.created_at DESC, oi.id DESC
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
   * Crée un identifiant pour une organisation.
   *
   * @throws Error si INSERT sans RETURNING
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    dto: CreateIdentifierDto,
  ): Promise<OrganizationIdentifiersRow> {
    const row = await this.queryOne<OrganizationIdentifiersRow>(
      ctx,
      `WITH inserted AS (
         INSERT INTO organization_identifiers
           (organization_authority_id, scheme_code, value, is_primary)
         SELECT oa.id, $2, $3, $4
           FROM organization_authorities oa
           JOIN identifier_schemes scheme ON scheme.code = $2
          WHERE oa.organization_id = $1
            AND oa.status = 'active'
            AND (
              scheme.authority_id = oa.authority_id
              OR (scheme.authority_id IS NULL AND oa.is_primary)
            )
          ORDER BY oa.is_primary DESC
          LIMIT 1
         RETURNING *
       )
       SELECT ${SELECT_COLUMNS}
         FROM inserted oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id`,
      [organizationId, dto.schemeCode, dto.value, dto.isPrimary],
    );
    if (!row) {
      throw new Error('organization_identifiers: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Met à jour partiellement un identifiant.
   *
   * @returns La row mise à jour, ou `null` si introuvable
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateIdentifierDto,
  ): Promise<OrganizationIdentifiersRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (v: unknown): string => {
      params.push(v);
      return `$${params.length}`;
    };

    if (dto.value !== undefined) {
      sets.push(`value = ${addParam(dto.value)}`);
    }
    if (dto.isPrimary !== undefined) {
      sets.push(`is_primary = ${addParam(dto.isPrimary)}`);
    }

    if (sets.length === 0) {
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);
    return this.queryOne<OrganizationIdentifiersRow>(
      ctx,
      `WITH updated AS (
         UPDATE organization_identifiers
            SET ${sets.join(', ')}
          WHERE id = ${idParam}
            AND active = TRUE
          RETURNING *
       )
       SELECT ${SELECT_COLUMNS}
         FROM updated oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id`,
      params,
    );
  }

  /**
   * Enregistre le résultat d'une vérification sur un identifiant.
   *
   * ⚠️ Si `result='verified'`, `source` doit être non null (CHECK
   *    `organization_identifiers_verified_trace`). Le service valide
   *    avant l'appel.
   *
   * @returns La row mise à jour, ou `null` si introuvable
   */
  async setVerified(
    ctx: TenantContext,
    id: string,
    result: VerificationResult,
    source: VerificationSource | null,
  ): Promise<OrganizationIdentifiersRow | null> {
    const verifiedAt = result === 'verified' ? 'now()' : 'NULL';

    return this.queryOne<OrganizationIdentifiersRow>(
      ctx,
      `WITH updated AS (
         UPDATE organization_identifiers
            SET verification_result = $1::verification_result,
                verification_source = $2::verification_source,
                verified_at = ${verifiedAt}
          WHERE id = $3
            AND active = TRUE
          RETURNING *
       )
       SELECT ${SELECT_COLUMNS}
         FROM updated oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id`,
      [result, source, id],
    );
  }

  /**
   * Désactive un identifiant (soft-delete — l'historique reste en base).
   *
   * ⚠️ Ne PAS utiliser `DELETE` — `organization_identifiers` est
   *    référencée par des audits et doit rester consultable.
   *
   * @returns La row désactivée, ou `null` si introuvable ou déjà inactive
   */
  async deactivate(
    ctx: TenantContext,
    id: string,
  ): Promise<OrganizationIdentifiersRow | null> {
    return this.queryOne<OrganizationIdentifiersRow>(
      ctx,
      `WITH updated AS (
         UPDATE organization_identifiers
            SET active = FALSE, is_primary = FALSE
          WHERE id = $1
            AND active = TRUE
          RETURNING *
       )
       SELECT ${SELECT_COLUMNS}
         FROM updated oi
         JOIN organization_authorities oa
           ON oa.id = oi.organization_authority_id`,
      [id],
    );
  }
}
