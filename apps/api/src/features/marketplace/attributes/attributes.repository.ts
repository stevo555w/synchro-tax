/**
 * Rôle : Dépôt SQL des **attributs produits** — trois tables liées :
 *
 *    1. **`product_attribute_definitions`** — définitions globales
 *       rattachées à un scope de types de produit.
 *       `code` unique par scope. Chaque définition a un
 *       `value_type` qui détermine la forme des valeurs autorisées.
 *
 *    2. **`product_type_attribute_definitions`** — association explicite
 *       entre un type et les définitions de son scope (ordre et override).
 *
 *    3. **`catalog_item_attribute_values`** — assignation d'une valeur
 *       d'attribut à un article du catalogue. Clé primaire composite
 *       `(catalog_item_id, attribute_definition_id)`.
 *
 *    Seul point d'accès à ces tables depuis l'API. Toutes les requêtes
 *    passent par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Périmètres distincts** — définitions globales administrées par
 *    la plateforme; valeurs isolées par `organization_id` via la RLS.
 *
 * ⚠️ **Soft-disable uniquement pour les définitions** — pas de hard
 *    DELETE exposé. Les valeurs d'articles référencent les définitions
 *    globales par `attribute_definition_id`; les contraintes de clé
 *    étrangère préservent les valeurs historiques. `softDisableDefinition()`
 *    positionne `is_active = false` — seule voie de retrait. Aucun
 *    `deleteDefinition()` n'est exposé.
 *
 * ⚠️ **`code` et `value_type` IMMUABLES** — exclus du
 *    `updateDefinition()` par construction (absents du
 *    `UpdateAttributeDefinitionDto`). Changer l'un des deux casserait
 *    la sémantique métier :
 *      - `code` : référence stable dans `v_public_catalog_items.attributes`
 *        (map `{ code: value }`), les webhooks et les exports CSV.
 *      - `value_type` : les valeurs existantes deviendraient invalides
 *        (ex. `text` → `number` casse `"rouge"`).
 *    Anti-régression testée dans la spec.
 *
 * ⚠️ **`possible_values` — JSONB nullable, règles de persistance** :
 *      - **Insertion/Update** : `null` explicite → SQL NULL. Array →
 *        `JSON.stringify(arr)::jsonb`. `undefined` → skip (update) ou
 *        NULL (create).
 *      - La validité sémantique (`possible_values` obligatoire pour
 *        `select`/`multiselect`, interdit sinon) est assurée par le
 *        **`CreateAttributeDefinitionSchema.refine()`** côté Zod.
 *        Le repo ne re-valide pas — il persiste ce que le DTO lui
 *        donne.
 *
 * ⚠️ **`value` — JSONB NOT NULL, persistance générique** — le repo
 *    accepte `string | number | boolean | string[]` et le sérialise en
 *    `JSON.stringify(...)::jsonb`. La vérification de la **forme
 *    conforme au `value_type`** (hex pour `color`, parmi
 *    `possible_values` pour `select`/`multiselect`, etc.) est faite
 *    par le **service** avant l'appel (retourne 422
 *    `attributes.value_type_mismatch` en cas de mismatch). Le repo est
 *    transparent — il persiste sans valider.
 *
 * ⚠️ **`upsertValue` — INSERT ON CONFLICT DO UPDATE** — la clé
 *    primaire `(catalog_item_id, attribute_definition_id)` supporte
 *    l'upsert natif PostgreSQL. Un second appel avec la même paire
 *    écrase la valeur (`EXCLUDED.value`). Le `RETURNING` retourne la
 *    ligne dans son état final (insertion ou mise à jour).
 *
 * ⚠️ **`deleteValue` — hard DELETE autorisé pour les valeurs** —
 *    contrairement aux définitions, les valeurs d'attributs n'ont
 *    aucune FK entrante (rien ne les référence). Le `DELETE` est donc
 *    autorisé et retourne `true` si une ligne existait, `false` sinon.
 *    Pas de soft-disable pour les valeurs (une valeur absente = un
 *    attribut non renseigné).
 *
 * ⚠️ **`listValuesForItem` — pas de JOIN sur les définitions** — la
 *    réponse contient les UUIDs bruts (`attributeDefinitionId`). Le
 *    client fait un JOIN côté client avec
 *    `GET /product-types/:code/attribute-definitions`
 *    (endpoint léger, mis en cache). Évite les N+1 côté serveur.
 *
 * ⚠️ **Pagination keyset `(sort_order ASC, name ASC, id ASC)`** — clé
 *    composite à 3 colonnes. Le curseur encode `{so, n, i}` (=
 *    `{sortOrder, name, id}`) en base64url. Cette pagination est
 *    propre au module `attributes` — n'utilise PAS
 *    `common/pagination/cursor.ts` (conçu pour `(created_at, id)`).
 *    Implémentation locale ci-dessous pour éviter la confusion.
 *
 * ⚠️ **Recherche `search` — ILIKE sur `name` ET `code`** — pas
 *    d'index trigram côté DB (peu de définitions par type de produit),
 *    scan séquentiel acceptable. Le repo échappe `%` et `_` avant
 *    l'ILIKE.
 *
 * ⚠️ **`updateDefinition` — pas de verrou optimiste** — la table n'a
 *    PAS de `row_version`. Last-write-wins V1. Le trigger
 *    `product_attribute_definitions_set_updated_at` bumpe
 *    `updated_at` à chaque UPDATE.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`,
 *     `execute`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `./attributes.dto.ts` (`AttributeValueType`,
 *     `CreateAttributeDefinitionDto`,
 *     `ListAttributeDefinitionsQuery`, `SetAttributeValueDto`,
 *     `UpdateAttributeDefinitionDto`)
 *
 * Ressources DB touchées :
 *   - `product_attribute_definitions` (SELECT/INSERT/UPDATE)
 *   - `catalog_item_attribute_values` (SELECT/INSERT/UPDATE/DELETE)
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create des deux tables)
 *   - `0021_rls_supabase_hardening` (RLS + REVOKE)
 *   - `0024_organization_marketplace` (v_public_catalog_items agrège
 *     les valeurs via `jsonb_object_agg(code, value)`)
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  AttributeValueType,
  CreateAttributeDefinitionDto,
  ListAttributeDefinitionsQuery,
  SetProductTypeAttributeLinkDto,
  UpdateAttributeDefinitionDto,
} from './attributes.dto';
import type { ProductTypeScope } from '../product-types/product-types.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `product_attribute_definitions` — projection
 * complète (camelCase).
 *
 * ⚠️ **`possibleValues` nullable** — `null` pour les 4 types non-select
 *    (`text`, `number`, `color`, `boolean`). `string[]` (1–50 éléments)
 *    pour `select`/`multiselect`. Le driver `pg` parse la colonne
 *    `jsonb` en array JS.
 *
 * ⚠️ **`valueType` en `AttributeValueType`** — le cast `::text` dans le
 *    SELECT garantit que le driver retourne une string (pas un objet
 *    enum PostgreSQL). La validation runtime que cette string est dans
 *    l'union est faite par Zod côté DTO — le repo ne re-valide pas.
 *
 * ⚠️ **`code` et `valueType` immuables** — jamais modifiés par
 *    `updateDefinition()`. Toujours retournés tels quels par les
 *    SELECT.
 */
export interface AttributeDefinitionsRow {
  id: string;
  productTypeScope: ProductTypeScope;
  code: string;
  name: string;
  valueType: AttributeValueType;
  possibleValues: string[] | null;
  isRequired: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Row of `product_type_attribute_definitions`. */
export interface ProductTypeAttributeLinkRow {
  productTypeCode: string;
  attributeDefinitionId: string;
  productTypeScope: ProductTypeScope;
  isRequiredOverride: boolean | null;
  sortOrder: number;
  createdAt: Date;
}

/**
 * Row typée de la table `catalog_item_attribute_values` — projection
 * complète (camelCase).
 *
 * ⚠️ **`value` polymorphe** — la forme de `value` dépend du
 *    `value_type` de la définition référencée :
 *      - `text`        → `string`
 *      - `number`      → `number`
 *      - `color`       → `string` (hex)
 *      - `select`      → `string`
 *      - `multiselect` → `string[]`
 *      - `boolean`     → `boolean`
 *    La vérification runtime de cette conformité est faite par le
 *    service avant l'appel. Le repo persiste tel quel.
 */
export interface AttributeValuesRow {
  catalogItemId: string;
  attributeDefinitionId: string;
  organizationId: string;
  value: string | number | boolean | string[];
}

/**
 * Colonnes SELECT pour `product_attribute_definitions`. Casts `::text`
 * sur `value_type` (enum → string pour le typage TypeScript).
 */
const SELECT_DEFINITION_COLUMNS = `
  id,
  product_type_scope::text AS "productTypeScope",
  code,
  name,
  value_type::text AS "valueType",
  possible_values  AS "possibleValues",
  is_required      AS "isRequired",
  sort_order       AS "sortOrder",
  is_active        AS "isActive",
  created_at       AS "createdAt",
  updated_at       AS "updatedAt"
`;

/**
 * Colonnes SELECT pour `catalog_item_attribute_values` — les 4 colonnes
 * de la table, sans alias complexe (noms déjà camelCase-compatibles
 * après alias explicite).
 */
const SELECT_VALUE_COLUMNS = `
  catalog_item_id           AS "catalogItemId",
  attribute_definition_id   AS "attributeDefinitionId",
  organization_id           AS "organizationId",
  value
`;

// ══════════════════════════════════════════════════════════════════════════════
// CURSOR HELPERS (locaux au module — `(sort_order, name, id)`)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Encode un curseur `{so, n, i}` (= `{sortOrder, name, id}`) en
 * base64url. Format aligné sur les DTOs `categories` et `attributes` —
 * spécifique à la pagination `(sort_order ASC, name ASC, id ASC)`.
 *
 * ⚠️ **Différent de `common/pagination/cursor.ts`** — ce helper
 *    n'utilise PAS `encodeCursor` (conçu pour `(created_at, id)`). Le
 *    module `attributes` a sa propre logique keyset à 3 colonnes.
 *
 * @param sortOrder Ordre d'affichage (0..32767, plus petit = plus haut)
 * @param name      Nom (tiebreaker alphabétique)
 * @param id        UUID (tiebreaker stable)
 * @returns Curseur base64url URL-safe
 */
export function encodeDefinitionCursor(
  sortOrder: number,
  name: string,
  id: string,
): string {
  return Buffer.from(
    JSON.stringify({ so: sortOrder, n: name, i: id }),
    'utf-8',
  ).toString('base64url');
}

/**
 * Décode un curseur `{so, n, i}` en `{sortOrder, name, id}`. Retourne
 * `null` si le curseur est absent, malformé, ou ne respecte pas le
 * contrat attendu.
 *
 * ⚠️ **Fallback silencieux** — un curseur invalide est traité comme
 *    absent → la requête retourne la première page. Le filtre
 *    `ZodValidationPipe` en amont (query DTO) rejette déjà les
 *    curseurs > 500 chars, mais pas les curseurs sémantiquement
 *    invalides (base64url valide mais JSON corrompu). Le fallback
 *    évite un 500, au prix d'une pagination qui peut "reprendre du
 *    début" côté client.
 */
export function decodeDefinitionCursor(
  cursor: string | undefined,
): { sortOrder: number; name: string; id: string } | null {
  if (!cursor) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf-8'),
    ) as { so?: unknown; n?: unknown; i?: unknown };
    if (
      typeof decoded.so !== 'number' ||
      typeof decoded.n !== 'string' ||
      typeof decoded.i !== 'string'
    ) {
      return null;
    }
    return { sortOrder: decoded.so, name: decoded.n, id: decoded.i };
  } catch {
    return null;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de `product_attribute_definitions` et
 * `catalog_item_attribute_values`.
 */
@Injectable()
export class AttributesRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule` — config `pg.Pool` + middlewares
   *               `app.user_id` / `app.organization_ids`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DÉFINITIONS — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une définition d'attribut par son UUID (PK).
   *
   * ⚠️ **Inclut les définitions désactivées** — `WHERE id = $1` sans
   *    filtre sur `is_active`. Le caller décide s'il accepte une
   *    définition désactivée. Les endpoints `GET /:id` admin veulent
   *    voir l'état exact pour permettre la réactivation.
   *
   * ⚠️ Le scope fait partie du filtre : une définition d'un autre domaine
   *    ne peut pas être administrée par cette route.
   *
   * @param ctx             Contexte requête (table globale)
   * @param id              UUID de la définition
   * @param productTypeScope Scope propriétaire de la définition
   * @returns La row complète, ou `null` si introuvable / autre scope
   */
  async findDefinitionById(
    ctx: TenantContext,
    id: string,
    productTypeScope: ProductTypeScope,
  ): Promise<AttributeDefinitionsRow | null> {
    return this.queryOne<AttributeDefinitionsRow>(
      ctx,
      `SELECT ${SELECT_DEFINITION_COLUMNS}
         FROM product_attribute_definitions
         WHERE id = $1
           AND product_type_scope = $2::product_type_scope`,
      [id, productTypeScope],
    );
  }

  /**
   * Liste paginée des définitions d'attributs d'un scope produit, avec
   * filtres.
   *
   * Tri : `(sort_order ASC, name ASC, id ASC)` — ordre d'affichage
   * stable. Pagination keyset 3-tuple (cf. `encodeDefinitionCursor`).
   *
   * ⚠️ **Filtres dynamiques** — chaque clause est paramétrée
   *    (`$1`, `$2`, …), jamais interpolée. Les paramètres sont ajoutés
   *    dans l'ordre des `$n` déclarés.
   *
   * ⚠️ **`valueType` casté `::product_attribute_value_type`** — l'enum
   *    PostgreSQL nécessite un cast explicite pour le paramètre (sinon
   *    `text` → `enum` peut échouer).
   *
   * ⚠️ **`search` — ILIKE sur `name` ET `code`** — deux conditions
   *    `ILIKE` combinées par `OR`, chaque pattern est échappé
   *    (`%` → `\%`, `_` → `\_`).
   *
   * ⚠️ **Cursor keyset 3-tuple** — `(sort_order, name, id) > ($n,
   *    $n+1, $n+2)` via row-value comparison PostgreSQL. Le curseur
   *    est décodé via `decodeDefinitionCursor` ; un curseur absent ou
   *    malformé → première page.
   *
   * ⚠️ **`LIMIT limit + 1`** — technique du "fetch N+1" pour détecter
   *    s'il y a une page suivante sans COUNT coûteux.
   *
   * @param ctx   Contexte requête (définitions globales)
   * @param query Filtres + pagination (validés par
   *              `ListAttributeDefinitionsQuerySchema`)
   * @param productTypeScope Scope produit propriétaire
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async listDefinitions(
    ctx: TenantContext,
    query: ListAttributeDefinitionsQuery,
    productTypeScope: ProductTypeScope,
  ): Promise<{
    rows: AttributeDefinitionsRow[];
    nextCursor: string | null;
  }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    where.push(
      `product_type_scope = ${addParam(productTypeScope)}::product_type_scope`,
    );
    if (query.valueType) {
      where.push(
        `value_type = ${addParam(query.valueType)}::product_attribute_value_type`,
      );
    }
    if (query.isActive !== undefined) {
      where.push(`is_active = ${addParam(query.isActive)}`);
    }
    if (query.search) {
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(name ILIKE ${p} ESCAPE '\\' OR code ILIKE ${p} ESCAPE '\\')`,
      );
    }

    const cursor = decodeDefinitionCursor(query.cursor);
    if (cursor) {
      const soParam = addParam(cursor.sortOrder);
      const nParam = addParam(cursor.name);
      const iParam = addParam(cursor.id);
      where.push(`(sort_order, name, id) > (${soParam}, ${nParam}, ${iParam})`);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<AttributeDefinitionsRow>(
      ctx,
      `SELECT ${SELECT_DEFINITION_COLUMNS}
         FROM product_attribute_definitions
         ${whereSql}
         ORDER BY sort_order ASC, name ASC, id ASC
         LIMIT ${limitParam}`,
      params,
    );

    return this.paginateDefinitions(rows, query.limit);
  }

  /**
   * Liste les définitions effectivement rattachées à un type.
   * L'ordre et le caractère obligatoire proviennent de l'association.
   */
  async listDefinitionsForProductType(
    ctx: TenantContext,
    query: ListAttributeDefinitionsQuery,
    productTypeCode: string,
  ): Promise<{
    rows: AttributeDefinitionsRow[];
    nextCursor: string | null;
  }> {
    const where: string[] = [`pt.code = $1`];
    const params: unknown[] = [productTypeCode];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.valueType) {
      where.push(
        `pad.value_type = ${addParam(query.valueType)}::product_attribute_value_type`,
      );
    }
    if (query.isActive !== undefined) {
      where.push(`pad.is_active = ${addParam(query.isActive)}`);
    }
    if (query.search) {
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(pad.name ILIKE ${p} ESCAPE '\\' OR pad.code ILIKE ${p} ESCAPE '\\')`,
      );
    }
    const cursor = decodeDefinitionCursor(query.cursor);
    if (cursor) {
      const soParam = addParam(cursor.sortOrder);
      const nParam = addParam(cursor.name);
      const iParam = addParam(cursor.id);
      where.push(
        `(pta.sort_order, pad.name, pad.id) > (${soParam}, ${nParam}, ${iParam})`,
      );
    }

    const limitParam = addParam(query.limit + 1);
    const rows = await this.query<AttributeDefinitionsRow>(
      ctx,
      `SELECT pad.id,
              pad.product_type_scope::text AS "productTypeScope",
              pad.code,
              pad.name,
              pad.value_type::text AS "valueType",
              pad.possible_values AS "possibleValues",
              COALESCE(pta.is_required_override, pad.is_required) AS "isRequired",
              pta.sort_order AS "sortOrder",
              pad.is_active AS "isActive",
              pad.created_at AS "createdAt",
              pad.updated_at AS "updatedAt"
         FROM product_type_attribute_definitions pta
         JOIN product_types pt
           ON pt.code = pta.product_type_code
          AND pt.scope = pta.product_type_scope
         JOIN product_attribute_definitions pad
           ON pad.id = pta.attribute_definition_id
          AND pad.product_type_scope = pta.product_type_scope
        WHERE ${where.join(' AND ')}
        ORDER BY pta.sort_order ASC, pad.name ASC, pad.id ASC
        LIMIT ${limitParam}`,
      params,
    );
    return this.paginateDefinitions(rows, query.limit);
  }

  /** Liste les associations d'un type, y compris les overrides. */
  async listProductTypeAttributeLinks(
    ctx: TenantContext,
    productTypeCode: string,
  ): Promise<ProductTypeAttributeLinkRow[]> {
    return this.query<ProductTypeAttributeLinkRow>(
      ctx,
      `SELECT product_type_code AS "productTypeCode",
              attribute_definition_id AS "attributeDefinitionId",
              product_type_scope::text AS "productTypeScope",
              is_required_override AS "isRequiredOverride",
              sort_order AS "sortOrder",
              created_at AS "createdAt"
         FROM product_type_attribute_definitions
        WHERE product_type_code = $1
        ORDER BY sort_order ASC, attribute_definition_id ASC`,
      [productTypeCode],
    );
  }

  /** Ajoute ou configure l'association, en garantissant le scope par JOIN. */
  async upsertProductTypeAttributeLink(
    ctx: TenantContext,
    productTypeCode: string,
    definitionId: string,
    input: SetProductTypeAttributeLinkDto,
  ): Promise<ProductTypeAttributeLinkRow | null> {
    return this.queryOne<ProductTypeAttributeLinkRow>(
      ctx,
      `INSERT INTO product_type_attribute_definitions (
         product_type_code, attribute_definition_id, product_type_scope,
         is_required_override, sort_order
       )
       SELECT pt.code, pad.id, pt.scope, $3, COALESCE($4, pad.sort_order)
         FROM product_types pt
         JOIN product_attribute_definitions pad
           ON pad.id = $2
          AND pad.product_type_scope = pt.scope
          AND pad.is_active = TRUE
        WHERE pt.code = $1
       ON CONFLICT (product_type_code, attribute_definition_id)
       DO UPDATE SET
         is_required_override = EXCLUDED.is_required_override,
         sort_order = EXCLUDED.sort_order
       RETURNING product_type_code AS "productTypeCode",
                 attribute_definition_id AS "attributeDefinitionId",
                 product_type_scope::text AS "productTypeScope",
                 is_required_override AS "isRequiredOverride",
                 sort_order AS "sortOrder",
                 created_at AS "createdAt"`,
      [
        productTypeCode,
        definitionId,
        input.isRequiredOverride ?? null,
        input.sortOrder ?? null,
      ],
    );
  }

  /** Détache une définition d'un type sans supprimer les valeurs existantes. */
  async deleteProductTypeAttributeLink(
    ctx: TenantContext,
    productTypeCode: string,
    definitionId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ productTypeCode: string }>(
      ctx,
      `DELETE FROM product_type_attribute_definitions
        WHERE product_type_code = $1
          AND attribute_definition_id = $2
       RETURNING product_type_code AS "productTypeCode"`,
      [productTypeCode, definitionId],
    );
    return row !== null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DÉFINITIONS — ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle définition d'attribut.
   *
   * ⚠️ **8 paramètres bindés** — chaque champ métier sauf :
   *      - `id` (généré par `gen_random_uuid()`)
   *      - `created_at` / `updated_at` (défaut `now()`)
   *
   * ⚠️ **`possible_values`** — `null` explicite (`undefined` converti
   *    en `null` via `??`) → SQL NULL. Array → `JSON.stringify(...)
   *    ::jsonb`. La validation sémantique (obligatoire pour
   *    `select`/`multiselect`) est faite par Zod côté DTO.
   *
   * ⚠️ **Unicité `(product_type_scope, code)`** — la contrainte DB
   *    protège le catalogue partagé de chaque domaine produit.
   *
   * ⚠️ **RLS INSERT** — réservé à `platform.manage_marketplace`.
   *
   * @param ctx            Contexte tenant
   * @param productTypeScope Scope produit propriétaire
   * @param input          Champs validés par
   *                       `CreateAttributeDefinitionSchema`
   * @returns La ligne créée (SELECT complet via `RETURNING`)
   *
   * @throws Error si INSERT sans RETURNING (bug schéma — jamais attendu)
   */
  async createDefinition(
    ctx: TenantContext,
    productTypeScope: ProductTypeScope,
    input: CreateAttributeDefinitionDto,
  ): Promise<AttributeDefinitionsRow> {
    const row = await this.queryOne<AttributeDefinitionsRow>(
      ctx,
      `INSERT INTO product_attribute_definitions (
         product_type_scope, code, name, value_type, possible_values,
         is_required, sort_order, is_active
       ) VALUES (
         $1::product_type_scope, $2, $3, $4::product_attribute_value_type,
         $5::jsonb, $6, $7, $8
       )
       RETURNING ${SELECT_DEFINITION_COLUMNS}`,
      [
        productTypeScope,
        input.code,
        input.name,
        input.valueType,
        input.possibleValues != null
          ? JSON.stringify(input.possibleValues)
          : null,
        input.isRequired ?? false,
        input.sortOrder ?? 0,
        input.isActive ?? true,
      ],
    );
    if (!row) {
      throw new Error('product_attribute_definitions: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Met à jour partiellement une définition d'attribut.
   *
   * ⚠️ **`code` et `value_type` IMMUABLES** — exclus du
   *    `UpdateAttributeDefinitionDto` par construction. Le repo ne
   *    propose aucun `SET code = ...` ni `SET value_type = ...`.
   *    Anti-régression testée dans la spec.
   *
   * ⚠️ **Body vide** — si aucun champ fourni, retourne l'état courant
   *    via `findDefinitionById`. Sémantique PATCH idempotente.
   *
   * ⚠️ **`possibleValues` mutation** — `undefined` → skip (pas de
   *    changement). `null` → `SET possible_values = NULL`. Array →
   *    `SET possible_values = $n::jsonb`. La validation de cohérence
   *    avec le `value_type` (immuable, connu en DB) est faite par le
   *    **service** avant l'appel (retourne 422 si incohérent).
   *
   * ⚠️ **`isActive` dans le SET** — si fourni, inclus. Le service
   *    peut l'utiliser pour :
   *      - **réactiver** une définition (`isActive: true`)
   *      - **désactiver** via PATCH (mais `softDisableDefinition()`
   *        est préférée pour la sémantique idempotente et l'audit)
   *
   * @param ctx   Contexte de requête
   * @param id    UUID de la définition à modifier
   * @param productTypeCode Code du type de produit propriétaire
   * @param dto   Champs validés par
   *              `UpdateAttributeDefinitionSchema`
   * @returns La ligne mise à jour, ou `null` si l'ID n'appartient pas au scope demandé
   */
  async updateDefinition(
    ctx: TenantContext,
    id: string,
    dto: UpdateAttributeDefinitionDto,
    productTypeScope: ProductTypeScope,
  ): Promise<AttributeDefinitionsRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.name !== undefined) sets.push(`name = ${addParam(dto.name)}`);
    if (dto.possibleValues !== undefined) {
      sets.push(
        `possible_values = ${
          dto.possibleValues != null
            ? `${addParam(JSON.stringify(dto.possibleValues))}::jsonb`
            : `${addParam(null)}::jsonb`
        }`,
      );
    }
    if (dto.isRequired !== undefined)
      sets.push(`is_required = ${addParam(dto.isRequired)}`);
    if (dto.sortOrder !== undefined)
      sets.push(`sort_order = ${addParam(dto.sortOrder)}`);
    if (dto.isActive !== undefined)
      sets.push(`is_active = ${addParam(dto.isActive)}`);

    if (sets.length === 0) {
      // Body vide — retourne l'état courant sans UPDATE inutile.
      return this.findDefinitionById(ctx, id, productTypeScope);
    }

    const idParam = addParam(id);
    const productTypeScopeParam = addParam(productTypeScope);

    return this.queryOne<AttributeDefinitionsRow>(
      ctx,
      `UPDATE product_attribute_definitions
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
          AND product_type_scope = ${productTypeScopeParam}::product_type_scope
        RETURNING ${SELECT_DEFINITION_COLUMNS}`,
      params,
    );
  }

  /**
   * Désactive une définition (`is_active = false`). **Seule voie de
   * retrait** exposée pour les définitions.
   *
   * ⚠️ **`WHERE is_active = TRUE`** — idempotence SQL : un second
   *    appel retourne `null` (déjà désactivée). Le service distingue
   *    **404** (introuvable) de **409** (déjà désactivée) via un
   *    `findDefinitionById` préalable.
   *
   * ⚠️ **Pas de hard DELETE** — les valeurs d'articles conservent leur
   *    référence à la définition globale. Les valeurs existantes restent
   *    en base — la définition est simplement exclue des propositions UI.
   *
   * ⚠️ **Réversible via `updateDefinition({ isActive: true })`** — pas
   *    de `reactivateDefinition()` dédié.
   *
   * @param ctx             Contexte de requête
   * @param id              UUID de la définition
   * @param productTypeScope Scope propriétaire
   * @returns La ligne désactivée, ou `null` si introuvable, déjà
   *          désactivée ou rattachée à un autre scope
   */
  async softDisableDefinition(
    ctx: TenantContext,
    id: string,
    productTypeScope: ProductTypeScope,
  ): Promise<AttributeDefinitionsRow | null> {
    return this.queryOne<AttributeDefinitionsRow>(
      ctx,
      `UPDATE product_attribute_definitions
          SET is_active = false
        WHERE id = $1
          AND is_active = TRUE
          AND product_type_scope = $2::product_type_scope
        RETURNING ${SELECT_DEFINITION_COLUMNS}`,
      [id, productTypeScope],
    );
  }

  /**
   * Résout le scope global d'un type de produit pour servir le catalogue
   * d'attributs partagé par les types de ce domaine.
   */
  async findProductTypeScope(
    ctx: TenantContext,
    productTypeCode: string,
  ): Promise<ProductTypeScope | null> {
    const row = await this.queryOne<{
      scope: ProductTypeScope;
    }>(
      ctx,
      `SELECT scope::text AS scope
         FROM product_types
        WHERE code = $1`,
      [productTypeCode],
    );
    return row?.scope ?? null;
  }

  /**
   * Trouve une définition seulement si elle est associée au type indiqué.
   * Les définitions désactivées restent lisibles pour préserver les
   * opérations sur les valeurs historiques.
   */
  async findProductTypeAttributeDefinition(
    ctx: TenantContext,
    productTypeCode: string,
    definitionId: string,
  ): Promise<AttributeDefinitionsRow | null> {
    return this.queryOne<AttributeDefinitionsRow>(
      ctx,
      `SELECT pad.id,
              pad.product_type_scope::text AS "productTypeScope",
              pad.code,
              pad.name,
              pad.value_type::text AS "valueType",
              pad.possible_values AS "possibleValues",
              COALESCE(pta.is_required_override, pad.is_required) AS "isRequired",
              pta.sort_order AS "sortOrder",
              pad.is_active AS "isActive",
              pad.created_at AS "createdAt",
              pad.updated_at AS "updatedAt"
         FROM product_type_attribute_definitions pta
         JOIN product_types pt
           ON pt.code = pta.product_type_code
          AND pt.scope = pta.product_type_scope
         JOIN product_attribute_definitions pad
           ON pad.id = pta.attribute_definition_id
          AND pad.product_type_scope = pta.product_type_scope
        WHERE pt.code = $1
          AND pad.id = $2`,
      [productTypeCode, definitionId],
    );
  }

  /**
   * Retourne le type de produit d'un article accessible dans le contexte
   * organisationnel courant.
   */
  async findCatalogItemProductType(
    ctx: TenantContext,
    catalogItemId: string,
  ): Promise<{
    productTypeCode: string | null;
    productTypeScope: ProductTypeScope | null;
  } | null> {
    return this.queryOne<{
      productTypeCode: string | null;
      productTypeScope: ProductTypeScope | null;
    }>(
      ctx,
      `SELECT ci.product_type_code AS "productTypeCode",
              pt.scope::text AS "productTypeScope"
         FROM catalog_items ci
         LEFT JOIN product_types pt ON pt.code = ci.product_type_code
        WHERE ci.id = $1`,
      [catalogItemId],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // VALEURS D'ATTRIBUTS (assignation aux articles)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les valeurs d'attributs assignées à un article.
   *
   * ⚠️ **Pas de pagination** — bornée par le nombre de définitions
   *    actives du type (< 20 typique). Retour complet en une requête.
   *
   * ⚠️ **Pas de JOIN sur `product_attribute_definitions`** — la
   *    réponse contient les UUIDs bruts. Le client fait un JOIN côté
   *    client avec `GET /product-types/:code/attribute-definitions` (endpoint léger, mis
   *    en cache). Évite les N+1 côté serveur.
   *
   * ⚠️ **Tri par `attribute_definition_id`** — ordre stable même sans
   *    signification métier. Le client trie par `sort_order` de la
   *    définition s'il veut un ordre d'affichage précis.
   *
   * @param ctx           Contexte tenant (RLS filtre par `organization_id`)
   * @param catalogItemId UUID de l'article du catalogue
   * @returns Tableau de valeurs (vide si l'article n'a aucune valeur
   *          assignée)
   */
  async listValuesForItem(
    ctx: TenantContext,
    catalogItemId: string,
  ): Promise<AttributeValuesRow[]> {
    return this.query<AttributeValuesRow>(
      ctx,
      `SELECT ${SELECT_VALUE_COLUMNS}
         FROM catalog_item_attribute_values
         WHERE catalog_item_id = $1
         ORDER BY attribute_definition_id ASC`,
      [catalogItemId],
    );
  }

  /**
   * Upsert d'une valeur d'attribut sur un article (INSERT si absente,
   * UPDATE si présente).
   *
   * ⚠️ **`ON CONFLICT (catalog_item_id, attribute_definition_id) DO
   *    UPDATE`** — la clé primaire composite supporte l'upsert natif
   *    PostgreSQL. Un second appel avec la même paire écrase la valeur
   *    (`EXCLUDED.value`). Sémantique `PUT` idempotente.
   *
   * ⚠️ **`RETURNING` retourne la ligne finale** — insertion ou mise à
   *    jour. Le caller reçoit toujours un objet non-null (throws si
   *    RETURNING vide, ce qui serait un bug schéma).
   *
   * ⚠️ **`organization_id` requis** — la colonne est NOT NULL et fait
   *    partie des deux FKs composites :
   *      - `(catalog_item_id, organization_id) → catalog_items(id,
   *        organization_id)` — bloque si l'article n'est pas dans
   *        l'org,
   *    - `attribute_definition_id → product_attribute_definitions(id)`
   *        — le service vérifie que la définition appartient au type
   *        de produit de l'article.
   *    Le service passe `ctx.organizationId` — cohérent avec
   *    `OrganizationGuard`.
   *
   * ⚠️ **Pas de validation `value_type`** — la vérification que
   *    `value` est conforme au `value_type` de la définition est faite
   *    par le **service** avant l'appel. Le repo persiste la valeur
   *    telle quelle. Un `value` invalide (ex. `"rouge"` sur un
   *    `number`) sera stocké — c'est le service qui doit rejeter en
   *    422 avant.
   *
   * @param ctx                  Contexte tenant
   * @param organizationId       UUID de l'organisation (déduit de
   *                             `ctx.organizationId`)
   * @param catalogItemId        UUID de l'article
   * @param attributeDefinitionId UUID de la définition
   * @param value                Valeur à persister (forme dépend du
   *                             `value_type` de la définition)
   * @returns La ligne dans son état final
   *
   * @throws Error si UPSERT sans RETURNING (bug schéma — jamais
   *         attendu)
   */
  async upsertValue(
    ctx: TenantContext,
    organizationId: string,
    catalogItemId: string,
    attributeDefinitionId: string,
    value: string | number | boolean | string[],
  ): Promise<AttributeValuesRow> {
    const row = await this.queryOne<AttributeValuesRow>(
      ctx,
      `INSERT INTO catalog_item_attribute_values (
         catalog_item_id, attribute_definition_id, organization_id, value
       ) VALUES (
         $1, $2, $3, $4::jsonb
       )
       ON CONFLICT (catalog_item_id, attribute_definition_id)
       DO UPDATE SET value = EXCLUDED.value
       RETURNING ${SELECT_VALUE_COLUMNS}`,
      [
        catalogItemId,
        attributeDefinitionId,
        organizationId,
        JSON.stringify(value),
      ],
    );
    if (!row) {
      throw new Error('catalog_item_attribute_values: UPSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Supprime une valeur d'attribut assignée à un article.
   *
   * ⚠️ **Hard DELETE autorisé** — contrairement aux définitions, les
   *    valeurs n'ont aucune FK entrante. Aucune contrainte bloquante.
   *    Sémantique : "cet attribut n'est pas renseigné pour cet article".
   *
   * ⚠️ **RLS bloque le cross-org** — la policy
   *    `catalog_item_attribute_values_org_isolation` filtre par
   *    `organization_id`. Un DELETE sur une valeur d'une autre org
   *    retourne 0 lignes (→ `false`).
   *
   * ⚠️ **Idempotence** — un second DELETE sur une valeur déjà absente
   *    retourne `false`. Le service peut traduire en **404** (premier
   *    appel d'un endpoint DELETE strict) ou **204** (idempotence
   *    sémantique) — à choisir côté contrôleur.
   *
   * @param ctx                  Contexte tenant
   * @param catalogItemId        UUID de l'article
   * @param attributeDefinitionId UUID de la définition
   * @returns `true` si une ligne a été supprimée, `false` sinon
   */
  async deleteValue(
    ctx: TenantContext,
    catalogItemId: string,
    attributeDefinitionId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ catalogItemId: string }>(
      ctx,
      `DELETE FROM catalog_item_attribute_values
        WHERE catalog_item_id = $1
          AND attribute_definition_id = $2
        RETURNING catalog_item_id AS "catalogItemId"`,
      [catalogItemId, attributeDefinitionId],
    );
    return row !== null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Tronque `rows` à `limit` et calcule le `nextCursor` (curseur 3-tuple
   * `(sort_order, name, id)`). Utilisé par `listDefinitions`.
   *
   * ⚠️ **Sémantique "fetch N+1"** — `rows` contient au plus `limit + 1`
   *    éléments. Si `rows.length > limit`, on tronque et on encode un
   *    curseur avec le dernier élément retourné.
   *
   * ⚠️ **Curseur basé sur le DERNIER élément RETOURNÉ** — pas sur le
   *    `limit + 1`-ième. La page suivante commencera strictement
   *    après ce dernier élément.
   *
   * @param rows  Rows brutes (avec `limit + 1` élément possible)
   * @param limit Limite demandée par le client
   * @returns `{ rows: pageRows, nextCursor }` — `nextCursor` null si
   *          dernière page
   */
  private paginateDefinitions(
    rows: AttributeDefinitionsRow[],
    limit: number,
  ): {
    rows: AttributeDefinitionsRow[];
    nextCursor: string | null;
  } {
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeDefinitionCursor(last.sortOrder, last.name, last.id)
        : null;
    return { rows: pageRows, nextCursor };
  }
}
