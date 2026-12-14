/**
 * Dépôt des définitions globales de catégories et de leurs associations
 * organisationnelles. Les requêtes utilisent `TenantContextRunner`; la RLS
 * autorise la lecture des définitions globales, limite les sélections à
 * l'organisation courante et réserve les mutations à la plateforme.
 *
 * Les listes organisationnelles joignent `organization_product_categories`;
 * les écritures catalogue sont protégées en plus par la FK composite vers
 * cette table. Les catégories partagées gardent un code immuable et une
 * hiérarchie contrôlée par le service et les gardes de sélection SQL.
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateCategoryDto,
  GetCategoryTreeQuery,
  ListCategoriesQuery,
  UpdateCategoryDto,
} from './categories.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `product_categories` — projection complète
 * (camelCase). Utilisée par `findById`, `list`, `create`, `update`,
 * `softDisable`.
 *
 * ⚠️ **Pas de `depth`** — cette interface ne contient QUE les colonnes
 * persistées. Le champ `depth` est calculé par `findTreeFlat` (voir
 *    `CategoryNodeRow`).
 */
export interface CategoryRow {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  iconName: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Row typée retournée par `findTreeFlat` — `CategoryRow` enrichie du
 * `depth` (niveau depuis la racine, 1-indexé : racines = 1).
 *
 * ⚠️ **`depth` est calculé en SQL** (`1 AS depth` dans l'anchor, `+ 1`
 *    dans la partie récursive). Le service peut s'en servir pour
 *    l'indentation côté UI, ou simplement pour garantir l'ordre de
 *    construction de l'arbre (parents avant enfants).
 */
export interface CategoryNodeRow extends CategoryRow {
  depth: number;
}

/**
 * Colonnes SELECT admin — centralisées. Pas de cast particulier sur les
 * colonnes (aucun NUMERIC, aucun ENUM custom — `sort_order` est
 * `smallint`, `is_active` est `boolean`).
 */
const SELECT_COLUMNS = `
  id,
  parent_id       AS "parentId",
  code,
  name,
  description,
  image_url       AS "imageUrl",
  icon_name       AS "iconName",
  sort_order      AS "sortOrder",
  is_active       AS "isActive",
  created_at      AS "createdAt",
  updated_at      AS "updatedAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// CURSOR HELPERS (locaux au module — `(sort_order, name, id)`)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Encode un curseur `{so, n, i}` (= `{sortOrder, name, id}`) en
 * base64url. Format aligné sur le module `attributes`.
 *
 * ⚠️ **Différent de `common/pagination/cursor.ts`** — ce helper gère
 *    un tri 3-tuple `(sort_order, name, id)`, pas `(created_at, id)`.
 *    Chaque module qui a besoin d'un tri différent définit son propre
 *    helper (le module `attributes` a `encodeDefinitionCursor`).
 *
 * @param sortOrder Ordre de tri stable de la catégorie.
 * @param name Nom de la catégorie, deuxième clé de tri.
 * @param id UUID, dernier départage du tri keyset.
 * @returns Curseur JSON encodé en base64url, à transmettre tel quel.
 */
export function encodeCategoryCursor(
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
 *    évite un 500.
 *
 * @param cursor Curseur fourni par le client; `undefined` signifie première
 *               page.
 * @returns Triplet de pagination décodé ou `null` si absent/invalide.
 */
export function decodeCategoryCursor(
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
 * Dépôt SQL de `product_categories`.
 */
@Injectable()
export class CategoriesRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une catégorie par son UUID (PK).
   *
   * ⚠️ **Inclut les catégories désactivées** — `WHERE id = $1` sans
   *    filtre sur `is_active`. Le caller décide s'il accepte une
   *    catégorie désactivée. Les endpoints `GET /:id` admin veulent
   *    voir l'état exact pour permettre la réactivation.
   *
   * Si `organizationId` est fourni, la catégorie n'est retournée que si
   * l'organisation l'a sélectionnée.
   *
   * @param ctx Contexte RLS
   * @param id  UUID de la catégorie
   * @param organizationId Portée optionnelle; si présente, la catégorie doit
   *                       être sélectionnée par cette organisation.
   * @returns La row complète, ou `null` si introuvable / autre org
   */
  async findById(
    ctx: TenantContext,
    id: string,
    organizationId?: string,
  ): Promise<CategoryRow | null> {
    const selectColumns = organizationId
      ? `${SELECT_COLUMNS},
         (
           SELECT COUNT(*)::integer
             FROM catalog_items ci
            WHERE ci.category_id = product_categories.id
              AND ci.organization_id = $2
              AND ci.is_active = TRUE
         ) AS "productCount"`
      : SELECT_COLUMNS;
    const selectionFilter = organizationId
      ? `AND EXISTS (
           SELECT 1
             FROM organization_product_categories selected
            WHERE selected.category_id = product_categories.id
              AND selected.organization_id = $2
         )`
      : '';
    return this.queryOne<CategoryRow>(
      ctx,
      `SELECT ${selectColumns}
         FROM product_categories
        WHERE id = $1
          ${selectionFilter}`,
      organizationId ? [id, organizationId] : [id],
    );
  }

  /**
   * Liste paginée des catégories avec filtres.
   *
   * Tri : `(sort_order ASC, name ASC, id ASC)` — pagination keyset 3-tuple.
   *
   * ⚠️ **`parentId` — 3 états** :
   *      - `undefined` → pas de filtre (toutes les catégories)
   *      - `null` → uniquement les racines (`parent_id IS NULL`)
   *      - `uuid` → enfants directs de cette catégorie
   *    La distinction `undefined` vs `null` est critique — gérée par
   *    `!== undefined` puis `=== null` dans le code.
   *
   * ⚠️ **`search` — ILIKE sur `name` ET `code`** — deux conditions
   *    `ILIKE` combinées par `OR`, pattern échappé (`%` → `\%`,
   *    `_` → `\_`). Un utilisateur qui tape `"vet_50%"` ne doit pas
   *    faire un pattern match wildcard involontaire.
   *
   * ⚠️ **`isActive` défaut `undefined`** (toutes) — le service applique
   *    le défaut `actives seulement` s'il le souhaite (cf. JSDoc du
   *    DTO). Le repo retourne tout si non filtré.
   *
   * @param ctx   Contexte RLS
   * @param query Filtres + pagination (validés par
   *              `ListCategoriesQuerySchema`)
   * @param organizationId Si fourni, limite aux catégories sélectionnées
   *                       par cette organisation; absent pour la plateforme.
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListCategoriesQuery,
    organizationId?: string,
  ): Promise<{ rows: CategoryRow[]; nextCursor: string | null }> {
    return this.listWithSelection(ctx, query, organizationId, 'selected');
  }

  /**
   * Liste les catégories globales non sélectionnées par l'organisation et
   * dont le parent est sélectionné, avec les mêmes filtres et la même
   * pagination keyset que `list`.
   *
   * @param ctx Contexte RLS de l'organisation.
   * @param query Filtres et paramètres de pagination validés.
   * @param organizationId UUID de l'organisation pour laquelle calculer la
   *                       disponibilité.
   * @returns `{ rows, nextCursor }`; les catégories inactives sont exclues
   *          par le service lorsque `isActive` est absent.
   */
  async listAvailable(
    ctx: TenantContext,
    query: ListCategoriesQuery,
    organizationId: string,
  ): Promise<{ rows: CategoryRow[]; nextCursor: string | null }> {
    return this.listWithSelection(ctx, query, organizationId, 'available');
  }

  /**
   * Implémente les listes du référentiel en ajoutant, selon `selection`,
   * la condition de sélection de l'organisation. Si `organizationId` est
   * absent, retourne les lignes globales sans jointure de sélection.
   *
   * @param ctx Contexte RLS de la requête.
   * @param query Filtres métier et pagination.
   * @param organizationId Portée organisationnelle; absent pour la plateforme.
   * @param selection `selected` pour les catégories choisies, `available`
   *                  pour les catégories encore sélectionnables.
   * @returns Lignes de la page et curseur de continuation éventuel.
   */
  private async listWithSelection(
    ctx: TenantContext,
    query: ListCategoriesQuery,
    organizationId: string | undefined,
    selection: 'selected' | 'available',
  ): Promise<{ rows: CategoryRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    let organizationParam: string | undefined;

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (organizationId) {
      organizationParam = addParam(organizationId);
      where.push(
        selection === 'selected'
          ? `EXISTS (
               SELECT 1
                 FROM organization_product_categories selected
                WHERE selected.category_id = product_categories.id
                  AND selected.organization_id = ${organizationParam}
             )`
          : `NOT EXISTS (
               SELECT 1
                 FROM organization_product_categories selected
                WHERE selected.category_id = product_categories.id
                  AND selected.organization_id = ${organizationParam}
             )
             AND (
               parent_id IS NULL
               OR EXISTS (
                 SELECT 1
                   FROM organization_product_categories selected_parent
                  WHERE selected_parent.category_id = product_categories.parent_id
                    AND selected_parent.organization_id = ${organizationParam}
               )
             )`,
      );
    }

    // parentId : 3 états (undefined / null / uuid).
    if (query.parentId !== undefined) {
      if (query.parentId === null) {
        where.push('parent_id IS NULL');
      } else {
        where.push(`parent_id = ${addParam(query.parentId)}`);
      }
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

    const cursor = decodeCategoryCursor(query.cursor);
    if (cursor) {
      const soParam = addParam(cursor.sortOrder);
      const nParam = addParam(cursor.name);
      const iParam = addParam(cursor.id);
      where.push(`(sort_order, name, id) > (${soParam}, ${nParam}, ${iParam})`);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const productCountColumn = organizationParam
      ? `,
         (
           SELECT COUNT(*)::integer
             FROM catalog_items ci
            WHERE ci.category_id = product_categories.id
              AND ci.organization_id = ${organizationParam}
              AND ci.is_active = TRUE
         ) AS "productCount"`
      : '';

    const rows = await this.query<CategoryRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}${productCountColumn}
         FROM product_categories
         ${whereSql}
         ORDER BY sort_order ASC, name ASC, id ASC
         LIMIT ${limitParam}`,
      params,
    );

    return this.paginate(rows, query.limit);
  }

  /**
   * Retourne l'arbre global ou l'arbre des catégories sélectionnées par une
   * organisation, à plat (une ligne par catégorie avec sa profondeur).
   *
   * ⚠️ **`WITH RECURSIVE`** — anchor sur les racines (`parent_id IS
   *    NULL`), puis récursion sur les enfants (`JOIN tree t ON
   *    t.id = c.parent_id`). Le `depth` est calculé (`1 AS depth`
   *    dans l'anchor, `t.depth + 1` dans la partie récursive).
   *
   * ⚠️ **`maxDepth`** — `WHERE t.depth < $2` stoppe la récursion à
   *    `maxDepth` niveaux. Un arbre pathologique (boucle accidentelle,
   *    données corrompues) ne peut pas faire exploser la mémoire.
   *
   * ⚠️ **`includeInactive`** — `WHERE ($3::boolean = TRUE OR
   *    is_active = TRUE)` filtre les catégories désactivées dans
   *    CHAQUE niveau (anchor + récursif). Un arbre avec
   *    `includeInactive = false` exclut les branches entièrement
   *    désactivées.
   *
   * ⚠️ **Tri `(depth ASC, sort_order ASC, name ASC, id ASC)`** — les
   *    parents apparaissent TOUJOURS avant leurs enfants. Le service
   *    peut construire l'arbre en un seul pass linéaire (pas de tri
   *    ou de retri côté JS).
   *
   * Le filtre organisationnel exige que chaque nœud soit sélectionné;
   * la base garantit que le parent est sélectionné avant l'enfant.
   *
   * @param ctx   Contexte RLS
   * @param query `{ includeInactive, maxDepth }` (validé par
   *              `GetCategoryTreeQuerySchema`)
   * @param organizationId Si fourni, chaque nœud de l'arbre doit être
   *                       sélectionné par cette organisation.
   * @returns Tableau plat trié par `(depth, sort_order, name, id)`.
   *          Vide si l'org n'a aucune catégorie.
   */
  async findTreeFlat(
    ctx: TenantContext,
    query: GetCategoryTreeQuery,
    organizationId?: string,
  ): Promise<CategoryNodeRow[]> {
    const rootProductCountColumn = organizationId
      ? `(
           SELECT COUNT(*)::integer
             FROM catalog_items ci
            WHERE ci.category_id = product_categories.id
              AND ci.organization_id = $3
              AND ci.is_active = TRUE
         ) AS "productCount"`
      : 'NULL::integer AS "productCount"';
    const childProductCountColumn = organizationId
      ? `(
           SELECT COUNT(*)::integer
             FROM catalog_items ci
            WHERE ci.category_id = c.id
              AND ci.organization_id = $3
              AND ci.is_active = TRUE
         ) AS "productCount"`
      : 'NULL::integer AS "productCount"';
    const selectionFilter = organizationId
      ? `AND EXISTS (
           SELECT 1
             FROM organization_product_categories selected
            WHERE selected.category_id = product_categories.id
              AND selected.organization_id = $3
         )`
      : '';
    const recursiveSelectionFilter = organizationId
      ? `AND EXISTS (
           SELECT 1
             FROM organization_product_categories selected
            WHERE selected.category_id = c.id
              AND selected.organization_id = $3
         )`
      : '';
    return this.query<CategoryNodeRow>(
      ctx,
      `WITH RECURSIVE tree AS (
         SELECT
           id,
           parent_id       AS "parentId",
           code,
           name,
           description,
           image_url       AS "imageUrl",
           icon_name       AS "iconName",
           sort_order      AS "sortOrder",
           is_active       AS "isActive",
           created_at      AS "createdAt",
           updated_at      AS "updatedAt",
           ${rootProductCountColumn},
           1 AS depth
         FROM product_categories
         WHERE parent_id IS NULL
           AND ($1::boolean = TRUE OR is_active = TRUE)
           ${selectionFilter}

         UNION ALL

         SELECT
           c.id,
           c.parent_id,
           c.code,
           c.name,
           c.description,
           c.image_url,
           c.icon_name,
           c.sort_order,
           c.is_active,
           c.created_at,
           c.updated_at,
           ${childProductCountColumn},
           t.depth + 1
         FROM product_categories c
         JOIN tree t ON t.id = c.parent_id
         WHERE t.depth < $2
           AND ($1::boolean = TRUE OR c.is_active = TRUE)
           ${recursiveSelectionFilter}
       )
       SELECT * FROM tree
       ORDER BY depth ASC, "sortOrder" ASC, name ASC, id ASC`,
      organizationId
        ? [query.includeInactive, query.maxDepth, organizationId]
        : [query.includeInactive, query.maxDepth],
    );
  }

  /**
   * Vérifie si définir `parentId = proposedParentId` sur
   * `categoryId` créerait un cycle.
   *
   * ⚠️ **Sémantique** — un cycle existe si `proposedParentId` est un
   *    **descendant** de `categoryId` (ou égal à `categoryId`). On
   *    remonte la chaîne des ancêtres depuis `proposedParentId`
   *    jusqu'à la racine ; si `categoryId` apparaît dans la chaîne, un
   *    cycle se formerait.
   *
   * ⚠️ **`WITH RECURSIVE` sur les ancêtres** — la récursion remonte
   *    `parent_id` : `JOIN chain c ON c.parent_id = p.id` (chaque
   *    ligne `p` est le parent de la ligne `c`). Profondeur bornée
   *    naturellement par la profondeur de l'arbre (typiquement < 10).
   *
   * ⚠️ **Utilisation côté service** — le service DOIT appeler cette
   *    méthode avant tout `update({ parentId })` non-null. Si le
   *    résultat est `true`, lever **422 `categories.cycle_detected`**
   *    AVANT l'UPDATE. Si `false`, l'UPDATE est sûr.
   *
   * ⚠️ **Cas `proposedParentId = categoryId`** — la chaîne commence
   *    par `categoryId`, donc le check retourne `true` immédiatement.
   *    Cohérent avec le CHECK DB `product_categories_no_self_parent`
   *    (qui rejetterait aussi cet UPDATE — double protection).
   *
   * ⚠️ **Cas `proposedParentId = null`** — promouvoir en racine. Ne
   *    peut jamais créer de cycle (une racine n'a pas d'ancêtre).
   *    Le caller ne devrait pas appeler `wouldCreateCycle` pour ce
   *    cas (retour immédiat côté service). Si appelé quand même avec
   *    `proposedParentId = null`, la chaîne est vide → retourne
   *    `false`. Comportement sans risque.
   *
   * @param ctx                Contexte tenant (RLS)
   * @param categoryId         UUID de la catégorie en cours de
   *                           modification (celle dont on change le
   *                           `parentId`)
   * @param proposedParentId   UUID du parent proposé (nouveau
   *                           `parentId` envisagé)
   * @returns `true` si l'UPDATE créerait un cycle (à rejeter),
   *          `false` sinon
   */
  async wouldCreateCycle(
    ctx: TenantContext,
    categoryId: string,
    proposedParentId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ wouldCycle: boolean }>(
      ctx,
      `WITH RECURSIVE chain AS (
         SELECT id, parent_id FROM product_categories WHERE id = $1
         UNION ALL
         SELECT p.id, p.parent_id FROM product_categories p
           JOIN chain c ON c.parent_id = p.id
       )
       SELECT EXISTS (SELECT 1 FROM chain WHERE id = $2) AS "wouldCycle"`,
      [proposedParentId, categoryId],
    );
    return row?.wouldCycle ?? false;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle catégorie.
   *
   * ⚠️ **8 paramètres bindés** — chaque champ métier sauf :
   *      - `id` (généré par `gen_random_uuid()`)
   *      - `created_at` / `updated_at` (défaut `now()`)
   *
   * Toutes les lignes de cette table sont des définitions globales; la RLS
   * réserve les insertions à l'administration plateforme.
   *
   * ⚠️ **Pas de cycle possible à la création** — la catégorie
   *    n'existe pas encore, elle ne peut pas être son propre ancêtre.
   *    Le service n'a pas besoin d'appeler `wouldCreateCycle` en
   *    create.
   *
   * @param ctx            Contexte tenant
   * @param input          Champs validés par `CreateCategorySchema`
   * @returns La ligne créée (SELECT complet via `RETURNING`)
   *
   * @throws Error si INSERT sans RETURNING (bug schéma)
   */
  async create(
    ctx: TenantContext,
    input: CreateCategoryDto,
  ): Promise<CategoryRow> {
    const row = await this.queryOne<CategoryRow>(
      ctx,
      `INSERT INTO product_categories (
         parent_id, code, name, description,
         image_url, icon_name, sort_order, is_active
       ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.parentId ?? null,
        input.code,
        input.name,
        input.description ?? null,
        input.imageUrl ?? null,
        input.iconName ?? null,
        input.sortOrder ?? 0,
        input.isActive ?? true,
      ],
    );
    if (!row) {
      throw new Error('product_categories: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Ajoute une sélection organisationnelle. Le conflit sur la clé primaire
   * composée est ignoré afin que l'état de sélection soit idempotent.
   *
   * @param ctx Contexte RLS de l'organisation.
   * @param organizationId UUID de l'organisation qui sélectionne.
   * @param categoryId UUID de la définition globale.
   * @param selectedBy UUID de l'utilisateur initiateur, ou `null` si absent.
   * @returns `void`; l'appelant recharge la catégorie pour composer le DTO
   *          HTTP de réponse.
   * @throws SQLSTATE 23514 si la catégorie est inactive ou son parent n'est
   *         pas sélectionné.
   * @throws SQLSTATE 23505 si le code est déjà sélectionné dans cette org.
   */
  async selectForOrganization(
    ctx: TenantContext,
    organizationId: string,
    categoryId: string,
    selectedBy: string | null,
  ): Promise<void> {
    await this.execute(
      ctx,
      `INSERT INTO organization_product_categories (
         organization_id, category_id, selected_by
       )
       VALUES ($1, $2, $3)
       ON CONFLICT (organization_id, category_id) DO NOTHING`,
      [organizationId, categoryId, selectedBy],
    );
  }

  /**
   * Supprime une sélection précise, sans supprimer la catégorie globale.
   *
   * @param ctx Contexte RLS de l'organisation.
   * @param organizationId UUID de l'organisation.
   * @param categoryId UUID de la catégorie globale à désélectionner.
   * @returns `true` si une ligne a été supprimée; `false` si aucune
   *          sélection correspondante n'existait.
   * @throws SQLSTATE 23514 si des sous-catégories sélectionnées dépendent
   *         encore de cette sélection.
   * @throws SQLSTATE 23503 si un article référence encore cette sélection.
   */
  async deselectForOrganization(
    ctx: TenantContext,
    organizationId: string,
    categoryId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ categoryId: string }>(
      ctx,
      `DELETE FROM organization_product_categories
        WHERE organization_id = $1
          AND category_id = $2
        RETURNING category_id AS "categoryId"`,
      [organizationId, categoryId],
    );
    return row !== null;
  }

  /**
   * Met à jour partiellement une catégorie.
   *
   * ⚠️ **`code` IMMUABLE** — exclu du `UpdateCategoryDto` par
   *    construction. Anti-régression testée dans la spec.
   *
   * ⚠️ **`parentId` — le service DOIT appeler `wouldCreateCycle`
   *    avant** si `parentId` est fourni et non-null (le repo ne
   *    l'appelle PAS automatiquement, conformément au DTO). Sinon,
   *    un cycle peut être créé et corrompre l'arbre (aucune protection
   *    DB contre les cycles).
   *
   * ⚠️ **Body vide** — si aucun champ fourni, retourne l'état courant
   *    via `findById`. Sémantique PATCH idempotente.
   *
   * ⚠️ **`parentId = null`** — promotion en racine. Sûr par rapport
   *    aux cycles (une racine n'a pas d'ancêtre), pas besoin
   *    d'appeler `wouldCreateCycle`.
   *
   * @param ctx   Contexte tenant (RLS)
   * @param id    UUID de la catégorie à modifier
   * @param dto   Champs validés par `UpdateCategorySchema`
   * @returns La ligne mise à jour, ou `null` si introuvable / autre
   *          org
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateCategoryDto,
  ): Promise<CategoryRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.name !== undefined) sets.push(`name = ${addParam(dto.name)}`);
    if (dto.parentId !== undefined)
      sets.push(`parent_id = ${addParam(dto.parentId)}`);
    if (dto.description !== undefined)
      sets.push(`description = ${addParam(dto.description)}`);
    if (dto.imageUrl !== undefined)
      sets.push(`image_url = ${addParam(dto.imageUrl)}`);
    if (dto.iconName !== undefined)
      sets.push(`icon_name = ${addParam(dto.iconName)}`);
    if (dto.sortOrder !== undefined)
      sets.push(`sort_order = ${addParam(dto.sortOrder)}`);
    if (dto.isActive !== undefined)
      sets.push(`is_active = ${addParam(dto.isActive)}`);

    if (sets.length === 0) {
      // Body vide — retourne l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<CategoryRow>(
      ctx,
      `UPDATE product_categories
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Désactive une catégorie (`is_active = false`). **Seule voie de
   * retrait** exposée.
   *
   * ⚠️ **`WHERE is_active = TRUE`** — idempotence SQL : un second
   *    appel retourne `null` (déjà désactivée). Le service distingue
   *    **404** (introuvable) de **409** (déjà désactivée) via un
   *    `findById` préalable.
   *
   * ⚠️ **Pas de hard DELETE** — la FK
   *    `catalog_items_category_fk` (NO ACTION) bloque la suppression
   *    si au moins un article référence la catégorie (SQLSTATE 23503).
   *    Les articles et sous-catégories restent en base.
   *
   * ⚠️ **Effet sur les sous-catégories** — NONE au niveau SQL (pas de
   *    cascade). Les sous-catégories restent actives et attachées à
   *    leur parent désactivé. Le service peut décider de cascader
   *    (désactiver aussi les enfants) — décision métier, pas
   *    technique.
   *
   * ⚠️ **Réversible via `update({ isActive: true })`** — pas de
   *    `reactivate()` dédié.
   *
   * @param ctx Contexte tenant (RLS)
   * @param id  UUID de la catégorie
   * @returns La ligne désactivée, ou `null` si introuvable / déjà
   *          désactivée / autre org
   */
  async softDisable(
    ctx: TenantContext,
    id: string,
  ): Promise<CategoryRow | null> {
    return this.queryOne<CategoryRow>(
      ctx,
      `UPDATE product_categories
          SET is_active = false
        WHERE id = $1
          AND is_active = TRUE
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Tronque `rows` à `limit` et calcule le `nextCursor` (curseur
   * 3-tuple `(sort_order, name, id)`).
   *
   * ⚠️ **Sémantique "fetch N+1"** — `rows` contient au plus
   *    `limit + 1` éléments. Si `rows.length > limit`, on tronque et
   *    on encode un curseur avec le dernier élément retourné.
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
  private paginate(
    rows: CategoryRow[],
    limit: number,
  ): { rows: CategoryRow[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCategoryCursor(last.sortOrder, last.name, last.id)
        : null;
    return { rows: pageRows, nextCursor };
  }
}
