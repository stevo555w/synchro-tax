/**
 * Adaptateur SQL du catalogue global `tax_regimes` et des lectures filtrées
 * par pays pour les organisations.
 *
 * Toutes les requêtes sont paramétrées et exécutées par `SqlRepository`
 * sous le contexte RLS de la requête. Le catalogue est global; aucune
 * opération ne reçoit un identifiant d’organisation pour ses mutations.
 * La portée pays d’une lecture organisationnelle est déterminée par une
 * jointure vers `organizations`, jamais par un filtre pays choisi par le
 * client.
 *
 * Dépend de :
 *   - `SqlRepository` pour les requêtes PostgreSQL paramétrées sous RLS ;
 *   - `common/pagination/cursor.ts` pour la pagination keyset partagée ;
 *   - `regimes.dto.ts` pour les filtres et commandes validés.
 *
 * Ressources DB touchées : `tax_regimes`, `organizations`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0011_row_level_security`,
 * `0013_cemac_multicountry`, `0048_tax_regime_catalog_and_assignments`.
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
  CreateTaxRegimeDto,
  ListOrganizationTaxRegimesQuery,
  ListTaxRegimeOptionsQuery,
  ListTaxRegimesQuery,
  TaxRegimeAuthorityKind,
  UpdateTaxRegimeDto,
} from './regimes.dto';

/** Projection stable d'une ligne `tax_regimes` utilisée par les services. */
export interface TaxRegimesRow {
  id: string;
  code: string;
  label: string;
  description: string | null;
  countryCode: string | null;
  authorityKind: TaxRegimeAuthorityKind;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  cursorTimestamp?: string;
}

/** Colonnes sélectionnées et aliasés en camelCase pour les DTOs internes. */
const SELECT_COLUMNS = `
  id,
  code,
  label,
  description,
  country_code AS "countryCode",
  authority_kind AS "authorityKind",
  is_active AS "isActive",
  created_at AS "createdAt",
  updated_at AS "updatedAt"`;

/** Persistance du catalogue fiscal et de ses lectures par organisation. */
@Injectable()
export class TaxRegimesRepository extends SqlRepository {
  /**
   * @param runner Runner partagé, qui applique le contexte utilisateur/RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche un régime par UUID dans le catalogue administrateur.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID validé par le contrôleur.
   * @returns La projection de la ligne ou `null` si elle n'existe pas.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<TaxRegimesRow | null> {
    return this.queryOne<TaxRegimesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_regimes
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Retourne un régime actif applicable au pays de l'organisation.
   *
   * Les régimes globaux sont disponibles dans tous les pays. Un régime
   * national est visible uniquement lorsque son `country_code` correspond
   * au pays persisté de l'organisation. Une entrée non applicable ou
   * inactive est indistinguable d'une entrée absente pour l'appelant.
   *
   * @param ctx Contexte RLS de l'organisation.
   * @param organizationId UUID dérivé par le service depuis le contexte de
   * session après validation des gardes organisationnels.
   * @param id UUID du régime demandé.
   * @returns Le régime applicable ou `null`.
   */
  async findByIdForOrganization(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<TaxRegimesRow | null> {
    return this.queryOne<TaxRegimesRow>(
      ctx,
      `SELECT r.id,
              r.code,
              r.label,
              r.description,
              r.country_code AS "countryCode",
              r.authority_kind AS "authorityKind",
              r.is_active AS "isActive",
              r.created_at AS "createdAt",
              r.updated_at AS "updatedAt"
         FROM tax_regimes r
         JOIN organizations o ON o.id = $1
        WHERE r.id = $2
          AND r.is_active = true
          AND (r.country_code IS NULL OR r.country_code = o.country_code)`,
      [organizationId, id],
    );
  }

  /**
   * Liste et filtre les régimes du catalogue plateforme.
   *
   * Le tri et le curseur utilisent exclusivement la clé
   * `(created_at DESC, id DESC)`. La lecture inclut volontairement les
   * entrées inactives afin que les opérateurs puissent les auditer.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres et limites validés par Zod.
   * @returns Les lignes de la page et son curseur opaque éventuel.
   */
  async list(
    ctx: TenantContext,
    query: ListTaxRegimesQuery,
  ): Promise<{ rows: TaxRegimesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.countryCode) {
      where.push(`country_code = ${addParam(query.countryCode)}`);
    } else if (query.isGlobal === true) {
      where.push('country_code IS NULL');
    } else if (query.isGlobal === false) {
      where.push('country_code IS NOT NULL');
    }
    if (query.authorityKind) {
      where.push(`authority_kind = ${addParam(query.authorityKind)}`);
    }
    if (query.isActive !== undefined) {
      where.push(`is_active = ${addParam(query.isActive)}`);
    }
    if (query.q) {
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const pattern = addParam(`%${escaped}%`);
      where.push(
        `(code ILIKE ${pattern} ESCAPE '\\' OR label ILIKE ${pattern} ESCAPE '\\' OR description ILIKE ${pattern} ESCAPE '\\')`,
      );
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    params.push(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<TaxRegimesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              created_at::text AS "cursorTimestamp"
         FROM tax_regimes
         ${whereSql}
        ORDER BY created_at DESC, id DESC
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
   * Liste les régimes actifs compatibles avec un pays et un type d'administration.
   *
   * Contrairement à la lecture organisationnelle, cette route sert au
   * formulaire de création avant qu'un tenant existe; le pays et le type
   * proviennent des sélections de référence, puis sont appliqués strictement
   * ici avant de renvoyer les options actives.
   *
   * @param ctx Contexte authentifié de la session.
   * @param query Pays, type d'administration, recherche et pagination.
   * @returns Une page incluant les régimes globaux et ceux du pays.
   */
  async listOptions(
    ctx: TenantContext,
    query: ListTaxRegimeOptionsQuery,
  ): Promise<{ rows: TaxRegimesRow[]; nextCursor: string | null }> {
    const params: unknown[] = [query.countryCode];
    const where = [
      'r.is_active = true',
      '(r.country_code IS NULL OR r.country_code = $1)',
    ];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.authorityKind) {
      where.push(`r.authority_kind = ${addParam(query.authorityKind)}`);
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
        cursorClause.where.replace('(created_at, id)', '(r.created_at, r.id)'),
      );
      params.push(...cursorClause.params);
    }

    params.push(query.limit + 1);
    const rows = await this.query<TaxRegimesRow>(
      ctx,
      `SELECT r.id,
                r.code,
                r.label,
                r.description,
                r.country_code AS "countryCode",
                r.authority_kind AS "authorityKind",
                r.is_active AS "isActive",
                r.created_at AS "createdAt",
                r.updated_at AS "updatedAt",
                r.created_at::text AS "cursorTimestamp"
           FROM tax_regimes r
          WHERE ${where.join(' AND ')}
          ORDER BY r.created_at DESC, r.id DESC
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
   * Liste les régimes actifs partagés ou associés au pays de l'organisation.
   *
   * @param ctx Contexte RLS de l'organisation courante.
   * @param organizationId UUID dérivé par le service du contexte de session,
   * après validation de l'organisation active par les gardes.
   * @param query Recherche textuelle et pagination keyset.
   * @returns Une page des seuls régimes que l'organisation peut sélectionner.
   */
  async listForOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListOrganizationTaxRegimesQuery,
  ): Promise<{ rows: TaxRegimesRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId];
    const where = [
      'r.is_active = true',
      '(r.country_code IS NULL OR r.country_code = o.country_code)',
    ];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.authorityKind) {
      where.push(`r.authority_kind = ${addParam(query.authorityKind)}`);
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
        cursorClause.where.replace('(created_at, id)', '(r.created_at, r.id)'),
      );
      params.push(...cursorClause.params);
    }

    params.push(query.limit + 1);
    const rows = await this.query<TaxRegimesRow>(
      ctx,
      `SELECT r.id,
              r.code,
              r.label,
              r.description,
              r.country_code AS "countryCode",
              r.authority_kind AS "authorityKind",
              r.is_active AS "isActive",
              r.created_at AS "createdAt",
              r.updated_at AS "updatedAt",
              r.created_at::text AS "cursorTimestamp"
         FROM tax_regimes r
         JOIN organizations o ON o.id = $1
        WHERE ${where.join(' AND ')}
        ORDER BY r.created_at DESC, r.id DESC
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
   * Crée une entrée de catalogue globale, éventuellement pays-spécifique.
   *
   * @param ctx Contexte RLS de l'opérateur plateforme.
   * @param input Champs d'entrée validés.
   * @returns Ligne persistée avec ses dates de création et de mise à jour.
   * @throws Une erreur SQLSTATE 23505 si le code existe déjà.
   */
  async create(
    ctx: TenantContext,
    input: CreateTaxRegimeDto,
  ): Promise<TaxRegimesRow> {
    const row = await this.queryOne<TaxRegimesRow>(
      ctx,
      `INSERT INTO tax_regimes
         (code, label, description, country_code, authority_kind, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.code,
        input.label,
        input.description ?? null,
        input.countryCode ?? null,
        input.authorityKind,
        input.isActive,
      ],
    );
    if (!row) throw new Error('tax_regimes: INSERT sans RETURNING');
    return row;
  }

  /**
   * Modifie les métadonnées variables d'un régime.
   *
   * Le code métier et la portée géographique sont exclus du PATCH et ne sont
   * jamais modifiés. Le trigger DB maintient `updated_at`.
   *
   * @param ctx Contexte RLS de l'opérateur plateforme.
   * @param id UUID de l'entrée à modifier.
   * @param input Champs modifiables validés.
   * @returns La ligne actualisée, ou `null` si l'identifiant est absent.
   */
  async update(
    ctx: TenantContext,
    id: string,
    input: UpdateTaxRegimeDto,
  ): Promise<TaxRegimesRow | null> {
    const assignments: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (input.label !== undefined) {
      assignments.push(`label = ${addParam(input.label)}`);
    }
    if (input.description !== undefined) {
      assignments.push(`description = ${addParam(input.description)}`);
    }
    if (input.isActive !== undefined) {
      assignments.push(`is_active = ${addParam(input.isActive)}`);
    }

    const idParam = addParam(id);
    return this.queryOne<TaxRegimesRow>(
      ctx,
      `UPDATE tax_regimes
          SET ${assignments.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }
}
