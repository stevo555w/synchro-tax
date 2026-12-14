/**
 * Rôle : Dépôt SQL de la table `catalog_item_images` — galerie
 * multi-images par article du catalogue. Seul point d'accès à cette
 * table depuis l'API. Toutes les requêtes passent par
 * `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table ORG-SCOPED** — chaque image appartient à UNE organisation
 *    (dénormalisation via `organization_id`). RLS
 *    `catalog_item_images_org_isolation` (migration 0018 + 0021) filtre
 *    par `organization_id = ANY(app_organization_ids())`.
 *
 * ⚠️ **Hard DELETE autorisé** — contrairement aux articles et
 *    catégories, les images n'ont AUCUNE FK entrante (rien ne les
 *    référence). Le `delete()` physique est donc sûr. Le trigger
 *    `catalog_item_images_sync` réagit à la suppression : si l'image
 *    supprimée était `is_primary=true`, `catalog_items.image_url`
 *    passe à `NULL` (aucune autre image n'est auto-promue — le client
 *    doit appeler `POST /images/:id/primary` s'il en reste).
 *
 * ⚠️ **`is_primary` — contrainte UNIQUE partielle** — index
 *    `catalog_item_images_primary_key (catalog_item_id) WHERE
 *    is_primary`. Un second `INSERT` ou `UPDATE` avec
 *    `is_primary=true` sur un article qui a déjà une image primaire →
 *    SQLSTATE 23505 → **409 `images.primary_already_set`** via le
 *    filtre global. Le repo ne fait pas de check préalable (le SELECT
 *    serait redondant, la DB tranche).
 *
 *    ⚠️ **`setPrimary()` — transaction explicite** — pour changer
 *    d'image principale, la désactivation de l'ancienne et
 *    l'activation de la nouvelle doivent être atomiques (sinon risque
 *    de violation UNIQUE temporaire ou d'état inconsistant en cas de
 *    concurrence). Le repo utilise `runnerLocal.run(ctx, cb)` pour
 *    garantir l'atomicité.
 *
 * ⚠️ **`position` — contrainte UNIQUE (catalog_item_id, position)** —
 *    l'index partiel n'existe pas ici : c'est une UNIQUE standard sur
 *    `(catalog_item_id, position)` (les positions 0..20 sont toutes
 *    "not null" via CHECK). Deux images avec la même position dans le
 *    même article → SQLSTATE 23505 → **409 `images.position_taken`**.
 *
 * ⚠️ **`reorder()` — SET CONSTRAINTS DEFERRED** — PostgreSQL vérifie
 *    l'UNIQUE `(catalog_item_id, position)` à chaque UPDATE (contrainte
 *    NON DEFERRABLE par défaut). Un swap de deux positions (A:0 ↔ B:1)
 *    échouerait : soit A→1 puis B→0 (A:1 puis B:1 = conflit), soit
 *    B→0 puis A→1 (B:0 puis A:0 = conflit). La parade :
 *
 *      1. **Migration prérequise** (documentée dans le DTO) :
 *         `ALTER TABLE ... CONSTRAINT ... UNIQUE ... DEFERRABLE
 *          INITIALLY IMMEDIATE`
 *      2. **Dans la transaction** : `SET CONSTRAINTS
 *         catalog_item_images_catalog_item_id_position_key DEFERRED`
 *      3. **Puis** les UPDATE individuels
 *
 *    ⚠️ **Si la migration n'est pas appliquée** — le `SET
 *       CONSTRAINTS` échouera avec `cannot be deferred`, et l'appelant
 *       reçoit une erreur 500 (pas un 409 trompeur). C'est volontaire :
 *       le message d'erreur PostgreSQL pointe directement la cause.
 *
 * ⚠️ **Pas de pagination** — le nombre d'images par article est borné
 *    à 21 (`position 0..20`). `listForItem()` retourne toujours la
 *    galerie complète, triée par `position ASC`. Pas de cursor, pas de
 *    `nextCursor`.
 *
 * ⚠️ **`create()` — position obligatoire** — pas d'auto-assign côté
 *    serveur. Le client doit fournir un slot libre (0..20). En cas de
 *    collision, SQLSTATE 23505 est renvoyé (le service peut traduire
 *    en 409 ou proposer une nouvelle position au client).
 *
 * ⚠️ **`update()` — `is_primary` EXCLU** — le DTO `UpdateImageSchema`
 *    ne contient pas `is_primary`. Pour changer la primaire, utiliser
 *    `setPrimary()` (transactionnel). Anti-régression testée dans la
 *    spec.
 *
 * ⚠️ **Recherche `search` non supportée** — la galerie d'un article
 *    est bornée à 21 images, une recherche par nom/texte n'a aucun
 *    sens fonctionnel (le client fait un filtre côté UI si besoin).
 *
 * ⚠️ **`txRunner` — nommage défensif** — la propriété est nommée
 *    `runnerLocal` (pas `runner`) pour éviter tout conflit avec une
 *    éventuelle propriété `runner` déclarée par `SqlRepository`. Le
 *    paramètre constructor s'appelle `runner`, `super(runner)` le
 *    passe à la classe parente, et on le stocke sous `runnerLocal`
 *    pour l'utiliser dans les méthodes transactionnelles
 *    (`setPrimary`, `reorder`).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `./images.dto.ts` (`CreateImageDto`, `ReorderImagesDto`,
 *     `UpdateImageDto`)
 *
 * Ressources DB touchées : `catalog_item_images` (SELECT / INSERT /
 * UPDATE / DELETE). Trigger `catalog_item_images_sync` en réaction.
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create + CHECK + UNIQUE + FK)
 *   - `0021_rls_supabase_hardening` (RLS)
 *   - `0024_organization_marketplace` (trigger sync `image_url`)
 *
 * Migration future requise (V2 — cf. `reorder()`) :
 *   - `ALTER TABLE catalog_item_images
 *      DROP CONSTRAINT catalog_item_images_catalog_item_id_position_key;
 *     ALTER TABLE catalog_item_images
 *      ADD CONSTRAINT catalog_item_images_catalog_item_id_position_key
 *      UNIQUE (catalog_item_id, position)
 *      DEFERRABLE INITIALLY IMMEDIATE;`
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateImageDto,
  ReorderImagesDto,
  UpdateImageDto,
} from './images.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `catalog_item_images` — projection complète
 * (camelCase).
 *
 * ⚠️ **`altText`, `width`, `height` nullable** — ces champs sont
 *    optionnels (metadata client). `null` = non renseigné, pas
 *    d'inférence serveur.
 *
 * ⚠️ **`position` smallint** — converti en `number` JS par le driver
 *    `pg`. Borné 0..20 par le CHECK DB. Pas de validation runtime côté
 *    repo (le DTO Zod garantit la borne à l'entrée).
 *
 * ⚠️ **`isPrimary` boolean** — dérivé de la colonne `is_primary`.
 *    Au plus une ligne par `catalog_item_id` avec `true` (index unique
 *    partiel).
 */
export interface ImageRow {
  id: string;
  organizationId: string;
  catalogItemId: string;
  url: string;
  altText: string | null;
  position: number;
  isPrimary: boolean;
  width: number | null;
  height: number | null;
  createdAt: Date;
}

/**
 * Colonnes SELECT — centralisées pour éviter les omissions. Toutes les
 * colonnes de `catalog_item_images` avec alias camelCase.
 */
const SELECT_COLUMNS = `
  id,
  organization_id AS "organizationId",
  catalog_item_id AS "catalogItemId",
  url,
  alt_text        AS "altText",
  position,
  is_primary      AS "isPrimary",
  width,
  height,
  created_at      AS "createdAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de `catalog_item_images`.
 */
@Injectable()
export class ImagesRepository extends SqlRepository {
  /**
   * Référence au runner pour les transactions explicites (`setPrimary`,
   * `reorder`). Stockée séparément du `runner` éventuel de
   * `SqlRepository` pour éviter tout conflit de nommage.
   */
  private readonly runnerLocal: TenantContextRunner;

  constructor(runner: TenantContextRunner) {
    super(runner);
    this.runnerLocal = runner;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une image par son UUID (PK).
   *
   * ⚠️ **RLS filtre par `organization_id`** — un UUID d'une image
   *    appartenant à une autre org retourne `null`.
   *
   * ⚠️ **Pas de filtre sur `catalog_item_id`** — le repo ne sait pas
   *    dans quel article l'image est attendue. Le service peut vérifier
   *    la cohérence après lecture (utile pour les endpoints
   *    `/images/:id` qui n'incluent pas `:itemId` dans le path —
   *    décision de design côté contrôleur).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de l'image
   * @returns La row complète, ou `null` si introuvable / autre org
   */
  async findById(ctx: TenantContext, id: string): Promise<ImageRow | null> {
    return this.queryOne<ImageRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM catalog_item_images WHERE id = $1`,
      [id],
    );
  }

  /**
   * Liste toutes les images d'un article, triées par `position ASC`.
   *
   * ⚠️ **Pas de pagination** — borné à 21 images par article (CHECK
   *    `position 0..20`). Le retour est toujours complet.
   *
   * ⚠️ **Tri `position ASC`** — l'ordre d'affichage éditorial est
   *    garanti. Position 0 = première image de la galerie (souvent
   *    l'image primaire si `is_primary=true`).
   *
   * ⚠️ **Retour `[]` si l'article n'a aucune image** — pas d'erreur,
   *    pas de `null`. Cohérent avec la sémantique "liste vide = aucun
   *    élément".
   *
   * @param ctx           Contexte tenant (RLS filtre par `organization_id`)
   * @param catalogItemId UUID de l'article du catalogue
   * @returns Tableau d'images trié par `position ASC` (vide si aucune)
   */
  async listForItem(
    ctx: TenantContext,
    catalogItemId: string,
  ): Promise<ImageRow[]> {
    return this.query<ImageRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM catalog_item_images
         WHERE catalog_item_id = $1
         ORDER BY position ASC`,
      [catalogItemId],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle image pour un article.
   *
   * ⚠️ **8 paramètres bindés** — chaque champ métier sauf :
   *      - `id` (généré par `gen_random_uuid()`)
   *      - `created_at` (défaut `now()`)
   *    Note : `catalog_item_images` n'a PAS de `updated_at` (immuable
   *    après création — le client supprime + recrée pour "modifier" une
   *    image, ou utilise `update()` pour les champs éditoriaux).
   *
   * ⚠️ **Erreurs DB attendues** (SQLSTATE → statut via filtre global) :
   *      - `23505` sur `(catalog_item_id, position)` → **409
   *        `images.position_taken`** (slot déjà occupé).
   *      - `23505` sur `catalog_item_images_primary_key` → **409
   *        `images.primary_already_set`** (article a déjà une primaire).
   *      - `23503` sur `(catalog_item_id, organization_id)` → **404
   *        `catalog_items.not_found`** (article absent ou autre org).
   *      - `23514` sur `position` → **400** (hors 0..20 — normalement
   *        déjà filtré par Zod).
   *
   * ⚠️ **`isPrimary: true`** — si l'article n'a pas encore de primaire,
   *    l'INSERT réussit et le trigger `catalog_item_images_sync` met à
   *    jour `catalog_items.image_url`. Si l'article a déjà une primaire,
   *    l'INSERT échoue (SQLSTATE 23505). Le service peut recommander au
   *    client d'utiliser `setPrimary()` à la place.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation (déduit de
   *                       `ctx.organizationId`)
   * @param catalogItemId  UUID de l'article propriétaire
   * @param input          Champs validés par `CreateImageSchema`
   * @returns La ligne créée (SELECT complet via `RETURNING`)
   *
   * @throws Error si INSERT sans RETURNING (bug schéma)
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    catalogItemId: string,
    input: CreateImageDto,
  ): Promise<ImageRow> {
    const row = await this.queryOne<ImageRow>(
      ctx,
      `INSERT INTO catalog_item_images (
         organization_id, catalog_item_id, url, alt_text,
         position, is_primary, width, height
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        organizationId,
        catalogItemId,
        input.url,
        input.altText ?? null,
        input.position,
        input.isPrimary ?? false,
        input.width ?? null,
        input.height ?? null,
      ],
    );
    if (!row) {
      throw new Error('catalog_item_images: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Met à jour partiellement une image.
   *
   * ⚠️ **`is_primary` EXCLU** — absent du `UpdateImageSchema` par
   *    construction. Anti-régression testée dans la spec. Pour changer
   *    la primaire, utiliser `setPrimary()` (transactionnel).
   *
   * ⚠️ **Body vide** — si aucun champ fourni, retourne l'état courant
   *    via `findById`. Sémantique PATCH idempotente.
   *
   * ⚠️ **`position` mutation** — si la nouvelle position est déjà
   *    occupée → SQLSTATE 23505 → **409 `images.position_taken`**.
   *    Pour échanger deux positions, utiliser `reorder()`.
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de l'image à modifier
   * @param dto Champs validés par `UpdateImageSchema`
   * @returns La ligne mise à jour, ou `null` si introuvable / autre org
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateImageDto,
  ): Promise<ImageRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.url !== undefined) sets.push(`url = ${addParam(dto.url)}`);
    if (dto.altText !== undefined)
      sets.push(`alt_text = ${addParam(dto.altText)}`);
    if (dto.position !== undefined)
      sets.push(`position = ${addParam(dto.position)}`);
    if (dto.width !== undefined) sets.push(`width = ${addParam(dto.width)}`);
    if (dto.height !== undefined) sets.push(`height = ${addParam(dto.height)}`);

    if (sets.length === 0) {
      // Body vide — retourne l'état courant sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);

    return this.queryOne<ImageRow>(
      ctx,
      `UPDATE catalog_item_images
          SET ${sets.join(', ')}
        WHERE id = ${idParam}
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime une image (hard DELETE).
   *
   * ⚠️ **DELETE autorisé** — aucune FK entrante ne référence
   *    `catalog_item_images`. Le trigger `catalog_item_images_sync`
   *    met à jour `catalog_items.image_url` en conséquence (NULL si
   *    l'image supprimée était `is_primary=true`).
   *
   * ⚠️ **Idempotence** — un second DELETE sur une image déjà absente
   *    retourne `false`. Le service peut traduire en **204**
   *    (idempotence sémantique) ou **404** (premier appel strict).
   *
   * ⚠️ **Cascade** — rien à cascader. La suppression est locale à la
   *    ligne.
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de l'image à supprimer
   * @returns `true` si une ligne a été supprimée, `false` sinon
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    const row = await this.queryOne<{ id: string }>(
      ctx,
      `DELETE FROM catalog_item_images
        WHERE id = $1
        RETURNING id`,
      [id],
    );
    return row !== null;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // OPÉRATIONS TRANSACTIONNELLES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Définit une image comme primaire de son article (désactive
   * l'ancienne primaire s'il y en a une).
   *
   * ⚠️ **Transaction explicite** — deux UPDATE séquentiels dans
   *    `runnerLocal.run(ctx, cb)`. L'ordre est critique :
   *      1. Désactiver l'ancienne primaire (si elle existe et n'est
   *         pas la même que `imageId`).
   *      2. Activer la nouvelle.
   *    Si l'ordre était inversé (activer puis désactiver), on aurait
   *    un conflit UNIQUE temporaire (`catalog_item_images_primary_key`
   *    autorise au plus une ligne avec `is_primary=true`).
   *
   * ⚠️ **Idempotence** — si `imageId` est déjà primaire, l'étape 1
   *    exclut `imageId` du SET (via `id <> $2`), donc l'étape 2 est un
   *    UPDATE sans effet. Résultat : 200 avec la row inchangée.
   *
   * ⚠️ **Image introuvable** — si `imageId` n'existe pas ou appartient
   *    à un autre article, l'étape 2 retourne `null`. Le repo THROW
   *    pour rollbacker (l'ancienne primaire aurait été désactivée pour
   *    rien). Le service traduit en **404 `images.not_found`**.
   *
   * @param ctx           Contexte tenant
   * @param catalogItemId UUID de l'article propriétaire
   * @param imageId       UUID de l'image à définir comme primaire
   * @returns La ligne mise à jour (`is_primary=true`)
   *
   * @throws Error si l'image n'appartient pas à l'article (rollback)
   */
  async setPrimary(
    ctx: TenantContext,
    catalogItemId: string,
    imageId: string,
  ): Promise<ImageRow> {
    return this.runnerLocal.run(ctx, async (q) => {
      // 1. Désactiver l'ancienne primaire (sauf si c'est déjà imageId).
      await q.query(
        `UPDATE catalog_item_images
            SET is_primary = false
          WHERE catalog_item_id = $1
            AND is_primary = TRUE
            AND id <> $2`,
        [catalogItemId, imageId],
      );

      // 2. Activer la nouvelle primaire.
      const { rows } = await q.query<ImageRow>(
        `UPDATE catalog_item_images
            SET is_primary = true
          WHERE id = $1
            AND catalog_item_id = $2
          RETURNING ${SELECT_COLUMNS}`,
        [imageId, catalogItemId],
      );

      const row = rows[0] ?? null;

      if (!row) {
        // Rollback via throw : l'ancienne primaire doit rester intacte
        // si l'image cible n'existe pas.
        throw new Error(
          'catalog_item_images: setPrimary cible introuvable ou hors article',
        );
      }

      return row;
    });
  }

  /**
   * Réordonne les images d'un article de manière **atomique**.
   *
   * ⚠️ **`SET CONSTRAINTS ... DEFERRED` prérequis** — la contrainte
   *    UNIQUE `(catalog_item_id, position)` DOIT être DEFERRABLE
   *    (migration V2, cf. JSDoc en tête de fichier). Sans la migration,
   *    le `SET CONSTRAINTS` échoue avec `cannot be deferred`, et
   *    l'appelant reçoit 500 (message PostgreSQL explicite).
   *
   * ⚠️ **Contrat d'entrée** — le DTO Zod `ReorderImagesSchema` garantit :
   *      - `items` non vide, ≤ 21 éléments.
   *      - `id` uniques, `position` uniques.
   *    Le repo ne re-valide pas (défense en profondeur côté Zod).
   *
   * ⚠️ **Validation post-DB** — si un `id` n'appartient pas à
   *    `catalogItemId`, l'UPDATE correspondant affecte 0 lignes (pas
   *    d'erreur). Le repo ne détecte pas ce cas par une erreur
   *    explicite — le service devrait vérifier que tous les IDs
   *    fournis existent dans l'article AVANT l'appel (via
   *    `listForItem`). Ou accepter le comportement silencieux (les IDs
   *    inconnus sont juste ignorés).
   *
   * ⚠️ **Réponse** — la galerie complète dans son état final (triée
   *    par `position ASC`), pour que le client n'ait pas à re-fetcher.
   *
   * @param ctx           Contexte tenant
   * @param catalogItemId UUID de l'article propriétaire
   * @param dto           `{ items: [{ id, position }] }` validé par Zod
   * @returns Galerie complète triée par `position ASC` (état final)
   */
  async reorder(
    ctx: TenantContext,
    catalogItemId: string,
    dto: ReorderImagesDto,
  ): Promise<ImageRow[]> {
    return this.runnerLocal.run(ctx, async (q) => {
      await q.query(
        `SET CONSTRAINTS catalog_item_images_catalog_item_id_position_key DEFERRED`,
      );

      // 2. UPDATE des positions (ordre indifférent grâce au DEFERRED).
      for (const item of dto.items) {
        await q.query(
          `UPDATE catalog_item_images
              SET position = $1
            WHERE id = $2
              AND catalog_item_id = $3`,
          [item.position, item.id, catalogItemId],
        );
      }

      // 3. Retour de la galerie complète dans son état final.
      const { rows } = await q.query<ImageRow>(
        `SELECT ${SELECT_COLUMNS}
           FROM catalog_item_images
           WHERE catalog_item_id = $1
           ORDER BY position ASC`,
        [catalogItemId],
      );
      return rows;
    });
  }
}
