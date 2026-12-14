/**
 * Rôle : Dépôt SQL **canonique unique** de la table `organizations` et de
 * ses vues marketplace (`v_public_organizations`, `v_public_catalog_items`).
 * Consolide en un seul fichier l'ensemble des accès SQL nécessaires aux
 * **4 zones fonctionnelles** de l'organisation :
 *
 *    1. **Admin org** — CRUD profil fiscal + branding (branding =
 *       logo/cover/theme/hero login/slug/contact). Guards :
 *       `SessionGuard` + `OrganizationGuard` + `PermissionsGuard`.
 *    2. **Publication marketplace** — bascule `isMarketplacePublic` +
 *       positionnement `slug`. Guards : idem admin org + permission
 *       `marketplace.publish`.
 *    3. **Marketplace publique** (`@Public()`) — lecture des
 *       organisations publiées via `v_public_organizations` et de leur
 *       catalogue via `v_public_catalog_items`.
 *    4. **Modération plateforme** — listing global + curation
 *       (`isFeatured`, `sortOrder`) + force-unpublish. Guards :
 *       `PlatformRoleGuard`.
 *
 * ⚠️ **Deux policies RLS distinctes sur `organizations`** (migration
 *    0024) :
 *
 *    - `organizations_org_isolation` → `id = ANY(app_organization_ids())`.
 *      Un user ne voit que les orgs où il est membre actif.
 *    - `organizations_public_read` → `(is_marketplace_public AND
 *      closed_at IS NULL) OR id = ANY(app_organization_ids())`.
 *      Toute org publiée et active est lisible publiquement.
 *
 *    Le repo exploite les deux : les SELECT `findById`, `findBySlug`,
 *    `list` (admin) reposent sur la policy complète ; les SELECT
 *    `listPublic`, `findPublicBySlug`, `findPublicBySlugForLookup`,
 *    `listCatalogItemsForOrg` passent par les vues publiques (qui
 *    filtrent `is_marketplace_public = TRUE AND closed_at IS NULL` au
 *    niveau SQL, doublon volontaire de la policy RLS pour la défense en
 *    profondeur).
 *
 * ⚠️ **`findByIdSystem`** utilise `queryOneAsSystem` (pool admin,
 *    `row_security = off`) pour lire des orgs NON publiées depuis les
 *    endpoints PUBLICS (`invitation preview`, `accept`). Réservé aux
 *    lookups par jeton — JAMAIS pour une lecture liée à la session
 *    utilisateur (la RLS est la défense en profondeur contre les IDOR).
 *
 * ⚠️ **Deux stratégies de curseur — ne PAS les mélanger** :
 *
 *    - **Keyset `(created_at DESC, id DESC)`** — utilisé par `list`
 *      (admin plateforme) et `listPlatformOrgs` (modération). Curseur
 *      standard via `buildCursorClause` / `encodeCursor` (helpers de
 *      `common/pagination/cursor.ts`). 2-tuple homogène DESC/DESC →
 *      peut utiliser la row-value comparison standard
 *      `(created_at, id) < ($1, $2)`.
 *
 *    - **Keyset 3-tuple mixed-direction `(is_featured DESC, sort_order
 *      ASC, id ASC)`** — utilisé par `listPublic` (marketplace
 *      publique). Curseur local via `encodeOrganizationCursor` /
 *      `decodeOrganizationCursor`. Mixed-direction → NE PEUT PAS
 *      utiliser de row-value comparison (réservé aux tri 3× ASC ou 3×
 *      DESC). On génère une clause explicite :
 *      `(is_featured < $f) OR (is_featured = $f AND (sort_order, id)
 *      > ($so, $i))`. En PostgreSQL, `boolean < boolean` (`false <
 *      true`) donne naturellement la sémantique "après le curseur en
 *      DESC".
 *
 * ⚠️ **Whitelist stricte pour les UPDATE** — jamais de SET dynamique
 *    depuis un objet arbitraire. Deux whitelists :
 *
 *    - `PROFILE_COLUMNS` — colonnes modifiables via `update`
 *      (profil fiscal : legal_name, trade_name, sector, region, city,
 *      address, fiscal_year_start_month, require_declaration_review,
 *      authority_id and centre_id in `organization_authorities`.
 *    - `BRANDING_COLUMNS` — colonnes modifiables via `updateBranding`
 *      (slug, logo_url, cover_url, website_url, contact_email,
 *      contact_phone, short_description, long_description,
 *      login_hero_text, login_background_url, theme).
 *
 *    Les colonnes **immuables** (`kind`, `country_code`,
 *    `base_currency`, `created_by`) et les colonnes d'**audit**
 *    (`row_version`, `verification_status`, `verified_at`,
 *    `closed_at`, `closed_by`, `closed_reason`) ne sont JAMAIS dans
 *    une whitelist. Pour changer une colonne immuable : fermer l'org
 *    et en recréer une (traçabilité fiscale OHADA).
 *
 * ⚠️ **`updateFeature` — méthode dédiée curation** — séparée de
 *    `update` (profil) et `updateBranding` (branding). Trois méthodes,
 *    trois concerns, trois permissions. La curation (`isFeatured`,
 *    `sortOrder`) est contrôlée exclusivement par la plateforme
 *    (`PlatformRoleGuard` + `platform.manage_marketplace`) — un org
 *    admin ne peut PAS s'auto-promouvoir.
 *
 *    ⚠️ **BUG corrigé dans cette régénération** — la version
 *    précédente du `PlatformMarketplaceService` appelait
 *    `orgsRepo.update(ctx, id, { isFeatured, sortOrder })`, mais
 *    `update` utilise `PROFILE_COLUMNS` (qui ne contient PAS
 *    `isFeatured` ni `sortOrder`) → no-op silencieux (retournait la
 *    row inchangée). **Fix** : nouvelle méthode `updateFeature`
 *    dédiée + le service doit appeler `updateFeature` au lieu de
 *    `update`. Voir le récap final pour le diff exact.
 *
 * ⚠️ **`setMarketplacePublished` — idempotent et curation-safe** —
 *    le type `SetMarketplacePublishedDto` accepte `isFeatured` et
 *    `sortOrder` en `optional` **SANS default**. Un appel avec
 *    `{ publish: true }` ne touche PAS la curation (les branches
 *    `if (dto.isFeatured !== undefined)` / `if (dto.sortOrder !==
 *    undefined)` skippent). Un appel plateforme peut fournir les deux
 *    pour le combo `publish + feature + sortOrder` en un round-trip.
 *
 *    ⚠️ **Dette V0 corrigée** — la version précédente exigeait un
 *    `PublishOrganizationDto` avec `.default(false)` / `.default(0)`
 *    appliqués par Zod → `unpublish` écrasait la curation. Fix :
 *    type interne `SetMarketplacePublishedDto` sans default.
 *
 * ⚠️ **Idempotence globale** — les UPDATE ... RETURNING retournent la
 *    row mise à jour MÊME SI la valeur n'a pas changé (PostgreSQL
 *    n'optimise PAS les UPDATE à valeur identique : le tuple est
 *    réécrit, les triggers BEFORE UPDATE firent, `row_version` est
 *    incrémenté par le trigger dédié). Conséquence : tous les `update*`
 *    retournent `null` UNIQUEMENT quand la row est absente ou fermée,
 *    JAMAIS parce que "la valeur est déjà la bonne". Les services
 *    peuvent donc retourner 200 sur un no-op (idempotence sémantique).
 *
 * ⚠️ **`rowVersion` — incrémenté par le trigger
 *    `organizations_row_version`** — le repo n'utilise PAS de verrou
 *    optimiste (mutations admin rares, sérialisées par
 *    `AuditInterceptor`). Le champ est exposé en lecture pour permettre
 *    au frontend de détecter une édition concurrente et re-fetch.
 *
 * ⚠️ **`SELECT_COLUMNS` explicite — JAMAIS `SELECT *`** — évite
 *    d'exposer accidentellement une future colonne sensible (ex. un
 *    `api_key` ajouté demain). Les vues publiques (`v_public_*`)
 *    offrent une défense supplémentaire : elles n'exposent PAS
 *    `address`, `legal_name` brut (pour `kind=individual`),
 *    `organization_identifiers`.
 *
 * ⚠️ **Paramétrage systématique `$1`, `$2`, …** — jamais
 *    d'interpolation. Protection contre l'injection SQL +
 *    préservation de la RLS (les sessions `SET LOCAL` sont posées par
 *    `TenantContextRunner` avant chaque query).

 * ⚠️ **Pas de catch d'erreur SQL ici** — les erreurs PG remontent au
 *    service qui les traduit, ou au filtre global
 *    (`SQLSTATE_TO_HTTP`) qui les mappe aux codes stables :
 *      - `23505` (unique violation) → 409 (slug_taken, etc.).
 *      - `23503` (FK violation) → 409 ou 404 selon la FK.
 *      - `23514` (CHECK violation) → 400 ou 422 selon la contrainte.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`,
 *     `queryOneAsSystem`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`,
 *     `encodeCursor`) — pour les cursors `(created_at DESC, id DESC)`
 *   - `./organizations.dto.ts` (`OrganizationsRow` indirectement,
 *     `OrganizationKind`, `VerificationStatus`,
 *     `ListOrganizationsQuery`, `UpdateOrganizationDto`,
 *     `UpdateOrganizationBrandingDto`, `UpdateFeatureDto`,
 *     `ListMarketplaceOrganizationsQuery`,
 *     `ListPlatformMarketplaceOrgsQuery`,
 *     `PublicOrganizationSummary`, `PublicOrganizationDetails`,
 *     `PublicOrganizationLookup`, `PublicCatalogItemSummary`)
 *
 * Ressources DB touchées :
 *   - `organizations` (SELECT + INSERT + UPDATE)
 *   - `organization_memberships` (JOIN dans `listStaffForUser`)
 *   - `v_public_organizations` (SELECT public — 4 méthodes)
 *   - `v_public_catalog_items` (SELECT public — 1 méthode)
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (structure de base + enums)
 *   - `0013_cemac_multicountry` (fiscal_year_start_month, base_currency)
 *   - `0021_rls_supabase_hardening` (RLS policies)
 *   - `0024_organization_marketplace` (branding, marketplace,
 *     v_public_organizations, v_public_catalog_items, triggers
 *     publication guard, row_version)
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../common/pagination/cursor';
import { SqlRepository } from '../../database/sql-repository';
import { TenantContextRunner } from '../../database/tenant-context';
import type { TenantContext } from '../../database/tenant-context';
import type {
  ListMarketplaceOrganizationsQuery,
  ListOrganizationsQuery,
  OrganizationKind,
  ThemeDto,
  UpdateFeatureDto,
  UpdateOrganizationBrandingDto,
  UpdateOrganizationDto,
  VerificationStatus,
} from './organizations.dto';
import type { OrganizationAuthoritySummary } from './authorities/authorities.dto';
import type { CreateOrganizationAuthorityDto } from './authorities/authorities.dto';
import { insertOrganizationAuthority } from './authorities/authorities.persistence';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — ROWS ADMIN (table `organizations`)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée d'une organisation, telle que retournée par les SELECT du
 * dépôt admin.
 *
 * Contient **toutes** les colonnes de `organizations` (migrations 0003
 * + 0013 + 0024). Aucun champ sensible (aucun secret, aucun hash) — la
 * table ne porte que des données métier + audit.
 *
 * ⚠️ **`kind`, `countryCode`, `baseCurrency` immuables** — exposés en
 *    lecture pour le frontend, mais JAMAIS acceptés en écriture (les
 *    whitelists `PROFILE_COLUMNS` / `BRANDING_COLUMNS` les excluent).
 *
 * ⚠️ **`rowVersion`** — incrémenté par le trigger
 *    `organizations_row_version` à chaque UPDATE. Utilisable côté
 *    frontend pour détecter une édition concurrente (le client peut
 *    envoyer `If-Match` ou un header custom, à implémenter V2).
 *
 * ⚠️ **`verificationStatus`** — jamais modifiable via ce repo.
 *    Les transitions sont contrôlées par le trigger
 *    `organizations_verification_transition` via `state_transitions`
 *    et orchestrées par `VerifyIdentifierUseCase` (Vague 4).
 */
export interface OrganizationsRow {
  id: string;
  kind: OrganizationKind;
  legalName: string;
  tradeName: string | null;
  sector: string | null;
  countryCode: string;
  region: string | null;
  city: string | null;
  address: string | null;
  baseCurrency: string;
  verificationStatus: VerificationStatus;
  verifiedAt: Date | null;
  requireDeclarationReview: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
  closedBy: string | null;
  closedReason: string | null;
  taxAuthorityId: string | null;
  taxCentreId: string | null;
  authorities: OrganizationAuthoritySummary[];
  fiscalYearStartMonth: number;
  accountPlanId: string | null;
  rowVersion: number;
  createdByName?: string | null;
  createdByAvatarUrl?: string | null;
  closedByName?: string | null;
  closedByAvatarUrl?: string | null;
  taxAuthorityName?: string | null;
  taxAuthorityCode?: string | null;
  taxAuthorityLogoUrl?: string | null;
  taxAuthorityWebsiteUrl?: string | null;
  taxCentreName?: string | null;
  taxCentreCode?: string | null;
  accountPlanName?: string | null;
  accountPlanCode?: string | null;
  accountPlanVersion?: string | null;
  // ── Branding & marketplace (migration 0024) ─────────────────────────
  slug: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  shortDescription: string | null;
  longDescription: string | null;
  loginHeroText: string | null;
  loginBackgroundUrl: string | null;
  theme: Record<string, unknown>;
  isMarketplacePublic: boolean;
  isFeatured: boolean;
  sortOrder: number;
  marketplacePublishedAt: Date | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — ROWS PUBLIC (`v_public_organizations`, `v_public_catalog_items`)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de `v_public_organizations` — projection **liste**
 * (mirroir de `PublicOrganizationSummary`).
 *
 * ⚠️ **`sortOrder` inclus dans la row mais PAS dans le DTO** — le
 *    curseur mixed-direction `(is_featured DESC, sort_order ASC, id
 *    ASC)` a besoin de `sortOrder` pour générer le nextCursor. Le
 *    mapper côté service le drop.
 *
 * ⚠️ **`displayName` calculé par la vue** — `COALESCE(trade_name,
 *    legal_name)`. Ne JAMAIS exposer `legalName` brut pour
 *    `kind=individual` (PII).
 */
export interface PublicOrganizationRow {
  id: string;
  slug: string;
  displayName: string;
  logoUrl: string | null;
  coverUrl: string | null;
  shortDescription: string | null;
  countryCode: string;
  region: string | null;
  city: string | null;
  isFeatured: boolean;
  sortOrder: number;
}

/**
 * Row typée de `v_public_organizations` — projection **détails**
 * (mirroir de `PublicOrganizationDetails`).
 *
 * Étend `PublicOrganizationRow` avec branding + contact +
 * description longue + thème + hero de connexion.
 *
 * ⚠️ **`catalogItems` N'EST PAS dans cette row** — chargé séparément
 *    via `listCatalogItemsForOrg`. Le service combine les deux
 *    (2 requêtes indépendantes, pas de JOIN — 50 lignes max par org,
 *    coût équivalent, typage plus simple).
 */
export interface PublicOrganizationDetailsRow extends PublicOrganizationRow {
  longDescription: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  theme: Record<string, unknown>;
  loginHeroText: string | null;
  loginBackgroundUrl: string | null;
  marketplacePublishedAt: Date;
}

/**
 * Row typée de `v_public_organizations` — projection **lookup**
 * (mirroir de `PublicOrganizationLookup`).
 *
 * Payload ultra-léger (< 1 KB) pour les pages de connexion
 * personnalisées `/<slug>/login` et `/<slug>/register`. Ne contient
 * QUE les champs utiles au branding visuel.
 */
export interface PublicOrganizationLookupRow {
  id: string;
  slug: string;
  displayName: string;
  legalName: string | null;
  tradeName: string | null;
  sector: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  city: string | null;
  countryNameFr: string;
  countryNameEn: string;
  theme: Record<string, unknown>;
  loginHeroText: string | null;
  loginBackgroundUrl: string | null;
  countryCode: string;
}

/**
 * Row typée de `v_public_catalog_items` — projection **fiche org**
 * (mirroir de `PublicCatalogItemSummary`, 12 champs).
 *
 * ⚠️ **Champs exclus** vs `CatalogItemsRow` (admin) :
 *    `organizationId` (implicite), `createdAt` / `updatedAt`
 *    (internes), `isActive` (toujours `true` ici — la vue filtre),
 *    `viewCount` (analytics internes), `imageUrl` (remplacé par
 *    `primaryImageUrl`), `description` / `metadata` / `attributes` /
 *    `images` (fiche détail uniquement).
 */
export interface PublicCatalogItemForOrgRow {
  id: string;
  slug: string | null;
  name: string;
  kind: 'product' | 'service';
  unit: string | null;
  unitPrice: string;
  currency: string;
  primaryImageUrl: string | null;
  categoryCode: string | null;
  productTypeCode: string | null;
  tags: string[];
  isFeatured: boolean;
}

// ══════════════════════════════════════════════════════════════════════════════
// TYPES — DTO INTERNE (repo-only, pas exposé HTTP)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * DTO interne pour `setMarketplacePublished`.
 *
 * ⚠️ **PAS de valeur par défaut** — contrairement à l'ancien
 *    `PublishOrganizationDto` (Zod `.default(false)` / `.default(0)`),
 *    ce type interne utilise `optional` sans default. Conséquence :
 *    `{ publish: true }` ne touche PAS la curation, `{ publish: true,
 *    isFeatured: true, sortOrder: 100 }` touche les deux. Fix de la
 *    dette V0 où `unpublish` écrasait la curation par
 *    `is_featured = false, sort_order = 0`.
 *
 * ⚠️ **Ce type n'est PAS exposé HTTP** — c'est un type interne du
 *    repo. Les services traduisent leurs DTO Zod (`PublishMarketplaceDto`,
 *    `UpdateFeatureDto`, `ForceUnpublishDto`) en `SetMarketplacePublishedDto`
 *    avant d'appeler le repo.
 */
export interface SetMarketplacePublishedDto {
  /** Bascule `is_marketplace_public`. */
  publish: boolean;
  /**
   * Curation — mise en avant. `undefined` = ne pas toucher.
   * Réservé à la plateforme (un org admin ne fournit jamais ce champ).
   */
  isFeatured?: boolean;
  /**
   * Curation — ordre d'affichage. `undefined` = ne pas toucher.
   * Réservé à la plateforme.
   */
  sortOrder?: number;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES — SELECT colonnes (admin + public)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Colonnes SELECT pour la table `organizations` (admin).
 *
 * ⚠️ **Explicite — JAMAIS `SELECT *`** — évite d'exposer
 *    accidentellement une future colonne sensible. Casts `::text` sur
 *    les enums PostgreSQL (`kind`, `verification_status`) pour obtenir
 *    des string TypeScript au lieu des types enum PG natifs (le driver
 *    `pg` les renverrait comme strings de toute façon, mais le cast
 *    est plus explicite).
 */
const organizationSelectColumns = (
  organizationAlias: string,
  includeAuthority = true,
): string => `
  ${organizationAlias}.id,
  ${organizationAlias}.kind::text AS kind,
  ${organizationAlias}.legal_name AS "legalName",
  ${organizationAlias}.trade_name AS "tradeName",
  ${organizationAlias}.sector,
  ${organizationAlias}.country_code AS "countryCode",
  ${organizationAlias}.region,
  ${organizationAlias}.city,
  ${organizationAlias}.address,
  ${organizationAlias}.base_currency AS "baseCurrency",
  ${organizationAlias}.verification_status::text AS "verificationStatus",
  ${organizationAlias}.verified_at AS "verifiedAt",
  ${organizationAlias}.require_declaration_review AS "requireDeclarationReview",
  ${organizationAlias}.created_by AS "createdBy",
  ${organizationAlias}.created_at AS "createdAt",
  ${organizationAlias}.updated_at AS "updatedAt",
  ${organizationAlias}.closed_at AS "closedAt",
  ${organizationAlias}.closed_by AS "closedBy",
  ${organizationAlias}.closed_reason AS "closedReason",
  (
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', oa.id,
          'organizationId', oa.organization_id,
          'authority', jsonb_build_object(
            'id', authority.id,
            'code', authority.code,
            'name', authority.name,
            'countryCode', authority.country_code,
            'kind', authority.kind,
            'logoUrl', authority.logo_url
          ),
          'centre', CASE
            WHEN centre.id IS NULL THEN NULL
            ELSE jsonb_build_object(
              'id', centre.id,
              'code', centre.code,
              'name', centre.name,
              'city', centre.city
            )
          END,
          'isPrimary', oa.is_primary,
          'status', oa.status,
          'registeredAt', oa.registered_at,
          'createdAt', oa.created_at,
          'updatedAt', oa.updated_at
        )
        ORDER BY oa.is_primary DESC, oa.created_at, oa.id
      ),
      '[]'::jsonb
    )
      FROM organization_authorities oa
      JOIN tax_authorities authority ON authority.id = oa.authority_id
      LEFT JOIN tax_centres centre
        ON centre.id = oa.centre_id
       AND centre.authority_id = oa.authority_id
     WHERE oa.organization_id = ${organizationAlias}.id
  ) AS authorities,
  ${
    includeAuthority
      ? `(SELECT oa.authority_id
            FROM organization_authorities oa
           WHERE oa.organization_id = ${organizationAlias}.id
             AND oa.is_primary) AS "taxAuthorityId",
         (SELECT oa.centre_id
            FROM organization_authorities oa
           WHERE oa.organization_id = ${organizationAlias}.id
             AND oa.is_primary) AS "taxCentreId",`
      : ''
  }
  ${organizationAlias}.fiscal_year_start_month AS "fiscalYearStartMonth",
  ${organizationAlias}.account_plan_id AS "accountPlanId",
  ${organizationAlias}.row_version AS "rowVersion",
  ${organizationAlias}.slug,
  ${organizationAlias}.logo_url AS "logoUrl",
  ${organizationAlias}.cover_url AS "coverUrl",
  ${organizationAlias}.website_url AS "websiteUrl",
  ${organizationAlias}.contact_email AS "contactEmail",
  ${organizationAlias}.contact_phone AS "contactPhone",
  ${organizationAlias}.short_description AS "shortDescription",
  ${organizationAlias}.long_description AS "longDescription",
  ${organizationAlias}.login_hero_text AS "loginHeroText",
  ${organizationAlias}.login_background_url AS "loginBackgroundUrl",
  ${organizationAlias}.theme,
  ${organizationAlias}.is_marketplace_public AS "isMarketplacePublic",
  ${organizationAlias}.is_featured AS "isFeatured",
  ${organizationAlias}.sort_order AS "sortOrder",
  ${organizationAlias}.marketplace_published_at AS "marketplacePublishedAt"
`;

const SELECT_COLUMNS = organizationSelectColumns('organizations');

/**
 * Colonnes SELECT — projection **liste publique** depuis
 * `v_public_organizations`.
 *
 * Inclut `sort_order` et `is_featured` pour permettre l'encodage du
 * curseur mixed-direction, mais ces deux champs ne sont PAS exposés
 * dans `PublicOrganizationSummary` (DTO) — le mapper côté service les
 * drop.
 */
const SELECT_LIST_COLUMNS = `
  id,
  slug,
  display_name           AS "displayName",
  logo_url               AS "logoUrl",
  cover_url              AS "coverUrl",
  short_description      AS "shortDescription",
  country_code           AS "countryCode",
  region,
  city,
  is_featured            AS "isFeatured",
  sort_order             AS "sortOrder"
`;

/**
 * Colonnes SELECT — projection **détails publique** depuis
 * `v_public_organizations`.
 *
 * Étend la liste avec branding + description longue + contact + thème
 * + hero de connexion + date de première publication.
 */
const SELECT_DETAILS_COLUMNS = `
  id,
  slug,
  display_name           AS "displayName",
  logo_url               AS "logoUrl",
  cover_url              AS "coverUrl",
  short_description      AS "shortDescription",
  long_description       AS "longDescription",
  website_url            AS "websiteUrl",
  contact_email          AS "contactEmail",
  contact_phone          AS "contactPhone",
  country_code           AS "countryCode",
  region,
  city,
  theme,
  login_hero_text        AS "loginHeroText",
  login_background_url   AS "loginBackgroundUrl",
  is_featured            AS "isFeatured",
  sort_order             AS "sortOrder",
  marketplace_published_at AS "marketplacePublishedAt"
`;

/**
 * Colonnes SELECT — projection **lookup publique** depuis
 * `v_public_organizations`.
 *
 * Payload minimal (9 champs) — page de login, cache 60s.
 */
const SELECT_LOOKUP_COLUMNS = `
  public_org.id,
  public_org.slug,
  public_org.display_name AS "displayName",
  CASE WHEN org.kind = 'legal_entity' THEN org.legal_name ELSE NULL END AS "legalName",
  org.trade_name          AS "tradeName",
  org.sector,
  public_org.logo_url     AS "logoUrl",
  public_org.cover_url    AS "coverUrl",
  public_org.city,
  country.name_fr         AS "countryNameFr",
  country.name_en         AS "countryNameEn",
  public_org.theme,
  public_org.login_hero_text AS "loginHeroText",
  public_org.login_background_url AS "loginBackgroundUrl",
  public_org.country_code AS "countryCode"
`;

/**
 * Colonnes SELECT — projection **catalogue d'une org publique** depuis
 * `v_public_catalog_items`.
 *
 * Aligné sur `PublicCatalogItemSummary` (12 champs). `unit_price` cast
 * `::text` — NUMERIC(18,4) préservé sans perte de précision (les
 * floats JS ne peuvent PAS représenter 12500.0001 exactement).
 */
const SELECT_CATALOG_COLUMNS = `
  id,
  slug,
  name,
  kind::text             AS kind,
  unit,
  unit_price::text       AS "unitPrice",
  currency,
  primary_image_url      AS "primaryImageUrl",
  category_code          AS "categoryCode",
  product_type_code      AS "productTypeCode",
  tags,
  is_featured            AS "isFeatured"
`;

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES — Whitelists UPDATE (profil + branding)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Whitelist des colonnes modifiables via `update` (profil fiscal).
 *
 * ⚠️ **Couplage TypeScript** — `Record<keyof UpdateOrganizationDto, string>`
 *    garantit à la compilation que TOUS les champs du DTO ont un
 *    mapping. Ajouter un champ au DTO sans l'ajouter ici = erreur
 *    TypeScript.
 *
 * ⚠️ **Colonnes immuables ABSENTES** : `kind`, `country_code`,
 *    `base_currency`, `created_by`, `row_version`, `verification_status`,
 *    `verified_at`, `closed_*`, `is_marketplace_public`, `is_featured`,
 *    `sort_order`, `marketplace_published_at`, `slug`, et toutes les
 *    colonnes branding. Chacune a sa méthode dédiée (`updateBranding`,
 *    `setMarketplacePublished`, `updateFeature`, `softClose`) ou n'est
 *    PAS modifiable via l'API (audit, immuables).
 */
const PROFILE_COLUMNS: Partial<Record<keyof UpdateOrganizationDto, string>> = {
  legalName: 'legal_name',
  tradeName: 'trade_name',
  sector: 'sector',
  region: 'region',
  city: 'city',
  address: 'address',
  fiscalYearStartMonth: 'fiscal_year_start_month',
  requireDeclarationReview: 'require_declaration_review',
};

/**
 * Whitelist des colonnes modifiables via `updateBranding`.
 *
 * ⚠️ **`slug` inclus** — le branding peut changer le slug (URL
 *    publique). Un conflit d'unicité (slug déjà pris par une autre org
 *    active) remonte SQLSTATE 23505 → 409 via le filtre global.
 *
 * ⚠️ **CHECK `organizations_public_needs_slug`** — `slug = null`
 *    interdit si `is_marketplace_public = true`. Pour retirer le slug,
 *    d'abord dépublier via `setMarketplacePublished({ publish: false })`
 *    puis `updateBranding({ slug: null })`.
 */
const BRANDING_COLUMNS: Record<keyof UpdateOrganizationBrandingDto, string> = {
  slug: 'slug',
  logoUrl: 'logo_url',
  coverUrl: 'cover_url',
  websiteUrl: 'website_url',
  contactEmail: 'contact_email',
  contactPhone: 'contact_phone',
  shortDescription: 'short_description',
  longDescription: 'long_description',
  loginHeroText: 'login_hero_text',
  loginBackgroundUrl: 'login_background_url',
  theme: 'theme',
};

// ══════════════════════════════════════════════════════════════════════════════
// CURSOR HELPERS (module-level exports) — mixed-direction 3-tuple
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Encode un curseur 3-tuple `{f, so, i}` = `{isFeatured, sortOrder, id}`
 * en base64url.
 *
 * ⚠️ **Spécifique au tri mixed-direction `(is_featured DESC, sort_order
 *    ASC, id ASC)`** — différent de `encodeCursor` (`common/pagination/
 *    cursor.ts`) qui gère `(created_at DESC, id DESC)` 2-tuple
 *    homogène.
 *
 * ⚠️ **Format stable** — les clés `f`, `so`, `i` sont courtes pour
 *    minimiser la taille du curseur (URL-safe). Les autres modules
 *    (`categories`, `attributes`) utilisent le même pattern
 *    d'abréviation pour la même raison.
 *
 * @param isFeatured  État `is_featured` de la dernière row (true first
 *                    dans le tri DESC)
 * @param sortOrder   Valeur `sort_order` de la dernière row
 * @param id          UUID de la dernière row (tie-breaker)
 * @returns           Chaîne base64url encodant le 3-tuple
 */
export function encodeOrganizationCursor(
  isFeatured: boolean,
  sortOrder: number,
  id: string,
): string {
  return Buffer.from(
    JSON.stringify({ f: isFeatured, so: sortOrder, i: id }),
    'utf-8',
  ).toString('base64url');
}

/**
 * Décode un curseur 3-tuple `{f, so, i}` en `{isFeatured, sortOrder,
 * id}`. Retourne `null` si absent, malformé, ou ne respecte pas le
 * contrat.
 *
 * ⚠️ **Fallback silencieux** — un curseur invalide est traité comme
 *    absent → première page. Évite un 500 sur un curseur corrompu
 *    (base64url valide mais JSON invalide). Le filtre
 *    `ZodValidationPipe` en amont rejette déjà les curseurs > 500
 *    chars (limite de longueur), mais pas les sémantiquement
 *    invalides.
 *
 * ⚠️ **Validation stricte du shape** — `f` doit être boolean, `so`
 *    number, `i` string. Un curseur forgé avec `{f: "x"}` retourne
 *    `null` plutôt que de propager un type invalide au SQL (qui
 *    lèverait `22P02` invalid_text_representation).
 *
 * @param cursor  Chaîne base64url à décoder (ou `undefined`)
 * @returns       `{isFeatured, sortOrder, id}` ou `null` si invalide
 */
export function decodeOrganizationCursor(
  cursor: string | undefined,
): { isFeatured: boolean; sortOrder: number; id: string } | null {
  if (!cursor) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf-8'),
    ) as { f?: unknown; so?: unknown; i?: unknown };
    if (
      typeof decoded.f !== 'boolean' ||
      typeof decoded.so !== 'number' ||
      typeof decoded.i !== 'string'
    ) {
      return null;
    }
    return { isFeatured: decoded.f, sortOrder: decoded.so, id: decoded.i };
  } catch {
    return null;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de `organizations`, `v_public_organizations` et
 * `v_public_catalog_items`. **Unique point d'accès SQL** à ces
 * ressources depuis l'API.
 */
@Injectable()
export class OrganizationsRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware — partagé avec
   *               `DatabaseModule` (config `pg.Pool` + middleware
   *               `SET LOCAL app.user_id = $1; SET LOCAL
   *               app.organization_ids = ...` avant chaque query).
   *
   *               Pour les endpoints `@Public()` (marketplace
   *               publique), `ctx` a `userId: null, organizationIds:
   *               []` — la policy `organizations_public_read`
   *               autorise la lecture des orgs publiées actives.
   *
   *               Pour `findByIdSystem`, le runner est BYPASSÉ (appel
   *               direct `queryOneAsSystem` sur le pool admin,
   *               `row_security = off`) — usage strictement limité aux
   *               endpoints publics par jeton (invitation preview /
   *               accept).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une organisation par ID via la **RLS normale**. Retourne
   * une org uniquement si elle est dans `app_organization_ids()` OU
   * publiée (`is_marketplace_public = true AND closed_at IS NULL`).
   *
   * ⚠️ **Inclut les orgs publiées non-membres** — la policy
   *    `organizations_public_read` autorise la lecture publique des
   *    orgs publiées actives. Un user non-membre peut donc
   *    `findById` une org publiée. Pour restreindre aux orgs du user,
   *    filtrer côté service.
   *
   * @param ctx Contexte tenant (userId + organizationIds posés par les
   *            guards)
   * @param id  UUID de l'organisation
   * @returns   La row complète, ou `null` si introuvable / hors
   *            périmètre RLS
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<OrganizationsRow | null> {
    return this.queryOne<OrganizationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organizations
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche une organisation par ID en **contournant la RLS** (pool
   * admin, `row_security = off`).
   *
   * ⚠️ **Usage STRICTEMENT limité** aux endpoints PUBLICS :
   *
   *    - `POST /v1/invitations/:token/preview` — résolution de l'org
   *      émettrice même non publiée (un admin doit pouvoir prévisualiser
   *      une invitation pour son org non publiée).
   *    - `POST /v1/invitations/:token/accept` — idem côté acceptation.
   *
   * ⚠️ **JAMAIS** pour une lecture liée à la session utilisateur —
   *    utiliser `findById` dans ce cas (la RLS est la défense en
   *    profondeur contre les IDOR / cross-tenant leaks).
   *
   * ⚠️ **`_ctx` ignoré** — signature conservée pour cohérence avec les
   *    autres méthodes. Le runner n'est PAS utilisé (bypass direct).
   *
   * @param _ctx Ignoré (bypass RLS)
   * @param id   UUID de l'organisation
   * @returns    La row complète, ou `null` si introuvable
   */
  async findByIdSystem(
    _ctx: TenantContext,
    id: string,
  ): Promise<OrganizationsRow | null> {
    return this.queryOneAsSystem<OrganizationsRow>(
      `SELECT ${SELECT_COLUMNS}
         FROM organizations
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Cherche une organisation par ID pour la fiche de détail plateforme.
   *
   * Le bypass RLS est réservé à `OrganizationsService.findByIdForPlatform`,
   * appelé par un endpoint protégé par `PlatformRoleGuard` et les deux
   * permissions de consultation/modération des organisations.
   *
   * @param _ctx Contexte de requête conservé pour la cohérence de l'API.
   * @param id Identifiant de l'organisation demandé.
   * @returns La row complète ou `null` si l'organisation n'existe pas.
   */
  async findByIdForPlatform(
    ctx: TenantContext,
    id: string,
  ): Promise<OrganizationsRow | null> {
    return this.queryOne<OrganizationsRow>(
      ctx,
      `SELECT organizations.*,
              creator.full_name AS "createdByName",
              creator.avatar_url AS "createdByAvatarUrl",
              closer.full_name AS "closedByName",
              closer.avatar_url AS "closedByAvatarUrl",
              authority.name AS "taxAuthorityName",
              authority.code AS "taxAuthorityCode",
              authority.logo_url AS "taxAuthorityLogoUrl",
              authority.website_url AS "taxAuthorityWebsiteUrl",
              centre.name AS "taxCentreName",
              centre.code AS "taxCentreCode",
              plan.name AS "accountPlanName",
              plan.code AS "accountPlanCode",
              plan.version AS "accountPlanVersion"
         FROM (SELECT ${SELECT_COLUMNS}
                 FROM organizations
                WHERE id = $1) organizations
         LEFT JOIN users creator ON creator.id = organizations."createdBy"
         LEFT JOIN users closer ON closer.id = organizations."closedBy"
         LEFT JOIN tax_authorities authority
                ON authority.id = organizations."taxAuthorityId"
         LEFT JOIN tax_centres centre
                ON centre.id = organizations."taxCentreId"
               AND centre.authority_id = organizations."taxAuthorityId"
         LEFT JOIN account_plans plan ON plan.id = organizations."accountPlanId"`,
      [id],
    );
  }

  /**
   * Cherche une organisation par slug via la **RLS normale** (pool
   * `guc_api`). Un slug d'org NON publiée retourne `null` pour un user
   * non-membre — protection marketplace.
   *
   * ⚠️ **Usage principal** — `LoginByOrgUseCase` (login par slug),
   *    `RegisterForOrgUseCase` (register par slug). Retourne la row
   *    complète (y compris `kind`, `verificationStatus`,
   *    `requireDeclarationReview` — nécessaires pour le flow
   *    d'authentification multi-tenant).
   *
   * ⚠️ **`closed_at IS NULL` explicite** — bien que la policy
   *    `organizations_org_isolation` ne filtre pas sur `closed_at`,
   *    la policy `organizations_public_read` le fait. Pour un user
   *    MEMBRE de l'org (isolation), une org fermée serait retournée
   *    sans ce filtre. On l'ajoute explicitement pour cohérence :
   *    une org fermée n'est JAMAIS accessible (ni par slug, ni par ID
   *    côté API publique).
   *
   *    ⚠️ **Différence avec `findById`** — `findById` retourne aussi
   *    les orgs fermées si le user est membre (utile pour l'admin qui
   *    veut voir l'historique). `findBySlug` est utilisé uniquement
   *    dans le flow auth (jamais pour une org fermée).
   *
   * ⚠️ **Pour la projection publique détaillée** (marketplace), voir
   *    `findPublicBySlug` qui passe par `v_public_organizations` et
   *    retourne `PublicOrganizationDetailsRow` (branding + contact,
   *    PAS `kind`/`verificationStatus`/`taxAuthorityId` — anti-leak).
   *
   * @param ctx  Contexte tenant
   * @param slug Slug URL-safe (format `[a-z0-9-]`, unique parmi les
   *             orgs actives)
   * @returns    La row complète, ou `null` si le slug n'existe pas ou
   *             n'est pas accessible
   */
  async findBySlug(
    ctx: TenantContext,
    slug: string,
  ): Promise<OrganizationsRow | null> {
    return this.queryOne<OrganizationsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM organizations
        WHERE slug = $1
          AND closed_at IS NULL`,
      [slug],
    );
  }

  /**
   * Liste paginée des organisations avec **tous les filtres optionnels**
   * (fiscaux + visibilité + recherche + pays). **Méthode unique** —
   * remplace les anciennes `list` (admin) et `listPlatformOrgs`
   * (modération).
   *
   * ⚠️ **Tous les filtres sont OPTIONNELS** — `undefined` → pas de
   *    clause WHERE. Un appel sans query retourne TOUTES les orgs
   *    (publiées + non publiées + fermées selon `includeClosed`).
   *    Aucune notion de "contexte" ici : c'est le controller qui
   *    décide quels filtres exposer publiquement (via OpenAPI) et
   *    quelles permissions requérir. Le repo honore tout ce qui est
   *    fourni, sans préjuger du contexte.
   *
   * ⚠️ **`includeClosed`** — par défaut `false` → filtre `closed_at
   *    IS NULL` (exclut les orgs fermées). `true` → inclut (audit /
   *    historique).
   *
   * ⚠️ **Filtres fiscaux** (`kind`, `verificationStatus`,
   *    `countryCode`) — les deux premiers nécessitent un cast enum
   *    PG OBLIGATOIRE (`::organization_kind` / `::verification_status`),
   *    sinon PostgreSQL lève `42883 operator does not exist:
   *    organization_kind = text`. `countryCode` est un `VARCHAR(2)`
   *    standard, pas de cast.
   *
   * ⚠️ **Filtres de visibilité** (`isPublished`, `isFeatured`) —
   *    colonnes `BOOLEAN`, pas besoin de cast. `undefined` (pas de
   *    clause) vs `false` (filtre explicite sur `FALSE`) distingués
   *    par `if (query.isPublished !== undefined)`.
   *
   * ⚠️ **`q` — ILIKE multi-champs** — couvre `COALESCE(trade_name,
   *    legal_name)` (= `display_name`), `legal_name`, `trade_name`,
   *    `sector`, `slug`. Une seule clause pour tous les usages : un
   *    admin qui cherche `acme` (nom légal / commercial / secteur)
   *    ou un visiteur qui cherche `acme-cm` (slug / URL publique)
   *    trouvent tous les deux l'org. Pas de perte — `ILIKE '%x%'`
   *    sur une colonne NULL retourne NULL (faux), donc le OR filtre
   *    correctement les rows aux colonnes NULL.
   *
   *    ⚠️ **Escape `%` et `_`** — `replace(/[%_]/g, '\\$&')`
   *    neutralise les wildcards SQL avant le wrap `%...%`. Protège
   *    contre l'injection de pattern (ex. `q=100%` ne matche pas
   *    tous les rows).
   *
   * ⚠️ **Pagination keyset 2-tuple `(created_at DESC, id DESC)`** —
   *    `buildCursorClause` / `encodeCursor` (helpers standards de
   *    `common/pagination/cursor.ts`). Curseur base64url
   *    `{createdAt, id}` — PAS un UUID. Longueur typique ~80 chars,
   *    le DTO autorise jusqu'à 500 (marge).
   *
   * ⚠️ **`LIMIT limit + 1`** — fetch N+1 pour détecter la page
   *    suivante sans COUNT. `paginateByCreatedAt` tronque à `limit`
   *    et encode le `nextCursor` depuis le dernier row RETOURNÉ
   *    (pas le N+1-ième).
   *
   * ⚠️ **Aucun throw** — page vide (`{ rows: [], nextCursor: null }`)
   *    est un résultat valide (pas d'org sur la plateforme, ou
   *    filtres trop restrictifs).
   *
   * @param ctx   Contexte tenant utilisé pour appliquer les policies RLS.
   * @param query Filtres + pagination (validés par
   *              `ListOrganizationsQuerySchema`)
   * @returns     `{ rows, nextCursor }` — `nextCursor` null si
   *              dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListOrganizationsQuery,
    includeResolvedReferences = false,
  ): Promise<{ rows: OrganizationsRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    // ── Filtre fermeture (par défaut : exclure les orgs fermées) ────
    if (!query.includeClosed) {
      where.push('closed_at IS NULL');
    }

    // ── Filtres fiscaux ──────────────────────────────────────────────
    if (query.kind) {
      where.push(`kind = ${addParam(query.kind)}::organization_kind`);
    }
    if (query.verificationStatus) {
      where.push(
        `verification_status = ${addParam(query.verificationStatus)}::verification_status`,
      );
    }

    // ── Filtre pays (fiscal + marketplace) ──────────────────────────
    if (query.countryCode) {
      where.push(`country_code = ${addParam(query.countryCode)}`);
    }

    // ── Filtres de visibilité marketplace ───────────────────────────
    //    `undefined` = pas de filtre ; `false` = filtre explicite.
    if (query.isPublished !== undefined) {
      where.push(`is_marketplace_public = ${addParam(query.isPublished)}`);
    }
    if (query.isFeatured !== undefined) {
      where.push(`is_featured = ${addParam(query.isFeatured)}`);
    }

    // ── Recherche multi-champs (fiscal + marketplace) ───────────────
    if (query.q) {
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const p = addParam(pattern);
      where.push(
        `(COALESCE(trade_name, legal_name) ILIKE ${p} ESCAPE '\\' ` +
          `OR legal_name ILIKE ${p} ESCAPE '\\' ` +
          `OR trade_name ILIKE ${p} ESCAPE '\\' ` +
          `OR sector ILIKE ${p} ESCAPE '\\' ` +
          `OR slug ILIKE ${p} ESCAPE '\\')`,
      );
    }

    // ── Pagination keyset (created_at DESC, id DESC) ────────────────
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const resolvedReferenceSelect = includeResolvedReferences
      ? `,
        creator.full_name AS "createdByName",
        creator.avatar_url AS "createdByAvatarUrl",
        closer.full_name AS "closedByName",
        closer.avatar_url AS "closedByAvatarUrl",
        authority.name AS "taxAuthorityName",
        authority.code AS "taxAuthorityCode",
        authority.logo_url AS "taxAuthorityLogoUrl",
        authority.website_url AS "taxAuthorityWebsiteUrl",
        centre.name AS "taxCentreName",
        centre.code AS "taxCentreCode",
        plan.name AS "accountPlanName",
        plan.code AS "accountPlanCode",
        plan.version AS "accountPlanVersion"`
      : '';
    const resolvedReferenceJoins = includeResolvedReferences
      ? `
         LEFT JOIN users creator ON creator.id = organizations."createdBy"
         LEFT JOIN users closer ON closer.id = organizations."closedBy"
         LEFT JOIN tax_authorities authority
                ON authority.id = organizations."taxAuthorityId"
         LEFT JOIN tax_centres centre
                ON centre.id = organizations."taxCentreId"
               AND centre.authority_id = organizations."taxAuthorityId"
         LEFT JOIN account_plans plan ON plan.id = organizations."accountPlanId"`
      : '';

    const rows = await this.query<OrganizationsRow>(
      ctx,
      `SELECT organizations.* ${resolvedReferenceSelect}
         FROM (SELECT ${SELECT_COLUMNS}
                 FROM organizations
                 ${whereSql}
                 ORDER BY created_at DESC, id DESC
                 LIMIT ${limitParam}) organizations
         ${resolvedReferenceJoins}
        ORDER BY organizations."createdAt" DESC, organizations.id DESC`,
      params,
    );

    return this.paginateByCreatedAt(rows, query.limit);
  }

  /**
   * Liste les organisations dont l'utilisateur est **staff actif**
   * (endpoint `GET /v1/me/organizations`).
   *
   * ⚠️ **RLS** — `ctx.organizationIds` doit contenir les orgs du user
   *    pour que la jointure sur `organizations` retourne des lignes.
   *    Sinon seul un sous-ensemble (orgs publiées via la policy
   *    `organizations_public_read`) est visible. Utilisé
   *    exclusivement avec un `ctx` posé par `SessionGuard` après
   *    chargement des memberships (donc `organizationIds` contient
   *    TOUTES les orgs du user).
   *
   * ⚠️ **JOIN explicite sur `organization_memberships`** — la
   *    double condition `m.user_id = $1 AND m.status = 'active'`
   *    filtre les memberships révoqués/pending. Le `o.closed_at IS
   *    NULL` filtre les orgs fermées (une org fermée ne doit jamais
   *    apparaître dans un sélecteur d'org).
   *
   * ⚠️ **Pas de pagination** — un user typique a < 10 memberships
   *    actives. Pas de curseur.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID du compte
   * @returns      `OrganizationsRow[]` triées par `created_at DESC`
   */
  async listStaffForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<OrganizationsRow[]> {
    return this.query<OrganizationsRow>(
      ctx,
      `SELECT ${organizationSelectColumns('o')}
         FROM organizations o
         JOIN organization_memberships m ON m.organization_id = o.id
        WHERE m.user_id = $1
          AND m.status = 'active'
          AND o.closed_at IS NULL
        ORDER BY o.created_at DESC`,
      [userId],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC MARKETPLACE — LECTURE (via `v_public_organizations`)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des organisations **publiées**, avec filtres
   * marketplace. Tri `(is_featured DESC, sort_order ASC, id ASC)`.
   *
   * ⚠️ **100 % PUBLIC** — endpoint `@Public()`. `ctx` a `userId: null,
   *    organizationIds: []`. La vue `v_public_organizations` filtre
   *    déjà `is_marketplace_public = TRUE AND closed_at IS NULL`. Pas
   *    de WHERE additionnel sur ces colonnes (défense en profondeur
   *    via la vue + policy).
   *
   * ⚠️ **Curseur mixed-direction 3-tuple** — `(is_featured DESC,
   *    sort_order ASC, id ASC)` ne peut PAS utiliser de row-value
   *    comparison standard. On génère une clause explicite :
   *    `(is_featured < $f) OR (is_featured = $f AND (sort_order, id)
   *    > ($so, $i))`. En PostgreSQL, `boolean < boolean` (`false <
   *    true`) donne la sémantique "après le curseur en DESC".
   *
   *    ⚠️ **`is_featured < true`** = `is_featured = false` — toutes
   *    les orgs non-featured passent APRÈS un curseur featured.
   *    **`is_featured < false`** = `FALSE` — aucune org ne passe
   *    après un curseur non-featured côté "featured=True" (cohérent :
   *    les featured sont avant dans le tri DESC).
   *
   * ⚠️ **`featured=true` filtre `is_featured = TRUE`** — restreint
   *    aux orgs mises en avant. `featured=false` (défaut) → pas de
   *    filtre (toutes les orgs, featured d'abord grâce au tri DESC).
   *
   * ⚠️ **`countryCode`** — match exact sur `country_code` (uppercase
   *    ISO 3166-1 alpha-2).
   *
   * ⚠️ **`search`** — ILIKE sur `display_name` (= `COALESCE(trade_name,
   *    legal_name)`). Escape `%` et `_` avant injection via
   *    `replace(/[%_]/g, '\\$&')`.
   *
   * ⚠️ **`LIMIT limit + 1`** — fetch N+1 pour détecter la page
   *    suivante sans COUNT (perf).
   *
   * @param ctx   Contexte tenant (`userId: null` pour `@Public()`)
   * @param query Filtres + pagination (validés par
   *              `ListMarketplaceOrganizationsQuerySchema`)
   * @returns     `{ rows, nextCursor }` — `nextCursor` null si dernière
   *              page
   */
  async listPublic(
    ctx: TenantContext,
    query: ListMarketplaceOrganizationsQuery,
  ): Promise<{ rows: PublicOrganizationRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.countryCode) {
      where.push(`country_code = ${addParam(query.countryCode)}`);
    }
    if (query.featured) {
      where.push('is_featured = TRUE');
    }
    if (query.search) {
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      where.push(`display_name ILIKE ${addParam(pattern)} ESCAPE '\\'`);
    }

    const cursor = decodeOrganizationCursor(query.cursor);
    if (cursor) {
      const fParam = addParam(cursor.isFeatured);
      const soParam = addParam(cursor.sortOrder);
      const iParam = addParam(cursor.id);
      where.push(
        `(is_featured < ${fParam} OR (is_featured = ${fParam} AND (sort_order, id) > (${soParam}, ${iParam})))`,
      );
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<PublicOrganizationRow>(
      ctx,
      `SELECT ${SELECT_LIST_COLUMNS}
         FROM v_public_organizations
         ${whereSql}
         ORDER BY is_featured DESC, sort_order ASC, id ASC
         LIMIT ${limitParam}`,
      params,
    );

    return this.paginatePublicOrgs(rows, query.limit);
  }

  /**
   * Charge une organisation **publiée** par son slug (fiche détaillée
   * publique). Retourne `PublicOrganizationDetailsRow` (branding +
   * contact + thème + hero login).
   *
   * ⚠️ **Projection publique** — PAS de `kind`, `verificationStatus`,
   *    `taxAuthorityId`, `legalName` brut (pour `kind=individual`).
   *    Ces champs restent côté admin. La vue `v_public_organizations`
   *    les exclut structurellement.
   *
   * ⚠️ **`v_public_organizations` filtre déjà** — pas de WHERE
   *    `is_marketplace_public` ou `closed_at IS NULL` à ajouter. Un
   *    slug d'org non publiée/fermée → `null` (le service mappe en
   *    404 `marketplace.organization_not_found`).
   *
   * ⚠️ **Ne charge PAS le catalogue** — le service appelle
   *    `listCatalogItemsForOrg` séparément si `includeCatalogItems =
   *    true`. Deux requêtes indépendantes plutôt qu'un JOIN
   *    (typage plus simple, 50 lignes max par org → coût équivalent).
   *
   * ⚠️ **Pour la version auth/RLS normale**, voir `findBySlug` qui
   *    retourne `OrganizationsRow` (row complète).
   *
   * @param ctx  Contexte tenant (`userId: null` pour `@Public()`)
   * @param slug Slug URL-safe de l'organisation
   * @returns    La row publique complète, ou `null` si slug inconnu /
   *             org non publiée / org fermée
   */
  async findPublicBySlug(
    ctx: TenantContext,
    slug: string,
  ): Promise<PublicOrganizationDetailsRow | null> {
    return this.queryOne<PublicOrganizationDetailsRow>(
      ctx,
      `SELECT ${SELECT_DETAILS_COLUMNS}
         FROM v_public_organizations
         WHERE slug = $1`,
      [slug],
    );
  }

  /**
   * Charge le **branding minimal** d'une org publiée (lookup page de
   * connexion personnalisée). Retourne `PublicOrganizationLookupRow`
   * (9 champs — payload < 1 KB).
   *
   * ⚠️ **Usage** — `/<slug>/login` et `/<slug>/register` pour
   *    appliquer le thème CSS et le hero AVANT le premier paint.
   *    TTL cache HTTP recommandé : 60 s.
   *
   * ⚠️ **Projection limitée au profil auth** — expose les noms
   *    commerciaux, le secteur et la localisation uniquement pour les
   *    organisations publiées. Le nom légal des personnes physiques
   *    n'est jamais renvoyé. Aucune coordonnée ni description longue.
   *
   * @param ctx  Contexte tenant (`userId: null` pour `@Public()`)
   * @param slug Slug URL-safe de l'organisation
   * @returns    La row lookup minimale, ou `null` si slug inconnu /
   *             org non publiée / org fermée
   */
  async findPublicBySlugForLookup(
    ctx: TenantContext,
    slug: string,
  ): Promise<PublicOrganizationLookupRow | null> {
    return this.queryOne<PublicOrganizationLookupRow>(
      ctx,
      `SELECT ${SELECT_LOOKUP_COLUMNS}
         FROM v_public_organizations public_org
         JOIN organizations org ON org.id = public_org.id
         JOIN countries country ON country.code = public_org.country_code
        WHERE public_org.slug = $1`,
      [slug],
    );
  }

  /**
   * Liste les **articles actifs** du catalogue d'une organisation
   * publiée. Retourne `PublicCatalogItemForOrgRow[]` (12 champs,
   * aligné sur `PublicCatalogItemSummary`).
   *
   * ⚠️ **`v_public_catalog_items` filtre déjà** — pas de WHERE
   *    `is_active` ou `is_marketplace_public` à ajouter. La vue + la
   *    policy RLS `catalog_items_public_read` garantissent l'isolation.
   *
   * ⚠️ **Tri `(is_featured DESC, created_at DESC, id DESC)`** —
   *    articles mis en avant d'abord, puis par date de création
   *    récente. Pas de pagination (plafond DTO : 50 articles — au-delà,
   *    la page catalogue dédiée prend le relais).
   *
   * ⚠️ **Retour `[]` si l'org n'a aucun article actif** — pas
   *    d'erreur, pas de `null`. Cohérent avec la sémantique "liste
   *    vide = aucun élément" côté DTO (`catalogItems?: [] | null`).
   *
   * @param ctx            Contexte tenant (`userId: null` pour
   *                       `@Public()`)
   * @param organizationId UUID de l'organisation propriétaire (obtenu
   *                       via `findPublicBySlug`)
   * @param limit          Nombre maximum d'articles (1–50, validé par
   *                       le DTO `GetMarketplaceOrganizationDetailsQuery`)
   * @returns              Tableau d'articles triés (vide si catalogue
   *                       vide)
   */
  async listCatalogItemsForOrg(
    ctx: TenantContext,
    organizationId: string,
    limit: number,
  ): Promise<PublicCatalogItemForOrgRow[]> {
    return this.query<PublicCatalogItemForOrgRow>(
      ctx,
      `SELECT ${SELECT_CATALOG_COLUMNS}
         FROM v_public_catalog_items
         WHERE organization_id = $1
         ORDER BY is_featured DESC, created_at DESC, id DESC
         LIMIT $2`,
      [organizationId, limit],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une organisation (utilisé par `CreateOrganizationUseCase` et
   * `RegisterUseCase` pour l'org personnelle d'un contribuable
   * individuel).
   *
   * ⚠️ **`ctx.userId` DOIT être `input.createdBy`** — la RLS exige que
   *    l'utilisateur soit connu pour l'INSERT (`WITH CHECK (created_by
   *    = auth.uid())` implicite). Un appelant qui passerait un
   *    `createdBy` différent de `ctx.userId` verrait son INSERT rejeté
   *    avec `42501` insufficient_privilege.
   *
   * ⚠️ **Colonnes NON fournies** — `id` (généré par la DB, UUID v4),
   *    `verification_status` (défaut `to_complete`), `verified_at`
   *    (null), `row_version` (trigger → 1), `created_at` /
   *    `updated_at` (triggers), `closed_*` (null), `is_marketplace_public`
   *    (défaut `false`), `is_featured` (défaut `false`), `sort_order`
   *    (défaut `0`), `marketplace_published_at` (null), `slug` /
   *    branding / theme (null/empty — renseignés via PATCH branding).
   *
   * ⚠️ **`fiscal_year_start_month`** — défaut 1 (janvier) si non
   *    fourni. Le CHECK DB `organizations_fiscal_year_start_check`
   *    couvre 1..12.
   *
   * ⚠️ **`base_currency` FK `currencies(code)`** — au lancement, seule
   *    `XAF` est active (D-019). Le service peut ajouter une
   *    validation `is_enabled=true` en amont.
   *
   * @param ctx   Contexte tenant (`ctx.userId` = créateur)
   * @param input Champs requis + optionnels (voir `CreateOrganizationSchema`)
   * @returns     La row créée (avec tous les triggers appliqués)
   * @throws      Error si l'INSERT ne retourne pas de ligne (anormal —
   *              bug de schéma ou de policy RLS)
   */
  async create(
    ctx: TenantContext,
    input: {
      id: string;
      kind: OrganizationKind;
      legalName: string;
      tradeName?: string | null;
      sector?: string | null;
      countryCode: string;
      region?: string | null;
      city?: string | null;
      address?: string | null;
      slug?: string | null;
      websiteUrl?: string | null;
      contactEmail?: string | null;
      contactPhone?: string | null;
      shortDescription?: string | null;
      longDescription?: string | null;
      logoUrl?: string | null;
      coverUrl?: string | null;
      loginHeroText?: string | null;
      loginBackgroundUrl?: string | null;
      theme?: ThemeDto;
      baseCurrency: string;
      createdBy: string;
      fiscalYearStartMonth?: number;
      requireDeclarationReview?: boolean;
      authorities: CreateOrganizationAuthorityDto[];
    },
  ): Promise<OrganizationsRow> {
    const row = await this.withTenant(ctx, async (query) => {
      await query.query(
        `INSERT INTO organizations
           (id, kind, legal_name, trade_name, sector, country_code, region, city,
            address, slug, website_url, contact_email, contact_phone,
            short_description, long_description, logo_url, cover_url,
            login_hero_text, login_background_url, theme, base_currency,
            created_by, fiscal_year_start_month, require_declaration_review)
         VALUES (
           $1, $2::organization_kind, $3, $4, $5, $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15, $16, $17, $18, $19, $20::jsonb, $21,
           $22, $23, $24
         )
         RETURNING id`,
        [
          input.id,
          input.kind,
          input.legalName,
          input.tradeName ?? null,
          input.sector ?? null,
          input.countryCode,
          input.region ?? null,
          input.city ?? null,
          input.address ?? null,
          input.slug ?? null,
          input.websiteUrl ?? null,
          input.contactEmail ?? null,
          input.contactPhone ?? null,
          input.shortDescription ?? null,
          input.longDescription ?? null,
          input.logoUrl ?? null,
          input.coverUrl ?? null,
          input.loginHeroText ?? null,
          input.loginBackgroundUrl ?? null,
          JSON.stringify(input.theme ?? {}),
          input.baseCurrency,
          input.createdBy,
          input.fiscalYearStartMonth ?? 1,
          input.requireDeclarationReview ?? false,
        ],
      );

      for (const authority of input.authorities) {
        await insertOrganizationAuthority(
          query,
          input.id,
          input.createdBy,
          authority,
        );
      }

      const { rows } = await query.query<OrganizationsRow>(
        `SELECT ${organizationSelectColumns('organizations')}
           FROM organizations
          WHERE organizations.id = $1`,
        [input.id],
      );
      return rows[0] ?? null;
    });
    if (!row) {
      throw new Error('organizations: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Met à jour partiellement le **profil fiscal** (PATCH
   * `/v1/organizations/:id`).
   *
   * ⚠️ **Whitelist stricte `PROFILE_COLUMNS`** — aucun autre champ
   *    n'est modifiable par cette méthode. Notamment :
   *    `isMarketplacePublic`, `isFeatured`, `sortOrder`, `slug`,
   *    `theme`, branding → méthodes dédiées (`setMarketplacePublished`,
   *    `updateFeature`, `updateBranding`). `verificationStatus` →
   *    orchestré par `VerifyIdentifierUseCase`. Immuables
   *    (`kind`, `countryCode`, `baseCurrency`) → jamais modifiables.
   *
   * ⚠️ **Body vide accepté** — un PATCH `{}` retourne la row courante
   *    (idempotence stricte). Pas de UPDATE inutile (`updated_at` non
   *    bumpé).
   *
   * ⚠️ **`updated_at = now()` explicite** — bien qu'un trigger
   *    `organizations_set_updated_at` existe, on le fait
   *    explicitement pour garantir la mise à jour même si le trigger
   *    est désactivé accidentellement (défense en profondeur).
   *
   * Les rattachements fiscaux sont modifiés dans `organization_authorities`
   * dans la même transaction que le profil. Un ancien rattachement primaire
   * est conservé comme historique mais marqué non primaire/déréférencé;
   * aucune affectation ni aucun identifiant historique n'est supprimé.
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'organisation
   * @param dto Champs à modifier (validés par `UpdateOrganizationSchema`)
   * @returns   La row mise à jour, ou `null` si l'org n'existe pas ou
   *            est fermée
   */
  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdateOrganizationDto,
  ): Promise<OrganizationsRow | null> {
    const setClauses: string[] = [];
    const params: unknown[] = [];
    const updatesAuthority = dto.taxAuthorityId !== undefined;
    const updatesCentre = dto.taxCentreId !== undefined;
    const addParam = (v: unknown): string => {
      params.push(v);
      return `$${params.length}`;
    };

    if (dto.taxCentreId && !dto.taxAuthorityId) {
      throw new Error(
        'OrganizationsRepository.update requires taxAuthorityId when taxCentreId is set',
      );
    }

    for (const [key, column] of Object.entries(PROFILE_COLUMNS)) {
      const value = (dto as Record<string, unknown>)[key];
      if (value !== undefined && column) {
        setClauses.push(`${column} = ${addParam(value)}`);
      }
    }

    if (setClauses.length === 0 && !updatesAuthority && !updatesCentre) {
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);
    return this.withTenant(ctx, async (q) => {
      const { rows: updatedOrganizations } = await q.query<{ id: string }>(
        `UPDATE organizations
            SET ${[...setClauses, 'updated_at = now()'].join(', ')}
          WHERE id = ${idParam}
            AND closed_at IS NULL
          RETURNING id`,
        params,
      );
      if (!updatedOrganizations[0]) {
        return null;
      }

      if (updatesAuthority) {
        const authorityId = dto.taxAuthorityId ?? null;
        await q.query(
          `UPDATE organization_identifiers
              SET is_primary = false
            WHERE is_primary
              AND organization_authority_id IN (
                SELECT id
                  FROM organization_authorities
                 WHERE organization_id = $1
                   AND is_primary
                   AND authority_id IS DISTINCT FROM $2::uuid
              )`,
          [id, authorityId],
        );

        await q.query(
          `UPDATE organization_authorities
              SET is_primary = false,
                  status = 'deregistered',
                  updated_at = now()
            WHERE organization_id = $1
              AND is_primary
              AND authority_id IS DISTINCT FROM $2::uuid`,
          [id, authorityId],
        );

        if (authorityId) {
          await q.query(
            `INSERT INTO organization_authorities
               (organization_id, authority_id, centre_id, is_primary)
             VALUES ($1, $2, $3, true)
             ON CONFLICT (organization_id, authority_id) DO UPDATE
               SET centre_id = CASE
                     WHEN $4::boolean THEN EXCLUDED.centre_id
                     ELSE organization_authorities.centre_id
                   END,
                   is_primary = true,
                   status = 'active',
                   updated_at = now()`,
            [id, authorityId, dto.taxCentreId ?? null, updatesCentre],
          );
        }
      } else if (updatesCentre) {
        await q.query(
          `UPDATE organization_authorities
              SET centre_id = $2,
                  updated_at = now()
            WHERE organization_id = $1
              AND is_primary`,
          [id, dto.taxCentreId ?? null],
        );
      }

      const { rows: result } = await q.query<OrganizationsRow>(
        `SELECT ${SELECT_COLUMNS}
           FROM organizations
          WHERE id = $1`,
        [id],
      );
      return result[0] ?? null;
    });
  }

  /**
   * Met à jour les **colonnes de branding** (PATCH
   * `/v1/organizations/:id/branding`). Whitelist stricte
   * `BRANDING_COLUMNS`.
   *
   * ⚠️ **`slug` dans la whitelist** — le branding peut changer le
   *    slug (URL publique). Un conflit d'unicité (slug déjà pris par
   *    une autre org active) → SQLSTATE 23505 → **409
   *    `marketplace.slug_taken`** via le filtre global.
   *
   * ⚠️ **`slug = null` interdit si org publiée** — CHECK DB
   *    `organizations_public_needs_slug` (`NOT is_marketplace_public
   *    OR slug IS NOT NULL`). Le service doit dépublier d'abord.
   *
   * ⚠️ **Body vide accepté** — un PATCH `{}` retourne la row courante
   *    (idempotence stricte).
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'organisation
   * @param dto Champs branding à modifier (validés par
   *            `UpdateOrganizationBrandingSchema`)
   * @returns   La row mise à jour, ou `null` si l'org n'existe pas ou
   *            est fermée
   */
  async updateBranding(
    ctx: TenantContext,
    id: string,
    dto: UpdateOrganizationBrandingDto,
  ): Promise<OrganizationsRow | null> {
    const setClauses: string[] = [];
    const params: unknown[] = [];
    const addParam = (v: unknown): string => {
      params.push(v);
      return `$${params.length}`;
    };

    for (const [key, column] of Object.entries(BRANDING_COLUMNS)) {
      const value = (dto as Record<string, unknown>)[key];
      if (value !== undefined) {
        setClauses.push(`${column} = ${addParam(value)}`);
      }
    }

    if (setClauses.length === 0) {
      return this.findById(ctx, id);
    }

    const idParam = addParam(id);
    return this.queryOne<OrganizationsRow>(
      ctx,
      `WITH updated AS (
         UPDATE organizations
            SET ${setClauses.join(', ')},
                updated_at = now()
          WHERE id = ${idParam}
            AND closed_at IS NULL
          RETURNING *
       )
       SELECT ${organizationSelectColumns('updated')}
         FROM updated`,
      params,
    );
  }

  /**
   * Bascule la **publication marketplace** (trigger
   * `organizations_marketplace_publish_guard` gère
   * `marketplace_published_at`).
   *
   * ⚠️ **Type `SetMarketplacePublishedDto` — SANS default** — voir
   *    JSDoc du type. `{ publish: true }` ne touche PAS la curation
   *    (`isFeatured`, `sortOrder`). `{ publish: true, isFeatured:
   *    true, sortOrder: 100 }` touche les deux en un round-trip.
   *
   * ⚠️ **Trigger `marketplace_published_at`** — ne fire QUE sur
   *    transition false → true (publication) ou true → false
   *    (dépublication). Un re-publish (déjà publiée) ne modifie PAS
   *    `marketplace_published_at` (via `COALESCE(marketplace_published_at,
   *    now())` dans le trigger). La date de PREMIÈRE publication est
   *    préservée à travers les cycles unpublish → publish.
   *
   * ⚠️ **Idempotence PostgreSQL** — un UPDATE sur une org déjà dans
   *    l'état cible :
   *      - affecte 1 ligne (PostgreSQL n'optimise PAS les UPDATE à
   *        valeur identique),
   *      - retourne la row via RETURNING,
   *      - bump `updated_at` (via `updated_at = now()` explicite),
   *      - bump `row_version` (trigger).
   *    Conséquence : le service peut retourner 200 même sur un no-op.
   *
   * ⚠️ **CHECK `organizations_public_needs_slug`** — `publish = true`
   *    sur une org dont `slug IS NULL` → 23514 → 422 via le filtre
   *    global. Le service doit poser le slug AVANT (voir
   *    `PublicationService.publish` qui appelle `updateBranding({slug})`
   *    puis `setMarketplacePublished({publish: true})`).
   *
   * @param ctx Contexte tenant
   * @param id  UUID de l'organisation
   * @param dto `{ publish, isFeatured?, sortOrder? }` — voir type
   * @returns   La row mise à jour, ou `null` si l'org n'existe pas ou
   *            est fermée
   */
  async setMarketplacePublished(
    ctx: TenantContext,
    id: string,
    dto: SetMarketplacePublishedDto,
  ): Promise<OrganizationsRow | null> {
    const params: unknown[] = [dto.publish];
    const sets = ['is_marketplace_public = $1', 'updated_at = now()'];

    if (dto.isFeatured !== undefined) {
      params.push(dto.isFeatured);
      sets.push(`is_featured = $${params.length}`);
    }
    if (dto.sortOrder !== undefined) {
      params.push(dto.sortOrder);
      sets.push(`sort_order = $${params.length}`);
    }

    params.push(id);
    const idParam = `$${params.length}`;

    return this.queryOne<OrganizationsRow>(
      ctx,
      `WITH updated AS (
         UPDATE organizations
            SET ${sets.join(', ')}
          WHERE id = ${idParam}
            AND closed_at IS NULL
          RETURNING *
       )
       SELECT ${organizationSelectColumns('updated')}
         FROM updated`,
      params,
    );
  }

  /**
   * Met à jour la **curation** (`isFeatured` et/ou `sortOrder`).
   * Endpoint `PATCH /v1/platform/organizations/:id/marketplace/feature`.
   *
   * ⚠️ **Méthode DÉDIÉE — pas de réutilisation de `update`** — la
   *    version précédente de `PlatformMarketplaceService` appelait
   *    `orgsRepo.update(ctx, id, { isFeatured, sortOrder })`, mais
   *    `update` utilise la whitelist `PROFILE_COLUMNS` (qui n'inclut
   *    NI `isFeatured` NI `sortOrder`) → no-op silencieux (retournait
   *    la row inchangée, mais le `findById` préalable du service
   *    aurait montré une modification… non appliquée). **Bug fixé**
   *    par cette méthode dédiée.
   *
   * ⚠️ **Scope `PlatformRoleGuard` + `platform.manage_marketplace`** —
   *    cette méthode est appelée UNIQUEMENT par
   *    `PlatformMarketplaceService.updateFeature`. L'org admin ne
   *    peut PAS s'auto-promouvoir.
   *
   * ⚠️ **Au moins un champ** — le DTO Zod `UpdateFeatureSchema.refine()`
   *    garantit `isFeatured !== undefined || sortOrder !== undefined`.
   *    Le check `sets.length === 0` est défensif (si un appelant
   *    contourne le Zod) : retourne la row courante sans UPDATE.
   *
   * ⚠️ **Idempotence** — no-op 200 sur valeurs identiques (le tuple
   *    est réécrit mais la valeur reste la même ; audit côté service
   *    trace la tentative).
   *
   * ⚠️ **Fonctionne sur orgs non publiées / fermées** — les flags
   *    sont stockés et prennent effet à la prochaine publication. Un
   *    admin peut préparer la curation en amont.
   *
   * ⚠️ **`WHERE closed_at IS NULL`** — refuse les orgs fermées. Un
   *    admin qui tente de featurer une org fermée reçoit `null` → 404
   *    via le service. Cohérent avec `update` / `updateBranding` /
   *    `setMarketplacePublished`.
   *
   * @param ctx Contexte plateforme (`PlatformRoleGuard`)
   * @param id  UUID de l'organisation
   * @param dto `{ isFeatured?, sortOrder? }` (validés par
   *            `UpdateFeatureSchema` — au moins un champ)
   * @returns   La row mise à jour, ou `null` si l'org n'existe pas ou
   *            est fermée
   */
  async updateFeature(
    ctx: TenantContext,
    id: string,
    dto: UpdateFeatureDto,
  ): Promise<OrganizationsRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (dto.isFeatured !== undefined) {
      params.push(dto.isFeatured);
      sets.push(`is_featured = $${params.length}`);
    }
    if (dto.sortOrder !== undefined) {
      params.push(dto.sortOrder);
      sets.push(`sort_order = $${params.length}`);
    }

    if (sets.length === 0) {
      // Défensif — le Zod `.refine()` interdit `{}` vide, mais un
      // appelant interne pourrait contourner. Retourne l'état courant
      // sans UPDATE inutile.
      return this.findById(ctx, id);
    }

    sets.push('updated_at = now()');
    params.push(id);
    const idParam = `$${params.length}`;

    return this.queryOne<OrganizationsRow>(
      ctx,
      `WITH updated AS (
         UPDATE organizations
            SET ${sets.join(', ')}
          WHERE id = ${idParam}
            AND closed_at IS NULL
          RETURNING *
       )
       SELECT ${organizationSelectColumns('updated')}
         FROM updated`,
      params,
    );
  }

  /**
   * Ferme logiquement une organisation (**soft-delete**). Endpoint
   * `DELETE /v1/organizations/:id`.
   *
   * ⚠️ **Terminal** — une fois fermée, l'org est définitivement
   *    inaccessible (RLS filtre `closed_at IS NULL`). Aucune
   *    réouverture supportée. Pour changer une colonne immuable, il
   *    faut fermer et recréer (traçabilité fiscale OHADA).
   *
   * ⚠️ **Cascade DB** — la fermeture révoque automatiquement :
   *    - `organization_identifiers` (trigger
   *      `organizations_close_identifiers` → `active = FALSE`).
   *    - invitations pending (trigger
   *      `organizations_close_pending_invitations` → révocation).
   *    Les memberships et grants restent en l'état (traçabilité) mais
   *    deviennent inaccessibles (RLS filtre les orgs fermées).
   *
   * ⚠️ **Idempotence NON garantie** — `WHERE closed_at IS NULL` →
   *    un second appel sur une org déjà fermée retourne `null` → 404
   *    via le service. Ce n'est PAS un no-op (contrairement à
   *    `softDisable` des autres modules) — c'est volontaire : fermer
   *    une org est une action TERMINALE qui ne doit pas être rejouée
   *    silencieusement.
   *
   * ⚠️ **`closedBy`** — UUID du user qui ferme. Passé explicitement
   *    (pas déduit de `ctx.userId`) pour permettre des cas
   *    d'administration (un admin qui ferme pour un autre user).
   *
   * ⚠️ **`closedReason` nullable** — motif optionnel (3–500 chars si
   *    fourni). Persisté dans `organizations.closed_reason` et
   *    journalisé dans `audit_events` (best-effort, côté contrôleur).
   *
   * @param ctx          Contexte tenant
   * @param id           UUID de l'organisation
   * @param closedBy     UUID du user qui ferme
   * @param closedReason Motif (3–500 chars) ou `null`
   * @returns            La row mise à jour (avec `closedAt` /
   *                     `closedBy` / `closedReason` non null), ou
   *                     `null` si introuvable / déjà fermée
   */
  async softClose(
    ctx: TenantContext,
    id: string,
    closedBy: string,
    closedReason: string | null,
  ): Promise<OrganizationsRow | null> {
    return this.queryOne<OrganizationsRow>(
      ctx,
      `WITH updated AS (
         UPDATE organizations
            SET closed_at     = now(),
                closed_by     = $1,
                closed_reason = $2,
                updated_at    = now()
          WHERE id = $3
            AND closed_at IS NULL
          RETURNING *
       )
       SELECT ${organizationSelectColumns('updated')}
         FROM updated`,
      [closedBy, closedReason, id],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS PRIVÉS — pagination
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Tronque `rows` à `limit` et calcule le `nextCursor` pour le tri
   * **`(created_at DESC, id DESC)`** standard (utilisé par `list` et
   * `listPlatformOrgs`).
   *
   * ⚠️ **Sémantique "fetch N+1"** — `rows` contient au plus
   *    `limit + 1` éléments. Si `rows.length > limit`, on tronque et
   *    on encode un curseur avec le dernier élément retourné.
   *
   * ⚠️ **Curseur basé sur le DERNIER élément RETOURNÉ** — pas sur le
   *    `limit + 1`-ième. La page suivante commencera strictement
   *    après ce dernier élément.
   *
   * ⚠️ **Utilise `encodeCursor`** (helper standard de
   *    `common/pagination/cursor.ts`) — format base64url `{createdAt,
   *    id}`. Pas de helper custom : ce tri est standard.
   *
   * @param rows  Rows brutes (avec `limit + 1` élément possible)
   * @param limit Limite demandée par le client
   * @returns     `{ rows: pageRows, nextCursor }` — `nextCursor` null
   *              si dernière page
   */
  private paginateByCreatedAt(
    rows: OrganizationsRow[],
    limit: number,
  ): { rows: OrganizationsRow[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id })
        : null;
    return { rows: pageRows, nextCursor };
  }

  /**
   * Tronque `rows` à `limit` et calcule le `nextCursor` pour le tri
   * **`(is_featured DESC, sort_order ASC, id ASC)`** mixed-direction
   * (utilisé par `listPublic`).
   *
   * ⚠️ **Curseur 3-tuple custom** — `encodeOrganizationCursor` (helper
   *    local au module). Format base64url `{f, so, i}`.
   *
   * ⚠️ **Mixed-direction keyset** — la sémantique `(is_featured DESC,
   *    sort_order ASC, id ASC)` ne peut PAS utiliser de row-value
   *    comparison standard. Le décodage du curseur (côté next page)
   *    reconstruit la clause explicite `(is_featured < $f) OR
   *    (is_featured = $f AND (sort_order, id) > ($so, $i))`.
   *
   * @param rows  Rows publiques (avec `limit + 1` élément possible)
   * @param limit Limite demandée par le client
   * @returns     `{ rows: pageRows, nextCursor }` — `nextCursor` null
   *              si dernière page
   */
  private paginatePublicOrgs(
    rows: PublicOrganizationRow[],
    limit: number,
  ): { rows: PublicOrganizationRow[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeOrganizationCursor(last.isFeatured, last.sortOrder, last.id)
        : null;
    return { rows: pageRows, nextCursor };
  }
}
