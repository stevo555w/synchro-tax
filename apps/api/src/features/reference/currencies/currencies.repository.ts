/**
 * Rôle : Dépôt SQL de la table `currencies` (feature reference). Seul
 * point d'accès à la table depuis l'API. Toutes les requêtes passent
 * par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table globale** — pas d'`organization_id`. La RLS de
 *    `currencies` autorise :
 *      - SELECT à tout utilisateur authentifié (référentiel public)
 *      - INSERT/UPDATE/DELETE **uniquement aux admins plateforme**
 *        (policy `currencies_platform_admin_write` — voir migration).
 *    `ctx.organizationIds` n'est pas utilisé par les policies mais reste
 *    passé au `TenantContextRunner` (contrat uniforme).
 *
 * ⚠️ **PK = `code` (ISO 4217 alpha-3)** — pas d'UUID. Les méthodes
 *    `findByCode` / `update` / `delete` prennent `code` en argument (et
 *    non `id`). Le path param du contrôleur est `:code`.
 *
 * ⚠️ **Pas d'`id`, pas de `created_at`, pas de `updated_at`,
 *    pas de `row_version`** — référentiel pur (voir dictionnaire de
 *    données). Pas de verrou optimiste : les writes concurrents suivent
 *    la sémantique PostgreSQL standard (dernier write gagne).
 *
 * ⚠️ **`is_enabled` défaut DB `TRUE`** — si le repo INSERT n'expose pas
 *    `is_enabled` explicitement, PostgreSQL applique le défaut. Le DTO
 *    Zod pose aussi `default(true)` — les deux sont alignés (defense
 *    in depth).
 *
 * ⚠️ **Pagination keyset `code ASC`** — le curseur est simplement le
 *    dernier `code` de la page précédente (pas d'encodage base64, la
 *    clé est déjà URL-safe). `WHERE code > $cursor`.
 *
 * ⚠️ **`delete()` = hard DELETE** — peut échouer sur FK
 *    `ON DELETE NO ACTION` (organisations, exchange_rates,
 *    accounting_entries, invoices, invoice_payments, tax_calculations,
 *    payroll_runs, etc.). Le filtre global traduit SQLSTATE 23503 en
 *    **409 Conflict**. Pour "retirer" une devise d'usage, préférer
 *    `update({ isEnabled: false })` (soft-disable).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `./currencies.dto.ts` (`ListCurrenciesQuery`, `CreateCurrencyDto`, `UpdateCurrencyDto`)
 *
 * Ressources DB touchées : `currencies`.
 *
 * Migrations d'origine : `0004_reference_data`, `0011_row_level_security`
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateCurrencyDto,
  ListCurrenciesQuery,
  UpdateCurrencyDto,
} from './currencies.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `currencies` — projection exacte des colonnes
 * métier (camelCase). Aucun champ sensible (table publique).
 */
export interface CurrenciesRow {
  /** Code ISO 4217 alpha-3 (PK). */
  code: string;
  name: string;
  minorUnit: number;
  isEnabled: boolean;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  code,
  name,
  minor_unit       AS "minorUnit",
  is_enabled       AS "isEnabled"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `currencies`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class CurrenciesRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une devise par son code ISO 4217 alpha-3.
   *
   * @param ctx  Contexte tenant (RLS)
   * @param code Code devise (ex. `XAF`)
   * @returns La ligne, ou `null`
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
  ): Promise<CurrenciesRow | null> {
    return this.queryOne<CurrenciesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM currencies WHERE code = $1`,
      [code],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `code ASC` — curseur keyset = dernier `code` de la page
   * précédente (`WHERE code > $cursor`). Le curseur est directement le
   * code ISO, jamais encodé.
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod côté controller)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListCurrenciesQuery,
  ): Promise<{ rows: CurrenciesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.isEnabled !== undefined) {
      where.push(`is_enabled = ${addParam(query.isEnabled)}`);
    }
    if (query.q) {
      // Traiter %, _ et \ comme des caractères littéraux dans ILIKE.
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const pattern = addParam(`%${escaped}%`);
      where.push(`(code ILIKE ${pattern} OR name ILIKE ${pattern})`);
    }
    // Curseur keyset : WHERE code > $cursor
    if (query.cursor) {
      where.push(`code > ${addParam(query.cursor)}`);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<CurrenciesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM currencies
         ${whereSql}
         ORDER BY code ASC
         LIMIT ${limitParam}`,
      params,
    );

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor =
      hasMore && pageRows.length > 0
        ? pageRows[pageRows.length - 1].code
        : null;

    return { rows: pageRows, nextCursor };
  }

  /**
   * Liste des devises **activées** (`is_enabled = TRUE`), triées par
   * `code ASC`. Utilisé par les endpoints publics
   * (`GET /reference/currencies/enabled`) et par les validateurs de
   * devise (register, create-organization, `ConvertAmountUseCase`).
   *
   * Pas de pagination — un référentiel devise activé < 50 lignes.
   *
   * @param ctx Contexte tenant
   * @returns Tableau de rows (vide si aucune devise activée)
   */
  async listEnabled(ctx: TenantContext): Promise<CurrenciesRow[]> {
    return this.query<CurrenciesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM currencies
        WHERE is_enabled = TRUE
        ORDER BY code ASC`,
      [],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle devise.
   *
   * ⚠️ **RLS** : seule une policy admin plateforme autorise l'INSERT
   *    (voir migration `0011_row_level_security`). Un appel non-admin
   *    échoue avec `42501 insufficient_privilege` → 403 via le filtre.
   *
   * ⚠️ **Conflit `code`** : si le code existe déjà, SQLSTATE 23505 →
   *    **409** via le filtre global.
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreateCurrencySchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    input: CreateCurrencyDto,
  ): Promise<CurrenciesRow> {
    const row = await this.queryOne<CurrenciesRow>(
      ctx,
      `INSERT INTO currencies (code, name, minor_unit, is_enabled)
       VALUES ($1, $2, $3, $4)
       RETURNING ${SELECT_COLUMNS}`,
      [input.code, input.name, input.minorUnit, input.isEnabled],
    );
    if (!row) throw new Error('currencies: INSERT sans RETURNING');
    return row;
  }

  /**
   * Met à jour partiellement une devise (patch).
   *
   * Chaque champ fourni devient un `SET` explicite. Aucun champ non
   * listé n'est modifié. Le `code` (PK) N'EST PAS modifiable — il est
   * exclu du `UpdateCurrencyDto` par construction.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile. C'est cohérent avec la
   *    sémantique PATCH (idempotent).
   *
   * ⚠️ **RLS** : policy admin plateforme (même contrainte que `create`).
   *
   * @param ctx  Contexte tenant
   * @param code Code ISO de la devise à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdateCurrencySchema`)
   * @returns La ligne mise à jour, ou `null` si la devise n'existe pas
   */
  async update(
    ctx: TenantContext,
    code: string,
    dto: UpdateCurrencyDto,
  ): Promise<CurrenciesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.name !== undefined) sets.push(`name = ${addParam(dto.name)}`);
    if (dto.minorUnit !== undefined) {
      sets.push(`minor_unit = ${addParam(dto.minorUnit)}`);
    }
    if (dto.isEnabled !== undefined) {
      sets.push(`is_enabled = ${addParam(dto.isEnabled)}`);
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findByCode(ctx, code);
    }

    const codeParam = addParam(code);

    return this.queryOne<CurrenciesRow>(
      ctx,
      `UPDATE currencies
          SET ${sets.join(', ')}
        WHERE code = ${codeParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement une devise (hard DELETE).
   *
   * ⚠️ **FK bloquante** : si la devise est référencée par une
   *    organisation (`base_currency`), un taux de change
   *    (`base_currency` / `quote_currency`), une écriture comptable
   *    (`currency`), une facture, un paiement ou une paie, le DELETE
   *    échoue avec SQLSTATE 23503 → **409 Conflict** via le filtre
   *    global. Pour "retirer" une devise d'usage, préférer
   *    `update({ isEnabled: false })`.
   *
   * ⚠️ **RLS** : policy admin plateforme.
   *
   * @param ctx  Contexte tenant
   * @param code Code ISO de la devise (PK)
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, code: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM currencies WHERE code = $1`,
      [code],
    );
    return count > 0;
  }
}
