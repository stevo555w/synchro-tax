/**
 * Rôle : Dépôt SQL du **référentiel GLOBAL des types de produits** et
 * de leurs définitions d'attribut associées.
 *
 * ⚠️ **Table PLATEFORME — PAS org-scoped** — partagée entre toutes les
 *    organisations. Aucune RLS `tenant_isolation` (pas de colonne
 *    `organization_id`). Le `TenantContext` est quand même requis pour
 *    le `TenantContextRunner` (accès pool), mais la policy
 *    `app_full_access` (migration 0021, section 2 — fallback) autorise
 *    la lecture universelle.
 *
 * ⚠️ **Écritures plateforme** — les routes protégées permettent la
 *    création, la mise à jour et la désactivation logique. La migration
 *    `0044_product_types_admin_crud` accorde ces opérations à `guc_app`;
 *    l'autorisation HTTP reste imposée par `PlatformRoleGuard` et
 *    `platform.manage_marketplace`.
 *
 * ⚠️ **Endpoints `@Public()` — aucun guard** — les controllers de ce
 *    module sont `@Public()`. Le repo reçoit un `TenantContext` avec
 *    `userId: null, organizationIds: []` (posé par le controller).
 *    Aucune clause `WHERE organization_id` dans les requêtes — la
 *    table est globale.
 *
 * ⚠️ **Pagination simple `limit` + `offset` — PAS de keyset** — le
 *    tri par `(sort_order, code)` reste déterministe malgré les
 *    modifications administratives. Deux requêtes SQL
 *    exécutées en parallèle (`Promise.all`) :
 *      1. `SELECT COUNT(*)` pour le `total` (filtres appliqués, PAS de
 *         LIMIT/OFFSET).
 *      2. `SELECT … LIMIT/OFFSET` pour la page courante.
 *
 *    ⚠️ **`total` calculé séparément** — un `COUNT(*) OVER()` en
 *       window function retournerait 0 si la page est vide (OFFSET
 *       au-delà du total). Deux requêtes garantissent le bon `total`
 *       même quand `items` est vide.
 *
 * ⚠️ **Tri `(sort_order ASC, code ASC)`** — `sort_order` porte l'ordre
 *    éditorial (`0` = premier), `code` sert de tiebreaker stable et
 *    déterministe (les codes sont immuables). Pas de `created_at` dans
 *    le tri car la priorité éditoriale est portée par `sort_order`.
 *
 * ⚠️ **Recherche `search` — ILIKE sur `label` ET `code`** — le repo
 *    échappe `%` et `_` avant l'ILIKE (pattern injection).
 *
 * ⚠️ **`scope::text` casté** — enum PostgreSQL
 *    `product_type_scope` → string. Le driver renvoie déjà `string`,
 *    mais le cast explicite garantit le contrat de type
 *    (`ProductTypeScope` union).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `./product-types.dto.ts` (`ListProductTypesQuery`, `ProductTypeScope`)
 *
 * Ressources DB touchées : `product_types` (SELECT/INSERT/UPDATE),
 * `product_type_attribute_definitions` et
 * `product_attribute_definitions` (SELECT).
 *
 * Migrations concernées :
 *   - `0018_commerce_payroll` (création et seed initial)
 *   - `0021_rls_supabase_hardening` (privilèges initiaux en lecture seule)
 *   - `0043_product_attribute_platform_management` (catalogue et associations)
 *   - `0044_product_types_admin_crud` (écritures plateforme)
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateProductTypeDto,
  ListProductTypesQuery,
  ProductTypeScope,
  UpdateProductTypeDto,
} from './product-types.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `product_types` — projection complète
 * (camelCase).
 *
 * ⚠️ **Pas de `organizationId`** — table globale (référentiel
 *    plateforme). Toutes les organisations voient le même référentiel.
 *
 * ⚠️ **`scope` — enum PostgreSQL casté `::text`** — `ProductTypeScope`
 *    est une union TypeScript des 9 valeurs.
 */
export interface ProductTypeRow {
  code: string;
  label: string;
  scope: ProductTypeScope;
  iconName: string | null;
  attributeDefinitionCodes: string[];
  attributeDefinitionCount: number;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
}

/**
 * Colonnes SELECT — centralisées. Casts `::text` sur l'enum `scope`
 * (défense en profondeur pour le typage TypeScript).
 */
const SELECT_COLUMNS = `
  code,
  label,
  scope::text      AS scope,
  icon_name        AS "iconName",
  COALESCE((
    SELECT array_agg(pad.code ORDER BY pta.sort_order, pad.code)
      FROM product_type_attribute_definitions pta
      JOIN product_attribute_definitions pad
        ON pad.id = pta.attribute_definition_id
       AND pad.product_type_scope = pta.product_type_scope
     WHERE pta.product_type_code = product_types.code
       AND pta.product_type_scope = product_types.scope
       AND pad.is_active = TRUE
  ), ARRAY[]::text[]) AS "attributeDefinitionCodes",
  (
    SELECT COUNT(*)::int
      FROM product_type_attribute_definitions pta
      JOIN product_attribute_definitions pad
        ON pad.id = pta.attribute_definition_id
       AND pad.product_type_scope = pta.product_type_scope
     WHERE pta.product_type_code = product_types.code
       AND pta.product_type_scope = product_types.scope
       AND pad.is_active = TRUE
  ) AS "attributeDefinitionCount",
  is_active        AS "isActive",
  sort_order       AS "sortOrder",
  created_at       AS "createdAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de `product_types`.
 */
@Injectable()
export class ProductTypesRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — LISTE PAGINÉE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des types de produits, avec filtres.
   *
   * ⚠️ **Deux requêtes en parallèle** (`Promise.all`) :
   *      1. `SELECT COUNT(*)` pour le `total` (indépendant de la
   *         pagination, uniquement filtré par `WHERE`).
   *      2. `SELECT … ORDER BY sort_order, code LIMIT/OFFSET` pour la
   *         page courante.
   *
   *    Le `total` reste correct même si la page courante est vide
   *    (OFFSET au-delà du nombre de rows) — un `COUNT(*) OVER()`
   *    retournerait 0 dans ce cas, ce qui serait trompeur.
   *
   * ⚠️ **Filtres dynamiques** — chaque clause est paramétrée
   *    (`$1`, `$2`, …), jamais interpolée. Les paramètres de filtre
   *    sont collectés dans `filterParams`, puis le `LIMIT` et l'`OFFSET`
   *    sont ajoutés APRÈS pour garantir la cohérence des `$n` :
   *      - `LIMIT $n` où `n = filterParams.length + 1`
   *      - `OFFSET $n` où `n = filterParams.length + 2`
   *
   * ⚠️ **`scope` casté `::product_type_scope`** — l'enum PostgreSQL
   *    nécessite un cast explicite pour le paramètre (sinon `text`
   *    → `enum` peut échouer sur certains drivers).
   *
   * ⚠️ **Escape `%` et `_` dans `search`** — un utilisateur qui tape
   *    `"shirt_50%"` ne doit pas faire un pattern match wildcard
   *    involontaire. `replace(/[%_]/g, '\\$&')` préfixe chaque `%` et
   *    `_` d'un `\` → ILIKE traite ça comme du texte littéral.
   *
   * @param ctx   Contexte tenant (valeurs non utilisées pour le
   *              filtrage — table globale — mais requis par le runner)
   * @param query Filtres + pagination (validés par
   *              `ListProductTypesQuerySchema`)
   * @returns `{ items, total }` — `total` = nombre de rows correspondant
   *          aux filtres (avant pagination)
   */
  async list(
    ctx: TenantContext,
    query: ListProductTypesQuery,
  ): Promise<{ items: ProductTypeRow[]; total: number }> {
    const filterWhere: string[] = [];
    const filterParams: unknown[] = [];

    const addFilter = (value: unknown): string => {
      filterParams.push(value);
      return `$${filterParams.length}`;
    };

    if (query.scope) {
      filterWhere.push(`scope = ${addFilter(query.scope)}::product_type_scope`);
    }
    if (query.isActive !== undefined) {
      filterWhere.push(`is_active = ${addFilter(query.isActive)}`);
    }
    if (query.search) {
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      const p = addFilter(pattern);
      filterWhere.push(
        `(label ILIKE ${p} ESCAPE '\\' OR code ILIKE ${p} ESCAPE '\\')`,
      );
    }

    const whereSql =
      filterWhere.length > 0 ? `WHERE ${filterWhere.join(' AND ')}` : '';
    const limitIndex = filterParams.length + 1;
    const offsetIndex = filterParams.length + 2;
    const paginatedParams = [...filterParams, query.limit, query.offset];

    const [countRow, rows] = await Promise.all([
      this.queryOne<{ total: string }>(
        ctx,
        `SELECT COUNT(*)::text AS total FROM product_types ${whereSql}`,
        filterParams,
      ),
      this.query<ProductTypeRow>(
        ctx,
        `SELECT ${SELECT_COLUMNS}
           FROM product_types
           ${whereSql}
           ORDER BY sort_order ASC, code ASC
           LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
        paginatedParams,
      ),
    ]);

    return {
      items: rows,
      total: Number(countRow?.total ?? 0),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — DÉTAIL PAR CODE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un type de produit par son code (clé primaire).
   *
   * ⚠️ **`code` = PK** de `product_types`. Un code inconnu retourne
   *    `null` → le service traduit en **404 `product_types.not_found`**.
   *
   * ⚠️ **Inclut les types désactivés** — pas de filtre `is_active`
   *    ici. Un article historique peut référencer un type désactivé
   *    (via `catalog_items.product_type_code`), et le client peut
   *    vouloir afficher son `label` même s'il n'est plus proposé dans
   *    les nouvelles créations. Le caller décide s'il accepte un type
   *    inactif.
   *
   * @param ctx  Contexte tenant (valeurs non utilisées — table globale)
   * @param code Code snake_case du type (`tshirt`, `sneaker`, …)
   * @returns La row complète, ou `null` si code inconnu
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
  ): Promise<ProductTypeRow | null> {
    return this.queryOne<ProductTypeRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM product_types WHERE code = $1`,
      [code],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — CRÉATION, MISE À JOUR ET DÉSACTIVATION LOGIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un type dans le référentiel global.
   *
   * `code` devient une clé référencée par `catalog_items` et ne pourra
   * donc plus être modifié par `update`. Les associations d'attributs
   * sont gérées séparément par le contrôleur dédié.
   *
   * @param ctx Contexte plateforme autorisé par le contrôleur
   * @param dto Valeurs validées par `CreateProductTypeSchema`
   * @returns La ligne créée avec ses associations (initialement vides)
   */
  async create(
    ctx: TenantContext,
    dto: CreateProductTypeDto,
  ): Promise<ProductTypeRow> {
    const row = await this.queryOne<ProductTypeRow>(
      ctx,
      `INSERT INTO product_types (
         code, label, scope, icon_name, sort_order, is_active
       )
       VALUES ($1, $2, $3::product_type_scope, $4, $5, $6)
       RETURNING ${SELECT_COLUMNS}`,
      [
        dto.code,
        dto.label,
        dto.scope,
        dto.iconName,
        dto.sortOrder,
        dto.isActive,
      ],
    );
    if (!row) {
      throw new Error('INSERT product_types did not return the created row');
    }
    return row;
  }

  /**
   * Met à jour les champs fournis d'un type sans modifier son code.
   *
   * Un corps vide renvoie la ligne courante sans exécuter d'UPDATE.
   * La modification du scope est suivie par le trigger de nettoyage
   * des associations dont le scope devient invalide.
   *
   * @param ctx Contexte plateforme autorisé par le contrôleur
   * @param code Code primaire immuable
   * @param dto Champs validés par `UpdateProductTypeSchema`
   * @returns La ligne mise à jour, ou `null` si le code est inconnu
   */
  async update(
    ctx: TenantContext,
    code: string,
    dto: UpdateProductTypeDto,
  ): Promise<ProductTypeRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.label !== undefined) sets.push(`label = ${addParam(dto.label)}`);
    if (dto.scope !== undefined) {
      sets.push(`scope = ${addParam(dto.scope)}::product_type_scope`);
    }
    if (dto.iconName !== undefined)
      sets.push(`icon_name = ${addParam(dto.iconName)}`);
    if (dto.sortOrder !== undefined)
      sets.push(`sort_order = ${addParam(dto.sortOrder)}`);
    if (dto.isActive !== undefined)
      sets.push(`is_active = ${addParam(dto.isActive)}`);

    if (sets.length === 0) return this.findByCode(ctx, code);

    const codeParam = addParam(code);
    return this.queryOne<ProductTypeRow>(
      ctx,
      `UPDATE product_types
          SET ${sets.join(', ')}
        WHERE code = ${codeParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Désactive un type sans supprimer les articles qui le référencent.
   *
   * @param ctx Contexte plateforme autorisé par le contrôleur
   * @param code Code primaire immuable
   * @returns La ligne désactivée, ou `null` si absente/déjà inactive
   */
  async softDisable(
    ctx: TenantContext,
    code: string,
  ): Promise<ProductTypeRow | null> {
    return this.queryOne<ProductTypeRow>(
      ctx,
      `UPDATE product_types
          SET is_active = FALSE
        WHERE code = $1
          AND is_active = TRUE
        RETURNING ${SELECT_COLUMNS}`,
      [code],
    );
  }
}
