/**
 * Rôle : Dépôt SQL de la table `accounting_categories`. Seul point
 * d'accès à la table depuis l'API. Toutes les requêtes passent par
 * `TenantContextRunner` (RLS appliquée par la base).
 *
 * La table contient les catégories système (organisation nulle) et les
 * catégories propres à une organisation. La RLS expose les premières à la
 * lecture des utilisateurs authentifiés et n'autorise leur gestion qu'à la
 * plateforme; les catégories organisationnelles restent tenant-isolées.
 *
 *    ⚠️ **`ctx.organizationIds`** doit être posé par
 *    `OrganizationGuard` (qui résout `:organizationId` du path et
 *    vérifie l'appartenance). Sur les routes org-scoped, `ctx`
 *    contient déjà `organizationIds = [organizationId]`. Aucun
 *    filtrage supplémentaire n'est appliqué côté SQL.
 *
 * ⚠️ **PK = `id` (UUID)** — le path param du contrôleur est `:id`.
 *    Pour le lookup cross-feature par triplet `(kind, code)`, voir
 *    `findByCode(ctx, organizationId, kind, code)`.
 *
 * L'unicité locale est `(organization_id, kind, code)`; les catégories
 * système sont uniques par `(kind, code)`. En cas de même code, la
 * résolution par organisation favorise la catégorie locale.
 *
 * ⚠️ **Champs IMMUABLES** : `organization_id`, `is_system`, `kind`, `code` — exclus
 *    du `UpdateAccountingCategoryDto`. Modifier l'un d'entre eux
 *    casserait la sémantique métier (catégorie « income » devenue
 *    « expense », code utilisé par les seeds, organisation
 *    changée pour une catégorie référencée par des écritures).
 *
 * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — curseur
 *    opaque base64url (via `buildCursorClause` / `encodeCursor`),
 *    comme `users.repository.ts` / `roles.repository.ts`.
 *
 * ⚠️ **`delete()` = hard DELETE** — bloque sur FK
 *    `accounting_entries_category_id_organization_id_fkey` (NO ACTION)
 *    si la catégorie est référencée par une écriture → SQLSTATE 23503
 *    → **409** via le filtre global. Pour "retirer" une catégorie
 *    d'usage, préférer `update({ isActive: false })`.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`, `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`, `encodeCursor`)
 *   - `./accounting-categories.dto.ts` (`ListAccountingCategoriesQuery`, `CreateAccountingCategoryDto`, `UpdateAccountingCategoryDto`, `AccountingEntryKind`)
 *
 * Ressources DB touchées : `accounting_categories`.
 *
 * Migrations d'origine :
 *   - `0004_accounting` (table et contraintes de base)
 *   - `0011_row_level_security` (politiques tenant)
 *   - `0046_accounting_category_posting_config` (configuration comptable)
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { LedgerAccountKind } from '../../ledger/accounts/accounts.dto';
import type {
  AccountingEntryKind,
  CreateAccountingCategoryDto,
  CreatePlatformAccountingCategoryDto,
  ListAccountingCategoriesQuery,
  ListPlatformAccountingCategoriesQuery,
  UpdateAccountingCategoryDto,
} from './accounting-categories.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `accounting_categories` — projection exacte
 * des colonnes métier (camelCase). Aucun champ sensible.
 */
export interface AccountingCategoriesRow {
  /** UUID PK (server-generated). */
  id: string;
  /** UUID de l'organisation propriétaire, nul pour une catégorie système. */
  organizationId: string | null;
  /** Nom lisible de l'organisation, chargé uniquement pour les vues plateforme. */
  organizationName?: string | null;
  /** Vrai pour une catégorie système partagée. */
  isSystem: boolean;
  /** `income` ou `expense`. Immuable. */
  kind: AccountingEntryKind;
  /** Code technique unique par `(organizationId, kind)`. Immuable. */
  code: string;
  /** Libellé affiché. */
  label: string;
  /** Numéro du compte d'imputation par défaut, nul si non configuré. */
  defaultAccountNumber: string | null;
  /** Classe comptable du compte par défaut, nulle si non configurée. */
  accountClass: number | null;
  /** Description métier, nulle si non renseignée. */
  description: string | null;
  /** Numéro du compte de contrepartie, nul si non configuré. */
  counterpartyAccountNumber: string | null;
  /** Type de compte du grand livre associé, nul si non configuré. */
  ledgerKind: LedgerAccountKind | null;
  /** Catégorie activée pour les nouvelles écritures. */
  isActive: boolean;
  createdAt: Date;
}

/**
 * Colonnes sélectionnées par tous les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  id,
  organization_id  AS "organizationId",
  is_system        AS "isSystem",
  kind::text       AS kind,
  code,
  label,
  default_account_number AS "defaultAccountNumber",
  account_class         AS "accountClass",
  description,
  counterparty_account_number AS "counterpartyAccountNumber",
  ledger_kind::text     AS "ledgerKind",
  is_active        AS "isActive",
  created_at       AS "createdAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `accounting_categories`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class AccountingCategoriesRepository extends SqlRepository {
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
   * Cherche une catégorie par son UUID (PK).
   *
   * Utilisé par `GET /:id` et par les use-cases (`RecordEntryUseCase`,
   * `DetectDuplicatesUseCase`) qui vérifient qu'une catégorie existe
   * avant de créer / filtrer des écritures.
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de la catégorie
   * @returns La ligne, ou `null`
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<AccountingCategoriesRow | null> {
    return this.queryOne<AccountingCategoriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM accounting_categories WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche une catégorie avec le nom de son organisation propriétaire
   * pour afficher une fiche plateforme sans exposer un UUID seul.
   *
   * @param ctx Contexte plateforme contrôlé par les guards et la RLS.
   * @param id UUID de la catégorie.
   * @returns La ligne enrichie ou `null`.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
  ): Promise<AccountingCategoriesRow | null> {
    return this.queryOne<AccountingCategoriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              (SELECT COALESCE(NULLIF(o.trade_name, ''), o.legal_name)
                 FROM organizations o
                WHERE o.id = accounting_categories.organization_id
              ) AS "organizationName"
         FROM accounting_categories
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche une catégorie par son triplet unique
   * `(organizationId, kind, code)`.
   *
   * Utilisé par :
   *   - les seeds (création idempotente — `ON CONFLICT DO NOTHING` côté
   *     migration),
   *   - les use-cases cross-feature qui doivent résoudre une catégorie
   *     par son code (ex. import comptable CSV où la catégorie est
   *     fournie par code),
   *   - les tests d'intégration.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation cible (explicite pour
   *                       ne PAS dépendre du contexte — permet de
   *                       vérifier une catégorie d'une org différente
   *                       que `ctx.organizationId`)
   * @param kind           `income` ou `expense`
   * @param code           Code technique (snake_case)
   * @returns La ligne, ou `null`
   */
  async findByCode(
    ctx: TenantContext,
    organizationId: string,
    kind: AccountingEntryKind,
    code: string,
  ): Promise<AccountingCategoriesRow | null> {
    return this.queryOne<AccountingCategoriesRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM accounting_categories
        WHERE (organization_id = $1 OR is_system)
          AND kind = $2::entry_kind
          AND code = $3
        ORDER BY (organization_id IS NULL) ASC
        LIMIT 1`,
      [organizationId, kind, code],
    );
  }

  /**
   * Liste paginée avec filtres.
   *
   * Tri : `created_at DESC, id DESC` — clé composite stable. Le curseur
   * encode `{createdAt, id}` en base64url (via `encodeCursor`).
   *
   * Filtres SQL dynamiques (chaque clause est paramétrée, jamais
   * interpolée). Les paramètres sont ajoutés dans l'ordre des `$n`.
   *
   * @param ctx   Contexte tenant (RLS filtre par `organization_id`)
   * @param query Filtres + pagination (validés par Zod côté controller)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListAccountingCategoriesQuery,
  ): Promise<{ rows: AccountingCategoriesRow[]; nextCursor: string | null }> {
    return this.listRows(ctx, query);
  }

  /**
   * Liste les catégories toutes portées pour l'administration plateforme.
   *
   * @param ctx Contexte plateforme contrôlé par les guards de permission.
   * @param query Filtres métier, scope et pagination.
   * @returns Page de catégories avec son curseur opaque.
   */
  async listForPlatform(
    ctx: TenantContext,
    query: ListPlatformAccountingCategoriesQuery,
  ): Promise<{ rows: AccountingCategoriesRow[]; nextCursor: string | null }> {
    return this.listRows(ctx, query, true);
  }

  private async listRows(
    ctx: TenantContext,
    query:
      ListAccountingCategoriesQuery | ListPlatformAccountingCategoriesQuery,
    includeOrganizationName = false,
  ): Promise<{ rows: AccountingCategoriesRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.kind) {
      where.push(`kind = ${addParam(query.kind)}::entry_kind`);
    }
    if (query.isActive !== undefined) {
      where.push(`is_active = ${addParam(query.isActive)}`);
    }
    if (query.accountClass !== undefined) {
      where.push(`account_class = ${addParam(query.accountClass)}`);
    }
    if (query.ledgerKind) {
      where.push(
        `ledger_kind = ${addParam(query.ledgerKind)}::ledger_account_kind`,
      );
    }
    if (query.q) {
      // Escape `%` et `_` pour rechercher littéralement dans tous les
      // champs textuels consultables de la catégorie.
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(label ILIKE ${p} ESCAPE '\\'
          OR code ILIKE ${p} ESCAPE '\\'
          OR COALESCE(description, '') ILIKE ${p} ESCAPE '\\'
          OR COALESCE(default_account_number, '') ILIKE ${p} ESCAPE '\\'
          OR COALESCE(counterparty_account_number, '') ILIKE ${p} ESCAPE '\\')`,
      );
    }
    if ('scopeKind' in query && query.scopeKind === 'system') {
      where.push('is_system = TRUE');
    } else if ('scopeKind' in query && query.scopeKind === 'organization') {
      where.push('is_system = FALSE');
    }
    if ('organizationId' in query && query.organizationId) {
      where.push(`organization_id = ${addParam(query.organizationId)}`);
    }

    // Pagination keyset (created_at, id) DESC
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const selectColumns = includeOrganizationName
      ? `${SELECT_COLUMNS},
         (SELECT COALESCE(NULLIF(o.trade_name, ''), o.legal_name)
            FROM organizations o
           WHERE o.id = accounting_categories.organization_id
         ) AS "organizationName"`
      : SELECT_COLUMNS;

    const rows = await this.query<AccountingCategoriesRow>(
      ctx,
      `SELECT ${selectColumns}
         FROM accounting_categories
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

    return { rows: pageRows, nextCursor };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle catégorie comptable.
   *
   * ⚠️ **RLS** : `organization_id` DOIT correspondre à une org dont
   *    l'utilisateur est membre actif — sinon la policy d'INSERT
   *    (`accounting_categories_insert`) rejette avec 42501 →
   *    **403** via le filtre.
   *
   * ⚠️ **Unicité composite** : `(organizationId, kind, code)` —
   *    violation → SQLSTATE 23505 → **409** via le filtre global.
   *
   * ⚠️ **FK `organization_id`** : si l'org n'existe pas (ne devrait
   *    jamais arriver — `OrganizationGuard` l'a déjà validée),
   *    SQLSTATE 23503 → **409**.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation propriétaire
   * @param input          Champs validés par
   *                       `CreateAccountingCategorySchema`
   * @returns La ligne créée
   *
   * @throws Error si INSERT sans RETURNING (ne devrait jamais arriver)
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    input: CreateAccountingCategoryDto,
  ): Promise<AccountingCategoriesRow> {
    const row = await this.queryOne<AccountingCategoriesRow>(
      ctx,
      `INSERT INTO accounting_categories (
         organization_id, is_system, kind, code, label, is_active,
         default_account_number, account_class, description,
         counterparty_account_number, ledger_kind
       ) VALUES (
         $1, FALSE, $2::entry_kind, $3, $4, $5, $6, $7, $8, $9,
         $10::ledger_account_kind
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        organizationId,
        input.kind,
        input.code,
        input.label,
        input.isActive,
        input.defaultAccountNumber ?? null,
        input.accountClass ?? null,
        input.description ?? null,
        input.counterpartyAccountNumber ?? null,
        input.ledgerKind ?? null,
      ],
    );
    if (!row) throw new Error('accounting_categories: INSERT sans RETURNING');
    return row;
  }

  /**
   * Crée une catégorie système partagée sans organisation propriétaire.
   *
   * @param ctx Contexte plateforme protégé par permission et RLS.
   * @param input Champs validés par Zod.
   * @returns La catégorie créée.
   */
  async createForPlatform(
    ctx: TenantContext,
    input: CreatePlatformAccountingCategoryDto,
  ): Promise<AccountingCategoriesRow> {
    const row = await this.queryOne<AccountingCategoriesRow>(
      ctx,
      `INSERT INTO accounting_categories (
         organization_id, is_system, kind, code, label, is_active,
         default_account_number, account_class, description,
         counterparty_account_number, ledger_kind
       ) VALUES (
         NULL, TRUE, $1::entry_kind, $2, $3, $4, $5, $6, $7, $8,
         $9::ledger_account_kind
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.kind,
        input.code,
        input.label,
        input.isActive,
        input.defaultAccountNumber ?? null,
        input.accountClass ?? null,
        input.description ?? null,
        input.counterpartyAccountNumber ?? null,
        input.ledgerKind ?? null,
      ],
    );
    if (!row) {
      throw new Error(
        'accounting_categories: INSERT plateforme sans RETURNING',
      );
    }
    return row;
  }

  /**
   * Met à jour partiellement une catégorie (patch).
   *
   * ⚠️ **`kind`, `code` et portée IMMUTABLES** — le DTO n'expose que
   *    les propriétés métier modifiables. La base contrôle également
   *    la cohérence du numéro de compte par défaut et de sa classe.
   *
   * ⚠️ **Body vide** : si aucun champ n'est fourni, retourne l'état
   *    courant SANS exécuter d'UPDATE inutile (sémantique PATCH
   *    idempotente).
   *
   * @param ctx  Contexte tenant (RLS)
   * @param id   UUID de la catégorie à modifier
   * @param dto  Champs à modifier (validés par
   *             `UpdateAccountingCategorySchema`)
   * @returns La ligne mise à jour, ou `null` si introuvable
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateAccountingCategoryDto,
  ): Promise<AccountingCategoriesRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.label !== undefined) {
      sets.push(`label = ${addParam(dto.label)}`);
    }
    if (dto.isActive !== undefined) {
      sets.push(`is_active = ${addParam(dto.isActive)}`);
    }
    if (dto.defaultAccountNumber !== undefined) {
      sets.push(
        `default_account_number = ${addParam(dto.defaultAccountNumber)}`,
      );
    }
    if (dto.accountClass !== undefined) {
      sets.push(`account_class = ${addParam(dto.accountClass)}`);
    }
    if (dto.description !== undefined) {
      sets.push(`description = ${addParam(dto.description)}`);
    }
    if (dto.counterpartyAccountNumber !== undefined) {
      sets.push(
        `counterparty_account_number = ${addParam(dto.counterpartyAccountNumber)}`,
      );
    }
    if (dto.ledgerKind !== undefined) {
      sets.push(
        `ledger_kind = ${addParam(dto.ledgerKind)}::ledger_account_kind`,
      );
    }

    if (sets.length === 0) {
      // Aucun champ — renvoyer l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<AccountingCategoriesRow>(
      ctx,
      `UPDATE accounting_categories
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime définitivement une catégorie (hard DELETE).
   *
   * ⚠️ **FK bloquante** : si la catégorie est référencée par au moins
   *    une écriture (`accounting_entries.category_id`), le DELETE
   *    échoue avec SQLSTATE 23503 → **409 Conflict** via le filtre
   *    global. Aucune alternative (pas de soft-delete dédié) — pour
   *    "retirer" une catégorie d'usage, préférer
   *    `update({ isActive: false })`.
   *
   * @param ctx Contexte tenant (RLS)
   * @param id  UUID de la catégorie
   * @returns `true` si la ligne a été supprimée, `false` si elle
   *          n'existait pas
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM accounting_categories WHERE id = $1`,
      [id],
    );
    return count > 0;
  }
}
