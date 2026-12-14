/**
 * Rôle : Contrôleur HTTP d'administration des memberships d'une
 * organisation (staff) sous `organizations/:organizationId/memberships`
 * — le préfixe `v1` est posé par `main.ts`.
 *
 * Routes effectives :
 *   - `GET    /v1/organizations/:organizationId/memberships`                   → liste paginée
 *   - `PATCH  /v1/organizations/:organizationId/memberships/:membershipId`     → bascule statut
 *   - `DELETE /v1/organizations/:organizationId/memberships/:membershipId`     → révocation terminale
 *
 * ⚠️ **Contrôleur org-scoped** — les 3 guards globaux s'appliquent :
 *    - `SessionGuard` → `ctx.userId` + `ctx.user`
 *    - `OrganizationGuard` → résout `:organizationId`, pose
 *      `ctx.organizationId` + `ctx.organizationIds` + `ctx.membershipId`
 *    - `PermissionsGuard` → vérifie `@RequirePermission(...)` via
 *      `v_user_effective_permissions`
 *    Aucun `@UseGuards` local — les 3 guards sont `APP_GUARD`.
 *
 * ⚠️ **Pas de `POST` (create)** — la création d'un membership passe
 *    **exclusivement** par `AcceptInvitationUseCase`
 *    (`POST /v1/invitations/:token/accept`). Un membre n'est jamais
 *    créé directement par un admin — il doit y avoir une invitation
 *    consentie (RGPD) et un jeton vérifié. Un `POST /memberships`
 *    direct contournerait ce flux.
 *
 * ⚠️ **PATCH `/membershipId` — bascule active ↔ suspended** :
 *    - transitions autorisées : `active↔suspended`, `*→revoked` (via
 *      DELETE uniquement, pas via PATCH)
 *    - `revoked` est terminal — refusé par `MEMBERSHIP_TRANSITIONS`
 *      côté service → **400** `memberships.invalid_transition`
 *    - Utiliser `DELETE /membershipId` pour la révocation (sémantique
 *      HTTP distincte + raison journalisée)
 *
 * ⚠️ **DELETE `/membershipId` — révocation terminale** :
 *    - Pas de réouverture après révocation
 *    - Le **dernier `org_owner`** ne peut pas être révoqué (trigger DB
 *      `organization_memberships_keep_owner`) → **409** via
 *      `ProblemDetailsFilter` (SQLSTATE 23514)
 *    - Retourne **200 OK** avec le DTO révoqué (pas 204 — le client
 *      veut voir `revokedAt` / `revokedBy`)
 *
 * Dépend de :
 *   - `./memberships.service.ts` (list, updateStatus, revoke)
 *   - `./memberships.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../organizations.permissions.ts` (constantes)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `organization_memberships` (via le service → repo).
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
  ListMembershipsQuerySchema,
  ListMembershipsResponseDto,
  MembershipResponse,
  UpdateMembershipStatusRequest,
  UpdateMembershipStatusSchema,
  type ListMembershipsQuery,
  type UpdateMembershipStatusDto,
  ListMembershipsQueryDto,
} from './memberships.dto';
import { OrganizationMembershipsService } from './memberships.service';

/**
 * Contrôleur HTTP d'administration des memberships.
 *
 * Toutes les routes exigent une session valide + appartenance à
 * l'organisation (`OrganizationGuard`) + permission (`PermissionsGuard`).
 * **Aucune méthode create** — les memberships naissent via
 * `AcceptInvitationUseCase`.
 */
@ApiTags('organization/memberships')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId/memberships')
export class OrganizationMembershipsController {
  constructor(private readonly svc: OrganizationMembershipsService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des memberships de l'organisation courante.
   *
   * Filtres (`ListMembershipsQuerySchema`) :
   *   - `status` (`active` / `suspended` / `revoked`) — absent = tous
   *   - `cursor` / `limit` (pagination keyset, tri `created_at DESC, id DESC`)
   *
   * @param ctx   Contexte org-scoped posé par `OrganizationGuard`
   * @param query Filtres validés par `ZodValidationPipe`
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws BadRequestException (400) si la query est invalide
   */
  @Get()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_READ)
  @ApiOperation({
    summary: 'Liste paginée des memberships',
    description:
      'Retourne les memberships de l’organisation avec filtres ' +
      '(`status`) et pagination par curseur. Par défaut, tous les ' +
      'statuts (actifs, suspendus, révoqués).',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: ListMembershipsQueryDto })
  @ApiResponse({ status: 200, type: ListMembershipsResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.read` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou hors périmètre',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListMembershipsQuerySchema))
    query: ListMembershipsQuery,
  ): Promise<ListMembershipsResponseDto> {
    return this.svc.list(ctx, query);
  }

  /**
   * Détail d'un **membership** de l'organisation courante.
   *
   * @throws `NotFoundException` (404, `memberships.not_found`).
   */
  @Get(':membershipId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_READ)
  @ApiOperation({
    summary: 'Détail d’un membership',
    description:
      'Retourne un membership avec l’utilisateur et son rôle. Réservé à ' +
      '`members.read`.',
  })
  @ApiParam({ name: 'membershipId', format: 'uuid' })
  @ApiResponse({ status: 200, type: MembershipResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission members.read requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Membership introuvable ou hors organisation',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
  ): Promise<MembershipResponse> {
    return this.svc.findById(ctx, membershipId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:membershipId — bascule statut
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Bascule le statut d'un membership (`active ↔ suspended`, ou
   * `* → revoked` via cette route — mais préférer `DELETE`).
   *
   * Transitions autorisées (définies dans
   * `MEMBERSHIP_TRANSITIONS`, service) :
   *   - `active → suspended` (réversible)
   *   - `active → revoked` (terminal — mais sémantique `DELETE` préférée)
   *   - `suspended → active` (réactivation)
   *   - `suspended → revoked` (terminal)
   *   - `revoked → ∅` (aucune — 400)
   *
   * ⚠️ **`revoked` est terminal** — utiliser `DELETE` pour la
   *    révocation. Cette route PATCH est conçue pour suspend/reactive.
   *
   * ⚠️ **Motif obligatoire pour révocation** : si `status='revoked'`
   *    via PATCH, le champ `reason` est exigé par le schéma Zod
   *    (`UpdateMembershipStatusSchema` refine) — mais préférer DELETE
   *    qui journalise proprement.
   *
   * @throws BadRequestException (400) si transition invalide ou body
   *         invalide (reason manquant pour revoked)
   * @throws NotFoundException (404) si le membership est introuvable
   * @throws ConflictException (409) si le trigger
   *         `organization_memberships_keep_owner` rejette (dernier owner)
   */
  @Patch(':membershipId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_MANAGE)
  @ApiOperation({
    summary: 'Changer le statut d’un membership',
    description:
      'Bascule `active ↔ suspended` (réversible). Une révocation doit ' +
      'passer par `DELETE /:membershipId` (sémantique distincte, motif ' +
      'journalisé). `revoked` est terminal.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'membershipId', format: 'uuid' })
  @ApiBody({ type: UpdateMembershipStatusRequest })
  @ApiResponse({ status: 200, type: MembershipResponse })
  @ApiResponse({
    status: 400,
    description: 'Transition invalide OU body invalide',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Membership introuvable',
  })
  @ApiResponse({
    status: 409,
    description: 'Transition terminale refusée OU dernier owner (trigger DB)',
  })
  async updateStatus(
    @CurrentContext() ctx: RequestContext,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(UpdateMembershipStatusSchema))
    body: UpdateMembershipStatusDto,
  ): Promise<MembershipResponse> {
    return this.svc.updateStatus(ctx, membershipId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:membershipId — révocation terminale
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque un membership (terminal — pas de résurrection).
   *
   * ⚠️ **Le dernier `org_owner` actif ne peut pas être révoqué** — le
   *    trigger DB `organization_memberships_keep_owner` lève SQLSTATE
   *    23514 → mappé **409** par `ProblemDetailsFilter`.
   *
   * ⚠️ **Retourne 200 OK** avec le DTO révoqué (pas 204) — le client
   *    affiche `revokedAt` et `revokedBy` dans l'UI.
   *
   * ⚠️ **Idempotent côté repo** : `WHERE status <> 'revoked'` filtre
   *    déjà les membreships révoqués — un second DELETE retourne
   *    **404**.
   *
   * @throws NotFoundException (404) si introuvable ou déjà révoqué
   * @throws ConflictException (409) si l'org perdrait son dernier
   *         `org_owner`
   * @throws InternalServerErrorException (500) si `ctx.userId` null
   *         (bug de câblage — SessionGuard absent)
   */
  @Delete(':membershipId')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_MANAGE)
  @ApiOperation({
    summary: 'Révoquer un membership (terminal)',
    description:
      'Révoque définitivement le membership. Le dernier `org_owner` ' +
      'actif ne peut pas être révoqué (trigger DB → 409). Aucune ' +
      'réouverture possible après révocation.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'membershipId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: MembershipResponse,
    description: 'Membership révoqué (status=revoked)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Membership introuvable ou déjà révoqué',
  })
  @ApiResponse({
    status: 409,
    description: 'Dernier org_owner actif (trigger DB)',
  })
  async revoke(
    @CurrentContext() ctx: RequestContext,
    @Param('membershipId') membershipId: string,
  ): Promise<MembershipResponse> {
    return this.svc.revoke(ctx, membershipId);
  }
}
