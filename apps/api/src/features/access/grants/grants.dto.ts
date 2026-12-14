/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table
 * `platform_role_assignments`.
 *
 * ⚠️ **Table append-only avec révocation sémantique** :
 *    - Un INSERT crée une assignation **active** (`revoked_at = NULL`).
 *    - Un `revoke` (UPDATE) positionne `revoked_at = now()` et
 *      `revoked_by = $user` — l'assignation reste en base pour
 *      l'audit, mais n'est plus active.
 *    - **Aucun `DELETE`** (jamais de hard delete — trail d'audit
 *      permanent).
 *    - **Aucun `unrevoke`** — une révocation est **terminale**. Pour
 *      re-accorder un rôle plateforme, il faut créer une **nouvelle**
 *      assignation (`granted_at` différent).
 *
 * ⚠️ **Une seule assignation plateforme active par compte** —
 *    garantie par l'index unique partiel
 *    `platform_role_assignments_one_active_per_user_key` (migration 0035).
 *    Le use-case refuse toute nouvelle attribution quand un rôle actif
 *    existe déjà, sans révocation implicite. L'index protège aussi contre
 *    les doubles attributions plateforme hors de ce parcours.
 *
 * ⚠️ **`reason` (≥ 5 caractères après trim)** — CHECK DB
 *    `platform_role_assignments_reason_check` :
 *    `char_length(btrim(reason)) >= 5`. Appliqué en Zod via
 *    `.trim().min(5)` (défense en profondeur — la DB rejette aussi,
 *    mais un 400 Zod donne un message plus clair qu'un 23514 PG).
 *
 * ⚠️ **Différence `create.reason` vs `revoke.reason`** :
 *    - `create.reason` → **colonne** `platform_role_assignments.reason`
 *      (motif d'attribution, persistant).
 *    - `revoke.reason` → **NON persistant dans la ligne** (pas de
 *      colonne `revocation_reason`). Le service l'utilise pour
 *      **journaliser** dans `audit_events.reason`
 *      (action `access.platform_role.revoked`).
 *
 * ⚠️ **`grantedBy` déduit côté serveur** — JAMAIS dans le body. Le
 *    service utilise `ctx.userId` (SessionGuard). Ajouter `grantedBy`
 *    dans le schéma permettrait à un admin de falsifier la traçabilité.
 *
 * ⚠️ **`revokedBy` / `revokedAt` déduits côté serveur** — mêmes
 *    raisons. Le `revoke` utilise `ctx.userId` et `now()` — jamais
 *    fournis par le client.
 *
 * ⚠️ **PK = `id` (UUID)** — comme les autres tables. Le path param du
 *    contrôleur est `:id`.
 *
 * ⚠️ **Pas de champ `roleScopeKind` exposé** — les FK `role_id`
 *    pointent vers `roles(id)`. Le service vérifie en amont que le
 *    rôle est `scope_kind = 'platform'` (via
 *    `RolesRepository.findById`). Une tentative de créer une
 *    assignation sur un rôle org-scoped échouerait de toute façon sur
 *    le trigger `platform_role_assignments_scope` → SQLSTATE 23514 →
 *    409, mais un 400 applicatif est plus clair (service).
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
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
 * Longueur minimale du `reason` (motif d'attribution ou de révocation).
 * Alignée sur `platform_role_assignments_reason_check`
 * (`char_length(btrim(reason)) >= 5`).
 *
 * Exporté pour que les specs (repo + service) puissent y référer sans
 * hardcoder `5` — si la contrainte DB change, une seule constante à
 * mettre à jour.
 */
export const PLATFORM_ROLE_REASON_MIN_LENGTH: number = 5;

/**
 * Longueur maximale du `reason` — choix applicatif (pas de contrainte
 * DB). 500 chars correspond à la longueur d'un motif d'audit lisible
 * (pas un roman).
 */
export const PLATFORM_ROLE_REASON_MAX_LENGTH: number = 500;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — SOURCE DE VÉRITÉ RUNTIME
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /v1/access/platform-roles`.
 *
 * Filtres :
 *   - `userId`   — restreindre à un utilisateur donné
 *   - `roleId`   — restreindre à un rôle plateforme donné
 *   - `isActive` — `true` (assignations actives), `false` (révoquées)
 *   - `q`        — rechercher un identifiant, motif, utilisateur ou rôle
 *
 * Tri : `grantedAt DESC, id DESC` — curseur opaque base64url.
 *
 * ⚠️ **`isActive` accepte `boolean` ou `'true'`/`'false'`** (transform
 *    Zod) — la query HTTP arrive toujours en string.
 */
export const ListPlatformRoleAssignmentsQuerySchema = z
  .object({
    /** Nombre max de résultats par page (1–200, défaut 50). */
    limit: z.coerce.number().int().min(1).max(200).default(50),
    /** Curseur opaque base64url de la page précédente. */
    cursor: z.string().optional(),
    /** Filtrer sur un utilisateur donné (FK `users.id`). */
    userId: z.uuid().optional(),
    /** Filtrer sur un rôle plateforme donné (FK `roles.id`). */
    roleId: z.uuid().optional(),
    /** Rechercher un identifiant, motif, nom/e-mail utilisateur ou rôle. */
    q: z.string().trim().min(1).max(100).optional(),
    /**
     * Filtrer par état : `true` (actives, `revoked_at IS NULL`),
     * `false` (révoquées, `revoked_at IS NOT NULL`). Absent = toutes.
     * Accepte `boolean` ou `'true'`/`'false'` (transform → boolean).
     */
    isActive: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/access/platform-roles`.
 */
export type ListPlatformRoleAssignmentsQuery = z.infer<
  typeof ListPlatformRoleAssignmentsQuerySchema
>;

/**
 * Corps de `POST /v1/access/platform-roles`.
 *
 * Crée une nouvelle assignation de rôle plateforme. Le service :
 *   1. Vérifie que `userId` correspond à un utilisateur existant
 *      (FK `user_id`).
 *   2. Vérifie que `roleId` correspond à un rôle `scope_kind =
 *      'platform'` (via `RolesRepository.findById`) — sinon 400.
 *   3. Vérifie qu'aucune assignation active n'existe déjà pour le
 *      couple `(userId, roleId)` — sinon 409 (ou laisse la DB
 *      rejeter en 23505 → 409, selon la politique).
 *   4. INSERT avec `grantedBy = ctx.userId` et `granted_at = now()`.
 *   5. Journalise dans `audit_events` (action
 *      `access.platform_role.granted`).
 *
 * ⚠️ **`grantedBy` JAMAIS dans le body** — falsification de
 *    traçabilité. Le service utilise `ctx.userId`.
 *
 * ⚠️ **`reason` (≥ 5 chars, ≤ 500 chars)** — CHECK DB enforce, mais
 *    Zod rejette en amont avec un message clair (400 vs 23514).
 */
export const CreatePlatformRoleAssignmentSchema = z
  .object({
    /**
     * UUID de l'utilisateur à qui le rôle plateforme est attribué.
     * DOIT correspondre à un utilisateur existant (FK `users.id`).
     */
    userId: z.uuid(),
    /**
     * UUID du rôle plateforme à attribuer. DOIT être un rôle avec
     * `scope_kind = 'platform'` (vérifié côté service). Un rôle
     * org-scoped est refusé (400).
     */
    roleId: z.uuid(),
    /**
     * Pays fiscal fixe de l'affectation. `null` désigne un validateur
     * supranational; seuls les rôles disposant de `platform.validate_rules`
     * peuvent porter un pays.
     */
    taxScopeCountryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    /**
     * Motif de l'attribution (5–500 chars, persisté en base).
     * Copié dans `audit_events.reason` par le service.
     */
    reason: z
      .string()
      .trim()
      .min(
        PLATFORM_ROLE_REASON_MIN_LENGTH,
        `Motif trop court (min ${PLATFORM_ROLE_REASON_MIN_LENGTH} caractères)`,
      )
      .max(PLATFORM_ROLE_REASON_MAX_LENGTH),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/access/platform-roles`.
 */
export type CreatePlatformRoleAssignmentDto = z.infer<
  typeof CreatePlatformRoleAssignmentSchema
>;

/**
 * Corps de `DELETE /v1/access/platform-roles/:id` — révocation
 * sémantique (pas un hard delete).
 *
 * ⚠️ **`reason` NON stocké dans la ligne** — la table
 *    `platform_role_assignments` n'a **pas** de colonne
 *    `revocation_reason`. Le motif est **journalisé** par le service
 *    dans `audit_events.reason` (action `access.platform_role.revoked`).
 *
 * ⚠️ **`revokedBy` / `revokedAt` déduits côté serveur** — le service
 *    utilise `ctx.userId` et `now()`. Le body ne contient QUE le motif.
 *
 * ⚠️ **Idempotence aval** — la révocation est **terminale**. Un second
 *    `DELETE` sur la même assignation :
 *      - si déjà révoquée → le service vérifie l'état, retourne 409
 *        « already revoked » (ou 200 idempotent, selon la politique
 *        retenue) ;
 *      - si introuvable → 404.
 *    La signature du repo (`WHERE revoked_at IS NULL`) garantit qu'un
 *    second appel retourne `null` — le service décide du mapping.
 */
export const RevokePlatformRoleAssignmentSchema = z
  .object({
    /**
     * Motif de la révocation (5–500 chars). **NON persisté dans la
     * ligne** (pas de colonne `revocation_reason`) — journalisé dans
     * `audit_events.reason` par le service.
     */
    reason: z
      .string()
      .trim()
      .min(
        PLATFORM_ROLE_REASON_MIN_LENGTH,
        `Motif trop court (min ${PLATFORM_ROLE_REASON_MIN_LENGTH} caractères)`,
      )
      .max(PLATFORM_ROLE_REASON_MAX_LENGTH),
  })
  .strict();

/**
 * Type inféré du corps de `DELETE /v1/access/platform-roles/:id`.
 */
export type RevokePlatformRoleAssignmentDto = z.infer<
  typeof RevokePlatformRoleAssignmentSchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'une assignation de rôle plateforme.
 *
 * Une assignation est **toujours** retournée complète, y compris
 * quand elle est révoquée (le client peut ainsi afficher l'historique
 * ou vérifier qu'un rôle a bien été révoqué).
 */
export class PlatformRoleAssignmentResponse {
  /**
   * UUID de l'assignation (clé primaire).
   */
  @ApiProperty({
    description: 'UUID de l’assignation (clé primaire).',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * UUID de l'utilisateur qui porte le rôle (FK `users.id`).
   */
  @ApiProperty({
    description: 'UUID de l’utilisateur qui porte le rôle (FK `users.id`).',
    format: 'uuid',
  })
  userId!: string;

  /**
   * UUID du rôle plateforme attribué (FK `roles.id`, `scope_kind = 'platform'`).
   */
  @ApiProperty({
    description:
      'UUID du rôle plateforme attribué (FK `roles.id`, scope_kind = ' +
      '`platform`).',
    format: 'uuid',
  })
  roleId!: string;

  /** Pays fiscal fixe de l'affectation; `null` signifie supranational. */
  @ApiPropertyOptional({
    description:
      'Pays fiscal fixe de l’affectation; `null` signifie supranational.',
    type: String,
    nullable: true,
    example: 'CM',
  })
  taxScopeCountryCode!: string | null;

  /**
   * Motif de l'attribution (persisté en base). Distinct du motif de
   * révocation (qui va dans `audit_events`, pas dans la ligne).
   */
  @ApiProperty({
    description:
      'Motif de l’attribution (persisté en base). Distinct du motif ' +
      'de révocation (qui va dans `audit_events`, pas dans la ligne).',
    minLength: PLATFORM_ROLE_REASON_MIN_LENGTH,
    maxLength: PLATFORM_ROLE_REASON_MAX_LENGTH,
    example: 'Support technique — astreinte semaine 12',
  })
  reason!: string;

  /**
   * UUID de l'admin plateforme qui a créé l'assignation (déduit de
   * `ctx.userId` à la création).
   */
  @ApiProperty({
    description:
      'UUID de l’admin plateforme qui a créé l’assignation (déduit ' +
      'de `ctx.userId` à la création).',
    format: 'uuid',
  })
  grantedBy!: string;

  /**
   * Date et heure d'attribution (UTC, ISO 8601).
   */
  @ApiProperty({
    description: 'Date et heure d’attribution (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  grantedAt!: string;

  /**
   * Date et heure de révocation (UTC). `null` tant que l'assignation
   * est active.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Date et heure de révocation (UTC). `null` tant que ' +
      'l’assignation est active.',
    format: 'date-time',
    nullable: true,
  })
  revokedAt!: string | null;

  /**
   * UUID de l'admin plateforme qui a révoqué (déduit de `ctx.userId`
   * à la révocation). `null` tant que l'assignation est active.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID de l’admin plateforme qui a révoqué (déduit de ' +
      '`ctx.userId` à la révocation). `null` tant que l’assignation ' +
      'est active.',
    format: 'uuid',
    nullable: true,
  })
  revokedBy!: string | null;
}

/**
 * Réponse enrichie d'une ligne de liste d'attributions.
 *
 * Les libellés sont limités à la liste protégée par `PlatformRoleGuard`;
 * les endpoints de détail et de mutation conservent le DTO historique.
 */
export class PlatformRoleAssignmentListItemResponse extends PlatformRoleAssignmentResponse {
  @ApiProperty({ description: 'Nom affiché de l’utilisateur bénéficiaire.' })
  userFullName!: string;

  @ApiProperty({
    description: 'Adresse e-mail de l’utilisateur, si elle est renseignée.',
    type: String,
    nullable: true,
  })
  userEmail!: string | null;

  @ApiProperty({ description: 'Code métier du rôle plateforme attribué.' })
  roleCode!: string;

  @ApiProperty({ description: 'Libellé du rôle plateforme attribué.' })
  roleLabel!: string;

  @ApiProperty({
    description: 'Nom affiché de l’administrateur ayant accordé le rôle.',
  })
  grantedByFullName!: string;

  @ApiProperty({
    description:
      'Nom affiché de l’administrateur ayant révoqué le rôle, le cas échéant.',
    type: String,
    nullable: true,
  })
  revokedByFullName!: string | null;
}

/**
 * Réponse paginée de `GET /v1/access/platform-roles`.
 */
export class ListPlatformRoleAssignmentsResponseDto {
  /**
   * Liste des assignations de la page courante (actives ET révoquées,
   * sauf si `isActive` est filtré).
   */
  @ApiProperty({
    description:
      'Liste des assignations de la page courante (actives ET ' +
      'révoquées, sauf si `isActive` est filtré).',
    type: [PlatformRoleAssignmentListItemResponse],
  })
  items!: PlatformRoleAssignmentListItemResponse[];

  /**
   * Curseur opaque base64url pour la page suivante, ou `null` si
   * dernière page. Encodage interne : `{grantedAt, id}` (clé composite).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante, ou `null` si ' +
      'dernière page. Encodage interne : `{grantedAt, id}` (clé ' +
      'composite).',
    nullable: true,
    example:
      'eyJncmFudGVkQXQiOiIyMDI2LTAxLTE1VDA4OjAwOjAwLjAwMFoiLCJpZCI6Ii4uLiJ9',
  })
  nextCursor!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/access/platform-roles`.
 *
 * Miroir de `CreatePlatformRoleAssignmentSchema` pour Swagger.
 * Les décorateurs class-validator servent UNIQUEMENT à la doc OpenAPI —
 * la validation runtime est faite par le schéma Zod via
 * `ZodValidationPipe`.
 */
export class CreatePlatformRoleAssignmentRequest {
  /**
   * UUID de l'utilisateur à qui le rôle plateforme est attribué.
   * DOIT correspondre à un utilisateur existant (FK `users.id`).
   */
  @ApiProperty({
    description:
      'UUID de l’utilisateur à qui le rôle plateforme est attribué. ' +
      'DOIT correspondre à un utilisateur existant (FK `users.id`).',
    format: 'uuid',
  })
  @IsUUID()
  userId!: string;

  /**
   * UUID du rôle plateforme à attribuer. DOIT être un rôle avec
   * `scope_kind = 'platform'` (vérifié côté service). Un rôle
   * org-scoped est refusé (400).
   */
  @ApiProperty({
    description:
      'UUID du rôle plateforme à attribuer. DOIT être un rôle avec ' +
      '`scope_kind = platform` (vérifié côté service). Un rôle ' +
      'org-scoped est refusé (400).',
    format: 'uuid',
  })
  @IsUUID()
  roleId!: string;

  /**
   * Portée fiscale fixe de l'affectation. `null` autorise le validateur à
   * travailler sur tous les pays; renseignée, elle impose un pays unique.
   */
  @ApiPropertyOptional({
    description:
      'Pays ISO alpha-2 fixe du validateur fiscal. `null` signifie tous les ' +
      'pays; un code limite l’affectation à ce pays.',
    type: String,
    nullable: true,
    minLength: 2,
    maxLength: 2,
    example: 'CM',
  })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  taxScopeCountryCode?: string | null;

  /**
   * Motif de l'attribution (5–500 chars, persisté en base + copié
   * dans `audit_events.reason`).
   */
  @ApiProperty({
    description:
      'Motif de l’attribution (5 à 500 caractères, journalisé). ' +
      'Sera persisté dans la ligne ET copié dans `audit_events`.',
    minLength: PLATFORM_ROLE_REASON_MIN_LENGTH,
    maxLength: PLATFORM_ROLE_REASON_MAX_LENGTH,
    example: 'Support technique — astreinte semaine 12',
  })
  @IsString()
  @MinLength(PLATFORM_ROLE_REASON_MIN_LENGTH)
  @MaxLength(PLATFORM_ROLE_REASON_MAX_LENGTH)
  reason!: string;
}

/**
 * Corps OpenAPI de `DELETE /v1/access/platform-roles/:id`.
 *
 * Miroir de `RevokePlatformRoleAssignmentSchema` pour Swagger. **Seul
 * `reason`** — `revokedBy` et `revokedAt` sont déduits côté serveur.
 */
export class RevokePlatformRoleAssignmentRequest {
  /**
   * Motif de la révocation (5–500 chars). **NON persisté dans la
   * ligne** — journalisé dans `audit_events.reason` par le service.
   */
  @ApiProperty({
    description:
      'Motif de la révocation (5 à 500 caractères). **NON persisté ' +
      'dans la ligne** (pas de colonne `revocation_reason`) — journalisé ' +
      'dans `audit_events.reason` par le service.',
    minLength: PLATFORM_ROLE_REASON_MIN_LENGTH,
    maxLength: PLATFORM_ROLE_REASON_MAX_LENGTH,
    example: 'Fin de mission — retour au poste habituel',
  })
  @IsString()
  @MinLength(PLATFORM_ROLE_REASON_MIN_LENGTH)
  @MaxLength(PLATFORM_ROLE_REASON_MAX_LENGTH)
  reason!: string;
}

/**
 * Filtres OpenAPI de `GET /v1/access/platform-roles`.
 *
 * Tous optionnels — un GET sans query retourne la première page
 * (limit=50, tri `grantedAt DESC, id DESC`).
 */
export class ListPlatformRoleAssignmentsQueryDto {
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
   * Curseur opaque base64url de la page précédente. Absent pour la
   * première page.
   */
  @ApiPropertyOptional({
    description:
      'Curseur opaque base64url de la page précédente. Absent pour la ' +
      'première page.',
    example: 'eyJncmFudGVkQXQiOiIuLi4ifQ',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  /**
   * Filtrer sur un utilisateur donné (FK `users.id`).
   */
  @ApiPropertyOptional({
    description: 'Filtrer sur un utilisateur donné (FK `users.id`).',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;

  /**
   * Filtrer sur un rôle plateforme donné (FK `roles.id`).
   */
  @ApiPropertyOptional({
    description: 'Filtrer sur un rôle plateforme donné (FK `roles.id`).',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  /**
   * Recherche ILIKE sur les identifiants, motifs, utilisateurs et rôles.
   */
  @ApiPropertyOptional({
    description:
      'Recherche sur les identifiants, motifs, utilisateurs et rôles.',
    minLength: 1,
    maxLength: 100,
    example: 'Amina',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;

  /**
   * Filtrer par état : `true` (actives, `revoked_at IS NULL`),
   * `false` (révoquées, `revoked_at IS NOT NULL`). Absent = toutes.
   */
  @ApiPropertyOptional({
    description:
      'Filtrer par état : `true` (actives, `revoked_at IS NULL`), ' +
      '`false` (révoquées, `revoked_at IS NOT NULL`). Absent = toutes.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: string;
}
