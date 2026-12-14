/**
 * Rôle : Contrôleur HTTP d'administration des identifiants officiels
 * d'une organisation (NIU, RCCM, etc.) sous
 * `organizations/:organizationId/identifiers` — le préfixe `v1` est
 * posé par `main.ts`.
 *
 * ⚠️ **Contrôleur org-scoped** — les 3 guards globaux s'appliquent :
 *    - `SessionGuard` → `ctx.userId` + `ctx.user`
 *    - `OrganizationGuard` → résout `:organizationId`, pose
 *      `ctx.organizationId` + `ctx.organizationIds` + `ctx.membershipId`
 *    - `PermissionsGuard` → vérifie `@RequirePermission(...)` via
 *      `v_user_effective_permissions`
 *
 *    Aucun `@UseGuards` local — les 3 guards sont `APP_GUARD`.
 *
 * ⚠️ **Deux points d'entrée distincts** :
 *    - **CRUD** (`list`, `create`, `update`, `deactivate`) → appelle
 *      `OrganizationIdentifiersService` (Vague 3) — pur pass-through
 *      métier sur `organization_identifiers`.
 *    - **Verify** (`POST /:identifierId/verify`) → appelle
 *      `VerifyIdentifierUseCase` (Vague 4) — **PAS** `service.setVerified`.
 *      Raison : le use-case écrit **aussi** une ligne d'audit dans
 *      `organization_verifications` (append-only). Le service est un
 *      mapping pur, il ne produit PAS l'audit. Exposer
 *      `service.setVerified` en HTTP créerait un trou d'audit —
 *      `organization_verifications` ne refléterait plus la réalité.
 *
 * ⚠️ **DELETE = soft-delete** — `deactivate()` met `active=FALSE` +
 *    `is_primary=FALSE`. La ligne reste en base (immuabilité de
 *    l'historique). Retourne **200 OK** avec le DTO mis à jour (pas
 *    204 No Content — le client veut voir le résultat).
 *
 * ⚠️ **`POST /:id/verify` = 200 OK** (transition d'état, pas création
 *    de ressource — la ligne audit est append-only et invisible).
 *
 * ⚠️ **Validations DB anticipées** (via `ProblemDetailsFilter`) :
 *    - `(org, schemeCode)` unique → 23505 → **409**
 *    - `is_primary` unique par org → 23505 → **409**
 *    - `result='verified'` sans `source` → **400** (fail-fast use-case)
 *
 * Dépend de :
 *   - `./identifiers.service.ts` (CRUD)
 *   - `../use-cases/verify-identifier.use-case.ts` (audit + fail-fast)
 *   - `./identifiers.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../organizations.permissions.ts` (constantes)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées :
 *   - `organization_identifiers` (via le service)
 *   - `organization_identifiers` + `organization_verifications` (via le use-case)
 *
 * Migrations d'origine : `0003_organizations_access`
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
  Query,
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
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ORGANIZATIONS_PERMISSIONS } from '../organizations.permissions';
import { VerifyIdentifierUseCase } from '../use-cases/verify-identifier.use-case';
import {
  CreateIdentifierRequest,
  CreateIdentifierSchema,
  IdentifierResponse,
  ListIdentifiersQueryDto,
  ListIdentifiersQuerySchema,
  ListIdentifiersResponseDto,
  UpdateIdentifierRequest,
  UpdateIdentifierSchema,
  VerifyIdentifierRequest,
  VerifyIdentifierSchema,
  type CreateIdentifierDto,
  type ListIdentifiersQuery,
  type UpdateIdentifierDto,
  type VerifyIdentifierDto,
} from './identifiers.dto';
import { OrganizationIdentifiersService } from './identifiers.service';

/**
 * Contrôleur HTTP d'administration des identifiants d'une organisation.
 *
 * Toutes les routes exigent une session valide + appartenance à
 * l'organisation (`OrganizationGuard`) + une permission (`PermissionsGuard`).
 */
@ApiTags('organization/identifiers')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId/identifiers')
export class OrganizationIdentifiersController {
  constructor(
    private readonly svc: OrganizationIdentifiersService,
    private readonly verifyUseCase: VerifyIdentifierUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/organizations/:organizationId/identifiers — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des identifiants de l'organisation courante.
   *
   * Filtres (`ListIdentifiersQuerySchema`) :
   *   - `activeOnly` (défaut `true` — masque les identifiants désactivés)
   *   - `schemeCode` (ex. `cm_niu`)
   *   - `result` (`pending` / `verified` / `failed` / `unavailable`)
   *   - `cursor` / `limit` (pagination keyset)
   *
   * @param ctx   Contexte org-scoped posé par `OrganizationGuard`
   * @param query Filtres validés par `ZodValidationPipe`
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws NotFoundException (404) si l'org est hors périmètre
   */
  @Get()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Liste des identifiants officiels',
    description:
      'Retourne les identifiants de l’organisation (NIU, RCCM, etc.) ' +
      'avec filtres et pagination par curseur.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: ListIdentifiersQueryDto })
  @ApiResponse({ status: 200, type: ListIdentifiersResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.read` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou hors périmètre',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListIdentifiersQuerySchema))
    query: ListIdentifiersQuery,
  ): Promise<ListIdentifiersResponseDto> {
    return this.svc.list(ctx, query);
  }

  /**
   * Détail d'un **identifiant officiel** de l'organisation courante.
   *
   * @throws `NotFoundException` (404, `identifiers.not_found`).
   */
  @Get(':identifierId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Détail d’un identifiant officiel',
    description:
      'Retourne un identifiant (NIU, RCCM, CNPS, etc.) avec son état ' +
      'de vérification. Réservé à `organization.read`.',
  })
  @ApiParam({ name: 'identifierId', format: 'uuid' })
  @ApiResponse({ status: 200, type: IdentifierResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission organization.read requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Identifiant introuvable ou hors organisation',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('identifierId', ParseUUIDPipe) identifierId: string,
  ): Promise<IdentifierResponse> {
    return this.svc.findById(ctx, identifierId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/organizations/:organizationId/identifiers — création
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un identifiant officiel pour l'organisation.
   *
   * Le `value` est normalisé en **MAJUSCULES** côté Zod
   * (`.toUpperCase()`), aligné sur le CHECK
   * `organization_identifiers_value_check`.
   *
   * ⚠️ **Conflits DB** (mappés 409 par le filtre global) :
   *    - `(organization_authority_id, scheme_code)` déjà existant
   *    - `is_primary=true` alors qu'un autre identifiant est déjà primaire
   *
   * @throws BadRequestException (400) si le body est invalide
   * @throws ConflictException (409) si `(org, scheme)` ou `isPrimary`
   *         est déjà pris
   * @throws NotFoundException (404) si l'org est hors périmètre
   */
  @Post()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Créer un identifiant officiel',
    description:
      'Ajoute un identifiant (NIU, RCCM, etc.) à l’organisation. ' +
      'Un seul identifiant par schéma et par organisation. Un seul ' +
      'identifiant marqué `is_primary=true` par organisation.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiBody({ type: CreateIdentifierRequest })
  @ApiResponse({ status: 201, type: IdentifierResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({ status: 404, description: 'Organisation hors périmètre' })
  @ApiResponse({
    status: 409,
    description: 'Schéma déjà utilisé OU identifiant primaire déjà défini',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateIdentifierSchema))
    body: CreateIdentifierDto,
  ): Promise<IdentifierResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/organizations/:organizationId/identifiers/:identifierId — MAJ
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel d'un identifiant.
   *
   * Champs modifiables (`UpdateIdentifierSchema` — `.strict()`) :
   * `value` et `isPrimary` uniquement. `schemeCode` est **immuable**
   * après création — pour changer de schéma, désactiver + recréer.
   *
   * @throws BadRequestException (400) si le body est invalide
   * @throws ConflictException (409) si `isPrimary=true` et qu'un autre
   *         identifiant est déjà primaire
   * @throws NotFoundException (404) si introuvable ou inactif
   */
  @Patch(':identifierId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Mise à jour partielle d’un identifiant',
    description:
      'Met à jour `value` ou `isPrimary`. Le `schemeCode` est immuable ' +
      'après création.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'identifierId', format: 'uuid' })
  @ApiBody({ type: UpdateIdentifierRequest })
  @ApiResponse({ status: 200, type: IdentifierResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Identifiant introuvable ou inactif',
  })
  @ApiResponse({
    status: 409,
    description: 'Un autre identifiant est déjà primaire',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('identifierId') identifierId: string,
    @Body(new ZodValidationPipe(UpdateIdentifierSchema))
    body: UpdateIdentifierDto,
  ): Promise<IdentifierResponse> {
    return this.svc.update(ctx, identifierId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/organizations/:organizationId/identifiers/:identifierId
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Désactive un identifiant (soft-delete — `active=FALSE`,
   * `is_primary=FALSE`).
   *
   * ⚠️ **Pas de DELETE physique** — la ligne reste pour l'historique
   *    d'audit. Le trigger `organizations_close_identifiers` fait de
   *    même automatiquement à la clôture de l'organisation.
   *
   * ⚠️ **Idempotent côté repo** : `WHERE active = TRUE` filtre déjà
   *    les lignes inactives — un second DELETE retourne 404.
   *
   * @throws NotFoundException (404) si introuvable ou déjà inactif
   */
  @Delete(':identifierId')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Désactiver un identifiant (soft-delete)',
    description:
      'Marque l’identifiant comme inactif (`active=FALSE`). La ligne ' +
      'reste en base pour l’audit. Aucune suppression physique.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'identifierId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: IdentifierResponse,
    description: 'Identifiant désactivé (active=false)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Identifiant introuvable ou déjà inactif',
  })
  async deactivate(
    @CurrentContext() ctx: RequestContext,
    @Param('identifierId') identifierId: string,
  ): Promise<IdentifierResponse> {
    return this.svc.deactivate(ctx, identifierId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/organizations/:organizationId/identifiers/:identifierId/verify
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enregistre le résultat d'une vérification sur un identifiant.
   *
   * ⚠️ **Passe par `VerifyIdentifierUseCase`, PAS `svc.setVerified`** —
   *    le use-case produit **aussi** une ligne d'audit dans
   *    `organization_verifications` (append-only) avec `checkType`
   *    inféré du `schemeCode` et `checkedBy = ctx.userId` (manual_review)
   *    ou `null` (integration).
   *
   * ⚠️ **Fail-fast 400** : `result='verified'` exige `source` non null
   *    (CHECK DB `organization_identifiers_verified_trace`). Le
   *    use-case rejette explicitement avec un message clair.
   *
   * ⚠️ **`checkType` inféré** (dans le use-case) :
   *    - `schemeCode` contient `niu` → `niu`
   *    - `schemeCode` contient `rccm` → `activity`
   *    - sinon → `identity`
   *
   * @throws BadRequestException (400) si `result='verified'` sans
   *         `source`, ou body invalide
   * @throws NotFoundException (404) si l'identifiant est introuvable
   *         ou inactif
   */
  @Post(':identifierId/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Enregistrer une vérification sur un identifiant',
    description:
      'Met à jour `verification_result` (+ `source` + `verified_at`) ' +
      'et écrit une ligne d’audit append-only dans ' +
      '`organization_verifications`. `result=verified` exige `source`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'identifierId', format: 'uuid' })
  @ApiBody({ type: VerifyIdentifierRequest })
  @ApiResponse({ status: 200, type: IdentifierResponse })
  @ApiResponse({
    status: 400,
    description: 'Body invalide OU result=verified sans source',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Identifiant introuvable ou inactif',
  })
  async verify(
    @CurrentContext() ctx: RequestContext,
    @Param('identifierId') identifierId: string,
    @Body(new ZodValidationPipe(VerifyIdentifierSchema))
    body: VerifyIdentifierDto,
  ): Promise<IdentifierResponse> {
    return this.verifyUseCase.execute(ctx, identifierId, body);
  }
}
