/**
 * Rôle : Contrôleur HTTP d'administration des assignations de rôle
 * plateforme (`/v1/access/platform-roles/*`). Le préfixe `v1` est
 * posé par `main.ts`.
 *
 * ⚠️ **Contrôleur PLATEFORME-ONLY** — TOUTES les routes (lecture ET
 *    écriture) sont protégées par `PlatformRoleGuard` (local
 *    `@UseGuards`) :
 *      - La table `platform_role_assignments` est **sensible** (elle
 *        détermine qui a accès aux outils admin plateforme) ;
 *      - La lecture du catalogue complet (qui a quel rôle plateforme)
 *        ne doit PAS être exposée à un membre d'organisation ordinaire ;
 *      - C'est le pattern cohérent avec `platform/users` et
 *        `platform/organizations`.
 *
 * ⚠️ Toutes les routes exigent `platform.manage_users` via
 *    `PermissionsGuard`, en plus du rôle actif contrôlé par
 *    `PlatformRoleGuard`.
 *
 * ⚠️ **Deux collaborateurs injectés** :
 *      - `PlatformRoleAssignmentsService` → GET / DELETE (lecture +
 *        révocation).
 *      - `AssignPlatformRoleUseCase` → POST (validation et attribution
 *        atomique uniquement à un utilisateur sans rôle actif).
 *    Même pattern que `OrganizationsController`
 *    (`OrganizationsService` + `CreateOrganizationUseCase`). Le
 *    service NE contient PAS de `create` — pas de duplication.
 *
 * ⚠️ **`DELETE /:id` = RÉVOCATION SÉMANTIQUE** — pas un hard delete.
 *    Retourne **200 OK** avec la row révoquée (`revokedAt` +
 *    `revokedBy` renseignés). **PAS 204** — le body permet au client
 *    d'afficher l'état post-mutation et d'auditer. Voir JSDoc du
 *    service `revoke`.
 *
 * Dépend de :
 *   - `./grants.service.ts`
 *   - `../use-cases/assign-platform-role.use-case.ts`
 *   - `./grants.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/decorators/require-permission.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `platform_role_assignments` (via service +
 *   use-case), `audit_events` (best-effort).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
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
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { AssignPlatformRoleUseCase } from '../use-cases/assign-platform-role.use-case';
import {
  CreatePlatformRoleAssignmentRequest,
  CreatePlatformRoleAssignmentSchema,
  ListPlatformRoleAssignmentsQueryDto,
  ListPlatformRoleAssignmentsQuerySchema,
  ListPlatformRoleAssignmentsResponseDto,
  PlatformRoleAssignmentResponse,
  RevokePlatformRoleAssignmentRequest,
  RevokePlatformRoleAssignmentSchema,
  type CreatePlatformRoleAssignmentDto,
  type ListPlatformRoleAssignmentsQuery,
  type RevokePlatformRoleAssignmentDto,
} from './grants.dto';
import { PlatformRoleAssignmentsService } from './grants.service';

/**
 * Contrôleur HTTP d'administration des assignations de rôle plateforme.
 *
 * Routes (toutes protégées par `PlatformRoleGuard` — pas de GET
 * "public" ou SessionGuard-only sur cette table sensible) :
 *   - GET    /v1/access/platform-roles         — liste paginée
 *   - GET    /v1/access/platform-roles/:id     — détail
 *   - POST   /v1/access/platform-roles         — création (via use-case)
 *   - DELETE /v1/access/platform-roles/:id     — révocation (200 + row)
 */
@ApiTags('access/platform-roles')
@ApiCookieAuth('sessionCookie')
@RequirePermission('platform.manage_users')
@Controller('access/platform-roles')
export class PlatformRoleAssignmentsController {
  constructor(
    private readonly svc: PlatformRoleAssignmentsService,
    private readonly assignUseCase: AssignPlatformRoleUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des assignations (actives ET révoquées, sauf si
   * `isActive` est filtré). Le paramètre `q` recherche aussi les noms et
   * adresses e-mail des utilisateurs, ainsi que les libellés de rôles.
   *
   * ⚠️ **`PlatformRoleGuard`** — pas de lecture publique, même en
   *    lecture : la table révèle qui a les droits admin plateforme.
   */
  @Get()
  @UseGuards(PlatformRoleGuard)
  @ApiOperation({
    summary: 'Liste paginée des assignations plateforme',
    description:
      'Retourne les assignations de rôle plateforme avec filtres ' +
      '(`userId`, `roleId`, `isActive`, `q`) et pagination keyset (curseur ' +
      'opaque base64url). Tri : `grantedAt DESC, id DESC`. ' +
      '`PlatformRoleGuard`-only — pas de lecture publique.',
  })
  @ApiQuery({ type: ListPlatformRoleAssignmentsQueryDto })
  @ApiResponse({ status: 200, type: ListPlatformRoleAssignmentsResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListPlatformRoleAssignmentsQuerySchema))
    query: ListPlatformRoleAssignmentsQuery,
  ): Promise<ListPlatformRoleAssignmentsResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:id — détail
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une assignation par UUID (active ou révoquée —
   * l'historique est lisible).
   *
   * @throws NotFoundException (404) si introuvable
   */
  @Get(':id')
  @UseGuards(PlatformRoleGuard)
  @ApiOperation({
    summary: 'Détail d’une assignation plateforme',
    description:
      'Retourne l’assignation identifiée par `:id` (active ou ' +
      'révoquée — l’historique est lisible). `PlatformRoleGuard`-only.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PlatformRoleAssignmentResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Assignation introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformRoleAssignmentResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (via AssignPlatformRoleUseCase)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Attribue un rôle plateforme à un utilisateur.
   *
   * ⚠️ **Orchestration par `AssignPlatformRoleUseCase`** — le
   *    contrôleur délègue, le use-case fait :
   *      1. `UsersRepository.findById` (vérif user actif)
   *      2. `RolesRepository.findById` (vérif `scope_kind='platform'`)
   *      3. `createForUnassignedUser` (verrouille le compte, vérifie les
   *         deux scopes puis insère sans remplacement implicite)
   *      4. `audit_events` (best-effort, action
   *         `platform_role.assigned`)
   *    Le service n'a PAS de `create` — dupliquer cette orchestration
   *    créerait deux voies de mutation divergentes.
   *
   * ⚠️ **`@RequirePermission('platform.manage_users')` =
   *    documentaire** — `PermissionsGuard` no-op sur les routes
   *    plateforme (`ctx.membershipId = null`). Le seul guard actif
   *    est `PlatformRoleGuard`.
   *
   * @throws NotFoundException (404) si `userId` ou `roleId` inconnu
   * @throws BadRequestException (400) si user non-actif ou rôle
   *         org-scoped
   * @throws ConflictException (409) si race concurrente (23505)
   */
  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_users')
  @ApiOperation({
    summary: 'Attribuer un rôle plateforme (admin plateforme)',
    description:
      'Attribue un rôle plateforme uniquement à un utilisateur sans rôle ' +
      'actif plateforme ou organisationnel. Aucune attribution existante ' +
      'n’est révoquée ni remplacée implicitement. Orchestré par ' +
      '`AssignPlatformRoleUseCase`. ' +
      '`PlatformRoleGuard`-only.',
  })
  @ApiBody({ type: CreatePlatformRoleAssignmentRequest })
  @ApiResponse({ status: 201, type: PlatformRoleAssignmentResponse })
  @ApiResponse({
    status: 400,
    description: 'Body invalide, user non-actif, ou rôle org-scoped',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({
    status: 404,
    description: 'Utilisateur ou rôle introuvable',
  })
  @ApiResponse({
    status: 409,
    description: 'Race concurrente sur l’assignation active',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreatePlatformRoleAssignmentSchema))
    body: CreatePlatformRoleAssignmentDto,
  ): Promise<PlatformRoleAssignmentResponse> {
    return this.assignUseCase.execute(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:id — révocation sémantique (200 + row)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque une assignation (UPDATE ciblé, pas un hard delete).
   *
   * ⚠️ **200 OK + row révoquée** — PAS 204. Le body (`revokedAt` +
   *    `revokedBy`) permet au client d'afficher l'état post-mutation
   *    et d'auditer. La révocation est **terminale** (pas de
   *    réactivation — créer une nouvelle assignation pour re-accorder).
   *
   * ⚠️ **`reason` dans le body** (min 5 chars) — journalisé dans
   *    `audit_events.reason`, **PAS persisté** dans la ligne
   *    (cf. JSDoc du repository).
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ConflictException (409) si déjà révoquée (idempotence)
   */
  @Delete(':id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_users')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Révoquer une assignation plateforme (admin plateforme)',
    description:
      'Révoque l’assignation (révocation sémantique — la ligne reste ' +
      'en base pour l’audit, `revoked_at` + `revoked_by` renseignés). ' +
      'Terminale : un second appel → 409 already_revoked. Requiert un ' +
      'rôle plateforme actif.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RevokePlatformRoleAssignmentRequest })
  @ApiResponse({
    status: 200,
    type: PlatformRoleAssignmentResponse,
    description: 'Assignation révoquée (row avec revokedAt renseigné)',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Assignation introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Assignation déjà révoquée (ou race concurrente)',
  })
  async revoke(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(RevokePlatformRoleAssignmentSchema))
    body: RevokePlatformRoleAssignmentDto,
  ): Promise<PlatformRoleAssignmentResponse> {
    return this.svc.revoke(ctx, id, body);
  }
}
