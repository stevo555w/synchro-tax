/**
 * Rôle : Contrôleur HTTP **plateforme** d'administration des
 * organisations :
 *
 *   1. `GET   /v1/platform/organizations` — liste globale des organisations.
 *   2. `GET   /v1/platform/organizations/options` — options minimales pour
 *      les sélecteurs administratifs.
 *   3. `GET   /v1/platform/organizations/:organizationId/{verifications,
 *      identifiers,memberships,invitations,fiscal-years,roles}` — listes
 *      en lecture seule limitées à l'organisation du chemin.
 *   4. `GET   /v1/platform/organizations/:id` — fiche détaillée plateforme.
 *   5. `PATCH /v1/platform/organizations/:id/marketplace/feature` — curation.
 *   6. `POST  /v1/platform/organizations/:id/marketplace/unpublish` — retrait
 *      forcé.
 *
 * Les rôles personnalisés sont exposés par la feature Organizations sous
 * `/v1/organizations/:organizationId/roles/*`. Les administrateurs
 * plateforme peuvent les lire par cette même surface; seules les permissions
 * `members.manage` permettent de les modifier.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉTAILS EXISTANTS (inchangés depuis la version précédente)
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`GET /v1/platform/organizations` — pas de segment
 *    `/marketplace/`** — l'organisation EST la marketplace quand
 *    publiée. `isMarketplacePublic` est un flag sur l'org,
 *    `isFeatured`/`sortOrder` sont des attributs de curation. Le
 *    filtrage marketplace est fait via query params (`isPublished`,
 *    `isFeatured`) du schéma unifié.
 *
 * ⚠️ **`PATCH .../marketplace/feature` et `POST .../marketplace/unpublish`
 *    — segment `/marketplace/` CONSERVÉ** — ces endpoints expriment
 *    une **action spécifique sur le côté marketplace** de l'org :
 *      - `feature` → `isFeatured`/`sortOrder` (curation éditoriale) ;
 *      - `unpublish` → `isMarketplacePublic` (retrait avec motif).
 *    Le préfixe `/marketplace/` clarifie la sémantique face à
 *    `/platform/organizations/:id/feature` (ambigu).
 *
 * ⚠️ **Contrôleur plateforme, PAS org-scoped** :
 *    - `SessionGuard` (global) pose `ctx.userId`.
 *    - `OrganizationGuard` (global) vérifie l'appartenance des routes
 *      `:organizationId` par défaut. Les lectures avec
 *      `platform.manage_users` peuvent franchir ce guard pour une cible
 *      cross-org; `PermissionsGuard` valide ensuite l'accès plateforme.
 *      Les mutations restent protégées par leur permission dédiée.
 *    - `PlatformRoleGuard` (**local `@UseGuards`**) vérifie que
 *      l'utilisateur possède au moins un rôle `platform` actif.
 *    - `PermissionsGuard` (global) vérifie les permissions
 *      `platform.*` contre les permissions des rôles plateforme actifs.
 *
 * ⚠️ **Permissions multiples — `@RequirePermission` accepte N codes**
 *    (sémantique **AND** — tous requis). Les permissions déclarées
 *    par ce controller :
 *
 *    | Méthode | Permissions requises | Justification |
 *    |---|---|---|
 *    | `list` | `platform.manage_users` **+** `platform.manage_marketplace` | Filtres fiscaux ET curation. |
 *    | `listOptions` | `platform.manage_users` | Options pour sélecteurs admin. |
 *    | `listVerifications`, `listIdentifiers`, `listMemberships`, `listInvitations`, `listFiscalYears`, `listRoles` | `platform.manage_users` | Audit read-only limité à l'organisation du chemin. |
 *    | `findById` | `platform.manage_users` **+** `platform.manage_marketplace` | Fiche détaillée annuaire. |
 *    | `updateFeature` | `platform.manage_marketplace` | Curation éditoriale. |
 *    | `forceUnpublish` | `platform.manage_marketplace` | Retrait marketplace. |
 *
 * ⚠️ **Route ordering** — la route statique `options` est déclarée
 *    avant `:organizationId` pour éviter de traiter `options` comme un
 *    UUID. Les audits (`:organizationId/<resource>`) sont disjoints de
 *    la fiche `:organizationId` et des mutations marketplace.
 *
 * ⚠️ **Pas de préfixe `v1/` dans `@Controller(...)`** — le `main.ts`
 *    ajoute le préfixe global `/v1`.
 *
 * ⚠️ **Aucun `@Public()`** — la plateforme exige une session valide
 *    (`SessionGuard` global) + un rôle plateforme actif
 *    (`PlatformRoleGuard` local).
 *
 * ⚠️ **RLS reste active sur les lectures plateforme** : les policies
 *    `app_has_platform_permission` autorisent les lectures nécessaires au
 *    rôle applicatif après validation de la permission par les guards.
 *    Les routes de lecture ne doivent jamais utiliser le pool système.
 *
 * ⚠️ **Idempotence** — `updateFeature` et `forceUnpublish` sont
 *    idempotents (no-op 200). L'audit est écrit dans tous les cas.
 *
 * ⚠️ **Codes d'erreur stables** (RFC 7807-like) :
 *    - `marketplace.organization_not_found` (404) — org absente /
 *      fermée.
 *    - `VALIDATION_ERROR` (400) — Zod (avant controller).
 *    - `BadRequestException` (400) — UUID mal formé (avant controller).
 *
 * Dépend de :
 *   - `@nestjs/common` : `Body`, `Controller`, `Delete`, `Get`,
 *     `HttpCode`, `HttpStatus`, `Param`, `ParseUUIDPipe`, `Patch`,
 *     `Post`, `Put`, `Query`, `UseGuards`
 *   - `@nestjs/swagger` : `ApiBody`, `ApiCookieAuth`, `ApiOperation`,
 *     `ApiParam`, `ApiQuery`, `ApiResponse`, `ApiTags`
 *   - `../../common/decorators/current-context.decorator` :
 *     `CurrentContext`, `RequestContext`
 *   - `../../common/decorators/require-permission.decorator` :
 *     `RequirePermission`
 *   - `../../common/guards/platform-role.guard` : `PlatformRoleGuard`
 *   - `../../common/pipes/zod-validation.pipe` : `ZodValidationPipe`
 *   - `./organizations.permissions` : `ORGANIZATIONS_PERMISSIONS`
 *   - `./platform.dto` : DTOs plateforme (options, verifications, etc.)
 *   - `./organizations.dto` : DTOs org (list, updateFeature, etc.)
 *   - `./organizations.service` : `OrganizationsService`
 *   - `./identifiers/identifiers.service` : `OrganizationIdentifiersService`
 *   - `./verifications/verifications.service` : `OrganizationVerificationsService`
 *   - `./memberships/memberships.service` : `OrganizationMembershipsService`
 *   - `./invitations/invitations.service` : `InvitationsService`
 *   - `./fiscal-years/fiscal-years.service` : `FiscalYearsService`
 *
 * Ressources DB touchées : `organizations`, `memberships`, `invitations`,
 *   `organization_verifications`, `organization_identifiers`,
 *   `fiscal_years`, `access_grants` et `roles` (consultés via les grants).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (create `permissions`, `roles`,
 *     `role_permissions`)
 *   - `0024_organization_marketplace` (ajout `marketplace.publish`,
 *     `platform.manage_marketplace`)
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

import { CurrentContext } from '../../common/decorators/current-context.decorator';
import type { RequestContext } from '../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  ListAccessGrantsQueryDto,
  ListAccessGrantsQuerySchema,
  PlatformAccessGrantResponse,
  PlatformListAccessGrantsResponseDto,
  type ListAccessGrantsQuery,
} from './grants/grants.dto';
import { ORGANIZATIONS_PERMISSIONS } from './organizations.permissions';
import {
  PlatformListOrganizationFiscalYearsQuerySchema,
  PlatformListOrganizationFiscalYearsQueryDto,
  PlatformListOrganizationRolesQuerySchema,
  PlatformListOrganizationRolesQueryDto,
  PlatformListOrganizationOptionsQuerySchema,
  PlatformListOrganizationOptionsQueryDto,
  PlatformListOrganizationOptionsResponseDto,
  PlatformListOrganizationIdentifiersQuerySchema,
  PlatformListOrganizationIdentifiersQueryDto,
  PlatformListOrganizationInvitationsQuerySchema,
  PlatformListOrganizationInvitationsQueryDto,
  PlatformListOrganizationMembershipsQuerySchema,
  PlatformListOrganizationMembershipsQueryDto,
  PlatformListOrganizationVerificationsQuerySchema,
  PlatformListOrganizationVerificationsQueryDto,
  PlatformListVerificationsResponseDto,
  PlatformListIdentifiersResponseDto,
  PlatformListMembershipsResponseDto,
  PlatformListInvitationsResponseDto,
  PlatformListFiscalYearsResponseDto,
  type PlatformListOrganizationFiscalYearsQuery,
  type PlatformListOrganizationRolesQuery,
  type PlatformListOrganizationOptionsQuery,
  type PlatformListOrganizationIdentifiersQuery,
  type PlatformListOrganizationInvitationsQuery,
  type PlatformListOrganizationMembershipsQuery,
  type PlatformListOrganizationVerificationsQuery,
  PlatformVerificationResponse,
  PlatformIdentifierResponse,
  PlatformMembershipResponse,
  PlatformInvitationResponse,
  PlatformFiscalYearResponse,
  PlatformListOrganizationsResponseDto,
  PlatformOrganizationResponseDto,
} from './platform.dto';
import {
  ForceUnpublishRequest,
  ForceUnpublishSchema,
  ListOrganizationsQueryDto,
  ListOrganizationsQuerySchema,
  OrganizationResponse,
  UpdateFeatureRequest,
  UpdateFeatureSchema,
  type ForceUnpublishDto,
  type ListOrganizationsQuery,
  type UpdateFeatureDto,
} from './organizations.dto';
import { OrganizationsService } from './organizations.service';
import { OrganizationIdentifiersService } from './identifiers/identifiers.service';
import { OrganizationVerificationsService } from './verifications/verifications.service';
import { OrganizationMembershipsService } from './memberships/memberships.service';
import { InvitationsService } from './invitations/invitations.service';
import { FiscalYearsService } from './fiscal-years/fiscal-years.service';
import { AccessGrantsService } from './grants/grants.service';
import { RolesService } from '../access/roles/roles.service';
import { ListRolesResponseDto } from '../access/roles/roles.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP plateforme d'administration des organisations.
 *
 * ⚠️ **Toutes les routes exigent** :
 *    - une session valide (`SessionGuard` global) ;
 *    - un rôle plateforme actif (`PlatformRoleGuard` local).
 *
 * ⚠️ **Accès global sans RLS tenant** — toutes les requêtes du service
 *    sous-jacent bypassent la RLS. Un `PlatformRoleGuard` défaillant
 *    = faille critique.
 */
@ApiTags('platform/organizations')
@ApiCookieAuth('sessionCookie')
@Controller('platform/organizations')
@UseGuards(PlatformRoleGuard)
export class PlatformOrganizationsController {
  constructor(
    private readonly svc: OrganizationsService,
    private readonly identifiers: OrganizationIdentifiersService,
    private readonly verifications: OrganizationVerificationsService,
    private readonly memberships: OrganizationMembershipsService,
    private readonly invitations: InvitationsService,
    private readonly fiscalYears: FiscalYearsService,
    private readonly grants: AccessGrantsService,
    private readonly roles: RolesService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LIST — GET /v1/platform/organizations
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée de **toutes** les organisations de la plateforme.
   *
   * ⚠️ **Endpoint UNIFIÉ** — remplace les anciens :
   *    - `GET /v1/platform/organizations` (listing fiscal) ;
   *    - `GET /v1/platform/marketplace` (listing curation).
   *    Un seul schéma de query (`ListOrganizationsQuerySchema`) couvre
   *    les deux usages via des filtres optionnels :
   *
   *    **Filtres FISCAUX** (audit OHADA) :
   *      - `kind` — `individual` / `legal_entity` ;
   *      - `verificationStatus` — `to_complete` / `verified` / etc. ;
   *      - `countryCode` — ISO 3166-1 alpha-2 ;
   *      - `q` — ILIKE sur `legalName`, `tradeName`, `sector`.
   *
   *    **Filtres de CURATION** (marketplace) :
   *      - `isPublished` — org publiée dans la marketplace ? ;
   *      - `isFeatured` — org mise en avant ? ;
   *      - `q` — ILIKE sur `displayName` (COALESCE), `legalName`,
   *        `tradeName`, `slug`.
   *
   *    **Filtres COMMUNS** :
   *      - `includeClosed` — inclut les orgs fermées (défaut `false`) ;
   *      - `cursor` — curseur keyset base64url ;
   *      - `limit` — 1..200 (défaut 50).
   *
   * ⚠️ **Permissions requises** : `platform.manage_users` **ET**
   *    `platform.manage_marketplace` (AND sémantique).
   *
   * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — pas d'OFFSET,
   *    stable sous mutations concurrentes.
   *
   * @param ctx   Contexte requête posé par `SessionGuard` +
   *              `PlatformRoleGuard`.
   * @param query Filtres + pagination validés par `ZodValidationPipe`.
   * @returns     `{ items, nextCursor }` — `nextCursor` null si dernière
   *              page.
   */
  @Get()
  @RequirePermission(
    ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS,
    ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_MARKETPLACE,
  )
  @ApiOperation({
    summary: 'Liste globale des organisations (admin plateforme)',
    description:
      'Retourne toutes les organisations de la plateforme avec filtres ' +
      'fiscaux (kind, verificationStatus, countryCode) ET filtres de ' +
      'curation (isPublished, isFeatured) + pagination keyset. Réservé ' +
      'aux rôles plateforme actifs disposant de `platform.manage_users` ' +
      'ET `platform.manage_marketplace`.',
  })
  @ApiQuery({ type: ListOrganizationsQueryDto })
  @ApiResponse({
    status: 200,
    type: PlatformListOrganizationsResponseDto,
    description: 'Liste paginée',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Aucun rôle plateforme actif',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListOrganizationsQuerySchema))
    query: ListOrganizationsQuery,
  ): Promise<PlatformListOrganizationsResponseDto> {
    return this.svc.listForPlatform(ctx, query);
  }

  /**
   * Liste les organisations actives sous forme légère pour les sélecteurs
   * administratifs plateforme.
   *
   * @param ctx   Contexte de session plateforme autorisé.
   * @param query Recherche textuelle et paramètres de pagination.
   * @returns     Options minimales et curseur opaque de la page suivante.
   */
  @Get('options')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Lister les options d’organisations plateforme',
    description:
      'Retourne les organisations actives sous forme légère pour les ' +
      'sélecteurs administratifs. Réservé à `platform.manage_users`.',
  })
  @ApiQuery({ type: PlatformListOrganizationOptionsQueryDto })
  @ApiResponse({
    status: 200,
    type: PlatformListOrganizationOptionsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  async listOptions(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(PlatformListOrganizationOptionsQuerySchema))
    query: PlatformListOrganizationOptionsQuery,
  ): Promise<PlatformListOrganizationOptionsResponseDto> {
    return this.svc.listOptions(ctx, query);
  }

  /**
   * Liste les rôles personnalisés d'une organisation via la surface
   * plateforme, indépendamment des adhésions de l'administrateur.
   */
  @Get(':organizationId/roles')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Lister les rôles d’une organisation (admin plateforme)',
    description:
      'Retourne les rôles personnalisés de l’organisation demandée avec ' +
      'pagination keyset. Réservé à `platform.manage_users` et accessible ' +
      'sans adhésion active à cette organisation.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: PlatformListOrganizationRolesQueryDto })
  @ApiResponse({
    status: 200,
    type: ListRolesResponseDto,
    description: 'Page des rôles personnalisés de cette organisation',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  async listRoles(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(new ZodValidationPipe(PlatformListOrganizationRolesQuerySchema))
    query: PlatformListOrganizationRolesQuery,
  ): Promise<ListRolesResponseDto> {
    return this.roles.listOrganizationForPlatform(ctx, organizationId, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // UPDATE FEATURE — PATCH /v1/platform/organizations/:id/marketplace/feature
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour la **curation éditoriale** d'une organisation
   * (`isFeatured` et/ou `sortOrder`).
   *
   * ⚠️ **Segment `/marketplace/` explicite** — action sur le côté
   *    marketplace de l'org (curation), PAS une modification de profil.
   *
   * ⚠️ **Scope plateforme** — un org admin ne peut PAS s'auto-promouvoir.
   *
   * ⚠️ **Body `{ isFeatured?, sortOrder? }`** — au moins UN champ requis.
   *
   * ⚠️ **Fonctionne sur org non publiée / fermée** — les flags sont
   *    stockés et prennent effet à la prochaine publication. Fermée :
   *    404 (repo `updateFeature` refuse `closed_at IS NOT NULL`).
   *
   * ⚠️ **Idempotent** — 200 no-op sur état identique, audit écrit.
   *
   * ⚠️ **Permission requise** : `platform.manage_marketplace`.
   *
   * @param ctx  Contexte requête.
   * @param id   UUID de l'org cible (validé par `ParseUUIDPipe`).
   * @param dto  Body validé par `UpdateFeatureSchema`.
   * @returns    L'organisation mise à jour (DTO admin complet).
   *
   * @throws `NotFoundException` (404, `marketplace.organization_not_found`).
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `BadRequestException` (400) — body invalide OU UUID mal formé.
   */
  @Patch(':id/marketplace/feature')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_MARKETPLACE)
  @ApiOperation({
    summary: "Met à jour la curation éditoriale d'une organisation",
    description:
      "Met à jour `isFeatured` et/ou `sortOrder` d'une organisation. " +
      'Réservé aux rôles plateforme disposant de ' +
      '`platform.manage_marketplace`. Fonctionne sur org non publiée / ' +
      'fermée (flags stockés, effet à la prochaine publication). ' +
      'Idempotent — no-op 200 sur état identique, audit écrit quand même.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: "UUID de l'organisation cible",
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiBody({ type: UpdateFeatureRequest })
  @ApiResponse({
    status: 200,
    type: OrganizationResponse,
    description: 'Organisation mise à jour (DTO admin complet)',
  })
  @ApiResponse({
    status: 400,
    description: 'Body invalide (aucun champ fourni) OU UUID mal formé',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Aucun rôle plateforme actif',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation introuvable (ou fermée) — code ' +
      '`marketplace.organization_not_found`',
  })
  async updateFeature(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateFeatureSchema))
    dto: UpdateFeatureDto,
  ): Promise<OrganizationResponse> {
    return this.svc.updateFeature(ctx, id, dto);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // FORCE UNPUBLISH — POST /v1/platform/organizations/:id/marketplace/unpublish
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retire une organisation de la marketplace publique (avec **motif
   * obligatoire** pour l'audit conformité).
   *
   * ⚠️ **Segment `/marketplace/` explicite** — retrait forcé, PAS une
   *    suppression définitive. RÉVERSIBLE (l'org peut re-publier avec
   *    le même slug).
   *
   * ⚠️ **Motif OBLIGATOIRE** (`reason`) — 3..500 chars après trim.
   *    Tracé dans `audit_events.metadata.reason`.
   *
   * ⚠️ **Slug NON effacé** — reste RÉSERVÉ (index partiel
   *    `slug IS NOT NULL`).
   *
   * ⚠️ **Curation préservée** — `isFeatured`/`sortOrder` conservés.
   *
   * ⚠️ **Idempotent** — 200 no-op sur org déjà unpublished, audit écrit.
   *
   * ⚠️ **Retourne `200 OK`** (pas `201`) — action idempotente.
   *
   * ⚠️ **Permission requise** : `platform.manage_marketplace`.
   *
   * @param ctx  Contexte requête.
   * @param id   UUID de l'org cible.
   * @param dto  Body validé par `ForceUnpublishSchema`.
   * @returns    L'organisation retirée (`isMarketplacePublic: false`).
   *
   * @throws `NotFoundException` (404, `marketplace.organization_not_found`).
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `BadRequestException` (400) — body invalide OU UUID mal formé.
   */
  @Post(':id/marketplace/unpublish')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_MARKETPLACE)
  @ApiOperation({
    summary:
      'Retire une organisation de la marketplace (force unpublish, motif obligatoire)',
    description:
      'Retire une organisation de la marketplace publique avec un motif ' +
      "obligatoire tracé dans l'audit. Action RÉVERSIBLE (slug conservé, " +
      "l'org peut re-publier). Idempotent — no-op 200 sur org déjà " +
      'dépubliée, audit écrit quand même. Réservé aux rôles plateforme ' +
      'disposant de `platform.manage_marketplace`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: "UUID de l'organisation cible",
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiBody({ type: ForceUnpublishRequest })
  @ApiResponse({
    status: 200,
    type: OrganizationResponse,
    description:
      'Organisation retirée (DTO admin complet, `isMarketplacePublic: false`)',
  })
  @ApiResponse({
    status: 400,
    description:
      'Body invalide (motif manquant ou trop court/long) OU UUID mal formé',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Aucun rôle plateforme actif',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation introuvable (ou fermée) — code ' +
      '`marketplace.organization_not_found`',
  })
  async forceUnpublish(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ForceUnpublishSchema))
    dto: ForceUnpublishDto,
  ): Promise<OrganizationResponse> {
    return this.svc.forceUnpublish(ctx, id, dto);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ORGANIZATION-SCOPED READ-ONLY AUDIT RESOURCES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les contrôles d'identité, fiscaux et d'activité d'une organisation.
   *
   * @param query Filtres d'organisation, de contrôle, de résultat et page.
   * @returns     Une page de vérifications avec curseur opaque.
   */
  @Get(':organizationId/verifications')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Lister les vérifications d’une organisation',
    description:
      'Lecture seule de l’historique des vérifications plateforme. ' +
      'Réservée à `platform.manage_users`; les résultats sont paginés ' +
      'par curseur keyset.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: PlatformListOrganizationVerificationsQueryDto })
  @ApiResponse({ status: 200, type: PlatformListVerificationsResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  async listVerifications(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(
      new ZodValidationPipe(PlatformListOrganizationVerificationsQuerySchema),
    )
    query: PlatformListOrganizationVerificationsQuery,
  ): Promise<PlatformListVerificationsResponseDto> {
    return this.verifications.listForPlatform(ctx, organizationId, query);
  }

  /**
   * Détail d'une **vérification** d'une organisation (audit plateforme).
   *
   * ⚠️ **Migration** — l'endpoint org-scoped équivalent n'existe PAS.
   *    Le seul endpoint de lecture était `GET .../verifications` (liste).
   *    Ce nouveau endpoint permet de fetch une vérification individuelle
   *    sans re-scanner toute la liste (utile pour l'overlay de détail).
   *
   * ⚠️ **Append-only** — les vérifications ne peuvent pas être modifiées
   *    (trigger `organization_verifications_append_only`). Cet endpoint
   *    est en lecture pure.
   *
   * ⚠️ **Contrôle d'appartenance** — le service vérifie que
   *    `verificationId` appartient bien à `organizationId`. Une
   *    vérification d'une autre org → 404 (pas de fuite cross-tenant).
   *
   * @param organizationId UUID de l'organisation cible.
   * @param verificationId UUID de la vérification.
   * @returns              Le DTO complet de la vérification.
   *
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `NotFoundException` (404, `verifications.not_found`) — la
   *         vérification n'existe pas OU n'appartient pas à l'org.
   * @throws `BadRequestException` (400) — UUID mal formé.
   */
  @Get(':organizationId/verifications/:verificationId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Détail d’une vérification (admin plateforme)',
    description:
      'Retourne une vérification individuelle (résultat, source, ' +
      'horodatage, checkedBy). Réservé à `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'verificationId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: PlatformVerificationResponse,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Vérification introuvable ou hors organisation',
  })
  async findVerification(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('verificationId', ParseUUIDPipe) verificationId: string,
  ): Promise<PlatformVerificationResponse> {
    return this.verifications.findByIdForPlatform(
      ctx,
      organizationId,
      verificationId,
    );
  }

  /**
   * Liste les identifiants officiels d'une organisation.
   *
   * @param ctx   Contexte de session plateforme autorisé.
   * @param query Filtres d'organisation, de schéma, de résultat et page.
   * @returns     Une page d'identifiants avec curseur opaque.
   */
  @Get(':organizationId/identifiers')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Lister les identifiants d’une organisation',
    description:
      'Lecture seule des identifiants officiels, y compris les entrées ' +
      'inactives pour préserver l’historique. Réservée à ' +
      '`platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: PlatformListOrganizationIdentifiersQueryDto })
  @ApiResponse({ status: 200, type: PlatformListIdentifiersResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  async listIdentifiers(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(
      new ZodValidationPipe(PlatformListOrganizationIdentifiersQuerySchema),
    )
    query: PlatformListOrganizationIdentifiersQuery,
  ): Promise<PlatformListIdentifiersResponseDto> {
    return this.identifiers.listForPlatform(ctx, organizationId, query);
  }

  /**
   * Détail d'un **identifiant officiel** d'une organisation.
   *
   * ⚠️ **Migration** — pas d'équivalent org-scoped. Le seul endpoint de
   *    lecture était `GET .../identifiers` (liste).
   *
   * ⚠️ **Retour complet** — Inclut `value`, `schemeCode`, `schemeLabel`,
   *    `isPrimary`, `verificationStatus`, `verificationSource`,
   *    `verifiedAt`, `verifiedBy`, `createdAt`, `updatedAt`,
   *    `deactivatedAt`. Utile pour l'overlay de détail sans re-fetch de
   *    la liste.
   *
   * ⚠️ **Contrôle d'appartenance** — le service vérifie que
   *    `identifierId` appartient bien à `organizationId`. Sinon 404.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param identifierId   UUID de l'identifiant.
   * @returns              Le DTO complet de l'identifiant.
   *
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `NotFoundException` (404, `identifiers.not_found`) —
   *         identifiant inexistant OU hors org.
   * @throws `BadRequestException` (400) — UUID mal formé.
   */
  @Get(':organizationId/identifiers/:identifierId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Détail d’un identifiant officiel (admin plateforme)',
    description:
      'Retourne un identifiant (NIU, RCCM, CNPS, etc.) avec son état de ' +
      'vérification. Réservé à `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'identifierId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: PlatformIdentifierResponse,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Identifiant introuvable ou hors organisation',
  })
  async findIdentifier(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('identifierId', ParseUUIDPipe) identifierId: string,
  ): Promise<PlatformIdentifierResponse> {
    return this.identifiers.findByIdForPlatform(
      ctx,
      organizationId,
      identifierId,
    );
  }

  /**
   * Liste les memberships actifs, suspendus ou révoqués d'une organisation.
   *
   * @param ctx   Contexte de session plateforme autorisé.
   * @param query Filtres d'organisation, de statut et page.
   * @returns     Une page de memberships avec curseur opaque.
   */
  @Get(':organizationId/memberships')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Lister les memberships d’une organisation',
    description:
      'Lecture seule des appartenances et de leur état. Réservée à ' +
      '`platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: PlatformListOrganizationMembershipsQueryDto })
  @ApiResponse({ status: 200, type: PlatformListMembershipsResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  async listMemberships(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(
      new ZodValidationPipe(PlatformListOrganizationMembershipsQuerySchema),
    )
    query: PlatformListOrganizationMembershipsQuery,
  ): Promise<PlatformListMembershipsResponseDto> {
    return this.memberships.listForPlatform(ctx, organizationId, query);
  }

  /**
   * Détail d'un **membership** (appartenance staff d'un user à une org).
   *
   * ⚠️ **Migration** — pas d'équivalent org-scoped. Le seul endpoint de
   *    lecture était `GET .../memberships` (liste).
   *
   * ⚠️ **Retour complet** — Inclut `userId`, `userDisplayName`,
   *    `userEmail`, `roleId`, `roleCode`, `roleLabel`, `status`,
   *    `createdAt`, `updatedAt`, `revokedAt`. Utile pour l'overlay de
   *    détail sans re-fetch de la liste.
   *
   * ⚠️ **Contrôle d'appartenance** — le service vérifie que
   *    `membershipId` appartient bien à `organizationId`. Sinon 404.
   *
   * ⚠️ **Pas de PATCH/DELETE plateforme** — la mutation (bascule
   *    active/suspendu, révocation) reste org-scoped
   *    (`PATCH /v1/organizations/:id/memberships/:memberId`,
   *    `DELETE /v1/organizations/:id/memberships/:memberId`,
   *    `members.manage`). La plateforme LIT mais n'écrit pas sur les
   *    memberships en V1 (décision — éviter la révocation accidentelle
   *    du dernier `org_owner` par un admin plateforme distrait).
   *
   * @param organizationId UUID de l'organisation cible.
   * @param membershipId   UUID du membership.
   * @returns              Le DTO complet du membership.
   *
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `NotFoundException` (404, `memberships.not_found`) —
   *         membership inexistant OU hors org.
   * @throws `BadRequestException` (400) — UUID mal formé.
   */
  @Get(':organizationId/memberships/:membershipId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Détail d’un membership (admin plateforme)',
    description:
      'Retourne un membership avec l’utilisateur, son rôle et son ' +
      'statut. Réservé à `platform.manage_users`. Lecture seule — les ' +
      'mutations restent org-scoped.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'membershipId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: PlatformMembershipResponse,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Membership introuvable ou hors organisation',
  })
  async findMembership(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
  ): Promise<PlatformMembershipResponse> {
    return this.memberships.findByIdForPlatform(
      ctx,
      organizationId,
      membershipId,
    );
  }

  /**
   * Liste les invitations d'une organisation sans exposer de hash de jeton.
   *
   * @param ctx   Contexte de session plateforme autorisé.
   * @param query Filtres d'organisation, de nature, de statut et page.
   * @returns     Une page d'invitations avec curseur opaque.
   */
  @Get(':organizationId/invitations')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Lister les invitations d’une organisation',
    description:
      'Lecture seule des invitations de cette organisation. Aucun jeton ni hash de ' +
      'jeton n’est renvoyé. Réservée à `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: PlatformListOrganizationInvitationsQueryDto })
  @ApiResponse({ status: 200, type: PlatformListInvitationsResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  async listInvitations(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(
      new ZodValidationPipe(PlatformListOrganizationInvitationsQuerySchema),
    )
    query: PlatformListOrganizationInvitationsQuery,
  ): Promise<PlatformListInvitationsResponseDto> {
    return this.invitations.listForPlatform(ctx, organizationId, query);
  }

  /**
   * Détail d'une **invitation** (staff / customer / supplier).
   *
   * ⚠️ **Existant org-scoped** — `GET /v1/organizations/:id/invitations/:invitationId`
   *    existe déjà (avec `members.read`). Ce nouveau endpoint plateforme
   *    est strictement équivalent MAIS accessible à un admin plateforme
   *    sans appartenance à l'org cible.
   *
   * ⚠️ **Retour SANS hash de jeton** — Le `token_hash` n'est JAMAIS
   *    retourné (ni en création plateforme, ni en lecture). Une
   *    invitation à regénérer doit être révoquée + recréée côté org
   *    admin.
   *
   * ⚠️ **Statut calculé** — `status` ∈ { `pending`, `accepted`,
   *    `revoked`, `expired` } est calculé côté service (basé sur
   *    `acceptedAt`, `revokedAt`, `expiresAt`).
   *
   * @param organizationId UUID de l'organisation cible.
   * @param invitationId   UUID de l'invitation.
   * @returns              Le DTO complet de l'invitation.
   *
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `NotFoundException` (404, `invitations.not_found`) —
   *         invitation inexistante OU hors org.
   * @throws `BadRequestException` (400) — UUID mal formé.
   */
  @Get(':organizationId/invitations/:invitationId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Détail d’une invitation (admin plateforme)',
    description:
      'Retourne une invitation avec son statut calculé (pending, ' +
      'accepted, revoked, expired). Aucun hash de jeton retourné. ' +
      'Réservé à `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: PlatformInvitationResponse,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Invitation introuvable ou hors organisation',
  })
  async findInvitation(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ): Promise<PlatformInvitationResponse> {
    return this.invitations.findByIdForPlatform(
      ctx,
      organizationId,
      invitationId,
    );
  }

  /**
   * Liste les exercices fiscaux ouverts ou clôturés d'une organisation.
   *
   * @param ctx   Contexte de session plateforme autorisé.
   * @param query Filtres d'organisation, de statut et page.
   * @returns     Une page d'exercices avec curseur opaque.
   */
  @Get(':organizationId/fiscal-years')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Lister les exercices fiscaux d’une organisation',
    description:
      'Lecture seule des périodes fiscales de cette organisation. Réservée à ' +
      '`platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: PlatformListOrganizationFiscalYearsQueryDto })
  @ApiResponse({ status: 200, type: PlatformListFiscalYearsResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  async listFiscalYears(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(
      new ZodValidationPipe(PlatformListOrganizationFiscalYearsQuerySchema),
    )
    query: PlatformListOrganizationFiscalYearsQuery,
  ): Promise<PlatformListFiscalYearsResponseDto> {
    return this.fiscalYears.listForPlatform(ctx, organizationId, query);
  }

  /**
   * Détail d'un **exercice fiscal**.
   *
   * ⚠️ **Migration** — pas d'équivalent org-scoped. Le seul endpoint de
   *    lecture était `GET .../fiscal-years` (liste).
   *
   * ⚠️ **Retour complet** — Inclut `from`, `to` (inclusif / exclusif —
   *    daterange PostgreSQL), `status` (`open` | `closed`), `closedAt`,
   *    `closedBy`, `createdAt`. Utile pour le widget "exercice en cours".
   *
   * ⚠️ **Contrôle d'appartenance** — le service vérifie que
   *    `fiscalYearId` appartient bien à `organizationId`. Sinon 404.
   *
   * @param organizationId UUID de l'organisation cible.
   * @param fiscalYearId   UUID de l'exercice.
   * @returns              Le DTO complet de l'exercice.
   *
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `NotFoundException` (404, `fiscal_years.not_found`) —
   *         exercice inexistant OU hors org.
   * @throws `BadRequestException` (400) — UUID mal formé.
   */
  @Get(':organizationId/fiscal-years/:fiscalYearId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Détail d’un exercice fiscal (admin plateforme)',
    description:
      'Retourne un exercice fiscal avec ses bornes [from, to), son ' +
      'statut et ses métadonnées de clôture. Réservé à ' +
      '`platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'fiscalYearId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: PlatformFiscalYearResponse,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Exercice fiscal introuvable ou hors organisation',
  })
  async findFiscalYear(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('fiscalYearId', ParseUUIDPipe) fiscalYearId: string,
  ): Promise<PlatformFiscalYearResponse> {
    return this.fiscalYears.findByIdForPlatform(
      ctx,
      organizationId,
      fiscalYearId,
    );
  }

  /**
   * Charge la fiche complète d'une organisation depuis l'annuaire plateforme.
   *
   * @param ctx            Contexte plateforme dont le rôle est vérifié.
   * @param organizationId UUID de l'organisation affichée.
   * @returns              Le profil organisationnel complet.
   */
  @Get(':organizationId')
  @RequirePermission(
    ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS,
    ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_MARKETPLACE,
  )
  @ApiOperation({
    summary: 'Détail d’une organisation (admin plateforme)',
    description:
      'Retourne la fiche complète d’une organisation depuis l’annuaire ' +
      'plateforme. Réservé aux permissions `platform.manage_users` et ' +
      '`platform.manage_marketplace`.',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation',
  })
  @ApiResponse({
    status: 200,
    type: PlatformOrganizationResponseDto,
    description: 'Profil complet de l’organisation',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permissions plateforme requises absentes',
  })
  @ApiResponse({ status: 404, description: 'Organisation introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ): Promise<PlatformOrganizationResponseDto> {
    return this.svc.findByIdForPlatform(ctx, organizationId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ORGANIZATION GRANTS — accès cross-org (admin plateforme)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des **grants d'accès** d'une organisation cible.
   *
   * ⚠️ **Décision architecturale — centralisation de l'audit des
   *    grants** : les grants (`access_grants`) sont des attributions de
   *    rôles supplémentaires à un membership existant (avec période
   *    comptable et durée de validité). En org-scoped, seuls les admins
   *    org pouvaient les consulter (`members.read`). En plateforme, les
   *    admins plateforme peuvent auditer les grants de N'IMPORTE quelle
   *    organisation pour :
   *      1. **Conformité OHADA** — vérifier que les rôles sensibles
   *         (accountant, preparer) ne sont pas attribués à des
   *         utilisateurs non habilités.
   *      2. **Détection d'escalade** — un grant inhabituel
   *         (`org_owner` à un user récent) est un signal d'alerte.
   *      3. **Support** — diagnostiquer les conflits d'accès signalés
   *         par les org admins.
   *
   * ⚠️ **Ce qui RESTE org-scoped** :
   *    - La **création** d'un grant par un org admin
   *      (`POST /v1/organizations/:id/memberships/:memberId/grants`,
   *      `members.manage`) — conservée pour le self-service.
   *    - La **révocation** d'un grant par un org admin
   *      (`DELETE /v1/organizations/:id/grants/:grantId`,
   *      `members.manage`, via `RevokeAccessUseCase`).
   *    La plateforme ne révoque PAS directement — elle AUDITE et peut
   *    demander à l'org admin de révoquer (ou utiliser les endpoints
   *    plateforme dédiés hors périmètre V1).
   *
   * ⚠️ **Portée cross-org** — un admin plateforme peut lister les
   *    grants de N'IMPORTE QUELLE organisation. `AccessGrantsService.listForPlatform`
   *    filtre déjà par `organizationId` côté SQL. Pas de fuite
   *    inter-org.
   *
   * ⚠️ **Permission requise** : `platform.manage_users` — même logique
   *    que pour les rôles (gestion des accès = gestion des users et de
   *    leurs permissions effectives).
   *
   * ⚠️ **Pagination keyset `(granted_at DESC, id DESC)`** — pas
   *    d'OFFSET, stable sous mutations concurrentes.
   *
   * @param ctx            Contexte plateforme (`organizationId: null`,
   *                       `membershipId: null`, `userId` valide).
   * @param organizationId UUID de l'organisation cible.
   * @param query          Filtres d’adhésion, de rôle, d’état et de membre,
   *                       avec pagination keyset.
   * @returns              Liste paginée `{ items, nextCursor }`.
   *
   * @throws ForbiddenException (403) — aucun rôle plateforme actif.
   * @throws BadRequestException (400) — UUID mal formé (avant controller).
   */
  @Get(':organizationId/grants')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary:
      'Liste paginée des grants d’accès d’une organisation (admin plateforme)',
    description:
      'Retourne les grants (`access_grants`) d’une organisation avec ' +
      'filtres optionnels (`membershipId`, `roleId`, `status`, `memberSearch`) et pagination ' +
      'keyset. Réservé aux rôles plateforme disposant de ' +
      '`platform.manage_users`. Utilisé pour l’audit de conformité OHADA ' +
      'et la détection d’escalade de privilèges.',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation cible',
  })
  @ApiQuery({ type: ListAccessGrantsQueryDto })
  @ApiResponse({ status: 200, type: PlatformListAccessGrantsResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  @ApiResponse({ status: 404, description: 'Organisation introuvable' })
  async listGrants(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(new ZodValidationPipe(ListAccessGrantsQuerySchema))
    query: ListAccessGrantsQuery,
  ): Promise<PlatformListAccessGrantsResponseDto> {
    return this.grants.listForPlatform(ctx, organizationId, query);
  }

  /**
   * Détail d'un **grant d'accès** (attribution de rôle supplémentaire à
   * un membership).
   *
   * ⚠️ **Migration** — pas d'équivalent org-scoped. Le seul endpoint de
   *    lecture était `GET .../grants` (liste).
   *
   * ⚠️ **Retour complet** — Inclut `membershipId`, `userId` (via JOIN),
   *    `roleId`, `roleCode`, `status` (`active` | `revoked`),
   *    `periodFrom`, `periodTo`, `validUntil`, `grantedAt`, `grantedBy`,
   *    `revokedAt`, `revokedBy`. Utile pour l'overlay de détail.
   *
   * ⚠️ **Contrôle d'appartenance** — le service vérifie que `grantId`
   *    appartient bien à `organizationId` (via JOIN
   *    `access_grants → organization_memberships → organizations`). Une
   *    confusion cross-tenant → 404 `grants.not_found`.
   *
   * ⚠️ **Cohérence avec `createGrant`** — Ce détail est créé APRÈS
   *    `POST :organizationId/memberships/:membershipId/grants`. L'overlay
   *    de confirmation peut fetcher ce détail pour afficher l'état
   *    serveur (au lieu de lire le body de la réponse de création, qui
   *    peut différer si un audit hook a muté la row).
   *
   * @param organizationId UUID de l'organisation cible.
   * @param grantId        UUID du grant.
   * @returns              Le DTO complet du grant.
   *
   * @throws `ForbiddenException` (403) — aucun rôle plateforme actif.
   * @throws `NotFoundException` (404, `grants.not_found`) — grant
   *         inexistant OU hors org.
   * @throws `BadRequestException` (400) — UUID mal formé.
   */
  @Get(':organizationId/grants/:grantId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Détail d’un grant d’accès (admin plateforme)',
    description:
      'Retourne un grant d’accès avec son membership, son rôle, sa ' +
      'période et son statut. Réservé à `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'grantId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: PlatformAccessGrantResponse,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Grant introuvable ou hors organisation',
  })
  async findGrant(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('grantId', ParseUUIDPipe) grantId: string,
  ): Promise<PlatformAccessGrantResponse> {
    return this.grants.findByIdForPlatform(ctx, organizationId, grantId);
  }
}
