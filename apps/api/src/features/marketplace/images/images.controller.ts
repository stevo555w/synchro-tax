/**
 * Rôle : Contrôleur HTTP de la **galerie multi-images par article**
 * (marketplace). **7 endpoints** sous
 * `/v1/marketplace/catalog-items/:itemId/images/*` (préfixe `v1` posé
 * par `main.ts`) :
 *
 *    | Verbe  | Route                                                                  | Méthode service  | Auth                | Code HTTP |
 *    |---|---|---|---|---|
 *    | `GET`    | `/v1/marketplace/catalog-items/:itemId/images`                         | `listForItem`    | `marketplace.read`  | 200       |
 *    | `POST`   | `/v1/marketplace/catalog-items/:itemId/images`                         | `create`         | `marketplace.write` | 201       |
 *    | `PUT`    | `/v1/marketplace/catalog-items/:itemId/images/reorder`                 | `reorder`        | `marketplace.write` | 200       |
 *    | `GET`    | `/v1/marketplace/catalog-items/:itemId/images/:id`                     | `findById`       | `marketplace.read`  | 200       |
 *    | `PATCH`  | `/v1/marketplace/catalog-items/:itemId/images/:id`                     | `update`         | `marketplace.write` | 200       |
 *    | `DELETE` | `/v1/marketplace/catalog-items/:itemId/images/:id`                     | `delete`         | `marketplace.write` | **204**   |
 *    | `POST`   | `/v1/marketplace/catalog-items/:itemId/images/:id/primary`             | `setPrimary`     | `marketplace.write` | **200**   |
 *
 * ⚠️ **Deux `@HttpCode` EXPLICITES** :
 *
 *    - **`DELETE /:id` → `204 No Content`** — le service renvoie `void`.
 *      Convention DELETE sans body. Pas d'ambiguïté (le service throw
 *      404 si absent, pas de no-op silencieux).
 *    - **`POST /:id/primary` → `200 OK`** — **PAS 201** ! Bien que le
 *      verbe soit `POST`, `setPrimary` n'est **PAS une création** : c'est
 *      une action idempotente qui bascule l'image primaire (désactive
 *      l'ancienne, active la nouvelle dans une transaction). Renvoyer
 *      201 serait trompeur (aucune ressource créée). `@HttpCode(200)`
 *      explicite pour neutraliser le défaut NestJS (`POST` → 201).
 *
 *    Les autres méthodes utilisent les défauts NestJS :
 *    `GET`/`PATCH`/`PUT` → 200, `POST /images` (create) → 201.
 *
 * ⚠️ **ORDRE CRITIQUE — `reorder` (PUT statique) AVANT `:id` (PUT
 *    paramétré)** — bien qu'il n'existe aujourd'hui aucun `PUT /:id`
 *    (donc pas de collision technique), le `PUT /images/reorder` DOIT
 *    être déclaré avant tout futur `PUT /:id`. Convention
 *    statique-first du module (cf. `categories/tree` avant `:id`).
 *    Sans cette convention, un futur ajout de `PUT /images/:id`
 *    (réordonnancement unitaire) capterait `/reorder` avec
 *    `:id = 'reorder'` → `ParseUUIDPipe` → 400.
 *
 *    ⚠️ **`setPrimary` (`:id/primary`) n'a PAS de collision** —
 *    3 segments après `images/` vs `:id` seul (1 segment). Patterns
 *    disjoints, NestJS matche par nombre de segments.
 *
 * ⚠️ **Base `@Controller('marketplace')`** — cohérent avec
 *    `CatalogItemsController`, `CategoriesController`,
 *    `AttributesController`. Les 7 routes héritent du préfixe
 *    `/v1/marketplace/*`.
 *
 *    ⚠️ **Pas de collision avec `CatalogItemsController`** :
 *      - `GET /catalog-items/:id` (1 segment après catalog-items) — ne
 *        matche pas `GET /catalog-items/:itemId/images` (2 segments).
 *      - `GET /catalog-items/:id` — ne matche pas non plus
 *        `GET /catalog-items/:itemId/images/:id` (3 segments).
 *      Le matcher NestJS compare le **nombre de segments** avant le
 *      pattern — la longueur discrimine naturellement.
 *
 * ⚠️ **Guards globaux** — `SessionGuard` + `OrganizationGuard` +
 *    `PermissionsGuard` (`APP_GUARD` dans `AppModule`). Le contexte org
 *    est posé par `OrganizationGuard` depuis
 *    `user_sessions.organization_id`. Aucun `@UseGuards(...)` local.
 *
 * ⚠️ **Pas de route publique** — les images sont **admin-only**. Le
 *    client public les consomme via `v_public_catalog_items` qui agrège
 *    `images[]` (JSONB) dans la réponse de
 *    `GET /v1/marketplace/:slug/catalog-items/:itemSlug`. Aucun
 *    endpoint `@Public()` ici.
 *
 * ⚠️ **Pas de `requireOrgId` explicite au contrôleur** — seule la
 *    méthode service `create` utilise cette garde (pour l'INSERT).
 *    Les autres reposent sur la RLS `catalog_item_images_org_isolation`.
 *
 * ⚠️ **Pas de pagination** — 21 images max par article (CHECK DB
 *    `position 0..20`). `listForItem` retourne la galerie complète.
 *    Pas de `cursor`, pas de `limit`.
 *
 * ⚠️ **Codes d'erreur stables** émis par le service :
 *    - `images.not_found` (404) — image absente OU hors article
 *    - `catalog_items.not_found` (404) — article absent à la création
 *      (via 23503 filtre global)
 *    - `images.position_taken` (409) — `create`/`update` avec position
 *      occupée (via 23505 filtre global)
 *    - `images.primary_already_set` (409) — `create` avec
 *      `isPrimary=true` sur article ayant déjà une primaire
 *
 * ⚠️ **Migration V2 requise pour `reorder`** — la contrainte UNIQUE
 *    `(catalog_item_id, position)` DOIT être `DEFERRABLE INITIALLY
 *    IMMEDIATE`. Sans la migration, `reorder` échoue avec `cannot be
 *    deferred` → **500** (message PostgreSQL explicite, pas de 409
 *    trompeur). Dette V1 assumée, documentée dans le header du service.
 *
 * Dépend de :
 *   - `./images.service.ts` (`ImagesService`, 7 méthodes)
 *   - `./images.dto.ts` (schémas Zod + classes OpenAPI + types)
 *   - `../../marketplace.permissions.ts` (`MARKETPLACE_PERMISSIONS`)
 *   - `../../../../common/decorators/current-context.decorator.ts`
 *     (`CurrentContext`, `RequestContext`)
 *   - `../../../../common/decorators/require-permission.decorator.ts`
 *   - `../../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `catalog_item_images` (via service → repo),
 *   `catalog_items` (trigger `catalog_item_images_sync` en réaction).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create + CHECK + UNIQUE + FK)
 *   - `0021_rls_supabase_hardening` (RLS)
 *   - `0024_organization_marketplace` (trigger sync `image_url`)
 *
 * Migration future requise (V2) :
 *   - `ALTER TABLE catalog_item_images ... CONSTRAINT ... DEFERRABLE`
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { MARKETPLACE_PERMISSIONS } from '../marketplace.permissions';
import {
  CreateImageRequest,
  CreateImageSchema,
  ImageResponse,
  ListImagesResponseDto,
  ReorderImagesRequest,
  ReorderImagesSchema,
  UpdateImageRequest,
  UpdateImageSchema,
  type CreateImageDto,
  type ReorderImagesDto,
  type UpdateImageDto,
} from './images.dto';
import { ImagesService } from './images.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP de la galerie multi-images par article.
 *
 * ⚠️ **Ordre des méthodes** : les routes exactes (`GET`, `POST` sur
 *    `/images`) puis `PUT /reorder` (statique) puis `:id` paramétrées.
 *    Convention statique-first pour anticiper l'ajout futur d'un
 *    `PUT /:id`.
 */
@ApiTags('marketplace/images')
@ApiCookieAuth('sessionCookie')
@Controller('marketplace')
export class ImagesController {
  constructor(private readonly svc: ImagesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/catalog-items/:itemId/images — liste galerie
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste la **galerie complète** d'un article (triée par `position ASC`).
   *
   * ⚠️ **Pas de pagination** — 21 images max par article (CHECK DB
   *    `position 0..20`). Payload borné (~21 × 400 octets ≈ 8 Ko).
   *
   * ⚠️ **Aucun throw** — liste vide (`{ items: [] }`) est un résultat
   *    valide (article sans image). Un `:itemId` inconnu retourne
   *    également une liste vide (RLS filtre 0 row → pas de 404).
   *    Sémantique « liste vide = aucune image », pas « article absent ».
   *
   * ⚠️ **Tri `(position ASC)`** — première image en tête. Utilisé tel
   *    quel par le client pour afficher la galerie dans l'ordre défini
   *    par `reorder`.
   *
   * @param ctx           Contexte requête
   * @param catalogItemId UUID de l'article (validé par
   *                      `ParseUUIDPipe` — 400 si mal formé, émis AVANT
   *                      le handler)
   * @returns             `{ items }` — galerie complète triée par
   *                      `position ASC` (vide si aucune image)
   *
   * @throws ForbiddenException (403, `marketplace.read`) si la
   *         permission est absente
   */
  @Get('catalog-items/:itemId/images')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Lister la galerie d’images d’un article',
    description:
      'Retourne la galerie **complète** de l’article triée par ' +
      '`position ASC`. Pas de pagination — 21 images max par article. ' +
      'Liste vide si aucune image, PAS 404 (RLS filtre 0 row).',
  })
  @ApiParam({
    name: 'itemId',
    format: 'uuid',
    description: 'UUID de l’article du catalogue',
    example: '3c2e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiResponse({
    status: 200,
    type: ListImagesResponseDto,
    description: 'Galerie complète (vide si aucune image)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  async listForItem(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) catalogItemId: string,
  ): Promise<ListImagesResponseDto> {
    return this.svc.listForItem(ctx, catalogItemId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/marketplace/catalog-items/:itemId/images — création
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle image pour un article (201 Created).
   *
   * ⚠️ **`requireOrgId` côté service** — la création a besoin de
   *    `ctx.organizationId` (passé au repo pour l'INSERT). Son absence
   *    = bug câblage (OrganizationGuard manquant) → 500.
   *
   * ⚠️ **`position` obligatoire** — le client DOIT fournir un slot
   *    libre parmi 0..20. Pas d'auto-assign serveur (race condition
   *    entre deux clients simultanés — le client re-fetche en cas de
   *    409).
   *
   * ⚠️ **Pas de pré-check `catalogItemId`** — la FK composite
   *    `(catalog_item_id, organization_id)` → `catalog_items(id,
   *    organization_id)` garantit l'existence ET l'appartenance à
   *    l'org. Article absent → 23503 → **404 `catalog_items.not_found`**
   *    via le filtre global.
   *
   * ⚠️ **Conflits `position` / `isPrimary`** — un `position` occupé ou
   *    une seconde `isPrimary=true` → SQLSTATE 23505 → **409**
   *    (`images.position_taken` ou `images.primary_already_set`) via
   *    le filtre global.
   *
   * ⚠️ **URL HTTPS obligatoire** — CHECK DB `url ~ '^https://'`. Zod
   *    échoue plus tôt avec un message clair.
   *
   * ⚠️ **`width` / `height` remplis par le client** — après upload, le
   *    frontend lit les dimensions natives et les envoie. Le serveur
   *    ne les extrait PAS (pas de `sharp`, pas de `image-size` — coût
   *    CPU + surface d'attaque).
   *
   * @param ctx           Contexte requête
   * @param catalogItemId UUID de l'article (path)
   * @param body          Body validé par `CreateImageSchema`
   * @returns             Le DTO image créée (10 champs)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404, `catalog_items.not_found`) si
   *         l'article est absent ou d'une autre org (23503 filtre)
   * @throws ConflictException (409) si position occupée (`images.position_taken`)
   *         ou primaire déjà définie (`images.primary_already_set`)
   * @throws BadRequestException (400) si le body est invalide (URL non
   *         HTTPS, position hors 0..20, width/height hors bornes)
   */
  @Post('catalog-items/:itemId/images')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Ajouter une image à un article',
    description:
      'Ajoute une image à la galerie de l’article. `position` (0..20) ' +
      'obligatoire et **unique** dans la galerie — 409 si occupée. Au ' +
      'plus une image `isPrimary=true` par article — 409 si déjà ' +
      'définie. Pour changer la primaire : `POST /:id/primary`.',
  })
  @ApiParam({
    name: 'itemId',
    format: 'uuid',
    description: 'UUID de l’article du catalogue',
  })
  @ApiBody({ type: CreateImageRequest })
  @ApiResponse({
    status: 201,
    type: ImageResponse,
    description: 'Image créée',
  })
  @ApiResponse({
    status: 400,
    description:
      'Body invalide — URL non-HTTPS, position hors 0..20, width/height ' +
      'hors bornes',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Article introuvable (FK composite 23503) — code ' +
      '`catalog_items.not_found`',
  })
  @ApiResponse({
    status: 409,
    description:
      'Position occupée (`images.position_taken`) OU primaire déjà ' +
      'définie (`images.primary_already_set`)',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) catalogItemId: string,
    @Body(new ZodValidationPipe(CreateImageSchema))
    body: CreateImageDto,
  ): Promise<ImageResponse> {
    return this.svc.create(ctx, catalogItemId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PUT /v1/marketplace/catalog-items/:itemId/images/reorder — réordonnancement
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Réordonne les images d'un article de manière **atomique**.
   *
   * ⚠️ **ORDRE CRITIQUE — DÉCLARÉ AVANT `:id`** — `reorder` est un
   *    segment **statique**. Un futur `PUT /:id` (réordonnancement
   *    unitaire) capterait `/reorder` avec `:id = 'reorder'` →
   *    `ParseUUIDPipe` → 400. Convention statique-first, cohérente
   *    avec `categories/tree` avant `:id`.
   *
   * ⚠️ **Contrat `ReorderImagesSchema`** (validé par Zod AVANT le
   *    handler) :
   *      - `items` non vide, ≤ 21 éléments.
   *      - `id` uniques (400 `VALIDATION_ERROR` si doublon).
   *      - `position` uniques (400 `VALIDATION_ERROR` si doublon).
   *      - Chaque `position` ∈ 0..20.
   *
   * ⚠️ **Vérification service — TOUS les `id` appartiennent à
   *    l'article** — le repo ignore silencieusement les IDs inconnus
   *    (UPDATE 0 ligne). Le service `reorder` fait un pré-check via
   *    `listForItem` et lève **404 `images.not_found`** si un ID est
   *    absent (message UX propre, pas de no-op silencieux).
   *
   * ⚠️ **`SET CONSTRAINTS DEFERRED` — migration V2 requise** — la
   *    contrainte UNIQUE `(catalog_item_id, position)` DOIT être
   *    `DEFERRABLE INITIALLY IMMEDIATE` (migration V2). Sans elle,
   *    `reorder` échoue avec `cannot be deferred` → **500**. Dette V1
   *    documentée.
   *
   * ⚠️ **Positions cibles occupées par un autre item de la même
   *    requête** — le `SET CONSTRAINTS DEFERRED` résout ce cas
   *    atomiquement (vérification à COMMIT). Les swaps A:0 ↔ B:1
   *    fonctionnent. Si une position est occupée par une image NON
   *    incluse dans la requête → SQLSTATE 23505 au COMMIT → **409
   *    `images.position_taken`** via le filtre global.
   *
   * ⚠️ **Réponse** — la galerie **complète** dans son état final
   *    (`ListImagesResponseDto`). Le client n'a pas à re-fetcher.
   *
   * @param ctx           Contexte requête
   * @param catalogItemId UUID de l'article (path)
   * @param body          Body validé par `ReorderImagesSchema`
   * @returns             Galerie complète réordonnée
   *
   * @throws NotFoundException (404, `images.not_found`) si l'un des
   *         `id` n'appartient pas à l'article
   * @throws ConflictException (409, `images.position_taken`) si une
   *         position cible est occupée par une image hors requête (23505
   *         au COMMIT)
   * @throws InternalServerErrorException (500) si la migration V2
   *         `DEFERRABLE` n'est pas appliquée (`cannot be deferred`)
   * @throws BadRequestException (400) si le body est invalide (IDs ou
   *         positions dupliqués, array vide, > 21 items)
   */
  @Put('catalog-items/:itemId/images/reorder')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Réordonner les images d’un article (atomique)',
    description:
      'Réaffecte les positions d’une partie ou de la totalité des images ' +
      'd’un article. `items` non vide, IDs uniques, positions uniques. ' +
      'Opération atomique via `SET CONSTRAINTS DEFERRED` (permet les ' +
      'swaps A:0 ↔ B:1). Retourne la galerie complète en état final.',
  })
  @ApiParam({
    name: 'itemId',
    format: 'uuid',
    description: 'UUID de l’article du catalogue',
  })
  @ApiBody({ type: ReorderImagesRequest })
  @ApiResponse({
    status: 200,
    type: ListImagesResponseDto,
    description: 'Galerie complète réordonnée',
  })
  @ApiResponse({
    status: 400,
    description:
      'Body invalide — items vide ou > 21, IDs dupliqués, positions ' +
      'dupliquées, position hors 0..20',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Un des IDs n’appartient pas à l’article — code ' + '`images.not_found`',
  })
  @ApiResponse({
    status: 409,
    description:
      'Position cible occupée par une image hors requête — code ' +
      '`images.position_taken`',
  })
  async reorder(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) catalogItemId: string,
    @Body(new ZodValidationPipe(ReorderImagesSchema))
    body: ReorderImagesDto,
  ): Promise<ListImagesResponseDto> {
    return this.svc.reorder(ctx, catalogItemId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/catalog-items/:itemId/images/:id — détail
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Détail d'une image par UUID (admin org-scoped).
   *
   * ⚠️ **RLS fait foi** — un UUID d'une image d'une autre org retourne
   *    `null` (RLS rejette avant la lecture) → 404 uniforme
   *    `images.not_found`.
   *
   * ⚠️ **Le path contient `:itemId` + `:id`** — mais le repo ne
   *    vérifie pas l'appartenance de `:id` à `:itemId` (l'UUID image
   *    est unique globalement, la RLS par org suffit). Un `:id` valide
   *    avec un `:itemId` différent retournerait quand même l'image
   *    (cohérence `:itemId` décorative). Comportement acceptable :
   *    l'UI n'envoie que des paires cohérentes, et la RLS garantit
   *    l'isolation cross-org.
   *
   * @param ctx           Contexte requête
   * @param catalogItemId UUID de l'article (path — décoratif côté repo)
   * @param id            UUID de l'image (validé par `ParseUUIDPipe`)
   * @returns             Le DTO image complet (10 champs)
   *
   * @throws NotFoundException (404, `images.not_found`) si introuvable
   *         / hors périmètre RLS
   */
  @Get('catalog-items/:itemId/images/:id')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Détail d’une image',
    description:
      'Retourne l’image identifiée par `:id`. Le path `:itemId` est ' +
      'décoratif (l’UUID image est unique globalement, la RLS filtre ' +
      'par organisation).',
  })
  @ApiParam({
    name: 'itemId',
    format: 'uuid',
    description: 'UUID de l’article du catalogue',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’image',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiResponse({
    status: 200,
    type: ImageResponse,
    description: 'Image retournée',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Image introuvable — code `images.not_found`',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) _catalogItemId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImageResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/marketplace/catalog-items/:itemId/images/:id — mise à jour
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel d'une image.
   *
   * ⚠️ **`isPrimary` EXCLU** — absent du `UpdateImageDto` (Zod
   *    `.strict()` refuse l'override). Pour changer la primaire :
   *    `POST /:id/primary`.
   *
   * ⚠️ **Body vide accepté** — PATCH idempotent (le repo retourne
   *    l'état courant sans UPDATE inutile).
   *
   * ⚠️ **Conflit `position`** — si la nouvelle position est occupée
   *    par une autre image → SQLSTATE 23505 → **409
   *    `images.position_taken`** via le filtre global. Pour un swap
   *    (échange de deux positions), utiliser `PUT /reorder`.
   *
   * @param ctx           Contexte requête
   * @param catalogItemId UUID de l'article (path — décoratif)
   * @param id            UUID de l'image (path)
   * @param body          Champs validés par `UpdateImageSchema`
   * @returns             Le DTO image mis à jour
   *
   * @throws NotFoundException (404, `images.not_found`) si introuvable
   *         / autre org
   * @throws ConflictException (409, `images.position_taken`) si la
   *         nouvelle position est occupée
   * @throws BadRequestException (400) si le body est invalide
   */
  @Patch('catalog-items/:itemId/images/:id')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Mettre à jour une image',
    description:
      'Patch partiel : `url`, `altText`, `position`, `width`, `height`. ' +
      '`isPrimary` EXCLU — utiliser `POST /:id/primary`. La position ' +
      'peut échouer avec 409 si occupée — utiliser `/reorder` pour les ' +
      'swaps. Body vide accepté (idempotent).',
  })
  @ApiParam({
    name: 'itemId',
    format: 'uuid',
    description: 'UUID de l’article du catalogue',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’image',
  })
  @ApiBody({ type: UpdateImageRequest })
  @ApiResponse({
    status: 200,
    type: ImageResponse,
    description: 'Image mise à jour',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Image introuvable — code `images.not_found`',
  })
  @ApiResponse({
    status: 409,
    description: 'Nouvelle position occupée — code `images.position_taken`',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) _catalogItemId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateImageSchema))
    body: UpdateImageDto,
  ): Promise<ImageResponse> {
    return this.svc.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/marketplace/catalog-items/:itemId/images/:id — suppression
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime une image (**HARD DELETE**, 204 No Content).
   *
   * ⚠️ **HARD DELETE** (pas de soft-disable) — contrairement aux
   *    articles / catégories / attributs, les images n'ont aucune FK
   *    entrante. La suppression est physique.
   *
   * ⚠️ **Trigger `catalog_item_images_sync`** — si l'image supprimée
   *    était `is_primary=true`, `catalog_items.image_url` passe à
   *    `NULL` (aucune primaire n'est auto-promue). Le client doit
   *    appeler explicitement `/primary` sur une autre image s'il en
   *    reste.
   *
   * ⚠️ **404 strict** — si l'image n'existe pas (déjà supprimée ou
   *    jamais créée), le service lève **404 `images.not_found`**.
   *    Idempotence sémantique (204 sur no-op) **rejetée** — décision
   *    V1 : DELETE strict pour distinguer « absente » de « supprimée ».
   *
   * ⚠️ **`204 No Content`** — `@HttpCode(HttpStatus.NO_CONTENT)`
   *    explicite (le service retourne `void`).
   *
   * @param ctx           Contexte requête
   * @param catalogItemId UUID de l'article (path — décoratif)
   * @param id            UUID de l'image (path)
   *
   * @throws NotFoundException (404, `images.not_found`) si l'image
   *         n'existe pas
   */
  @Delete('catalog-items/:itemId/images/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Supprimer une image (hard DELETE)',
    description:
      'Supprime physiquement l’image. Si elle était primaire, ' +
      '`catalog_items.image_url` est mis à NULL par le trigger ' +
      '`catalog_item_images_sync` (aucune auto-promotion). 204 sans ' +
      'body en cas de succès, 404 strict si absente.',
  })
  @ApiParam({
    name: 'itemId',
    format: 'uuid',
    description: 'UUID de l’article du catalogue',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’image',
  })
  @ApiResponse({ status: 204, description: 'Image supprimée' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Image introuvable — code `images.not_found`',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) _catalogItemId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.svc.delete(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/marketplace/catalog-items/:itemId/images/:id/primary
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Définit une image comme primaire de son article (**action
   * transactionnelle idempotente**).
   *
   * ⚠️ **`POST` → `200 OK` (PAS 201)** — bien que le verbe soit POST,
   *    `setPrimary` n'est **PAS une création**. C'est une bascule
   *    d'état (désactive l'ancienne primaire, active la nouvelle dans
   *    une transaction). `@HttpCode(HttpStatus.OK)` **explicite** pour
   *    neutraliser le défaut NestJS (`POST` → 201).
   *
   * ⚠️ **3 opérations côté service** :
   *      1. `listForItem` — pré-check que `imageId` appartient à
   *         `catalogItemId` (sinon 404 `images.not_found`, message UX
   *         propre, pas de rollback inutile du repo).
   *      2. `repo.setPrimary` — transactionnel : désactive l'ancienne
   *         primaire (`id <> imageId`) puis active la nouvelle dans
   *         `runnerLocal.run`.
   *      3. `listForItem` — re-fetch pour retourner la galerie
   *         complète en état final (ancienne désactivée, nouvelle
   *         activée). Le client n'a pas à re-fetcher.
   *
   * ⚠️ **Idempotent** — si `imageId` est déjà primaire, le repo exclut
   *    `imageId` du SET de désactivation → no-op. Résultat : 200 avec
   *    la galerie inchangée.
   *
   * ⚠️ **Réponse** — la galerie **complète** (pas juste l'image mise à
   *    jour). Le client voit l'état final du swap sans round-trip
   *    supplémentaire.
   *
   * @param ctx           Contexte requête
   * @param catalogItemId UUID de l'article (path)
   * @param imageId       UUID de l'image à promouvoir (path)
   * @returns             Galerie complète avec `imageId` en primaire
   *
   * @throws NotFoundException (404, `images.not_found`) si `imageId`
   *         n'appartient pas à l'article (pré-check) ou si l'article
   *         est introuvable (re-fetch retourne vide)
   */
  @Post('catalog-items/:itemId/images/:id/primary')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Définir une image comme primaire (action idempotente)',
    description:
      'Bascule l’image `:id` en primaire de l’article. Transactionnel : ' +
      'désactive l’ancienne primaire puis active la nouvelle. **POST ' +
      'retourne 200 OK** (action idempotente, pas de création). ' +
      'Retourne la galerie complète en état final.',
  })
  @ApiParam({
    name: 'itemId',
    format: 'uuid',
    description: 'UUID de l’article du catalogue',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’image à promouvoir',
  })
  @ApiResponse({
    status: 200,
    type: ListImagesResponseDto,
    description: 'Galerie complète avec `:id` en primaire',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Image `:id` n’appartient pas à l’article (ou article introuvable) ' +
      '— code `images.not_found`',
  })
  async setPrimary(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) catalogItemId: string,
    @Param('id', ParseUUIDPipe) imageId: string,
  ): Promise<ListImagesResponseDto> {
    return this.svc.setPrimary(ctx, catalogItemId, imageId);
  }
}
