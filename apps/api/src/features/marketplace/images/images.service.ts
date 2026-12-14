/**
 * Rôle : Service **HTTP-facing** de la galerie multi-images par article.
 * Mappe `ImageRow → ImageResponse`, 404 uniformes, orchestre les **deux
 * opérations transactionnelles** (`setPrimary`, `reorder`) en déléguant
 * au repo (`runnerLocal.run`) mais en gardant la **responsabilité du
 * 404** (pré-check via `listForItem`).
 *
 * ⚠️ **`setPrimary` — 3 opérations, pré-check obligatoire** :
 *      1. `listForItem` → vérifier que l'image cible appartient à
 *         l'article (sinon 404 `images.not_found`).
 *      2. `repo.setPrimary` → transactionnel (désactive l'ancienne
 *         primaire puis active la nouvelle dans `runnerLocal.run`).
 *         Le repo THROW si l'image cible est introuvable, ce qui
 *         rollbacke la transaction — mais on ne compte pas sur ce
 *         throw pour le 404 : on a déjà fait le pré-check à l'étape 1
 *         (message UX propre, pas de parsing d'error-message).
 *      3. `listForItem` → re-fetch pour retourner la galerie complète
 *         dans son état final (ancienne primaire désactivée, nouvelle
 *         activée). Le client n'a pas à re-fetcher.
 *
 *    Total : **2 SELECT + 1 transaction UPDATE**. Acceptable pour une
 *    opération rare (changement d'image principale).
 *
 * ⚠️ **`reorder` — 2 opérations, pré-check obligatoire** :
 *      1. `listForItem` → vérifier que **tous** les `id` fournis
 *         appartiennent à l'article (sinon 404 `images.not_found`).
 *         Nécessaire car le repo ignore silencieusement les IDs
 *         inconnus (les UPDATE correspondants affectent 0 ligne).
 *      2. `repo.reorder` → transactionnel (`SET CONSTRAINTS ... DEFERRED`
 *         + UPDATEs individuels + SELECT final). Retourne la galerie
 *         complète dans son état final.
 *
 *    Total : **1 SELECT + 1 transaction (N UPDATE + 1 SELECT)**.
 *
 * ⚠️ **`SET CONSTRAINTS ... DEFERRED` — migration V2 requise** — la
 *    contrainte `UNIQUE (catalog_item_id, position)` DOIT être
 *    `DEFERRABLE INITIALLY IMMEDIATE` (migration V2, cf. JSDoc en tête
 *    de `images.repository.ts`). Sans la migration, `reorder` échoue
 *    avec `cannot be deferred` → 500 (message PostgreSQL explicite,
 *    pas de 409 trompeur). Dette technique assumée V1, documentée.
 *
 * ⚠️ **`delete` — HARD DELETE** (pas de soft-disable) — contrairement
 *    à `catalog_items`, `categories`, `attributes`, les images n'ont
 *    aucune FK entrante. Un `DELETE` physique est sûr. Le trigger
 *    `catalog_item_images_sync` met `catalog_items.image_url = NULL`
 *    si l'image supprimée était `is_primary=true` (aucune autre
 *    primaire n'est auto-promue — le client doit explicitement
 *    appeler `/primary` s'il en reste).
 *
 * ⚠️ **`requireOrgId` — uniquement sur `create`** — la création
 *    explicite l'`organization_id` (passé au repo pour l'INSERT).
 *    Toutes les autres (`findById`, `listForItem`, `update`,
 *    `delete`, `setPrimary`, `reorder`) reposent sur la RLS
 *    `catalog_item_images_org_isolation` qui filtre automatiquement
 *    par `app.organization_ids`.
 *
 * ⚠️ **Pas de validation `position` / `isPrimary` en DB** — la
 *    cohérence `position ∈ [0..20]` et unicité `isPrimary=true` sont
 *    garanties par les CHECK + index partiel DB. Le service fait
 *    confiance à Zod (validation d'entrée) + DB (dernier rempart).
 *    Les conflits 23505 remontent au filtre global :
 *      - `23505` sur `(catalog_item_id, position)` → **409
 *        `images.position_taken`**.
 *      - `23505` sur `catalog_item_images_primary_key` → **409
 *        `images.primary_already_set`**.
 *      - `23503` sur `(catalog_item_id, organization_id)` → **404
 *        `catalog_items.not_found`** (article absent ou autre org).
 *
 * ⚠️ **Pas de pagination** — 21 images max par article (CHECK DB
 *    `position 0..20`). `listForItem` retourne la galerie complète.
 *    Pas de curseur, pas de `nextCursor`, pas de `limit`.
 *
 * ⚠️ **Codes d'erreur stables** (RFC 7807-like) :
 *    - `images.not_found` (404) — image absente OU hors article
 *    - `catalog_items.not_found` (404) — article absent à la création
 *      (via 23503 filtre global)
 *    - `images.position_taken` (409) — `create`/`update` avec position
 *      occupée (via 23505 filtre global)
 *    - `images.primary_already_set` (409) — `create` avec
 *      `isPrimary=true` sur article ayant déjà une primaire (via
 *      23505 filtre global)
 *
 * ⚠️ **Pas de vérification user actif** — les contrôleurs sont
 *    protégés par `SessionGuard` + `OrganizationGuard` +
 *    `PermissionsGuard`. Le service fait confiance aux guards.
 *
 * ⚠️ **Pas d'audit `audit_events` ici** — l'audit est géré par les
 *    contrôleurs (best-effort). Le service se contente de `Logger.log`
 *    (observabilité) sur les writes. Pas de duplication avec le trail DB.
 *
 * ⚠️ **Pas de use-case pour la galerie** — l'orchestration est
 *    suffisamment simple (2-3 queries max) pour rester dans le service.
 *    Les use-cases sont réservés aux workflows multi-étapes (création
 *    de facture, IA).
 *
 * Dépend de :
 *   - `./images.repository.ts` (`ImagesRepository`, `ImageRow`)
 *   - `./images.dto.ts` (`CreateImageDto`, `ImageResponse`,
 *     `ListImagesResponseDto`, `ReorderImagesDto`, `UpdateImageDto`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées : `catalog_item_images` (via repo),
 *   `catalog_items` (trigger `catalog_item_images_sync` en réaction).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create + CHECK + UNIQUE + FK)
 *   - `0021_rls_supabase_hardening` (RLS)
 *   - `0024_organization_marketplace` (trigger sync `image_url`)
 */

import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreateImageDto,
  ImageResponse,
  ListImagesResponseDto,
  ReorderImagesDto,
  UpdateImageDto,
} from './images.dto';
import { ImagesRepository, type ImageRow } from './images.repository';

@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);

  /**
   * @param repo Dépôt SQL de `catalog_item_images`. Contient les
   *             opérations transactionnelles (`setPrimary`, `reorder`)
   *             via `runnerLocal.run`.
   */
  constructor(private readonly repo: ImagesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge une image par UUID (admin org-scoped).
   *
   * ⚠️ **RLS fait foi** — un UUID d'une image d'une autre org retourne
   *    `null` (RLS rejette avant la lecture).
   *
   * @throws NotFoundException (404, `images.not_found`) si introuvable
   *         / hors périmètre RLS
   */
  async findById(ctx: RequestContext, id: string): Promise<ImageResponse> {
    const row = await this.repo.findById(toTenantCtx(ctx), id);
    if (!row) throw notFoundImage(id);
    return toImageResponse(row);
  }

  /**
   * Liste toutes les images d'un article (galerie complète, triée par
   * `position ASC`).
   *
   * ⚠️ **Pas de pagination** — 21 images max par article (CHECK DB).
   *    Le repo retourne toujours la galerie complète.
   *
   * ⚠️ **Aucun throw** — une liste vide (`[]`) est un résultat valide
   *    (article sans image).
   */
  async listForItem(
    ctx: RequestContext,
    catalogItemId: string,
  ): Promise<ListImagesResponseDto> {
    const rows = await this.repo.listForItem(toTenantCtx(ctx), catalogItemId);
    return { items: rows.map(toImageResponse) };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — CREATE (requireOrgId)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle image pour un article.
   *
   * ⚠️ **`requireOrgId` — SEULE méthode avec cette garde** — la
   *    création a besoin de l'UUID cible (passé explicitement au repo
   *    pour l'INSERT). Son absence = bug câblage (OrganizationGuard
   *    manquant) → 500.
   *
   * ⚠️ **Pas de pré-check `catalogItemId`** — la FK composite
   *    `(catalog_item_id, organization_id)` → `catalog_items(id,
   *    organization_id)` garantit que l'article existe ET appartient à
   *    l'org. Un article absent → 23503 → **404
   *    `catalog_items.not_found`** via le filtre global.
   *
   * ⚠️ **Conflits `position` / `isPrimary`** — le repo ne fait pas de
   *    SELECT préalable (serait redondant). Un `position` occupé ou
   *    une seconde `isPrimary=true` → 23505 → **409** via le filtre
   *    global (`images.position_taken` ou `images.primary_already_set`).
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404) si l'article est introuvable
   *         (23503 filtre)
   * @throws ConflictException (409) si position occupée OU primaire
   *         déjà définie (23505 filtre)
   */
  async create(
    ctx: RequestContext,
    catalogItemId: string,
    dto: CreateImageDto,
  ): Promise<ImageResponse> {
    const organizationId = requireOrgId(ctx);

    const row = await this.repo.create(
      toTenantCtx(ctx),
      organizationId,
      catalogItemId,
      dto,
    );

    this.logger.log(
      `Image créée ` +
        `(id=${row.id}, item=${catalogItemId}, position=${row.position}, ` +
        `isPrimary=${row.isPrimary}, org=${organizationId})`,
    );
    return toImageResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — UPDATE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement une image.
   *
   * ⚠️ **Pas de `requireOrgId`** — la RLS filtre automatiquement par
   *    org. Un id d'une autre org → 404 (comme introuvable).
   *
   * ⚠️ **`isPrimary` exclu** — absent du `UpdateImageDto` (Zod
   *    `.strict()` refuse l'override). Pour changer la primaire,
   *    utiliser `setPrimary`.
   *
   * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
   *    UPDATE inutile (PATCH idempotent).
   *
   * ⚠️ **Conflit `position`** — si la nouvelle position est occupée
   *    par une autre image → 23505 → **409 `images.position_taken`**
   *    via le filtre global. Pour échanger deux positions, utiliser
   *    `reorder`.
   *
   * @throws NotFoundException (404) si introuvable / autre org
   * @throws ConflictException (409) si position occupée (23505 filtre)
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateImageDto,
  ): Promise<ImageResponse> {
    const row = await this.repo.update(toTenantCtx(ctx), id, dto);
    if (!row) throw notFoundImage(id);

    this.logger.log(
      `Image mise à jour ` +
        `(id=${row.id}, item=${row.catalogItemId}, position=${row.position})`,
    );
    return toImageResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — DELETE (hard DELETE)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime une image (hard DELETE).
   *
   * ⚠️ **HARD DELETE** (pas de soft-disable) — contrairement aux
   *    articles, catégories et attributs, les images n'ont aucune FK
   *    entrante. La suppression est physique.
   *
   * ⚠️ **Trigger `catalog_item_images_sync`** — si l'image supprimée
   *    était `is_primary=true`, `catalog_items.image_url` passe à
   *    `NULL` (aucune nouvelle primaire n'est auto-promue). Le client
   *    doit appeler explicitement `/primary` sur une autre image s'il
   *    en reste.
   *
   * ⚠️ **404 strict** — la valeur absente est traduite en 404
   *    (endpoint DELETE strict). Idempotence sémantique (204) à charge
   *    du contrôleur s'il la préfère (catch NotFoundException → 204).
   *
   * @throws NotFoundException (404, `images.not_found`) si l'image
   *         n'existe pas (déjà supprimée ou jamais créée)
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const deleted = await this.repo.delete(toTenantCtx(ctx), id);
    if (!deleted) throw notFoundImage(id);

    this.logger.log(`Image supprimée (id=${id})`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // OPÉRATIONS TRANSACTIONNELLES — setPrimary / reorder
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Définit une image comme primaire de son article.
   *
   * ⚠️ **3 opérations, pré-check obligatoire** :
   *      1. `listForItem` → vérifier que l'image cible appartient à
   *         l'article (sinon 404 `images.not_found`). Ce pré-check
   *         évite un rollback inutile du repo (qui aurait désactivé
   *         l'ancienne primaire pour rien).
   *      2. `repo.setPrimary` → transactionnel : désactive l'ancienne
   *         primaire (`is_primary=false`) puis active la nouvelle
   *         (`is_primary=true`) dans `runnerLocal.run(ctx, cb)`.
   *      3. `listForItem` → re-fetch pour retourner la galerie
   *         complète dans son état final (ancienne primaire désactivée,
   *         nouvelle activée).
   *
   * ⚠️ **Idempotence** — si `imageId` est déjà primaire, le repo
   *    exclut `imageId` du SET de désactivation (`id <> imageId`),
   *    donc l'étape 2 est un UPDATE sans effet. Résultat : 200 avec
   *    la galerie inchangée.
   *
   * ⚠️ **Réponse** — la galerie **complète** (pas juste l'image
   *    mise à jour) pour que le client voie l'état final du swap
   *    (ancienne primaire désactivée). Évite un round-trip
   *    supplémentaire.
   *
   * @throws NotFoundException (404, `images.not_found`) si l'image
   *         cible n'appartient pas à l'article
   */
  async setPrimary(
    ctx: RequestContext,
    catalogItemId: string,
    imageId: string,
  ): Promise<ListImagesResponseDto> {
    const tenantCtx = toTenantCtx(ctx);

    // Pré-check : image doit appartenir à l'article.
    // Évite un rollback inutile du repo (ancienne primaire désactivée
    // pour rien) et donne un 404 propre sans parsing d'error-message.
    const before = await this.repo.listForItem(tenantCtx, catalogItemId);
    const target = before.find((img) => img.id === imageId);
    if (!target) throw notFoundImage(imageId);

    // Appel transactionnel — désactive l'ancienne primaire puis active
    // la nouvelle dans runnerLocal.run(ctx, cb).
    await this.repo.setPrimary(tenantCtx, catalogItemId, imageId);

    this.logger.log(
      `Image primaire changée ` + `(item=${catalogItemId}, new=${imageId})`,
    );

    // Re-fetch pour retourner l'état final (ancienne primaire désactivée).
    const after = await this.repo.listForItem(tenantCtx, catalogItemId);
    return { items: after.map(toImageResponse) };
  }

  /**
   * Réordonne les images d'un article de manière **atomique**.
   *
   * ⚠️ **2 opérations, pré-check obligatoire** :
   *      1. `listForItem` → vérifier que **tous** les `id` fournis
   *         appartiennent à l'article (sinon 404 `images.not_found`).
   *         Nécessaire car le repo ignore silencieusement les IDs
   *         inconnus (les UPDATE correspondants affectent 0 ligne).
   *      2. `repo.reorder` → transactionnel (`SET CONSTRAINTS ...
   *         DEFERRED` + UPDATEs individuels + SELECT final).
   *         Retourne la galerie complète dans son état final.
   *
   * ⚠️ **`SET CONSTRAINTS DEFERRED` — migration V2 requise** — la
   *    contrainte UNIQUE `(catalog_item_id, position)` DOIT être
   *    `DEFERRABLE INITIALLY IMMEDIATE`. Sans la migration, `reorder`
   *    échoue avec `cannot be deferred` → **500** (message PostgreSQL
   *    explicite, pas de 409 trompeur). Dette technique assumée V1.
   *
   * ⚠️ **Pré-check IDs, PAS de pré-check positions** — les positions
   *    cibles peuvent être occupées par un autre item de la même
   *    requête (swap A:0 ↔ B:1). Le `SET CONSTRAINTS DEFERRED` résout
   *    ce cas atomiquement (vérification à COMMIT). Si une position
   *    est occupée par une image NON incluse dans la requête, le
   *    COMMIT échoue avec 23505 → **409 `images.position_taken`**
   *    via le filtre global.
   *
   * ⚠️ **Contrat d'entrée** (validé par Zod `ReorderImagesSchema`) :
   *      - `items` non vide, ≤ 21 éléments.
   *      - `id` uniques, `position` uniques.
   *
   * @throws NotFoundException (404, `images.not_found`) si l'un des
   *         `id` n'appartient pas à l'article
   * @throws ConflictException (409) si une position cible est occupée
   *         par une image non incluse (23505 au COMMIT)
   * @throws InternalServerErrorException (500) si la migration V2
   *         `DEFERRABLE` n'est pas appliquée (`cannot be deferred`)
   */
  async reorder(
    ctx: RequestContext,
    catalogItemId: string,
    dto: ReorderImagesDto,
  ): Promise<ListImagesResponseDto> {
    const tenantCtx = toTenantCtx(ctx);

    // Pré-check : tous les IDs doivent appartenir à l'article.
    // (Le repo ignore silencieusement les IDs inconnus — UPDATE 0 ligne.)
    const before = await this.repo.listForItem(tenantCtx, catalogItemId);
    const existingIds = new Set(before.map((img) => img.id));
    for (const item of dto.items) {
      if (!existingIds.has(item.id)) {
        throw notFoundImage(item.id);
      }
    }

    // Appel transactionnel (SET CONSTRAINTS DEFERRED + UPDATEs + SELECT).
    const rows = await this.repo.reorder(tenantCtx, catalogItemId, dto);

    this.logger.log(
      `Galerie réordonnée ` +
        `(item=${catalogItemId}, ${dto.items.length} positions)`,
    );

    return { items: rows.map(toImageResponse) };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES (fonctions pures, testables indépendamment)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Convertit un `RequestContext` (HTTP) en `TenantContext` (repo).
 *
 * ⚠️ **`organizationId` retiré** — le repo utilise `organizationIds`
 *    (pluriel) pour la RLS. Le `organizationId` singulier est passé
 *    séparément à `create`.
 */
function toTenantCtx(ctx: RequestContext): TenantContext {
  return {
    userId: ctx.userId,
    organizationIds: ctx.organizationIds,
  };
}

/**
 * Garantit que `ctx.organizationId` est non-null.
 *
 * ⚠️ **Appelé UNIQUEMENT par `create`** — les autres méthodes reposent
 *    sur la RLS (voir JSDoc en tête de fichier).
 *
 * @throws InternalServerErrorException (500) si absent (bug câblage)
 */
function requireOrgId(ctx: RequestContext): string {
  if (!ctx.organizationId) {
    throw new InternalServerErrorException(
      'ImagesService : organizationId manquant. ' +
        'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
    );
  }
  return ctx.organizationId;
}

/** `NotFoundException` uniforme pour les images introuvables. */
function notFoundImage(id: string): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: 'Image introuvable',
    status: 404,
    detail: `Aucune image avec l'identifiant ${id} (ou hors périmètre).`,
    code: 'images.not_found',
  });
}

/**
 * Mapper `ImageRow → ImageResponse`.
 *
 * ⚠️ **10 champs mappés** — correspondance exacte avec le DTO
 *    `ImageResponse`.
 *
 * ⚠️ **Date convertie en ISO string** (`toISOString()`). `pg`
 *    retourne des `Date` JS pour `timestamptz`.
 *
 * ⚠️ **`url` et `altText` passés tels quels** — pas de transformation.
 */
function toImageResponse(row: ImageRow): ImageResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    catalogItemId: row.catalogItemId,
    url: row.url,
    altText: row.altText,
    position: row.position,
    isPrimary: row.isPrimary,
    width: row.width,
    height: row.height,
    createdAt: row.createdAt.toISOString(),
  };
}
