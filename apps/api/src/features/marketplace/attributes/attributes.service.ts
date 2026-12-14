/**
 * Rôle : Service **HTTP-facing** des attributs produits — mapping
 * `AttributeDefinitionsRow → AttributeDefinitionResponse` et
 * `AttributeValuesRow → AttributeValueResponse`, 404 uniformes, plus
 * **deux invariants métier cross-DTO** :
 *
 *   1. **`updateDefinition`** — quand `possibleValues` est fourni, sa
 *      cohérence avec le `valueType` (immuable, connu en DB) est
 *      vérifiée AVANT l'UPDATE. Le DTO `UpdateAttributeDefinitionSchema`
 *      ne connaît pas le `valueType` (immuable) — la validation
 *      `select/multiselect → possibleValues requis` vs
 *      `autres → possibleValues interdits` ne peut PAS être faite au
 *      niveau Zod.
 *
 *   2. **`upsertValue`** — la forme de `value` est vérifiée contre le
 *      `valueType` de la définition AVANT l'UPSERT. Le DTO
 *      `SetAttributeValueSchema` accepte les 4 formes
 *      (string/number/boolean/string[]) sans connaître la définition
 *      (le `valueType` est déterminé par un SELECT sur
 *      `product_attribute_definitions`).
 *
 * ⚠️ **Pas de `create` (définition) avec refetch** — la création
 *    valide la cohérence via Zod (`CreateAttributeDefinitionSchema.refine`)
 *    en amont. Le service fait confiance au DTO déjà validé par
 *    `ZodValidationPipe` (défense en profondeur via CHECK DB en dernier
 *    recours).
 *
 * ⚠️ Les définitions sont partagées par scope, et chaque type n'expose que
 *    les définitions explicitement liées dans `product_type_attribute_definitions`.
 *    Seules les écritures de valeurs nécessitent `requireOrgId(ctx)`.
 *
 * ⚠️ **`softDisableDefinition` — 2 SELECTs sur erreur** — le repo
 *    retourne `null` en cas d'introuvable OU déjà désactivé
 *    (indistinguable). Le service fetch la row pour distinguer **404
 *    `attributes.definition_not_found`** de **409
 *    `attributes.already_disabled`**. Sur happy path, 1 seul UPDATE
 *    (1 round-trip).
 *
 * ⚠️ **`upsertValue` — 1 SELECT + 1 UPSERT** — la définition est
 *    toujours fetchée (pour connaître `valueType` + `possibleValues`).
 *    Si la définition n'existe pas → 404. Si `value` est incompatible
 *    → 422 `attributes.value_type_mismatch`. Sinon → UPSERT atomique.
 *
 * ⚠️ **Codes d'erreur stables** (RFC 7807-like) :
 *    - `attributes.definition_not_found` (404)
 *    - `attributes.value_not_found` (404)
 *    - `attributes.already_disabled` (409)
 *    - `attributes.possible_values_required` (422)
 *    - `attributes.possible_values_forbidden` (422)
 *    - `attributes.value_type_mismatch` (422)
 *    - `attributes.value_not_in_possible_values` (422)
 *    - `attributes.value_too_long` (422)
 *
 * ⚠️ **`deleteValue` — 404 strict** — la valeur absente est traduite
 *    en 404 (endpoint DELETE strict), pas en 204 idempotent. Le
 *    contrôleur peut catch et traduire en 204 s'il préfère
 *    l'idempotence sémantique.
 *
 * ⚠️ **Pas de vérification user actif** — les contrôleurs sont
 *    protégés par `SessionGuard` + `OrganizationGuard` +
 *    `PermissionsGuard`. Le service fait confiance aux guards
 *    (contrairement aux use-cases IA qui peuvent avoir des callers
 *    internes).
 *
 * Dépend de :
 *   - `./attributes.repository.ts`
 *   - `./attributes.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées : `product_attribute_definitions`,
 *   `catalog_item_attribute_values` (via repo).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll`
 *   - `0021_rls_supabase_hardening`
 */

import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';
import type { ProductTypeScope } from '../product-types/product-types.dto';
import {
  HEX_COLOR_REGEX,
  MAX_ATTRIBUTE_VALUE_STRING_LENGTH,
  MAX_MULTISELECT_COUNT,
  type AttributeDefinitionResponse,
  type AttributeValueResponse,
  type CreateAttributeDefinitionDto,
  type ListAttributeDefinitionsQuery,
  type ListAttributeDefinitionsResponseDto,
  type ListAttributeValuesForItemResponseDto,
  type ListProductTypeAttributeLinksResponseDto,
  type ProductTypeAttributeLinkResponse,
  type SetProductTypeAttributeLinkDto,
  type SetAttributeValueDto,
  type UpdateAttributeDefinitionDto,
} from './attributes.dto';
import {
  AttributesRepository,
  type AttributeDefinitionsRow,
  type ProductTypeAttributeLinkRow,
  type AttributeValuesRow,
} from './attributes.repository';

@Injectable()
export class AttributesService {
  private readonly logger = new Logger(AttributesService.name);

  /**
   * @param repo Dépôt SQL des définitions et valeurs d'attributs.
   */
  constructor(private readonly repo: AttributesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // DÉFINITIONS — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge une définition d'attribut par son UUID.
   *
   * @throws NotFoundException (404) si la définition n'existe pas pour ce type
   */
  async findDefinitionById(
    ctx: RequestContext,
    id: string,
    productTypeScope: ProductTypeScope,
  ): Promise<AttributeDefinitionResponse> {
    const row = await this.repo.findDefinitionById(
      toTenantCtx(ctx),
      id,
      productTypeScope,
    );
    if (!row) throw notFoundDefinition(id);
    return toDefinitionResponse(row);
  }

  /**
   * Liste paginée des définitions globales d'un type de produit.
   *
   * Délègue au repo (curseur 3-tuple `(sort_order, name, id)` local au
   * module `attributes`) et mappe chaque row → DTO.
   */
  async listDefinitions(
    ctx: RequestContext,
    query: ListAttributeDefinitionsQuery,
    productTypeScope: ProductTypeScope,
  ): Promise<ListAttributeDefinitionsResponseDto> {
    const { rows, nextCursor } = await this.repo.listDefinitions(
      toTenantCtx(ctx),
      query,
      productTypeScope,
    );
    return {
      items: rows.map(toDefinitionResponse),
      nextCursor,
    };
  }

  /**
   * Liste le catalogue d'attributs partagé par le scope du type indiqué.
   *
   * @throws NotFoundException si le code du type produit n'existe pas.
   */
  async listDefinitionsForProductType(
    ctx: RequestContext,
    query: ListAttributeDefinitionsQuery,
    productTypeCode: string,
  ): Promise<ListAttributeDefinitionsResponseDto> {
    const tenantCtx = toTenantCtx(ctx);
    const productTypeScope = await this.repo.findProductTypeScope(
      tenantCtx,
      productTypeCode,
    );
    if (!productTypeScope) throw notFoundProductType(productTypeCode);
    const { rows, nextCursor } = await this.repo.listDefinitionsForProductType(
      tenantCtx,
      { ...query, isActive: query.isActive ?? true },
      productTypeCode,
    );
    return { items: rows.map(toDefinitionResponse), nextCursor };
  }

  /** Liste les associations propres au type pour son administration. */
  async listProductTypeAttributeLinks(
    ctx: RequestContext,
    productTypeCode: string,
  ): Promise<ListProductTypeAttributeLinksResponseDto> {
    const tenantCtx = toTenantCtx(ctx);
    if (!(await this.repo.findProductTypeScope(tenantCtx, productTypeCode))) {
      throw notFoundProductType(productTypeCode);
    }
    const rows = await this.repo.listProductTypeAttributeLinks(
      tenantCtx,
      productTypeCode,
    );
    return { items: rows.map(toProductTypeAttributeLinkResponse) };
  }

  /**
   * Rattache une définition du même scope ou met à jour son override
   * et son ordre propre au type.
   */
  async setProductTypeAttributeLink(
    ctx: RequestContext,
    productTypeCode: string,
    definitionId: string,
    dto: SetProductTypeAttributeLinkDto,
  ): Promise<ProductTypeAttributeLinkResponse> {
    const tenantCtx = toTenantCtx(ctx);
    const productTypeScope = await this.repo.findProductTypeScope(
      tenantCtx,
      productTypeCode,
    );
    if (!productTypeScope) throw notFoundProductType(productTypeCode);

    const definition = await this.repo.findDefinitionById(
      tenantCtx,
      definitionId,
      productTypeScope,
    );
    if (!definition) throw notFoundDefinition(definitionId);
    if (!definition.isActive) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Définition désactivée',
        status: 409,
        detail: `La définition "${definition.code}" est désactivée.`,
        code: 'attributes.definition_inactive',
      });
    }

    const row = await this.repo.upsertProductTypeAttributeLink(
      tenantCtx,
      productTypeCode,
      definitionId,
      dto,
    );
    if (!row) throw notFoundDefinition(definitionId);
    this.logger.log(
      `Association d'attribut configurée ` +
        `(type=${productTypeCode}, definition=${definitionId})`,
    );
    return toProductTypeAttributeLinkResponse(row);
  }

  /** Détache une définition d'un type sans modifier ses valeurs sauvegardées. */
  async deleteProductTypeAttributeLink(
    ctx: RequestContext,
    productTypeCode: string,
    definitionId: string,
  ): Promise<void> {
    const tenantCtx = toTenantCtx(ctx);
    if (!(await this.repo.findProductTypeScope(tenantCtx, productTypeCode))) {
      throw notFoundProductType(productTypeCode);
    }
    const deleted = await this.repo.deleteProductTypeAttributeLink(
      tenantCtx,
      productTypeCode,
      definitionId,
    );
    if (!deleted) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Association introuvable',
        status: 404,
        detail: `La définition ${definitionId} n'est pas associée au type ${productTypeCode}.`,
        code: 'attributes.product_type_definition_not_linked',
      });
    }
    this.logger.log(
      `Association d'attribut supprimée ` +
        `(type=${productTypeCode}, definition=${definitionId})`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DÉFINITIONS — ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle définition d'attribut.
   *
   * ⚠️ **Pas de validation `valueType`/`possibleValues` ici** — le DTO
   *    `CreateAttributeDefinitionSchema.refine()` garantit la
   *    cohérence (obligatoire pour select/multiselect, interdit sinon)
   *    AVANT que le body n'atteigne le contrôleur. Le service fait
   *    confiance à Zod, comme pour `categories.create` et
   *    `catalog-items.create`.
   *
   * @throws UnprocessableEntityException (422) si les valeurs possibles
   *         ne correspondent pas au type de valeur demandé
   */
  async createDefinition(
    ctx: RequestContext,
    productTypeScope: ProductTypeScope,
    dto: CreateAttributeDefinitionDto,
  ): Promise<AttributeDefinitionResponse> {
    const row = await this.repo.createDefinition(
      toTenantCtx(ctx),
      productTypeScope,
      dto,
    );

    this.logger.log(
      `Définition d'attribut créée ` +
        `(id=${row.id}, scope=${productTypeScope}, ` +
        `code=${row.code}, valueType=${row.valueType})`,
    );
    return toDefinitionResponse(row);
  }

  /**
   * Met à jour partiellement une définition d'attribut.
   *
   * ⚠️ **Invariant cross-DTO vérifié ici** — quand `possibleValues` est
   *    fourni, sa cohérence avec le `valueType` (immuable) est validée
   *    AVANT l'UPDATE. Le DTO ne peut pas faire cette validation
   *    (il ne connaît pas le `valueType`).
   *
   *    Règles :
   *      - `valueType ∈ {select, multiselect}` → `possibleValues` doit
   *        être non-null et de longueur ≥ 1.
   *      - Autres types → `possibleValues` doit être `null`.
   *
   *    Failure → **422 Unprocessable Entity** avec un code stable
   *    (`attributes.possible_values_required` ou
   *    `attributes.possible_values_forbidden`).
   *
   * ⚠️ **Double fetch `findDefinitionById`** — sur le chemin "avec
   *    possibleValues", on fetch la définition pour la validation PUIS
   *    le repo fait l'UPDATE...RETURNING (1 SELECT + 1 UPDATE). Si la
   *    row a été supprimée entre les deux → 404 (rare, race condition).
   *
   * ⚠️ **Chemin "sans possibleValues"** — un seul UPDATE via le repo.
   *    Pas de SELECT préalable (optimisation).
   *
   * @throws NotFoundException (404) si la définition n'existe pas pour ce type
   * @throws UnprocessableEntityException (422) si `possibleValues`
   *         incohérent avec le `valueType`
   */
  async updateDefinition(
    ctx: RequestContext,
    productTypeScope: ProductTypeScope,
    id: string,
    dto: UpdateAttributeDefinitionDto,
  ): Promise<AttributeDefinitionResponse> {
    const tenantCtx = toTenantCtx(ctx);

    // Validation cross-DTO : possibleValues ↔ valueType (immuable).
    // Uniquement si possibleValues est fourni ET si on peut comparer
    // au valueType actuel (fetch nécessaire).
    if (dto.possibleValues !== undefined) {
      const existing = await this.repo.findDefinitionById(
        tenantCtx,
        id,
        productTypeScope,
      );
      if (!existing) throw notFoundDefinition(id);

      assertPossibleValuesCompatibility(existing, dto.possibleValues);
    }

    const row = await this.repo.updateDefinition(
      tenantCtx,
      id,
      dto,
      productTypeScope,
    );
    if (!row) throw notFoundDefinition(id);

    this.logger.log(
      `Définition d'attribut mise à jour ` +
        `(id=${row.id}, scope=${productTypeScope}, code=${row.code})`,
    );
    return toDefinitionResponse(row);
  }

  /**
   * Désactive une définition d'attribut (`is_active = false`).
   *
   * ⚠️ **Distinction 404 vs 409** — le repo retourne `null` en cas
   *    d'introuvable OU déjà désactivée (indistinguable). On fetch la
   *    row pour distinguer :
   *      - row absente → **404 `attributes.definition_not_found`**
   *      - row présente + `is_active=false` → **409
   *        `attributes.already_disabled`**
   *
   * ⚠️ **Idempotence SQL** — la garde `AND is_active = TRUE` du repo
   *    garantit qu'un second appel n'écrase pas `updated_at`.
   *
   * @throws NotFoundException (404) si la définition n'existe pas pour ce type
   * @throws ConflictException (409) si déjà désactivée
   */
  async softDisableDefinition(
    ctx: RequestContext,
    productTypeScope: ProductTypeScope,
    id: string,
  ): Promise<AttributeDefinitionResponse> {
    const tenantCtx = toTenantCtx(ctx);

    const row = await this.repo.softDisableDefinition(
      tenantCtx,
      id,
      productTypeScope,
    );
    if (row) {
      this.logger.log(
        `Définition d'attribut désactivée ` +
          `(id=${row.id}, scope=${productTypeScope}, code=${row.code})`,
      );
      return toDefinitionResponse(row);
    }

    // Distinction 404 vs 409 : fetch pour vérifier l'existence.
    const existing = await this.repo.findDefinitionById(
      tenantCtx,
      id,
      productTypeScope,
    );
    if (!existing) throw notFoundDefinition(id);

    // Row existe mais softDisable n'a rien fait → déjà is_active=false.
    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Définition déjà désactivée',
      status: 409,
      detail:
        `La définition d'attribut "${existing.code}" ` +
        `est déjà désactivée. Utilisez PATCH isActive=true pour réactiver.`,
      code: 'attributes.already_disabled',
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // VALEURS D'ATTRIBUTS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les valeurs d'attributs assignées à un article.
   *
   * ⚠️ **Pas de pagination** — bornée par le nombre de définitions
   *    actives (< 20 typique). Le repo retourne tout.
   *
   * ⚠️ **Pas de JOIN sur `product_attribute_definitions`** — le
   *    client fait le JOIN côté client via
   *    `GET /product-types/:code/attribute-definitions` (léger, mis en cache).
   */
  async listValuesForItem(
    ctx: RequestContext,
    catalogItemId: string,
  ): Promise<ListAttributeValuesForItemResponseDto> {
    const rows = await this.repo.listValuesForItem(
      toTenantCtx(ctx),
      catalogItemId,
    );
    return { items: rows.map(toValueResponse) };
  }

  /**
   * Upsert d'une valeur d'attribut sur un article.
   *
   * ⚠️ **`valueType` validé côté service** — la forme de `dto.value`
   *    est vérifiée contre le `valueType` de la définition AVANT
   *    l'UPSERT. Le DTO ne peut pas faire cette validation (il ne
   *    connaît pas la définition).
   *
   *    Règles (cf. `validateValueAgainstDefinition`) :
   *      - `text`        → string, max 500 chars
   *      - `number`      → number fini (non-NaN, non-Infinity)
   *      - `color`       → string `#RRGGBB`
   *      - `select`      → string ∈ `possible_values`
   *      - `multiselect` → string[] ⊆ `possible_values`, max 50 items
   *      - `boolean`     → boolean
   *
   *    Mismatch → **422 `attributes.value_type_mismatch`** (ou
   *    `attributes.value_not_in_possible_values` pour select/multiselect
   *    avec des valeurs invalides — plus précis).
   *
   * ⚠️ **FK `catalog_items`** — le repo ne pré-check pas l'existence
   *    du `catalogItemId`. Si l'article n'existe pas (ou est d'une
   *    autre org), la FK composite `(catalog_item_id, organization_id)
   *    → catalog_items(id, organization_id)` lève 23503 → 409 via le
   *    filtre global.
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404) si la définition est introuvable
   * @throws UnprocessableEntityException (422) si `value` est
   *         incompatible avec `valueType`
   */
  async upsertValue(
    ctx: RequestContext,
    catalogItemId: string,
    definitionId: string,
    dto: SetAttributeValueDto,
  ): Promise<AttributeValueResponse> {
    const organizationId = requireOrgId(ctx);
    const tenantCtx = toTenantCtx(ctx);

    // Fetch la définition pour connaître valueType + possibleValues.
    const item = await this.repo.findCatalogItemProductType(
      tenantCtx,
      catalogItemId,
    );
    if (!item) throw notFoundCatalogItem(catalogItemId);
    if (!item.productTypeCode || !item.productTypeScope) {
      throw invalidAttributeHint(
        'attributes.catalog_item_missing_product_type',
        `L'article "${catalogItemId}" ne possède pas de type de produit.`,
      );
    }

    const definition = await this.repo.findProductTypeAttributeDefinition(
      tenantCtx,
      item.productTypeCode,
      definitionId,
    );
    if (!definition) throw notFoundDefinition(definitionId);

    // Valide la forme de value contre le valueType.
    validateValueAgainstDefinition(dto.value, definition);

    const row = await this.repo.upsertValue(
      tenantCtx,
      organizationId,
      catalogItemId,
      definitionId,
      dto.value,
    );

    this.logger.log(
      `Valeur d'attribut upsertée ` +
        `(item=${catalogItemId}, def=${definition.code}, ` +
        `valueType=${definition.valueType}, org=${organizationId})`,
    );
    return toValueResponse(row);
  }

  /**
   * Supprime une valeur d'attribut assignée à un article.
   *
   * ⚠️ **404 strict** — la valeur absente est traduite en 404 (endpoint
   *    DELETE strict). Idempotence sémantique (204) à charge du
   *    contrôleur s'il la préfère (catch NotFoundException → 204).
   *
   * @throws NotFoundException (404) si la valeur n'existe pas
   *         (déjà supprimée ou jamais créée)
   */
  async deleteValue(
    ctx: RequestContext,
    catalogItemId: string,
    definitionId: string,
  ): Promise<void> {
    const deleted = await this.repo.deleteValue(
      toTenantCtx(ctx),
      catalogItemId,
      definitionId,
    );
    if (!deleted) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: "Valeur d'attribut introuvable",
        status: 404,
        detail:
          `Aucune valeur pour l'article ${catalogItemId} et la ` +
          `définition ${definitionId}.`,
        code: 'attributes.value_not_found',
      });
    }
    this.logger.log(
      `Valeur d'attribut supprimée ` +
        `(item=${catalogItemId}, def=${definitionId})`,
    );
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
 *    séparément aux méthodes de création.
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
 * @throws InternalServerErrorException (500) si absent (bug câblage)
 */
function requireOrgId(ctx: RequestContext): string {
  if (!ctx.organizationId) {
    throw new InternalServerErrorException(
      'AttributesService : organizationId manquant. ' +
        'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
    );
  }
  return ctx.organizationId;
}

/** `NotFoundException` uniforme pour les définitions introuvables. */
function notFoundDefinition(id: string): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: "Définition d'attribut introuvable",
    status: 404,
    detail: `Aucune définition d'attribut avec l'identifiant ${id}.`,
    code: 'attributes.definition_not_found',
  });
}

function notFoundProductType(code: string): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: 'Type de produit introuvable',
    status: 404,
    detail: `Aucun type de produit avec le code "${code}".`,
    code: 'product_types.not_found',
  });
}

function notFoundCatalogItem(id: string): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: 'Article de catalogue introuvable',
    status: 404,
    detail: `Aucun article accessible avec l'identifiant "${id}".`,
    code: 'catalogItems.not_found',
  });
}

function invalidAttributeHint(
  code: string,
  detail: string,
): UnprocessableEntityException {
  return new UnprocessableEntityException({
    type: 'https://guc.cm/errors/unprocessable-entity',
    title: 'Définition incompatible avec les indices du type produit',
    status: 422,
    detail,
    code,
  });
}

/**
 * Mapper `AttributeDefinitionsRow → AttributeDefinitionResponse`.
 *
 * ⚠️ Dates converties en ISO strings (`toISOString()`). Le driver `pg`
 *    retourne des `Date` JS pour `timestamptz` — le client reçoit du
 *    string ISO 8601.
 */
function toDefinitionResponse(
  row: AttributeDefinitionsRow,
): AttributeDefinitionResponse {
  return {
    id: row.id,
    productTypeScope: row.productTypeScope,
    code: row.code,
    name: row.name,
    valueType: row.valueType,
    possibleValues: row.possibleValues,
    isRequired: row.isRequired,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toProductTypeAttributeLinkResponse(
  row: ProductTypeAttributeLinkRow,
): ProductTypeAttributeLinkResponse {
  return {
    productTypeCode: row.productTypeCode,
    attributeDefinitionId: row.attributeDefinitionId,
    productTypeScope: row.productTypeScope,
    isRequiredOverride: row.isRequiredOverride,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Mapper `AttributeValuesRow → AttributeValueResponse`.
 *
 * ⚠️ Pas de conversion de `value` — la forme est déjà celle attendue
 *    (validée par le service avant l'UPSERT).
 */
function toValueResponse(row: AttributeValuesRow): AttributeValueResponse {
  return {
    catalogItemId: row.catalogItemId,
    attributeDefinitionId: row.attributeDefinitionId,
    organizationId: row.organizationId,
    value: row.value,
  };
}

/**
 * Vérifie la cohérence `possibleValues` ↔ `valueType` lors d'un UPDATE.
 *
 * Règles :
 *   - `select` / `multiselect` → `possibleValues` doit être non-null
 *     et de longueur ≥ 1 (post-Zod, ne peut pas être vide, mais check
 *     défensif).
 *   - Autres types → `possibleValues` doit être `null`.
 *
 * @throws UnprocessableEntityException (422) si incohérent
 */
function assertPossibleValuesCompatibility(
  definition: AttributeDefinitionsRow,
  newPossibleValues: string[] | null,
): void {
  const requiresValues =
    definition.valueType === 'select' || definition.valueType === 'multiselect';
  const hasValues = newPossibleValues !== null && newPossibleValues.length > 0;

  if (requiresValues && !hasValues) {
    throw new UnprocessableEntityException({
      type: 'https://guc.cm/errors/unprocessable-entity',
      title: 'possibleValues requis',
      status: 422,
      detail:
        `Une définition de type "${definition.valueType}" ` +
        `(code "${definition.code}") doit avoir des possibleValues ` +
        `non vides (1–50 valeurs uniques).`,
      code: 'attributes.possible_values_required',
    });
  }

  if (!requiresValues && hasValues) {
    throw new UnprocessableEntityException({
      type: 'https://guc.cm/errors/unprocessable-entity',
      title: 'possibleValues interdits',
      status: 422,
      detail:
        `Une définition de type "${definition.valueType}" ` +
        `(code "${definition.code}") ne peut pas avoir de possibleValues ` +
        `(réservés à select/multiselect).`,
      code: 'attributes.possible_values_forbidden',
    });
  }
}

/**
 * Valide la forme de `value` contre le `valueType` de la définition.
 *
 * ⚠️ **Fonction pure** — testable indépendamment du service et du
 *    repo. Utilisée uniquement par `upsertValue` (le `createDefinition`
 *    et `updateDefinition` valident via Zod).
 *
 * @throws UnprocessableEntityException (422) si mismatch
 */
function validateValueAgainstDefinition(
  value: unknown,
  definition: AttributeDefinitionsRow,
): void {
  const { valueType, possibleValues, code } = definition;

  const failTypeMismatch = (expected: string): never => {
    throw new UnprocessableEntityException({
      type: 'https://guc.cm/errors/unprocessable-entity',
      title: 'Valeur incompatible avec la définition',
      status: 422,
      detail:
        `La définition "${code}" (type "${valueType}") ` +
        `attend une valeur ${expected}.`,
      code: 'attributes.value_type_mismatch',
    });
  };

  const failNotInPossibleValues = (invalid: unknown): never => {
    throw new UnprocessableEntityException({
      type: 'https://guc.cm/errors/unprocessable-entity',
      title: 'Valeur absente des possibleValues',
      status: 422,
      detail:
        `La valeur ${JSON.stringify(invalid)} n'est pas dans les ` +
        `possibleValues de la définition "${code}" : ` +
        `${JSON.stringify(possibleValues)}.`,
      code: 'attributes.value_not_in_possible_values',
    });
  };

  switch (valueType) {
    case 'text': {
      if (typeof value !== 'string') failTypeMismatch('de type string');
      if ((value as string).length > MAX_ATTRIBUTE_VALUE_STRING_LENGTH) {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/unprocessable-entity',
          title: 'Valeur trop longue',
          status: 422,
          detail:
            `La valeur pour "${code}" dépasse ` +
            `${MAX_ATTRIBUTE_VALUE_STRING_LENGTH} caractères.`,
          code: 'attributes.value_too_long',
        });
      }
      return;
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        failTypeMismatch('de type number fini (non-NaN, non-Infinity)');
      }
      return;
    }
    case 'color': {
      if (typeof value !== 'string' || !HEX_COLOR_REGEX.test(value)) {
        failTypeMismatch('de type string hex #RRGGBB');
      }
      return;
    }
    case 'select': {
      if (typeof value !== 'string') failTypeMismatch('de type string');
      if (!possibleValues) {
        failTypeMismatch(
          'dans possibleValues (définition corrompue : possibleValues null)',
        );
      }

      const pv: readonly string[] = possibleValues!;
      if (!pv.includes(value as string)) {
        failNotInPossibleValues(value);
      }
      return;
    }
    case 'multiselect': {
      if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
        failTypeMismatch('de type string[]');
      }
      const arr = value as string[];
      if (arr.length > MAX_MULTISELECT_COUNT) {
        failTypeMismatch(`de longueur ≤ ${MAX_MULTISELECT_COUNT}`);
      }
      if (!possibleValues) {
        failTypeMismatch(
          'dans possibleValues (définition corrompue : possibleValues null)',
        );
      }

      const pv: readonly string[] = possibleValues!;
      const invalid = arr.find((v) => !pv.includes(v));
      if (invalid !== undefined) failNotInPossibleValues(invalid);
      return;
    }
    case 'boolean': {
      if (typeof value !== 'boolean') failTypeMismatch('de type boolean');
      return;
    }
  }
}
