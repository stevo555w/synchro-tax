/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table `permissions`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - La **lecture** est ouverte à tout utilisateur authentifié
 *      (SessionGuard-only) — le catalogue est nécessaire au frontend
 *      pour construire l'UI de gestion des rôles.
 *    - Les **écritures** (create / update / delete) sont réservées aux
 *      admins plateforme via `PlatformRoleGuard` (local `@UseGuards`) au
 *      niveau du contrôleur. La RLS de `permissions` (policy
 *      `permissions_platform_admin_write` — voir migration) refuse
 *      l'écriture si `app.user_id()` n'a pas de rôle plateforme actif →
 *      `42501 insufficient_privilege` → **403** mappé par le filtre.
 *
 * ⚠️ **Format du `code`** — aligné sur `permissions_code_check` :
 *    `^[a-z_]+\.[a-z_]+$` (domaine.verbe, en snake_case). Les codes
 *    actuels couvrent **36 permissions** réparties sur 13 domaines :
 *      - `organization.*`  (2)
 *      - `members.*`       (2)
 *      - `accounting.*`    (5)
 *      - `parties.*`       (2)
 *      - `documents.*`     (2)
 *      - `invoices.*`      (3)
 *      - `tax.*`           (2)
 *      - `declarations.*`  (4)
 *      - `payments.*`      (2)
 *      - `audit.*`         (1)
 *      - `integrations.*`  (1)
 *      - `payroll.*`       (2)
 *      - `platform.*`      (8 — scope plateforme)
 *    Voir la seed `001_reference_data.sql` (section « Permissions »).
 *
 * ⚠️ **`code` immuable** — c'est la PK. Toute tentative de modification
 *    est rejetée par le `.strict()` du schéma `Update`. Pour renommer un
 *    code, supprimer + recréer (impossible si référencé par un rôle —
 *    FK `role_permissions.permission_code`, hard DELETE bloqué).
 *
 * ⚠️ **`scopeKind` immuable après création** — changer le scope d'une
 *    permission existante casserait la sémantique :
 *      - une permission `organization` assignée à un rôle org (dans
 *        `role_permissions`) deviendrait orpheline si son scope passait
 *        à `platform` (le rôle org ne pourrait plus la porter) ;
 *      - `v_user_effective_permissions` retournerait des lignes
 *        incohérentes (permission plateforme injectée dans les
 *        permissions d'une org).
 *    Pour migrer un scope, créer un nouveau code + déprécier l'ancien
 *    (suppression impossible si référencé).
 *
 * ⚠️ **Convention `platform.*` → `scopeKind = 'platform'`** — appliquée
 *    par le `.refine()` de `CreatePermissionSchema`. Le préfixe du code
 *    DOIT correspondre au scope :
 *      - `platform.xxx` → `scopeKind = 'platform'`
 *      - tout autre `domaine.xxx` → `scopeKind = 'organization'`
 *    Cette convention n'est PAS vérifiée par la DB (pas de CHECK
 *    correspondant) — c'est une règle métier projet. Elle évite les
 *    typos silencieuses (`platform.manage_users` créé avec scope
 *    `organization` produirait un 403 en prod sans erreur visible).
 *
 * ⚠️ **`description` = seul champ modifiable** — `UpdatePermissionSchema`
 *    n'expose QUE `description`. Toute tentative de modifier `code` ou
 *    `scopeKind` → 400 (`.strict()`).
 *
 * ⚠️ **DELETE bloqué sur FK** — si la permission est assignée à au moins
 *    un rôle (`role_permissions.permission_code`), le DELETE échoue
 *    avec SQLSTATE 23503 → **409 Conflict** via le filtre global. Pour
 *    "retirer" une permission d'usage, aucune alternative (pas de
 *    soft-disable) — il faut d'abord retirer la permission de tous les
 *    rôles qui la portent, puis supprimer.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `001_reference_data` (seed — 36 codes)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Regex d'un code permission — alignée sur `permissions_code_check`
 * (migration 0003). Format `domaine.verbe` en snake_case :
 *   - `organization.read`      ✓
 *   - `platform.manage_users`  ✓
 *   - `Members.manage`         ✗ (majuscule)
 *   - `organization-read`      ✗ (tiret au lieu du point)
 *   - `organization.read.extra` ✗ (deux points)
 */
export const PERMISSION_CODE_REGEX: RegExp = /^[a-z_]+\.[a-z_]+$/;

/**
 * Enum PostgreSQL `role_scope_kind` (migration 0003). Utilisé à la fois
 * par `roles.scope_kind` et `permissions.scope_kind` — même type.
 *
 * - `organization` : la permission porte sur une ressource org-scoped
 *   (une organisation, ses membres, sa comptabilité, etc.).
 * - `platform` : la permission porte sur les outils plateforme (admin,
 *   support, validation de règles).
 *
 * ⚠️ **Convention** : une permission dont le code commence par
 *    `platform.` DOIT avoir `scope_kind = 'platform'` (voir JSDoc
 *    en tête de fichier).
 */
export const ROLE_SCOPE_KINDS: readonly ['organization', 'platform'] = [
  'organization',
  'platform',
] as const;

/**
 * Type union des portées possibles. Dérivé de `ROLE_SCOPE_KINDS` — un
 * ajout dans le tuple propage automatiquement le type.
 */
export type RoleScopeKind = (typeof ROLE_SCOPE_KINDS)[number];

/**
 * Domaines canoniques actuels (2026 Q1) — **documentation uniquement**,
 * PAS d'enforcement dans le Zod (permet l'ajout de nouveaux domaines
 * sans changer le schéma). La liste sert de référence pour les devs qui
 * ajoutent une feature : choisir un domaine existant de préférence,
 * ou en ajouter un nouveau dans la seed + ici.
 *
 * ⚠️ **Non utilisé par le Zod** — le `.regex()` de `PERMISSION_CODE_REGEX`
 *    accepte n'importe quel `domaine.verbe` valide. Ce tuple est exposé
 *    pour les consommateurs TS qui veulent typer un domaine (ex. UI de
 *    filtre par domaine) ou pour les seeds.
 */
export const PERMISSION_DOMAINS: readonly [
  'organization',
  'members',
  'accounting',
  'parties',
  'documents',
  'invoices',
  'tax',
  'declarations',
  'payments',
  'audit',
  'integrations',
  'payroll',
  'platform',
] = [
  'organization',
  'members',
  'accounting',
  'parties',
  'documents',
  'invoices',
  'tax',
  'declarations',
  'payments',
  'audit',
  'integrations',
  'payroll',
  'platform',
] as const;

/**
 * Type union des domaines canoniques (2026 Q1). Dérivé de
 * `PERMISSION_DOMAINS` — un ajout dans le tuple propage automatiquement
 * le type.
 */
export type PermissionDomain = (typeof PERMISSION_DOMAINS)[number];

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — SOURCE DE VÉRITÉ RUNTIME
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /v1/access/permissions`.
 *
 * Filtres :
 *   - `scopeKind` — `organization` ou `platform`
 *   - `q`         — recherche ILIKE sur `code` et `description`
 *
 * Tri : `code ASC` (clé primaire string — curseur brut non encodé).
 */
export const ListPermissionsQuerySchema = z
  .object({
    /** Nombre max de résultats par page (1–200, défaut 50). */
    limit: z.coerce.number().int().min(1).max(200).default(50),
    /** Curseur opaque (dernier `code` de la page précédente). */
    cursor: z.string().optional(),
    /** Filtrer par portée (`organization` | `platform`). */
    scopeKind: z.enum(ROLE_SCOPE_KINDS).optional(),
    /** Recherche ILIKE sur `code` + `description` (1–100 chars). */
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/access/permissions`.
 * Utilisé dans les signatures de use-case et le pipe Zod.
 */
export type ListPermissionsQuery = z.infer<typeof ListPermissionsQuerySchema>;

/**
 * Corps de `POST /v1/access/permissions`.
 *
 * ⚠️ **`code` fait partie du body** (pas d'UUID server-generated — la
 *    PK est le code lui-même). Un `code` déjà existant → SQLSTATE
 *    23505 → **409 Conflict** via le filtre global.
 *
 * ⚠️ **Convention `platform.*` → `scopeKind = 'platform'`** — appliquée
 *    par le `.refine()` ci-dessous. Le préfixe du code DOIT correspondre
 *    au scope (défense en profondeur contre les typos).
 */
export const CreatePermissionSchema = z
  .object({
    /**
     * Code unique au format `domaine.verbe` (snake_case). Doit matcher
     * `PERMISSION_CODE_REGEX` et faire ≤ 80 chars.
     */
    code: z
      .string()
      .trim()
      .regex(
        PERMISSION_CODE_REGEX,
        'Format `domaine.verbe` attendu (ex. `organization.read`)',
      )
      .max(80),
    /**
     * Portée de la permission. Doit être cohérente avec le préfixe du
     * code (voir `.refine()` ci-dessous).
     */
    scopeKind: z.enum(ROLE_SCOPE_KINDS),
    /**
     * Description lisible (3–500 chars). Affichée dans l'UI de gestion
     * des rôles. Seul champ modifiable après création.
     */
    description: z.string().trim().min(3).max(500),
  })
  .strict()
  .refine(
    (dto) => {
      const isPlatformCode = dto.code.startsWith('platform.');
      return isPlatformCode === (dto.scopeKind === 'platform');
    },
    {
      message:
        'Le préfixe du code doit correspondre au scope : ' +
        '`platform.*` → `scopeKind = platform`, sinon ' +
        '`scopeKind = organization`',
      path: ['scopeKind'],
    },
  );

/**
 * Type inféré du corps de `POST /v1/access/permissions`.
 */
export type CreatePermissionDto = z.infer<typeof CreatePermissionSchema>;

/**
 * Corps de `PATCH /v1/access/permissions/:code`.
 *
 * ⚠️ **`code` et `scopeKind` immuables** — exclus du schéma par
 *    construction. Seul `description` est modifiable.
 *
 * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
 *    retourne l'état courant sans exécuter d'UPDATE inutile
 *    (sémantique PATCH idempotente).
 */
export const UpdatePermissionSchema = z
  .object({
    /**
     * Nouvelle description (3–500 chars). Seul champ modifiable. Si
     * absent, le repo retourne l'état courant sans UPDATE.
     */
    description: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `PATCH /v1/access/permissions/:code`.
 */
export type UpdatePermissionDto = z.infer<typeof UpdatePermissionSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// SELF-SERVICE — `GET /v1/me/permissions`
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ **Pourquoi un DTO dédié au self-service** : le contrôleur admin
//    (`/v1/access/permissions/*`) retourne des objets `PermissionResponse`
//    COMPLETS (`{ code, scopeKind, description }`) — adapté à l'UI de
//    gestion des rôles. Le self-service, lui, ne retourne qu'une **liste
//    de codes** — plus léger, plus simple à consommer par le frontend
//    authentifié qui n'a besoin que de savoir « puis-je faire X ? ».
//
// ⚠️ **`organizationId` requis** — la vue `v_user_effective_permissions`
//    est scopée par organisation (cf. dictionnaire). Sur une route
//    `/me/*`, `ctx.organizationId` est toujours `null` (pas de
//    `:organizationId` dans le path → `OrganizationGuard` no-op). Le
//    client DOIT donc fournir l'org cible via `?organizationId=`. Un
//    `organizationId` manquant → **400 Zod**.
//
// ⚠️ **`periodFrom` / `periodTo` optionnels** — pour les comptables
//    avec un `access_grant` restreint à une période (`periodFrom` /
//    `periodTo` sur la table `access_grants`). Un frontend qui n'a pas
//    besoin de filtrer les omet.

/**
 * Query params de `GET /v1/me/permissions`.
 *
 * `organizationId` requis, `periodFrom` / `periodTo` optionnels.
 * Validation stricte (`.strict()`) — un paramètre inconnu → 400.
 */
export const MyPermissionsQuerySchema = z
  .object({
    /**
     * UUID de l'organisation cible. **Requis** — la résolution des
     * permissions est toujours org-scoped (la vue
     * `v_user_effective_permissions` filtre par org).
     */
    organizationId: z.uuid({ message: 'UUID organizationId requis' }),
    /**
     * Début de la période de données accessible (YYYY-MM-DD). Filtre
     * les `access_grants` dont `period_from` est postérieur. Omis =
     * pas de borne basse.
     */
    periodFrom: z.iso.date().optional(),
    /**
     * Fin de la période de données accessible (YYYY-MM-DD). Filtre les
     * `access_grants` dont `period_to` est antérieur. Omis = pas de
     * borne haute.
     */
    periodTo: z.iso.date().optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/me/permissions`.
 */
export type MyPermissionsQuery = z.infer<typeof MyPermissionsQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'une permission — utilisée par
 * `GET /v1/access/permissions` (items) et `POST /v1/access/permissions`.
 *
 * Représentation complète d'une ligne `permissions` (3 champs) —
 * adaptée à l'UI de gestion des rôles (catalogue filtrable).
 */
export class PermissionResponse {
  /**
   * Code unique de la permission (format `domaine.verbe`). Immuable
   * après création.
   */
  @ApiProperty({
    description:
      'Code unique de la permission (format `domaine.verbe`). Immuable ' +
      'après création.',
    example: 'organization.read',
    pattern: '^[a-z_]+\\.[a-z_]+$',
  })
  code!: string;

  /**
   * Portée de la permission. `organization` = ressource org-scoped,
   * `platform` = outil plateforme. Immuable après création.
   */
  @ApiProperty({
    description:
      'Portée de la permission. `organization` = ressource org-scoped, ' +
      '`platform` = outil plateforme. Immuable après création.',
    enum: ROLE_SCOPE_KINDS,
    example: 'organization',
  })
  scopeKind!: RoleScopeKind;

  /**
   * Description lisible (affichée dans l'UI de gestion des rôles).
   * Seul champ modifiable après création.
   */
  @ApiProperty({
    description:
      'Description lisible (affichée dans l’UI de gestion des rôles). ' +
      'Seul champ modifiable après création.',
    minLength: 3,
    maxLength: 500,
    example: 'Consulter le profil et les paramètres de l’organisation',
  })
  description!: string;
}

/**
 * Réponse paginée de `GET /v1/access/permissions`.
 *
 * Curseur keyset brut (dernier `code` retourné) — pas d'encodage, pas
 * d'opacité. Le tri est `code ASC` (clé primaire string), donc le
 * curseur est directement le dernier code lu.
 */
export class ListPermissionsResponseDto {
  /**
   * Liste des permissions de la page courante.
   */
  @ApiProperty({
    description: 'Liste des permissions de la page courante.',
    type: [PermissionResponse],
  })
  items!: PermissionResponse[];

  /**
   * Code de la dernière permission de la page (curseur keyset brut —
   * non encodé). `null` si dernière page.
   */
  @ApiPropertyOptional({
    description:
      'Code de la dernière permission de la page (curseur keyset brut — ' +
      'non encodé). `null` si dernière page.',
    nullable: true,
    type: String,
    example: 'payments.read',
  })
  nextCursor!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/access/permissions`.
 *
 * Les décorateurs class-validator servent UNIQUEMENT à la doc OpenAPI —
 * la validation runtime est faite par `CreatePermissionSchema` via
 * `ZodValidationPipe`.
 */
export class CreatePermissionRequest {
  /**
   * Code unique au format `domaine.verbe` (snake_case). Convention :
   * préfixe `platform.` → scope plateforme, sinon scope organisation.
   */
  @ApiProperty({
    description:
      'Code unique au format `domaine.verbe` (snake_case). Convention : ' +
      'préfixe `platform.` → scope plateforme, sinon scope organisation.',
    pattern: '^[a-z_]+\\.[a-z_]+$',
    maxLength: 80,
    example: 'organization.read',
  })
  @IsString()
  @Matches(PERMISSION_CODE_REGEX)
  @MaxLength(80)
  code!: string;

  /**
   * Portée : `organization` (ressource org-scoped) ou `platform` (outil
   * plateforme). DOIT être cohérente avec le préfixe du code.
   */
  @ApiProperty({
    description:
      'Portée : `organization` (ressource org-scoped) ou `platform` ' +
      '(outil plateforme). DOIT être cohérent avec le préfixe du code.',
    enum: ROLE_SCOPE_KINDS,
    example: 'organization',
  })
  @IsIn(ROLE_SCOPE_KINDS)
  scopeKind!: RoleScopeKind;

  /**
   * Description lisible (3–500 chars). Affichée dans l'UI de gestion
   * des rôles.
   */
  @ApiProperty({
    description:
      'Description lisible (affichée dans l’UI de gestion des rôles). ' +
      '3 à 500 caractères.',
    minLength: 3,
    maxLength: 500,
    example: 'Consulter le profil et les paramètres de l’organisation',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  description!: string;
}

/**
 * Corps OpenAPI de `PATCH /v1/access/permissions/:code`.
 *
 * Seul `description` est modifiable — `code` et `scopeKind` sont
 * immuables (exclus par construction du schéma `.strict()`).
 */
export class UpdatePermissionRequest {
  /**
   * Nouvelle description (3–500 chars). Seul champ modifiable. Omis =
   * pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description:
      'Nouvelle description (3 à 500 caractères). Seul champ modifiable.',
    minLength: 3,
    maxLength: 500,
    example: 'Consulter le profil complet de l’organisation',
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  description?: string;
}

/**
 * Filtres OpenAPI de `GET /v1/access/permissions`.
 *
 * Tous optionnels — un GET sans query retourne la première page
 * (limit=50, tri `code ASC`).
 */
export class ListPermissionsQueryDto {
  /**
   * Nombre maximum de résultats par page (1–200, défaut 50).
   */
  @ApiPropertyOptional({
    description: 'Nombre maximum de résultats par page (1–200).',
    minimum: 1,
    maximum: 200,
    default: 50,
    example: 50,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  /**
   * Curseur opaque (dernier `code` retourné). Absent pour la première
   * page.
   */
  @ApiPropertyOptional({
    description:
      'Curseur opaque de la page précédente (dernier `code` retourné). ' +
      'Absent pour la première page.',
    example: 'payments.read',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  /**
   * Filtrer par portée (`organization` | `platform`).
   */
  @ApiPropertyOptional({
    description: 'Filtrer par portée.',
    enum: ROLE_SCOPE_KINDS,
    example: 'organization',
  })
  @IsOptional()
  @IsIn(ROLE_SCOPE_KINDS)
  scopeKind?: RoleScopeKind;

  /**
   * Recherche ILIKE sur `code` et `description` (1–100 chars).
   */
  @ApiPropertyOptional({
    description:
      'Recherche ILIKE sur `code` et `description`. 1–100 caractères.',
    minLength: 1,
    maxLength: 100,
    example: 'invoice',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/**
 * Réponse de `GET /v1/me/permissions`.
 *
 * Liste **triée alphabétiquement** des codes de permission que
 * l'utilisateur possède dans l'organisation ciblée. Vide si :
 *   - l'utilisateur n'a aucun rôle actif dans l'org ;
 *   - l'utilisateur n'est pas membre de l'org ;
 *   - l'org n'existe pas / est fermée (RLS) — pas d'erreur 404,
 *     **fail-closed** (set vide plutôt que fuite d'existence).
 *
 * ⚠️ **Aucune pagination** — un utilisateur a au plus 36 codes
 *    (le catalogue entier). Le Set tient dans un payload trivial.
 */
export class MyPermissionsResponseDto {
  /**
   * Codes de permission effectifs pour l'utilisateur dans l'organisation
   * ciblée. **Triés alphabétiquement**. Peut contenir à la fois des
   * codes `organization.*` (rôles org) et `platform.*` (rôles
   * plateforme via fallback). Vide si aucune permission.
   */
  @ApiProperty({
    description:
      'Codes de permission effectifs pour l’utilisateur dans l’organisation ' +
      'ciblée. **Triés alphabétiquement**. Peut contenir à la fois des ' +
      'codes `organization.*` (rôles org) et `platform.*` (rôles ' +
      'plateforme via fallback). Vide si aucune permission.',
    type: [String],
    example: [
      'accounting.read',
      'members.manage',
      'organization.read',
      'platform.manage_users',
    ],
  })
  permissions!: string[];
}

/**
 * Query params OpenAPI de `GET /v1/me/permissions`.
 *
 * `organizationId` requis (la vue `v_user_effective_permissions` est
 * org-scoped). `periodFrom` / `periodTo` optionnels pour les
 * access-grants restreints.
 */
export class MyPermissionsQueryDto {
  /**
   * UUID de l'organisation cible. **Requis** — la résolution des
   * permissions est toujours org-scoped.
   */
  @ApiProperty({
    description:
      'UUID de l’organisation cible. **Requis** — la résolution des ' +
      'permissions est toujours org-scoped (la vue ' +
      '`v_user_effective_permissions` filtre par org).',
    format: 'uuid',
    example: '11111111-1111-4111-8111-111111111111',
  })
  organizationId!: string;

  /**
   * Début de la période de données accessible (YYYY-MM-DD). Filtre les
   * `access_grants` dont `period_from` est postérieur. Omis = pas de
   * borne basse.
   */
  @ApiPropertyOptional({
    description:
      'Début de la période de données accessible (YYYY-MM-DD). ' +
      'Filtre les `access_grants` dont `period_from` est postérieur. ' +
      'Omis = pas de borne basse.',
    format: 'date',
    example: '2026-01-01',
  })
  periodFrom?: string;

  /**
   * Fin de la période de données accessible (YYYY-MM-DD). Filtre les
   * `access_grants` dont `period_to` est antérieur. Omis = pas de
   * borne haute.
   */
  @ApiPropertyOptional({
    description:
      'Fin de la période de données accessible (YYYY-MM-DD). ' +
      'Filtre les `access_grants` dont `period_to` est antérieur. ' +
      'Omis = pas de borne haute.',
    format: 'date',
    example: '2026-12-31',
  })
  periodTo?: string;
}
