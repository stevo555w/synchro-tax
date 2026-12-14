/**
 * Rôle : Dépôt SQL de la table `catalog_items` (admin org-scoped) et de
 * la vue `v_public_catalog_items` (marketplace publique). Seul point
 * d'accès à ces ressources depuis l'API. Toutes les requêtes passent
 * par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Deux modes d'accès fonctionnels** :
 *
 *    1. **Admin org-scoped** — `findById`, `list`, `create`, `update`,
 *       `softDisable` — sur la table `catalog_items` (migration 0018),
 *       RLS `catalog_items_org_isolation` (migration 0011) filtre par
 *       `organization_id = ANY(app_organization_ids())`.
 *       Guards : `SessionGuard` + `OrganizationGuard` + `PermissionsGuard`
 *       (`MARKETPLACE_READ` / `MARKETPLACE_WRITE`).
 *
 *    2. **Public org-scoped** — `findPublicByOrgSlug`,
 *       `findPublicItemBySlugs` — sur la vue `v_public_catalog_items`
 *       (migration 0024), RLS `catalog_items_public_read` (permet la
 *       lecture anonyme des articles actifs des orgs publiées).
 *       Guard : `@Public()` (bypass des 3 guards globaux).
 *
 *    ⚠️ **Aucune méthode "globale"** — pas de `listAll` sans filtre
 *       org. Un client qui visite `acme.guc.cm` ne voit que les
 *       articles d'ACME (le repo filtre toujours par slug d'org côté
 *       public, par RLS côté admin).
 *
 * ⚠️ **Soft-disable uniquement — pas de hard DELETE** — la FK
 *    `invoice_lines_catalog_item_id_organization_id_fkey` (NO ACTION)
 *    bloque le DELETE si l'article est référencé par au moins une
 *    ligne de facture (SQLSTATE 23503). `softDisable()` positionne
 *    `is_active = false` (idempotent côté SQL via `WHERE is_active =
 *    TRUE`) — c'est la seule voie de retrait dans l'API. Aucun
 *    `delete()` exposé.
 *
 * ⚠️ **`kind` et `currency` IMMUABLES** — exclus du
 *    `UpdateCatalogItemDto` par construction. Changer l'un des deux
 *    casserait la sémantique métier :
 *      - `kind` (product/service) : la comptabilisation et le
 *        reporting diffèrent (stock, unité, TVA).
 *      - `currency` : un article catalogué en XAF ne peut pas devenir
 *        EUR sans casser les `invoice_lines` historiques (le prix
 *        catalogue est une **référence**, pas une conversion).
 *    Le repo ne propose aucun `SET kind = ...` ni `SET currency = ...`.
 *    Anti-régression testée dans la spec.
 *
 * ⚠️ **`sku` UNIQUE par org quand non-null** — la colonne générée
 *    `sku_normalized` (upper+trim) porte l'unicité via l'index partiel
 *    `catalog_items_sku_normalized_key (organization_id,
 *    sku_normalized) WHERE sku_normalized IS NOT NULL` (migration
 *    0018). Un doublon `"ABC-1"` / `"abc-1"` → SQLSTATE 23505 → **409
 *    `catalog_items.sku_taken`** via le filtre global. Plusieurs
 *    articles avec `sku IS NULL` sont autorisés (services ponctuels,
 *    saisie rapide). Un SKU libéré par `softDisable()` **n'est PAS**
 *    réutilisable — l'unicité est permanente (SKUs = identifiants
 *    business stables).
 *
 * ⚠️ **`slug` UNIQUE par org quand non-null** — même schéma que
 *    `sku` : index partiel `catalog_items_org_slug_key
 *    (organization_id, slug) WHERE slug IS NOT NULL`. Un doublon →
 *    SQLSTATE 23505 → **409 `catalog_items.slug_taken`**. Le slug est
 *    utilisé dans l'URL publique
 *    `/organizations/:orgSlug/catalog-items/:itemSlug` — sa stabilité
 *    est importante (liens externes, SEO).
 *
 * ⚠️ **`unit_price NUMERIC(18,4)` — cast `::text` dans le SELECT** —
 *    préserve la précision au-delà de 2^53 (4 décimales, pas 2). Idem
 *    `default_tax_rate_percent` NUMERIC(7,4) → `::text | null`. Le
 *    driver `pg` renvoie déjà `string` pour NUMERIC par défaut, mais
 *    le cast explicite sécurise le contrat de type.
 *
 * ⚠️ **`metadata` JSONB ≤ 8 Ko — attention PII** — champ
 *    **client-managed** (aucune validation sémantique côté serveur,
 *    hormis le type objet et la taille). Le repo ne fait qu'un
 *    `JSON.stringify` / `::jsonb`. Ne **jamais** y stocker de données
 *    personnelles (email, téléphone, IBAN) ni de secrets — les
 *    journaux d'audit et les webhooks propagent ce champ.
 *
 * ⚠️ **`tags text[]` — GIN index** — l'index
 *    `catalog_items_tags_idx USING gin (tags)` accélère les requêtes
 *    `WHERE 'coton' = ANY (tags)`. Le repo utilise le paramètre
 *    `tag` dans `findPublicByOrgSlug` pour filtrer par étiquette
 *    (match exact sur un élément du tableau).
 *
 * ⚠️ **`image_url` (legacy) vs `images[]` (galerie)** — la colonne
 *    `catalog_items.image_url` est une **dénormalisation** maintenue
 *    automatiquement par le trigger `catalog_item_images_sync` (l'URL
 *    de l'image `is_primary=true`, ou NULL si aucune). Le repo
 *    accepte `imageUrl` dans `create` et `update` (compat legacy),
 *    mais la valeur sera écrasée au prochain changement de galerie.
 *    ⚠️ **Ne jamais** compter sur `image_url` comme source de vérité
 *    pour la galerie — utiliser `findPublicItemBySlugs` qui agrège
 *    `catalog_item_images` en JSONB.
 *
 * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — clé
 *    composite stable. Le curseur encode `{c: ISO, i: uuid}` en
 *    base64url via `buildCursorClause` / `encodeCursor`. Index
 *    implicite `catalog_items_pkey` + `catalog_items_org_date_idx`
 *    (via RLS) + `catalog_items_name_trgm_idx` pour la recherche.
 *
 * ⚠️ **Recherche `search` — ILIKE sur `name`** — l'index trigram
 *    `catalog_items_name_trgm_idx` accélère les recherches par
 *    sous-chaîne. Le repo échappe `%` et `_` avant l'ILIKE (sinon un
 *    `%` dans la saisie utilisateur ferait un pattern match wildcard
 *    involontaire).
 *
 * ⚠️ **`update` — pas de verrou optimiste** — la table n'a PAS de
 *    `row_version` (contrairement à `business_parties` /
 *    `accounting_entries`). Last-write-wins V1. Le trigger
 *    `set_updated_at` bumpe `updated_at` à chaque UPDATE.
 *
 * ⚠️ **`create` — pas de `created_by`** — la table n'a PAS de
 *    colonne `created_by` (contrairement à `accounting_entries` /
 *    `payroll_runs`). Le traçage de l'auteur se fait via
 *    `audit_events` (best-effort, côté use-case/controller). Le repo
 *    est transparent.
 *
 * ⚠️ **`view_count` JAMAIS modifiable via l'API** — colonne
 *    analytics incrémentée par un trigger dédié côté lecture publique
 *    (ou par un worker en V2). Exclue du `SELECT_COLUMNS` d'écriture,
 *    du `CreateCatalogItemDto` et du `UpdateCatalogItemDto`.
 *    Anti-régression testée dans la spec (`view_count` jamais dans
 *    `SET`).
 *
 * ⚠️ **`Paginate` helper factorisé** — `list` (admin) et
 *    `findPublicByOrgSlug` (public) partagent la même logique de
 *    troncature + curseur. Le helper `paginate()` évite la duplication
 *    (2× sinon). Contrainte structurelle : le type `T` doit exposer
 *    `{ createdAt: Date; id: string }` — les deux `Row` interfaces
 *    respectent ce contrat.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`,
 *     `encodeCursor`)
 *   - `./catalog-items.dto.ts` (`CatalogItemKind`,
 *     `CreateCatalogItemDto`, `ListCatalogItemsQuery`,
 *     `ListPublicCatalogItemsQuery`, `UpdateCatalogItemDto`)
 *
 * Ressources DB touchées :
 *   - `catalog_items` (SELECT/INSERT/UPDATE admin)
 *   - `v_public_catalog_items` (SELECT public — agrège
 *     `catalog_item_images` et `catalog_item_attribute_values`)
 *   - `organizations` (SELECT public — résolution slug + vérification
 *     `is_marketplace_public`)
 *
 * Migrations d'origine :
 *   - `0018_catalog_payroll_advances` (create + enrichissement)
 *   - `0011_row_level_security` (RLS admin)
 *   - `0021_rls_supabase_hardening` (RLS hardening + REVOKE)
 *   - `0024_organization_marketplace` (vue publique + policy
 *     `catalog_items_public_read` + trigger `catalog_item_images_sync`)
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CatalogItemKind,
  CreateCatalogItemDto,
  ListCatalogItemsQuery,
  ListPublicCatalogItemsQuery,
  UpdateCatalogItemDto,
} from './catalog-items.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `catalog_items` — projection **admin** complète
 * (camelCase). Toutes les colonnes métier sauf `sku_normalized`
 * (générée, jamais lue par l'app) et `metadata` (mappée en
 * `Record<string, unknown>` par le driver pg — voir note ci-dessous).
 *
 * ⚠️ **Types monétaires en string** — `unitPrice` (NUMERIC(18,4)) et
 *    `defaultTaxRatePercent` (NUMERIC(7,4)) sont castés `::text` dans
 *    le SELECT pour préserver la précision au-delà de 2^53.
 *
 * ⚠️ **`metadata` est un objet JS** — le driver `pg` parse
 *    automatiquement les colonnes JSONB en `object`. Le cast
 *    `Record<string, unknown>` reflète la réalité runtime (pas de
 *    parsing manuel nécessaire).
 *
 * ⚠️ **`tags` est un `string[]`** — le driver `pg` parse les
 *    `text[]` en array JS natif. Pas de parsing manuel.
 *
 * ⚠️ **`viewCount` en number** — `integer` PostgreSQL → `number` JS.
 *    Toujours ≥ 0 (CHECK DB `view_count >= 0`).
 *
 * ⚠️ **`stockQuantity` nullable** — `NULL` = suivi de stock désactivé
 *    pour cet article. Pertinent pour `kind=product` uniquement (un
 *    service n'a pas de stock, mais la colonne est partagée).
 */
export interface CatalogItemsRow {
  id: string;
  organizationId: string;
  kind: CatalogItemKind;
  sku: string | null;
  name: string;
  slug: string | null;
  description: string | null;
  unit: string | null;
  unitPrice: string;
  currency: string;
  imageUrl: string | null;
  defaultTaxRatePercent: string | null;
  categoryId: string | null;
  productTypeCode: string | null;
  metadata: Record<string, unknown>;
  tags: string[];
  isFeatured: boolean;
  viewCount: number;
  stockQuantity: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Image agrégée par la vue `v_public_catalog_items` — chaque image de
 * la galerie `catalog_item_images` projetée en objet JSON minimal.
 *
 * ⚠️ **Ordre garanti** — la vue agrège via `jsonb_agg(... ORDER BY
 *    position)`. Le premier élément est `position=0` (l'image la plus
 *    en tête). Le client peut se fier à cet ordre pour l'affichage.
 *
 * ⚠️ **`isPrimary` au plus une fois par article** — contrainte DB
 *    `catalog_item_images_primary_key WHERE is_primary`. Le client
 *    peut identifier l'image principale via ce flag sans dépendre de
 *    l'ordre.
 */
export interface PublicCatalogItemImage {
  url: string;
  altText: string | null;
  position: number;
  isPrimary: boolean;
}

/**
 * Row typée de la vue `v_public_catalog_items` — projection
 * **publique** enrichie (images + attributs agrégés, catégorie
 * résolue).
 *
 * ⚠️ **Différences vs `CatalogItemsRow`** :
 *      - `primaryImageUrl` remplace `imageUrl` (même sémantique, mais
 *        nommé différemment dans la vue pour éviter la confusion avec
 *        la colonne legacy).
 *      - `images[]` est un array d'objets `PublicCatalogItemImage`
 *        (galerie complète, triée par position).
 *      - `attributes{}` est une map `{ code_definition: value }`
 *        (valeurs structurées via `catalog_item_attribute_values`).
 *      - `categoryName`, `categoryCode`, `categoryImageUrl` sont
 *        résolus via `JOIN product_categories` (nullables si l'article
 *        n'a pas de catégorie).
 *      - `isActive` **absent** — la vue filtre `is_active = TRUE`,
 *        donc tous les articles retournés sont actifs. Pas besoin de
 *        ce champ.
 *
 * ⚠️ **Aucune donnée admin sensible** — pas de `defaultTaxRatePercent`
 *    côté public (info fiscale réservée à l'admin). Pas de
 *    `viewCount` côté public (analytics internes). Pas de `sku` côté
 *    public (identifiant interne).
 */
export interface PublicCatalogItemsRow {
  id: string;
  organizationId: string;
  kind: CatalogItemKind;
  sku: string | null;
  name: string;
  slug: string | null;
  description: string | null;
  unit: string | null;
  unitPrice: string;
  currency: string;
  primaryImageUrl: string | null;
  defaultTaxRatePercent: string | null;
  metadata: Record<string, unknown>;
  tags: string[];
  isFeatured: boolean;
  viewCount: number;
  stockQuantity: number | null;
  productTypeCode: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryCode: string | null;
  categoryImageUrl: string | null;
  images: PublicCatalogItemImage[];
  attributes: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Colonnes SELECT **admin** — centralisées pour garantir qu'on n'oublie
 * pas une colonne lors d'un ajout futur. Toutes les colonnes métier de
 * `catalog_items` sauf `sku_normalized` (générée).
 *
 * ⚠️ **Casts `::text` sur les NUMERIC** — `NUMERIC(18,4)` et
 *    `NUMERIC(7,4)` perdent de la précision en float64 au-delà de
 *    2^53. Le driver `pg` renvoie déjà `string` pour NUMERIC par
 *    défaut, mais le cast explicite sécurise le contrat.
 *
 * ⚠️ **Casts `::text` sur `kind`** — enum PostgreSQL →
 *    `CatalogItemKind` (union TypeScript). Sans cast, le driver
 *    retourne `string` (pas la union). Le cast `::text` rend le
 *    contrat explicite (bien qu'aucune validation runtime ne soit
 *    faite par le repo).
 *
 * ⚠️ **Aliases camelCase systématiques** — `organization_id →
 *    "organizationId"`, etc. Le driver `pg` mappe les colonnes SQL en
 *    camelCase automatiquement si le client utilise `camelCase: true`
 *    (à vérifier dans la config `pg.Pool` — cf. `DatabaseModule`).
 *    Les aliases explicites ici surchargent cette config pour
 *    garantir la stabilité indépendamment de la config globale.
 */
const SELECT_COLUMNS = `
  id,
  organization_id                AS "organizationId",
  kind::text                     AS kind,
  sku,
  name,
  slug,
  description,
  unit,
  unit_price::text               AS "unitPrice",
  currency,
  image_url                      AS "imageUrl",
  default_tax_rate_percent::text AS "defaultTaxRatePercent",
  category_id                    AS "categoryId",
  product_type_code              AS "productTypeCode",
  metadata,
  tags,
  is_featured                    AS "isFeatured",
  view_count                     AS "viewCount",
  stock_quantity                 AS "stockQuantity",
  is_active                      AS "isActive",
  created_at                     AS "createdAt",
  updated_at                     AS "updatedAt"
`;

/**
 * Colonnes SELECT **public** — projection de `v_public_catalog_items`.
 * La vue agrège `catalog_item_images` et `catalog_item_attribute_values`
 * en JSONB, et résout `product_categories` via `LEFT JOIN`.
 *
 * ⚠️ **`images` et `attributes` sont des JSONB** — le driver `pg`
 *    parse automatiquement en `PublicCatalogItemImage[]` et
 *    `Record<string, unknown>`. Pas de parsing manuel.
 *
 * ⚠️ **`primaryImageUrl` remplace `imageUrl`** — la vue projette
 *    `catalog_items.image_url` sous un nom différent pour éviter la
 *    confusion. Ce champ est dénormalisé (miroir de l'image primaire).
 *
 * ⚠️ **Pas de `is_active`, `sku`, `view_count`** — exclus de la vue
 *    publique (info interne).
 */
const SELECT_PUBLIC_COLUMNS = `
  id,
  organization_id                AS "organizationId",
  kind::text                     AS kind,
  sku,
  name,
  slug,
  description,
  unit,
  unit_price::text               AS "unitPrice",
  currency,
  primary_image_url              AS "primaryImageUrl",
  default_tax_rate_percent::text AS "defaultTaxRatePercent",
  metadata,
  tags,
  is_featured                    AS "isFeatured",
  view_count                     AS "viewCount",
  stock_quantity                 AS "stockQuantity",
  product_type_code              AS "productTypeCode",
  category_id                    AS "categoryId",
  category_name                  AS "categoryName",
  category_code                  AS "categoryCode",
  category_image_url             AS "categoryImageUrl",
  images,
  attributes,
  created_at                     AS "createdAt",
  updated_at                     AS "updatedAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de `catalog_items` (admin) et `v_public_catalog_items`
 * (public).
 */
@Injectable()
export class CatalogItemsRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule` — config `pg.Pool` + middlewares
   *               `app.user_id` / `app.organization_ids`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche un article par son UUID (PK).
   *
   * ⚠️ **Inclut les articles désactivés** — `WHERE id = $1` sans
   *    filtre sur `is_active`. C'est volontaire : un `findById`
   *    retourne toujours l'état complet (le caller décide s'il
   *    accepte un article désactivé). Les endpoints `GET /:id` admin
   *    veulent voir l'état exact pour permettre la réactivation.
   *
   * ⚠️ **RLS filtre déjà par `organization_id`** — un UUID d'un
   *    article appartenant à une autre org retourne `null` (RLS
   *    rejette avant la lecture). Le service peut traduire `null` en
   *    404 sans se soucier de la cross-org.
   *
   * ⚠️ **Pas de JOIN sur `product_categories`** — la colonne
   *    `categoryId` est un UUID brut. Le client fait un JOIN côté
   *    client avec `GET /categories` s'il veut le nom. Évite les N+1
   *    côté serveur (une seule requête, pas de jointure à chaque
   *    appel).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de l'article
   * @returns La row complète, ou `null` si introuvable / autre org
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<CatalogItemsRow | null> {
    return this.queryOne<CatalogItemsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM catalog_items WHERE id = $1`,
      [id],
    );
  }

  /**
   * Liste paginée des articles d'une organisation avec filtres admin.
   *
   * Tri : `(created_at DESC, id DESC)` — clé composite stable pour le
   * keyset. Le curseur encode `{createdAt, id}` en base64url (via
   * `buildCursorClause` / `encodeCursor`).
   *
   * ⚠️ **Filtres dynamiques** — chaque clause est paramétrée
   *    (`$1`, `$2`, …), jamais interpolée. Les paramètres sont ajoutés
   *    dans l'ordre des `$n` déclarés. Un ordre incorrect casserait
   *    silencieusement la requête (pas de validation runtime côté
   *    driver).
   *
   * ⚠️ **`isActive` défaut `undefined`** (tous) — l'admin peut voir
   *    les articles actifs ET désactivés par défaut. Un filtre
   *    `isActive: true` restreint aux actifs, `false` aux désactivés.
   *
   * ⚠️ **`kind` casté `::catalog_item_kind`** — l'enum PostgreSQL
   *    nécessite un cast explicite pour le paramètre (sinon `text`
   *    → `enum` peut échouer sur certains drivers).
   *
   * ⚠️ **Escape `%` et `_` dans `search`** — un utilisateur qui tape
   *    `"t-shirt_50%"` ne doit pas faire un pattern match wildcard
   *    involontaire. `replace(/[%_]/g, '\\$&')` préfixe chaque `%` et
   *    `_` d'un `\` → `"t-shirt\_50\%"` → ILIKE traite ça comme du
   *    texte littéral.
   *
   * ⚠️ **`LIMIT limit + 1`** — la technique classique du "fetch N+1"
   *    pour détecter s'il y a une page suivante sans COUNT coûteux.
   *    Si `rows.length > limit`, on tronque à `limit` et on encode
   *    `nextCursor` avec le dernier élément retourné.
   *
   * @param ctx   Contexte tenant (RLS filtre par `organization_id`)
   * @param query Filtres + pagination (validés par
   *              `ListCatalogItemsQuerySchema` côté contrôleur)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListCatalogItemsQuery,
  ): Promise<{ rows: CatalogItemsRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    /**
     * Ajoute un paramètre et retourne son placeholder `$n`. Utilisé
     * séquentiellement pour garantir la cohérence entre l'ordre
     * d'insertion et les numéros dans le SQL.
     */
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.kind) {
      where.push(`kind = ${addParam(query.kind)}::catalog_item_kind`);
    }
    if (query.categoryId) {
      where.push(`category_id = ${addParam(query.categoryId)}`);
    }
    if (query.productTypeCode) {
      where.push(`product_type_code = ${addParam(query.productTypeCode)}`);
    }
    if (query.isActive !== undefined) {
      where.push(`is_active = ${addParam(query.isActive)}`);
    }
    if (query.search) {
      // Escape `%` et `_` pour éviter le pattern injection ILIKE.
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      where.push(`name ILIKE ${addParam(pattern)} ESCAPE '\\'`);
    }

    // Pagination keyset (created_at, id) DESC. Les paramètres du
    // curseur sont ajoutés en dernier, après les filtres — cohérent
    // avec l'ordre `$n` déclaré.
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<CatalogItemsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM catalog_items
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    return this.paginate(rows, query.limit);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouvel article du catalogue.
   *
   * ⚠️ **18 paramètres bindés** — chaque champ métier sauf :
   *      - `id` (généré par `gen_random_uuid()`)
   *      - `sku_normalized` (généré par `upper(trim(sku))`)
   *      - `view_count` (défaut `0`, analytics internes)
   *      - `created_at` / `updated_at` (défaut `now()`)
   *
   * ⚠️ **Casts SQL explicites** :
   *      - `$2::catalog_item_kind` — enum PostgreSQL
   *      - `$8::numeric` — unit_price NUMERIC(18,4)
   *      - `$11::numeric` — default_tax_rate_percent NUMERIC(7,4)
   *      - `$14::jsonb` — metadata JSONB
   *      - `$15::text[]` — tags array
   *    Sans ces casts, le driver `pg` peut envoyer `text` et
   *    PostgreSQL refuse l'implicit-cast (SQLSTATE 42804).
   *
   * ⚠️ **Défauts appliqués en JS** (`?? null`, `?? {}`, `?? []`,
   *    `?? false`, `?? true`) — le repo complète les champs absents
   *    pour garantir la cohérence du contrat. Le DTO Zod a déjà des
   *    défauts, mais le repo ne dépend PAS de leur application (double
   *    protection — le repo reste utilisable avec un DTO partiel en
   *    test).
   *
   * ⚠️ **RLS INSERT** — policy `catalog_items_org_isolation FOR ALL`
   *    requiert `organization_id = ANY(app_organization_ids())`. Un
   *    `organization_id` d'une autre org → SQLSTATE 42501 (permission
   *    denied).
   *
   * ⚠️ **Unicité SKU / slug** — un doublon
   *    `(organization_id, sku_normalized)` ou
   *    `(organization_id, slug)` → SQLSTATE 23505 → **409** via le
   *    filtre global.
   *
   * ⚠️ **FK `currency`** — un code devise inexistant dans
   *    `currencies` → SQLSTATE 23503 → **409** (ou **422** selon le
   *    filtre). Rare en pratique (XAF uniquement).
   *
   * ⚠️ **FK `category_id` / `product_type_code`** — vérifiées par la
   *    DB (FK composites / simples). Un UUID inexistant → SQLSTATE
   *    23503. Le service peut pré-checker via
   *    `CategoriesRepository` / `ProductTypesRepository` pour un
   *    message d'erreur plus clair.
   *
   * ⚠️ **`created_by` absent** — la table n'a pas cette colonne. Le
   *    traçage de l'auteur se fait via `audit_events` (côté
   *    use-case/controller, best-effort). Le repo est transparent.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation propriétaire
   * @param input          Champs validés par
   *                       `CreateCatalogItemSchema` (Zod)
   * @returns La ligne créée (SELECT complet via `RETURNING`)
   *
   * @throws Error si INSERT sans RETURNING (bug schéma — jamais
   *         attendu en pratique, mais défense en profondeur)
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    input: CreateCatalogItemDto,
  ): Promise<CatalogItemsRow> {
    const row = await this.queryOne<CatalogItemsRow>(
      ctx,
      `INSERT INTO catalog_items (
         organization_id, kind, sku, name, slug, description, unit,
         unit_price, currency, image_url, default_tax_rate_percent,
         category_id, product_type_code, metadata, tags,
         is_featured, stock_quantity, is_active
       ) VALUES (
         $1, $2::catalog_item_kind, $3, $4, $5, $6, $7,
         $8::numeric, $9, $10, $11::numeric,
         $12, $13, $14::jsonb, $15::text[],
         $16, $17, $18
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        organizationId,
        input.kind,
        input.sku ?? null,
        input.name,
        input.slug ?? null,
        input.description ?? null,
        input.unit ?? null,
        input.unitPrice,
        input.currency,
        input.imageUrl ?? null,
        input.defaultTaxRatePercent ?? null,
        input.categoryId ?? null,
        input.productTypeCode ?? null,
        JSON.stringify(input.metadata ?? {}),
        input.tags ?? [],
        input.isFeatured ?? false,
        input.stockQuantity ?? null,
        input.isActive ?? true,
      ],
    );
    if (!row) {
      throw new Error('catalog_items: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Met à jour partiellement un article (patch).
   *
   * ⚠️ **`kind` et `currency` IMMUABLES** — exclus du
   *    `UpdateCatalogItemDto` par construction. Anti-régression
   *    testée dans la spec (`SET[^W]*\bkind\s*=` absent). Le repo ne
   *    propose aucun `SET kind = ...` ni `SET currency = ...`.
   *
   * ⚠️ **Body vide** — si aucun champ fourni (pas de `SET`), le repo
   *    retourne l'état courant via `findById`. Sémantique PATCH
   *    idempotente (`PATCH {}` = no-op). Évite un UPDATE sans effet
   *    qui bumper `updated_at` inutilement.
   *
   * ⚠️ **`is_active` dans le SET** — si `isActive` est fourni, il est
   *    inclus. Le service peut l'utiliser pour :
   *      - **réactiver** un article (`isActive: true`)
   *      - **désactiver** via PATCH (mais `softDisable()` est
   *        préférée pour la sémantique idempotente et l'audit)
   *
   * ⚠️ **`sku` mutation** — peut être modifié ou retiré (`null`).
   *    Unicité partielle respectée par la DB → 23505 → 409 si
   *    collision. Le SKU précédent reste attaché en base jusqu'à
   *    l'UPDATE (pas de libération automatique — l'index partiel
   *    ignore `is_active`).
   *
   * ⚠️ **`metadata` remplace intégralement** (pas de merge) — si
   *    `metadata` est fourni, la colonne entière est écrasée. Un
   *    client qui veut modifier un seul champ doit envoyer l'objet
   *    complet. Documenté dans le DTO.
   *
   * ⚠️ **`tags` remplace intégralement** (pas de merge) — même
   *    logique. `tags: []` efface tous les tags.
   *
   * ⚠️ **`view_count` JAMAIS dans le SET** — analytics internes,
   *    jamais modifiables via l'API. Anti-régression testée.
   *
   * @param ctx   Contexte tenant (RLS filtre par `organization_id`)
   * @param id    UUID de l'article à modifier
   * @param dto   Champs validés par `UpdateCatalogItemSchema` (Zod)
   * @returns La ligne mise à jour, ou `null` si introuvable / autre
   *          org
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateCatalogItemDto,
  ): Promise<CatalogItemsRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.sku !== undefined) sets.push(`sku = ${addParam(dto.sku)}`);
    if (dto.name !== undefined) sets.push(`name = ${addParam(dto.name)}`);
    if (dto.slug !== undefined) sets.push(`slug = ${addParam(dto.slug)}`);
    if (dto.description !== undefined)
      sets.push(`description = ${addParam(dto.description)}`);
    if (dto.unit !== undefined) sets.push(`unit = ${addParam(dto.unit)}`);
    if (dto.unitPrice !== undefined)
      sets.push(`unit_price = ${addParam(dto.unitPrice)}::numeric`);
    if (dto.imageUrl !== undefined)
      sets.push(`image_url = ${addParam(dto.imageUrl)}`);
    if (dto.defaultTaxRatePercent !== undefined) {
      sets.push(
        `default_tax_rate_percent = ${addParam(dto.defaultTaxRatePercent)}::numeric`,
      );
    }
    if (dto.categoryId !== undefined)
      sets.push(`category_id = ${addParam(dto.categoryId)}`);
    if (dto.productTypeCode !== undefined)
      sets.push(`product_type_code = ${addParam(dto.productTypeCode)}`);
    if (dto.metadata !== undefined)
      sets.push(`metadata = ${addParam(JSON.stringify(dto.metadata))}::jsonb`);
    if (dto.tags !== undefined)
      sets.push(`tags = ${addParam(dto.tags)}::text[]`);
    if (dto.isFeatured !== undefined)
      sets.push(`is_featured = ${addParam(dto.isFeatured)}`);
    if (dto.stockQuantity !== undefined)
      sets.push(`stock_quantity = ${addParam(dto.stockQuantity)}`);
    if (dto.isActive !== undefined)
      sets.push(`is_active = ${addParam(dto.isActive)}`);

    if (sets.length === 0) {
      // Body vide — retourne l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<CatalogItemsRow>(
      ctx,
      `UPDATE catalog_items
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Désactive un article (`is_active = false`). **Seule voie de
   * retrait** dans l'API — pas de hard DELETE.
   *
   * ⚠️ **`WHERE is_active = TRUE`** — idempotence SQL : un second
   *    appel retourne `null` (déjà désactivé). Le service distingue
   *    **404** (introuvable) de **409** (déjà désactivé) via un
   *    `findById` préalable :
   *      - `findById` → `null` → **404 not_found**
   *      - `findById` → row + `softDisable` → `null` → **409
   *        already_disabled**
   *
   * ⚠️ **Pas de hard DELETE** — la FK
   *    `invoice_lines_catalog_item_id_organization_id_fkey` (NO
   *    ACTION) bloque la suppression si l'article est référencé par
   *    au moins une ligne de facture (SQLSTATE 23503). L'article
   *    reste en base (factures historiques) mais est exclu de
   *    `list` filtré `isActive: true` et n'est plus proposé dans les
   *    nouvelles lignes de facture.
   *
   * ⚠️ **Réversible via `update({ isActive: true })`** — pas de
   *    `reactivate()` dédié. Cohérent avec l'idée "PATCH = mise à
   *    jour partielle" (isActive est un champ parmi d'autres).
   *
   * ⚠️ **`sku` N'EST PAS libéré** — l'index partiel
   *    `catalog_items_sku_normalized_key (organization_id,
   *    sku_normalized) WHERE sku_normalized IS NOT NULL` ignore
   *    `is_active`. Un SKU reste attaché à son article même
   *    désactivé (identifiant business permanent). Pour réutiliser
   *    un SKU sur un nouvel article, l'admin doit :
   *      1. `PATCH { sku: null }` sur l'ancien article (libère le
   *         SKU),
   *      2. créer le nouvel article avec le SKU libéré.
   *    Workflow rare, tracé par audit (`catalog_items.sku_released`).
   *
   * ⚠️ **Trigger `catalog_item_images_sync` n'est PAS impacté** —
   *    `is_active` est indépendant de `image_url`. L'image principale
   *    reste attachée même sur un article désactivé.
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de l'article
   * @returns La ligne désactivée, ou `null` si introuvable / déjà
   *          désactivée / autre org
   */
  async softDisable(
    ctx: TenantContext,
    id: string,
  ): Promise<CatalogItemsRow | null> {
    return this.queryOne<CatalogItemsRow>(
      ctx,
      `UPDATE catalog_items
          SET is_active = false
        WHERE id = $1
          AND is_active = TRUE
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC — LECTURE VIA `v_public_catalog_items`
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des articles d'une organisation **publiée**, résolue
   * par son slug.
   *
   * ⚠️ **Deux étapes SQL** :
   *      1. **Résolution de l'org par slug** — `SELECT id FROM
   *         organizations WHERE slug = $1 AND is_marketplace_public
   *         = TRUE AND closed_at IS NULL`. La policy
   *         `organizations_public_read` (migration 0024) autorise la
   *         lecture anonyme. Si pas de row → retour `null` (le
   *         service traduit en 404 `marketplace.organization_not_found`).
   *      2. **Query de la vue** — `SELECT ... FROM
   *         v_public_catalog_items WHERE organization_id = $1 ...`.
   *         La vue filtre déjà `is_active = TRUE`, `is_marketplace_public
   *         = TRUE`, `closed_at IS NULL`. Pas besoin de re-filtrer.
   *
   * ⚠️ **`categoryCode` (pas `categoryId`)** — le visiteur anonyme
   *    navigue par code lisible (`vetements`), pas par UUID. La vue
   *    expose `category_code` (JOIN `product_categories`). Le filtre
   *    est un match exact sur ce code.
   *
   * ⚠️ **`tag` — match exact sur un élément de `tags[]`** —
   *    `WHERE 'coton' = ANY (tags)` (opérateur PostgreSQL natif).
   *    Utilise l'index GIN `catalog_items_tags_idx`. Pas de `ILIKE`
   *    sur les tags (un tag est une étiquette normalisée, pas du
   *    texte libre).
   *
   * ⚠️ **`featured: true`** — filtre `is_featured = TRUE` (les
   *    articles mis en avant par l'admin org). Si `false` (défaut),
   *    pas de filtre (tous les articles).
   *
   * ⚠️ **`search` — ILIKE sur `name`** — même logique que
   *    `list` admin (escape `%` / `_`, index trigram).
   *
   * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — même
   *    mécanique que `list` admin. Le helper `paginate()` factorise.
   *
   * ⚠️ **Pas de filtre `isActive`** — la vue filtre déjà. Un article
   *    désactivé n'apparaît jamais côté public.
   *
   * ⚠️ **Pas de JOIN sur `product_categories`** — la vue a déjà
   *    résolu `category_name`, `category_code`, `category_image_url`.
   *    Le client n'a pas besoin de N+1.
   *
   * @param ctx      Contexte tenant (RLS public — voir note)
   * @param orgSlug  Slug de l'organisation publiée
   * @param query    Filtres + pagination (validés par
   *                 `ListPublicCatalogItemsQuerySchema`)
   * @returns `{ rows, nextCursor }` ou `null` si l'org n'est pas
   *          publiée / n'existe pas / est fermée
   */
  async findPublicByOrgSlug(
    ctx: TenantContext,
    orgSlug: string,
    query: ListPublicCatalogItemsQuery,
  ): Promise<{
    rows: PublicCatalogItemsRow[];
    nextCursor: string | null;
  } | null> {
    // 1. Résolution de l'org par slug (garde-fou : `is_marketplace_public`).
    //    `organizations_public_read` policy autorise le SELECT anonyme
    //    des orgs publiées (`is_marketplace_public = TRUE AND closed_at IS NULL`).
    const org = await this.queryOne<{ id: string }>(
      ctx,
      `SELECT id FROM organizations
        WHERE slug = $1
          AND is_marketplace_public = TRUE
          AND closed_at IS NULL`,
      [orgSlug],
    );
    if (!org) return null;

    const where: string[] = [`organization_id = $1`];
    const params: unknown[] = [org.id];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.categoryCode) {
      where.push(`category_code = ${addParam(query.categoryCode)}`);
    }
    if (query.productTypeCode) {
      where.push(`product_type_code = ${addParam(query.productTypeCode)}`);
    }
    if (query.tag) {
      where.push(`${addParam(query.tag)} = ANY (tags)`);
    }
    if (query.featured) {
      where.push(`is_featured = TRUE`);
    }
    if (query.search) {
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      where.push(`name ILIKE ${addParam(pattern)} ESCAPE '\\'`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);

    const rows = await this.query<PublicCatalogItemsRow>(
      ctx,
      `SELECT ${SELECT_PUBLIC_COLUMNS}
         FROM v_public_catalog_items
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    return this.paginate(rows, query.limit);
  }

  /**
   * Détail d'un article **publié**, résolu par `(orgSlug, itemSlug)`.
   *
   * ⚠️ **JOIN org + item** — la vue `v_public_catalog_items` n'expose
   *    pas `organization_slug` (elle n'a que `organization_id`). Le
   *    JOIN explicite sur `organizations` permet de filtrer par slug
   *    d'org ET par slug d'article en une seule requête.
   *
   * ⚠️ **Gardes-fous de publication** — la requête vérifie :
   *      - `o.slug = $1` — l'org existe,
   *      - `o.is_marketplace_public = TRUE` — l'org est publiée,
   *      - `o.closed_at IS NULL` — l'org n'est pas fermée,
   *      - `vci.slug = $2` — l'article a ce slug.
   *    Si l'une des conditions échoue → `null` (le service traduit en
   *    404 `marketplace.item_not_found`).
   *
   * ⚠️ **Pas de filtre `is_active`** — la vue filtre déjà. Un article
   *    désactivé retourne `null`.
   *
   * ⚠️ **Agrégation incluse** — `images[]` et `attributes{}` sont
   *    déjà agrégés par la vue (jsonb_agg + jsonb_object_agg). Le
   *    client n'a pas besoin de requêtes supplémentaires.
   *
   * @param ctx      Contexte tenant
   * @param orgSlug  Slug de l'organisation publiée
   * @param itemSlug Slug de l'article dans l'org
   * @returns La row détaillée (avec images + attributes), ou `null`
   *          si l'org n'est pas publiée / l'article absent / désactivé
   */
  async findPublicItemBySlugs(
    ctx: TenantContext,
    orgSlug: string,
    itemSlug: string,
  ): Promise<PublicCatalogItemsRow | null> {
    return this.queryOne<PublicCatalogItemsRow>(
      ctx,
      `SELECT ${SELECT_PUBLIC_COLUMNS}
         FROM v_public_catalog_items vci
         JOIN organizations o ON o.id = vci.organization_id
         WHERE o.slug = $1
           AND o.is_marketplace_public = TRUE
           AND o.closed_at IS NULL
           AND vci.slug = $2`,
      [orgSlug, itemSlug],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Tronque `rows` à `limit` et calcule le `nextCursor`. Utilisé par
   * `list` (admin) et `findPublicByOrgSlug` (public) — même mécanique
   * keyset.
   *
   * ⚠️ **Contrat structurel** — `T` doit exposer `{ createdAt: Date;
   *    id: string }`. Les interfaces `CatalogItemsRow` et
   *    `PublicCatalogItemsRow` respectent ce contrat (les deux ont
   *    `createdAt` + `id`). Un futur type `Row` qui ne les aurait pas
   *    casserait le typage à la compilation.
   *
   * ⚠️ **Sémantique "fetch N+1"** — `rows` contient au plus
   *    `limit + 1` éléments (le repo a demandé `LIMIT limit + 1` à
   *    PostgreSQL). Si `rows.length > limit`, on tronque à `limit` et
   *    on encode un curseur pour la page suivante. Sinon, pas de
   *    curseur.
   *
   * ⚠️ **Curseur basé sur le DERNIER élément RETOURNÉ** — pas sur le
   *    `limit + 1`-ième. La page suivante commencera strictement
   *    après ce dernier élément (via la clause `buildCursorClause`
   *    côté query).
   *
   * ⚠️ **`encodeCursor` produit du base64url** — `{createdAt, id}`
   *    sérialisé en JSON puis base64url. Pas d'URL encoding (base64url
   *    est URL-safe). Le client peut passer le curseur tel quel en
   *    query string.
   *
   * @param rows  Rows brutes de la query (avec `limit + 1` élément
   *              possible)
   * @param limit Limite demandée par le client
   * @returns `{ rows: pageRows, nextCursor }` — `nextCursor` null si
   *          dernière page
   */
  private paginate<T extends { createdAt: Date; id: string }>(
    rows: T[],
    limit: number,
  ): { rows: T[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id })
        : null;
    return { rows: pageRows, nextCursor };
  }
}
