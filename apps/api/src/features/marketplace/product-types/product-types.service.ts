/**
 * Rôle : Service **HTTP-facing** du référentiel **GLOBAL des types de
 * produits**. Mappe `ProductTypeRow → ProductTypeResponse`, 404
 * uniformes, applique le **default `isActive = true`** côté service
 * (le DTO laisse `isActive` optionnel).
 *
 * ⚠️ **Table PLATEFORME — PAS org-scoped** — partagée entre toutes les
 *    organisations. Aucune RLS `tenant_isolation`. Le repo reçoit un
 *    `TenantContext` (requis par le runner), mais ses valeurs
 *    (`userId`, `organizationIds`) ne filtrent rien — la policy
 *    `app_full_access` (migration 0021) autorise la lecture universelle.
 *
 * ⚠️ **Écritures plateforme** — les méthodes de création, mise à jour
 *    et désactivation logique sont appelées par les routes protégées
 *    (`PlatformRoleGuard` + `platform.manage_marketplace`). La migration
 *    `0044_product_types_admin_crud` rétablit les privilèges SQL requis.
 *
 * ⚠️ **`TenantContext` (PAS `RequestContext`)** — endpoints `@Public()`,
 *    pas de session. Le controller passe `{ userId: null,
 *    organizationIds: [] }`. Pas de `requireOrgId` : aucun
 *    `organizationId` à vérifier (table globale).
 *
 * ⚠️ **`isActive` default appliqué ICI** — le DTO `ListProductTypesQuery`
 *    laisse `isActive` optionnel (`.optional()`). Le service convertit
 *    `undefined → true` avant l'appel au repo :
 *      - absent → **`true`** (actifs seulement — comportement attendu
 *        par le frontend : ne pas proposer les types désactivés dans
 *        les formulaires de création).
 *      - `true` explicite → **`true`** (idem).
 *      - `false` explicite → **`false`** (admin qui veut voir les
 *        désactivés — usage rare).
 *
 *    ⚠️ **Pourquoi pas Zod `.default(true)` ?** — un default Zod
 *    s'appliquerait aussi à `?isActive=` (chaîne vide) et au cas où le
 *    client envoie une valeur falsy sans intention de filtrer. Le
 *    service décide explicitement : `undefined → true`, mais une
 *    valeur explicite est respectée telle quelle (y compris `false`).
 *
 * ⚠️ **Pagination simple `limit` + `offset`** — le tri
 *    `(sort_order ASC, code ASC)` reste déterministe; le code primaire
 *    reste immuable même si les administrateurs modifient les autres
 *    champs.
 *
 *    ⚠️ **`total` retourné par le repo** — `Promise.all` dans le repo
 *    calcule `COUNT(*)` (sans LIMIT/OFFSET) en parallèle du SELECT
 *    paginé. Le service passe `total` tel quel au DTO (avec `limit` et
 *    `offset` en echo pour que le client sache où il en est).
 *
 * ⚠️ **`findByCode` — inclut les types désactivés** — le repo ne
 *    filtre PAS sur `is_active` (`WHERE code = $1` seul). Un article
 *    historique peut référencer un type désactivé via
 *    `catalog_items.product_type_code` ; le client veut afficher son
 *    `label` même s'il n'est plus proposé dans les nouvelles créations.
 *    Le 404 n'arrive QUE si le code est totalement inconnu (jamais
 *    seedé ou supprimé par migration).
 *
 * ⚠️ **Codes d'erreur stables** (RFC 7807-like) :
 *    - `product_types.not_found` (404) — code inconnu.
 *    - `product_types.already_disabled` (409) — désactivation répétée.
 *
 * ⚠️ **Contexte d'accès distinct** — les lectures publiques reçoivent
 *    un contexte anonyme; les mutations n'arrivent au service qu'après
 *    les guards de rôle plateforme et de permission.
 *
 * ⚠️ **Pas d'audit `audit_events` ici** — l'autorisation est vérifiée
 *    par les guards partagés; la persistance suit les patterns CRUD
 *    existants de la feature Marketplace.
 *
 * ⚠️ **Pas de use-case** — les opérations restent de simples appels
 *    repository et mappings de 404/409, sans orchestration transactionnelle.
 *
 * ⚠️ **Pas de pré-check pour les mises à jour** — le repository retourne
 *    `null` si le code est absent; seule la désactivation fait une
 *    lecture secondaire afin de distinguer 404 d'une désactivation
 *    répétée (409).
 *
 * Dépend de :
 *   - `./product-types.repository.ts` (`ProductTypesRepository`,
 *     `ProductTypeRow`)
 *   - `./product-types.dto.ts` (schémas CRUD et DTO de réponse)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées : `product_types` et les tables d'association /
 * définitions (via repo).
 *
 * Migrations concernées :
 *   - `0018_commerce_payroll` (create + seed 28 types)
 *   - `0021_rls_supabase_hardening` (privilèges initiaux en lecture seule)
 *   - `0043_product_attribute_platform_management` (attributs associés)
 *   - `0044_product_types_admin_crud` (écritures plateforme)
 */

import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreateProductTypeDto,
  ListProductTypesQuery,
  ListProductTypesResponseDto,
  ProductTypeResponse,
  UpdateProductTypeDto,
} from './product-types.dto';
import {
  ProductTypesRepository,
  type ProductTypeRow,
} from './product-types.repository';

@Injectable()
export class ProductTypesService {
  private readonly logger = new Logger(ProductTypesService.name);

  /**
   * @param repo Dépôt SQL du référentiel global `product_types`.
   */
  constructor(private readonly repo: ProductTypesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — LISTE PAGINÉE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des types de produits (référentiel global).
   *
   * ⚠️ **`isActive` default appliqué ICI** — `undefined → true` avant
   *    l'appel au repo. Voir JSDoc en tête de fichier pour la
   *    justification (comportement attendu par le frontend).
   *
   * ⚠️ **Retour `{ items, total, limit, offset }`** — pas de
   *    `nextCursor` (pagination simple). `limit` et `offset` sont
   *    renvoyés en **echo** pour que le client sache où il en est dans
   *    la pagination (`total`, `limit`, `offset` → nombre de pages).
   *
   * ⚠️ **Aucun throw** — une liste vide (`[]`, `total = 0`) est un
   *    résultat valide.
   *
   * ⚠️ **Pas de `requireOrgId`** — table globale. Le `TenantContext`
   *    est passé au repo tel quel (requis par le `TenantContextRunner`),
   *    mais ses valeurs ne filtrent rien (pas de RLS tenant).
   *
   * @param ctx   Contexte tenant (`{ userId: null, organizationIds: [] }`
   *              posé par le controller `@Public()`)
   * @param query Filtres + pagination (validés par
   *              `ListProductTypesQuerySchema`)
   * @returns `{ items, total, limit, offset }`
   */
  async list(
    ctx: TenantContext,
    query: ListProductTypesQuery,
  ): Promise<ListProductTypesResponseDto> {
    // Default applicatif : `undefined → true`. Une valeur explicite
    // (`true` ou `false`) est respectée telle quelle.
    const effectiveQuery: ListProductTypesQuery = {
      ...query,
      isActive: query.isActive === undefined ? true : query.isActive,
    };

    const { items, total } = await this.repo.list(ctx, effectiveQuery);

    return {
      items: items.map(toResponse),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — DÉTAIL PAR CODE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge un type de produit par son code (clé primaire).
   *
   * ⚠️ **Inclut les types désactivés** — le repo ne filtre PAS sur
   *    `is_active`. Un article historique peut référencer un type
   *    désactivé via `catalog_items.product_type_code` ; le client
   *    veut pouvoir afficher son `label` même s'il n'est plus proposé
   *    dans les nouvelles créations. Le 404 n'arrive QUE si le code
   *    est totalement inconnu.
   *
   * ⚠️ **Pas de `requireOrgId`** — table globale (référentiel
   *    plateforme).
   *
   * @param ctx  Contexte tenant (`{ userId: null, organizationIds: [] }`)
   * @param code Code snake_case du type (`tshirt`, `sneaker`, etc.)
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `product_types.not_found`) si le
   *         code est inconnu
   */
  async findByCode(
    ctx: TenantContext,
    code: string,
  ): Promise<ProductTypeResponse> {
    const row = await this.repo.findByCode(ctx, code);
    if (!row) throw notFoundProductType(code);
    return toResponse(row);
  }

  /**
   * Crée un type global.
   *
   * Les collisions de code restent des violations d'unicité PostgreSQL
   * et sont converties en réponse HTTP 409 par le filtre partagé.
   *
   * @param ctx Contexte plateforme
   * @param dto Body validé par `CreateProductTypeSchema`
   * @returns Le type créé
   */
  async create(
    ctx: TenantContext,
    dto: CreateProductTypeDto,
  ): Promise<ProductTypeResponse> {
    const row = await this.repo.create(ctx, dto);
    this.logger.log(`Created global product type ${row.code}`);
    return toResponse(row);
  }

  /**
   * Modifie partiellement un type sans changer son code primaire.
   *
   * @param ctx Contexte plateforme
   * @param code Code primaire immuable
   * @param dto Champs validés par `UpdateProductTypeSchema`
   * @returns Le type mis à jour
   * @throws NotFoundException (404, `product_types.not_found`)
   */
  async update(
    ctx: TenantContext,
    code: string,
    dto: UpdateProductTypeDto,
  ): Promise<ProductTypeResponse> {
    const row = await this.repo.update(ctx, code, dto);
    if (!row) throw notFoundProductType(code);
    this.logger.log(`Updated global product type ${code}`);
    return toResponse(row);
  }

  /**
   * Désactive un type sans supprimer les articles existants.
   *
   * @param ctx Contexte plateforme
   * @param code Code primaire immuable
   * @returns Le type désactivé
   * @throws NotFoundException (404) si le code est inconnu
   * @throws ConflictException (409, `product_types.already_disabled`)
   *         si le type est déjà inactif
   */
  async softDisable(
    ctx: TenantContext,
    code: string,
  ): Promise<ProductTypeResponse> {
    const row = await this.repo.softDisable(ctx, code);
    if (row) {
      this.logger.log(`Disabled global product type ${code}`);
      return toResponse(row);
    }

    const existing = await this.repo.findByCode(ctx, code);
    if (!existing) throw notFoundProductType(code);

    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Type de produit déjà désactivé',
      status: 409,
      detail: `Le type de produit "${code}" est déjà désactivé.`,
      code: 'product_types.already_disabled',
    });
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES (fonctions pures, testables indépendamment)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * `NotFoundException` uniforme pour les types de produits introuvables.
 *
 * ⚠️ **Code stable `product_types.not_found`** — utilisé par le
 *    frontend pour distinguer les 404 métier des 404 infra.
 */
function notFoundProductType(code: string): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: 'Type de produit introuvable',
    status: 404,
    detail:
      `Aucun type de produit avec le code "${code}" (référentiel ` + `global).`,
    code: 'product_types.not_found',
  });
}

/**
 * Mapper `ProductTypeRow → ProductTypeResponse`.
 *
 * ⚠️ **9 champs mappés** — correspondance exacte avec le DTO
 *    `ProductTypeResponse`. Pas de `organizationId` (table globale).
 *
 * ⚠️ **Date convertie en ISO string** (`toISOString()`). `pg`
 *    retourne des `Date` JS pour `timestamptz`.
 *
 * ⚠️ **`scope` passthrough** — string castée `::text` par le repo
 *    (enum PostgreSQL → string). Les écritures valident la valeur via
 *    les schémas Zod; la lecture fait confiance à l'enum PostgreSQL.
 */
function toResponse(row: ProductTypeRow): ProductTypeResponse {
  return {
    code: row.code,
    label: row.label,
    scope: row.scope,
    iconName: row.iconName,
    attributeDefinitionCodes: row.attributeDefinitionCodes,
    attributeDefinitionCount: row.attributeDefinitionCount,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
  };
}
