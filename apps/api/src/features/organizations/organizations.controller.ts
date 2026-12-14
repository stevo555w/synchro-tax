/**
 * Rôle : Contrôleur HTTP d'administration d'une organisation, sous
 * `organizations` (le préfixe global `v1` est posé par `main.ts` →
 * routes effectives `/v1/organizations/...`).
 *
 * ⚠️ **Périmètres d'accès** :
 *
 *    | Verbe  | Route                                                   | Méthode service              | Permission             |
 *    |---|---|---|---|
 *    | `POST`   | `/v1/organizations`                                   | `CreateOrganizationUseCase`  | ∅ (tout user authentifié) |
 *    | `GET`    | `/v1/organizations/:organizationId`                   | `findById`                   | `organization.read`    |
 *    | `PATCH`  | `/v1/organizations/:organizationId`                   | `update`                     | `organization.update`  |
 *    | `PATCH`  | `/v1/organizations/:organizationId/branding`          | `updateBranding`             | `organization.update`  |
 *    | `POST`   | `/v1/organizations/:organizationId/publish`   | `publishMarketplace`     | `marketplace.publish`  |
 *    | `POST`   | `/v1/organizations/:organizationId/unpublish` | `unpublishMarketplace`   | `marketplace.publish`  |
 *    | `DELETE` | `/v1/organizations/:organizationId`                   | `softClose`                  | `organization.update`  |
 *    | `POST`   | `/v1/organizations/assets`                    | `uploadAsset`                | Session + propriétaire |
 *    | `PUT`    | `/v1/organizations/assets/:assetId`            | `replaceAsset`               | Session + propriétaire |
 *    | `DELETE` | `/v1/organizations/assets/:assetId`            | `deleteAsset`                | Session + propriétaire |
 *
 * ⚠️ **Routes org-scoped** — les méthodes avec `:organizationId` sont
 *    protégées par :
 *    - `SessionGuard` (global) — pose `ctx.userId` + `ctx.user`.
 *    - `OrganizationGuard` (global) — résout `:organizationId`, vérifie
 *      l'appartenance active, pose `ctx.organizationId` +
 *      `ctx.organizationIds` + `ctx.membershipId`.
 *    - `PermissionsGuard` (global) — lit `@RequirePermission(...)` et
 *      vérifie que le membre possède la permission via
 *      `v_user_effective_permissions`.
 *
 *    ⚠️ **`create` (`POST /v1/organizations`)** — PAS org-scoped (pas
 *    de `:organizationId` dans le path). Seul `SessionGuard` est actif.
 *    `PermissionsGuard` est **no-op** (`ctx.membershipId = null`). Tout
 *    user authentifié peut créer SA PROPRE organisation (il en devient
 *    `created_by` + owner automatiquement).
 *
 *    **Assets de création** (`POST /assets`, `PUT|DELETE /assets/:assetId`) —
 *    session requise, sans organisation dans le chemin. Les fichiers restent
 *    dans l'espace personnel du déposant jusqu'à ce qu'une organisation soit
 *    créée. Leur propriétaire est vérifié côté service.
 *
 *    **Lecture des images** — URL Supabase directe d'un bucket public dédié ;
 *    le bucket privé des documents n'est jamais exposé.
 *
 * ⚠️ **Permissions distinctes pour publication** — `publishMarketplace`
 *    et `unpublishMarketplace` utilisent `MARKETPLACE_PUBLISH` (dette
 *    V0 corrigée : la publication n'est pas une simple mise à jour de
 *    profil — elle impacte le SEO et le rendu Next.js). Ne PAS les
 *    protéger par `ORGANIZATION_UPDATE` — un `editor` (rôle futur)
 *    pourrait publier sans pouvoir modifier le profil fiscal.
 *
 * ⚠️ **Pas de `list` admin ici** — `GET /v1/organizations` (liste
 *    toutes les orgs) est une route **plateforme** protégée par
 *    `PlatformRoleGuard` — elle vit dans `platform.controller.ts`.
 *    L'exposer ici la rendrait accessible à tout membre staff, ce qui
 *    fuiterait la liste de toutes les orgs de la plateforme.
 *
 * ⚠️ **Pas de `findBySlug` ici** — la résolution par slug est publique
 *    (marketplace) et vit dans `marketplace.controller.ts`. Exposer
 *    `findBySlug` ici la rendrait dépendante d'une session, cassant
 *    l'usage public (login, register, marketplace anonymous).
 *
 * ⚠️ **Pas de `findByIdSystem` ici** — cette méthode est un usage
 *    INTERNE (`PreviewInvitationUseCase`, `AcceptInvitationUseCase`).
 *    Elle NE DOIT PAS être exposée par un controller HTTP (bypass RLS
 *    réservé aux flux à jeton signé).
 *
 * ⚠️ **Pas de `updateFeature` / `forceUnpublish` ici** — ces méthodes
 *    sont **plateforme** (curation éditoriale + retrait forcé), vivent
 *    dans `platform.controller.ts` sous `PlatformRoleGuard`. Un org
 *    admin NE PEUT PAS s'auto-promouvoir dans la marketplace.
 *
 * ⚠️ **Validation body** — chaque `@Body()` est validé par
 *    `ZodValidationPipe(...)` qui rejette les champs inconnus
 *    (`.strict()`) avec 400. Le `RequestContext` est injecté par
 *    `@CurrentContext()` (décorateur custom).
 *
 * ⚠️ **`POST /publish` et `POST /unpublish` retournent 200** (pas 201)
 *    — ces actions sont des bascules d'état (pas de création de
 *    ressource). `@HttpCode(HttpStatus.OK)` explicite. Idempotentes :
 *    re-publier avec le même slug = no-op 200, unpublish sur org déjà
 *    dépubliée = no-op 200.
 *
 * ⚠️ **`softClose` retourne 200** (pas 204) — la réponse inclut le DTO
 *    complet de l'org fermée (avec `closedAt`/`closedBy`/`closedReason`
 *    non null). Le client peut afficher un état final confirmé.
 *
 * ⚠️ **Segment `/marketplace/` sur publish/unpublish** — explicite le
 *    fait que ces actions touchent le **côté marketplace** de l'org
 *    (visibilité publique), pas son profil fiscal ni ses memberships.
 *    Le path désambiguïse sémantiquement.
 *
 * Dépend de :
 *   - `./organizations.service.ts` (findById, update, updateBranding,
 *     publishMarketplace, unpublishMarketplace, softClose)
 *   - `./organizations.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../use-cases/create-organization.use-case.ts`
 *     (`CreateOrganizationUseCase`)
 *   - `../organizations.permissions.ts` (constantes
 *     `@RequirePermission`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `organizations`, `fiscal_years` (via
 *   `CreateOrganizationUseCase` et les services).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0013_cemac_multicountry`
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
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiCookieAuth,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Public } from '../../common/decorators/public.decorator';
import { CurrentContext } from '../../common/decorators/current-context.decorator';
import type { RequestContext } from '../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ORGANIZATIONS_PERMISSIONS } from './organizations.permissions';
import {
  CreateOrganizationRequest,
  CreateOrganizationResponse,
  CreateOrganizationSchema,
  MarketplacePublicationStateDto,
  OrganizationResponse,
  PublishMarketplaceRequest,
  PublishMarketplaceSchema,
  SoftCloseOrganizationRequest,
  SoftCloseOrganizationSchema,
  UnpublishMarketplaceRequest,
  UnpublishMarketplaceSchema,
  UpdateOrganizationBrandingRequest,
  UpdateOrganizationBrandingSchema,
  OrganizationAssetResponseDto,
  UpdateOrganizationRequest,
  UpdateOrganizationSchema,
  ListMarketplaceOrganizationsQueryDto,
  ListMarketplaceOrganizationsQuerySchema,
  ListMarketplaceOrganizationsResponseDto,
  GetMarketplaceOrganizationDetailsQueryDto,
  GetMarketplaceOrganizationDetailsQuerySchema,
  PublicOrganizationDetails,
  PublicOrganizationLookup,
  type CreateOrganizationDto,
  type PublishMarketplaceDto,
  type SoftCloseOrganizationDto,
  type UnpublishMarketplaceDto,
  type UpdateOrganizationBrandingDto,
  type UpdateOrganizationDto,
  type ListMarketplaceOrganizationsQuery,
  type GetMarketplaceOrganizationDetailsQuery,
} from './organizations.dto';
import {
  ORGANIZATION_ASSET_MAX_BYTES,
  OrganizationsService,
  type OrganizationImageFile,
} from './organizations.service';
import { CreateOrganizationUseCase } from './use-cases/create-organization.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP d'administration d'une organisation.
 *
 * ⚠️ **Périmètres d'accès** :
 *    - les routes de profil et de publication sont org-scoped et protégées
 *      par `SessionGuard`, `OrganizationGuard` et `PermissionsGuard` ;
 *    - l'upload d'images de création est user-scoped (`SessionGuard`) car
 *      l'organisation n'existe pas encore ;
 *    - la lecture des images enregistrées est publique, limitée à un
 *      namespace d'UUID et aux formats image autorisés.
 *
 * ⚠️ **`create` n'est PAS org-scoped** — c'est la route racine
 *    `POST /v1/organizations` qui crée la première organisation d'un
 *    utilisateur. Pas de `:organizationId` → `OrganizationGuard` est
 *    no-op → `PermissionsGuard` est no-op → tout user authentifié peut
 *    créer sa propre org (auto-devenir owner).
 */
@ApiTags('organizations')
@ApiCookieAuth('sessionCookie')
@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly svc: OrganizationsService,
    private readonly createOrg: CreateOrganizationUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/organizations — création
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une organisation contribuable (bootstrap du tout premier espace
   * de travail d'un utilisateur).
   *
   * Orchestré par `CreateOrganizationUseCase` (Vague 4) :
   *   1. Vérifie que `ctx.userId` correspond à un utilisateur existant
   *      (`UsersRepository.findById`).
   *   2. INSERT `organizations` avec `created_by = ctx.userId`
   *      (RLS `created_by = app.user_id()`).
   *   3. Optionnellement INSERT `fiscal_years` (exercice courant) —
   *      contrôlé par `createDefaultFiscalYear` (défaut `true`).
   *   4. INSERT `organization_memberships` (owner membership) — permet
   *      à l'utilisateur d'accéder immédiatement aux endpoints
   *      org-scoped (`GET /:id`, `PATCH /:id`, etc.).
   *
   * ⚠️ **Aucune permission requise** — un utilisateur authentifié peut
   *    créer sa propre organisation. `PermissionsGuard` est **no-op**
   *    sur cette route (`ctx.membershipId = null` — pas de
   *    `:organizationId` dans le path). Le seul guard actif est
   *    `SessionGuard` (global) qui pose `ctx.userId`.
   *
   * ⚠️ **`createDefaultFiscalYear`** (défaut `true` via Zod) — crée
   *    l'exercice fiscal de l'année courante `[YYYY-01-01,
   *    (YYYY+1)-01-01)` avec label = `YYYY`. Passer `false` pour un
   *    bootstrap « coquille vide » (migration, setup manuel via l'UI).
   *
   * ⚠️ **Champs immuables après création** : `kind`, `countryCode`,
   *    `baseCurrency`. Toute tentative de modification ultérieure via
   *    `PATCH /:organizationId` sera rejetée par la whitelist
   *    `PROFILE_COLUMNS` du repo (Zod `.strict()` refuse les champs
   *    inconnus → 400 `VALIDATION_ERROR`).
   *
   * ⚠️ **Réponse 201 Created** (défaut POST) avec
   *    `CreateOrganizationResponse` — contient `organization` (row
   *    complète mappée) + `fiscalYear` (null si `createDefaultFiscalYear
   *    = false`).
   *
   * @param ctx  Contexte tenant — `userId` requis (SessionGuard)
   * @param body Champs validés par `ZodValidationPipe`
   * @returns `{ organization, fiscalYear }` — `fiscalYear` peut être `null`
   *
   * @throws UnauthorizedException (401) si `ctx.userId` absent
   *         (SessionGuard manquant — bug de câblage)
   * @throws BadRequestException (400) si le body est invalide
   *         (champ inconnu, `kind` hors enum, `countryCode` invalide,
   *         `baseCurrency` hors ISO 4217, etc.)
   */
  @Post()
  @ApiOperation({
    summary: 'Créer une organisation',
    description:
      'Crée une organisation contribuable et optionnellement un ' +
      'exercice fiscal initial pour l’année courante. Aucune permission ' +
      'requise — tout utilisateur authentifié peut créer sa propre ' +
      'organisation (il en devient propriétaire).',
  })
  @ApiBody({ type: CreateOrganizationRequest })
  @ApiResponse({
    status: 201,
    type: CreateOrganizationResponse,
    description: 'Organisation créée (et exercice fiscal si demandé)',
  })
  @ApiResponse({
    status: 400,
    description: 'Body invalide (champ inconnu ou contrainte violée)',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateOrganizationSchema))
    body: CreateOrganizationDto,
  ): Promise<CreateOrganizationResponse> {
    return this.createOrg.execute(ctx, body);
  }

  /**
   * Téléverse une image dans l'espace utilisateur avant la création d'une
   * organisation. La réponse contient son URL publique Supabase.
   *
   * @param ctx Contexte de session authentifiée ; l'utilisateur devient
   *            propriétaire du fichier.
   * @param file Image multipart PNG, JPEG ou WebP.
   * @returns Identifiant, nom, taille, MIME et URL Supabase stable.
   */
  @Post('assets')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: ORGANIZATION_ASSET_MAX_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary: 'Téléverser une image d’organisation',
    description:
      'Accepte PNG, JPEG et WebP valides (5 Mo maximum). Le fichier est ' +
      'stocké dans le bucket public dédié aux images d’organisation. ' +
      'L’URL retournée est une URL directe de Supabase Storage.',
  })
  @ApiResponse({ status: 201, type: OrganizationAssetResponseDto })
  @ApiResponse({ status: 400, description: 'Image manquante ou invalide.' })
  @ApiResponse({ status: 403, description: 'Permission absente.' })
  @ApiResponse({ status: 413, description: 'Image supérieure à 5 Mo.' })
  async uploadAsset(
    @CurrentContext() ctx: RequestContext,
    @UploadedFile() file: OrganizationImageFile | undefined,
  ): Promise<OrganizationAssetResponseDto> {
    return this.svc.uploadOrganizationImage(ctx, file);
  }

  /**
   * Remplace une image déjà téléversée par le même utilisateur.
   *
   * @param ctx Contexte de session authentifiée.
   * @param assetId Identifiant de l'image existante.
   * @param file Nouvelle image multipart.
   * @returns Les métadonnées et l'URL Supabase stable de l'image remplacée.
   */
  @Put('assets/:assetId')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: ORGANIZATION_ASSET_MAX_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({ summary: 'Remplacer une image d’organisation' })
  @ApiResponse({ status: 200, type: OrganizationAssetResponseDto })
  @ApiResponse({ status: 404, description: 'Image introuvable.' })
  @ApiResponse({ status: 413, description: 'Image supérieure à 5 Mo.' })
  async replaceAsset(
    @CurrentContext() ctx: RequestContext,
    @Param('assetId') assetId: string,
    @UploadedFile() file: OrganizationImageFile | undefined,
  ): Promise<OrganizationAssetResponseDto> {
    return this.svc.uploadOrganizationImage(ctx, file, assetId);
  }

  /**
   * Supprime une image de l'espace utilisateur courant.
   *
   * @param ctx Contexte de session authentifiée.
   * @param assetId UUID de l'image à supprimer.
   */
  @Delete('assets/:assetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'assetId', format: 'uuid' })
  @ApiOperation({ summary: 'Supprimer une image d’organisation' })
  @ApiResponse({ status: 204, description: 'Image supprimée.' })
  @ApiResponse({ status: 404, description: 'Image introuvable.' })
  async deleteAsset(
    @CurrentContext() ctx: RequestContext,
    @Param('assetId') assetId: string,
  ): Promise<void> {
    await this.svc.deleteOrganizationImage(ctx, assetId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/organizations/marketplace — listing public @Public()
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des organisations **publiées** (marketplace publique
   * anonyme). Endpoint `@Public()` — aucun guard, aucune session.
   *
   * ⚠️ **Segment `/marketplace` OBLIGATOIRE** — sans lui, `GET
   *    /v1/organizations` entrerait en conflit sémantique avec le
   *    listing admin (qui vit sous `GET /v1/platform/organizations`) et
   *    rendrait ambigu le périmètre (« liste toutes les orgs ? les
   *    publiées ? »). Le segment `/marketplace` explicite : « je liste
   *    les orgs publiées (= les marketplaces actives) ».
   *
   * ⚠️ **`v_public_organizations` filtre déjà** — la vue filtre
   *    `is_marketplace_public = TRUE AND closed_at IS NULL`. Pas de
   *    WHERE additionnel (défense en profondeur via la vue + policy
   *    `organizations_public_read`).
   *
   * ⚠️ **Tri marketplace** — `(is_featured DESC, sort_order ASC, id
   *    ASC)` : featured d'abord (curation plateforme), puis ordre
   *    éditorial, puis `id` (tie-breaker stable).
   *
   * ⚠️ **Curseur 3-tuple mixed-direction** — encodé par
   *    `encodeOrganizationCursor` / décodé par
   *    `decodeOrganizationCursor` dans le repo. Forme :
   *    `(is_featured < $1) OR (is_featured = $1 AND (sort_order, id) >
   *    ($2, $3))`.
   *
   * ⚠️ **Aucun throw** — page vide = résultat valide
   *    (`{ items: [], nextCursor: null }`).
   *
   * @param ctx   Contexte tenant anonyme (posé par `@Public()` —
   *              `{ userId: null, organizationIds: [] }`)
   * @param query Filtres + pagination (validés par
   *              `ListMarketplaceOrganizationsQuerySchema`)
   * @returns     `{ items, nextCursor }` — projection
   *              `PublicOrganizationSummary` (10 champs)
   */
  @Get('marketplace')
  @Public()
  @ApiOperation({
    summary: 'Liste publique des organisations publiées (marketplace)',
    description:
      'Liste paginée des organisations rendues publiques. Tri marketplace ' +
      '(is_featured DESC, sort_order ASC, id ASC). Aucune authentification ' +
      'requise — lecture via v_public_organizations (filtre déjà ' +
      'is_marketplace_public = TRUE AND closed_at IS NULL).',
  })
  @ApiQuery({ type: ListMarketplaceOrganizationsQueryDto })
  @ApiResponse({
    status: 200,
    type: ListMarketplaceOrganizationsResponseDto,
    description: 'Liste paginée des organisations publiées',
  })
  async listPublic(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListMarketplaceOrganizationsQuerySchema))
    query: ListMarketplaceOrganizationsQuery,
  ): Promise<ListMarketplaceOrganizationsResponseDto> {
    return this.svc.listPublic(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/organizations/marketplace/:slug — fiche publique @Public()
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fiche publique détaillée d'une organisation **publiée** (par slug).
   * Endpoint `@Public()` — aucun guard, aucune session.
   *
   * ⚠️ **Segment `/marketplace/:slug` OBLIGATOIRE** — `GET
   *    /v1/organizations/:slug` entrerait en conflit de route avec
   *    `GET /v1/organizations/:organizationId` (admin). Deux handlers
   *    sur `/:param` = impossible sans `ParseUUIDPipe` pour
   *    différencier (fragile). Le segment `/marketplace/` résout
   *    proprement.
   *
   * ⚠️ **Projection publique anti-leak** — PAS de `kind`,
   *    `verificationStatus`, `taxAuthorityId`, `legalName` brut (pour
   *    `kind=individual`). Ces champs restent côté admin.
   *
   * ⚠️ **`catalogItems` optionnel** — `includeCatalogItems: true`
   *    (défaut) charge les articles actifs via `listCatalogItemsForOrg`
   *    (2ᵉ requête indépendante, pas de JOIN — 50 lignes max, coût
   *    équivalent).
   *
   * ⚠️ **Aucune fuite d'existence** — slug inconnu OU org non publiée
   *    OU org fermée → **même 404 `marketplace.organization_not_found`**.
   *    Le client ne peut pas deviner l'existence.
   *
   * @param ctx   Contexte tenant anonyme
   * @param slug  Slug URL-safe de l'organisation
   * @param query `{ includeCatalogItems, catalogItemLimit }` (validés
   *              par `GetMarketplaceOrganizationDetailsQuerySchema`)
   * @returns     `PublicOrganizationDetails` (fiche + catalogue
   *              optionnel)
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si slug inconnu / org non publiée / org fermée
   */
  @Get('marketplace/:slug')
  @Public()
  @ApiOperation({
    summary: 'Fiche publique d’une organisation publiée (marketplace)',
    description:
      'Retourne la fiche publique d’une organisation (branding, contact, ' +
      'thème, hero de connexion, catalogue optionnel). Aucune donnée ' +
      'fiscale exposée (anti-leak). Aucune authentification requise.',
  })
  @ApiParam({
    name: 'slug',
    description: 'Slug URL-safe de l’organisation',
    example: 'acme-cm',
  })
  @ApiQuery({ type: GetMarketplaceOrganizationDetailsQueryDto })
  @ApiResponse({
    status: 200,
    type: PublicOrganizationDetails,
    description: 'Fiche publique complète',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation introuvable — code `marketplace.organization_not_found`',
  })
  async findPublicBySlug(
    @CurrentContext() ctx: RequestContext,
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(GetMarketplaceOrganizationDetailsQuerySchema))
    query: GetMarketplaceOrganizationDetailsQuery,
  ): Promise<PublicOrganizationDetails> {
    return this.svc.findPublicBySlug(ctx, slug, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/organizations/marketplace/:slug/lookup — lookup @Public()
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Lookup ultra-léger d'une organisation **publiée** pour les pages de
   * connexion personnalisées. Endpoint `@Public()` — aucun guard.
   *
   * ⚠️ **Payload léger** — identité visuelle, nom commercial, secteur
   *    et localisation pour les pages d'authentification.
   *
   * ⚠️ **Anti-leak** — n'expose PAS la description longue, le
   *    catalogue, ni les coordonnées de contact. Un visiteur
   *    non-authentifié ne doit PAS pouvoir énumérer les infos
   *    business d'une org à partir de son slug seul.
   *
   * ⚠️ **Aucune fuite d'existence** — même 404 pour slug inconnu /
   *    org non publiée / org fermée.
   *
   * @param ctx  Contexte tenant anonyme
   * @param slug Slug URL-safe de l'organisation
   * @returns    `PublicOrganizationLookup` (9 champs)
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si slug inconnu / org non publiée / org fermée
   */
  @Get('marketplace/:slug/lookup')
  @Public()
  @ApiOperation({
    summary: 'Lookup ultra-léger d’une organisation publiée',
    description:
      "Retourne le branding et le profil public limité de l'organisation " +
      '(noms, secteur et localisation) pour les pages d’authentification. ' +
      'Le nom légal des personnes physiques est masqué. Aucune authentification requise.',
  })
  @ApiParam({
    name: 'slug',
    description: 'Slug URL-safe de l’organisation',
    example: 'acme-cm',
  })
  @ApiResponse({
    status: 200,
    type: PublicOrganizationLookup,
    description: "Branding et contexte public de l'organisation",
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation introuvable — code `marketplace.organization_not_found`',
  })
  async findPublicBySlugForLookup(
    @CurrentContext() ctx: RequestContext,
    @Param('slug') slug: string,
  ): Promise<PublicOrganizationLookup> {
    return this.svc.findPublicBySlugForLookup(ctx, slug);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/organizations/:organizationId — lecture
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le profil complet d'une organisation.
   *
   * ⚠️ **RLS** — la policy `organizations_org_isolation` filtre par
   *    `id = ANY(app_organization_ids())` — un user ne voit que les
   *    orgs où il est membre. Une org inconnue / hors périmètre → 404
   *    (pas 403, pour ne pas révéler l'existence).
   *
   * ⚠️ **Inclut les orgs publiées non-membres** — la policy
   *    `organizations_public_read` autorise la lecture des orgs
   *    publiées actives. Un user non-membre d'une org publiée peut
   *    donc `findById`. Le filtre `ctx.organizationIds.includes(id)`
   *    n'est PAS appliqué au niveau service (il faudrait ajouter un
   *    check controller si on voulait restreindre strictement aux orgs
   *    du user).
   *
   * @param ctx              Contexte tenant posé par `OrganizationGuard`
   *                         (`userId`, `organizationId`, `membershipId`)
   * @param organizationId   UUID extrait du path
   * @returns Le DTO complet (toutes les colonnes de `organizations`)
   *
   * @throws NotFoundException (404) si l'org est introuvable, fermée,
   *         ou hors du périmètre RLS
   */
  @Get(':organizationId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Détail d’une organisation',
    description:
      'Retourne le profil complet de l’organisation identifiée par ' +
      '`:organizationId` (profil fiscal + branding + marketplace). ' +
      'Un user ne peut lire que les organisations dont il est membre.',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation',
  })
  @ApiResponse({
    status: 200,
    type: OrganizationResponse,
    description: 'Organisation retournée',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.read` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou hors périmètre',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId') organizationId: string,
  ): Promise<OrganizationResponse> {
    return this.svc.findById(ctx, organizationId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/organizations/:organizationId — profil fiscal
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel du profil fiscal (whitelist stricte côté repo).
   *
   * Champs modifiables (`UpdateOrganizationSchema` — `.strict()`) :
   * `legalName`, `tradeName`, `sector`, `region`, `city`, `address`,
   * `fiscalYearStartMonth`, `requireDeclarationReview`,
   * `taxAuthorityId`, `taxCentreId`.
   *
   * ⚠️ **Immuables après création** : `kind`, `countryCode`,
   *    `baseCurrency`. Ces champs sont silencieusement ignorés par le
   *    repo (whitelist `PROFILE_COLUMNS`) — mais le schéma Zod les
   *    rejette en amont (`.strict()`) → 400 si présents dans le body.
   *
   * ⚠️ **Body vide `{}` accepté** — PATCH idempotent (retourne la row
   *    courante sans UPDATE). Pas d'erreur, mais pas de mutation.
   *
   * @param ctx              Contexte tenant posé par `OrganizationGuard`
   * @param organizationId   UUID du path
   * @param body             Champs validés par `ZodValidationPipe`
   * @returns Le DTO mis à jour
   *
   * @throws BadRequestException (400) si le body contient un champ
   *         inconnu ou viole une contrainte Zod
   * @throws NotFoundException (404) si l'org est introuvable ou fermée
   */
  @Patch(':organizationId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Mise à jour partielle du profil fiscal',
    description:
      'Met à jour les champs du profil fiscal modifiables. Les champs ' +
      '`kind`, `countryCode` et `baseCurrency` sont immuables après ' +
      'création et rejetés par le schéma Zod.',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation',
  })
  @ApiBody({ type: UpdateOrganizationRequest })
  @ApiResponse({
    status: 200,
    type: OrganizationResponse,
    description: 'Organisation mise à jour',
  })
  @ApiResponse({
    status: 400,
    description: 'Body invalide (champ inconnu ou contrainte violée)',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou fermée',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(UpdateOrganizationSchema))
    body: UpdateOrganizationDto,
  ): Promise<OrganizationResponse> {
    return this.svc.update(ctx, organizationId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/organizations/:organizationId/branding — branding visuel
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel du branding (logo, cover, thème JSONB, hero de
   * connexion, slug).
   *
   * Champs modifiables (`UpdateOrganizationBrandingSchema` — `.strict()`) :
   * `slug`, `logoUrl`, `coverUrl`, `websiteUrl`, `contactEmail`,
   * `contactPhone`, `shortDescription`, `longDescription`,
   * `loginHeroText`, `loginBackgroundUrl`, `theme`.
   *
   * ⚠️ **Fail-fast `slug=null`** : interdite si l'org est publiée
   *    (CHECK DB `organizations_public_needs_slug`). Le service renvoie
   *    **400 `organizations.slug_required_for_published`** plutôt
   *    qu'un 500 CHECK DB cryptique.
   *
   * ⚠️ **Conflit slug** : si le nouveau slug est déjà pris par une
   *    autre org active → SQLSTATE 23505 → **409 Conflict
   *    `marketplace.slug_taken`** via le filtre global.
   *
   * ⚠️ **URLs HTTPS obligatoires** — CHECK DB `~ '^https://'`. Zod
   *    échoue plus tôt avec un message clair.
   *
   * ⚠️ **`contactEmail` normalisé `.toLowerCase()`** — voir Zod
   *    (RFC 5321 stricte + providers modernes case-insensitive).
   *
   * ⚠️ **Body vide `{}` accepté** — PATCH idempotent.
   *
   * ⚠️ **`slug` changement casse les liens externes** —
   *    `<ancien-slug>.guc.cm`, `/marketplace/<ancien-slug>`,
   *    `/login/<ancien-slug>`. **Avertir côté UI**. Pas de blocage
   *    API (décision métier, pas technique). Audit logge le
   *    changement.
   *
   * @param ctx              Contexte tenant posé par `OrganizationGuard`
   * @param organizationId   UUID du path
   * @param body             Champs validés par `ZodValidationPipe`
   * @returns Le DTO admin mis à jour
   *
   * @throws BadRequestException (400) si `slug=null` sur org publiée,
   *         ou body invalide
   * @throws ConflictException (409, `marketplace.slug_taken`) si slug
   *         déjà pris
   * @throws NotFoundException (404) si l'org est introuvable ou fermée
   */
  @Patch(':organizationId/branding')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Mise à jour du branding et de la marketplace',
    description:
      'Met à jour les champs de branding (logo, cover, thème, hero de ' +
      'connexion) et le slug URL-safe. Les images utilisent les URLs ' +
      'publiques Supabase Storage ; le site web doit être HTTPS. Retirer ' +
      'le slug d’une org publiée est interdit (400).',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation',
  })
  @ApiBody({ type: UpdateOrganizationBrandingRequest })
  @ApiResponse({
    status: 200,
    type: OrganizationResponse,
    description: 'Branding mis à jour',
  })
  @ApiResponse({
    status: 400,
    description:
      'Body invalide OU tentative de retirer le slug d’une org publiée',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou fermée',
  })
  @ApiResponse({
    status: 409,
    description: 'Slug déjà utilisé par une autre organisation',
  })
  async updateBranding(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(UpdateOrganizationBrandingSchema))
    body: UpdateOrganizationBrandingDto,
  ): Promise<OrganizationResponse> {
    return this.svc.updateBranding(ctx, organizationId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/organizations/:organizationId/publish
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Publie l'organisation dans la marketplace publique avec un slug
   * URL-safe.
   *
   * ⚠️ **2 calls repo ordonnés** (orchestrés par le service) :
   *      1. `updateBranding({ slug })` — définit le slug. **DOIT
   *         précéder** l'activation du flag (CHECK DB
   *         `organizations_public_needs_slug` exige `slug IS NOT NULL`
   *         quand publiée).
   *      2. `setMarketplacePublished({ publish: true })` — flippe le
   *         flag. Le trigger `organizations_marketplace_publish_guard`
   *         met à jour `marketplace_published_at` via
   *         `COALESCE(marketplace_published_at, now())` — **première
   *         publication conservée** même après unpublish → publish.
   *
   * ⚠️ **Idempotent** — re-publier avec le même slug = no-op 200.
   *    Publier avec un slug différent = UPDATE (change l'URL publique,
   *    casse les liens externes — avertir UI).
   *
   * ⚠️ **Permission `marketplace.publish`** (PAS `organization.update`) —
   *    la publication impacte le SEO et les liens externes. Un rôle
   *    « editor » (futur) pourrait publier sans pouvoir modifier le
   *    profil fiscal.
   *
   * ⚠️ **Slug obligatoire dans le body** — pas d'auto-génération
   *    serveur. Le frontend peut suggérer, mais le client envoie la
   *    valeur finale.
   *
   * ⚠️ **Conflit cross-org** — slug déjà pris par une AUTRE org active
   *    → SQLSTATE 23505 → **409 `marketplace.slug_taken`** via le
   *    filtre global.
   *
   * ⚠️ **`isFeatured` / `sortOrder` NON modifiables ici** — contrôlés
   *    par la plateforme (`updateFeature`). L'org admin ne peut PAS
   *    s'auto-promouvoir.
   *
   * ⚠️ **Réponse 200 OK** (pas 201) — action idempotente qui retourne
   *    l'état final de l'org (7 champs — confirmation d'action).
   *    `@HttpCode(HttpStatus.OK)` explicite.
   *
   * @param ctx              Contexte tenant posé par `OrganizationGuard`
   * @param organizationId   UUID du path
   * @param body             Body `{ slug }` validé par
   *                         `PublishMarketplaceSchema`
   * @returns État final de l'org (`isMarketplacePublic: true`)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org est introuvable (race)
   * @throws ConflictException (409, `marketplace.slug_taken`) si slug
   *         déjà pris
   */
  @Post(':organizationId/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MARKETPLACE_PUBLISH)
  @ApiOperation({
    summary: 'Publie l’organisation dans la marketplace',
    description:
      'Publie l’organisation dans la marketplace publique avec un slug ' +
      'URL-safe. Le slug devient l’identifiant public de l’org ' +
      '(`<slug>.guc.cm`, `/marketplace/<slug>`, `/login/<slug>`). ' +
      'Idempotent — re-publier avec le même slug = no-op. ' +
      'Un slug déjà pris par une autre org active → 409.',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation',
  })
  @ApiBody({ type: PublishMarketplaceRequest })
  @ApiResponse({
    status: 200,
    type: MarketplacePublicationStateDto,
    description: 'Organisation publiée (état final)',
  })
  @ApiResponse({
    status: 400,
    description: 'Body invalide (slug manquant ou mal formé)',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.publish` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation introuvable — code `marketplace.organization_not_found`',
  })
  @ApiResponse({
    status: 409,
    description:
      'Slug déjà utilisé par une autre organisation — code ' +
      '`marketplace.slug_taken`',
  })
  async publishMarketplace(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(PublishMarketplaceSchema))
    body: PublishMarketplaceDto,
  ): Promise<MarketplacePublicationStateDto> {
    return this.svc.publishMarketplace(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/organizations/:organizationId/unpublish
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Dépublie l'organisation de la marketplace publique.
   *
   * ⚠️ **1 call repo** — `setMarketplacePublished({ publish: false })`.
   *    Idempotent : 2ᵉ appel sur org déjà dépubliée = no-op 200.
   *
   * ⚠️ **Slug CONSERVÉ** — `organizations.slug` reste en base. L'org
   *    peut re-publier avec le même slug. Le slug reste **réservé**
   *    (index partiel `slug IS NOT NULL`) — aucune autre org ne peut
   *    le prendre tant que l'org n'est pas fermée.
   *
   * ⚠️ **CHECK `organizations_public_needs_slug` satisfaite** —
   *    `NOT false OR slug IS NOT NULL = TRUE`. Un org unpublished
   *    peut garder un slug sans violation.
   *
   * ⚠️ **`isFeatured` / `sortOrder` préservés** — la dépublication ne
   *    touche PAS à la curation. Si l'org re-publie, elle retrouve son
   *    état de curation.
   *
   * ⚠️ **Permission `marketplace.publish`** (PAS `organization.update`) —
   *    même permission que `publishMarketplace` (une seule permission
   *    pour les deux actions symétriques, décision V1 : l'acte de
   *    publier/dépublier est la même compétence).
   *
   * ⚠️ **Body `{}` strict** — `.strict()` refuse tout body non-vide.
   *    Empêche les clients de croire qu'ils peuvent passer un motif
   *    de retrait (réservé au force-unpublish plateforme).
   *
   * ⚠️ **Réponse 200 OK** (pas 201) — action idempotente qui retourne
   *    l'état final de l'org (`isMarketplacePublic: false`).
   *    `@HttpCode(HttpStatus.OK)` explicite.
   *
   * @param ctx              Contexte tenant posé par `OrganizationGuard`
   * @param organizationId   UUID du path
   * @param body             Body `{}` validé par
   *                         `UnpublishMarketplaceSchema`
   * @returns État final de l'org (`isMarketplacePublic: false`)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org est introuvable (race)
   */
  @Post(':organizationId/unpublish')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MARKETPLACE_PUBLISH)
  @ApiOperation({
    summary: 'Dépublie l’organisation de la marketplace',
    description:
      'Retire l’organisation de la marketplace publique. Le slug est ' +
      'conservé (l’org peut re-publier avec le même slug). La curation ' +
      '(isFeatured, sortOrder) est préservée. Idempotent — no-op 200 ' +
      'sur org déjà dépubliée.',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation',
  })
  @ApiBody({ type: UnpublishMarketplaceRequest, required: false })
  @ApiResponse({
    status: 200,
    type: MarketplacePublicationStateDto,
    description: 'Organisation dépubliée (état final)',
  })
  @ApiResponse({
    status: 400,
    description: 'Body non-vide (doit être `{}`)',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.publish` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation introuvable — code `marketplace.organization_not_found`',
  })
  async unpublishMarketplace(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(UnpublishMarketplaceSchema))
    body: UnpublishMarketplaceDto,
  ): Promise<MarketplacePublicationStateDto> {
    return this.svc.unpublishMarketplace(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/organizations/:organizationId — soft-close
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Ferme logiquement une organisation (soft-close, terminal).
   *
   * Cascade automatique (triggers DB) :
   *   - `organization_identifiers.active = FALSE`
   *   - invitations pending révoquées (`revoked_at = now()`)
   *
   * ⚠️ **Terminal** — pas de réouverture. Une org fermée est invisible
   *    pour tous les utilisateurs (RLS filtre `closed_at IS NULL`).
   *    Pour changer de nature juridique / devise : fermer et recréer.
   *
   * ⚠️ **Pas d'idempotence** — fermer une org déjà fermée → 404 (ne
   *    pas révéler l'état à un attaquant). Volontaire : fermer une org
   *    est une action TERMINALE qui ne doit pas être rejouée
   *    silencieusement.
   *
   * ⚠️ **Libération du slug** — l'index partiel
   *    `organizations_slug_key ... WHERE closed_at IS NULL` exclut
   *    les orgs fermées. Le slug d'une org fermée peut être repris
   *    par une nouvelle org active.
   *
   * ⚠️ **`reason` optionnel** (3–500 chars) — persisté dans
   *    `organizations.closed_reason` et journalisé dans `audit_events`
   *    (best-effort, par le service via Logger structuré).
   *
   * ⚠️ **Réponse 200 OK** (pas 204) — la réponse inclut le DTO complet
   *    de l'org fermée avec `closedAt`/`closedBy`/`closedReason` non
   *    null. Le client peut afficher un état final confirmé.
   *    `@HttpCode(HttpStatus.OK)` explicite.
   *
   * @param ctx              Contexte tenant posé par `OrganizationGuard`
   * @param organizationId   UUID du path
   * @param body             Body `{ reason? }` validé par
   *                         `SoftCloseOrganizationSchema`
   * @returns Le DTO admin de l'org fermée
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         ou `ctx.userId` absent (bug câblage)
   * @throws NotFoundException (404) si l'org est introuvable ou déjà
   *         fermée
   * @throws BadRequestException (400) si le body est invalide
   */
  @Delete(':organizationId')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Fermeture logique (soft-close)',
    description:
      'Ferme définitivement l’organisation. Cascade sur les identifiants ' +
      'et les invitations pending. Aucune réouverture n’est supportée. ' +
      'Le motif (optionnel) est persisté dans `closed_reason` et ' +
      'journalisé dans `audit_events`.',
  })
  @ApiParam({
    name: 'organizationId',
    format: 'uuid',
    description: 'UUID de l’organisation',
  })
  @ApiBody({ type: SoftCloseOrganizationRequest, required: false })
  @ApiResponse({
    status: 200,
    type: OrganizationResponse,
    description: 'Organisation fermée',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou déjà fermée',
  })
  async softClose(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(SoftCloseOrganizationSchema))
    body: SoftCloseOrganizationDto,
  ): Promise<OrganizationResponse> {
    return this.svc.softClose(ctx, organizationId, body);
  }
}
