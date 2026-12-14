/**
 * Adaptateur SQL de `organization_authorities`.
 *
 * Les lectures projettent ensemble l'administration, le centre éventuel,
 * les identifiants et l'historique des régimes. Les créations utilisent la
 * même transaction pour le rattachement et ses enfants; les suppressions
 * sont des changements d'état afin de préserver ces références historiques.
 * Les lectures plateforme gardent la RLS active et reposent sur les
 * policies explicites de lecture `platform.manage_users`.
 */
import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreateOrganizationAuthorityDto,
  OrganizationAuthorityIdentifierSummary,
  OrganizationAuthorityReference,
  OrganizationAuthorityRegimeAssignmentSummary,
  OrganizationAuthorityResponse,
  OrganizationAuthorityStatus,
  UpdateOrganizationAuthorityDto,
} from './authorities.dto';
import { insertOrganizationAuthority } from './authorities.persistence';
import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';

/** Projection SQL complète d'un rattachement et de ses références. */
export interface OrganizationAuthorityRow extends Omit<
  OrganizationAuthorityResponse,
  'createdAt' | 'updatedAt' | 'registeredAt'
> {
  createdAt: Date;
  updatedAt: Date;
  registeredAt: string | null;
  authority: OrganizationAuthorityReference;
  identifiers: OrganizationAuthorityIdentifierSummary[];
  regimeAssignments: OrganizationAuthorityRegimeAssignmentSummary[];
  status: OrganizationAuthorityStatus;
}

/** Erreur métier lorsqu'une transition laisse un rattachement non actif principal. */
export class OrganizationAuthorityStateError extends Error {}

/**
 * Colonnes explicitement projetées; les collections imbriquées sont limitées
 * au rattachement demandé et ne divulguent pas d'autres organisations.
 */
const SELECT_COLUMNS = `
  oa.id,
  oa.organization_id AS "organizationId",
  jsonb_build_object(
    'id', authority.id,
    'code', authority.code,
    'name', authority.name,
    'countryCode', authority.country_code,
    'kind', authority.kind,
    'logoUrl', authority.logo_url
  ) AS authority,
  CASE
    WHEN centre.id IS NULL THEN NULL
    ELSE jsonb_build_object(
      'id', centre.id,
      'code', centre.code,
      'name', centre.name,
      'city', centre.city
    )
  END AS centre,
  oa.is_primary AS "isPrimary",
  oa.status,
  oa.registered_at AS "registeredAt",
  oa.created_at AS "createdAt",
  oa.updated_at AS "updatedAt",
  COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', identifier.id,
        'schemeCode', identifier.scheme_code,
        'value', identifier.value,
        'verificationResult', identifier.verification_result::text,
        'verificationSource', identifier.verification_source::text,
        'verifiedAt', identifier.verified_at,
        'isPrimary', identifier.is_primary,
        'active', identifier.active,
        'createdAt', identifier.created_at
      )
      ORDER BY identifier.created_at, identifier.id
    )
      FROM organization_identifiers identifier
     WHERE identifier.organization_authority_id = oa.id
  ), '[]'::jsonb) AS identifiers,
  COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', assignment.id,
        'regime', jsonb_build_object(
          'id', regime.id,
          'code', regime.code,
          'label', regime.label,
          'countryCode', regime.country_code
        ),
        'validDuring', jsonb_build_object(
          'from', lower(assignment.valid_during)::text,
          'to', CASE
            WHEN upper_inf(assignment.valid_during) THEN NULL
            ELSE upper(assignment.valid_during)::text
          END
        ),
        'source', assignment.source::text,
        'assignedBy', assignment.assigned_by,
        'createdAt', assignment.created_at
      )
      ORDER BY lower(assignment.valid_during) DESC, assignment.id DESC
    )
      FROM organization_regime_assignments assignment
      JOIN tax_regimes regime ON regime.id = assignment.regime_id
     WHERE assignment.organization_authority_id = oa.id
  ), '[]'::jsonb) AS "regimeAssignments"`;

/** Requêtes org-scoped et lectures plateforme de rattachements administratifs. */
@Injectable()
export class OrganizationAuthoritiesRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel qui pose les variables RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Retourne tous les rattachements, y compris les historiques, du tenant.
   *
   * @param ctx Contexte d'accès de l'organisation.
   * @param organizationId UUID vérifié par le guard organisationnel.
   * @returns Liste stable, administration principale en premier.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
  ): Promise<OrganizationAuthorityRow[]> {
    return this.query<OrganizationAuthorityRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_authorities oa
         JOIN tax_authorities authority ON authority.id = oa.authority_id
         LEFT JOIN tax_centres centre
           ON centre.id = oa.centre_id
          AND centre.authority_id = oa.authority_id
        WHERE oa.organization_id = $1
        ORDER BY oa.is_primary DESC, oa.created_at, oa.id`,
      [organizationId],
    );
  }

  /**
   * Liste une page filtrée de rattachements avec pagination keyset standard.
   *
   * @param ctx Contexte tenant ou plateforme établi par les guards.
   * @param organizationId Organisation dont les rattachements sont lus.
   * @param query Recherche, filtres et limite validés.
   * @returns Rows enrichies et curseur opaque de la page suivante.
   */
  async listPaginated(
    ctx: TenantContext,
    organizationId: string,
    query: import('./authorities.dto').ListOrganizationAuthoritiesQuery,
  ): Promise<{ rows: OrganizationAuthorityRow[]; nextCursor: string | null }> {
    const where: string[] = ['oa.organization_id = $1'];
    const params: unknown[] = [organizationId];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(
        `oa.status = ${addParam(query.status)}::organization_authority_status`,
      );
    }
    if (query.kind) {
      where.push(
        `authority.kind = ${addParam(query.kind)}::tax_authority_kind`,
      );
    }
    if (query.isPrimary) {
      where.push(`oa.is_primary = ${addParam(query.isPrimary === 'true')}`);
    }
    if (query.q) {
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const searchParam = addParam(`%${escaped}%`);
      where.push(`(
        authority.name ILIKE ${searchParam} ESCAPE '\\'
        OR authority.code ILIKE ${searchParam} ESCAPE '\\'
        OR COALESCE(centre.name, '') ILIKE ${searchParam} ESCAPE '\\'
        OR COALESCE(centre.code, '') ILIKE ${searchParam} ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM organization_identifiers identifier
          WHERE identifier.organization_authority_id = oa.id
            AND (identifier.scheme_code ILIKE ${searchParam} ESCAPE '\\'
              OR identifier.value ILIKE ${searchParam} ESCAPE '\\')
        )
        OR EXISTS (
          SELECT 1 FROM organization_regime_assignments assignment
          JOIN tax_regimes regime ON regime.id = assignment.regime_id
          WHERE assignment.organization_authority_id = oa.id
            AND (regime.code ILIKE ${searchParam} ESCAPE '\\'
              OR regime.label ILIKE ${searchParam} ESCAPE '\\')
        )
      )`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);
    const rows = await this.query<OrganizationAuthorityRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_authorities oa
         JOIN tax_authorities authority ON authority.id = oa.authority_id
         LEFT JOIN tax_centres centre
           ON centre.id = oa.centre_id
          AND centre.authority_id = oa.authority_id
        WHERE ${where.join(' AND ')}
        ORDER BY oa.created_at DESC, oa.id DESC
        LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);
    return {
      rows: page,
      nextCursor:
        hasMore && last
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /**
   * Charge un rattachement uniquement s'il appartient au tenant demandé.
   *
   * @param ctx Contexte d'accès de l'organisation.
   * @param organizationId UUID vérifié par le guard organisationnel.
   * @param id UUID de la ligne `organization_authorities`.
   * @returns Projection complète ou null si absente/hors tenant.
   */
  async findById(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<OrganizationAuthorityRow | null> {
    return this.queryOne<OrganizationAuthorityRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organization_authorities oa
         JOIN tax_authorities authority ON authority.id = oa.authority_id
         LEFT JOIN tax_centres centre
           ON centre.id = oa.centre_id
          AND centre.authority_id = oa.authority_id
        WHERE oa.organization_id = $1
          AND oa.id = $2`,
      [organizationId, id],
    );
  }

  /**
   * Crée le rattachement et ses enfants dans une seule transaction RLS.
   *
   * @param ctx Contexte d'accès de l'organisation.
   * @param organizationId UUID vérifié par le guard organisationnel.
   * @param userId Déclarant des régimes, issu de la session.
   * @param input Administration, centre, identifiants et régimes validés.
   * @returns La fiche créée avec les identifiants et régimes associés.
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    userId: string,
    input: CreateOrganizationAuthorityDto,
  ): Promise<OrganizationAuthorityRow> {
    return this.withTenant(ctx, async (query) => {
      const id = await insertOrganizationAuthority(
        query,
        organizationId,
        userId,
        input,
      );
      const { rows } = await query.query<OrganizationAuthorityRow>(
        `SELECT ${SELECT_COLUMNS}
           FROM organization_authorities oa
           JOIN tax_authorities authority ON authority.id = oa.authority_id
           LEFT JOIN tax_centres centre
             ON centre.id = oa.centre_id
            AND centre.authority_id = oa.authority_id
          WHERE oa.organization_id = $1
            AND oa.id = $2`,
        [organizationId, id],
      );
      const row = rows[0];
      if (!row) {
        throw new Error(
          'organization_authorities: rattachement créé puis introuvable dans sa transaction',
        );
      }
      return row;
    });
  }

  /**
   * Met à jour les champs mutables et conserve les données historiques.
   *
   * Un rattachement suspendu ou radié ne peut pas rester principal.
   *
   * @param ctx Contexte d'accès de l'organisation.
   * @param organizationId UUID vérifié par le guard organisationnel.
   * @param id UUID du rattachement à modifier.
   * @param input Patch validé; authorityId demeure immuable.
   * @returns Projection mise à jour ou null si absente/hors tenant.
   */
  async update(
    ctx: TenantContext,
    organizationId: string,
    id: string,
    input: UpdateOrganizationAuthorityDto,
  ): Promise<OrganizationAuthorityRow | null> {
    return this.withTenant(ctx, async (query) => {
      await query.query(
        `SELECT id
           FROM organizations
          WHERE id = $1
          FOR UPDATE`,
        [organizationId],
      );
      const current = await query.query<{
        status: OrganizationAuthorityStatus;
      }>(
        `SELECT status
           FROM organization_authorities
          WHERE organization_id = $1
            AND id = $2
          FOR UPDATE`,
        [organizationId, id],
      );
      const currentRow = current.rows[0];
      if (!currentRow) return null;

      const nextStatus = input.status ?? currentRow.status;
      if (input.isPrimary === true && nextStatus !== 'active') {
        throw new OrganizationAuthorityStateError(
          'organization_authorities: un rattachement non actif ne peut pas être principal',
        );
      }

      if (input.isPrimary === true) {
        await query.query(
          `UPDATE organization_authorities
              SET is_primary = false
            WHERE organization_id = $1
              AND id <> $2
              AND is_primary = true`,
          [organizationId, id],
        );
      }

      const assignments: string[] = [];
      const params: unknown[] = [organizationId, id];
      const set = (column: string, value: unknown): void => {
        params.push(value);
        assignments.push(`${column} = $${params.length}`);
      };

      if (input.centreId !== undefined) set('centre_id', input.centreId);
      if (input.status !== undefined) set('status', input.status);
      if (input.registeredAt !== undefined) {
        set('registered_at', input.registeredAt);
      }
      if (input.isPrimary !== undefined) {
        set('is_primary', input.isPrimary);
      } else if (input.status && input.status !== 'active') {
        set('is_primary', false);
      }

      const update = await query.query<{ id: string }>(
        `UPDATE organization_authorities
            SET ${assignments.join(', ')}
          WHERE organization_id = $1
            AND id = $2
        RETURNING id`,
        params,
      );
      if (!update.rows[0]) return null;

      const { rows } = await query.query<OrganizationAuthorityRow>(
        `SELECT ${SELECT_COLUMNS}
           FROM organization_authorities oa
           JOIN tax_authorities authority ON authority.id = oa.authority_id
           LEFT JOIN tax_centres centre
             ON centre.id = oa.centre_id
            AND centre.authority_id = oa.authority_id
          WHERE oa.organization_id = $1
            AND oa.id = $2`,
        [organizationId, id],
      );
      return rows[0] ?? null;
    });
  }
}
