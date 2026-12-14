/**
 * Rôle : Contrôleur HTTP des tiers (clients et fournisseurs) — sous
 * `/v1/accounting/business-parties`. Le préfixe `v1` est posé par
 * `main.ts`.
 *
 * ⚠️ **Route org-scoped sans `:organizationId` dans le path** — le
 *    contexte org est posé par `SessionGuard` (depuis
 *    `user_sessions.organization_id` + `organization_memberships.id`).
 *    Le client qui veut consulter une autre org doit switcher de
 *    session (login sur le slug correspondant).
 *
 * ⚠️ **Pas de use-case pour ce module** — les tiers sont de la
 *    configuration CRUD pure (saisie admin, import, gestion des
 *    relations commerciales). Pas de workflow multi-tables, pas de
 *    séquence à générer, pas d'audit métier obligatoire. Le contrôleur
 *    appelle le service directement, qui délègue au repo.
 *
 * ⚠️ **`DELETE /:id` = ARCHIVE (soft-delete)** — la route utilise le
 *    verbe HTTP `DELETE` (convention REST pour un retrait), mais
 *    l'action sous-jacente est `archive()` (UPDATE `archived_at`).
 *    Aucune ligne n'est physiquement supprimée. Le hard DELETE reste
 *    réservé aux scripts de cleanup admin (hors API).
 *
 * ⚠️ **Permissions** (seed : `parties.*` ×2) :
 *    - `GET /`, `GET /:id` → `ACCOUNTING_PERMISSIONS.PARTIES_READ`
 *    - `POST /`, `PATCH /:id`, `DELETE /:id`
 *      → `ACCOUNTING_PERMISSIONS.PARTIES_WRITE`
 *    Aucune route `@Public()`.
 *
 * ⚠️ **ORDRE CRITIQUE** : aucune route statique ici (pas de `/me`,
 *    `/search`, etc.) — `:id` est la seule route dynamique. L'ordre de
 *    déclaration est sans impact (mais si une route statique est
 *    ajoutée plus tard, elle devra être déclarée AVANT `:id`).
 *
 * ⚠️ **`POST /` — `signupSource = 'manual'` forcé** — le client ne
 *    peut PAS fournir ce champ (Zod `.strict()`). L'API admin est par
 *    définition une saisie manuelle. Les inscriptions portail passent
 *    par `/v1/auth/*` (login, register, accept-invitation) qui
 *    utilisent `createForUser` en interne.
 *
 * ⚠️ **`PATCH /:id` — verrou optimiste optionnel** — si le body
 *    contient `rowVersion`, la mise à jour est conditionnelle. Un
 *    client qui veut éviter les race conditions fournit la version
 *    qu'il a lue, et reçoit un 409 `business_parties.version_conflict`
 *    si un autre admin a modifié entre-temps.
 *
 * Dépend de :
 *   - `./business-parties.service.ts`
 *   - `./business-parties.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../accounting.permissions.ts` (constantes `ACCOUNTING_PERMISSIONS`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `business_parties` (via service → repo).
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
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
import { ACCOUNTING_PERMISSIONS } from '../accounting.permissions';
import {
  BusinessPartyResponse,
  CreateBusinessPartyRequest,
  CreateBusinessPartySchema,
  ListBusinessPartiesQueryDto,
  ListBusinessPartiesQuerySchema,
  ListBusinessPartiesResponseDto,
  UpdateBusinessPartyRequest,
  UpdateBusinessPartySchema,
  type CreateBusinessPartyDto,
  type ListBusinessPartiesQuery,
  type UpdateBusinessPartyDto,
} from './business-parties.dto';
import { BusinessPartiesService } from './business-parties.service';

/**
 * Contrôleur HTTP des tiers (clients / fournisseurs).
 *
 * Routes :
 *   - GET    /v1/accounting/business-parties            — liste paginée
 *   - GET    /v1/accounting/business-parties/:id        — détail
 *   - POST   /v1/accounting/business-parties            — création (manual)
 *   - PATCH  /v1/accounting/business-parties/:id        — mise à jour partielle
 *   - DELETE /v1/accounting/business-parties/:id        — archive (soft-delete, 204)
 */
@ApiTags('accounting/business-parties')
@ApiCookieAuth('sessionCookie')
@Controller('accounting/business-parties')
export class BusinessPartiesController {
  constructor(private readonly svc: BusinessPartiesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/business-parties — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des tiers de l'organisation courante.
   *
   * Filtres : `isCustomer`, `isSupplier`, `includeArchived` (défaut
   * `false`), `hasUser`, `q` (recherche ILIKE sur `name` via l'index
   * trigram), `countryCode`. Tri : `createdAt DESC, id DESC`. Curseur
   * opaque base64url.
   *
   * @throws UnauthorizedException (401) si pas de session
   * @throws ForbiddenException (403) si `parties.read` absent
   */
  @Get()
  @RequirePermission(ACCOUNTING_PERMISSIONS.PARTIES_READ)
  @ApiOperation({
    summary: 'Liste paginée des tiers (clients / fournisseurs)',
    description:
      'Retourne les tiers de l’organisation courante avec filtres ' +
      '(`isCustomer`, `isSupplier`, `includeArchived`, `hasUser`, `q`, ' +
      '`countryCode`) et pagination keyset. Tri : `createdAt DESC, ' +
      'id DESC`. Les tiers archivés sont exclus par défaut ' +
      '(`includeArchived=false`).',
  })
  @ApiQuery({ type: ListBusinessPartiesQueryDto })
  @ApiResponse({ status: 200, type: ListBusinessPartiesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `parties.read` absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListBusinessPartiesQuerySchema))
    query: ListBusinessPartiesQuery,
  ): Promise<ListBusinessPartiesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/business-parties/:id — détail
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le détail d'un tiers par son UUID.
   *
   * ⚠️ **Inclut les tiers archivés** — la route GET /:id ne filtre
   *    PAS sur `archivedAt`. Un client peut consulter un tiers archivé
   *    (historique, audit).
   *
   * @throws NotFoundException (404) si introuvable ou hors périmètre RLS
   */
  @Get(':id')
  @RequirePermission(ACCOUNTING_PERMISSIONS.PARTIES_READ)
  @ApiOperation({
    summary: 'Détail d’un tiers',
    description:
      'Retourne le tiers identifié par `:id` (tous les champs métier, ' +
      'y compris nullables pour la traçabilité). Inclut les tiers ' +
      'archivés.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: BusinessPartyResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `parties.read` absente',
  })
  @ApiResponse({ status: 404, description: 'Tiers introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BusinessPartyResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/business-parties — création (manual)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau tiers (client et/ou fournisseur) SANS compte.
   *
   * ⚠️ **`signupSource = 'manual'` forcé** — la création via cette
   *    route est toujours une saisie manuelle admin. Le lien compte ↔
   *    tiers (`userId`, `signupSource`, `invitedBy`, `signupAt`) se
   *    fait UNIQUEMENT via les routes `/v1/auth/*` (register,
   *    accept-invitation).
   *
   * ⚠️ **Contraintes Zod** :
   *    - `isCustomer || isSupplier` (au moins un vrai)
   *    - `taxIdentifier` ⇔ `taxIdentifierScheme` (les deux ou aucun)
   *    - `taxIdentifier` UPPERCASE (normalisé `.toUpperCase()`)
   *
   * @throws ConflictException (409) si code pays / schéma
   *         d'identifiant inexistant (23503 mappé par le filtre global)
   */
  @Post()
  @RequirePermission(ACCOUNTING_PERMISSIONS.PARTIES_WRITE)
  @ApiOperation({
    summary: 'Créer un tiers (client / fournisseur)',
    description:
      'Ajoute un tiers `manual` (sans compte lié). Au moins un de ' +
      '`isCustomer` / `isSupplier` doit être vrai. `taxIdentifier` et ' +
      '`taxIdentifierScheme` vont par paire.',
  })
  @ApiBody({ type: CreateBusinessPartyRequest })
  @ApiResponse({ status: 201, type: BusinessPartyResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `parties.write` absente',
  })
  @ApiResponse({
    status: 409,
    description: 'Code pays ou schéma d’identifiant invalide (FK 23503)',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateBusinessPartySchema))
    body: CreateBusinessPartyDto,
  ): Promise<BusinessPartyResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/accounting/business-parties/:id — mise à jour partielle
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel d'un tiers (`name`, `phone`, `email`, `city`,
   * `address`, `logoUrl`, `taxIdentifier`, `taxIdentifierScheme`,
   * `countryCode`, `notes`, `isCustomer`, `isSupplier`, `rowVersion`).
   *
   * ⚠️ **Champs immuables** — `id`, `organizationId`, `userId`,
   *    `signupSource`, `invitedBy`, `signupAt`, `createdAt` sont
   *    exclus du DTO (`.strict()`).
   *
   * ⚠️ **Verrou optimiste optionnel** — si `rowVersion` est fourni, la
   *    mise à jour est conditionnelle (`WHERE row_version = $N`). Un
   *    `rowVersion` périmé retourne 409 `business_parties.version_conflict`.
   *
   * ⚠️ **Body vide accepté** — PATCH idempotent (retourne l'état
   *    courant sans UPDATE).
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ConflictException (409) si `rowVersion` fourni et périmé
   */
  @Patch(':id')
  @RequirePermission(ACCOUNTING_PERMISSIONS.PARTIES_WRITE)
  @ApiOperation({
    summary: 'Mettre à jour un tiers',
    description:
      'Patch partiel. Si `rowVersion` est fourni dans le body, applique ' +
      'un verrou optimiste (WHERE row_version = $N) — 409 si la version ' +
      'a changé entre-temps. Sinon last-write-wins. Body vide accepté ' +
      '(idempotent).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateBusinessPartyRequest })
  @ApiResponse({ status: 200, type: BusinessPartyResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `parties.write` absente',
  })
  @ApiResponse({ status: 404, description: 'Tiers introuvable' })
  @ApiResponse({
    status: 409,
    description:
      'Version périmée (`rowVersion` fourni et ne correspond plus) — ' +
      'ou contrainte DB violée (`has_role` / `identifier_pair`)',
  })
  @ApiResponse({
    status: 422,
    description:
      'Contrainte métier violée après mutation (ex. `isCustomer` et ' +
      '`isSupplier` tous deux `false`)',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateBusinessPartySchema))
    body: UpdateBusinessPartyDto,
  ): Promise<BusinessPartyResponse> {
    return this.svc.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/accounting/business-parties/:id — archive (soft-delete)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Archive un tiers (soft-delete via `archived_at`).
   *
   * ⚠️ **ARCHIVE, pas hard DELETE** — la ligne reste en base
   *    (FK historiques : factures, écritures, avances). Seul
   *    `archived_at` est positionné à `now()`. Le hard DELETE reste
   *    réservé aux scripts de cleanup admin (hors API).
   *
   * ⚠️ **Opération TERMINALE V1** — aucun `unarchive` n'est exposé.
   *    La réactivation nécessite un ticket admin + UPDATE manuel en
   *    base (hors périmètre API).
   *
   * ⚠️ **Idempotence** — un second appel retourne 409
   *    `business_parties.already_archived` (le repo garde le
   *    `archived_at` original via `WHERE archived_at IS NULL`).
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ConflictException (409) si déjà archivé
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(ACCOUNTING_PERMISSIONS.PARTIES_WRITE)
  @ApiOperation({
    summary: 'Archiver un tiers (soft-delete)',
    description:
      'Archive le tiers (`archived_at = now()`). Le tiers reste lisible ' +
      'en base (FK historiques préservées) mais est exclu de `list` par ' +
      'défaut. Opération TERMINALE en V1 (pas d’unarchive).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Tiers archivé' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `parties.write` absente',
  })
  @ApiResponse({ status: 404, description: 'Tiers introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Tiers déjà archivé',
  })
  async archive(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.svc.archive(ctx, id);
  }
}
