/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table `organizations` —
 * **module canonique unique** pour toutes les opérations touchant à
 * l'organisation : profil fiscal, branding, publication marketplace,
 * marketplace publique (listing / fiche / lookup), et modération
 * plateforme (curation + force-unpublish).
 *
 * ⚠️ **Périmètre consolidé — 5 zones dans un seul fichier** :
 *
 *    1. **Admin org** (`/v1/organizations/:id`, authentifié) — CRUD du
 *       profil fiscal + branding (logo, cover, theme, hero). Guards :
 *       `SessionGuard` + `OrganizationGuard` + `PermissionsGuard`.
 *
 *    2. **Publication marketplace** (org admin, `/v1/organizations/:id/
 *       marketplace/publish|unpublish`) — l'org admin flippe son propre
 *       flag `isMarketplacePublic` et pose / conserve son `slug`.
 *
 *    3. **Marketplace publique** (`/v1/organizations`,
 *       `@Public()`) — listing des orgs publiées + fiche par slug +
 *       lookup léger (pages de login). Lecture via
 *       `v_public_organizations` (migration 0024).
 *
 *    4. **Modération plateforme** (`/v1/platform/organizations/:id/
 *       marketplace/*`, `PlatformRoleGuard`) — l'admin plateforme liste
 *       toutes les orgs, feature et force-unpublish n'importe quelle org.
 *
 *    5. **Create / List admin** — `POST /v1/organizations` (création) et
 *       `GET /v1/organizations` (liste admin plateforme
 *       `platform.manage_users`). Conserve le comportement legacy.
 *
 * ⚠️ **Zod = source de vérité runtime.** `ZodValidationPipe` valide
 *    avec les schémas ; les classes `Request`/`Response` ne servent
 *    qu'à la génération OpenAPI (`@ApiBody` / `@ApiResponse`). Tous les
 *    corps Zod sont `.strict()` — un champ inconnu → 400
 *    `VALIDATION_ERROR`.
 *
 * ⚠️ **Immuables après création** : `kind`, `countryCode`,
 *    `baseCurrency`. Ces trois champs ne figurent dans AUCUN schéma
 *    `Update`. Pour les modifier : fermer et recréer l'organisation
 *    (traçabilité fiscale OHADA — la devise, le pays et la nature
 *    juridique déterminent les obligations déclaratives).
 *
 * ⚠️ **Scopes de `isFeatured` / `sortOrder`** :
 *    - `isFeatured` / `sortOrder` sont **contrôlés par la plateforme**
 *      (curation éditoriale). L'org admin ne peut PAS s'auto-promouvoir.
 *      Uniquement modifiables via
 *      `PATCH /v1/platform/organizations/:id/marketplace/feature`.
 *    - `isMarketplacePublic` et `slug` sont **contrôlés par l'org admin**
 *      via `POST /v1/organizations/:id/marketplace/publish|unpublish`.
 *
 * ⚠️ **`rowVersion` n'est jamais accepté en écriture** — les mutations
 *    admin sont rares et sérialisées par `AuditInterceptor` (pas de
 *    verrou optimiste sur cette table). Il est exposé en lecture seule
 *    dans `OrganizationResponse` pour permettre au frontend de détecter
 *    une modification concurrente (affichage seulement).
 *
 * ⚠️ **URLs d'images** — les téléversements retournent une URL publique
 *    Supabase Storage. Les environnements déployés doivent utiliser HTTPS ;
 *    seule l'URL publique du bucket Supabase local est acceptée en HTTP.
 *    Le site web reste toujours en HTTPS.
 *
 * ⚠️ **`contactEmail`** — normalisé `.toLowerCase()` + regex minimale
 *    alignée sur `organizations_contact_email_check`.
 *
 * ⚠️ **`contactPhone`** — format **E.164** strict
 *    (`+[1-9][0-9]{7,14}`), aligné sur
 *    `organizations_contact_phone_check`.
 *
 * ⚠️ **`theme`** — objet JSONB validé côté Zod (couleurs hex 6 digits,
 *    enums `fontFamily` / `borderRadius`). Le CHECK DB
 *    (`organizations_theme_check`) ne vérifie QUE
 *    `jsonb_typeof(theme) = 'object'` et `pg_column_size(theme) ≤ 4096`.
 *    La validation sémantique vit dans Zod — la table reste agnostique,
 *    le contrat API est strict.
 *
 * ⚠️ **`PublicCatalogItemSummary`** — DTO **dupliqué** depuis
 *    `marketplace/catalog-items/catalog-items.dto.ts` (12 champs
 *    strictement identiques). Choix volontaire : le module
 *    `organizations` ne dépend PAS du module `marketplace/catalog-items`
 *    (isolation cross-feature). Les deux DTOs DOIVENT rester alignés
 *    (test anti-régression partagé à maintenir).
 *
 * ⚠️ **Pas de `isFeatured` / `sortOrder` dans les schémas de
 *    publication** — ces champs sont modifiables uniquement par la
 *    plateforme via `UpdateFeatureSchema`. L'org admin ne peut pas
 *    s'auto-promouvoir (séparation des pouvoirs).
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *   - `class-transformer` (`@Type` pour `ValidateNested`)
 *   - `apps/api/src/features/auth/auth.dto.ts` (`OrganizationContextDto`)
 *   - `apps/api/src/features/organizations/fiscal-years/fiscal-years.dto.ts`
 *     (`FiscalYearResponse`)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (create + enums `organization_kind`,
 *     `verification_status`)
 *   - `0013_cemac_multicountry` (countryCode, baseCurrency)
 *   - `0024_organization_marketplace` (slug, isMarketplacePublic,
 *     isFeatured, sortOrder, marketplacePublishedAt, branding fields,
 *     theme JSONB, hero login, index slug, trigger publication guard)
 */

import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsBooleanString,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { FiscalYearResponse } from './fiscal-years/fiscal-years.dto';
import {
  CreateOrganizationAuthorityRequest,
  CreateOrganizationAuthoritiesSchema,
  OrganizationAuthoritySummary,
} from './authorities/authorities.dto';

/**
 * Métadonnées renvoyées après le téléversement d'une image d'organisation.
 * L'URL est l'adresse publique durable de Supabase Storage.
 */
export class OrganizationAssetResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Identifiant du fichier.' })
  id!: string;

  @ApiProperty({ description: 'Nom d’origine affiché dans le formulaire.' })
  name!: string;

  @ApiProperty({ description: 'Taille du fichier en octets.' })
  size!: number;

  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  mimeType!: string;

  @ApiProperty({
    format: 'uri',
    description:
      'URL publique durable de Supabase Storage (HTTPS déployé ; HTTP pour Supabase local).',
  })
  url!: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES (regexes, énumérations, bornes)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Regex slug d'organisation — alignée sur `organizations_slug_check`
 * (migration 0024).
 *
 * Format : commence par `[a-z0-9]`, suivi de 1 à 60 caractères
 * `[a-z0-9-]`, termine par `[a-z0-9]` (pas de tiret en fin). Longueur
 * totale **3 à 62 caractères**.
 *
 * ⚠️ **Minuscules uniquement** — un slug `Acme-CM` serait ambigu dans
 *    les URLs (DNS est case-insensitive, mais le path HTTP ne l'est
 *    pas — `/login/Acme-CM` ≠ `/login/acme-cm`).
 *
 * ⚠️ **Pas d'underscore** (contrairement aux codes catégories /
 *    attributs) — le slug est un **identifiant public** (URL), où le
 *    tiret est la convention (kebab-case). Les codes programmatiques
 *    utilisent underscore (snake_case). Distinction volontaire.
 *
 * @example
 *   'acme-cm'      ✓
 *   'a-b'          ✓
 *   'atelier-nguemo' ✓
 *   'Acme-CM'      ✗ (majuscules)
 *   '-acme'        ✗ (tiret en début)
 *   'acme-'        ✗ (tiret en fin)
 *   'a'            ✗ (2 chars — min 3)
 *   'acme_cm'      ✗ (underscore)
 */
export const ORG_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/;

/** Longueur minimale du slug (incluse) — 3 caractères. */
export const ORG_SLUG_MIN = 3;

/** Longueur maximale du slug (incluse) — 62 caractères. */
export const ORG_SLUG_MAX = 62;

/**
 * Regex email de contact — alignée sur
 * `organizations_contact_email_check` (migration 0024).
 *
 * Volontairement minimaliste (RFC 5322 complet est trop permissif pour
 * une validation d'entrée : il accepte des emails que personne
 * n'utilise en pratique et qui passent rarement les filtres anti-spam).
 *
 * Format : `local@domain.tld`. Pas de `\s`, au moins un `.` dans le
 * domaine.
 */
export const ORG_EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Regex téléphone E.164 — alignée sur
 * `organizations_contact_phone_check` (migration 0024).
 *
 * Format : `+` obligatoire, premier chiffre 1–9 (pas de 0 — les
 * numéros commencent toujours par un indicatif pays non-nul), longueur
 * totale 8 à 15 chiffres après le `+`.
 *
 * @example
 *   '+237655000000'  ✓
 *   '+33612345678'   ✓
 *   '237655000000'   ✗ (pas de +)
 *   '+0123456789'    ✗ (commence par 0)
 */
export const ORG_PHONE_E164_REGEX = /^\+[1-9][0-9]{7,14}$/;

/**
 * Préfixe HTTPS — utilisé par Zod pour valider les URLs de site web.
 *
 * PostgreSQL ne sait pas valider `https://` avec un regex simple sans
 * index trigram, on délègue au CHECK `~ '^https://'` côté DB
 * (`organizations_website_url_check`, migration 0024). Zod échoue plus tôt
 * avec un message UX clair.
 */
export const ORG_HTTPS_URL_REGEX = /^https:\/\//;

/** Keeps enough room for four full sector labels without limiting by their display length. */
export const MAX_ORGANIZATION_SECTOR_LENGTH = 512;

/**
 * URL d'image d'organisation : HTTPS en environnement déployé, ou URL
 * HTTP du bucket public Supabase local en développement uniquement.
 */
export const ORG_IMAGE_URL_REGEX =
  /^(?:https:\/\/[^/]+\/storage\/v1\/object\/public\/guc-organization-assets\/|http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]+)?\/storage\/v1\/object\/public\/guc-organization-assets\/)/;

/**
 * Regex code pays ISO 3166-1 alpha-2 (uppercase).
 *
 * Utilisé par les filtres `countryCode` de tous les listings (admin,
 * public, plateforme). Détermine les obligations fiscales et la devise
 * par défaut à la création.
 */
export const COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;

/**
 * Enum PostgreSQL `organization_kind` (migration 0003).
 *
 * - `individual`    : personne physique. `legalName` = nom de la
 *                     personne (donnée personnelle — attention RGPD
 *                     si publiée).
 * - `legal_entity`  : personne morale. `legalName` = dénomination
 *                     sociale (immuable — changement = nouvelle
 *                     entité juridique).
 *
 * ⚠️ **Immuable après création.** Modifier ce champ changerait les
 *    obligations fiscales et comptables de l'organisation (interdit).
 *    Pour changer : fermer l'organisation et en recréer une.
 */
export const ORGANIZATION_KINDS = ['individual', 'legal_entity'] as const;
export type OrganizationKind = (typeof ORGANIZATION_KINDS)[number];

/**
 * Enum PostgreSQL `verification_status` (migration 0003).
 *
 * - `to_complete`      : dossier à compléter (défaut à la création).
 * - `in_verification`  : contrôle en cours (review manuelle ou API).
 * - `verified`         : vérifié — `verifiedAt` non null (contrainte DB).
 * - `to_correct`       : éléments à corriger après un contrôle en échec.
 * - `suspended`        : accès suspendu (fraude suspectée, décision
 *                        admin plateforme).
 *
 * ⚠️ **Transitions contrôlées** par le trigger
 *    `organizations_verification_transition` via la table
 *    `state_transitions`. Ce module ne modifie JAMAIS ce champ
 *    directement — `VerifyIdentifierUseCase` (Vague 4) orchestre la
 *    transition.
 */
export const VERIFICATION_STATUSES = [
  'to_complete',
  'in_verification',
  'verified',
  'to_correct',
  'suspended',
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/**
 * Familles de polices acceptées dans le thème JSONB (migration 0024).
 *
 * Les valeurs correspondent aux polices installées côté web
 * (`apps/web/app/fonts`). Ajouter une police ici SANS l'installer côté
 * web produirait un fallback silencieux — synchroniser les deux.
 */
export const THEME_FONT_FAMILIES = [
  'inter',
  'manrope',
  'geist',
  'system-ui',
] as const;
export type ThemeFontFamily = (typeof THEME_FONT_FAMILIES)[number];

/**
 * Valeurs de `borderRadius` acceptées dans le thème JSONB. Correspondent
 * aux tokens de design côté web :
 *   - `none` : pas d'arrondi (angles droits).
 *   - `sm`   : arrondi léger (2–4 px).
 *   - `md`   : arrondi moyen (6–8 px) — défaut visuel.
 *   - `lg`   : arrondi marqué (12–16 px).
 *   - `full` : pilule (9999 px — boutons pill).
 */
export const THEME_BORDER_RADII = ['none', 'sm', 'md', 'lg', 'full'] as const;
export type ThemeBorderRadius = (typeof THEME_BORDER_RADII)[number];

/**
 * Bornes de `sortOrder` pour la curation plateforme.
 *
 * PostgreSQL `smallint` accepte `-32768..32767`, mais l'API restreint
 * à `0..32767` (ordre d'affichage positif — petites valeurs en tête).
 * Un admin plateforme peut réordonner sans risquer un overflow.
 */
export const SORT_ORDER_MIN = 0;
export const SORT_ORDER_MAX = 32767;

/**
 * Bornes du motif de force-unpublish (3–500 chars après trim).
 *
 * Motif obligatoire (contrairement à l'org admin qui peut dépublier
 * sans motif). Un admin plateforme qui retire une org DOIT documenter
 * la décision — traçabilité conformité (contenu illicite, fraude,
 * décision légale).
 */
export const FORCE_UNPUBLISH_REASON_MIN = 3;
export const FORCE_UNPUBLISH_REASON_MAX = 500;

/**
 * Plafonds de pagination — **3 contextes distincts**.
 *
 * - **Admin plateforme** (`GET /v1/organizations`) : 200 max, 50
 *   défaut. Un admin peut charger beaucoup pour audit / migration
 *   manuelle.
 * - **Public marketplace** (`GET /v1/organizations`) :
 *   100 max, 20 défaut. Payload léger — pas de N+1.
 * - **Modération plateforme** (`GET /v1/platform/organizations/
 *   marketplace`) : 100 max, 50 défaut. Filtres de modération + audit.
 */
export const ADMIN_ORGS_LIMIT_MAX = 200;
export const ADMIN_ORGS_LIMIT_DEFAULT = 50;

export const MARKETPLACE_PUBLIC_ORGS_LIMIT_MAX = 100;
export const MARKETPLACE_PUBLIC_ORGS_LIMIT_DEFAULT = 20;

/**
 * Plafonds du catalogue embarqué dans la fiche org publique
 * (`PublicOrganizationDetails.catalogItems`). Limite dure : 50 — au-delà,
 * le client doit appeler `GET /v1/marketplace/catalog-items` (listing
 * dédié paginé).
 */
export const MARKETPLACE_DETAILS_CATALOG_MAX = 50;
export const MARKETPLACE_DETAILS_CATALOG_DEFAULT = 30;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — PROFIL FISCAL / BRANDING / SOFT-CLOSE (admin org)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Thème JSONB des pages de connexion personnalisées (migration 0024).
 *
 * Toutes les clés sont optionnelles. Le frontend applique les valeurs
 * par défaut si absentes :
 *   - `primaryColor` : GUC bleu `#2563eb`.
 *   - `secondaryColor` : `#1e40af`.
 *   - `accentColor` : `#10b981` (vert).
 *   - `fontFamily` : `inter`.
 *   - `borderRadius` : `md`.
 *
 * Un objet vide `{}` correspond au branding neutre.
 *
 * ⚠️ Le CHECK DB (`organizations_theme_check`) ne valide QUE le type
 *    JSONB (`jsonb_typeof = 'object'`) et la taille
 *    (`pg_column_size ≤ 4096`). La validation sémantique (hex colors,
 *    enums polices / radius) vit **ici, dans Zod** — c'est volontaire :
 *    la table reste agnostique, le contrat API est strict. Un thème
 *    avec `primaryColor: 'red'` serait accepté par PostgreSQL mais
 *    refusé côté API.
 *
 * @example
 *   {
 *     primaryColor: '#2563eb',
 *     fontFamily: 'inter',
 *     borderRadius: 'md'
 *   }
 */
export const ThemeSchema = z
  .object({
    primaryColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hex 6 digits attendue')
      .optional(),
    secondaryColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hex 6 digits attendue')
      .optional(),
    accentColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hex 6 digits attendue')
      .optional(),
    fontFamily: z.enum(THEME_FONT_FAMILIES).optional(),
    borderRadius: z.enum(THEME_BORDER_RADII).optional(),
  })
  .strict();

export type ThemeDto = z.infer<typeof ThemeSchema>;

/**
 * Corps de `PATCH /v1/organizations/:id` — mise à jour partielle du
 * profil fiscal de base.
 *
 * Tous les champs sont optionnels : un `PATCH` avec `{}` retourne 200
 * et l'état inchangé (idempotence stricte). Les colonnes non fournies
 * ne sont PAS touchées (`COALESCE`-like via UPDATE dynamique dans le
 * repo).
 *
 * ⚠️ **Champs immuables absents** : `kind`, `countryCode`,
 *    `baseCurrency`, `createdBy` — aucune colonne correspondante dans
 *    le schéma `Update`. Une tentative de les passer → 400
 *    `VALIDATION_ERROR` (`.strict()` refuse les champs inconnus).
 *
 * ⚠️ **`taxCentreId` sans `taxAuthorityId`** : refusé par le CHECK
 *    `organizations_tax_centre_needs_authority`. Le Zod ne peut pas
 *    détecter ce cas isolément (il faut connaître l'état actuel de la
 *    ligne) — le service vérifie avant l'UPDATE via un SELECT.
 *
 * ⚠️ **`fiscalYearStartMonth` 1..12** — le CHECK DB
 *    `organizations_fiscal_year_start_check` couvre la même plage, mais
 *    Zod échoue plus tôt avec un message clair.
 */
export const UpdateOrganizationSchema = z
  .object({
    legalName: z.string().trim().min(2).max(250).optional(),
    tradeName: z.string().trim().min(1).max(250).nullable().optional(),
    sector: z
      .string()
      .trim()
      .max(MAX_ORGANIZATION_SECTOR_LENGTH)
      .nullable()
      .optional(),
    region: z.string().trim().max(120).nullable().optional(),
    city: z.string().trim().max(120).nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
    requireDeclarationReview: z.boolean().optional(),
    taxAuthorityId: z.uuid().nullable().optional(),
    taxCentreId: z.uuid().nullable().optional(),
  })
  .strict();

export type UpdateOrganizationDto = z.infer<typeof UpdateOrganizationSchema>;

/**
 * Corps de `PATCH /v1/organizations/:id/branding` — branding visuel
 * (logo, cover, website, contact) et personnalisation des pages de
 * connexion (hero, fond, thème).
 *
 * ⚠️ **`slug`** : si fourni et déjà pris par une autre organisation
 *    active, l'index unique `organizations_slug_key` renvoie SQLSTATE
 *    23505 → le filtre global le mappe en **409 `marketplace.slug_taken`**.
 *
 *    ⚠️ **`slug` null interdit si `isMarketplacePublic = true`** —
 *    CHECK `organizations_public_needs_slug` (`NOT is_marketplace_public
 *    OR slug IS NOT NULL`). Pour retirer le slug, d'abord dépublier via
 *    `POST /:id/marketplace/unpublish`.
 *
 * ⚠️ **URLs** — le site web doit être HTTPS ; les images doivent être
 *    des URLs publiques Supabase Storage. Seul le bucket public Supabase
 *    local peut utiliser HTTP pendant le développement.
 *
 * ⚠️ **`contactEmail` normalisé `.toLowerCase()`** — la casse est
 *    significative dans la partie locale de l'email selon la RFC 5321,
 *    mais en pratique tous les providers modernes la traitent comme
 *    case-insensitive. Normaliser évite les doublons apparents.
 *
 * ⚠️ **`theme` nullable** — passer `null` réinitialise le thème au
 *    branding neutre (objet vide côté web).
 */
export const UpdateOrganizationBrandingSchema = z
  .object({
    slug: z.string().regex(ORG_SLUG_REGEX).nullable().optional(),
    logoUrl: z.string().regex(ORG_IMAGE_URL_REGEX).nullable().optional(),
    coverUrl: z.string().regex(ORG_IMAGE_URL_REGEX).nullable().optional(),
    websiteUrl: z.string().regex(ORG_HTTPS_URL_REGEX).nullable().optional(),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .regex(ORG_EMAIL_REGEX)
      .nullable()
      .optional(),
    contactPhone: z.string().regex(ORG_PHONE_E164_REGEX).nullable().optional(),
    shortDescription: z.string().trim().max(200).nullable().optional(),
    longDescription: z.string().max(20_000).nullable().optional(),
    loginHeroText: z.string().trim().max(300).nullable().optional(),
    loginBackgroundUrl: z
      .string()
      .regex(ORG_IMAGE_URL_REGEX)
      .nullable()
      .optional(),
    theme: ThemeSchema.nullable().optional(),
  })
  .strict();

export type UpdateOrganizationBrandingDto = z.infer<
  typeof UpdateOrganizationBrandingSchema
>;

/**
 * Corps de `DELETE /v1/organizations/:id` — soft-close avec motif
 * optionnel.
 *
 * ⚠️ **Terminal** — une fois fermée, l'organisation est définitivement
 *    inaccessible (RLS filtre `closed_at IS NULL`). Aucune réouverture
 *    n'est supportée (pour changer de nature juridique ou de devise, il
 *    faut fermer et recréer).
 *
 * ⚠️ **`reason` optionnel** (3–500 chars) — persisté dans
 *    `organizations.closed_reason` et journalisé dans `audit_events`.
 *    Un admin plateforme peut forcer la fermeture avec motif obligatoire
 *    via un endpoint distinct (hors périmètre de ce DTO).
 *
 * ⚠️ **Cascade DB** — la fermeture révoque automatiquement :
 *    - `organization_identifiers` (trigger `organizations_close_identifiers`)
 *    - invitations pending (trigger `organizations_close_pending_invitations`)
 *    Les memberships et grants restent en l'état (traçabilité) mais
 *    deviennent inaccessibles (RLS filtre les orgs fermées).
 *
 * ⚠️ **Libération du slug** — l'index partiel
 *    `organizations_slug_key UNIQUE (slug) WHERE slug IS NOT NULL
 *    AND closed_at IS NULL` exclut les orgs fermées. Le slug d'une org
 *    fermée peut être repris par une nouvelle org active.
 */
export const SoftCloseOrganizationSchema = z
  .object({
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

export type SoftCloseOrganizationDto = z.infer<
  typeof SoftCloseOrganizationSchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — PUBLICATION MARKETPLACE (org admin)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/organizations/:id/marketplace/publish` — publie
 * l'organisation dans la marketplace publique avec un slug URL-safe.
 *
 * ⚠️ **Slug obligatoire** — pas d'auto-génération côté serveur. Un slug
 *    dérivé automatiquement du `displayName` (« Acme Distribution » →
 *    « acme-distribution ») serait fragile (collisions, longueur,
 *    caractères non-ASCII). Le frontend peut **suggérer** un slug dans
 *    l'UI (dérivé + édition manuelle), mais le client envoie la valeur
 *    finale.
 *
 * ⚠️ **Idempotence** — re-publier avec le même slug = no-op 200
 *    (aucune mutation, aucune erreur). Publier avec un slug différent =
 *    UPDATE (change l'URL publique, casse les liens externes — avertir
 *    UI).
 *
 * ⚠️ **Conflit cross-org** — slug déjà pris par une autre org active
 *    → 409 `marketplace.slug_taken` (SQLSTATE 23505 filtre global).
 *    Les orgs fermées libèrent leur slug.
 *
 * ⚠️ **Trigger `marketplace_published_at`** — maintenu automatiquement
 *    via `COALESCE(marketplace_published_at, now())`. Sur transition
 *    `false → true`, la colonne est SET à `now()`. Sur re-publish
 *    (déjà published), le trigger ne se déclenche pas (pas de
 *    transition).
 *
 * @example
 *   { slug: 'acme-cm' }
 */
export const PublishMarketplaceSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(ORG_SLUG_MIN, `Slug trop court (min ${ORG_SLUG_MIN} chars)`)
      .max(ORG_SLUG_MAX, `Slug trop long (max ${ORG_SLUG_MAX} chars)`)
      .regex(
        ORG_SLUG_REGEX,
        'Slug URL-safe attendu (minuscules, chiffres, tirets ; ' +
          'commence et termine par alphanumérique)',
      ),
  })
  .strict();

export type PublishMarketplaceDto = z.infer<typeof PublishMarketplaceSchema>;

/**
 * Corps de `POST /v1/organizations/:id/marketplace/unpublish` — retire
 * l'organisation de la marketplace publique.
 *
 * ⚠️ **Objet vide** — `.strict()` refuse tout body non-vide. Envoyer
 *    `{ "foo": "bar" }` à `/unpublish` retourne 400
 *    `VALIDATION_ERROR`. Empêche les clients de croire qu'ils peuvent
 *    passer un motif de retrait (réservé au force-unpublish plateforme).
 *
 * ⚠️ **Slug CONSERVÉ** — `organizations.slug` reste en base.
 *    Conséquences :
 *      - Re-publication possible avec le même slug (l'UI peut
 *        pré-remplir depuis le state actuel).
 *      - Le slug reste **réservé** (index partiel sur `slug IS NOT
 *        NULL`) — aucune autre org ne peut le prendre tant que l'org
 *        n'est pas fermée.
 *      - CHECK `organizations_public_needs_slug` satisfaite (`NOT
 *        false OR ... = TRUE`).
 *
 *    Si on voulait libérer le slug à la dépublication, il faudrait un
 *    endpoint séparé (`POST /:id/marketplace/release-slug`) et une
 *    migration pour drop la CHECK. Hors périmètre V1.
 *
 * ⚠️ **Idempotence** — unpublish sur org déjà unpublished = no-op 200
 *    (aucune mutation, aucune erreur).
 *
 * ⚠️ **Le `reason` n'est PAS accepté** — la dépublication par l'org
 *    admin est une action libre (pas d'audit de motif). Le retrait forcé
 *    par un admin plateforme utilise
 *    `POST /v1/platform/organizations/:id/marketplace/unpublish` avec
 *    `ForceUnpublishSchema` (motif obligatoire 3–500 chars).
 */
export const UnpublishMarketplaceSchema = z.object({}).strict();

export type UnpublishMarketplaceDto = z.infer<
  typeof UnpublishMarketplaceSchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — MARKETPLACE PUBLIQUE (@Public())
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres de `GET /v1/organizations` — listing public des
 * organisations publiées.
 *
 * ⚠️ **Aucun filtre `includeClosed`** — la vue `v_public_organizations`
 *    (migration 0024) filtre déjà `closed_at IS NULL AND
 *    is_marketplace_public = TRUE`. Les organisations fermées ou non
 *    publiées ne sont JAMAIS retournées, quelle que soit la query.
 *
 * ⚠️ **`featured`** :
 *    - `true` → restreint aux orgs `is_featured = TRUE`.
 *    - `false` (défaut) → inclut tout (avec featured en premier grâce
 *      au tri `is_featured DESC`).
 *
 * ⚠️ **Tri marketplace** — `(is_featured DESC, sort_order ASC, id ASC)`.
 *    Le premier critère met en avant les orgs `is_featured = TRUE`
 *    (curation plateforme), puis `sort_order` (contrôle admin fin),
 *    puis `id` (tie-breaker stable pour keyset).
 *
 * ⚠️ **Pagination keyset** — curseur opaque base64url encodant
 *    `(is_featured, sort_order, id)`. Le mixed-direction (DESC/ASC/ASC)
 *    utilise une clause `(is_featured < $1) OR (is_featured = $1 AND
 *    (sort_order, id) > ($2, $3))` — PostgreSQL accepte `boolean <
 *    boolean` (`false < true`).
 *
 * ⚠️ **`search`** — ILIKE trigram sur `display_name` (= `COALESCE(
 *    trade_name, legal_name)`). Pas de recherche dans
 *    `long_description` (contenu marketing non structuré, pas d'index).
 */
export const ListMarketplaceOrganizationsQuerySchema = z
  .object({
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).optional(),
    featured: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),
    search: z.string().trim().min(1).max(100).optional(),
    cursor: z.string().max(500).optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MARKETPLACE_PUBLIC_ORGS_LIMIT_MAX)
      .default(MARKETPLACE_PUBLIC_ORGS_LIMIT_DEFAULT),
  })
  .strict();

export type ListMarketplaceOrganizationsQuery = z.infer<
  typeof ListMarketplaceOrganizationsQuerySchema
>;

/**
 * Filtres de `GET /v1/organizations/:slug` — fiche
 * détaillée d'une organisation publiée.
 *
 * ⚠️ **`includeCatalogItems` défaut `true`** — un visiteur qui ouvre la
 *    fiche d'une org s'attend à voir ses produits. Passer `false` pour
 *    alléger la réponse (breadcrumb, aperçu, footer).
 *
 * ⚠️ **`catalogItemLimit` bornée 1..50** — plafond dur pour éviter
 *    qu'un visiteur ne tire 500 articles d'un coup. Au-delà, la page
 *    catalogue dédiée prend le relais.
 */
export const GetMarketplaceOrganizationDetailsQuerySchema = z
  .object({
    includeCatalogItems: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(true),
    catalogItemLimit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MARKETPLACE_DETAILS_CATALOG_MAX)
      .default(MARKETPLACE_DETAILS_CATALOG_DEFAULT),
  })
  .strict();

export type GetMarketplaceOrganizationDetailsQuery = z.infer<
  typeof GetMarketplaceOrganizationDetailsQuerySchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — MODÉRATION PLATEFORME (PlatformRoleGuard)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `PATCH /v1/platform/organizations/:id/marketplace/feature` —
 * mise en avant (`isFeatured`) et/ou ordre (`sortOrder`).
 *
 * ⚠️ **Au moins un champ requis** — `.refine()` refuse `{}` vide
 *    (400 `VALIDATION_ERROR`). Évite un PATCH inutile qui écrirait un
 *    événement d'audit sans effet.
 *
 * ⚠️ **Idempotent** — envoyer `{ isFeatured: true }` sur une org déjà
 *    `isFeatured = true` → no-op 200 (repo `update` idempotent). L'audit
 *    est écrit quand même (tentative tracée).
 *
 * ⚠️ **Fonctionne sur org non publiée / fermée** — les flags sont
 *    stockés et prennent effet à la prochaine publication. Un admin
 *    peut préparer la curation en amont (feature une org qui sera
 *    publiée la semaine prochaine).
 *
 * ⚠️ **`sortOrder` combine avec `isFeatured DESC`** — les orgs
 *    featured d'abord (triées par `sortOrder` asc), puis les autres
 *    (triées par `sortOrder` asc). `{ isFeatured: false, sortOrder: 50 }`
 *    est valide (org non-featured mais ordre 50 dans le groupe
 *    non-featured).
 */
export const UpdateFeatureSchema = z
  .object({
    isFeatured: z.boolean().optional(),
    sortOrder: z
      .number()
      .int()
      .min(SORT_ORDER_MIN)
      .max(SORT_ORDER_MAX)
      .optional(),
  })
  .strict()
  .refine((d) => d.isFeatured !== undefined || d.sortOrder !== undefined, {
    message: 'Au moins un champ (isFeatured ou sortOrder) est requis',
    path: [],
  });

export type UpdateFeatureDto = z.infer<typeof UpdateFeatureSchema>;

/**
 * Corps de `POST /v1/platform/organizations/:id/marketplace/unpublish` —
 * retrait forcé avec motif obligatoire (audit conformité).
 *
 * ⚠️ **`reason` obligatoire** — 3–500 chars après trim, tracé dans
 *    `audit_events.metadata.reason`. Un admin plateforme ne peut PAS
 *    retirer une org sans documenter la décision (contenu illicite,
 *    fraude, décision légale).
 *
 * ⚠️ **Idempotent** — `POST /unpublish` sur une org déjà unpublished
 *    → no-op 200. L'audit est écrit QUAND MÊME (tentative tracée, motif
 *    conservé) — utile pour détecter les tentatives répétées d'un
 *    admin compromis.
 *
 * ⚠️ **Slug NON effacé** — `organizations.slug` reste en base. L'org
 *    peut re-publier avec le même slug (via `/me/publish` par son admin,
 *    ou via une future réactivation plateforme).
 *
 * ⚠️ **Curation préservée** — `isFeatured` et `sortOrder` ne sont PAS
 *    touchés. Si l'org re-publie, elle retrouve son état de curation.
 */
export const ForceUnpublishSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(
        FORCE_UNPUBLISH_REASON_MIN,
        `Motif trop court (min ${FORCE_UNPUBLISH_REASON_MIN} chars)`,
      )
      .max(
        FORCE_UNPUBLISH_REASON_MAX,
        `Motif trop long (max ${FORCE_UNPUBLISH_REASON_MAX} chars)`,
      ),
  })
  .strict();

export type ForceUnpublishDto = z.infer<typeof ForceUnpublishSchema>;

/**
 * Paramètre de path `:id` pour les endpoints modération plateforme.
 *
 * UUID obligatoire (pas de slug) — l'admin plateforme connaît l'UUID
 * interne (obtenu via `GET /v1/platform/organizations`).
 * Évite une ambiguïté `:id` vs `:slug` dans les routes.
 */
export const PlatformOrgIdParamSchema = z
  .object({
    id: z.uuid(),
  })
  .strict();

export type PlatformOrgIdParam = z.infer<typeof PlatformOrgIdParamSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — CREATE / LIST (admin + modération unifiés)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres de `GET /v1/organizations` (admin plateforme,
 * `platform.manage_users`) **ET** de
 * `GET /v1/platform/organizations` (modération,
 * `platform.manage_marketplace`).
 *
 * ⚠️ **Schéma UNIFIÉ** — un seul schéma couvre les deux contextes.
 *    Tous les filtres sont optionnels. Sans filtre, retourne **toutes
 *    les organisations** (publiées + non publiées + fermées selon
 *    `includeClosed`).
 *
 * ⚠️ **Filtres FISCAUX** (`kind`, `verificationStatus`,
 *    `countryCode`) — utiles à l'audit OHADA (nature juridique,
 *    statut de vérification, pays). Historiquement portés par
 *    l'endpoint admin `GET /v1/organizations`.
 *
 * ⚠️ **Filtres de VISIBILITÉ** (`isPublished`, `isFeatured`) —
 *    utiles à la curation éditoriale (orgs publiées ? orgs en avant ?).
 *    Optionnels : `undefined` → pas de clause WHERE → inclut tout.
 *    Ne JAMAIS interpréter `isPublished: undefined` comme
 *    `isPublished: false` — la sémantique est "pas de filtre".
 *
 * ⚠️ **`includeClosed`** — par défaut `false` → exclut les orgs
 *    fermées (`closed_at IS NULL`). Passer `true` pour les inclure
 *    (audit). Indépendant des autres filtres.
 *
 * ⚠️ **`q` — recherche multi-champs** — la colonne matchée dépend du
 *    repo appelé :
 *      - `list` (admin fiscal) → ILIKE sur `legal_name`,
 *        `trade_name`, `sector`.
 *      - `listPlatformOrgs` (modération) → ILIKE sur
 *        `COALESCE(trade_name, legal_name)`, `legal_name`,
 *        `trade_name`, `slug`.
 *    Le schéma Zod ne préjuge pas — c'est le repo qui choisit.
 *
 * ⚠️ **`cursor` — base64url 2-tuple `(created_at DESC, id DESC)`** —
 *    PAS un UUID. Le helper `buildCursorClause`
 *    (`common/pagination/cursor.ts`) encode / décode `{createdAt, id}`
 *    en base64url. La longueur typique est ~80 chars — `z.string()
 *    .max(500)` couvre. **L'ancien `z.uuid()` était un BUG** : il
 *    rejetait les curseurs base64url valides, empêchant la pagination
 *    au-delà de la première page.
 *
 * ⚠️ **`limit` — max 200** (`ADMIN_ORGS_LIMIT_MAX`) — utilisé par les
 *    deux contextes. La modération peut demander jusqu'à 200 (audit en
 *    lot) — la limite historique de 100 côté modération est levée
 *    (assumé).
 *
 * ⚠️ **Pagination keyset** — le client itère en passant `nextCursor`
 *    (obtenu de la réponse précédente) dans la requête suivante.
 *    `nextCursor === null` sur la dernière page.
 */
export const ListOrganizationsQuerySchema = z
  .object({
    /** Nombre max de résultats (1..200, défaut 50). */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(ADMIN_ORGS_LIMIT_MAX)
      .default(ADMIN_ORGS_LIMIT_DEFAULT),

    /**
     * Curseur opaque base64url (`nextCursor` d'une réponse antérieure).
     * Le repo décode via `buildCursorClause`. PAS un UUID.
     */
    cursor: z.string().max(500).optional(),

    /** Filtre fiscal — nature juridique (`individual` / `legal_entity`). */
    kind: z.enum(ORGANIZATION_KINDS).optional(),

    /** Filtre fiscal — statut de vérification du profil. */
    verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),

    /** Filtre — code pays ISO 3166-1 alpha-2. */
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).optional(),

    /**
     * Recherche ILIKE (1..100 chars). Colonnes matchées selon le repo :
     *  - admin `list` → `legal_name`, `trade_name`, `sector`.
     *  - modération `listPlatformOrgs` → `display_name` (COALESCE),
     *    `legal_name`, `trade_name`, `slug`.
     */
    q: z.string().trim().min(1).max(100).optional(),

    /** Inclure les organisations fermées (défaut : `false`). */
    includeClosed: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),

    /**
     * Filtre visibilité — publiée ou non. `undefined` → pas de filtre
     * (toutes). Utilisé principalement par la modération éditoriale.
     */
    isPublished: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),

    /**
     * Filtre visibilité — mise en avant ou non. `undefined` → pas de
     * filtre (toutes). Utilisé principalement par la modération.
     */
    isFeatured: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
  })
  .strict();

export type ListOrganizationsQuery = z.infer<
  typeof ListOrganizationsQuerySchema
>;

/**
 * Corps de `POST /v1/organizations` — crée une organisation
 * contribuable avec ses informations fiscales, géographiques et de
 * contact disponibles dès le démarrage.
 *
 * Le use-case `CreateOrganizationUseCase` effectue ensuite deux INSERT :
 *   - `organizations` (toujours).
 *   - `fiscal_years` (opt-in via `createDefaultFiscalYear`).
 *
 * ⚠️ **Champs immuables après création** : `kind`, `countryCode`,
 *    `baseCurrency`. Ces trois champs ne figurent dans AUCUN schéma
 *    `Update` — pour les modifier, il faut fermer et recréer
 *    l'organisation (traçabilité fiscale OHADA).
 *
 * ⚠️ **`baseCurrency`** : le CHECK FK vers `currencies(code)` rejette
 *    toute devise non chargée en base. Au lancement, seule `XAF` est
 *    active (D-019) — le service peut ajouter une validation métier
 *    supplémentaire pour n'autoriser que les devises `is_enabled=true`.
 *
 * Les champs de profil, de contact, de branding et les identifiants
 * fiscaux fournis par le créateur sont persistés directement dans
 * `organizations`. Les données d’audit, de fermeture et de modération
 * restent contrôlées par le système.
 *
 * ⚠️ **`createDefaultFiscalYear`** (défaut `true` via Zod) : créer un
 *    exercice fiscal pour l'année courante. Passer `false` pour un
 *    bootstrap « coquille vide » (migration, création manuelle de
 *    l'exercice via l'UI).
 */
export const CreateOrganizationSchema = z
  .object({
    kind: z.enum(ORGANIZATION_KINDS),
    legalName: z
      .string()
      .trim()
      .min(2, 'Dénomination légale trop courte (min 2 caractères)')
      .max(250, 'Dénomination légale trop longue (max 250 caractères)'),
    tradeName: z
      .string()
      .trim()
      .min(1, 'Nom commercial trop court (min 1 caractère)')
      .max(250, 'Nom commercial trop long (max 250 caractères)')
      .nullable()
      .optional(),
    sector: z
      .string()
      .trim()
      .max(MAX_ORGANIZATION_SECTOR_LENGTH)
      .nullable()
      .optional(),
    countryCode: z
      .string()
      .regex(COUNTRY_CODE_REGEX, 'Code pays ISO 3166-1 alpha-2 attendu'),
    region: z.string().trim().max(120).nullable().optional(),
    city: z.string().trim().max(120).nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
    slug: z.string().trim().regex(ORG_SLUG_REGEX).nullable().optional(),
    websiteUrl: z
      .string()
      .trim()
      .regex(ORG_HTTPS_URL_REGEX)
      .nullable()
      .optional(),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .regex(ORG_EMAIL_REGEX)
      .nullable()
      .optional(),
    contactPhone: z.string().regex(ORG_PHONE_E164_REGEX).nullable().optional(),
    shortDescription: z.string().trim().max(200).nullable().optional(),
    longDescription: z.string().max(20_000).nullable().optional(),
    logoUrl: z.string().regex(ORG_IMAGE_URL_REGEX).nullable().optional(),
    coverUrl: z.string().regex(ORG_IMAGE_URL_REGEX).nullable().optional(),
    loginHeroText: z.string().trim().max(300).nullable().optional(),
    loginBackgroundUrl: z
      .string()
      .regex(ORG_IMAGE_URL_REGEX)
      .nullable()
      .optional(),
    theme: ThemeSchema.optional(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
    requireDeclarationReview: z.boolean().optional(),
    taxAuthorityId: z.uuid().nullable().optional(),
    taxCentreId: z.uuid().nullable().optional(),
    authorities: CreateOrganizationAuthoritiesSchema.optional(),
    baseCurrency: z
      .string()
      .regex(/^[A-Z]{3}$/, 'Devise ISO 4217 attendue (3 lettres)'),
    createDefaultFiscalYear: z.boolean().optional(),
  })
  .refine((value) => !value.taxCentreId || Boolean(value.taxAuthorityId), {
    message: '`taxCentreId` nécessite `taxAuthorityId`.',
    path: ['taxCentreId'],
  })
  .refine(
    (value) =>
      !value.authorities?.length ||
      (!value.taxAuthorityId && !value.taxCentreId),
    {
      message:
        'Utilisez soit `authorities`, soit les champs historiques `taxAuthorityId` et `taxCentreId`.',
      path: ['authorities'],
    },
  );

export type CreateOrganizationDto = z.infer<typeof CreateOrganizationSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES ADMIN (OrganizationResponse + Create)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Elles
//    documentent uniquement les réponses de l'API pour Swagger et la
//    génération du SDK client (`openapi-typescript`).

/**
 * Réponse d'une organisation — `GET /v1/organizations/:id` (admin).
 *
 * Contient **toutes** les colonnes de la table `organizations`
 * (migrations 0003 + 0013 + 0024). Les champs `rowVersion` et
 * `createdBy` sont exposés en lecture seule pour le debugging frontend
 * (détection de modification concurrente, traçabilité créateur).
 */
export class OrganizationResponse {
  @ApiProperty({
    description: "UUID de l'organisation (clé primaire).",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description:
      'Nature juridique : personne physique (`individual`) ou ' +
      'personne morale (`legal_entity`). **Immuable après création.**',
    enum: ORGANIZATION_KINDS,
    example: 'legal_entity',
  })
  kind!: OrganizationKind;

  @ApiProperty({
    description:
      "Dénomination légale. Pour `kind=individual`, c'est le nom " +
      'de la personne (donnée personnelle). 2 à 250 caractères.',
    minLength: 2,
    maxLength: 250,
    example: 'Acme SARL',
  })
  legalName!: string;

  /**
   * Nom commercial (enseigne). Optionnel — `null` si non renseigné. 1 à 250 caractères.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Nom commercial (enseigne). Optionnel — `null` si non renseigné. ' +
      '1 à 250 caractères.',
    nullable: true,
    minLength: 1,
    maxLength: 250,
    example: 'Acme Distribution',
  })
  tradeName!: string | null;

  /**
   * Secteurs d'activité sélectionnés.
   */
  @ApiPropertyOptional({
    type: String,
    description: "Secteurs d'activité sélectionnés.",
    nullable: true,
    maxLength: MAX_ORGANIZATION_SECTOR_LENGTH,
    example: 'Agroalimentaire',
  })
  sector!: string | null;

  @ApiProperty({
    description:
      'Code pays ISO 3166-1 alpha-2. **Immuable après création.** ' +
      'Détermine la devise par défaut et les obligations fiscales.',
    example: 'CM',
    pattern: '^[A-Z]{2}$',
  })
  countryCode!: string;

  /**
   * Région administrative (texte libre ≤ 120 chars).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Région administrative (texte libre ≤ 120 chars).',
    nullable: true,
    maxLength: 120,
    example: 'Centre',
  })
  region!: string | null;

  /**
   * Ville (donnée personnelle si `kind=individual`). ≤ 120 chars.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Ville (donnée personnelle si `kind=individual`). ≤ 120 chars.',
    nullable: true,
    maxLength: 120,
    example: 'Yaoundé',
  })
  city!: string | null;

  /**
   * Adresse postale complète. ≤ 500 chars. Donnée personnelle.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Adresse postale complète. ≤ 500 chars. Donnée personnelle.',
    nullable: true,
    maxLength: 500,
    example: '12 rue de la Réunification, Bastos',
  })
  address!: string | null;

  @ApiProperty({
    description:
      'Devise de référence (code ISO 4217). **Immuable après création.** ' +
      'Au lancement, seule `XAF` est autorisée (D-019).',
    example: 'XAF',
    pattern: '^[A-Z]{3}$',
  })
  baseCurrency!: string;

  @ApiProperty({
    description:
      'Statut de vérification du profil fiscal. Les transitions sont ' +
      'contrôlées par `state_transitions` (trigger DB).',
    enum: VERIFICATION_STATUSES,
    example: 'verified',
  })
  verificationStatus!: VerificationStatus;

  /**
   * Date de la dernière vérification réussie. `null` si jamais vérifié.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Date de la dernière vérification réussie. `null` si jamais vérifié.',
    format: 'date-time',
    nullable: true,
    example: '2026-03-15T10:30:00.000Z',
  })
  verifiedAt!: string | null;

  @ApiProperty({
    description:
      "Si `true`, toute déclaration exige l'approbation d'une personne " +
      'différente du préparateur (principe des quatre yeux).',
    example: false,
  })
  requireDeclarationReview!: boolean;

  @ApiProperty({
    description:
      "UUID de l'utilisateur ayant créé l'organisation. Jamais exposé " +
      'en écriture.',
    format: 'uuid',
  })
  createdBy!: string;

  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  createdAt!: string;

  @ApiProperty({
    description: 'Date et heure de la dernière modification (UTC).',
    format: 'date-time',
    example: '2026-03-15T10:30:00.000Z',
  })
  updatedAt!: string;

  /**
   * Date de fermeture logique de l'organisation. `null` si active.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Date de fermeture logique de l'organisation. `null` si active.",
    format: 'date-time',
    nullable: true,
  })
  closedAt!: string | null;

  /**
   * UUID de l’utilisateur ayant fermé l’organisation.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'UUID de l’utilisateur ayant fermé l’organisation.',
    format: 'uuid',
    nullable: true,
  })
  closedBy!: string | null;

  /**
   * Motif de la fermeture (3–500 chars). `null` si active.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Motif de la fermeture (3–500 chars). `null` si active.',
    nullable: true,
    maxLength: 500,
  })
  closedReason!: string | null;

  /**
   * UUID de l'administration fiscale compétente (DGI, etc.).
   */
  @ApiPropertyOptional({
    type: String,
    description: "UUID de l'administration fiscale compétente (DGI, etc.).",
    format: 'uuid',
    nullable: true,
  })
  taxAuthorityId!: string | null;

  /**
   * UUID du centre de rattachement fiscal (CDI, CGE, etc.). Ne peut être renseigné que si
   * `taxAuthorityId` l'est aussi.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du centre de rattachement fiscal (CDI, CGE, etc.). ' +
      "Ne peut être renseigné que si `taxAuthorityId` l'est aussi.",
    format: 'uuid',
    nullable: true,
  })
  taxCentreId!: string | null;

  @ApiProperty({
    type: [OrganizationAuthoritySummary],
    description:
      'Rattachements administratifs de l’organisation. Une liste non vide ' +
      'doit contenir exactement une administration principale.',
  })
  authorities!: OrganizationAuthoritySummary[];

  @ApiProperty({
    description:
      "Mois de début de l'exercice fiscal (1 = janvier, 12 = décembre).",
    minimum: 1,
    maximum: 12,
    example: 1,
  })
  fiscalYearStartMonth!: number;

  /**
   * UUID du plan comptable de l'organisation. `null` tant qu'aucun plan validé n'a été assigné.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "UUID du plan comptable de l'organisation. `null` tant qu'aucun " +
      "plan validé n'a été assigné.",
    format: 'uuid',
    nullable: true,
  })
  accountPlanId!: string | null;

  @ApiProperty({
    description:
      'Version de la ligne, incrémentée à chaque modification (trigger DB). ' +
      'Utilisable côté frontend pour détecter une édition concurrente.',
    example: 3,
  })
  rowVersion!: number;

  // ── Branding & marketplace (migration 0024) ─────────────────────────

  /**
   * Slug URL-safe unique (marketplace + sous-domaines). Requis si `isMarketplacePublic = true`.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Slug URL-safe unique (marketplace + sous-domaines). Requis si ' +
      '`isMarketplacePublic = true`.',
    nullable: true,
    pattern: ORG_SLUG_REGEX.source,
    example: 'acme-cm',
  })
  slug!: string | null;

  /**
   * URL publique Supabase Storage du logo. Affiché dans la marketplace et les pages de connexion
   * personnalisées.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'URL publique Supabase Storage du logo. Affiché dans la marketplace ' +
      'et les pages de connexion personnalisées.',
    nullable: true,
    format: 'uri',
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  logoUrl!: string | null;

  /**
   * URL publique Supabase Storage de l'image de couverture (bannière marketplace + page de connexion).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL publique Supabase Storage de l'image de couverture (bannière marketplace + page " +
      'de connexion).',
    nullable: true,
    format: 'uri',
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  coverUrl!: string | null;

  /**
   * URL HTTPS du site officiel de l'organisation.
   */
  @ApiPropertyOptional({
    type: String,
    description: "URL HTTPS du site officiel de l'organisation.",
    nullable: true,
    format: 'uri',
  })
  websiteUrl!: string | null;

  /**
   * Email de contact public de l'organisation (commercial, pas personnel au sens RGPD sauf si
   * `kind=individual`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Email de contact public de l'organisation (commercial, pas " +
      'personnel au sens RGPD sauf si `kind=individual`).',
    nullable: true,
    format: 'email',
  })
  contactEmail!: string | null;

  /**
   * Téléphone de contact public (E.164).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Téléphone de contact public (E.164).',
    nullable: true,
    example: '+237655000000',
  })
  contactPhone!: string | null;

  /**
   * Accroche marketing (max 200 caractères).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Accroche marketing (max 200 caractères).',
    nullable: true,
    maxLength: 200,
    example: 'Leader agroalimentaire au Cameroun depuis 2008.',
  })
  shortDescription!: string | null;

  /**
   * Description longue (markdown) affichée sur la page marketplace.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Description longue (markdown) affichée sur la page marketplace.',
    nullable: true,
    maxLength: 20_000,
  })
  longDescription!: string | null;

  /**
   * Texte d'accroche affiché sur les pages de connexion personnalisées.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Texte d'accroche affiché sur les pages de connexion personnalisées.",
    nullable: true,
    maxLength: 300,
    example: 'Bienvenue chez Acme — connectez-vous à votre espace.',
  })
  loginHeroText!: string | null;

  /**
   * URL publique Supabase Storage de l'image de fond des pages de connexion/inscription.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL publique Supabase Storage de l'image de fond des pages de connexion/inscription.",
    nullable: true,
    format: 'uri',
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  loginBackgroundUrl!: string | null;

  @ApiProperty({
    description:
      'Thème JSONB des pages de connexion : couleurs, police, radius. ' +
      'Objet vide `{}` = branding neutre.',
    type: () => ThemeRequest,
    example: { primaryColor: '#2563eb', fontFamily: 'inter' },
  })
  theme!: ThemeDto;

  @ApiProperty({
    description:
      "Vrai si l'organisation est visible dans la marketplace publique.",
    example: false,
  })
  isMarketplacePublic!: boolean;

  @ApiProperty({
    description:
      "Vrai si l'organisation est mise en avant dans la marketplace.",
    example: false,
  })
  isFeatured!: boolean;

  @ApiProperty({
    description:
      "Ordre d'affichage dans la marketplace (petites valeurs d'abord).",
    minimum: 0,
    maximum: 32767,
    example: 100,
  })
  sortOrder!: number;

  /**
   * Date de première publication dans la marketplace. Maintenue automatiquement par le trigger
   * `organizations_marketplace_publish_guard`.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Date de première publication dans la marketplace. Maintenue ' +
      'automatiquement par le trigger `organizations_marketplace_publish_guard`.',
    format: 'date-time',
    nullable: true,
  })
  marketplacePublishedAt!: string | null;
}

/**
 * Réponse de `POST /v1/organizations` — succès.
 *
 * Contient les deux entités créées :
 *   - `organization` : la row complète mappée (toutes les colonnes de
 *     `organizations`, 0003 + 0024).
 *   - `fiscalYear` : l'exercice fiscal initial, ou `null` si
 *     `createDefaultFiscalYear = false`.
 */
export class CreateOrganizationResponse {
  @ApiProperty({
    description: "L'organisation créée (row complète mappée).",
    type: OrganizationResponse,
  })
  organization!: OrganizationResponse;

  @ApiPropertyOptional({
    description:
      "L'exercice fiscal initial créé pour l'année courante. " +
      '`null` si `createDefaultFiscalYear = false`.',
    type: FiscalYearResponse,
    nullable: true,
  })
  fiscalYear!: FiscalYearResponse | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES PUBLICATION (publish/unpublish org admin)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * État de publication d'une organisation — retourné par **les deux**
 * endpoints :
 *   - `POST /v1/organizations/:id/marketplace/publish`
 *   - `POST /v1/organizations/:id/marketplace/unpublish`
 *
 * ⚠️ **Réponse unique pour les deux endpoints** — la seule différence
 *    observable est `isMarketplacePublic` (`true` après publish,
 *    `false` après unpublish). Utiliser une seule classe évite la
 *    duplication dans les SDK générés (`openapi-typescript` produit un
 *    seul type au lieu de deux quasi-identiques).
 *
 * ⚠️ **Payload minimal** — pas de `description`, `contactEmail`,
 *    `theme`, `shortDescription`. Un client qui veut l'état complet
 *    appelle `GET /v1/organizations/:slug` après publish.
 *    Cette réponse sert de **confirmation d'action** (« Acme
 *    Distribution a été publiée »), pas de fiche org.
 */
export class MarketplacePublicationStateDto {
  @ApiProperty({
    description: "UUID de l'organisation.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * Slug URL-safe actuel. `null` **uniquement** si l'org a été dépubliée ET que son slug a été effacé
   * par un admin plateforme (via SQL direct — pas d'endpoint API pour ça en V1). En pratique, toujours
   * **non-null** après un `publish` réussi.
   */
  @ApiProperty({
    type: String,
    description:
      "Slug URL-safe actuel. `null` **uniquement** si l'org a été " +
      'dépubliée ET que son slug a été effacé par un admin plateforme ' +
      "(via SQL direct — pas d'endpoint API pour ça en V1). En " +
      'pratique, toujours **non-null** après un `publish` réussi.',
    nullable: true,
    pattern: ORG_SLUG_REGEX.source,
    example: 'acme-cm',
  })
  slug!: string | null;

  @ApiProperty({
    description:
      'Nom affiché — `COALESCE(trade_name, legal_name)`. Utile pour la ' +
      'confirmation UI (« Acme Distribution a été publiée »).',
    example: 'Acme Distribution',
  })
  displayName!: string;

  @ApiProperty({
    description:
      "Vrai si publiée sur la marketplace publique. Reflète l'état " +
      '**APRÈS** la mutation (`true` après publish, `false` après ' +
      'unpublish).',
    example: true,
  })
  isMarketplacePublic!: boolean;

  @ApiProperty({
    description:
      'Vrai si mise en avant par un admin plateforme. Contrôlé ' +
      '**uniquement** via ' +
      '`PATCH /v1/platform/organizations/:id/marketplace/feature`. ' +
      "Toujours `false` à la première publication (l'org admin ne " +
      "peut pas s'auto-promouvoir).",
    example: false,
  })
  isFeatured!: boolean;

  @ApiProperty({
    description:
      "Ordre d'affichage dans la marketplace (petites valeurs d'abord, " +
      'plage 0..32767). Contrôlé par un admin plateforme (même endpoint ' +
      'que `isFeatured`). Toujours `0` à la première publication.',
    minimum: 0,
    maximum: 32767,
    example: 0,
  })
  sortOrder!: number;

  /**
   * Date de **première** publication dans la marketplace (UTC). Maintenue par le trigger
   * `organizations_marketplace_publish_guard` via `COALESCE(marketplace_published_at, now())` — **ne
   * change pas** lors des cycles unpublish → publish. `null` si l'org n'a jamais été publiée.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Date de **première** publication dans la marketplace (UTC). ' +
      'Maintenue par le trigger `organizations_marketplace_publish_guard` ' +
      'via `COALESCE(marketplace_published_at, now())` — **ne change ' +
      "pas** lors des cycles unpublish → publish. `null` si l'org " +
      "n'a jamais été publiée.",
    format: 'date-time',
    nullable: true,
    example: '2026-03-15T10:30:00.000Z',
  })
  marketplacePublishedAt!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES PUBLIC MARKETPLACE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Représentation résumée d'une organisation publiée — utilisée par
 * `GET /v1/organizations` (liste paginée).
 *
 * Payload minimal (~10 champs) pour rester < 200 KB même avec 500
 * organisations publiées. Le client qui veut plus de détails appelle
 * `GET /v1/organizations/:slug`.
 */
export class PublicOrganizationSummary {
  @ApiProperty({
    description: "UUID de l'organisation.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description: 'Slug URL-safe unique (sous-domaine marketplace).',
    pattern: ORG_SLUG_REGEX.source,
    example: 'acme-cm',
  })
  slug!: string;

  @ApiProperty({
    description:
      'Nom affiché — `COALESCE(trade_name, legal_name)`. Toujours ' +
      'utiliser ce champ (jamais `legal_name` seul).',
    example: 'Acme Distribution',
  })
  displayName!: string;

  /** URL publique Supabase Storage du logo. */
  @ApiPropertyOptional({
    type: String,
    description: 'URL publique Supabase Storage du logo.',
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
    example:
      'https://project-ref.supabase.co/storage/v1/object/public/guc-organization-assets/users/550e8400-e29b-41d4-a716-446655440000/organization-assets/550e8400-e29b-41d4-a716-446655440001',
  })
  logoUrl!: string | null;

  /**
   * URL publique Supabase Storage de l'image de couverture (bannière).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL publique Supabase Storage de l'image de couverture (bannière).",
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  coverUrl!: string | null;

  /**
   * Accroche marketing (max 200 chars).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Accroche marketing (max 200 chars).',
    nullable: true,
    example: 'Leader agroalimentaire au Cameroun depuis 2008.',
  })
  shortDescription!: string | null;

  @ApiProperty({
    description: 'Code pays ISO 3166-1 alpha-2.',
    pattern: '^[A-Z]{2}$',
    example: 'CM',
  })
  countryCode!: string;

  /**
   * Région administrative.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Région administrative.',
    nullable: true,
    example: 'Centre',
  })
  region!: string | null;

  /**
   * Ville.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Ville.',
    nullable: true,
    example: 'Yaoundé',
  })
  city!: string | null;

  @ApiProperty({
    description: 'Vrai si mise en avant par la plateforme.',
    example: false,
  })
  isFeatured!: boolean;
}

/**
 * Article du catalogue — projection publique minimale (12 champs),
 * intégrée à `PublicOrganizationDetails.catalogItems`.
 *
 * ⚠️ **Champs exclus** par rapport à `CatalogItemResponse` (admin) :
 *    - `organizationId` (implicite — l'org est le parent),
 *    - `createdAt` / `updatedAt` (internes),
 *    - `isActive` (toujours `true` ici — la vue filtre déjà),
 *    - `viewCount` (analytics internes),
 *    - `imageUrl` (remplacé par `primaryImageUrl`),
 *    - `description` / `metadata` / `attributes` / `images` (fiche
 *      détail uniquement — `PublicCatalogItemDetails`).
 *
 * ⚠️ **Duplique** `PublicCatalogItemSummary` de
 *    `marketplace/catalog-items/catalog-items.dto.ts` (12 champs
 *    strictement identiques). Choix volontaire : isolation
 *    cross-feature. Les deux DTOs DOIVENT rester alignés (test
 *    anti-régression partagé à maintenir).
 */
export class PublicCatalogItemSummary {
  @ApiProperty({
    description: "UUID de l'article.",
    format: 'uuid',
    example: '3c2e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * Slug URL-safe unique par organisation.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Slug URL-safe unique par organisation.',
    nullable: true,
    pattern: ORG_SLUG_REGEX.source,
    example: 'tshirt-noir-m',
  })
  slug!: string | null;

  @ApiProperty({
    description: 'Nom affiché.',
    example: 'T-shirt coton noir (M)',
  })
  name!: string;

  @ApiProperty({
    description: 'Nature : produit physique ou prestation de service.',
    enum: ['product', 'service'],
    example: 'product',
  })
  kind!: 'product' | 'service';

  /**
   * Unité de vente (`pièce`, `kg`, `heure`, `forfait`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Unité de vente (`pièce`, `kg`, `heure`, `forfait`).',
    nullable: true,
    example: 'pièce',
  })
  unit!: string | null;

  @ApiProperty({
    description:
      'Prix unitaire `NUMERIC(18,4)` sérialisé en string (précision préservée).',
    example: '12500.0000',
  })
  unitPrice!: string;

  @ApiProperty({
    description: 'Code devise ISO 4217.',
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
  })
  currency!: string;

  /**
   * URL HTTPS de l'image principale (première image primaire).
   */
  @ApiPropertyOptional({
    type: String,
    description: "URL HTTPS de l'image principale (première image primaire).",
    format: 'uri',
    nullable: true,
  })
  primaryImageUrl!: string | null;

  /**
   * Code de la catégorie principale.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Code de la catégorie principale.',
    nullable: true,
    example: 'vetements',
  })
  categoryCode!: string | null;

  /**
   * Code du type de produit (référentiel global).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Code du type de produit (référentiel global).',
    nullable: true,
    example: 'tshirt',
  })
  productTypeCode!: string | null;

  @ApiProperty({
    description: 'Étiquettes libres pour la recherche.',
    type: [String],
    example: ['coton', 'homme', 'noir'],
  })
  tags!: string[];

  @ApiProperty({
    description: 'Vrai si mis en avant dans la marketplace.',
    example: false,
  })
  isFeatured!: boolean;
}

/**
 * Représentation complète d'une organisation publiée — utilisée par
 * `GET /v1/organizations/:slug`.
 *
 * Étend `PublicOrganizationSummary` avec description longue, contact,
 * thème JSONB, hero de connexion, et — si demandé — le catalogue
 * d'articles actifs (`catalogItems`).
 */
export class PublicOrganizationDetails extends PublicOrganizationSummary {
  /**
   * Description longue (markdown) affichée sur la marketplace.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Description longue (markdown) affichée sur la marketplace.',
    nullable: true,
  })
  longDescription!: string | null;

  /**
   * URL HTTPS du site officiel.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'URL HTTPS du site officiel.',
    format: 'uri',
    nullable: true,
    example: 'https://www.acme.cm',
  })
  websiteUrl!: string | null;

  /**
   * Email de contact public.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Email de contact public.',
    format: 'email',
    nullable: true,
    example: 'contact@acme.cm',
  })
  contactEmail!: string | null;

  /**
   * Téléphone de contact public (E.164).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Téléphone de contact public (E.164).',
    nullable: true,
    example: '+237655000000',
  })
  contactPhone!: string | null;

  @ApiProperty({
    description:
      'Thème JSONB : { primaryColor?, secondaryColor?, accentColor?, ' +
      'fontFamily?, borderRadius? }. Objet vide `{}` = branding neutre.',
    type: () => ThemeRequest,
    example: { primaryColor: '#2563eb', fontFamily: 'inter' },
  })
  theme!: ThemeDto;

  /**
   * Texte d'accroche de la page de connexion.
   */
  @ApiPropertyOptional({
    type: String,
    description: "Texte d'accroche de la page de connexion.",
    nullable: true,
    example: 'Bienvenue chez Acme',
  })
  loginHeroText!: string | null;

  /**
   * URL publique Supabase Storage de l'image de fond de la page de connexion.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL publique Supabase Storage de l'image de fond de la page de connexion.",
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  loginBackgroundUrl!: string | null;

  @ApiProperty({
    description:
      "Ordre d'affichage dans la marketplace (petites valeurs d'abord).",
    example: 100,
  })
  sortOrder!: number;

  @ApiProperty({
    description: 'Date de première publication dans la marketplace.',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  marketplacePublishedAt!: string;

  @ApiPropertyOptional({
    description:
      "Articles actifs du catalogue de l'organisation. Présent uniquement " +
      'si `includeCatalogItems=true` (défaut). Limité à ' +
      '`catalogItemLimit` (max 50).',
    type: [PublicCatalogItemSummary],
    nullable: true,
  })
  catalogItems?: PublicCatalogItemSummary[] | null;
}

/**
 * Réponse minimale pour les pages de connexion personnalisées
 * (`GET /v1/organizations/:slug/lookup`).
 *
 * Payload léger destiné au rendu SSR des pages d'authentification
 * personnalisées. Inclut l'identité visuelle, le profil public utile
 * au contexte d'organisation et les noms du pays. Le nom légal reste
 * nul pour une organisation de type `individual`.
 */
export class PublicOrganizationLookup {
  @ApiProperty({
    description: "UUID de l'organisation.",
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({
    description: 'Slug (identique au path).',
    example: 'acme-cm',
  })
  slug!: string;

  @ApiProperty({
    description: 'Nom affiché pour le header de la page de connexion.',
    example: 'Acme Distribution',
  })
  displayName!: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Dénomination légale, uniquement pour une personne morale. Toujours `null` pour une personne physique.',
    nullable: true,
  })
  legalName!: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Nom commercial, si renseigné.',
    nullable: true,
  })
  tradeName!: string | null;

  @ApiPropertyOptional({
    type: String,
    description: "Secteur d'activité déclaré, si renseigné.",
    nullable: true,
  })
  sector!: string | null;

  /**
   * URL publique Supabase Storage du logo.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'URL publique Supabase Storage du logo.',
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  logoUrl!: string | null;

  /**
   * URL publique Supabase Storage de l'image de couverture.
   */
  @ApiPropertyOptional({
    type: String,
    description: "URL publique Supabase Storage de l'image de couverture.",
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  coverUrl!: string | null;

  @ApiPropertyOptional({
    type: String,
    description: "Ville de l'organisation, si renseignée.",
    nullable: true,
  })
  city!: string | null;

  @ApiProperty({
    description: 'Nom français du pays de rattachement.',
    example: 'Cameroun',
  })
  countryNameFr!: string;

  @ApiProperty({
    description: 'Nom anglais du pays de rattachement.',
    example: 'Cameroon',
  })
  countryNameEn!: string;

  @ApiProperty({
    description: 'Thème JSONB de personnalisation CSS.',
    type: () => ThemeRequest,
    example: {},
  })
  theme!: ThemeDto;

  /**
   * Texte hero de la page de connexion.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Texte hero de la page de connexion.',
    nullable: true,
  })
  loginHeroText!: string | null;

  /**
   * URL publique Supabase Storage du fond de la page de connexion.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'URL publique Supabase Storage du fond de la page de connexion.',
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  loginBackgroundUrl!: string | null;

  @ApiProperty({
    description: 'Code pays ISO 3166-1 alpha-2.',
    pattern: '^[A-Z]{2}$',
    example: 'CM',
  })
  countryCode!: string;
}

/**
 * Réponse paginée de `GET /v1/organizations`.
 *
 * `nextCursor` est `null` sur la dernière page. Le client peut itérer
 * en passant `nextCursor` à la requête suivante.
 */
export class ListMarketplaceOrganizationsResponseDto {
  @ApiProperty({
    description: 'Liste des organisations de la page courante.',
    type: [PublicOrganizationSummary],
  })
  items!: PublicOrganizationSummary[];

  /**
   * Curseur opaque pour la page suivante, ou `null` si dernière page.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque pour la page suivante, ou `null` si dernière page.',
    nullable: true,
    example: 'eyJmIjpmYWxzZSwic28iOjEwMCwiaWQiOiIuLi4ifQ',
  })
  nextCursor!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE (admin org)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/organizations` — miroir de
 * `CreateOrganizationSchema` pour Swagger.
 */
export class CreateOrganizationRequest {
  @ApiProperty({
    description:
      'Nature juridique : personne physique (`individual`) ou ' +
      'personne morale (`legal_entity`). **Immuable après création.**',
    enum: ORGANIZATION_KINDS,
    example: 'legal_entity',
  })
  @IsIn(ORGANIZATION_KINDS)
  kind!: OrganizationKind;

  @ApiProperty({
    description:
      "Dénomination légale (2–250 chars). Pour `kind=individual`, c'est " +
      'le nom de la personne.',
    minLength: 2,
    maxLength: 250,
    example: 'Acme SARL',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(250)
  legalName!: string;

  /**
   * Nom commercial. `null` si non renseigné.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nom commercial. `null` si non renseigné.',
    nullable: true,
    minLength: 1,
    maxLength: 250,
    example: 'Acme Distribution',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(250)
  tradeName?: string | null;

  /**
   * Secteur d'activité. `null` si non renseigné.
   */
  @ApiPropertyOptional({
    type: String,
    description: "Secteurs d'activité sélectionnés. `null` si non renseigné.",
    nullable: true,
    maxLength: MAX_ORGANIZATION_SECTOR_LENGTH,
    example: 'Agroalimentaire',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_ORGANIZATION_SECTOR_LENGTH)
  sector?: string | null;

  @ApiProperty({
    description:
      'Code pays ISO 3166-1 alpha-2. **Immuable après création.** ' +
      'Détermine la devise par défaut et les obligations fiscales.',
    pattern: '^[A-Z]{2}$',
    example: 'CM',
  })
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode!: string;

  /**
   * Région administrative. `null` si non renseigné.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Région administrative. `null` si non renseigné.',
    nullable: true,
    maxLength: 120,
    example: 'Centre',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string | null;

  /**
   * Ville. `null` si non renseigné.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Ville. `null` si non renseigné.',
    nullable: true,
    maxLength: 120,
    example: 'Yaoundé',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string | null;

  /**
   * Adresse postale complète. `null` si non renseigné.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Adresse postale complète. `null` si non renseigné.',
    nullable: true,
    maxLength: 500,
    example: '12 rue de la Réunification',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Slug URL-safe de l’organisation, généré côté client.',
    nullable: true,
    pattern: ORG_SLUG_REGEX.source,
    minLength: ORG_SLUG_MIN,
    maxLength: ORG_SLUG_MAX,
    example: 'acme-cm',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_SLUG_REGEX)
  slug?: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Site web de l’organisation (URL HTTPS).',
    nullable: true,
    pattern: ORG_HTTPS_URL_REGEX.source,
    example: 'https://acme.cm',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_HTTPS_URL_REGEX)
  websiteUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Adresse e-mail de contact de l’organisation.',
    nullable: true,
    format: 'email',
    pattern: ORG_EMAIL_REGEX.source,
    example: 'contact@acme.cm',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_EMAIL_REGEX)
  contactEmail?: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Téléphone de contact au format international E.164.',
    nullable: true,
    pattern: ORG_PHONE_E164_REGEX.source,
    example: '+237612345678',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_PHONE_E164_REGEX)
  contactPhone?: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Présentation courte de l’organisation (200 caractères max).',
    nullable: true,
    maxLength: 200,
    example: 'Distribution de produits agricoles au Cameroun.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  shortDescription?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'Présentation détaillée de l’organisation (20 000 caractères max).',
    nullable: true,
    maxLength: 20_000,
    example: 'Acme accompagne les producteurs et distributeurs agricoles.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  longDescription?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'URL publique Supabase Storage du logo (HTTPS hors développement local).',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
    example:
      'https://project-ref.supabase.co/storage/v1/object/public/guc-organization-assets/users/550e8400-e29b-41d4-a716-446655440000/organization-assets/550e8400-e29b-41d4-a716-446655440001',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_IMAGE_URL_REGEX)
  logoUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'URL publique Supabase Storage de la couverture (HTTPS hors développement local).',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
    example:
      'https://project-ref.supabase.co/storage/v1/object/public/guc-organization-assets/users/550e8400-e29b-41d4-a716-446655440000/organization-assets/550e8400-e29b-41d4-a716-446655440002',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_IMAGE_URL_REGEX)
  coverUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'Texte d’accueil de la page de connexion (300 caractères max).',
    nullable: true,
    maxLength: 300,
    example: 'Bienvenue chez Acme.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  loginHeroText?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'URL publique Supabase Storage de l’image de fond (HTTPS hors développement local).',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
    example:
      'https://project-ref.supabase.co/storage/v1/object/public/guc-organization-assets/users/550e8400-e29b-41d4-a716-446655440000/organization-assets/550e8400-e29b-41d4-a716-446655440003',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_IMAGE_URL_REGEX)
  loginBackgroundUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Thème visuel de l’organisation.',
    type: () => ThemeRequest,
    example: { primaryColor: '#2563eb', fontFamily: 'inter' },
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ThemeRequest)
  theme?: ThemeDto;

  @ApiPropertyOptional({
    description:
      'Mois de début de l’exercice fiscal (1 = janvier, 12 = décembre).',
    minimum: 1,
    maximum: 12,
    example: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  fiscalYearStartMonth?: number;

  @ApiPropertyOptional({
    description:
      'Exiger une validation par une seconde personne avant l’envoi des déclarations.',
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  requireDeclarationReview?: boolean;

  @ApiPropertyOptional({
    type: String,
    description:
      'UUID de l’administration fiscale compétente pour le pays choisi.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  taxAuthorityId?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du centre fiscal actif rattaché à `taxAuthorityId`. ' +
      'Ne peut être renseigné que si une administration est sélectionnée.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  taxCentreId?: string | null;

  @ApiPropertyOptional({
    type: [CreateOrganizationAuthorityRequest],
    description:
      'Administrations, centres facultatifs, identifiants par schéma et ' +
      'régimes déclarés à créer avec l’organisation. Une seule administration ' +
      'doit être principale. Les anciennes propriétés taxAuthorityId et ' +
      'taxCentreId restent acceptées pour compatibilité.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrganizationAuthorityRequest)
  authorities?: CreateOrganizationAuthorityRequest[];

  @ApiProperty({
    description:
      'Devise de référence (ISO 4217). **Immuable après création.** ' +
      'Au lancement, seule `XAF` est active (D-019).',
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
  })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  baseCurrency!: string;

  @ApiPropertyOptional({
    description:
      "Créer un exercice fiscal pour l'année courante (défaut `true`). " +
      'Passer `false` pour un bootstrap sans exercice (migration, setup ' +
      "manuel via l'UI).",
    default: true,
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  createDefaultFiscalYear?: boolean;
}

/**
 * Corps OpenAPI de `DELETE /v1/organizations/:id` — miroir de
 * `SoftCloseOrganizationSchema`.
 */
export class SoftCloseOrganizationRequest {
  @ApiPropertyOptional({
    description:
      'Motif de la fermeture (3–500 caractères). Persisté dans ' +
      '`organizations.closed_reason` et journalisé dans `audit_events`.',
    minLength: 3,
    maxLength: 500,
    example: 'Cessation d’activité — clôture volontaire',
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason?: string;
}

/**
 * Corps OpenAPI de `PATCH /v1/organizations/:id` — miroir de
 * `UpdateOrganizationSchema`.
 *
 * Tous les champs sont optionnels (patch partiel). Les décorateurs
 * `@Is*` sont en notation verticale pour la lisibilité (une ligne par
 * décorateur).
 */
export class UpdateOrganizationRequest {
  @ApiPropertyOptional({
    description: 'Nouvelle dénomination légale (2–250 caractères).',
    minLength: 2,
    maxLength: 250,
    example: 'Acme SARL',
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(250)
  legalName?: string;

  /**
   * Nom commercial. `null` pour effacer, absent pour conserver. 1–250 caractères.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Nom commercial. `null` pour effacer, absent pour conserver. ' +
      '1–250 caractères.',
    nullable: true,
    minLength: 1,
    maxLength: 250,
    example: 'Acme Distribution',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(250)
  tradeName?: string | null;

  /**
   * Secteur d'activité. `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description: "Secteurs d'activité sélectionnés. `null` pour effacer.",
    nullable: true,
    maxLength: MAX_ORGANIZATION_SECTOR_LENGTH,
    example: 'Agroalimentaire',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_ORGANIZATION_SECTOR_LENGTH)
  sector?: string | null;

  /**
   * Région administrative. `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Région administrative. `null` pour effacer.',
    nullable: true,
    maxLength: 120,
    example: 'Centre',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string | null;

  /**
   * Ville. `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Ville. `null` pour effacer.',
    nullable: true,
    maxLength: 120,
    example: 'Yaoundé',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string | null;

  /**
   * Adresse postale. `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Adresse postale. `null` pour effacer.',
    nullable: true,
    maxLength: 500,
    example: '12 rue de la Réunification',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({
    description: "Mois de début de l'exercice fiscal (1–12).",
    minimum: 1,
    maximum: 12,
    example: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  fiscalYearStartMonth?: number;

  @ApiPropertyOptional({
    description:
      'Activer/désactiver le contrôle à quatre yeux sur les déclarations.',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  requireDeclarationReview?: boolean;

  /**
   * UUID de l'administration fiscale compétente. `null` pour effacer (implique d'effacer aussi
   * `taxCentreId`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "UUID de l'administration fiscale compétente. `null` pour effacer " +
      "(implique d'effacer aussi `taxCentreId`).",
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  taxAuthorityId?: string | null;

  /**
   * UUID du centre de rattachement. `null` pour effacer. Nécessite `taxAuthorityId` non null (CHECK DB).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du centre de rattachement. `null` pour effacer. ' +
      'Nécessite `taxAuthorityId` non null (CHECK DB).',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  taxCentreId?: string | null;
}

/**
 * Classe OpenAPI du thème JSONB — miroir de `ThemeSchema`.
 *
 * Utilisée comme `@ApiProperty({ type: ThemeRequest })` dans
 * `UpdateOrganizationBrandingRequest.theme`.
 */
export class ThemeRequest {
  @ApiPropertyOptional({
    description: 'Couleur primaire (hex 6 digits, ex. `#2563eb`).',
    pattern: '^#[0-9a-fA-F]{6}$',
    example: '#2563eb',
  })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  primaryColor?: string;

  @ApiPropertyOptional({
    description: 'Couleur secondaire (hex 6 digits).',
    pattern: '^#[0-9a-fA-F]{6}$',
    example: '#1e40af',
  })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  secondaryColor?: string;

  @ApiPropertyOptional({
    description: "Couleur d'accent (hex 6 digits).",
    pattern: '^#[0-9a-fA-F]{6}$',
    example: '#10b981',
  })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  accentColor?: string;

  @ApiPropertyOptional({
    description: 'Famille de police.',
    enum: THEME_FONT_FAMILIES,
    example: 'inter',
  })
  @IsOptional()
  @IsIn(THEME_FONT_FAMILIES)
  fontFamily?: ThemeFontFamily;

  @ApiPropertyOptional({
    description: "Valeur d'arrondi des coins.",
    enum: THEME_BORDER_RADII,
    example: 'md',
  })
  @IsOptional()
  @IsIn(THEME_BORDER_RADII)
  borderRadius?: ThemeBorderRadius;
}

/**
 * Corps OpenAPI de `PATCH /v1/organizations/:id/branding` — miroir de
 * `UpdateOrganizationBrandingSchema`.
 *
 * Le site web doit être HTTPS ; les images utilisent le bucket public
 * Supabase Storage (HTTPS hors développement local).
 */
export class UpdateOrganizationBrandingRequest {
  /**
   * Slug URL-safe unique. `null` interdit si `isMarketplacePublic = true`. Conflit d'unicité → 409.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Slug URL-safe unique. `null` interdit si `isMarketplacePublic = true`. ' +
      "Conflit d'unicité → 409.",
    nullable: true,
    pattern: ORG_SLUG_REGEX.source,
    example: 'acme-cm',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_SLUG_REGEX)
  slug?: string | null;

  /**
   * URL publique Supabase Storage du logo.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'URL publique Supabase Storage du logo (HTTPS hors développement local). `null` pour effacer.',
    format: 'uri',
    nullable: true,
    example:
      'https://project-ref.supabase.co/storage/v1/object/public/guc-organization-assets/users/550e8400-e29b-41d4-a716-446655440000/organization-assets/550e8400-e29b-41d4-a716-446655440001',
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  @IsOptional()
  @Matches(ORG_IMAGE_URL_REGEX)
  logoUrl?: string | null;

  /** URL publique Supabase Storage de l'image de couverture. */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL publique Supabase Storage de l'image de couverture (HTTPS hors développement local). `null` pour effacer.",
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  @IsOptional()
  @Matches(ORG_IMAGE_URL_REGEX)
  coverUrl?: string | null;

  /**
   * URL HTTPS du site officiel. `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'URL HTTPS du site officiel. `null` pour effacer.',
    format: 'uri',
    nullable: true,
    example: 'https://www.acme.cm',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'] })
  websiteUrl?: string | null;

  /**
   * Email de contact public. Normalisé en minuscules. `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Email de contact public. Normalisé en minuscules. `null` pour effacer.',
    format: 'email',
    nullable: true,
    example: 'contact@acme.cm',
  })
  @IsOptional()
  @IsEmail()
  contactEmail?: string | null;

  /**
   * Téléphone de contact (E.164). `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Téléphone de contact (E.164). `null` pour effacer.',
    nullable: true,
    pattern: ORG_PHONE_E164_REGEX.source,
    example: '+237655000000',
  })
  @IsOptional()
  @IsString()
  @Matches(ORG_PHONE_E164_REGEX)
  contactPhone?: string | null;

  /**
   * Accroche marketing (max 200 chars). `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Accroche marketing (max 200 chars). `null` pour effacer.',
    nullable: true,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  shortDescription?: string | null;

  /**
   * Description longue markdown (max 20 000 chars). `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Description longue markdown (max 20 000 chars). `null` pour effacer.',
    nullable: true,
    maxLength: 20_000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  longDescription?: string | null;

  /**
   * Texte d'accroche de la page de connexion (max 300 chars). `null` pour effacer.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Texte d'accroche de la page de connexion (max 300 chars). " +
      '`null` pour effacer.',
    nullable: true,
    maxLength: 300,
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  loginHeroText?: string | null;

  /** URL publique Supabase Storage de l'image de fond de la page de connexion. */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL publique Supabase Storage de l'image de fond (HTTPS hors développement local). `null` pour effacer.",
    format: 'uri',
    nullable: true,
    pattern: ORG_IMAGE_URL_REGEX.source,
  })
  @IsOptional()
  @Matches(ORG_IMAGE_URL_REGEX)
  loginBackgroundUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Thème JSONB. `null` pour réinitialiser au thème par défaut.',
    type: ThemeRequest,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ThemeRequest)
  theme?: ThemeRequest | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE (publication marketplace)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/organizations/:id/marketplace/publish` —
 * miroir de `PublishMarketplaceSchema`.
 */
export class PublishMarketplaceRequest {
  @ApiProperty({
    description:
      "Slug URL-safe unique (3–62 chars). Devient l'identifiant public " +
      "de l'organisation (`<slug>.guc.cm`, `/marketplace/<slug>`, " +
      '`/login/<slug>`).\n\n' +
      '⚠️ Un slug déjà pris par une autre org active → 409 ' +
      '`marketplace.slug_taken`.\n' +
      '⚠️ Changer de slug casse les liens externes existants — ' +
      "avertir l'admin dans l'UI.",
    pattern: ORG_SLUG_REGEX.source,
    minLength: ORG_SLUG_MIN,
    maxLength: ORG_SLUG_MAX,
    example: 'acme-cm',
  })
  @IsString()
  @MinLength(ORG_SLUG_MIN)
  @MaxLength(ORG_SLUG_MAX)
  @Matches(ORG_SLUG_REGEX, {
    message:
      'Slug URL-safe attendu (lettres minuscules, chiffres, tirets ; ' +
      'commence et termine par alphanumérique)',
  })
  slug!: string;
}

/**
 * Corps OpenAPI de `POST /v1/organizations/:id/marketplace/unpublish` —
 * objet vide (présent uniquement pour que Swagger affiche explicitement
 * la route avec un body `{}`).
 *
 * ⚠️ Un body non-vide serait rejeté par le `ZodValidationPipe`
 *    (`.strict()` sur `UnpublishMarketplaceSchema`) → 400
 *    `VALIDATION_ERROR`. Empêche les clients de croire qu'ils peuvent
 *    passer un motif de retrait (réservé au force-unpublish plateforme).
 */
export class UnpublishMarketplaceRequest {
  // Aucun champ — la dépublication est une action sans paramètre.
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE (modération plateforme)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de
 * `PATCH /v1/platform/organizations/:id/marketplace/feature` — miroir
 * de `UpdateFeatureSchema`.
 *
 * ⚠️ Au moins un champ requis (`isFeatured` OU `sortOrder`) — validé
 *    par `.refine()` côté Zod, mais Swagger affiche les deux comme
 *    optionnels (le consommateur SDK doit vérifier).
 */
export class UpdateFeatureRequest {
  @ApiPropertyOptional({
    description:
      'Vrai = mise en avant dans la marketplace. `false` = retirer la ' +
      'mise en avant. Absent = ne pas modifier.',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({
    description:
      "Ordre d'affichage (0..32767, petites valeurs en tête). " +
      'Absent = ne pas modifier.',
    minimum: SORT_ORDER_MIN,
    maximum: SORT_ORDER_MAX,
    example: 10,
  })
  @IsOptional()
  @IsInt()
  @Min(SORT_ORDER_MIN)
  @Max(SORT_ORDER_MAX)
  sortOrder?: number;
}

/**
 * Corps OpenAPI de
 * `POST /v1/platform/organizations/:id/marketplace/unpublish` — miroir
 * de `ForceUnpublishSchema`.
 */
export class ForceUnpublishRequest {
  @ApiProperty({
    description:
      'Motif de dépublication forcée (3–500 chars après trim). Tracé ' +
      'dans `audit_events.metadata.reason` (conformité : contenu ' +
      'illicite, fraude, décision légale).',
    minLength: FORCE_UNPUBLISH_REASON_MIN,
    maxLength: FORCE_UNPUBLISH_REASON_MAX,
    example: 'Contenu illicite signalé — décision de modération',
  })
  @IsString()
  @MinLength(FORCE_UNPUBLISH_REASON_MIN)
  @MaxLength(FORCE_UNPUBLISH_REASON_MAX)
  reason!: string;
}

/**
 * Paramètre path OpenAPI `:id` (UUID org cible) pour les endpoints
 * modération plateforme.
 */
export class PlatformOrgIdParamDto {
  @ApiProperty({
    description:
      "UUID de l'organisation cible (obtenu via le listing " +
      '`GET /v1/platform/organizations`).',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @IsUUID()
  id!: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — QUERY DTOs
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres OpenAPI de `GET /v1/organizations` (admin fiscal) **ET** de
 * `GET /v1/platform/organizations` (modération).
 *
 * Miroir de `ListOrganizationsQuerySchema`. Tous les filtres sont
 * optionnels — sans query, retourne toutes les organisations (publiées
 * + non publiées selon `includeClosed`).
 *
 * ⚠️ **`cursor` corrigé** — l'ancien `@IsUUID()` était un BUG : le
 *    curseur keyset est base64url (`{createdAt, id}` encodé par
 *    `encodeCursor`), pas un UUID. `@IsString() @MaxLength(500)`
 *    couvre la longueur effective (~80 chars).
 */
export class ListOrganizationsQueryDto {
  @ApiPropertyOptional({
    description: 'Nombre maximum de résultats par page (1–200).',
    minimum: 1,
    maximum: ADMIN_ORGS_LIMIT_MAX,
    default: ADMIN_ORGS_LIMIT_DEFAULT,
    example: 50,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(ADMIN_ORGS_LIMIT_MAX)
  limit?: number;

  @ApiPropertyOptional({
    description:
      "Curseur opaque base64url (`nextCursor` d'une réponse antérieure). " +
      'Absent pour la première page. PAS un UUID.',
    maxLength: 500,
    example:
      'eyJjcmVhdGVkQXQiOiIyMDI2LTAzLTE1VDEwOjMwOjAwLjAwMFoiLCJpZCI6Ii4uLiJ9',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par nature juridique (fiscal).',
    enum: ORGANIZATION_KINDS,
    example: 'legal_entity',
  })
  @IsOptional()
  @IsIn(ORGANIZATION_KINDS)
  kind?: OrganizationKind;

  @ApiPropertyOptional({
    description: 'Filtrer par statut de vérification du profil (fiscal).',
    enum: VERIFICATION_STATUSES,
    example: 'verified',
  })
  @IsOptional()
  @IsIn(VERIFICATION_STATUSES)
  verificationStatus?: VerificationStatus;

  @ApiPropertyOptional({
    description: 'Filtrer par code pays ISO 3166-1 alpha-2.',
    pattern: '^[A-Z]{2}$',
    example: 'CM',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string;

  @ApiPropertyOptional({
    description:
      'Recherche ILIKE. Colonnes matchées selon le contexte : admin ' +
      '(`legalName`, `tradeName`, `sector`) ou modération ' +
      '(`displayName`, `legalName`, `tradeName`, `slug`). 1–100 chars.',
    minLength: 1,
    maxLength: 100,
    example: 'acme',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    description:
      'Inclure les organisations fermées (`closed_at IS NOT NULL`). ' +
      'Défaut : `false` (organisations actives uniquement).',
    enum: ['true', 'false'],
    default: 'false',
    example: 'false',
  })
  @IsOptional()
  @IsBooleanString()
  includeClosed?: string;

  @ApiPropertyOptional({
    description:
      'Filtrer par état de publication. Absent = toutes (publiées + ' +
      'non publiées). Utilisé principalement par la modération.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsBooleanString()
  isPublished?: string;

  @ApiPropertyOptional({
    description:
      'Filtrer par mise en avant. Absent = toutes. Utilisé ' +
      'principalement par la modération éditoriale.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsBooleanString()
  isFeatured?: string;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations` (public).
 *
 * Miroir de `ListMarketplaceOrganizationsQuerySchema`.
 */
export class ListMarketplaceOrganizationsQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par code pays ISO 3166-1 alpha-2.',
    pattern: '^[A-Z]{2}$',
    example: 'CM',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string;

  @ApiPropertyOptional({
    description:
      '`true` = seulement les orgs mises en avant, `false` = toutes.',
    enum: ['true', 'false'],
    default: 'false',
    example: 'false',
  })
  @IsOptional()
  @IsBooleanString()
  featured?: string;

  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur le nom affiché (1–100 chars).',
    minLength: 1,
    maxLength: 100,
    example: 'acme',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: 'Curseur opaque pour la page suivante.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Nombre max de résultats par page.',
    minimum: 1,
    maximum: MARKETPLACE_PUBLIC_ORGS_LIMIT_MAX,
    default: MARKETPLACE_PUBLIC_ORGS_LIMIT_DEFAULT,
    example: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MARKETPLACE_PUBLIC_ORGS_LIMIT_MAX)
  limit?: number;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations/:slug`.
 *
 * Miroir de `GetMarketplaceOrganizationDetailsQuerySchema`.
 */
export class GetMarketplaceOrganizationDetailsQueryDto {
  @ApiPropertyOptional({
    description:
      'Inclure les articles actifs du catalogue (défaut `true`). ' +
      '`false` pour alléger la réponse (breadcrumb, aperçu, footer).',
    enum: ['true', 'false'],
    default: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  includeCatalogItems?: string;

  @ApiPropertyOptional({
    description: "Nombre maximum d'articles retournés (1–50).",
    minimum: 1,
    maximum: MARKETPLACE_DETAILS_CATALOG_MAX,
    default: MARKETPLACE_DETAILS_CATALOG_DEFAULT,
    example: 30,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MARKETPLACE_DETAILS_CATALOG_MAX)
  catalogItemLimit?: number;
}

/**
 * Réponse paginée de `GET /v1/organizations` (admin fiscal) **ET** de
 * `GET /v1/platform/organizations` (modération).
 *
 * ⚠️ **Réponse UNIFIÉE** — les deux contextes retournent le même
 *    `OrganizationResponse[]` (payload complet, 40+ champs). Le client
 *    de modération calcule `displayName = tradeName ?? legalName`
 *    côté frontend (aucun anti-leak nécessaire : données admin).
 *
 * ⚠️ **`nextCursor` corrigé** — l'ancien `format: 'uuid'` était un
 *    BUG : le curseur keyset est base64url, pas un UUID. Passer
 *    `nextCursor` à la requête suivante (`cursor` query param).
 */
export class ListOrganizationsResponseDto {
  @ApiProperty({
    description: 'Liste des organisations de la page courante.',
    type: [OrganizationResponse],
  })
  items!: OrganizationResponse[];

  /**
   * Curseur opaque base64url pour la page suivante, ou `null` si dernière page.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante, ou `null` si ' +
      'dernière page.',
    nullable: true,
    example:
      'eyJjcmVhdGVkQXQiOiIyMDI2LTAzLTE1VDEwOjMwOjAwLjAwMFoiLCJpZCI6Ii4uLiJ9',
  })
  nextCursor!: string | null;
}
