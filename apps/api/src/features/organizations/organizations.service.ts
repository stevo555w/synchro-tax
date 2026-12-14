/**
 * Rôle : **Service canonique unique** de la table `organizations` et de
 * ses vues marketplace (`v_public_organizations`, `v_public_catalog_items`).
 * Consolide en un seul fichier l'ensemble des opérations HTTP-facing
 * nécessaires aux **5 zones fonctionnelles** de l'organisation :
 *
 *    1. **Admin org** (`/v1/organizations/:id`, authentifié) — CRUD
 *       profil fiscal + branding (logo, cover, theme, hero login,
 *       slug, contact). Guards : `SessionGuard` + `OrganizationGuard`
 *       + `PermissionsGuard`.
 *    2. **Admin plateforme** (`/v1/organizations`, `platform.manage_users`)
 *       — listing global (toutes les orgs, filtres fiscaux + visibilité
 *       + recherche + pays) + lecture par UUID bypass-RLS.
 *    3. **Publication marketplace** (org admin,
 *       `/v1/organizations/:id/marketplace/publish|unpublish`) —
 *       bascule `isMarketplacePublic` + positionnement / conservation
 *       du `slug`.
 *    4. **Marketplace publique** (`/v1/organizations`,
 *       `@Public()`) — listing des orgs publiées + fiche par slug
 *       (avec catalogue optionnel) + lookup léger (pages login).
 *    5. **Modération plateforme** (`/v1/platform/organizations/:id/
 *       marketplace/*`, `PlatformRoleGuard`) — curation
 *       (`isFeatured`, `sortOrder`) + force-unpublish avec motif
 *       obligatoire.
 *
 * ⚠️ **Consolidation — ce fichier remplace 3 services marketplace
 *    supprimés** :
 *
 *    | Ancien service supprimé | Méthodes absorbées ici |
 *    |---|---|
 *    | `marketplace/organizations/organizations.service.ts` | `listPublic`, `findPublicBySlug`, `findPublicBySlugForLookup` |
 *    | `marketplace/publication/publication.service.ts` | `publishMarketplace`, `unpublishMarketplace` |
 *    | `marketplace/platform/platform-marketplace.service.ts` | `listPlatformMarketplaceOrgs` → fusionné dans `list`, `updateFeature`, `forceUnpublish` |
 *
 *    ⚠️ **`list` UNIFIÉ** — une seule méthode `list(ctx, query)`
 *    sert aux deux endpoints admin + plateforme. Le controller
 *    décide quels filtres exposer (fiscaux : `kind`,
 *    `verificationStatus` ; visibilité : `isPublished`,
 *    `isFeatured`). Le repo honore tout ce qui est fourni sans
 *    préjuger du contexte. Pas de méthode `listPlatformOrgs` séparée
 *    — les filtres modération sont juste des options supplémentaires
 *    du schéma unifié.
 *
 * ⚠️ **Pas de `create`** — la création est orchestrée par
 *    `CreateOrganizationUseCase` (transaction : org + fiscal_year +
 *    vérifications initiales + audit). Exposer `create` ici
 *    dupliquerait cette logique métier et empêcherait la transaction
 *    atomique.
 *
 * ⚠️ **Contextes — deux signatures** :
 *
 *    - `RequestContext` — méthodes org-scoped (`findById`, `update`,
 *      `updateBranding`, `softClose`, `publishMarketplace`,
 *      `unpublishMarketplace`) + méthodes plateforme (`list`,
 *      `updateFeature`, `forceUnpublish`) + ressources utilisateur
 *      pré-création (`uploadOrganizationImage`, `deleteOrganizationImage`).
 *      `organizationId` est posé par `OrganizationGuard` pour les
 *      opérations org-scoped ; les images temporaires sont possédées
 *      par l'utilisateur authentifié.
 *    - `TenantContext` — méthodes publiques / bypass-RLS
 *      (`findByIdSystem`, `findBySlug`, `listPublic`,
 *      `findPublicBySlug`, `findPublicBySlugForLookup`). Pas de
 *      session requise (`@Public()` ou usage interne par use-case
 *      d'invitation).
 *
 * ⚠️ **Guards attendus par controller** (documentaire — le service
 *    fait confiance aux guards) :
 *
 *    | Méthode | Guards |
 *    |---|---|
 *    | `findById`, `update`, `updateBranding`, `softClose` | `SessionGuard` + `OrganizationGuard` + `PermissionsGuard` (`organizations.read` / `organizations.write`) |
 *    | `list` (admin) | `SessionGuard` + `PlatformRoleGuard` (`platform.manage_users`) |
 *    | `list` (plateforme) | `SessionGuard` + `PlatformRoleGuard` (`platform.manage_marketplace`) |
 *    | `findByIdSystem` | Aucun (usage interne — `PreviewInvitationUseCase`) |
 *    | `uploadOrganizationImage`, `deleteOrganizationImage` | `SessionGuard` + vérification du propriétaire dans le service |
 *    | `findBySlug`, `listPublic`, `findPublicBySlug`, `findPublicBySlugForLookup` | `@Public()` (aucun) |
 *    | `publishMarketplace`, `unpublishMarketplace` | `SessionGuard` + `OrganizationGuard` + `PermissionsGuard` (`marketplace.publish`) |
 *    | `updateFeature`, `forceUnpublish` | `SessionGuard` + `PlatformRoleGuard` (`platform.manage_marketplace`) |
 *
 * ⚠️ **Codes d'erreur stables** (RFC 7807-like) :
 *
 *    - `organizations.not_found` (404) — admin (findById, update,
 *      updateBranding, softClose)
 *    - `marketplace.organization_not_found` (404) — public
 *      (findBySlug, findPublicBySlug, findPublicBySlugForLookup) +
 *      publication (publishMarketplace, unpublishMarketplace) +
 *      plateforme (updateFeature, forceUnpublish)
 *    - `organizations.slug_required_for_published` (400) —
 *      `updateBranding({ slug: null })` sur org publiée
 *    - `marketplace.slug_taken` (409) — SQLSTATE 23505 remonte du
 *      repo, mappé par le filtre global
 *    - `platform_required` (500) — bug de câblage (`PlatformRoleGuard`
 *      manquant)
 *
 * ⚠️ **Idempotence** :
 *
 *    - `update`, `updateBranding`, `setMarketplacePublished`,
 *      `updateFeature` → no-op 200 sur valeurs identiques (PostgreSQL
 *      réécrit le tuple, `row_version` bumpé, retourne la row).
 *    - `softClose` → NOT idempotent (2ᵉ appel → 404).
 *    - `publishMarketplace` sur org déjà publiée avec le même slug →
 *      no-op 200.
 *    - `unpublishMarketplace` sur org déjà dépubliée → no-op 200.
 *    - `forceUnpublish` sur org déjà dépubliée → no-op 200, audit
 *      écrit quand même.
 *
 * ⚠️ **Audit trail V1** — `Logger.log` structuré (searchable,
 *    métadonnées attachées) sur toutes les mutations. **V2** :
 *    `AuditService.record(...)` dédié — dette technique documentée
 *    (activé plus tard côté controller ou via un service central).
 *
 * ⚠️ **Rate limiting (dette V2)** — publication / dépublication
 *    impactent le SEO (churn sur `/<slug>.guc.cm`) et le proxy Next.js
 *    (régénération ISR). Un admin qui spamme create/destroy des slugs
 *    crée du churn. V1 : absent, V2 : `@Throttle()` ou table
 *    `admin_action_log` (infra, pas dans le DTO).
 *
 * ⚠️ **Rate limiting (dette V2, plateforme)** — un admin compromis
 *    pourrait force-unpublish toutes les orgs. V2 : throttle par
 *    user + table `admin_action_log`.
 *
 * Dépend de :
 *   - `./organizations.repository.ts` (`OrganizationsRepository`,
 *     `OrganizationsRow`, `PublicOrganizationRow`,
 *     `PublicOrganizationDetailsRow`, `PublicOrganizationLookupRow`,
 *     `PublicCatalogItemForOrgRow`)
 *   - `./organizations.dto.ts` (`OrganizationResponse`,
 *     `ListOrganizationsQuery`, `ListOrganizationsResponseDto`,
 *     `UpdateOrganizationDto`, `UpdateOrganizationBrandingDto`,
 *     `SoftCloseOrganizationDto`, `PublishMarketplaceDto`,
 *     `UnpublishMarketplaceDto`, `MarketplacePublicationStateDto`,
 *     `ListMarketplaceOrganizationsQuery`,
 *     `ListMarketplaceOrganizationsResponseDto`,
 *     `GetMarketplaceOrganizationDetailsQuery`,
 *     `PublicOrganizationDetails`, `PublicOrganizationLookup`,
 *     `PublicCatalogItemSummary`, `UpdateFeatureDto`,
 *     `ForceUnpublishDto`, `PlatformMarketplaceOrganizationDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources touchées : `organizations`, `v_public_organizations`,
 *   `v_public_catalog_items` (via le dépôt) et bucket privé
 *   `guc-documents` (via les primitives génériques de stockage).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (create + enums)
 *   - `0013_cemac_multicountry` (countryCode, baseCurrency)
 *   - `0021_rls_supabase_hardening` (RLS policies)
 *   - `0024_organization_marketplace` (branding, marketplace,
 *     v_public_organizations, v_public_catalog_items, triggers,
 *     row_version)
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { Readable } from 'node:stream';

import type { RequestContext } from '../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../database/tenant-context';
import { StorageService } from '../../supabase/storage.service';
import type {
  ForceUnpublishDto,
  GetMarketplaceOrganizationDetailsQuery,
  ListMarketplaceOrganizationsQuery,
  ListMarketplaceOrganizationsResponseDto,
  ListOrganizationsQuery,
  ListOrganizationsResponseDto,
  MarketplacePublicationStateDto,
  OrganizationResponse,
  PublicCatalogItemSummary,
  PublicOrganizationDetails,
  PublicOrganizationLookup,
  PublicOrganizationSummary,
  PublishMarketplaceDto,
  SoftCloseOrganizationDto,
  UnpublishMarketplaceDto,
  UpdateFeatureDto,
  UpdateOrganizationBrandingDto,
  UpdateOrganizationDto,
} from './organizations.dto';
import {
  OrganizationsRepository,
  type OrganizationsRow,
  type PublicCatalogItemForOrgRow,
  type PublicOrganizationDetailsRow,
  type PublicOrganizationLookupRow,
  type PublicOrganizationRow,
} from './organizations.repository';
import type {
  PlatformListOrganizationOptionsQuery,
  PlatformListOrganizationsResponseDto,
  PlatformListOrganizationOptionsResponseDto,
  PlatformOrganizationResponseDto,
} from './platform.dto';

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

/** Taille maximale d'une image d'organisation, également contrôlée par Multer. */
export const ORGANIZATION_ASSET_MAX_BYTES = 5 * 1024 * 1024;

/** Fichier multipart reçu en mémoire avant son transfert vers Supabase. */
export interface OrganizationImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

/** Métadonnées de l'image téléversée retournées au client. */
export interface OrganizationImageResponse {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  url: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IMAGE_SIGNATURES: ReadonlyArray<{
  mimeType: string;
  matches: (buffer: Buffer) => boolean;
}> = [
  {
    mimeType: 'image/jpeg',
    matches: (buffer) =>
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff,
  },
  {
    mimeType: 'image/png',
    matches: (buffer) =>
      buffer.length >= 8 &&
      buffer
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    mimeType: 'image/webp',
    matches: (buffer) =>
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP',
  },
  {
    mimeType: 'image/jpg',
    matches: (buffer) =>
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff,
  },
];

function safeOriginalName(originalname: string): string {
  const name = basename(originalname.replaceAll('\\', '/'))
    .split('')
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, 255);
  return name || 'image';
}

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  /**
   * @param repo Dépôt SQL canonique unique de `organizations`,
   *             `v_public_organizations` et `v_public_catalog_items`.
   * @param storage Accès générique aux buckets applicatifs ; les clés sont
   *                 construites ici afin que la feature reste propriétaire
   *                 de son périmètre d'accès.
   *
   *             ⚠️ **Aucun collaborateur `AuditService` pour l'instant**
   *             — l'audit trail V1 se fait via `Logger.log` structuré
   *             (searchable). V2 : injection d'un `AuditService` dédié
   *             (voir JSDoc en tête).
   */
  constructor(
    private readonly repo: OrganizationsRepository,
    private readonly storage: StorageService,
  ) {}

  /**
   * Téléverse une image dans le bucket public dédié aux fichiers d'organisation.
   *
   * Le lien retourné est l'URL publique durable de Supabase Storage. Les objets
   * sont isolés sous `users/{userId}/organization-assets/{id}` ; le téléversement
   * a lieu avant la création de l'organisation.
   *
   * @param ctx Contexte de session authentifiée ; l'utilisateur est
   *            propriétaire du fichier avant la création de l'organisation.
   * @param file Fichier multipart en mémoire.
   * @param assetId Identifiant existant pour remplacer une image.
   * @returns Métadonnées légères et URL publique Supabase stable.
   */
  async uploadOrganizationImage(
    ctx: RequestContext,
    file: OrganizationImageFile | undefined,
    assetId?: string,
  ): Promise<OrganizationImageResponse> {
    if (!ctx.userId) {
      throw new UnauthorizedException('Une session valide est requise.');
    }
    const ownerId = ctx.userId.toLowerCase();
    if (
      !UUID_PATTERN.test(ownerId) ||
      !file ||
      !Buffer.isBuffer(file.buffer) ||
      !Number.isFinite(file.size) ||
      file.size <= 0 ||
      file.size !== file.buffer.length ||
      file.size > ORGANIZATION_ASSET_MAX_BYTES
    ) {
      throw new BadRequestException('Choisissez une image de 5 Mo maximum.');
    }

    const detectedType = IMAGE_SIGNATURES.find(({ matches }) =>
      matches(file.buffer),
    )?.mimeType;
    const suppliedType =
      file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype;
    if (!detectedType || detectedType !== suppliedType) {
      throw new BadRequestException(
        'Seules les images PNG, JPEG, JPG et WebP valides sont acceptées.',
      );
    }

    const id = assetId ? this.requireAssetUuid(assetId) : randomUUID();
    const key = StorageService.buildKey(
      'users',
      ownerId,
      'organization-assets',
      id,
    );
    if (
      assetId &&
      !(await this.storage.exists(key, 'guc-organization-assets'))
    ) {
      throw new NotFoundException('Fichier introuvable.');
    }
    await this.storage.upload(key, Readable.from([file.buffer]), {
      bucket: 'guc-organization-assets',
      contentType: detectedType,
      cacheControl: '31536000',
      upsert: Boolean(assetId),
    });

    return {
      id,
      name: safeOriginalName(file.originalname),
      size: file.size,
      mimeType: detectedType,
      url: this.storage.publicUrl(key),
    };
  }

  /**
   * Supprime une image de l'espace utilisateur courant.
   *
   * @param ctx Contexte authentifié ; seul le propriétaire peut supprimer
   *            son image temporaire.
   * @param assetId UUID de l'image à supprimer.
   * @throws NotFoundException si l'objet n'existe pas.
   */
  async deleteOrganizationImage(
    ctx: RequestContext,
    assetId: string,
  ): Promise<void> {
    if (!ctx.userId) {
      throw new UnauthorizedException('Une session valide est requise.');
    }
    const key = StorageService.buildKey(
      'users',
      ctx.userId.toLowerCase(),
      'organization-assets',
      this.requireAssetUuid(assetId),
    );
    if (!(await this.storage.exists(key, 'guc-organization-assets'))) {
      throw new NotFoundException('Fichier introuvable.');
    }
    await this.storage.delete(key, 'guc-organization-assets');
  }

  private requireAssetUuid(value: string): string {
    if (!UUID_PATTERN.test(value)) {
      throw new NotFoundException('Fichier introuvable.');
    }
    return value.toLowerCase();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une organisation par UUID (RLS normale). Utilisé par
   * `GET /v1/organizations/:organizationId` (membre staff avec
   * `organizations.read`).
   *
   * ⚠️ **Inclut les orgs publiées non-membres** — la policy
   *    `organizations_public_read` autorise la lecture des orgs
   *    publiées actives. Un user non-membre d'une org publiée peut
   *    donc `findById`. Pour restreindre aux orgs du user, filtrer
   *    côté controller (vérifier `ctx.organizationIds.includes(id)`).
   *
   * ⚠️ **`requireOrgId` défensif** — si `ctx.organizationId` est
   *    null (bug câblage : `OrganizationGuard` manquant), throw 500.
   *    Cette garde est ORTHOGONALE à la RLS : elle ne filtre rien,
   *    elle détecte les câblages cassés.
   *
   * @param ctx Contexte requête (`userId` + `organizationId` posés
   *            par les guards)
   * @param id  UUID de l'organisation
   * @returns   Le DTO admin complet (40+ champs)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404, `organizations.not_found`) si
   *         introuvable ou hors périmètre RLS
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<OrganizationResponse> {
    this.requireOrgId(ctx);
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Retourne une organisation par ID dans le contexte protégé de
   * l'administration plateforme, sans exiger une appartenance à l'organisation.
   *
   * Le contrôleur impose un rôle plateforme ainsi que
   * `platform.manage_users` et `platform.manage_marketplace` avant cet appel.
   *
   * @param ctx Contexte de session de l'administrateur plateforme.
   * @param id UUID de l'organisation.
   * @returns Le profil complet de l'organisation.
   * @throws NotFoundException si l'identifiant ne correspond à aucune organisation.
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    id: string,
  ): Promise<PlatformOrganizationResponseDto> {
    const row = await this.repo.findByIdForPlatform(ctx, id);
    if (!row) throw this.notFound();
    return this.toPlatformResponse(row);
  }

  /**
   * Retourne une organisation par UUID **en contournant la RLS** — pool
   * admin, `row_security = off`. Utilisé par les use-cases publics
   * (`PreviewInvitationUseCase`, `AcceptInvitationUseCase`) pour lire
   * l'org émettrice même non publiée.
   *
   * ⚠️ **Usage INTERNE uniquement** — ne JAMAIS exposer au contrôleur
   *    HTTP. L'appel passe par un use-case orchestré qui valide le
   *    contexte (jeton d'invitation signé, expiration, org cible). La
   *    RLS est la défense en profondeur contre les IDOR — bypasser
   *    sans raison = faille de sécurité.
   *
   * ⚠️ **`TenantContext` (PAS `RequestContext`)** — pas de session
   *    requise. Le use-case construit un `TenantContext` ad-hoc à
   *    partir du jeton décodé (`{ userId: null, organizationIds: [] }`).
   *
   * ⚠️ **Pas de `requireOrgId`** — l'org est passée en argument (cible
   *    de l'invitation), pas récupérée de `ctx.organizationId`.
   *
   * @param ctx Contexte tenant (généralement anonyme)
   * @param id  UUID de l'organisation cible
   * @returns   Le DTO admin complet
   *
   * @throws NotFoundException (404, `organizations.not_found`) si
   *         introuvable
   */
  async findByIdSystem(
    ctx: TenantContext,
    id: string,
  ): Promise<OrganizationResponse> {
    const row = await this.repo.findByIdSystem(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Retourne une organisation par slug (RLS normale). Utilisé par :
   *
   *    - `LoginByOrgUseCase` (login multi-tenant : résolution du slug
   *      pour trouver l'org + son `kind` + `verificationStatus` +
   *      `requireDeclarationReview`).
   *    - `RegisterForOrgUseCase` (register par slug).
   *    - Anciennement `marketplace/organizations/organizations.service.ts`
   *      (`GET /v1/marketplace/organizations/:slug` — maintenant
   *      remplacé par `findPublicBySlug` qui retourne la projection
   *      publique anti-leak).
   *
   * ⚠️ **`closed_at IS NULL` explicite** — bien que la policy
   *    `organizations_org_isolation` ne filtre pas sur `closed_at`,
   *    la policy `organizations_public_read` le fait. Pour un membre
   *    de l'org (isolation), une org fermée serait retournée sans ce
   *    filtre. On l'ajoute explicitement : une org fermée n'est
   *    JAMAIS accessible publiquement (ni par slug, ni par ID).
   *
   * ⚠️ **Projection admin (row complète)** — inclut `kind`,
   *    `verificationStatus`, `taxAuthorityId`, `legalName` brut. Pour
   *    la projection publique (marketplace), voir `findPublicBySlug`.
   *
   * ⚠️ **`TenantContext` (PAS `RequestContext`)** — appelée depuis des
   *    endpoints `@Public()` (login/register) sans session.
   *
   * @param ctx  Contexte tenant (anonyme pour `@Public()`)
   * @param slug Slug URL-safe (format `[a-z0-9-]`, unique parmi les
   *             orgs actives)
   * @returns    Le DTO admin complet
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si le slug n'existe pas ou l'org n'est pas accessible
   */
  async findBySlug(
    ctx: TenantContext,
    slug: string,
  ): Promise<OrganizationResponse> {
    const row = await this.repo.findBySlug(ctx, slug);
    if (!row) throw this.notFoundMarketplace();
    return this.toResponse(row);
  }

  /**
   * Liste paginée des organisations avec **tous les filtres optionnels**
   * (fiscaux + visibilité + recherche + pays). **Méthode UNIFIÉE** —
   * utilisée par les deux endpoints :
   *
   *    - `GET /v1/organizations` (admin plateforme, permission
   *      `platform.manage_users`) — filtres typiques : `kind`,
   *      `verificationStatus`, `countryCode`, `q`, `includeClosed`.
   *    - `GET /v1/platform/organizations` (modération
   *      marketplace, permission `platform.manage_marketplace`) —
   *      filtres typiques : `isPublished`, `isFeatured`,
   *      `countryCode`, `q`, `includeClosed`.
   *
   *    ⚠️ **Le controller décide quels filtres exposer** — le schéma
   *    unifié autorise tout, mais chaque endpoint peut restreindre
   *    via `@ApiQuery` / OpenAPI. Le repo honore tout ce qui est
   *    fourni, sans préjuger du contexte. **Un seul type de query
   *    (`ListOrganizationsQuery`), un seul type de réponse
   *    (`ListOrganizationsResponseDto`)** — pas de duplication.
   *
   * ⚠️ **Aucun `requireOrgId`** — un admin plateforme n'a pas
   *    d'`organizationId` en session (il n'est pas rattaché à une
   *    org business). Le bypass RLS est posé par
   *    `TenantContextRunner` quand `PlatformRoleGuard` détecte un
   *    `platform_admin` actif.
   *
   * ⚠️ **Inclut les orgs fermées si `includeClosed: true`** — par
   *    défaut `false` (exclut les orgs fermées). Un audit passe
   *    `true` pour voir l'historique.
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide
   *    (`{ items: [], nextCursor: null }`).
   *
   * @param ctx   Contexte requête (RLS bypass via `PlatformRoleGuard`)
   * @param query Filtres + pagination (validés par
   *              `ListOrganizationsQuerySchema`)
   * @returns     `{ items, nextCursor }` — `nextCursor` null si
   *              dernière page
   */
  async list(
    ctx: RequestContext,
    query: ListOrganizationsQuery,
  ): Promise<ListOrganizationsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste les organisations avec les références nécessaires à l'annuaire plateforme.
   */
  async listForPlatform(
    ctx: RequestContext,
    query: ListOrganizationsQuery,
  ): Promise<PlatformListOrganizationsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query, true);
    return {
      items: rows.map((row) => this.toPlatformResponse(row)),
      nextCursor,
    };
  }

  /**
   * Charge une page légère d'organisations actives pour les sélecteurs
   * plateforme en réutilisant la recherche et la pagination keyset établies.
   *
   * @param ctx Contexte plateforme autorisé par le contrôleur.
   * @param query Recherche textuelle et pagination keyset.
   * @returns Options minimales sans données de curation ou de profil sensibles.
   */
  async listOptions(
    ctx: RequestContext,
    query: PlatformListOrganizationOptionsQuery,
  ): Promise<PlatformListOrganizationOptionsResponseDto> {
    const result = await this.list(ctx, {
      q: query.q,
      limit: query.limit,
      cursor: query.cursor,
      includeClosed: false,
    });

    return {
      items: result.items.map((organization) => ({
        id: organization.id,
        legalName: organization.legalName,
        tradeName: organization.tradeName,
      })),
      nextCursor: result.nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — ÉCRITURE (profil fiscal + branding + soft-close)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel du **profil fiscal** (PATCH
   * `/v1/organizations/:id`).
   *
   * ⚠️ **Whitelist stricte côté repo** (`PROFILE_COLUMNS`) — seuls
   *    `legalName`, `tradeName`, `sector`, `region`, `city`,
   *    `address`, `fiscalYearStartMonth`, `requireDeclarationReview`,
   *    `taxAuthorityId`, `taxCentreId` sont modifiables. Pas de
   *    `isMarketplacePublic`, `isFeatured`, `sortOrder`, `slug`,
   *    branding, colonnes d'audit.
   *
   * ⚠️ **Body vide `{}` accepté** — retourne la row courante
   *    (idempotence stricte). Pas de UPDATE inutile.
   *
   * ⚠️ **CHECK `organizations_tax_centre_needs_authority`** — si
   *    `taxCentreId` est fourni sans `taxAuthorityId` (ni en DB, ni
   *    dans le DTO), la DB rejette avec `23514` → 422 via le filtre
   *    global. Le service pourrait pré-checker pour un message UX
   *    plus clair (dette V2).
   *
   * @param ctx Contexte requête
   * @param id  UUID de l'organisation
   * @param dto Champs validés par `UpdateOrganizationSchema`
   * @returns   Le DTO admin mis à jour
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404) si introuvable / fermée
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateOrganizationDto,
  ): Promise<OrganizationResponse> {
    this.requireOrgId(ctx);
    const row = await this.repo.update(ctx, id, dto);
    if (!row) throw this.notFound('fermée ou introuvable');
    this.logger.log(
      `[audit] organizations.profile_updated ` +
        `{ org=${id}, by=${ctx.userId}, fields=${Object.keys(dto).join(',') || 'none'} }`,
    );
    return this.toResponse(row);
  }

  /**
   * Patch partiel du **branding** (PATCH `/v1/organizations/:id/branding`)
   * — logo, cover, website, contact, descriptions, thème JSONB, hero
   * de connexion, et **`slug`** (URL publique).
   *
   * ⚠️ **`slug = null` interdit si `isMarketplacePublic = true`** —
   *    CHECK DB `organizations_public_needs_slug`. Le service
   *    pré-check (fetch `findById`) et throw **400
   *    `organizations.slug_required_for_published`** (message UX
   *    explicite) au lieu d'un `23514` cryptique du filtre global.
   *
   * ⚠️ **`slug` conflit** — si le slug est déjà pris par une AUTRE
   *    org active, l'index partiel
   *    `organizations_slug_key UNIQUE (slug) WHERE slug IS NOT NULL
   *    AND closed_at IS NULL` renvoie SQLSTATE `23505` → **409
   *    `marketplace.slug_taken`** via le filtre global. Les orgs
   *    fermées libèrent leur slug.
   *
   * ⚠️ **URLs HTTPS obligatoires** — CHECK DB `~ '^https://'`. Zod
   *    échoue plus tôt avec un message clair.
   *
   * ⚠️ **`contactEmail` normalisé `.toLowerCase()`** — voir Zod
   *    (RFC 5321 stricte + providers modernes case-insensitive →
   *    normaliser évite les doublons apparents).
   *
   * ⚠️ **Body vide `{}` accepté** — retourne la row courante
   *    (idempotence stricte).
   *
   * ⚠️ **`slug` changement casse les liens externes** —
   *    `<ancien-slug>.guc.cm`, `/marketplace/<ancien-slug>`,
   *    `/login/<ancien-slug>`. **Avertir côté UI**. Pas de blocage
   *    API (décision métier, pas technique). Audit logge le
   *    changement.
   *
   * @param ctx Contexte requête
   * @param id  UUID de l'organisation
   * @param dto Champs branding validés par
   *            `UpdateOrganizationBrandingSchema`
   * @returns   Le DTO admin mis à jour
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404) si introuvable / fermée
   * @throws BadRequestException (400, `organizations.slug_required_for_published`)
   *         si `slug: null` sur org publiée
   * @throws ConflictException (409, `marketplace.slug_taken`) si slug
   *         déjà pris (SQLSTATE 23505 filtre global)
   */
  async updateBranding(
    ctx: RequestContext,
    id: string,
    dto: UpdateOrganizationBrandingDto,
  ): Promise<OrganizationResponse> {
    this.requireOrgId(ctx);

    // Fail-fast : retirer le slug d'une org publiée → 400 explicite
    // plutôt qu'un 500 CHECK DB (message UX clair).
    if (dto.slug === null) {
      const existing = await this.repo.findById(ctx, id);
      if (!existing) throw this.notFound();
      if (existing.isMarketplacePublic) {
        throw new BadRequestException({
          type: 'https://guc.cm/errors/bad-request',
          title: 'Slug requis pour organisation publiée',
          status: 400,
          detail:
            'Retirer le slug d’une organisation publiée est interdit. ' +
            'Dépublier d’abord via POST /v1/organizations/:id/marketplace/unpublish.',
          code: 'organizations.slug_required_for_published',
        });
      }
    }

    const row = await this.repo.updateBranding(ctx, id, dto);
    if (!row) throw this.notFound('fermée ou introuvable');
    this.logger.log(
      `[audit] organizations.branding_updated ` +
        `{ org=${id}, by=${ctx.userId}, slugChanged=${dto.slug !== undefined && dto.slug !== null} }`,
    );
    return this.toResponse(row);
  }

  /**
   * Ferme logiquement une organisation (**soft-delete terminal**) —
   * `DELETE /v1/organizations/:id`.
   *
   * ⚠️ **Terminal** — une fois fermée, l'org est définitivement
   *    inaccessible (RLS filtre `closed_at IS NULL`). Aucune
   *    réouverture supportée. Pour changer de nature juridique /
   *    devise : fermer et recréer.
   *
   * ⚠️ **Cascade DB** — la fermeture révoque automatiquement :
   *    - `organization_identifiers` (`active = FALSE`)
   *    - invitations pending (révocation)
   *    Les memberships et grants restent en l'état (traçabilité) mais
   *    deviennent inaccessibles (RLS filtre les orgs fermées).
   *
   * ⚠️ **Pas d'idempotence** — 2ᵉ appel sur org déjà fermée → 404.
   *    Volontaire (fermer une org est une action TERMINALE, ne doit
   *    pas être rejouée silencieusement).
   *
   * ⚠️ **Libération du slug** — l'index partiel
   *    `organizations_slug_key ... WHERE closed_at IS NULL` exclut
   *    les orgs fermées. Le slug d'une org fermée peut être repris
   *    par une nouvelle org active.
   *
   * @param ctx Contexte requête
   * @param id  UUID de l'organisation
   * @param dto Body `{ reason? }` (motif optionnel 3–500 chars)
   * @returns   Le DTO admin de l'org fermée
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         ou `ctx.userId` absent (bug câblage)
   * @throws NotFoundException (404) si introuvable / déjà fermée
   */
  async softClose(
    ctx: RequestContext,
    id: string,
    dto: SoftCloseOrganizationDto,
  ): Promise<OrganizationResponse> {
    this.requireOrgId(ctx);
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'OrganizationsService : userId manquant (SessionGuard ?)',
      );
    }

    const row = await this.repo.softClose(
      ctx,
      id,
      ctx.userId,
      dto.reason ?? null,
    );
    if (!row) throw this.notFound('déjà fermée ou introuvable');

    this.logger.log(
      `[audit] organizations.soft_closed ` +
        `{ org=${id}, by=${ctx.userId}, reason=${JSON.stringify(dto.reason ?? null)} }`,
    );
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLICATION MARKETPLACE (org admin)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Publie l'organisation de la session dans la marketplace avec un
   * slug URL-safe. `POST /v1/organizations/:id/marketplace/publish`.
   *
   * ⚠️ **2 calls repo ordonnés** :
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
   * ⚠️ **Idempotent** — re-publier avec le même slug = no-op 200
   *    (les 2 calls repo retournent la row inchangée). Publier avec
   *    un slug différent = UPDATE (change l'URL publique, casse les
   *    liens externes — avertir UI).
   *
   * ⚠️ **`requireOrgId`** — la publication porte TOUJOURS sur
   *    `ctx.organizationId` (l'org de la session). Jamais sur un UUID
   *    du body. Absence = bug câblage → 500.
   *
   * ⚠️ **`slug` conflit cross-org** — `updateBranding({ slug })` sur
   *    un slug déjà pris par une AUTRE org active → SQLSTATE 23505 →
   *    **409 `marketplace.slug_taken`** via le filtre global. Pas de
   *    pré-check (le repo ne connaît pas les autres orgs, la DB
   *    tranche).
   *
   * ⚠️ **`isFeatured` / `sortOrder` NON modifiables ici** — contrôlés
   *    par la plateforme (`updateFeature`). L'org admin ne peut PAS
   *    s'auto-promouvoir. Le service ne touche JAMAIS ces deux
   *    champs.
   *
   * @param ctx Contexte requête (RLS + `organizationId` requis)
   * @param dto Body `{ slug }` validé par `PublishMarketplaceSchema`
   * @returns   État final de l'org (7 champs — confirmation d'action)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org est introuvable (race)
   * @throws ConflictException (409, `marketplace.slug_taken`) si slug
   *         déjà pris (SQLSTATE 23505 filtre global)
   */
  async publishMarketplace(
    ctx: RequestContext,
    dto: PublishMarketplaceDto,
  ): Promise<MarketplacePublicationStateDto> {
    const organizationId = this.requireOrgId(ctx);

    // 1. Set slug (idempotent — retourne la row même si inchangée).
    //    DOIT précéder l'activation du flag.
    const afterSlug = await this.repo.updateBranding(ctx, organizationId, {
      slug: dto.slug,
    });
    if (!afterSlug) throw this.notFoundMarketplace();

    // 2. Flip flag (idempotent — retourne la row même si inchangée).
    const afterPublish = await this.repo.setMarketplacePublished(
      ctx,
      organizationId,
      { publish: true },
    );
    if (!afterPublish) throw this.notFoundMarketplace();

    // Audit trail V1 (logger structuré). V2 : AuditService.record().
    this.logger.log(
      `[audit] marketplace.organization_published ` +
        `{ org=${organizationId}, by=${ctx.userId}, slug=${afterPublish.slug}, ` +
        `previousSlug=${afterSlug.slug !== dto.slug ? afterSlug.slug : 'same'} }`,
    );

    return this.toPublicationState(afterPublish);
  }

  /**
   * Dépublie l'organisation de la session (retrait de la marketplace
   * publique). `POST /v1/organizations/:id/marketplace/unpublish`.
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
   *    `NOT false OR slug IS NOT NULL = TRUE`. Un org unpublished peut
   *    garder un slug sans violation.
   *
   * ⚠️ **`isFeatured` / `sortOrder` préservés** — la dépublication ne
   *    touche PAS à la curation. Si l'org re-publie, elle retrouve son
   *    état de curation.
   *
   * @param ctx  Contexte requête (RLS + `organizationId` requis)
   * @param _dto Body `{}` (strict — empêche les clients de croire
   *             qu'ils peuvent passer des paramètres)
   * @returns    État final de l'org (`isMarketplacePublic: false`)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org est introuvable (race)
   */
  async unpublishMarketplace(
    ctx: RequestContext,
    _dto: UnpublishMarketplaceDto,
  ): Promise<MarketplacePublicationStateDto> {
    const organizationId = this.requireOrgId(ctx);

    const afterUnpublish = await this.repo.setMarketplacePublished(
      ctx,
      organizationId,
      { publish: false },
    );
    if (!afterUnpublish) throw this.notFoundMarketplace();

    // Audit trail V1 (logger structuré). V2 : AuditService.record().
    this.logger.log(
      `[audit] marketplace.organization_unpublished ` +
        `{ org=${organizationId}, by=${ctx.userId}, previousSlug=${afterUnpublish.slug} }`,
    );

    return this.toPublicationState(afterUnpublish);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MARKETPLACE PUBLIQUE (@Public())
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des organisations **publiées**. Endpoint
   * `GET /v1/organizations` (`@Public()`).
   *
   * ⚠️ **100 % PUBLIC** — `ctx` a `userId: null, organizationIds: []`.
   *    La vue `v_public_organizations` filtre déjà
   *    `is_marketplace_public = TRUE AND closed_at IS NULL` — pas de
   *    WHERE additionnel (défense en profondeur via la vue + policy
   *    `organizations_public_read`).
   *
   * ⚠️ **Projection minimale** — `PublicOrganizationSummary` (10
   *    champs, ~200 octets / org). Les champs `sortOrder` (curseur) et
   *    `organizationId` (implicite) ne sont PAS exposés.
   *
   * ⚠️ **Tri marketplace** — `(is_featured DESC, sort_order ASC, id
   *    ASC)`. Featured d'abord (curation plateforme), puis `sortOrder`
   *    (contrôle admin fin), puis `id` (tie-breaker stable pour
   *    keyset).
   *
   * ⚠️ **Curseur mixed-direction 3-tuple** — voir
   *    `decodeOrganizationCursor` / `encodeOrganizationCursor` dans le
   *    repo. La clause `(is_featured < $f) OR (is_featured = $f AND
   *    (sort_order, id) > ($so, $i))` gère la sémantique DESC/ASC/ASC.
   *
   * ⚠️ **Aucun throw** — page vide valide.
   *
   * @param ctx   Contexte tenant anonyme
   * @param query Filtres + pagination (validés par
   *              `ListMarketplaceOrganizationsQuerySchema`)
   * @returns     `{ items, nextCursor }` — projection
   *              `PublicOrganizationSummary`
   */
  async listPublic(
    ctx: TenantContext,
    query: ListMarketplaceOrganizationsQuery,
  ): Promise<ListMarketplaceOrganizationsResponseDto> {
    const { rows, nextCursor } = await this.repo.listPublic(ctx, query);
    return {
      items: rows.map((r) => this.toPublicSummary(r)),
      nextCursor,
    };
  }

  /**
   * Charge une organisation **publiée** par son slug (fiche publique
   * détaillée). Endpoint `GET /v1/organizations/:slug`
   * (`@Public()`).
   *
   * ⚠️ **Projection publique** — PAS de `kind`, `verificationStatus`,
   *    `taxAuthorityId`, `legalName` brut (pour `kind=individual`).
   *    Ces champs restent côté admin (anti-leak).
   *
   * ⚠️ **`catalogItems` OPTIONNEL** — si
   *    `query.includeCatalogItems = true` (défaut), charge les
   *    articles actifs du catalogue via
   *    `listCatalogItemsForOrg` (2ᵉ requête indépendante, pas de
   *    JOIN — 50 lignes max, coût équivalent, typage plus simple).
   *
   * ⚠️ **Aucune fuite d'existence** — slug inconnu OU org non publiée
   *    OU org fermée → même 404 `marketplace.organization_not_found`.
   *
   * @param ctx   Contexte tenant anonyme
   * @param slug  Slug URL-safe de l'organisation
   * @param query `{ includeCatalogItems, catalogItemLimit }` (validés
   *              par `GetMarketplaceOrganizationDetailsQuerySchema`)
   * @returns     `PublicOrganizationDetails` (fiche complète +
   *              catalogue optionnel)
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si slug inconnu / org non publiée / org fermée
   */
  async findPublicBySlug(
    ctx: TenantContext,
    slug: string,
    query: GetMarketplaceOrganizationDetailsQuery,
  ): Promise<PublicOrganizationDetails> {
    const row = await this.repo.findPublicBySlug(ctx, slug);
    if (!row) throw this.notFoundMarketplace();

    // Charge le catalogue UNIQUEMENT si demandé (défaut `true`).
    // 2ᵉ requête indépendante — pas de JOIN.
    let catalogItems: PublicCatalogItemSummary[] | null = null;
    if (query.includeCatalogItems) {
      const items = await this.repo.listCatalogItemsForOrg(
        ctx,
        row.id,
        query.catalogItemLimit,
      );
      catalogItems = items.map((i) => this.toPublicCatalogItem(i));
    }

    return this.toPublicDetails(row, catalogItems);
  }

  /**
   * Charge le **branding minimal** d'une org publiée (lookup page de
   * connexion). Endpoint
   * `GET /v1/organizations/:slug/lookup` (`@Public()`).
   *
   * ⚠️ **Payload léger** — `PublicOrganizationLookup`. Destiné au SSR
   *    des pages d'authentification pour appliquer le thème et le
   *    contexte d'organisation avant le premier paint.
   *
   * ⚠️ **Données publiques limitées** — pas de description longue ni
   *    de coordonnées de contact. Le nom légal est masqué pour les
   *    personnes physiques.
   *
   * ⚠️ **Aucune fuite d'existence** — même 404 pour slug inconnu /
   *    org non publiée / org fermée.
   *
   * @param ctx  Contexte tenant anonyme
   * @param slug Slug URL-safe de l'organisation
   * @returns    `PublicOrganizationLookup`
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si slug inconnu / org non publiée / org fermée
   */
  async findPublicBySlugForLookup(
    ctx: TenantContext,
    slug: string,
  ): Promise<PublicOrganizationLookup> {
    const row = await this.repo.findPublicBySlugForLookup(ctx, slug);
    if (!row) throw this.notFoundMarketplace();
    return this.toPublicLookup(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MODÉRATION PLATEFORME
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour la **curation** (`isFeatured` et/ou `sortOrder`) d'une
   * organisation. Endpoint
   * `PATCH /v1/platform/organizations/:id/marketplace/feature`.
   *
   * ⚠️ **Scope `PlatformRoleGuard` + `platform.manage_marketplace`** —
   *    un org admin ne peut PAS s'auto-promouvoir. Cette méthode est
   *    appelée UNIQUEMENT depuis le controller plateforme.
   *
   * ⚠️ **`findById` pré-check AVANT `updateFeature`** — capture l'état
   *    "previous" pour l'audit trail, et distingue 404 (introuvable)
   *    de 200 (succès).
   *
   * ⚠️ **No-op idempotent** — `updateFeature` du repo retourne la row
   *    même si les valeurs sont identiques (PostgreSQL réécrit le
   *    tuple). Un 2ᵉ appel avec le même body → 200 sans mutation
   *    réelle (audit écrit quand même).
   *
   * ⚠️ **Fonctionne sur org non publiée / fermée** — les flags sont
   *    stockés et prennent effet à la prochaine publication. Un admin
   *    peut préparer la curation en amont. ⚠️ **Fermée** : le repo
   *    `updateFeature` refuse les orgs fermées (`WHERE closed_at IS
   *    NULL`) → 404. Si l'admin veut featurer une org fermée, la
   *    rouvrir d'abord (pas supporté V1). Comportement volontaire.
   *
   * ⚠️ **Pas de check de cohérence `isFeatured` ↔ `sortOrder`** — les
   *    deux sont indépendants. `{ isFeatured: false, sortOrder: 50 }`
   *    est valide (org non-featured mais ordre 50 dans la liste
   *    générale).
   *
   * ⚠️ **Retourne `PlatformMarketplaceOrganizationDto`** (16 champs
   *    curatés + `displayName` calculé) — payload modération
   *    spécifique, distinct de `OrganizationResponse` (40+ champs).
   *
   * @param ctx Contexte requête (PlatformRoleGuard requis)
   * @param id  UUID de l'organisation cible
   * @param dto Body `{ isFeatured?, sortOrder? }` (au moins un champ,
   *            `.refine()` Zod)
   * @returns   `PlatformMarketplaceOrganizationDto` (état post-mutation)
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org est introuvable / fermée
   */
  async updateFeature(
    ctx: RequestContext,
    id: string,
    dto: UpdateFeatureDto,
  ): Promise<OrganizationResponse> {
    // 1. findById — capture previous + vérification existence.
    const current = await this.repo.findById(ctx, id);
    if (!current) throw this.notFoundMarketplace();

    // 2. updateFeature — méthode repo DÉDIÉE (curation only,
    //    contrairement à `update` qui utilise PROFILE_COLUMNS).
    const updated = await this.repo.updateFeature(ctx, id, dto);
    if (!updated) throw this.notFoundMarketplace();

    // Audit trail V1 (logger structuré). V2 : AuditService.record().
    this.logger.log(
      `[audit] marketplace.organization_featured ` +
        `{ org=${id}, by=${ctx.userId}, ` +
        `previous={ isFeatured=${current.isFeatured}, sortOrder=${current.sortOrder} }, ` +
        `new={ isFeatured=${updated.isFeatured}, sortOrder=${updated.sortOrder} } }`,
    );

    return this.toResponse(updated);
  }

  /**
   * Retire une organisation de la marketplace (avec motif obligatoire
   * pour l'audit). Endpoint
   * `POST /v1/platform/organizations/:id/marketplace/unpublish`.
   *
   * ⚠️ **`findById` pré-check OBLIGATOIRE** — capture `previousSlug`
   *    et `wasPublished` (état AVANT mutation) pour l'audit. Le repo
   *    `setMarketplacePublished` retourne la row APRÈS, mais l'audit
   *    a besoin des deux états (savoir si l'org était publiée avant
   *    ou déjà dépubliée).
   *
   * ⚠️ **IDEMPOTENT** — `setMarketplacePublished({ publish: false })`
   *    sur une org déjà dépubliée → 200 no-op. L'audit est écrit
   *    QUAND MÊME (motif tracé, `wasPublished: false`) — utile pour
   *    détecter les tentatives répétées d'un admin compromis.
   *
   * ⚠️ **Slug NON effacé** — `organizations.slug` reste en base.
   *    L'org peut re-publier avec le même slug (via
   *    `publishMarketplace` par son admin, ou une future réactivation
   *    plateforme). Pour libérer un slug (rare), migration SQL
   *    manuelle (décision V1 — pas d'endpoint API).
   *
   * ⚠️ **`isFeatured` / `sortOrder` préservés** — la dépublication ne
   *    touche PAS à la curation. Si l'org re-publie, elle retrouve son
   *    état de curation.
   *
   * ⚠️ **Retourne `PlatformMarketplaceOrganizationDto`** — payload
   *    modération spécifique (16 champs curatés).
   *
   * @param ctx Contexte requête (PlatformRoleGuard requis)
   * @param id  UUID de l'organisation cible
   * @param dto Body `{ reason }` (3–500 chars, `.refine()` Zod —
   *            motif obligatoire pour conformité)
   * @returns   `PlatformMarketplaceOrganizationDto` (état final,
   *            `isMarketplacePublic: false`)
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org est introuvable
   */
  async forceUnpublish(
    ctx: RequestContext,
    id: string,
    dto: ForceUnpublishDto,
  ): Promise<OrganizationResponse> {
    // 1. findById — capture previous (slug + wasPublished) pour l'audit.
    const current = await this.repo.findById(ctx, id);
    if (!current) throw this.notFoundMarketplace();

    // 2. Flip flag — idempotent (retourne la row même si déjà false).
    const updated = await this.repo.setMarketplacePublished(ctx, id, {
      publish: false,
    });
    if (!updated) throw this.notFoundMarketplace();

    // Audit trail V1 (logger structuré). V2 : AuditService.record().
    // Écrit même en no-op (motif tracé, wasPublished reflète l'état AVANT).
    this.logger.log(
      `[audit] marketplace.organization_force_unpublished ` +
        `{ org=${id}, by=${ctx.userId}, reason=${JSON.stringify(dto.reason)}, ` +
        `previousSlug=${current.slug}, wasPublished=${current.isMarketplacePublic} }`,
    );

    return this.toResponse(updated);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS INTERNES — gardes
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par
   * `OrganizationGuard` avant d'atteindre le service.
   *
   * ⚠️ **ORTHOGONAL à la RLS** — cette garde ne filtre rien, elle
   *    détecte les câblages cassés (route sans `OrganizationGuard`).
   *    Son absence = bug de câblage → **500**.
   *
   * @throws InternalServerErrorException (500) si absent
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'OrganizationsService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
      );
    }
    return ctx.organizationId;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS INTERNES — fabriques d'erreurs
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `NotFoundException` uniforme pour les 404 côté **admin**
   * (`organizations.not_found`).
   *
   * ⚠️ **Distinction** — côté admin, c'est l'org "business" qui
   *    manque (`findById`, `update`, `updateBranding`, `softClose`).
   *    Côté marketplace, c'est l'org "publique" qui manque — code
   *    distinct (`marketplace.organization_not_found`) via
   *    `notFoundMarketplace`. Les deux 404 ont des codes stables
   *    différents pour permettre au client de distinguer.
   */
  private notFound(reason = 'introuvable'): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Organisation introuvable',
      status: 404,
      detail: `Aucune organisation ne correspond à cet identifiant (${reason}).`,
      code: 'organizations.not_found',
    });
  }

  /**
   * `NotFoundException` uniforme pour les 404 côté **marketplace**
   * (`marketplace.organization_not_found`).
   *
   * ⚠️ **Anti-leak** — utilisé pour `findBySlug`, `findPublicBySlug`,
   *    `findPublicBySlugForLookup`, `publishMarketplace`,
   *    `unpublishMarketplace`, `updateFeature`, `forceUnpublish`.
   *    Un slug inconnu OU org non publiée OU org fermée → même 404
   *    (le client ne peut pas deviner l'existence).
   */
  private notFoundMarketplace(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Organisation introuvable',
      status: 404,
      detail:
        'Aucune organisation ne correspond à cet identifiant ' +
        '(ou hors périmètre marketplace).',
      code: 'marketplace.organization_not_found',
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS INTERNES — mappers
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mapper `OrganizationsRow → OrganizationResponse` (admin, 40+ champs).
   *
   * ⚠️ **Mapping exhaustif** — toutes les colonnes de `organizations`
   *    (migrations 0003 + 0013 + 0024). Aucune omission.
   *
   * ⚠️ **Dates converties en ISO strings** — `createdAt`, `updatedAt`,
   *    `verifiedAt`, `closedAt`, `marketplacePublishedAt` (`null`
   *    préservé pour les nullable).
   *
   * ⚠️ **`rowVersion` exposé** — lecture seule pour debugging
   *    concurrent côté frontend (détection d'édition concurrente).
   */
  private toResponse(row: OrganizationsRow): OrganizationResponse {
    return {
      id: row.id,
      kind: row.kind,
      legalName: row.legalName,
      tradeName: row.tradeName,
      sector: row.sector,
      countryCode: row.countryCode,
      region: row.region,
      city: row.city,
      address: row.address,
      baseCurrency: row.baseCurrency,
      verificationStatus: row.verificationStatus,
      verifiedAt: row.verifiedAt?.toISOString() ?? null,
      requireDeclarationReview: row.requireDeclarationReview,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
      closedBy: row.closedBy,
      closedReason: row.closedReason,
      taxAuthorityId: row.taxAuthorityId,
      taxCentreId: row.taxCentreId,
      authorities: row.authorities,
      fiscalYearStartMonth: row.fiscalYearStartMonth,
      accountPlanId: row.accountPlanId,
      rowVersion: row.rowVersion,
      slug: row.slug,
      logoUrl: row.logoUrl,
      coverUrl: row.coverUrl,
      websiteUrl: row.websiteUrl,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      shortDescription: row.shortDescription,
      longDescription: row.longDescription,
      loginHeroText: row.loginHeroText,
      loginBackgroundUrl: row.loginBackgroundUrl,
      theme: row.theme,
      isMarketplacePublic: row.isMarketplacePublic,
      isFeatured: row.isFeatured,
      sortOrder: row.sortOrder,
      marketplacePublishedAt: row.marketplacePublishedAt?.toISOString() ?? null,
    };
  }

  private toPlatformResponse(
    row: OrganizationsRow,
  ): PlatformOrganizationResponseDto {
    return {
      ...this.toResponse(row),
      createdByName: row.createdByName ?? null,
      createdByAvatarUrl: row.createdByAvatarUrl ?? null,
      closedByName: row.closedByName ?? null,
      closedByAvatarUrl: row.closedByAvatarUrl ?? null,
      taxAuthorityName: row.taxAuthorityName ?? null,
      taxAuthorityCode: row.taxAuthorityCode ?? null,
      taxAuthorityLogoUrl: row.taxAuthorityLogoUrl ?? null,
      taxAuthorityWebsiteUrl: row.taxAuthorityWebsiteUrl ?? null,
      taxCentreName: row.taxCentreName ?? null,
      taxCentreCode: row.taxCentreCode ?? null,
      accountPlanName: row.accountPlanName ?? null,
      accountPlanCode: row.accountPlanCode ?? null,
      accountPlanVersion: row.accountPlanVersion ?? null,
    };
  }

  /**
   * Mapper `OrganizationsRow → MarketplacePublicationStateDto` (7
   * champs — confirmation d'action publish/unpublish).
   *
   * ⚠️ **Payload minimal** — pas de `description`, `contactEmail`,
   *    `theme`, `shortDescription`. Le client qui veut la fiche
   *    complète appelle `GET /v1/organizations/:slug`
   *    après publish. Cette réponse sert de **confirmation d'action**
   *    (« Acme Distribution a été publiée »), pas de fiche org.
   *
   * ⚠️ **`displayName` calculé** — `tradeName ?? legalName` (miroir
   *    du `COALESCE` SQL de `v_public_organizations`).
   */
  private toPublicationState(
    row: OrganizationsRow,
  ): MarketplacePublicationStateDto {
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.tradeName ?? row.legalName,
      isMarketplacePublic: row.isMarketplacePublic,
      isFeatured: row.isFeatured,
      sortOrder: row.sortOrder,
      marketplacePublishedAt: row.marketplacePublishedAt?.toISOString() ?? null,
    };
  }

  /**
   * Mapper `PublicOrganizationRow → PublicOrganizationSummary` (10
   * champs — projection liste publique).
   *
   * ⚠️ **Champs EXCLUS** vs row (présents dans la row mais retirés
   *    ici) : `sortOrder` (détail interne de curseur, non exposé).
   *
   * ⚠️ **`displayName` déjà calculé par la vue** — `COALESCE(trade_name,
   *    legal_name)`. Ne JAMAIS exposer `legalName` brut pour
   *    `kind=individual` (PII).
   */
  private toPublicSummary(
    row: PublicOrganizationRow,
  ): PublicOrganizationSummary {
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.displayName,
      logoUrl: row.logoUrl,
      coverUrl: row.coverUrl,
      shortDescription: row.shortDescription,
      countryCode: row.countryCode,
      region: row.region,
      city: row.city,
      isFeatured: row.isFeatured,
    };
  }

  /**
   * Mapper `PublicOrganizationDetailsRow + catalogItems → PublicOrganizationDetails`
   * (fiche publique complète).
   *
   * ⚠️ **`catalogItems` optionnel** — `null` si
   *    `includeCatalogItems=false`, `[]` si l'org n'a aucun article
   *    actif (sémantique "liste vide = aucun élément").
   *
   * ⚠️ **Étend `toPublicSummary`** — ajoute description longue,
   *    contact, thème, hero de connexion, `sortOrder` (⚠️ ici on
   *    L'EXPOSE, contrairement à `toPublicSummary` — utile pour le
   *    client qui veut trier côté client), date de première
   *    publication.
   *
   * ⚠️ **Date `marketplacePublishedAt`** — la row a un `Date` (non
   *    nullable côté vue), converti en ISO string ici. Pas de `null`
   *    possible (la vue filtre `is_marketplace_public = TRUE`).
   */
  private toPublicDetails(
    row: PublicOrganizationDetailsRow,
    catalogItems: PublicCatalogItemSummary[] | null,
  ): PublicOrganizationDetails {
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.displayName,
      logoUrl: row.logoUrl,
      coverUrl: row.coverUrl,
      shortDescription: row.shortDescription,
      countryCode: row.countryCode,
      region: row.region,
      city: row.city,
      isFeatured: row.isFeatured,
      longDescription: row.longDescription,
      websiteUrl: row.websiteUrl,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      theme: row.theme,
      loginHeroText: row.loginHeroText,
      loginBackgroundUrl: row.loginBackgroundUrl,
      sortOrder: row.sortOrder,
      marketplacePublishedAt: row.marketplacePublishedAt.toISOString(),
      catalogItems,
    };
  }

  /**
   * Mapper `PublicOrganizationLookupRow → PublicOrganizationLookup`.
   *
   * ⚠️ **Payload < 1 KB** — destiné au SSR de `/<slug>/login` et
   *    `/<slug>/register` pour appliquer le thème CSS + hero AVANT le
   *    premier paint. TTL cache HTTP recommandé : 60 s.
   */
  private toPublicLookup(
    row: PublicOrganizationLookupRow,
  ): PublicOrganizationLookup {
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.displayName,
      legalName: row.legalName,
      tradeName: row.tradeName,
      sector: row.sector,
      logoUrl: row.logoUrl,
      coverUrl: row.coverUrl,
      city: row.city,
      countryNameFr: row.countryNameFr,
      countryNameEn: row.countryNameEn,
      theme: row.theme,
      loginHeroText: row.loginHeroText,
      loginBackgroundUrl: row.loginBackgroundUrl,
      countryCode: row.countryCode,
    };
  }

  /**
   * Mapper `PublicCatalogItemForOrgRow → PublicCatalogItemSummary`
   * (12 champs — article dans la fiche org publique).
   *
   * ⚠️ **Doublon volontaire** de `PublicCatalogItemSummary` de
   *    `marketplace/catalog-items/catalog-items.dto.ts` (12 champs
   *    strictement identiques). Choix : isolation cross-feature (le
   *    module `organizations` ne dépend PAS du module
   *    `marketplace/catalog-items`). Les deux DTOs DOIVENT rester
   *    alignés (test anti-régression partagé à maintenir).
   *
   * ⚠️ **`unitPrice` déjà en string** — castée `::text` par le repo
   *    (NUMERIC 18,4 préservé sans perte de précision float).
   */
  private toPublicCatalogItem(
    row: PublicCatalogItemForOrgRow,
  ): PublicCatalogItemSummary {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      kind: row.kind,
      unit: row.unit,
      unitPrice: row.unitPrice,
      currency: row.currency,
      primaryImageUrl: row.primaryImageUrl,
      categoryCode: row.categoryCode,
      productTypeCode: row.productTypeCode,
      tags: row.tags,
      isFeatured: row.isFeatured,
    };
  }
}
