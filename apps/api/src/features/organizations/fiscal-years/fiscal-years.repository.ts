/**
 * Rôle : Dépôt SQL de la table `fiscal_years`. Seul point d'accès SQL à
 * `fiscal_years` depuis l'API.
 *
 * ⚠️ **Colonne `period` de type `daterange`** — représentée en JSON
 *    comme `{ from, to }`. Dans les requêtes SQL, elle est passée sous
 *    forme de chaîne `'[YYYY-MM-DD,YYYY-MM-DD)'` (syntaxe daterange
 *    PostgreSQL, `[` inclusif, `)` exclusif).
 *
 * ⚠️ **Contrainte EXCLUDE gist `fiscal_years_no_overlap`** — empêche
 *    deux exercices de se chevaucher. Le service pré-vérifie via
 *    `findOverlapping` AVANT le `create` pour un message d'erreur
 *    clair. Si un chevauchement passe malgré tout, PostgreSQL renvoie
 *    SQLSTATE **23P01** (`exclusion_violation`) → 409 (mappé par le
 *    filtre global).
 *
 * ⚠️ **`closed` est terminal** — pas de réouverture. Le trigger
 *    `fiscal_years_closure` impose que `closed_at` et `closed_by` soient
 *    posés ensemble.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *   - `apps/api/src/common/pagination/cursor.ts`
 *   - `./fiscal-years.dto.ts` (`FiscalYearStatus`, `ListFiscalYearsQuery`)
 *
 * Ressources DB touchées : `fiscal_years`.
 *
 * Migrations d'origine : `0013_cemac_multicountry`, `0039_fiscal_years_created_at`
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
  FiscalYearStatus,
  ListFiscalYearsQuery,
} from './fiscal-years.dto';
import type { PlatformListOrganizationFiscalYearsQuery } from '../platform.dto';

/**
 * Row typée d'un exercice fiscal.
 *
 * `period` est sérialisé en `{ from, to }` — conversion
 * daterange → texte dans la requête.
 */
export interface FiscalYearsRow {
  id: string;
  organizationId: string;
  label: string;
  period: { from: string; to: string };
  status: FiscalYearStatus;
  closedAt: Date | null;
  closedBy: string | null;
}

/** Colonnes sélectionnées par les SELECT du dépôt. */
const SELECT_COLUMNS = `
  id,
  organization_id                                AS "organizationId",
  label,
  jsonb_build_object(
    'from', lower(period)::text,
    'to',   upper(period)::text
  )                                              AS period,
  status::text                                   AS status,
  closed_at                                      AS "closedAt",
  closed_by                                      AS "closedBy"
`;

@Injectable()
export class FiscalYearsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un exercice par ID.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<FiscalYearsRow | null> {
    return this.queryOne<FiscalYearsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM fiscal_years WHERE id = $1`,
      [id],
    );
  }

  /**
   * Charge un exercice fiscal pour l'audit plateforme.
   *
   * @param id UUID de l'exercice fiscal.
   * @returns Exercice enrichi du nom lisible de l'organisation, ou `null`.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
  ): Promise<(FiscalYearsRow & { organizationName: string }) | null> {
    return this.queryOne<FiscalYearsRow & { organizationName: string }>(
      ctx,
      `SELECT fy.id,
              fy.organization_id AS "organizationId",
              fy.label,
              jsonb_build_object('from', lower(fy.period)::text,
                                 'to', upper(fy.period)::text) AS period,
              fy.status::text AS status,
              fy.closed_at AS "closedAt",
              fy.closed_by AS "closedBy",
              COALESCE(NULLIF(o.trade_name, ''), o.legal_name) AS "organizationName"
         FROM fiscal_years fy
         JOIN organizations o ON o.id = fy.organization_id
        WHERE fy.id = $1`,
      [id],
    );
  }

  /**
   * Liste paginée des exercices d'une organisation. Tri
   * `(created_at DESC, id DESC)`.
   */
  async listByOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListFiscalYearsQuery,
  ): Promise<{ rows: FiscalYearsRow[]; nextCursor: string | null }> {
    const where: string[] = ['organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(`status = ${addParam(query.status)}::period_status`);
    }
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);

    const rows = await this.query<FiscalYearsRow & { createdAt: Date }>(
      ctx,
      `SELECT ${SELECT_COLUMNS}, created_at AS "createdAt"
         FROM fiscal_years
        WHERE ${where.join(' AND ')}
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

    return {
      rows: pageRows.map(({ createdAt: _c, ...rest }) => rest),
      nextCursor,
    };
  }

  /**
   * Liste les exercices fiscaux de toutes les organisations pour l'audit
   * plateforme.
   *
   * @param ctx Contexte plateforme autorisé.
   * @param query Filtres transversaux et pagination keyset.
   * @returns Une page d'exercices et son curseur opaque.
   */
  async listForPlatform(
    ctx: TenantContext,
    organizationId: string,
    query: PlatformListOrganizationFiscalYearsQuery,
  ): Promise<{
    rows: (FiscalYearsRow & { organizationName: string })[];
    nextCursor: string | null;
  }> {
    const where: string[] = ['organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(`status = ${addParam(query.status)}::period_status`);
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      where.push(`label ILIKE ${addParam(pattern)} ESCAPE '\\'`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<
      FiscalYearsRow & { createdAt: Date; organizationName: string }
    >(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              created_at AS "createdAt",
              (SELECT COALESCE(NULLIF(o.trade_name, ''), o.legal_name)
                 FROM organizations o
                WHERE o.id = fiscal_years.organization_id
              ) AS "organizationName"
         FROM fiscal_years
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

    return {
      rows: pageRows.map(({ createdAt: _createdAt, ...row }) => row),
      nextCursor,
    };
  }

  /**
   * Cherche un exercice qui chevauche `[from, to)` pour cette org.
   *
   * Utilisé par `FiscalYearsService.create` pour un message d'erreur
   * clair AVANT le `create` (qui échouerait sur la contrainte EXCLUDE
   * avec un message PG cryptique).
   *
   * @param excludeId Si fourni, exclut cette ligne de la recherche
   *                  (utile pour un futur `update` — pas utilisé
   *                  aujourd'hui mais préparé).
   */
  async findOverlapping(
    ctx: TenantContext,
    organizationId: string,
    from: string,
    to: string,
    excludeId?: string,
  ): Promise<FiscalYearsRow | null> {
    const params: unknown[] = [organizationId, `[${from},${to})`];
    const excludeSql = excludeId ? `AND id <> $${params.push(excludeId)}` : '';

    return this.queryOne<FiscalYearsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM fiscal_years
        WHERE organization_id = $1
          AND period && $2::daterange
          ${excludeSql}
        LIMIT 1`,
      params,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un exercice fiscal `open`.
   *
   * ⚠️ `[from, to)` — `to` exclusif (sémantique daterange PostgreSQL).
   *
   * @throws Error si INSERT sans RETURNING (anormal)
   */
  async create(
    ctx: TenantContext,
    input: { organizationId: string; label: string; from: string; to: string },
  ): Promise<FiscalYearsRow> {
    const row = await this.queryOne<FiscalYearsRow>(
      ctx,
      `INSERT INTO fiscal_years (organization_id, label, period, status)
       VALUES ($1, $2, $3::daterange, 'open'::period_status)
       RETURNING ${SELECT_COLUMNS}`,
      [input.organizationId, input.label, `[${input.from},${input.to})`],
    );
    if (!row) {
      throw new Error('fiscal_years: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Clôture un exercice (terminal — pas de réouverture).
   *
   * @returns La row clôturée, ou `null` si introuvable ou déjà clôturée
   */
  async close(
    ctx: TenantContext,
    id: string,
    closedBy: string,
  ): Promise<FiscalYearsRow | null> {
    return this.queryOne<FiscalYearsRow>(
      ctx,
      `UPDATE fiscal_years
          SET status = 'closed'::period_status,
              closed_at = now(),
              closed_by = $1
        WHERE id = $2
          AND status = 'open'::period_status
        RETURNING ${SELECT_COLUMNS}`,
      [closedBy, id],
    );
  }
}
