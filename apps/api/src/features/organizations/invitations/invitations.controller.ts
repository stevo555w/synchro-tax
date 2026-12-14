/**
 * Rôle : Contrôleurs HTTP des invitations — fichier unique contenant
 * **deux classes** car les préfixes de routes diffèrent radicalement :
 *
 *   - `InvitationsController` (admin) — base
 *     `organizations/:organizationId/invitations` — 5 endpoints
 *     org-scoped protégés par les 3 guards globaux.
 *   - `InvitationsPublicController` (public + authentifié) — base
 *     `invitations` — 2 endpoints cross-org :
 *       • `GET  /:token/preview` → **`@Public()`** (anonyme)
 *       • `POST /:token/accept`  → authentifié `SessionGuard` (pas
 *         `@Public()`, mais `OrganizationGuard`/`PermissionsGuard` no-op
 *         car pas de `:organizationId` dans le path).
 *
 * ⚠️ **Pourquoi deux contrôleurs séparés** : NestJS applique le
 *    `@Controller()` à la classe entière. On ne peut PAS avoir
 *    `/organizations/:organizationId/invitations` (admin) et
 *    `/invitations/:token/*` (public) dans la même classe — les
 *    préfixes sont incompatibles. Deux classes = deux préfixes, mais
 *    **un seul fichier** pour la cohésion feature.
 *
 * ⚠️ **Registre du module** : les deux classes doivent être listées
 *    dans `controllers: [...]` de `OrganizationsModule`. Idem pour
 *    `providers` — les use-cases (`InviteMemberUseCase`,
 *    `PreviewInvitationUseCase`, `AcceptInvitationUseCase`) doivent
 *    être exportés/providés par le module.
 *
 * ⚠️ **`preview` — `@Public()`** : la garde anonyme est essentielle —
 *    le destinataire clique sur le lien d'invitation AVANT d'avoir un
 *    compte. Aucun cookie de session requis. `ctx.userId = null` (état
 *    attendu par `PreviewInvitationUseCase`).
 *
 * ⚠️ **`accept` — PAS `@Public()`** : SessionGuard DOIT s'exécuter pour
 *    poser `ctx.userId` + `ctx.user`. `AcceptInvitationUseCase` compare
 *    l'email/téléphone de l'invité avec ceux du compte authentifié
 *    (anti-fuite : empêche la consommation par un tiers sur un lien
 *    fuité). `OrganizationGuard` et `PermissionsGuard` sont no-op
 *    automatiquement (pas de `:organizationId` dans le path, pas de
 *    `@RequirePermission`).
 *
 * ⚠️ **Admin CRUD** : les 5 endpoints admin sont sous
 *    `organizations/:organizationId/invitations` — org-scoped,
 *    protégés par les 3 guards. Permissions :
 *      • `GET` list/id → `MEMBERS_READ`
 *      • `POST` create → `MEMBERS_MANAGE` (via `InviteMemberUseCase`)
 *      • `PATCH` update → `MEMBERS_MANAGE`
 *      • `DELETE` revoke → `MEMBERS_MANAGE`
 *
 * ⚠️ **Deux collaborateurs admin** :
 *    - `InvitationsService` — `list`, `findById`, `update`, `revoke`
 *      (CRUD)
 *    - `InviteMemberUseCase` — `execute` (POST create — génère jeton
 *      HMAC, anti-doublon, validation rôle, previewUrl)
 *
 *    **Pourquoi `POST create` passe par le use-case et pas par le
 *    service** : la création d'invitation orchestre
 *    - la vérification `org.closedAt IS NULL`
 *    - l'anti-doublon `findPendingByOrgAndContact`
 *    - la validation `role.scopeKind` (rejet platform)
 *    - la génération HMAC + `previewUrl`
 *    Le service `InvitationsService` ne fait QUE le mapping row→DTO
 *    et les règles simples (`assertPending` sur update). Toute la
 *    logique métier est dans le use-case. **Ne jamais** exposer
 *    `svc.create` directement (il n'existe pas — c'est voulu).
 *
 * ⚠️ **`POST /accept` — `@HttpCode(200)`** : transition d'état sur
 *    l'invitation (consommation), pas création REST au sens strict.
 *    La ressource créée (`membership` ou `business_party`) est
 *    retournée via `resourceId` — pas dans le body REST au sens
 *    `Location:` header.
 *
 * ⚠️ **`DELETE /:id` — `@HttpCode(200)`** : révocation = transition
 *    `active → revoked`. Retourne le DTO révoqué (pas 204 — le client
 *    affiche `revokedAt`).
 *
 * ⚠️ **`PATCH /:id` — `assertPending` côté service** : une invitation
 *    déjà acceptée/révoquée/expirée déclenche **409**
 *    (`invitations.already_accepted` | `invitations.revoked` |
 *    `invitations.expired`). Les champs modifiables sont
 *    `periodFrom`, `periodTo`, `expiresInSeconds` — `kind`, contacts,
 *    `roleId` sont **immuables** (pour changer, révoquer + recréer).
 *
 * Dépend de :
 *   - `./invitations.service.ts` (list, findById, update, revoke)
 *   - `../use-cases/invite-member.use-case.ts` (execute)
 *   - `../use-cases/preview-invitation.use-case.ts` (execute)
 *   - `../use-cases/accept-invitation.use-case.ts` (execute)
 *   - `./invitations.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../organizations.permissions.ts` (constantes)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/public.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées (via use-cases/services) :
 *   - `invitations` (SELECT + INSERT + UPDATE)
 *   - `organizations` (SELECT closed_at via InviteMemberUseCase)
 *   - `organization_memberships` (INSERT via AcceptInvitationUseCase staff)
 *   - `access_grants` (INSERT via AcceptInvitationUseCase staff)
 *   - `business_parties` (INSERT via AcceptInvitationUseCase customer/supplier)
 *   - `roles` (SELECT via InviteMemberUseCase.findRoleInOrg)
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { Public } from '../../../common/decorators/public.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ORGANIZATIONS_PERMISSIONS } from '../organizations.permissions';
import { AcceptInvitationUseCase } from '../use-cases/accept-invitation.use-case';
import { InviteMemberUseCase } from '../use-cases/invite-member.use-case';
import { PreviewInvitationUseCase } from '../use-cases/preview-invitation.use-case';
import {
  AcceptInvitationResponseDto,
  CreateInvitationRequest,
  CreateInvitationResponse,
  CreateInvitationsSchema,
  InvitationResponse,
  ListInvitationsQueryDto,
  ListInvitationsQuerySchema,
  ListInvitationsResponseDto,
  PreviewInvitationResponseDto,
  UpdateInvitationRequest,
  UpdateInvitationsSchema,
  type CreateInvitationsDto,
  type ListInvitationsQuery,
  type UpdateInvitationsDto,
} from './invitations.dto';
import { InvitationsService } from './invitations.service';

// ══════════════════════════════════════════════════════════════════════════════
// ADMIN CONTROLLER — org-scoped
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP **admin** des invitations d'une organisation.
 *
 * Toutes les routes sont org-scoped (`:organizationId` dans le path)
 * et protégées par les 3 guards globaux.
 */
@ApiTags('organizations/invitations')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId/invitations')
export class InvitationsController {
  constructor(
    private readonly svc: InvitationsService,
    private readonly inviteMember: InviteMemberUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des invitations de l'organisation courante.
   *
   * Filtres (`ListInvitationsQuerySchema`) :
   *   - `kind` (`staff` | `customer` | `supplier`)
   *   - `status` (`pending` | `accepted` | `revoked` | `expired`) —
   *     statut **calculé** côté SQL depuis
   *     `(accepted_at, revoked_at, expires_at)`
   *   - `cursor` / `limit` (pagination keyset, tri `created_at DESC, id DESC`)
   *
   * @param ctx   Contexte org-scoped posé par `OrganizationGuard`
   * @param query Filtres validés par `ZodValidationPipe`
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws BadRequestException (400) si la query est invalide
   * @throws NotFoundException (404) si l'org est hors périmètre RLS
   */
  @Get()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_READ)
  @ApiOperation({
    summary: 'Liste paginée des invitations',
    description:
      'Retourne les invitations de l’organisation avec filtres ' +
      '(`kind`, `status`) et pagination par curseur. Le `status` est ' +
      'calculé : `pending` (encore actionnable), `accepted`, ' +
      '`revoked`, `expired`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: ListInvitationsQueryDto })
  @ApiResponse({ status: 200, type: ListInvitationsResponseDto })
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
    @Query(new ZodValidationPipe(ListInvitationsQuerySchema))
    query: ListInvitationsQuery,
  ): Promise<ListInvitationsResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:invitationId — détail
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le détail d'une invitation (RLS org-scoped).
   *
   * Le `tokenHash` n'est **jamais** exposé (voir `InvitationResponse`).
   * Le `token` brut n'existe que dans la réponse du `POST /` (création).
   *
   * @throws NotFoundException (404) si l'invitation est introuvable ou
   *         hors périmètre RLS
   */
  @Get(':invitationId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_READ)
  @ApiOperation({
    summary: 'Détail d’une invitation',
    description:
      'Retourne l’invitation identifiée par `:invitationId` (RLS ' +
      'org-scoped). Le hash du jeton et le jeton brut ne sont jamais ' +
      'exposés.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiResponse({ status: 200, type: InvitationResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.read` absente',
  })
  @ApiResponse({ status: 404, description: 'Invitation introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('invitationId') invitationId: string,
  ): Promise<InvitationResponse> {
    return this.svc.findById(ctx, invitationId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (via use-case)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une invitation avec un jeton opaque HMAC-SHA256 (via
   * `InviteMemberUseCase`).
   *
   * ⚠️ **Le jeton brut est retourné EN CLAIR une seule fois** dans
   *    `CreateInvitationResponse.token` — c'est la SEULE occasion de le
   *    transmettre au destinataire (email/SMS/WhatsApp via
   *    `previewUrl`). Après ce retour, aucune API ne permet de le
   *    récupérer (seul le hash HMAC est persisté dans
   *    `invitations.token_hash`).
   *
   * ⚠️ **Anti-doublon** : si une invitation `pending` existe déjà pour
   *    le même contact dans cette organisation → **409**
   *    (`invitations.duplicate_pending`). L'expiration ou la
   *    consommation ne bloque pas la création d'une nouvelle.
   *
   * ⚠️ **Validation rôle (`kind='staff'`)** :
   *    - `roleId` obligatoire + doit être un rôle org-scoped ou système
   *      (rejet platform → 400)
   *    - `roleId=null` interdit pour `kind='customer'|'supplier'`
   *      (CHECK DB `invitations_role_kind`)
   *
   * ⚠️ **Organisation fermée** : refuse (404
   *    `organizations.not_found_or_closed`) — pas d'invitation sur une
   *    org fermée.
   *
   * @throws BadRequestException (400) si kind/roleId incohérents, ou
   *         body invalide
   * @throws NotFoundException (404) si org fermée ou rôle introuvable
   * @throws ConflictException (409) si invitation pending existante
   */
  @Post()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_MANAGE)
  @ApiOperation({
    summary: 'Créer une invitation',
    description:
      'Crée une invitation avec un jeton HMAC-SHA256 opaque. Le jeton ' +
      'brut est retourné EN CLAIR **une seule fois** (dans ' +
      '`response.token` + `response.previewUrl`) — après ce retour, ' +
      'aucune API ne permet de le récupérer. Refuse 409 si une ' +
      'invitation pending existe déjà pour ce contact.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiBody({ type: CreateInvitationRequest })
  @ApiResponse({
    status: 201,
    type: CreateInvitationResponse,
    description: 'Invitation créée — jeton en clair retourné une seule fois',
  })
  @ApiResponse({
    status: 400,
    description: 'kind/roleId incohérents, rôle platform, ou body invalide',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation fermée ou rôle introuvable',
  })
  @ApiResponse({
    status: 409,
    description: 'Invitation pending existante pour ce contact',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateInvitationsSchema))
    body: CreateInvitationsDto,
  ): Promise<CreateInvitationResponse> {
    return this.inviteMember.execute(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:invitationId — mise à jour (période + TTL)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour la période et/ou le TTL d'une invitation encore
   * actionnable.
   *
   * ⚠️ **Champs immuables** : `invitationKind`, `inviteeEmail`,
   *    `inviteePhone`, `roleId`. Pour les changer, **révoquer +
   *    recréer**.
   *
   * ⚠️ **`assertPending`** : une invitation déjà `accepted` / `revoked`
   *    / `expired` déclenche **409** avec un code discriminant
   *    (`invitations.already_accepted` | `invitations.revoked` |
   *    `invitations.expired`).
   *
   * ⚠️ **`expiresInSeconds`** (si fourni) : relatif à `now()` — PAS à
   *    la date de création. Permet de prolonger une invitation sur le
   *    point d'expirer.
   *
   * @throws BadRequestException (400) si le body est invalide
   * @throws NotFoundException (404) si l'invitation est introuvable
   * @throws ConflictException (409) si l'invitation est déjà consommée
   */
  @Patch(':invitationId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_MANAGE)
  @ApiOperation({
    summary: 'Mettre à jour une invitation',
    description:
      'Modifie la période et/ou le TTL d’une invitation encore ' +
      'actionnable. Les champs `kind`, contacts et `roleId` sont ' +
      'immuables — pour les changer, révoquer puis recréer. Une ' +
      'invitation consommée (acceptée, révoquée, expirée) déclenche 409.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiBody({ type: UpdateInvitationRequest })
  @ApiResponse({ status: 200, type: InvitationResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({ status: 404, description: 'Invitation introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Invitation déjà acceptée, révoquée ou expirée',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('invitationId') invitationId: string,
    @Body(new ZodValidationPipe(UpdateInvitationsSchema))
    body: UpdateInvitationsDto,
  ): Promise<InvitationResponse> {
    return this.svc.update(ctx, invitationId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:invitationId — révocation
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque une invitation encore actionnable (soft-revoke).
   *
   * Pose `revoked_at = now()` — la ligne reste en base pour l'audit
   * (`invitations` n'est jamais supprimée physiquement).
   *
   * ⚠️ **Idempotent côté repo** : `WHERE revoked_at IS NULL AND
   *    accepted_at IS NULL` filtre déjà les invitations consommées —
   *    une seconde révocation retourne **404**.
   *
   * ⚠️ **`@HttpCode(200)`** : transition d'état, pas suppression REST
   *    (le DTO retourné montre `revokedAt`).
   *
   * @throws NotFoundException (404) si introuvable ou déjà consommée
   */
  @Delete(':invitationId')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_MANAGE)
  @ApiOperation({
    summary: 'Révoquer une invitation',
    description:
      'Révoque une invitation encore actionnable (`accepted_at IS NULL` ' +
      'ET `revoked_at IS NULL`). Idempotent — une seconde révocation ' +
      'retourne 404. Aucune suppression physique (audit trail).',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: InvitationResponse,
    description: 'Invitation révoquée (revokedAt non null)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Invitation introuvable ou déjà consommée',
  })
  async revoke(
    @CurrentContext() ctx: RequestContext,
    @Param('invitationId') invitationId: string,
  ): Promise<InvitationResponse> {
    return this.svc.revoke(ctx, invitationId);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// PUBLIC CONTROLLER — cross-org
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP **public** des invitations — cross-org.
 *
 * Deux endpoints qui n'exigent PAS d'appartenance à l'organisation
 * (l'invitation EST la preuve d'autorisation) :
 *   - `GET  /invitations/:token/preview` → `@Public()` (anonyme)
 *   - `POST /invitations/:token/accept`  → authentifié (SessionGuard)
 *
 * ⚠️ **Pas de `:organizationId` dans le path** — pas d'org-scope, donc
 *    `OrganizationGuard` et `PermissionsGuard` sont no-op
 *    automatiquement. Seul `SessionGuard` est pertinent (et seulement
 *    sur `accept`).
 */
@ApiTags('invitations-public')
@Controller('invitations')
export class InvitationsPublicController {
  constructor(
    private readonly previewUseCase: PreviewInvitationUseCase,
    private readonly acceptUseCase: AcceptInvitationUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:token/preview — aperçu anonyme
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne l'aperçu d'une invitation (endpoint **anonyme**).
   *
   * ⚠️ **`@Public()`** — le destinataire clique sur le lien AVANT
   *    d'avoir un compte. Aucun cookie de session requis. SessionGuard,
   *    OrganizationGuard et PermissionsGuard sont tous bypassés.
   *
   * ⚠️ **Bypass RLS via `findByTokenHash`** (pool admin) — le hash HMAC
   *    du jeton EST la preuve d'autorisation. Aucune RLS org-scoped ne
   *    s'applique (pas de session). Les colonnes exposées sont
   *    **uniquement publiques** (nom/logo/slug org + kind + roleCode +
   *    contacts invitee + expiresAt). Aucun `tokenHash`, aucun
   *    `invitedBy`, aucun `acceptedBy` n'est exposé.
   *
   * ⚠️ **Distinction des états** :
   *    - token inconnu → **404** (`invitations.not_found`)
   *    - invitation expirée/acceptée/révoquée → **410**
   *      (`invitations.expired` | `already_accepted` | `revoked`)
   *    - happy path → **200** avec `PreviewInvitationResponseDto`
   *
   * ⚠️ **Ne consomme PAS l'invitation** — l'utilisateur peut
   *    prévisualiser plusieurs fois avant d'accepter.
   *
   * @param ctx   Contexte anonyme (`userId: null`, `organizationIds: []`)
   * @param token Jeton brut (`inv_…`) extrait du path
   * @returns `PreviewInvitationResponseDto`
   *
   * @throws NotFoundException (404) si le token est inconnu ou l'org
   *         émettrice a disparu
   * @throws GoneException (410) si l'invitation est expirée, déjà
   *         acceptée, ou révoquée
   */
  @Get(':token/preview')
  @Public()
  @ApiOperation({
    summary: 'Aperçu d’une invitation (anonyme)',
    description:
      'Retourne les métadonnées publiques de l’invitation (nom/logo ' +
      'org, kind, roleCode, contacts invitee, expiresAt) pour afficher ' +
      'la page d’accueil avant authentification. Ne consomme PAS ' +
      'l’invitation. Distingue token inconnu (404) de invitation ' +
      'expirée/consommée (410).',
  })
  @ApiParam({
    name: 'token',
    description: 'Jeton brut de l’invitation (`inv_…`)',
    example: 'inv_aZ9xK2pL_7mNqR3sT8vW',
  })
  @ApiResponse({
    status: 200,
    type: PreviewInvitationResponseDto,
    description: 'Aperçu retourné',
  })
  @ApiResponse({ status: 404, description: 'Jeton inconnu' })
  @ApiResponse({
    status: 410,
    description: 'Invitation expirée, acceptée ou révoquée',
  })
  async preview(
    @CurrentContext() ctx: RequestContext,
    @Param('token') token: string,
  ): Promise<PreviewInvitationResponseDto> {
    return this.previewUseCase.execute(ctx, token);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /:token/accept — consommation authentifiée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Consomme une invitation (endpoint **authentifié**, PAS `@Public()`).
   *
   * ⚠️ **PAS `@Public()`** — SessionGuard DOIT s'exécuter pour poser
   *    `ctx.userId` + `ctx.user`. Sans cookie → **401**.
   *
   * ⚠️ **Anti-fuite** : `AcceptInvitationUseCase` vérifie que l'email
   *    ou le téléphone du compte authentifié correspond à celui de
   *    l'invitation → **403** (`invitations.contact_mismatch`) sinon.
   *    Empêche qu'un lien fuité (email transféré, capture d'écran,
   *    logs) soit consommé par un tiers authentifié.
   *
   * ⚠️ **Branche par kind** :
   *    - `staff` → crée `organization_membership` + `access_grant`
   *      (avec période de l'invitation)
   *    - `customer` → crée `business_party` (`is_customer=true`)
   *    - `supplier` → crée `business_party` (`is_supplier=true`)
   *
   * ⚠️ **Consommation atomique** : `markAccepted` (bypass RLS) pose
   *    `accepted_at` avec `WHERE accepted_at IS NULL AND revoked_at IS
   *    NULL AND expires_at > now()`. Si déjà consommée entre-temps →
   *    **409** (`invitations.already_accepted`).
   *
   * ⚠️ **Anti-doublon** :
   *    - `staff` → 409 `invitations.already_member` si le user est déjà
   *      membre actif
   *    - `customer`/`supplier` → 409 `invitations.already_party` si le
   *      user est déjà lié à un tiers de cette org
   *
   * ⚠️ **Échec post-consumption** : si la création de ressource échoue
   *    après `markAccepted`, l'invitation est consommée mais aucune
   *    ressource n'existe (dette technique documentée — pas de
   *    transaction partagée entre les repos). Récupérable par un admin
   *    (création manuelle), mais coûteux pour l'utilisateur.
   *
   * ⚠️ **`@HttpCode(200)`** : transition d'état, pas création REST.
   *    La ressource créée est retournée via `resourceId`.
   *
   * @param ctx   Contexte authentifié (`userId` + `user` requis,
   *              `organizationId: null` — route cross-org)
   * @param token Jeton brut (`inv_…`) extrait du path
   * @returns `AcceptInvitationResponseDto` — `{ organizationId,
   *          organizationSlug, kind, resourceId }`
   *
   * @throws UnauthorizedException (401, géré par SessionGuard) si
   *         cookie absent ou expiré
   * @throws NotFoundException (404) si le token est inconnu ou l'org
   *         émettrice a disparu
   * @throws GoneException (410) si l'invitation est expirée ou révoquée
   * @throws ForbiddenException (403) si l'email/téléphone du compte ne
   *         correspond pas à celui de l'invitation
   * @throws ConflictException (409) si déjà acceptée (y compris par
   *         une course concurrente), ou si le user est déjà membre /
   *         déjà party
   */
  @Post(':token/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accepter une invitation',
    description:
      'Consomme l’invitation et crée la ressource correspondante : ' +
      '`membership` + `grant` (kind=staff) ou `business_party` ' +
      '(kind=customer/supplier). Requiert une session authentifiée ' +
      '(SessionGuard) ET que l’email/téléphone du compte corresponde ' +
      'à celui de l’invitation (anti-fuite).',
  })
  @ApiParam({
    name: 'token',
    description: 'Jeton brut de l’invitation (`inv_…`)',
    example: 'inv_aZ9xK2pL_7mNqR3sT8vW',
  })
  @ApiResponse({
    status: 200,
    type: AcceptInvitationResponseDto,
    description: 'Invitation consommée — ressource créée',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée (SessionGuard)',
  })
  @ApiResponse({
    status: 403,
    description: 'Contact mismatch (email/téléphone différent du compte)',
  })
  @ApiResponse({ status: 404, description: 'Jeton inconnu' })
  @ApiResponse({
    status: 409,
    description: 'Déjà acceptée OU compte déjà membre / déjà party',
  })
  @ApiResponse({
    status: 410,
    description: 'Invitation expirée ou révoquée',
  })
  async accept(
    @CurrentContext() ctx: RequestContext,
    @Param('token') token: string,
  ): Promise<AcceptInvitationResponseDto> {
    return this.acceptUseCase.execute(ctx, token);
  }
}
