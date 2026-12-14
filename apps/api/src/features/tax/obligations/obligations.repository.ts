/**
 * Adaptateur SQL des obligations fiscales générées.
 *
 * Les lectures organisationnelles interrogent les tables sous RLS et
 * imposent explicitement l'organisation issue de la session. Les lectures
 * plateforme utilisent exclusivement `v_obligations_overview`, après les
 * contrôles `PlatformRoleGuard` et `platform.validate_rules` du contrôleur.
 * Aucune mutation n'est exposée ici en dehors de la génération idempotente
 * et append-only réalisée par son use-case.
 *
 * Dépend de `SqlRepository`, des curseurs keyset partagés et des contrats de
 * liste de `organization-obligations.dto.ts`.
 *
 * Ressources DB touchées : `organization_obligations`,
 * `tax_obligation_types`, `organization_regime_assignments`, `tax_regimes`,
 * `tax_rules`, `tax_rule_sets`, `declaration_cases`,
 * `v_obligations_overview`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`, `0013_cemac_multicountry`,
 * `0047_tax_obligation_type_catalog`, `0048_tax_regime_catalog_and_assignments`.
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
  ListOrganizationObligationsQuery,
  ListPlatformObligationsQuery,
  OrganizationObligationStatus,
} from './obligations.dto';

/** Projection complète d'une obligation pour sa lecture organisationnelle. */
export interface OrganizationObligationRow {
  id: string;
  organizationId: string;
  obligationTypeId: string;
  obligationCode: string;
  obligationLabel: string;
  frequency: 'monthly' | 'quarterly' | 'annual' | 'one_off';
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  status: OrganizationObligationStatus;
  generatedAt: Date;
  completedAt: Date | null;
  waivedReason: string | null;
  declarationCaseId: string | null;
  declarationReference: string | null;
  declarationStatus: string | null;
  daysUntilDue: number;
  isOverdue: boolean;
}

/** Projection disponible dans la vue plateforme de la migration 0010. */
export interface PlatformObligationRow {
  id: string;
  organizationId: string;
  obligationCode: string;
  obligationLabel: string;
  frequency: 'monthly' | 'quarterly' | 'annual' | 'one_off';
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  status: OrganizationObligationStatus;
  declarationCaseId: string | null;
  declarationReference: string | null;
  declarationStatus: string | null;
  daysUntilDue: number;
  isOverdue: boolean;
}

/** Entrée de règle appliquée à une période pendant la génération. */
export interface ObligationGenerationCandidate {
  periodStart: string;
  periodEnd: string;
  frequency: 'monthly' | 'quarterly' | 'annual';
  obligationTypeId: string;
  obligationCode: string;
  regimeCode: string;
  ruleId: string;
  applicability: Record<string, unknown>;
  dueDateRule: Record<string, unknown>;
}

/** Candidat dont l'applicabilité et l'échéance ont été validées par le use-case. */
export interface GeneratedObligationCandidate extends ObligationGenerationCandidate {
  dueDate: string;
}

/** Période calendaire déterminée par le use-case. */
export interface ObligationGenerationPeriod {
  frequency: 'monthly' | 'quarterly' | 'annual';
  periodStart: string;
  periodEnd: string;
}

/** Colonnes en camelCase de la projection tenant. */
const ORGANIZATION_COLUMNS = `
  o.id,
  o.organization_id AS "organizationId",
  o.obligation_type_id AS "obligationTypeId",
  t.code AS "obligationCode",
  t.label AS "obligationLabel",
  t.frequency,
  o.period_start::text AS "periodStart",
  o.period_end::text AS "periodEnd",
  o.due_date::text AS "dueDate",
  o.status,
  o.generated_at AS "generatedAt",
  o.completed_at AS "completedAt",
  o.waived_reason AS "waivedReason",
  d.id AS "declarationCaseId",
  d.reference AS "declarationReference",
  d.status AS "declarationStatus",
  (o.due_date - CURRENT_DATE)::integer AS "daysUntilDue",
  (o.status = 'open' AND o.due_date < CURRENT_DATE
    AND COALESCE(d.status::text, '') NOT IN ('submitting', 'submitted', 'accepted')) AS "isOverdue"`;

/** Charge une déclaration non annulée la plus récente pour chaque obligation. */
const LATEST_DECLARATION_JOIN = `
  LEFT JOIN LATERAL (
    SELECT dc.id, dc.reference, dc.status
      FROM declaration_cases dc
     WHERE dc.obligation_id = o.id
       AND dc.status <> 'cancelled'
     ORDER BY dc.created_at DESC, dc.id DESC
     LIMIT 1
  ) d ON true`;

/** Dépôt SQL des obligations, des lectures scoppées et des insertions générées. */
@Injectable()
export class OrganizationObligationsRepository extends SqlRepository {
  /**
   * @param runner Runner partagé qui applique le contexte RLS à chaque
   * transaction tenant.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Charge une obligation uniquement si elle est visible sous la RLS courante.
   *
   * @param ctx Contexte authentifié, limité aux organisations autorisées.
   * @param organizationId Tenant actif établi par les gardes.
   * @param id UUID de l'obligation.
   * @returns La projection complète ou `null` si absente/hors tenant.
   */
  async findById(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<OrganizationObligationRow | null> {
    return this.queryOne<OrganizationObligationRow>(
      ctx,
      `SELECT ${ORGANIZATION_COLUMNS}
         FROM organization_obligations o
         JOIN tax_obligation_types t ON t.id = o.obligation_type_id
         ${LATEST_DECLARATION_JOIN}
        WHERE o.organization_id = $1 AND o.id = $2`,
      [organizationId, id],
    );
  }

  /**
   * Liste les obligations du tenant avec filtres et curseur keyset.
   *
   * Le tri `(generated_at DESC, id DESC)` est stable et le curseur ne
   * transporte que ces deux valeurs, sans donnée organisationnelle.
   *
   * @param ctx Contexte tenant appliqué à la transaction SQL.
   * @param organizationId UUID résolu depuis la session active.
   * @param query Filtres Zod validés par le contrôleur.
   * @returns Page de lignes et curseur opaque de continuation éventuel.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListOrganizationObligationsQuery,
  ): Promise<{ rows: OrganizationObligationRow[]; nextCursor: string | null }> {
    const where = ['o.organization_id = $1'];
    const params: unknown[] = [organizationId];
    this.addFilters(where, params, query);

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where.replace(
          '(created_at, id)',
          '(o.generated_at, o.id)',
        ),
      );
      params.push(...cursorClause.params);
    }

    params.push(query.limit + 1);
    const rows = await this.query<OrganizationObligationRow>(
      ctx,
      `SELECT ${ORGANIZATION_COLUMNS}
         FROM organization_obligations o
         JOIN tax_obligation_types t ON t.id = o.obligation_type_id
         ${LATEST_DECLARATION_JOIN}
        WHERE ${where.join(' AND ')}
        ORDER BY o.generated_at DESC, o.id DESC
        LIMIT $${params.length}`,
      params,
    );
    return this.page(rows, query.limit, (row) => ({
      createdAt: row.generatedAt,
      id: row.id,
    }));
  }

  /**
   * Recherche globale réservée au contrôleur plateforme.
   *
   * La vue SQL agrège les données d'obligation et de déclaration. L'accès à
   * cette méthode doit rester derrière le rôle plateforme et la permission
   * `platform.validate_rules`; les routes organisationnelles interrogent les
   * tables de base sous RLS au lieu de cette vue.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres; `organizationId` est facultatif et passe en query.
   * @returns Page de résultats de la vue et curseur de continuation éventuel.
   */
  async listForPlatform(
    ctx: TenantContext,
    query: ListPlatformObligationsQuery,
  ): Promise<{ rows: PlatformObligationRow[]; nextCursor: string | null }> {
    const where: string[] = [
      'public.app_tax_scope_organization_matches(v.organization_id)',
    ];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.organizationId) {
      where.push(`v.organization_id = ${addParam(query.organizationId)}`);
    }
    if (query.status) {
      where.push(`v.obligation_status = ${addParam(query.status)}`);
    }
    if (query.dueFrom)
      where.push(`v.due_date >= ${addParam(query.dueFrom)}::date`);
    if (query.dueTo) where.push(`v.due_date <= ${addParam(query.dueTo)}::date`);
    if (query.periodYear !== undefined) {
      const start = `${query.periodYear}-01-01`;
      const end = `${query.periodYear + 1}-01-01`;
      where.push(`v.period_start >= ${addParam(start)}::date`);
      where.push(`v.period_start < ${addParam(end)}::date`);
    }
    if (query.overdue !== undefined) {
      where.push(`v.is_overdue = ${addParam(query.overdue)}`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    const outerWhere: string[] = [];
    if (cursorClause) {
      outerWhere.push(
        cursorClause.where.replace(
          '(created_at, id)',
          '(v.period_end, v.obligation_id)',
        ),
      );
      params.push(...cursorClause.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<PlatformObligationRow>(
      ctx,
      `WITH latest AS (
         SELECT DISTINCT ON (source.obligation_id) source.*
           FROM v_obligations_overview source
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY source.obligation_id, source.declaration_case_id DESC
       )
       SELECT
              v.obligation_id AS id,
              v.organization_id AS "organizationId",
              v.obligation_code AS "obligationCode",
              v.obligation_label AS "obligationLabel",
              v.frequency,
              v.period_start::text AS "periodStart",
              v.period_end::text AS "periodEnd",
              v.due_date::text AS "dueDate",
              v.obligation_status AS status,
              v.declaration_case_id AS "declarationCaseId",
              v.declaration_reference AS "declarationReference",
              v.declaration_status AS "declarationStatus",
              v.days_until_due AS "daysUntilDue",
              v.is_overdue AS "isOverdue"
         FROM latest v
        ${outerWhere.length ? `WHERE ${outerWhere.join(' AND ')}` : ''}
        ORDER BY v.period_end DESC, v.obligation_id DESC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor:
        hasMore && last
          ? encodeCursor({ createdAt: last.periodEnd, id: last.id })
          : null,
    };
  }

  /**
   * Consulte une obligation dans la vue d'administration plateforme.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de l'obligation.
   * @param organizationId Filtre tenant facultatif issu de la query-string.
   * @returns La projection plateforme ou `null` si elle n'existe pas dans le
   * filtre demandé.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
    organizationId?: string,
  ): Promise<PlatformObligationRow | null> {
    const params: unknown[] = [id];
    const organizationFilter = organizationId
      ? `AND v.organization_id = $${params.push(organizationId)}`
      : '';
    return this.queryOne<PlatformObligationRow>(
      ctx,
      `WITH latest AS (
         SELECT DISTINCT ON (source.obligation_id) source.*
           FROM v_obligations_overview source
          WHERE source.obligation_id = $1
            AND public.app_tax_scope_organization_matches(source.organization_id)
            ${organizationFilter.replace('v.organization_id', 'source.organization_id')}
          ORDER BY source.obligation_id, source.declaration_case_id DESC
       )
       SELECT v.obligation_id AS id,
              v.organization_id AS "organizationId",
              v.obligation_code AS "obligationCode",
              v.obligation_label AS "obligationLabel",
              v.frequency,
              v.period_start::text AS "periodStart",
              v.period_end::text AS "periodEnd",
              v.due_date::text AS "dueDate",
              v.obligation_status AS status,
              v.declaration_case_id AS "declarationCaseId",
              v.declaration_reference AS "declarationReference",
              v.declaration_status AS "declarationStatus",
              v.days_until_due AS "daysUntilDue",
              v.is_overdue AS "isOverdue"
         FROM latest v`,
      params,
    );
  }

  /**
   * Sélectionne les règles publiées et régimes assignés couvrant les périodes.
   *
   * Les périodes sont des dates calculées côté use-case. La requête vérifie
   * que l'affectation et la version validée couvrent intégralement chacune
   * d'elles, et que la version est celle du pays de l'organisation.
   *
   * @param ctx Contexte RLS limité à l'organisation traitée.
   * @param organizationId UUID de l'organisation.
   * @param periods Périodes calendaires à couvrir.
   * @returns Règles candidates; le use-case applique le contrat
   * `applicability.regimeCodes` et valide `dueDateRule`.
   */
  async findGenerationCandidates(
    ctx: TenantContext,
    organizationId: string,
    periods: ObligationGenerationPeriod[],
  ): Promise<ObligationGenerationCandidate[]> {
    return this.query<ObligationGenerationCandidate>(
      ctx,
      `WITH periods AS (
         SELECT *
           FROM jsonb_to_recordset($2::jsonb) AS p(
             frequency text,
             "periodStart" date,
            "periodEnd" date
           )
       )
       SELECT p."periodStart"::text AS "periodStart",
              p."periodEnd"::text AS "periodEnd",
              t.frequency,
              t.id AS "obligationTypeId",
              t.code AS "obligationCode",
              regime.code AS "regimeCode",
              r.id AS "ruleId",
              r.applicability,
              r.due_date_rule AS "dueDateRule"
         FROM periods p
         JOIN organizations org ON org.id = $1
         JOIN organization_regime_assignments assignment
           ON assignment.valid_during @> p."periodStart"
          AND assignment.valid_during @> p."periodEnd"
         JOIN organization_authorities assignment_authority
           ON assignment_authority.id = assignment.organization_authority_id
          AND assignment_authority.organization_id = org.id
         JOIN tax_regimes regime ON regime.id = assignment.regime_id
         JOIN tax_obligation_types t
           ON t.frequency = p.frequency
          AND t.is_active
          AND (t.country_code IS NULL OR t.country_code = org.country_code)
         JOIN tax_rules r ON r.obligation_type_id = t.id
         JOIN tax_rule_sets rule_set
           ON rule_set.id = r.rule_set_id
          AND rule_set.country_code = org.country_code
          AND rule_set.status = 'validated'
          AND NOT rule_set.is_demonstration
          AND rule_set.valid_during @> p."periodStart"
          AND rule_set.valid_during @> p."periodEnd"
        WHERE org.id = $1
        ORDER BY p."periodStart", t.id, regime.code, r.id`,
      [organizationId, JSON.stringify(periods)],
    );
  }

  /**
   * Insère les obligations calculées dans une seule transaction RLS.
   *
   * L'unicité `(organization_id, obligation_type_id, period_start,
   * period_end)` constitue la garantie atomique d'idempotence entre cron
   * concurrents ou après redémarrage.
   *
   * @param ctx Contexte tenant établi pour l'organisation.
   * @param organizationId Organisation cible résolue par le use-case.
   * @param candidates Règles sélectionnées et validées par le use-case.
   * @returns Nombre d'obligations effectivement insérées et nombre de
   * doublons déjà présents.
   */
  async insertGenerated(
    ctx: TenantContext,
    organizationId: string,
    candidates: GeneratedObligationCandidate[],
  ): Promise<{ inserted: number; alreadyExisted: number }> {
    return this.withTenant(ctx, async (q) => {
      let inserted = 0;
      for (const candidate of candidates) {
        const result = await q.query<{ id: string }>(
          `INSERT INTO organization_obligations
             (organization_id, obligation_type_id, rule_id,
              period_start, period_end, due_date)
           VALUES ($1, $2, $3, $4::date, $5::date, $6::date)
           ON CONFLICT
             (organization_id, obligation_type_id, period_start, period_end)
           DO NOTHING
           RETURNING id`,
          [
            organizationId,
            candidate.obligationTypeId,
            candidate.ruleId,
            candidate.periodStart,
            candidate.periodEnd,
            candidate.dueDate,
          ],
        );
        if (result.rowCount) inserted += 1;
      }
      return {
        inserted,
        alreadyExisted: candidates.length - inserted,
      };
    });
  }

  /** Ajoute les filtres SQL communs sans interpoler de valeur métier. */
  private addFilters(
    where: string[],
    params: unknown[],
    query: ListOrganizationObligationsQuery,
  ): void {
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };
    if (query.status) where.push(`o.status = ${addParam(query.status)}`);
    if (query.dueFrom)
      where.push(`o.due_date >= ${addParam(query.dueFrom)}::date`);
    if (query.dueTo) where.push(`o.due_date <= ${addParam(query.dueTo)}::date`);
    if (query.periodYear !== undefined) {
      where.push(
        `o.period_start >= ${addParam(`${query.periodYear}-01-01`)}::date`,
      );
      where.push(
        `o.period_start < ${addParam(`${query.periodYear + 1}-01-01`)}::date`,
      );
    }
    if (query.overdue !== undefined) {
      where.push(
        `(o.status = 'open' AND o.due_date < CURRENT_DATE
          AND COALESCE(d.status::text, '') NOT IN ('submitting', 'submitted', 'accepted'))
          = ${addParam(query.overdue)}`,
      );
    }
  }

  /** Tronque une page et encode le curseur sur la dernière ligne visible. */
  private page<T extends { id: string }>(
    rows: T[],
    limit: number,
    cursor: (row: T) => { createdAt: Date | string; id: string },
  ): { rows: T[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor: hasMore && last ? encodeCursor(cursor(last)) : null,
    };
  }
}
