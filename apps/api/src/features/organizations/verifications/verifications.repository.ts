/**
 * Rôle : Dépôt SQL de la table `organization_verifications`. Seul point
 * d'accès SQL à la table depuis l'API.
 *
 * ⚠️ **Table append-only** — trigger
 *    `organization_verifications_append_only` (migration 0003) rejette
 *    UPDATE et DELETE. Ce dépôt n'a **que 3 méthodes** : `listByOrganization`,
 *    `create`, `findLatestByType`. Pas de méthode `update` ou `delete`.
 *
 * ⚠️ **`checked_by` nullable** — CHECK `organization_verifications_actor`
 *    impose : `source='integration'` ⟺ `checked_by IS NULL`. Le
 *    use-case positionne `checked_by` à `ctx.userId` pour
 *    `source='manual_review'`, `null` sinon.
 *
 * ⚠️ **`details`** : JSONB borné (≤ 20 000 chars sérialisés). Contient
 *    uniquement les champs utiles au support (provider, httpStatus,
 *    errorCode) — JAMAIS le payload complet d'un fournisseur externe.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *   - `apps/api/src/common/pagination/cursor.ts`
 *   - `./organization-verifications.dto.ts`
 *
 * Ressources DB touchées : `organization_verifications`.
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  decodeCursor,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreateVerificationDto,
  ListVerificationsQuery,
  VerificationCheckType,
} from './verifications.dto';
import type { PlatformListOrganizationVerificationsQuery } from '../platform.dto';
import type {
  VerificationResult,
  VerificationSource,
} from '../identifiers/identifiers.dto';

/**
 * Row typée d'une ligne de vérification.
 */
export interface OrganizationVerificationsRow {
  id: string;
  organizationId: string;
  checkType: VerificationCheckType;
  result: VerificationResult;
  source: VerificationSource;
  externalReference: string | null;
  checkedBy: string | null;
  checkedAt: Date;
  details: Record<string, unknown>;
}

/** Colonnes sélectionnées par les SELECT du dépôt. */
const SELECT_COLUMNS = `
  id,
  organization_id       AS "organizationId",
  check_type            AS "checkType",
  result::text          AS result,
  source::text          AS source,
  external_reference    AS "externalReference",
  checked_by            AS "checkedBy",
  checked_at            AS "checkedAt",
  details
`;

@Injectable()
export class OrganizationVerificationsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des vérifications d'une organisation. Tri
   * `(checked_at DESC, id DESC)`.
   */
  async listByOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListVerificationsQuery,
  ): Promise<{
    rows: OrganizationVerificationsRow[];
    nextCursor: string | null;
  }> {
    const where: string[] = ['organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.checkType) {
      where.push(`check_type = ${addParam(query.checkType)}`);
    }
    if (query.result) {
      where.push(`result = ${addParam(query.result)}::verification_result`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);

    const rows = await this.query<OrganizationVerificationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_verifications
        WHERE ${where.join(' AND ')}
        ORDER BY checked_at DESC, id DESC
        LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.checkedAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Charge une vérification par son UUID dans le contexte tenant courant.
   *
   * @param ctx Contexte tenant.
   * @param id UUID de la vérification.
   * @returns Ligne vérification ou `null`.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<OrganizationVerificationsRow | null> {
    return this.queryOne<OrganizationVerificationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_verifications
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Charge une vérification pour l'audit plateforme.
   *
   * @param id UUID de la vérification.
   * @returns Vérification enrichie du nom d'organisation, ou `null`.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
  ): Promise<
    (OrganizationVerificationsRow & { organizationName: string }) | null
  > {
    return this.queryOne<
      OrganizationVerificationsRow & { organizationName: string }
    >(
      ctx,
      `SELECT ov.id,
              ov.organization_id AS "organizationId",
              ov.check_type AS "checkType",
              ov.result::text AS result,
              ov.source::text AS source,
              ov.external_reference AS "externalReference",
              ov.checked_by AS "checkedBy",
              ov.checked_at AS "checkedAt",
              ov.details,
              COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS "organizationName"
         FROM organization_verifications ov
         JOIN organizations o ON o.id = ov.organization_id
        WHERE ov.id = $1`,
      [id],
    );
  }

  /**
   * Liste les vérifications de toutes les organisations pour l'audit
   * plateforme. La requête reste dans le contexte plateforme autorisé
   * par `PlatformRoleGuard` et `platform.manage_users`.
   *
   * @param ctx Contexte plateforme sans organisation courante.
   * @param query Filtres transversaux et pagination keyset.
   * @returns Une page de vérifications avec son curseur opaque.
   */
  async listForPlatform(
    ctx: TenantContext,
    organizationId: string,
    query: PlatformListOrganizationVerificationsQuery,
  ): Promise<{
    rows: (OrganizationVerificationsRow & { organizationName: string })[];
    nextCursor: string | null;
  }> {
    const where: string[] = ['organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.checkType) {
      where.push(`check_type = ${addParam(query.checkType)}`);
    }
    if (query.result) {
      where.push(`result = ${addParam(query.result)}::verification_result`);
    }
    if (query.source) {
      where.push(`source = ${addParam(query.source)}::verification_source`);
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      const searchParam = addParam(pattern);
      where.push(
        `(check_type ILIKE ${searchParam} ESCAPE '\\'
          OR source::text ILIKE ${searchParam} ESCAPE '\\'
          OR external_reference ILIKE ${searchParam} ESCAPE '\\')`,
      );
    }

    if (query.cursor) {
      const { createdAt, id } = decodeCursor(query.cursor);
      where.push(
        `(checked_at, id) < (${addParam(createdAt)}, ${addParam(id)})`,
      );
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<
      OrganizationVerificationsRow & { organizationName: string }
    >(
      ctx,
      `SELECT ${SELECT_COLUMNS}
             , (SELECT COALESCE(NULLIF(o.trade_name, ''), o.legal_name)
                  FROM organizations o
                 WHERE o.id = organization_verifications.organization_id
               ) AS "organizationName"
         FROM organization_verifications
         ${whereSql}
        ORDER BY checked_at DESC, id DESC
        LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.checkedAt, id: last.id })
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Cherche la dernière vérification d'un type donné (utile pour
   * l'UI : "dernière vérification NIU : il y a 3 jours").
   */
  async findLatestByType(
    ctx: TenantContext,
    organizationId: string,
    checkType: VerificationCheckType,
  ): Promise<OrganizationVerificationsRow | null> {
    return this.queryOne<OrganizationVerificationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_verifications
        WHERE organization_id = $1
          AND check_type = $2
        ORDER BY checked_at DESC
        LIMIT 1`,
      [organizationId, checkType],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne de vérification (append-only).
   *
   * ⚠️ `checkedBy` positionné par le use-case :
   *    - `ctx.userId` pour `source='manual_review'`
   *    - `null` pour `source='integration'`
   *
   * @throws Error si INSERT sans RETURNING
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    checkedBy: string | null,
    dto: CreateVerificationDto,
  ): Promise<OrganizationVerificationsRow> {
    const row = await this.queryOne<OrganizationVerificationsRow>(
      ctx,
      `INSERT INTO organization_verifications
         (organization_id, check_type, result, source, external_reference,
          checked_by, details)
       VALUES ($1, $2, $3::verification_result, $4::verification_source,
               $5, $6, $7::jsonb)
       RETURNING ${SELECT_COLUMNS}`,
      [
        organizationId,
        dto.checkType,
        dto.result,
        dto.source,
        dto.externalReference ?? null,
        checkedBy,
        JSON.stringify(dto.details ?? {}),
      ],
    );
    if (!row) {
      throw new Error('organization_verifications: INSERT sans RETURNING');
    }
    return row;
  }
}
