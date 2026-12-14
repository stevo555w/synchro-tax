/**
 * Adaptateur SQL des rattachements historiques entre organisations et
 * régimes fiscaux.
 *
 * L'accès à la table est exclusivement org-scoped et passe par le runner RLS.
 * Chaque affectation est rattachée à l'autorité principale via
 * `organization_authority_id`; son organisation est résolue par cette relation.
 * La période `daterange` est exposée en `{ from, to }` avec borne supérieure
 * exclusive; `to: null` représente l'infini supérieur. Les écritures
 * applicatives sont volontairement limitées à l'insertion : les lignes
 * existantes constituent un historique déclaré, pas un état mutable.
 *
 * L'insertion n'est admise que si le régime est actif et global ou associé
 * au pays actuellement enregistré pour l'organisation. La base réapplique
 * ces règles dans un trigger et interdit les chevauchements même en cas de
 * courses concurrentes.
 *
 * Dépend de :
 *   - `SqlRepository` et `TenantContextRunner` pour les transactions et la
 *     protection RLS de l'accès SQL ;
 *   - `common/pagination/cursor.ts` pour la pagination keyset partagée ;
 *   - `regime-assignments.dto.ts` pour les entrées validées et l'union source.
 *
 * Ressources DB touchées : `organization_regime_assignments`,
 * `organization_authorities`, `tax_regimes`, `organizations`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0011_row_level_security`,
 * `0048_tax_regime_catalog_and_assignments`.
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
  CreateOrganizationRegimeAssignmentDto,
  ListOrganizationRegimeAssignmentsQuery,
  OrganizationRegimeAssignmentSource,
} from './regime-assignments.dto';

/** Projection SQL d'une affectation et de sa référence de régime jointe. */
export interface OrganizationRegimeAssignmentsRow {
  id: string;
  organizationId: string;
  regimeId: string;
  regimeCode: string;
  regimeLabel: string;
  regimeCountryCode: string | null;
  validDuring: { from: string; to: string | null };
  source: OrganizationRegimeAssignmentSource;
  assignedBy: string | null;
  createdAt: Date;
  cursorTimestamp?: string;
}

/** Projection des colonnes et du régime associé à une affectation. */
const SELECT_COLUMNS = `
  a.id,
  oa.organization_id AS "organizationId",
  r.id AS "regimeId",
  r.code AS "regimeCode",
  r.label AS "regimeLabel",
  r.country_code AS "regimeCountryCode",
  jsonb_build_object(
    'from', lower(a.valid_during)::text,
    'to', CASE
      WHEN upper_inf(a.valid_during) THEN NULL
      ELSE upper(a.valid_during)::text
    END
  ) AS "validDuring",
  a.source::text AS source,
  a.assigned_by AS "assignedBy",
  a.created_at AS "createdAt"`;

/** Projection de liste conservant la précision complète du timestamp SQL. */
const LIST_SELECT_COLUMNS = `${SELECT_COLUMNS},
  a.created_at::text AS "cursorTimestamp"`;

/** Persistance org-scoped des affectations de régime et de leur historique. */
@Injectable()
export class OrganizationRegimeAssignmentsRepository extends SqlRepository {
  /**
   * @param runner Runner partagé appliquant utilisateur et organisations RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Charge une affectation appartenant à l'organisation demandée.
   *
   * Le filtre explicite d'organisation complète la RLS afin qu'un UUID
   * emprunté à un autre tenant se comporte toujours comme une absence.
   *
   * @param ctx Contexte tenant de l'utilisateur.
   * @param organizationId UUID dérivé par le service depuis le contexte de
   * session, après validation des gardes organisationnels.
   * @param id UUID de l'affectation.
   * @returns La projection historique ou `null` si l'affectation est absente
   * ou n'appartient pas à cette organisation.
   */
  async findById(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<OrganizationRegimeAssignmentsRow | null> {
    return this.queryOne<OrganizationRegimeAssignmentsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_regime_assignments a
         JOIN organization_authorities oa
           ON oa.id = a.organization_authority_id
         JOIN tax_regimes r ON r.id = a.regime_id
        WHERE oa.organization_id = $1
          AND a.id = $2`,
      [organizationId, id],
    );
  }

  /**
   * Liste l'historique des affectations d'une organisation.
   *
   * Une date `effectiveOn` réduit le résultat à l'affectation couvrant cette
   * date; sans cette date, toute l'histoire est retournée. Le curseur suit
   * `(created_at DESC, id DESC)`.
   *
   * @param ctx Contexte tenant de l'utilisateur.
   * @param organizationId UUID dérivé par le service depuis le contexte de
   * session.
   * @param query Filtres et pagination validés.
   * @returns Une page et le curseur opaque de continuation éventuel.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListOrganizationRegimeAssignmentsQuery,
  ): Promise<{
    rows: OrganizationRegimeAssignmentsRow[];
    nextCursor: string | null;
  }> {
    const where = ['oa.organization_id = $1'];
    const params: unknown[] = [organizationId];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.effectiveOn) {
      where.push(`a.valid_during @> ${addParam(query.effectiveOn)}::date`);
    }
    if (query.q) {
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const pattern = addParam(`%${escaped}%`);
      where.push(
        `(r.code ILIKE ${pattern} ESCAPE '\\' OR r.label ILIKE ${pattern} ESCAPE '\\')`,
      );
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where.replace('(created_at, id)', '(a.created_at, a.id)'),
      );
      params.push(...cursorClause.params);
    }

    params.push(query.limit + 1);
    const rows = await this.query<OrganizationRegimeAssignmentsRow>(
      ctx,
      `SELECT ${LIST_SELECT_COLUMNS}
         FROM organization_regime_assignments a
         JOIN organization_authorities oa
           ON oa.id = a.organization_authority_id
         JOIN tax_regimes r ON r.id = a.regime_id
        WHERE ${where.join(' AND ')}
        ORDER BY a.created_at DESC, a.id DESC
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
          ? encodeCursor({
              createdAt: last.cursorTimestamp ?? last.createdAt,
              id: last.id,
            })
          : null,
    };
  }

  /**
   * Enregistre une déclaration de rattachement à un régime.
   *
   * `source` est fixé à `declared_by_user`; l'identité de l'acteur et de
   * l'organisation provient du contexte autorisé, jamais du client. L'INSERT
   * conditionnel empêche une entrée absente, inactive ou d'un autre pays
   * d'être rattachée. La base vérifie encore les règles pays/activation et
   * l'absence de chevauchement.
   *
   * @param ctx Contexte tenant, incluant l'utilisateur connecté.
   * @param organizationId UUID du tenant courant.
   * @param userId UUID de l'utilisateur connecté.
   * @param input UUID du régime et bornes de la période validées.
   * @returns L'affectation créée avec la référence jointe; `null` si le
   * régime n'est pas actif/applicable au pays ou si l'organisation n'a pas
   * d'autorité principale.
   * @throws Erreur PostgreSQL SQLSTATE 23P01 si la contrainte d'exclusion
   * détecte une période qui chevauche celle-ci, y compris en cas de course.
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    input: CreateOrganizationRegimeAssignmentDto,
  ): Promise<OrganizationRegimeAssignmentsRow | null> {
    const range = `[${input.validDuring.from},${input.validDuring.to ?? ''})`;
    return this.queryOne<OrganizationRegimeAssignmentsRow>(
      ctx,
      `WITH inserted AS (
         INSERT INTO organization_regime_assignments
           (organization_authority_id, regime_id, valid_during, source, assigned_by)
         SELECT oa.id, r.id, $3::daterange, 'declared_by_user', $4
           FROM tax_regimes r
           JOIN organizations o ON o.id = $1
           JOIN organization_authorities oa
             ON oa.organization_id = o.id
            AND oa.is_primary
            AND oa.status = 'active'
          WHERE r.id = $2
            AND r.is_active = true
            AND (r.country_code IS NULL OR r.country_code = o.country_code)
         RETURNING *
       )
       SELECT ${SELECT_COLUMNS}
         FROM inserted a
         JOIN organization_authorities oa
           ON oa.id = a.organization_authority_id
         JOIN tax_regimes r ON r.id = a.regime_id`,
      [organizationId, input.regimeId, range, userId],
    );
  }
}
