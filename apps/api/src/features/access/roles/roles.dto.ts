/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table `roles`.
 *
 * ⚠️ **Table globale à colonne `organization_id` nullable** :
 *    - Un rôle **système** (`is_system = TRUE`) a `organization_id = NULL`
 *      — c'est un **modèle GUC** disponible pour toutes les organisations
 *      (`org_owner`, `org_admin`, `accountant`, `preparer`, `approver`,
 *      `viewer`, `platform_admin`, `rules_validator`, `support_agent` —
 *      9 rôles seedés par `001_reference_data.sql`).
 *    - Un rôle **custom** (`is_system = FALSE`) a `organization_id`
 *      **non null** — propre à une organisation (créé via la route
 *      organisationnelle correspondante).
 *
 * ⚠️ **RLS** (migrations `0011_row_level_security` et
 *    `0034_scoped_role_management`) :
 *    - Les rôles système sont lisibles par les utilisateurs authentifiés;
 *      les rôles personnalisés sont limités à leur organisation.
 *    - Les rôles système sont créés, renommés et configurés par un
 *      administrateur plateforme avec `platform.manage_users`.
 *    - Les rôles personnalisés sont créés, renommés, supprimés et
 *      configurés par l'organisation propriétaire (`members.manage`).
 *      Les administrateurs plateforme peuvent les lire via les routes
 *      `organizations/roles`, sans mutation.
 *    - Les associations de permissions doivent respecter le scope du rôle.
 *
 * ⚠️ **Contraintes DB enforce-side** :
 *      - `roles_custom_needs_organization` :
 *        `is_system = TRUE OR organization_id IS NOT NULL`
 *        → un rôle custom DOIT avoir une organisation.
 *      - `roles_platform_has_no_organization` :
 *        `scope_kind = 'organization' OR organization_id IS NULL`
 *        → un rôle plateforme NE PEUT PAS avoir d'organisation.
 *    Le `.superRefine()` de `CreateRoleSchema` applique les DEUX règles
 *    en Zod (defense-in-depth), PLUS une règle métier supplémentaire :
 *    un rôle système ne peut PAS être lié à une organisation (les rôles
 *    système sont des modèles globaux, même lorsque leur scope est
 *    `organization`).
 *
 * ⚠️ **Unicité composite** — l'index partiel
 *    `roles_code_key : (code, COALESCE(organization_id, '000…'))`
 *    garantit qu'un même `code` est unique par (rôle système → 1 seul
 *    dans toute la plateforme) OU par (orgId, code) pour les customs.
 *    Conséquence : `org_owner` (système) ne peut PAS être recréé comme
 *    rôle custom d'une org — la collision sur `(code, '000…')` échoue
 *    en 23505 → 409.
 *
 * ⚠️ **Champs immuables** — `code`, `scopeKind`, `organizationId`,
 *    `isSystem` sont FIGÉS après création, y compris pour un rôle système.
 *    Seul `label` est modifiable via `PATCH`; les permissions associées
 *    sont remplaçables via `PUT /:id/permissions` par l'administrateur
 *    habilité pour le rôle (plateforme pour les rôles système,
 *    organisation propriétaire pour les rôles personnalisés). Modifier
 *    l'identité du rôle
 *    casserait :
 *      - les assignments en cours (`access_grants.role_id`,
 *        `invitations.role_id`, `platform_role_assignments.role_id`
 *        pointent sur l'UUID, mais la sémantique scope/isSystem serait
 *        perdue) ;
 *      - `v_user_effective_permissions` (dérive du scope).
 *    Pour « renommer » un code, dupliquer + migrer les assignments,
 *    puis supprimer l'ancien.
 *
 * ⚠️ **Rôles système non supprimables** — le service et la policy RLS
 *    refusent leur suppression, même s'ils ne sont pas encore référencés.
 *    Les FK `access_grants.role_id`, `invitations.role_id` et
 *    `platform_role_assignments.role_id` empêchent également la suppression
 *    des rôles personnalisés référencés. Un rôle personnalisé non référencé
 *    peut être supprimé par l'administration de son organisation propriétaire.
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *   - `../permissions/permissions.dto.ts` (`ROLE_SCOPE_KINDS`,
 *     `RoleScopeKind`, `PERMISSION_CODE_REGEX` — source unique de
 *     l'enum PG `role_scope_kind` et du format des codes permission)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `0034_scoped_role_management`
 *   - `001_reference_data` (seed — 9 rôles système)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

import {
  PERMISSION_CODE_REGEX,
  ROLE_SCOPE_KINDS,
  type RoleScopeKind,
} from '../permissions/permissions.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Regex du `code` de rôle — alignée sur `roles_code_check`
 * (migration 0003) : `^[a-z_]+$` (snake_case strict, pas de chiffres,
 * pas de tirets).
 *
 * ⚠️ **Longueur bornée à 60** — choix applicatif (pas de contrainte
 *    DB) : un code plus long est probablement une erreur de saisie.
 */
export const ROLE_CODE_REGEX: RegExp = /^[a-z_]+$/;

/**
 * Les **9 codes** des rôles système seedés par `001_reference_data.sql`.
 * Réexporté ici comme **référence documentation** — les use-cases
 * (`CreateOrganizationUseCase` → `org_owner`, `InviteMemberUseCase` →
 * validation `roleId`) font un lookup par code via
 * `RolesRepository.findByCode(code, null)`.
 *
 * ⚠️ **Ne PAS importer ce constant pour `@RequirePermission(...)`** —
 *    ce sont des **codes de rôle**, pas des codes de permission. Le
 *    catalogue des permissions vit dans `permissions.dto.ts`
 *    (`PERMISSION_DOMAINS`).
 */
export const PLATFORM_ROLE_CODES: readonly [
  'platform_admin',
  'rules_validator',
  'support_agent',
] = ['platform_admin', 'rules_validator', 'support_agent'] as const;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — SOURCE DE VÉRITÉ RUNTIME
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /v1/access/roles`.
 *
 * Filtres :
 *   - `scopeKind`      — `organization` ou `platform`
 *   - `organizationId` — restreindre aux rôles custom d'une org
 *   - `isSystem`       — `true` (rôles GUC uniquement) ou `false`
 *   - `q`              — ILIKE sur `code` et `label`
 *
 * Tri : `createdAt DESC, id DESC` — curseur opaque base64url.
 *
 * ⚠️ **`isSystem` accepte `boolean` ou `'true'`/`'false'`** (transformation
 *    Zod) — la query HTTP arrive toujours en string.
 */
export const ListRolesQuerySchema = z
  .object({
    /** Nombre max de résultats par page (1–200, défaut 50). */
    limit: z.coerce.number().int().min(1).max(200).default(50),
    /** Curseur opaque base64url de la page précédente. */
    cursor: z.string().optional(),
    /** Filtrer par portée (`organization` | `platform`). */
    scopeKind: z.enum(ROLE_SCOPE_KINDS).optional(),
    /** Filtrer par organisation propriétaire (rôles custom uniquement). */
    organizationId: z.uuid().optional(),
    /**
     * Filtrer par nature : `true` (système GUC), `false` (custom).
     * Accepte `boolean` ou `'true'`/`'false'` (transform → boolean).
     */
    isSystem: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    /** Recherche ILIKE sur `code` et `label` (1–100 chars). */
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/access/roles`.
 */
export type ListRolesQuery = z.infer<typeof ListRolesQuerySchema>;

/**
 * Corps de `POST /v1/access/roles`.
 *
 * ⚠️ **Autorisation** : la route plateforme exige un rôle plateforme
 *    actif et `platform.manage_users`; elle crée uniquement des rôles
 *    système globaux. La création de rôles personnalisés passe par la
 *    route organisationnelle et `members.manage`.
 *
 * ⚠️ **Règles enforce-side via `.superRefine()`** :
 *    - `scopeKind` doit être `platform` sur la route d’administration
 *      plateforme.
 *    - `isSystem=true` → `organizationId` DOIT être `null`.
 *     - `isSystem=false` → `scopeKind='organization'` ET
 *       `organizationId` DOIT être un UUID (custom org-scoped)
 *
 * ⚠️ **`isSystem` défaut `false`** — les rôles personnalisés n'ont pas à
 *    le passer. Un rôle système est créé explicitement par un administrateur
 *    plateforme.
 */
export const CreateRoleSchema = z
  .object({
    /**
     * Code unique au format snake_case strict (`[a-z_]+`, ≤ 60 chars).
     * Immuable après création. Convention : préfixer par le domaine
     * (`billing_viewer`, `report_reader`).
     */
    code: z
      .string()
      .trim()
      .regex(
        ROLE_CODE_REGEX,
        'Code de rôle attendu (snake_case strict : `[a-z_]+`)',
      )
      .max(60),
    /**
     * Libellé lisible (2–120 chars). Affiché dans l'UI de gestion des
     * rôles. Seul champ modifiable via `PATCH`.
     */
    label: z.string().trim().min(2).max(120),
    /**
     * La route d’administration plateforme ne crée que des rôles
     * plateforme. Les rôles d’organisation sont créés dans leur périmètre.
     */
    scopeKind: z.enum(ROLE_SCOPE_KINDS),
    /**
     * UUID de l'organisation propriétaire (rôle custom uniquement).
     * DOIT être `null` si `isSystem=true`. Les rôles personnalisés sont
     * créés sur la route organisationnelle.
     */
    organizationId: z.uuid().nullable().optional(),
    /**
     * Créer un rôle système (modèle GUC disponible à toutes les
     * organisations). Défaut `false` (rôle custom). Un rôle système
     * ne peut PAS être lié à une organisation.
     */
    isSystem: z.boolean().default(false),
  })
  .strict()
  .superRefine((dto, ctx) => {
    if (dto.scopeKind !== 'platform') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'La route plateforme ne peut créer que des rôles de portée platform',
        path: ['scopeKind'],
      });
    }
    if (dto.isSystem) {
      // Rôle système : JAMAIS lié à une org (modèle GUC).
      if (dto.organizationId != null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Un rôle système (isSystem=true) ne peut pas être lié à une ' +
            'organisation — organizationId doit être null',
          path: ['organizationId'],
        });
      }
      return;
    }
    // Rôle custom : org-scoped obligatoire.
    if (dto.scopeKind !== 'organization') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Un rôle custom (isSystem=false) doit être org-scoped — ' +
          'scopeKind doit être `organization`',
        path: ['scopeKind'],
      });
    }
    if (dto.organizationId == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Un rôle custom (isSystem=false) doit être lié à une ' +
          'organisation — organizationId requis',
        path: ['organizationId'],
      });
    }
  });

/**
 * Type inféré du corps de `POST /v1/access/roles`.
 */
export type CreateRoleDto = z.infer<typeof CreateRoleSchema>;

/**
 * Corps restreint de création d’un rôle personnalisé d’organisation.
 *
 * La portée, le type système et l’organisation proviennent exclusivement
 * du contexte de route; ils ne sont jamais acceptés depuis le client.
 */
export const CreateOrganizationRoleSchema = z
  .object({
    code: z.string().trim().regex(ROLE_CODE_REGEX).max(60),
    label: z.string().trim().min(2).max(120),
  })
  .strict();

/** Type inféré du corps de `POST /v1/organizations/:organizationId/roles`. */
export type CreateOrganizationRoleDto = z.infer<
  typeof CreateOrganizationRoleSchema
>;

/** Corps OpenAPI de création d’un rôle personnalisé d’organisation. */
export class CreateOrganizationRoleRequest {
  @ApiProperty({
    description: 'Code du rôle personnalisé, en snake_case.',
    pattern: '^[a-z_]+$',
    maxLength: 60,
    example: 'billing_viewer',
  })
  code!: string;

  @ApiProperty({
    description: 'Libellé affiché du rôle.',
    minLength: 2,
    maxLength: 120,
    example: 'Lecteur de facturation',
  })
  label!: string;
}

/**
 * Corps de `PATCH /v1/access/roles/:id`.
 *
 * ⚠️ **`label` SEUL modifiable** — `code`, `scopeKind`, `organizationId`,
 *    `isSystem` sont immuables (voir JSDoc en tête de fichier). Les rôles
 *    système sont modifiés sur la route plateforme; les rôles personnalisés
 *    sur la route de leur organisation.
 *
 * ⚠️ **Body vide accepté** — si aucun champ n'est fourni, le repo
 *    retourne l'état courant sans exécuter d'UPDATE inutile
 *    (sémantique PATCH idempotente).
 *
 * ⚠️ **Rôles système** — le libellé est modifiable au même titre que celui
 *    d'un rôle personnalisé. Le schéma n'expose jamais les champs
 *    d'identité (`code`, `scopeKind`, `organizationId`, `isSystem`) :
 *    `.strict()` rejette donc toute tentative de les changer.
 */
export const UpdateRoleSchema = z
  .object({
    /**
     * Nouveau libellé (2–120 chars). Seul champ modifiable. Omis =
     * pas d'UPDATE.
     */
    label: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `PATCH /v1/access/roles/:id`.
 */
export type UpdateRoleDto = z.infer<typeof UpdateRoleSchema>;

/**
 * Corps de `PUT /v1/access/roles/:id/permissions`.
 *
 * Remplace **atomiquement** la liste complète des permissions du rôle
 * (`role_permissions` : DELETE + INSERT dans une transaction unique).
 * Idempotent — renvoyer la même liste 2 fois produit le même état.
 *
 * ⚠️ **Validation d'existence déléguée au repo** — Zod valide le
 *    **format** de chaque code (regex `domaine.verbe`), mais PAS son
 *    existence en base. Le repo vérifie que chaque `permissionCode`
 *    existe dans `permissions.code` (FK `role_permissions_permission_code_fkey`
 *    → SQLSTATE 23503 → 400 si code inconnu).
 *
 * ⚠️ Les permissions des rôles système et personnalisés peuvent être
 *    remplacées par leur administrateur autorisé respectif. Les permissions
 *    proposées et persistées doivent avoir le même scope que le rôle; les
 *    clés d'identité du rôle ne sont jamais touchées.
 *
 * ⚠️ **Tableau vide accepté** — permet de dépouiller complètement un
 *    rôle de ses permissions (retour à un rôle « coquille vide »).
 *
 * ⚠️ **Cap à 200 codes** — defence-in-depth (le catalogue n'a que 36
 *    entrées actuellement). Un tableau plus long est probablement une
 *    attaque par payload volumineux.
 */
export const SetRolePermissionsSchema = z
  .object({
    /**
     * Liste COMPLÈTE des codes de permission à assigner (remplace
     * l'existant). Chaque code doit matcher `PERMISSION_CODE_REGEX` et
     * faire ≤ 80 chars. Tableau vide accepté (dépouille le rôle).
     * Maximum 200 codes (cap défensif).
     */
    permissionCodes: z
      .array(z.string().trim().regex(PERMISSION_CODE_REGEX).max(80))
      .max(200),
  })
  .strict();

/**
 * Type inféré du corps de `PUT /v1/access/roles/:id/permissions`.
 */
export type SetRolePermissionsDto = z.infer<typeof SetRolePermissionsSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'un rôle.
 *
 * Représentation complète d'une ligne `roles` (7 champs) — adaptée à
 * l'UI de gestion des rôles (catalogue filtrable + fiche détail).
 */
export class RoleResponse {
  /**
   * UUID du rôle (clé primaire).
   */
  @ApiProperty({
    description: 'UUID du rôle (clé primaire).',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * Code unique au format snake_case (`[a-z_]+`, ≤ 60 chars). Immuable
   * après création.
   */
  @ApiProperty({
    description:
      'Code unique au format snake_case (`[a-z_]+`). Immuable après ' +
      'création. Ex. `org_owner`, `org_admin`, `accountant` pour les ' +
      'rôles système, ou `custom_billing_viewer` pour un rôle custom.',
    pattern: '^[a-z_]+$',
    maxLength: 60,
    example: 'org_admin',
  })
  code!: string;

  /**
   * Libellé lisible (2–120 chars). Affiché dans l'UI.
   */
  @ApiProperty({
    description: 'Libellé lisible (affiché dans l’UI). 2–120 caractères.',
    minLength: 2,
    maxLength: 120,
    example: 'Administrateur de l’organisation',
  })
  label!: string;

  /**
   * Portée : `organization` (org-scoped) ou `platform` (plateforme).
   * Immuable après création.
   */
  @ApiProperty({
    description:
      'Portée : `organization` (rôle org-scoped) ou `platform` ' +
      '(rôle plateforme). Immuable après création.',
    enum: ROLE_SCOPE_KINDS,
    example: 'organization',
  })
  scopeKind!: RoleScopeKind;

  /**
   * UUID de l'organisation propriétaire (rôle custom uniquement).
   * `null` pour un rôle système.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID de l’organisation propriétaire (rôle custom uniquement). ' +
      '`null` pour un rôle système (modèle GUC disponible à toutes les ' +
      'organisations).',
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  organizationId!: string | null;

  /**
   * Vrai si le rôle est un modèle système (seedé ou ajouté par un
   * administrateur plateforme). Son identité est immuable et il ne peut
   * pas être supprimé; son libellé et ses permissions restent gérables.
   */
  @ApiProperty({
    description:
      'Vrai si le rôle est un modèle système (seedé ou ajouté par un ' +
      'administrateur plateforme). Son identité est immuable et il ne ' +
      'peut pas être supprimé; son libellé et ses permissions restent ' +
      'gérables.',
    example: false,
  })
  isSystem!: boolean;

  /**
   * Date et heure de création (UTC, ISO 8601).
   */
  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  createdAt!: string;
}

/**
 * Réponse paginée de `GET /v1/access/roles`.
 */
export class ListRolesResponseDto {
  /**
   * Liste des rôles de la page courante.
   */
  @ApiProperty({
    description: 'Liste des rôles de la page courante.',
    type: [RoleResponse],
  })
  items!: RoleResponse[];

  /**
   * Curseur opaque base64url pour la page suivante, ou `null` si
   * dernière page. Encodage interne : `{createdAt, id}` (clé composite).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante, ou `null` si ' +
      'dernière page. Encodage interne : `{createdAt, id}` (clé composite).',
    nullable: true,
    example:
      'eyJjcmVhdGVkQXQiOiIyMDI2LTAxLTE1VDA4OjAwOjAwLjAwMFoiLCJpZCI6Ii4uLiJ9',
  })
  nextCursor!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse unitaire d'une association rôle ↔ permission.
 *
 * ⚠️ **Ce DTO n'est PAS exposé par un endpoint HTTP individuel** — la
 *    table est un ensemble (`set`). Il est fourni comme **référence de
 *    contrat** pour les use-cases internes (`ResolvePermissionsUseCase`)
 *    et pour les SDK clients générés depuis l'OpenAPI.
 *
 * Pour un endpoint HTTP, le format utilisé est
 * `RolePermissionsResponseDto` (`{ roleId, permissionCodes[] }`),
 * plus compact et sans redondance de `roleId`.
 */
export class RolePermissionResponse {
  @ApiProperty({
    description: 'UUID du rôle portant la permission (FK `roles.id`).',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  roleId!: string;

  @ApiProperty({
    description:
      'Code de la permission (format `domaine.verbe`, FK ' +
      '`permissions.code`).',
    pattern: '^[a-z_]+\\.[a-z_]+$',
    example: 'organization.read',
  })
  permissionCode!: string;
}

/**
 * Réponse de `GET /v1/access/roles/:roleId/permissions`.
 *
 * Format **compact** : le `roleId` n'apparaît qu'une fois (dans
 * l'enveloppe), pas dans chaque entrée. La liste `permissionCodes`
 * contient les codes **triés alphabétiquement** (contrat garanti par
 * le repository — voir `RolesPermissionsRepository.listByRole`).
 *
 * ⚠️ **Aucune pagination** — un rôle porte au maximum 36 permissions
 *    (le catalogue entier de la seed). La liste complète tient dans
 *    un payload de quelques kilo-octets.
 *
 * ⚠️ **Tableau vide accepté** — un rôle « coquille » sans aucune
 *    permission retourne `{ roleId, permissionCodes: [] }` avec
 *    statut **200 OK** (pas 404 — le rôle existe, il n'a simplement
 *    aucune permission associée).
 *
 * ⚠️ **Contrat partagé par `GET` et `PUT`** — les deux opérations
 *    utilisent cette classe et partagent la même forme, ce
 *    qui permet au frontend de traiter les deux avec le même code :
 *
 *    ```typescript
 *    // GET → état actuel
 *    const { roleId, permissionCodes } = await api.getRolePermissions(id);
 *
 *    // PUT → nouvel état (à comparer avec le GET après mutation)
 *    const updated = await api.setRolePermissions(id, { permissionCodes: [...] });
 *    // updated = { roleId, permissionCodes } — même forme que GET
 *    ```
 */
export class RolePermissionsResponseDto {
  @ApiProperty({
    description: 'UUID du rôle dont les permissions sont listées.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  roleId!: string;

  @ApiProperty({
    description:
      'Codes de permission assignés au rôle, **triés ' +
      'alphabétiquement**. Tableau vide si le rôle ne porte aucune ' +
      'permission (rôle « coquille » — pas d’erreur, juste vide).',
    type: [String],
    example: ['accounting.read', 'members.manage', 'organization.read'],
  })
  permissionCodes!: string[];
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/access/roles`.
 *
 * Miroir de `CreateRoleSchema` pour Swagger. Les décorateurs
 * class-validator servent UNIQUEMENT à la doc OpenAPI — la validation
 * runtime est faite par `CreateRoleSchema` via `ZodValidationPipe`.
 */
export class CreateRoleRequest {
  /**
   * Code unique au format snake_case (`[a-z_]+`, ≤ 60 chars).
   * Convention : préfixer par le domaine (`billing_viewer`,
   * `report_reader`).
   */
  @ApiProperty({
    description:
      'Code unique au format snake_case (`[a-z_]+`). Convention : ' +
      'préfixer par le domaine (`billing_viewer`, `report_reader`). ' +
      'Réservé aux rôles système : `org_owner`, `org_admin`, ' +
      '`accountant`, `preparer`, `approver`, `viewer`, ' +
      '`platform_admin`, `rules_validator`, `support_agent`.',
    pattern: '^[a-z_]+$',
    maxLength: 60,
    example: 'billing_viewer',
  })
  @IsString()
  @Matches(ROLE_CODE_REGEX)
  @MaxLength(60)
  code!: string;

  /**
   * Libellé lisible (2–120 chars).
   */
  @ApiProperty({
    description: 'Libellé lisible (2 à 120 caractères).',
    minLength: 2,
    maxLength: 120,
    example: 'Lecteur des factures',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  label!: string;

  /**
   * Portée fixe `platform` : la route plateforme ne crée pas de rôles
   * organisationnels.
   */
  @ApiProperty({
    description:
      'Portée fixe `platform`; les rôles organisationnels ne sont pas créés ici.',
    enum: ['platform'],
    example: 'platform',
  })
  @IsIn(['platform'])
  scopeKind!: RoleScopeKind;

  /**
   * UUID de l'organisation propriétaire (rôle custom uniquement).
   * DOIT être `null` si `isSystem=true`. DOIT être non-null si
   * `isSystem=false` (CHECK DB `roles_custom_needs_organization`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID de l’organisation propriétaire (rôle custom uniquement). ' +
      'DOIT être `null` si `isSystem = true`. `null` interdit si ' +
      '`isSystem = false` (CHECK DB `roles_custom_needs_organization`).',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  organizationId?: string | null;

  /**
   * Créer un rôle système (modèle GUC). Défaut `false` (rôle custom).
   * Un rôle système ne peut PAS être lié à une organisation.
   */
  @ApiPropertyOptional({
    description:
      'Créer un rôle système (modèle GUC disponible à toutes les ' +
      'organisations). Défaut `false` (rôle custom). Un rôle système ' +
      'ne peut PAS être lié à une organisation.',
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isSystem?: boolean;
}

/**
 * Corps OpenAPI de `PATCH /v1/access/roles/:id`.
 *
 * Seul `label` est modifiable — `code`, `scopeKind`, `organizationId`,
 * `isSystem` sont immuables.
 */
export class UpdateRoleRequest {
  /**
   * Nouveau libellé (2–120 chars). Seul champ modifiable. Omis = pas
   * d'UPDATE.
   */
  @ApiPropertyOptional({
    description:
      'Nouveau libellé (2 à 120 caractères). Seul champ modifiable — ' +
      '`code`, `scopeKind`, `organizationId`, `isSystem` sont immuables.',
    minLength: 2,
    maxLength: 120,
    example: 'Administrateur principal',
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  label?: string;
}

/**
 * Corps OpenAPI de `PUT /v1/access/roles/:id/permissions`.
 *
 * Remplace atomiquement la liste complète des permissions du rôle
 * (DELETE + INSERT transactionnel). Chaque code DOIT exister dans le
 * catalogue `permissions.code`.
 */
export class SetRolePermissionsRequest {
  /**
   * Liste COMPLÈTE des codes de permission à assigner au rôle
   * (remplace l'existant). Tableau vide = retire toutes les
   * permissions du rôle.
   */
  @ApiProperty({
    description:
      'Liste COMPLÈTE des codes de permission à assigner au rôle ' +
      '(remplace l’existant). Tableau vide = retire toutes les ' +
      'permissions du rôle. Chaque code DOIT exister dans le catalogue ' +
      '(`permissions.code`).',
    type: [String],
    example: ['organization.read', 'members.manage'],
  })
  @IsArray()
  @IsString({ each: true })
  @Matches(PERMISSION_CODE_REGEX, { each: true })
  @MaxLength(80, { each: true })
  permissionCodes!: string[];
}

/**
 * Filtres OpenAPI de `GET /v1/access/roles`.
 *
 * Tous optionnels — un GET sans query retourne la première page
 * (limit=50, tri `createdAt DESC, id DESC`).
 */
export class ListRolesQueryDto {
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
    example: 'eyJjcmVhdGVkQXQiOiIuLi4ifQ',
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
   * Filtrer par organisation propriétaire (rôles custom uniquement).
   * Les rôles système (`organizationId = null`) ne matchent pas.
   */
  @ApiPropertyOptional({
    description:
      'Filtrer par organisation propriétaire (rôles custom uniquement). ' +
      'Les rôles système (`organizationId = null`) ne matchent pas.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  /**
   * Filtrer par nature : `true` (rôles système GUC uniquement),
   * `false` (rôles custom uniquement). Absent = tous.
   */
  @ApiPropertyOptional({
    description:
      'Filtrer par nature : `true` (rôles système GUC uniquement), ' +
      '`false` (rôles custom uniquement). Absent = tous.',
    enum: ['true', 'false'],
    example: 'false',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isSystem?: string;

  /**
   * Recherche ILIKE sur `code` et `label` (1–100 chars).
   */
  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur `code` et `label`. 1–100 caractères.',
    minLength: 1,
    maxLength: 100,
    example: 'admin',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
