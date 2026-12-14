/**
 * Rôle : Contrôleur HTTP d'administration des vérifications d'identité,
 * de NIU et d'activité d'une organisation (`organization_verifications`,
 * **append-only**).
 *
 * Routes effectives (préfixe `v1` posé par `main.ts`) :
 *   - `GET  /v1/organizations/:organizationId/verifications`            → liste paginée
 *   - `GET  /v1/organizations/:organizationId/verifications/latest/:checkType` → dernière vérif par type
 *   - `POST /v1/organizations/:organizationId/verifications`            → append-only insert
 *
 * ⚠️ **Contrôleur org-scoped** — les 3 guards globaux s'appliquent :
 *    - `SessionGuard` → `ctx.userId` + `ctx.user`
 *    - `OrganizationGuard` → résout `:organizationId`, pose
 *      `ctx.organizationId` + `ctx.organizationIds` + `ctx.membershipId`
 *    - `PermissionsGuard` → vérifie `@RequirePermission(...)` via
 *      `v_user_effective_permissions`
 *    Aucun `@UseGuards` local — les 3 guards sont `APP_GUARD`.
 *
 * ⚠️ **Pas de `PATCH` / `DELETE`** — la table est append-only (trigger
 *    `organization_verifications_append_only`). Toute "correction" se
 *    fait par une **nouvelle ligne** — l'historique reste immuable.
 *
 * ⚠️ **`POST /verifications` retourne 201** (création d'une ligne
 *    append-only). Le use-case `VerifyIdentifierUseCase` insère
 *    également ici (via le même service) après son UPDATE
 *    `organization_identifiers` — l'audit trail est cohérent.
 *
 * ⚠️ **`GET /verifications/latest/:checkType` retourne 404** si aucune
 *    vérification de ce type n'existe — pas 200 avec `null` (un état
 *    "pas encore vérifié" est une information, le frontend affiche
 *    « À vérifier » au lieu de « Inconnu »).
 *
 * ⚠️ **`checkType`** est validé **manuellement** dans le contrôleur
 *    (`VERIFICATION_CHECK_TYPES.includes(...)`) — pas de `ZodValidationPipe`
 *    car le pipe reçoit une string (pas un objet). Un `checkType`
 *    invalide → **400** avec un code `verifications.invalid_check_type`.
 *
 * ⚠️ **`checkedBy` non exposé en écriture** — déduit de `source` par le
 *    service (`manual_review` → `ctx.userId`, `integration` → `null`).
 *    Le DTO `CreateVerificationSchema` ne contient pas ce champ
 *    (`.strict()` rejette un `checkedBy` explicite).
 *
 * Dépend de :
 *   - `./organization-verifications.service.ts`
 *   - `./organization-verifications.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../organizations.permissions.ts` (constantes)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `organization_verifications` (via le service).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import {
  CreateVerificationRequest,
  CreateVerificationSchema,
  ListVerificationsQuerySchema,
  ListVerificationsResponseDto,
  VERIFICATION_CHECK_TYPES,
  VerificationResponse,
  type CreateVerificationDto,
  type ListVerificationsQuery,
  type VerificationCheckType,
  ListVerificationsQueryDto,
} from './verifications.dto';
import { OrganizationVerificationsService } from './verifications.service';

/**
 * Contrôleur HTTP des vérifications d'organisation (append-only).
 *
 * Toutes les routes exigent une session valide + appartenance à
 * l'organisation + une permission.
 */
@ApiTags('organization/verifications')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId/verifications')
export class OrganizationVerificationsController {
  constructor(private readonly svc: OrganizationVerificationsService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /latest/:checkType — dernière vérification par type
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne la **dernière** vérification d'un `checkType` donné
   * (`niu`, `identity` ou `activity`) pour l'organisation courante.
   *
   * Alimente les widgets de statut ("dernière vérification NIU : il y a
   * 3 jours"). Le frontend peut donc afficher trois badges : NIU,
   * identité, activité.
   *
   * ⚠️ **404 si aucune vérification de ce type** — code spécifique
   *    `verifications.none_for_type`. Le frontend distingue ainsi
   *    « pas encore vérifié » (404 attendu) de « erreur de chargement »
   *    (autre 404).
   *
   * ⚠️ **`checkType` validé manuellement** — le `ZodValidationPipe`
   *    n'est pas appliqué à `@Param` (il valide des objets, pas des
   *    strings). Un `checkType` inconnu → **400** immédiat, avant
   *    d'atteindre le service (évite une requête DB inutile).
   *
   * @param ctx       Contexte org-scoped posé par `OrganizationGuard`
   * @param checkType Type de contrôle : `niu` | `identity` | `activity`
   * @returns Le DTO de la dernière vérification de ce type
   *
   * @throws BadRequestException (400) si `checkType` n'est pas une
   *         valeur de l'enum
   * @throws NotFoundException (404) si aucune vérification de ce type
   *         n'a été enregistrée
   */
  @Get('latest/:checkType')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Dernière vérification d’un type donné',
    description:
      'Retourne la vérification la plus récente pour le `checkType` ' +
      'spécifié. Utilisé par les widgets de statut du tableau de bord ' +
      '(« dernière vérification NIU », etc.). 404 si aucune ' +
      'vérification de ce type n’existe encore.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({
    name: 'checkType',
    enum: VERIFICATION_CHECK_TYPES,
    description: 'Type de contrôle',
  })
  @ApiResponse({ status: 200, type: VerificationResponse })
  @ApiResponse({
    status: 400,
    description: 'checkType invalide (hors enum)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.read` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Aucune vérification de ce type OU organisation hors périmètre',
  })
  async findLatestByType(
    @CurrentContext() ctx: RequestContext,
    @Param('checkType') checkType: string,
  ): Promise<VerificationResponse> {
    // Validation manuelle (path param — ZodValidationPipe attend un objet)
    if (!(VERIFICATION_CHECK_TYPES as readonly string[]).includes(checkType)) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Type de contrôle invalide',
        status: 400,
        detail: `checkType doit être l’un de : ${VERIFICATION_CHECK_TYPES.join(', ')}.`,
        code: 'verifications.invalid_check_type',
      });
    }
    return this.svc.findLatestByType(ctx, checkType as VerificationCheckType);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des vérifications de l'organisation courante.
   *
   * Filtres (`ListVerificationsQuerySchema`) :
   *   - `checkType` (`niu` | `identity` | `activity`)
   *   - `result` (`pending` | `verified` | `failed` | `unavailable`)
   *   - `cursor` / `limit` (pagination keyset, tri `checked_at DESC, id DESC`)
   *
   * @param ctx   Contexte org-scoped posé par `OrganizationGuard`
   * @param query Filtres validés par `ZodValidationPipe`
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws BadRequestException (400) si le query est invalide
   */
  @Get()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Liste des vérifications (paginée)',
    description:
      'Retourne l’historique complet des vérifications de l’organisation ' +
      'avec filtres (`checkType`, `result`) et pagination par curseur. ' +
      'Les plus récentes en tête.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: ListVerificationsQueryDto })
  @ApiResponse({ status: 200, type: ListVerificationsResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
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
    @Query(new ZodValidationPipe(ListVerificationsQuerySchema))
    query: ListVerificationsQuery,
  ): Promise<ListVerificationsResponseDto> {
    return this.svc.list(ctx, query);
  }

  /**
   * Détail d'une **vérification** de l'organisation courante.
   *
   * ⚠️ **Append-only** — la vérification ne peut pas être modifiée.
   *    Lecture pure.
   *
   * ⚠️ **Accès org-scoped** — `ctx.organizationId` est posé par
   *    `OrganizationGuard`. Un user authentifié avec `organization.read`
   *    peut lire le détail de n'importe quelle vérification de SON
   *    organisation.
   *
   * @throws `NotFoundException` (404, `verifications.not_found`) —
   *         introuvable OU hors org.
   */
  @Get(':verificationId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Détail d’une vérification',
    description:
      'Retourne une vérification individuelle de l’organisation courante. ' +
      'Réservé à `organization.read`.',
  })
  @ApiParam({ name: 'verificationId', format: 'uuid' })
  @ApiResponse({ status: 200, type: VerificationResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission organization.read requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Vérification introuvable ou hors organisation',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('verificationId', ParseUUIDPipe) verificationId: string,
  ): Promise<VerificationResponse> {
    return this.svc.findById(ctx, verificationId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (append-only)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Enregistre une nouvelle ligne de vérification (append-only).
   *
   * ⚠️ **`checkedBy` déduit de `source`** (côté service) :
   *    - `manual_review` → `ctx.userId`
   *    - `integration`   → `null`
   *    Le DTO `.strict()` rejette tout `checkedBy` explicite dans le body.
   *
   * ⚠️ **Append-only** — pas de PATCH/DELETE. Une correction = une
   *    nouvelle ligne. L'historique reste consultable pour l'audit.
   *
   * ⚠️ **Utilisé en interne par `VerifyIdentifierUseCase`** pour
   *    consigner le résultat d'une vérification d'identifiant
   *    (`POST /identifiers/:id/verify`). Cette route HTTP est donc
   *    doublement exposée :
   *      - publiquement (admin plateforme, review manuelle)
   *      - indirectement (via le use-case, après UPDATE identifier)
   *
   * @throws BadRequestException (400) si le body est invalide
   * @throws InternalServerErrorException (500) si `source='manual_review'`
   *         mais `ctx.userId` null (bug de câblage)
   */
  @Post()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Enregistrer une vérification (append-only)',
    description:
      'Ajoute une ligne dans l’historique des vérifications. ' +
      '`checkedBy` est déduit de `source` par le service ' +
      '(`manual_review` → user authentifié, `integration` → null). ' +
      'Aucune mise à jour ni suppression possible (trigger append-only).',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiBody({ type: CreateVerificationRequest })
  @ApiResponse({ status: 201, type: VerificationResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation hors périmètre',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateVerificationSchema))
    body: CreateVerificationDto,
  ): Promise<VerificationResponse> {
    return this.svc.create(ctx, body);
  }
}
