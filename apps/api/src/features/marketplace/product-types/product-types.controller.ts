/**
 * Rôle : Contrôleur HTTP du **référentiel GLOBAL des types de produits**
 * (marketplace). Lecture publique et mutations plateforme sous
 * `/v1/marketplace/product-types/*` (préfixe `v1` posé par `main.ts`) :
 *
 *    | Verbe | Route                                              | Méthode service  | Auth         | Code HTTP |
 *    |---|---|---|---|---|
 *    | `GET`   | `/v1/marketplace/product-types`                   | `list`           | `@Public()`  | 200       |
 *    | `GET`   | `/v1/marketplace/product-types/:code`             | `findByCode`     | `@Public()`  | 200       |
 *    | `POST`  | `/v1/marketplace/product-types`                   | `create`         | plateforme  | 201       |
 *    | `PATCH` | `/v1/marketplace/product-types/:code`             | `update`         | plateforme  | 200       |
 *    | `DELETE`| `/v1/marketplace/product-types/:code`             | `softDisable`    | plateforme  | 200       |
 *
 * ⚠️ **Table PLATEFORME GLOBALE — PAS org-scoped** — `product_types`
 *    est partagée entre les organisations. La lecture reste publique;
 *    les mutations sont protégées par `PlatformRoleGuard` et
 *    `platform.manage_marketplace`.
 *
 * ⚠️ **Désactivation logique** — DELETE met `is_active` à false et
 *    conserve les articles référencés. PATCH avec `isActive: true`
 *    réactive la ligne. Le code primaire n'est jamais modifiable.
 *    Les définitions d'attribut sont configurées séparément par scope,
 *    puis associées par `PlatformProductTypeAttributeLinksController`.
 *
 * ⚠️ **Permissions par méthode** — GET est public et n'a aucune
 *    permission. POST/PATCH/DELETE exigent le rôle plateforme et
 *    `platform.manage_marketplace`.
 *
 * ⚠️ **Pas de `ParseUUIDPipe` sur `:code`** — `code` est un identifiant
 *    lisible (`tshirt`, `sneaker`, `sac-a-main`) en snake_case,
 *    **PAS un UUID**. Le service retourne 404 uniforme
 *    `product_types.not_found` si le code est inconnu. Pas de
 *    validation regex en amont (le repo utilise des requêtes
 *    paramétrées — pas d'injection possible).
 *
 * ⚠️ **Pas de `TenantContext` explicite au controller** — la méthode
 *    service accepte `TenantContext` mais le controller lui passe
 *    `RequestContext` (structural subset). Compatible sans cast : le
 *    `RequestContext` posé par `@CurrentContext()` a les champs
 *    `userId: string | null` + `organizationIds: string[]` attendus
 *    par `TenantContext`. Un `toTenantCtx` explicite serait du bruit
 *    (aucune propriété `organizationId` singulière à retirer dans le
 *    cas présent — la table est globale, la valeur est ignorée).
 *
 * ⚠️ **Pagination simple `limit` + `offset`** — PAS de curseur keyset.
 *    Le service retourne `{ items, total, limit, offset }` — `total` est
 *    calculé côté repo (COUNT parallèle au SELECT paginé), `limit` et
 *    `offset` sont renvoyés en **echo** pour que le client calcule le
 *    nombre de pages.
 *
 * ⚠️ **`isActive` default — appliqué par le SERVICE (PAS par Zod)** —
 *    le DTO laisse `isActive` optionnel ; le service convertit
 *    `undefined → true` avant l'appel au repo. Conséquence
 *    observable : `GET /product-types` (sans query) retourne
 *    **uniquement les types actifs** (comportement attendu par les
 *    formulaires de création qui ne doivent pas proposer les types
 *    désactivés). L'admin qui veut les désactivés passe
 *    `?isActive=false` explicitement.
 *
 *    ⚠️ **Pourquoi pas Zod `.default(true)` ?** — un default Zod
 *    s'appliquerait aussi à `?isActive=` (chaîne vide) qui pourrait
 *    être interprété comme « pas de préférence » par le client. Le
 *    service distingue `undefined → true` (défaut) d'une valeur
 *    explicite (`false` respecté).
 *
 * ⚠️ **Guards globaux** — les guards globaux ignorent les GET publics.
 *    Les mutations ajoutent `PlatformRoleGuard`; `PermissionsGuard`
 *    valide ensuite l'autorisation de gestion Marketplace.
 *
 * ⚠️ **Pas de collision de routes** —
 *    - `GET /product-types` (2 segments après marketplace) — distinct
 *      de `GET /product-types/:code` (3 segments).
 *    - Distinct de `GET /categories/:id` (base différente).
 *    - NestJS matche par préfixe de contrôleur — aucun conflit.
 *
 * ⚠️ **Réponses de mutation** — POST retourne 201; PATCH et DELETE
 *    logique retournent 200 avec la ligne modifiée.
 *
 * Dépend de :
 *   - `./product-types.service.ts` (`ProductTypesService`)
 *   - `./product-types.dto.ts` (schémas Zod + classes OpenAPI + types)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`CurrentContext`, `RequestContext`)
 *   - `../../../common/decorators/public.decorator.ts` (`Public`)
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `product_types` (via service → repo).
 *
 * Migrations concernées :
 *   - `0018_commerce_payroll` (création et seed initial)
 *   - `0021_rls_supabase_hardening` (privilèges initiaux en lecture seule)
 *   - `0044_product_types_admin_crud` (écritures plateforme)
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CreateProductTypeBodyDto,
  CreateProductTypeSchema,
  ListProductTypesQueryDto,
  ListProductTypesQuerySchema,
  ListProductTypesResponseDto,
  ProductTypeResponse,
  UpdateProductTypeBodyDto,
  UpdateProductTypeSchema,
  type CreateProductTypeDto,
  type ListProductTypesQuery,
  type UpdateProductTypeDto,
} from './product-types.dto';
import { ProductTypesService } from './product-types.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP du référentiel global des types de produits.
 *
 * Les lectures sont publiques; les mutations exigent le rôle plateforme
 * et `platform.manage_marketplace`.
 */
@ApiTags('marketplace/product-types')
@ApiCookieAuth('sessionCookie')
@Controller('marketplace/product-types')
export class ProductTypesController {
  constructor(private readonly svc: ProductTypesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/product-types — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des types de produits (référentiel global).
   *
   * ⚠️ **Pagination simple `limit` + `offset`** — tri déterministe
   *    `(sort_order ASC, code ASC)`. Les codes restent immuables;
   *    les nouveaux types n'altèrent pas les identifiants existants.
   *
   * ⚠️ **`isActive` default `true` appliqué par le SERVICE** —
   *    `GET /product-types` (sans query) retourne **uniquement les
   *    types actifs**. L'admin qui veut les désactivés passe
   *    `?isActive=false` explicitement. Voir JSDoc en tête de
   *    fichier pour la justification du default applicatif (vs Zod
   *    default).
   *
   * ⚠️ **`total` calculé côté repo** — `Promise.all` (COUNT + SELECT
   *    paginé) — `total` reflète le nombre TOTAL de rows matchant les
   *    filtres, PAS le nombre dans la page courante. Le client calcule
   *    `Math.ceil(total / limit)` pour le nombre de pages.
   *
   * ⚠️ **Aucun throw** — liste vide valide (`items: []`, `total: 0`).
   *
   * ⚠️ **Pas de `@RequirePermission`** — endpoint `@Public()`.
   *
   * @param ctx   Contexte tenant anonyme (`@Public()`)
   * @param query Filtres + pagination (validés par
   *              `ListProductTypesQuerySchema`)
   * @returns     `{ items, total, limit, offset }` — projection
   *              `ProductTypeResponse`
   */
  @Get()
  @Public()
  @ApiOperation({
    summary: 'Lister les types de produits (référentiel global)',
    description:
      'Retourne les types de produits disponibles du référentiel global. ' +
      'Pagination simple `limit` + `offset`. ' +
      'Tri déterministe `(sort_order ASC, code ASC)`. `isActive` ' +
      'absent → actifs seulement (default applicatif). Aucune ' +
      'authentification requise.',
  })
  @ApiQuery({ type: ListProductTypesQueryDto })
  @ApiResponse({
    status: 200,
    type: ListProductTypesResponseDto,
    description: 'Liste paginée des types de produits',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListProductTypesQuerySchema))
    query: ListProductTypesQuery,
  ): Promise<ListProductTypesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/product-types/:code — détail par code
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge un type de produit par son **code** (`tshirt`, `sneaker`,
   * etc.).
   *
   * ⚠️ **Inclut les types désactivés** — le repo ne filtre PAS sur
   *    `is_active`. Un article historique peut référencer un type
   *    désactivé via `catalog_items.product_type_code` — le client
   *    veut afficher son `label` même s'il n'est plus proposé dans les
   *    nouvelles créations. Le 404 n'arrive QUE si le code est
   *    totalement inconnu (jamais seedé ou supprimé par migration).
   *
   * ⚠️ **Pas de `ParseUUIDPipe`** — `:code` est une string snake_case,
   *    PAS un UUID. La validation est implicite : si le code n'existe
   *    pas en DB, le service retourne 404 uniforme
   *    `product_types.not_found`.
   *
   * ⚠️ **Pas de `@RequirePermission`** — endpoint `@Public()`.
   *
   * @param ctx  Contexte tenant anonyme (`@Public()`)
   * @param code Code snake_case du type (`tshirt`, `sneaker`, etc.)
   * @returns    Le DTO complet
   *
   * @throws NotFoundException (404, `product_types.not_found`) si le
   *         code est inconnu (jamais seedé ou supprimé par migration)
   */
  @Get(':code')
  @Public()
  @ApiOperation({
    summary: 'Détail d’un type de produit (par code)',
    description:
      'Retourne le type identifié par `:code`. Inclut les types ' +
      'désactivés (articles historiques). Le code est une string ' +
      'snake_case, PAS un UUID. Aucune authentification requise.',
  })
  @ApiParam({
    name: 'code',
    description:
      'Code snake_case du type (`tshirt`, `sneaker`, `sac-a-main`, …)',
    example: 'tshirt',
  })
  @ApiResponse({
    status: 200,
    type: ProductTypeResponse,
    description: 'Type de produit retourné',
  })
  @ApiResponse({
    status: 404,
    description: 'Code inconnu — code `product_types.not_found`',
  })
  async findByCode(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<ProductTypeResponse> {
    return this.svc.findByCode(ctx, code);
  }

  /**
   * Crée un type dans le référentiel global.
   *
   * Le code devient une clé primaire référencée par les articles et reste
   * immuable. Les associations d'attributs se configurent séparément.
   *
   * @param ctx Contexte de l'administrateur plateforme
   * @param body Champs validés par `CreateProductTypeSchema`
   * @returns Le type créé, associations d'attributs initialement vides
   */
  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Créer un type de produit global',
    description:
      'Crée un type dans le référentiel partagé. Réservé aux administrateurs ' +
      'plateforme avec la permission `platform.manage_marketplace`.',
  })
  @ApiBody({ type: CreateProductTypeBodyDto })
  @ApiResponse({ status: 201, type: ProductTypeResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé' })
  @ApiResponse({ status: 403, description: 'Permission plateforme requise' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateProductTypeSchema))
    body: CreateProductTypeDto,
  ): Promise<ProductTypeResponse> {
    return this.svc.create(ctx, body);
  }

  /**
   * Met à jour partiellement un type sans modifier son code.
   *
   * Changer le scope déclenche le nettoyage des associations d'attributs
   * qui appartiennent à l'ancien scope. Un body vide retourne l'état courant.
   *
   * @param ctx Contexte de l'administrateur plateforme
   * @param code Code primaire immuable
   * @param body Champs validés par `UpdateProductTypeSchema`
   * @returns Le type modifié
   * @throws NotFoundException (404, `product_types.not_found`) si absent
   */
  @Patch(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Modifier un type de produit global',
    description:
      'Met à jour les champs fournis. Le code est immuable; un changement ' +
      'de scope retire les associations d’attributs de l’ancien scope.',
  })
  @ApiParam({
    name: 'code',
    description: 'Code primaire immuable',
    example: 'coffee_beans',
  })
  @ApiBody({ type: UpdateProductTypeBodyDto })
  @ApiResponse({ status: 200, type: ProductTypeResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 403, description: 'Permission plateforme requise' })
  @ApiResponse({ status: 404, description: 'Code inconnu' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
    @Body(new ZodValidationPipe(UpdateProductTypeSchema))
    body: UpdateProductTypeDto,
  ): Promise<ProductTypeResponse> {
    return this.svc.update(ctx, code, body);
  }

  /**
   * Désactive un type sans supprimer les articles historiques qui le
   * référencent. PATCH avec `isActive: true` permet de le réactiver.
   *
   * @param ctx Contexte de l'administrateur plateforme
   * @param code Code primaire immuable
   * @returns Le type désactivé
   * @throws NotFoundException (404) si le code est inconnu
   * @throws ConflictException (409, `product_types.already_disabled`)
   *         si le type est déjà inactif
   */
  @Delete(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Désactiver un type de produit global',
    description:
      'Désactivation logique pour préserver les références existantes. ' +
      'Un PATCH avec `isActive: true` réactive le type.',
  })
  @ApiParam({
    name: 'code',
    description: 'Code primaire immuable',
    example: 'coffee_beans',
  })
  @ApiResponse({ status: 200, type: ProductTypeResponse })
  @ApiResponse({ status: 403, description: 'Permission plateforme requise' })
  @ApiResponse({ status: 404, description: 'Code inconnu' })
  @ApiResponse({ status: 409, description: 'Type déjà désactivé' })
  async softDisable(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<ProductTypeResponse> {
    return this.svc.softDisable(ctx, code);
  }
}
