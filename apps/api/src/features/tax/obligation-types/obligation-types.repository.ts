/**
 * Dépôt SQL du catalogue global `tax_obligation_types`.
 *
 * Ce dépôt est l'unique point d'accès API à cette table. Il exécute des
 * requêtes paramétrées via `SqlRepository`, projette en une lecture le résumé
 * de l'administration associée et s'appuie sur la RLS comme défense en
 * profondeur de l'autorisation plateforme.
 *
 * Les lectures organisationnelles déduisent le pays en SQL depuis
 * l'organisation vérifiée par le garde. Elles incluent les types globaux et
 * les types nationaux actifs correspondants; le client ne fournit jamais le
 * pays d'application.
 *
 * Dépend de :
 *   - `SqlRepository` pour les requêtes paramétrées sous RLS ;
 *   - `common/pagination/cursor.ts` pour la pagination keyset ;
 *   - `obligation-types.dto.ts` pour les entrées de création, mise à jour et
 *     recherche ;
 *   - `reference/tax-authorities/tax-authorities.dto.ts` pour le type
 *     d'administration joint.
 *
 * Ressources DB touchées : `tax_obligation_types`, `tax_authorities`,
 * `organizations`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0013_cemac_multicountry`,
 * `0047_tax_obligation_type_catalog`, `0049_update_obligations_type`.
 */
import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { TaxAuthorityKind } from '../../reference/tax-authorities/tax-authorities.dto';
import type {
  CreateTaxObligationTypeDto,
  ListOrganizationTaxObligationTypesQuery,
  ListTaxObligationTypesQuery,
  UpdateTaxObligationTypeDto,
} from './obligation-types.dto';
import type { TaxObligationFrequency } from './obligation-types.dto';

/**
 * Projection SQL du type d'obligation avant conversion en DTO HTTP.
 *
 * Les propriétés `authority*` sont alimentées par la jointure vers
 * `tax_authorities`; elles sont nulles lorsqu'aucune administration n'est
 * rattachée. Les horodatages restent des `Date` jusqu'au mapping du service.
 */
export interface TaxObligationTypesRow {
  id: string;
  code: string;
  label: string;
  description: string | null;
  frequency: TaxObligationFrequency;
  countryCode: string | null;
  authorityId: string | null;
  authorityCode: string | null;
  authorityName: string | null;
  authorityKind: TaxAuthorityKind | null;
  authorityCountryCode: string | null;
  authorityLogoUrl: string | null;
  authorityWebsiteUrl: string | null;
  logoUrl: string | null;
  sourceReference: string | null;
  sourceUrl: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  cursorTimestamp?: string;
}

/**
 * Projection SQL commune aux lectures plateforme et organisationnelles.
 *
 * Les alias camelCase sont maintenus en cohérence avec
 * `TaxObligationTypesRow` et le mapping `TaxObligationTypesService`.
 */
const SELECT_COLUMNS = `
  t.id,
  t.code,
  t.label,
  t.description,
  t.frequency,
  t.country_code AS "countryCode",
  t.authority_id AS "authorityId",
  a.code AS "authorityCode",
  a.name AS "authorityName",
  a.kind AS "authorityKind",
  a.country_code AS "authorityCountryCode",
  a.logo_url AS "authorityLogoUrl",
  a.website_url AS "authorityWebsiteUrl",
  t.logo_url AS "logoUrl",
  t.source_reference AS "sourceReference",
  t.source_url AS "sourceUrl",
  t.is_active AS "isActive",
  t.created_at AS "createdAt",
  t.updated_at AS "updatedAt"`;

/** Projection de liste qui conserve la précision PostgreSQL du curseur. */
const LIST_SELECT_COLUMNS = `${SELECT_COLUMNS},
  t.created_at::text AS "cursorTimestamp"`;

/**
 * Persistance du catalogue et lectures adaptées au pays de l'organisation.
 *
 * Les mutations du catalogue sont globales et protégées par le contrôle de
 * permission plateforme dans le contrôleur ainsi que par la politique RLS.
 */
@Injectable()
export class TaxObligationTypesRepository extends SqlRepository {
  /**
   * @param runner Runner transactionnel partagé qui applique les paramètres
   * d'utilisateur et d'organisation requis par les politiques RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Charge une entrée du catalogue par son UUID immuable.
   *
   * @param ctx Contexte authentifié utilisé pour l'exécution SQL sous RLS.
   * @param id UUID fourni par un paramètre de route validé.
   * @returns La projection de l'entrée, ou `null` si elle n'existe pas.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<TaxObligationTypesRow | null> {
    return this.queryOne<TaxObligationTypesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_obligation_types t
         LEFT JOIN tax_authorities a ON a.id = t.authority_id
        WHERE t.id = $1`,
      [id],
    );
  }

  /**
   * Liste le catalogue plateforme avec pagination keyset et filtres
   * facultatifs de pays, fréquence, état actif et recherche textuelle.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres et paramètres de page préalablement validés par Zod.
   * @returns Les lignes de la page et un curseur opaque si une page suivante
   * existe.
   */
  async list(
    ctx: TenantContext,
    query: ListTaxObligationTypesQuery,
  ): Promise<{ rows: TaxObligationTypesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.countryCode) {
      where.push(`t.country_code = ${addParam(query.countryCode)}`);
    }
    if (query.frequency) {
      where.push(`t.frequency = ${addParam(query.frequency)}`);
    }
    if (query.isActive !== undefined) {
      where.push(`t.is_active = ${addParam(query.isActive)}`);
    }
    if (query.q) {
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const search = addParam(`%${escaped}%`);
      where.push(`(t.code ILIKE ${search} OR t.label ILIKE ${search})`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where.replace('(created_at, id)', '(t.created_at, t.id)'),
      );
      params.push(...cursorClause.params);
    }

    const limit = addParam(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<TaxObligationTypesRow>(
      ctx,
      `SELECT ${LIST_SELECT_COLUMNS}
         FROM tax_obligation_types t
         LEFT JOIN tax_authorities a ON a.id = t.authority_id
         ${whereSql}
        ORDER BY t.created_at DESC, t.id DESC
        LIMIT ${limit}`,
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
   * Liste les types actifs applicables au pays de l'organisation.
   *
   * Le pays est résolu en SQL depuis l'organisation indiquée par le service à
   * partir du contexte de session; il n'est jamais fourni par le client. Les
   * types globaux (`country_code IS NULL`) restent disponibles, quel que soit
   * le pays.
   *
   * @param ctx Contexte authentifié de l'utilisateur et de l'organisation.
   * @param organizationId UUID extrait du contexte authentifié et validé par
   * le service après exécution des gardes.
   * @param query Recherche et pagination organisationnelles validées.
   * @returns Les types actifs applicables et le curseur de continuation
   * éventuel.
   */
  async listForOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListOrganizationTaxObligationTypesQuery,
  ): Promise<{ rows: TaxObligationTypesRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId];
    const where = [
      't.is_active = true',
      `(t.country_code IS NULL OR t.country_code = (
        SELECT o.country_code FROM organizations o WHERE o.id = $1
      ))`,
    ];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.frequency) {
      where.push(`t.frequency = ${addParam(query.frequency)}`);
    }
    if (query.q) {
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const search = addParam(`%${escaped}%`);
      where.push(`(t.code ILIKE ${search} OR t.label ILIKE ${search})`);
    }
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where.replace('(created_at, id)', '(t.created_at, t.id)'),
      );
      params.push(...cursorClause.params);
    }
    params.push(query.limit + 1);

    const rows = await this.query<TaxObligationTypesRow>(
      ctx,
      `SELECT ${LIST_SELECT_COLUMNS}
         FROM tax_obligation_types t
         LEFT JOIN tax_authorities a ON a.id = t.authority_id
        WHERE ${where.join(' AND ')}
        ORDER BY t.created_at DESC, t.id DESC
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
   * Charge un type actif uniquement s'il est global ou applicable au pays
   * de l'organisation protégée par les gardes.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param organizationId UUID extrait du contexte authentifié et validé par
   * le service après exécution des gardes.
   * @param id UUID du type d'obligation recherché.
   * @returns La ligne applicable, ou `null` si elle est absente, inactive ou
   * réservée à un autre pays.
   */
  async findByIdForOrganization(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<TaxObligationTypesRow | null> {
    return this.queryOne<TaxObligationTypesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_obligation_types t
         LEFT JOIN tax_authorities a ON a.id = t.authority_id
        WHERE t.id = $1
          AND t.is_active = true
          AND (t.country_code IS NULL OR t.country_code = (
            SELECT o.country_code FROM organizations o WHERE o.id = $2
          ))`,
      [id, organizationId],
    );
  }

  /**
   * Insère une entrée du catalogue validée pour la gestion plateforme.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Champs de création validés par le schéma runtime.
   * @returns La ligne créée avec les informations de son administration
   * associée, le cas échéant.
   * @throws Error si PostgreSQL ne retourne pas l'identifiant inséré ou si
   * une lecture de la ligne créée échoue de façon inattendue.
   */
  async create(
    ctx: TenantContext,
    input: CreateTaxObligationTypeDto,
  ): Promise<TaxObligationTypesRow> {
    const inserted = await this.queryOne<{ id: string }>(
      ctx,
      `INSERT INTO tax_obligation_types (
         code, label, description, frequency, country_code, authority_id,
         logo_url, source_reference, source_url, is_active
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        input.code,
        input.label,
        input.description ?? null,
        input.frequency,
        input.countryCode ?? null,
        input.authorityId ?? null,
        input.logoUrl ?? null,
        input.sourceReference ?? null,
        input.sourceUrl ?? null,
        input.isActive,
      ],
    );
    if (!inserted)
      throw new Error('tax_obligation_types: INSERT sans RETURNING');
    const row = await this.findById(ctx, inserted.id);
    if (!row) throw new Error('tax_obligation_types: ligne créée introuvable');
    return row;
  }

  /**
   * Applique une mise à jour partielle sans autoriser la modification du code
   * métier immuable.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du type à modifier.
   * @param dto Champs modifiables préalablement validés par Zod.
   * @returns La ligne mise à jour, ou `null` si l'UUID est inconnu.
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateTaxObligationTypeDto,
  ): Promise<TaxObligationTypesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };

    if (dto.label !== undefined) set('label', dto.label);
    if (dto.description !== undefined) set('description', dto.description);
    if (dto.frequency !== undefined) set('frequency', dto.frequency);
    if (dto.countryCode !== undefined) set('country_code', dto.countryCode);
    if (dto.authorityId !== undefined) set('authority_id', dto.authorityId);
    if (dto.logoUrl !== undefined) set('logo_url', dto.logoUrl);
    if (dto.sourceReference !== undefined) {
      set('source_reference', dto.sourceReference);
    }
    if (dto.sourceUrl !== undefined) set('source_url', dto.sourceUrl);
    if (dto.isActive !== undefined) set('is_active', dto.isActive);

    if (sets.length === 0) return this.findById(ctx, id);

    params.push(id);
    const updated = await this.queryOne<{ id: string }>(
      ctx,
      `UPDATE tax_obligation_types
          SET ${sets.join(', ')}, updated_at = now()
        WHERE id = $${params.length}
       RETURNING id`,
      params,
    );
    return updated ? this.findById(ctx, updated.id) : null;
  }

  /**
   * Supprime définitivement une entrée qui n'est plus référencée.
   *
   * Les clés étrangères PostgreSQL empêchent la suppression des types encore
   * utilisés par les jeux de règles ou des obligations historiques. Dans ce
   * cas, la désactivation via `isActive: false` préserve les références.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du type à supprimer.
   * @returns `true` si une ligne a été supprimée, `false` si elle était
   * absente.
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const deleted = await this.queryOne<{ id: string }>(
      ctx,
      'DELETE FROM tax_obligation_types WHERE id = $1 RETURNING id',
      [id],
    );
    return deleted !== null;
  }
}
