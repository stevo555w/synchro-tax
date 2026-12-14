/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table `accounting_categories`
 * — catégories de recettes et de dépenses propres à une organisation.
 *
 * La table contient deux portées : les catégories système partagées
 * (`is_system = true`, `organization_id = null`) et les catégories propres
 * à une organisation (`is_system = false`, organisation non nulle). Les
 * catégories système sont lisibles dans les espaces comptables et utilisables
 * par leurs écritures; leur administration est réservée à la plateforme.
 *
 * Les catégories d'organisation sont uniques par
 * `(organization_id, kind, code)` et les catégories système par
 * `(kind, code)`. Une catégorie système partagée peut avoir le même code
 * qu'une catégorie d'organisation.
 *
 * ⚠️ **Champs IMMUABLES** : `organizationId` (FK scoping), `kind`
 *    (catégorie sémantique — renommer casserait les écritures passées),
 *    `code` (référence stable — utilisée dans `accounting_entries.
 *    category_id`). `label`, `isActive` et les paramètres comptables sont
 *    modifiables via `PATCH`.
 *
 * Les organisations peuvent utiliser les catégories système partagées et
 * conserver leurs propres catégories. Les écritures et les correspondances
 * comptables valident la portée de l'organisation en base.
 *
 * ⚠️ **`is_active` défaut DB `TRUE`** — une catégorie créée est
 *    immédiatement sélectionnable dans le formulaire d'écriture. Pour
 *    la retirer des propositions (sans casser les écritures existantes),
 *    `PATCH { isActive: false }` (soft-disable).
 *
 * Les champs de configuration comptable optionnels décrivent le compte
 * d'imputation par défaut, sa classe, son type de grand livre, le compte de
 * contrepartie et une description métier. Les contraintes SQL garantissent
 * que le numéro et la classe du compte par défaut sont renseignés ensemble
 * et concordent.
 *
 * ⚠️ **DELETE = hard DELETE** — la contrainte FK
 *    `accounting_entries_category_id_organization_id_fkey`
 *    (NO ACTION) bloque la suppression si la catégorie est référencée
 *    par au moins une écriture → SQLSTATE 23503 → **409** via le
 *    filtre. Aucune alternative (pas de soft-delete dédié) — utiliser
 *    `isActive: false`.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0004_accounting` (table et contraintes de base)
 *   - `0011_row_level_security` (politiques tenant)
 *   - `0046_accounting_category_posting_config` (configuration comptable)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
  LEDGER_ACCOUNT_KINDS,
  type LedgerAccountKind,
} from '../../ledger/accounts/accounts.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum PostgreSQL `entry_kind` (migration `0003_organizations_access`).
 * Partagé entre `accounting_categories.kind` et `accounting_entries.kind`
 * — les deux tables utilisent le MÊME enum natif.
 *
 * - `income`  : recette (vente, subvention, remboursement reçu)
 * - `expense` : dépense (achat, charge, salaire, taxe)
 *
 * ⚠️ **Exporté publiquement** — les DTOs de `accounting-entries` doivent
 *    réutiliser cette constante pour rester alignés sur l'enum PG.
 */
export const ACCOUNTING_ENTRY_KINDS: readonly ['income', 'expense'] = [
  'income',
  'expense',
] as const;

/**
 * Type union des natures d'écriture comptable. Dérivé de
 * `ACCOUNTING_ENTRY_KINDS` — un ajout dans le tuple propage
 * automatiquement le type.
 */
export type AccountingEntryKind = (typeof ACCOUNTING_ENTRY_KINDS)[number];

/**
 * Regex du `code` de catégorie — alignée sur
 * `accounting_categories_code_check` (`code ~ '^[a-z0-9_]+$'`).
 *
 * Convention de nommage recommandée (non imposée par la DB) :
 *   - `sales_food`      (recette restauration)
 *   - `supplies_office` (dépense fournitures bureau)
 *   - `salaries`        (dépense salaires)
 *
 * Le préfixe dépend du `kind` mais n'est pas vérifié côté DB — c'est une
 * convention de seed/UX.
 */
export const ACCOUNTING_CATEGORY_CODE_REGEX: RegExp = /^[a-z0-9_]+$/;

/**
 * Format SQL des numéros de compte utilisés par la configuration d'une
 * catégorie : classe comptable de 1 à 8, suivie d'un à neuf chiffres.
 */
export const ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX: RegExp =
  /^[1-8][0-9]{1,9}$/;

/**
 * Pagination keyset `(created_at DESC, id DESC)`. `limit` borné pour
 * éviter les abus (max 200 = plafond global du projet).
 *
 * ⚠️ **Constante partagée entre schémas** — le `PAGINATION_SCHEMA`
 *    inline évite de dupliquer les règles `limit`/`cursor` sur chaque
 *    `List*QuerySchema` de la feature. Si un besoin diverge (ex. une
 *    route qui autorise `limit=500`), ne PAS modifier cette constante
 *    — créer un schéma dédié.
 */
const PAGINATION_SCHEMA = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
};

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — SOURCE DE VÉRITÉ RUNTIME
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /v1/accounting/categories`.
 *
 * Filtres :
 *   - `kind`      — `income` ou `expense`
 *   - `isActive`  — catégories actives uniquement
 *   - `scopeKind` — catégories système ou propres à l'organisation
 *   - `accountClass` — classe comptable de 1 à 8
 *   - `ledgerKind` — nature du compte de grand livre
 *   - `q`         — recherche ILIKE sur le libellé, le code, la description
 *     et les numéros de comptes configurés
 *   - `cursor` / `limit` — pagination keyset
 *     (tri `createdAt DESC, id DESC`)
 */
export const ListAccountingCategoriesQuerySchema = z
  .object({
    /** Nombre max de résultats par page (1–200, défaut 50). */
    limit: PAGINATION_SCHEMA.limit,
    /** Curseur opaque base64url de la page précédente. */
    cursor: PAGINATION_SCHEMA.cursor,
    /** Filtrer par nature (`income` | `expense`). */
    kind: z.enum(ACCOUNTING_ENTRY_KINDS).optional(),
    /**
     * Filtrer par état d'activation. Accepte `boolean` ou
     * `'true'`/`'false'` (transform → boolean). Absent = toutes
     * (actives + désactivées).
     */
    isActive: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    /** Filtrer par portée effective (`system` ou `organization`). */
    scopeKind: z.enum(['system', 'organization']).optional(),
    /** Filtrer sur une classe comptable de 1 à 8. */
    accountClass: z.coerce.number().int().min(1).max(8).optional(),
    /** Filtrer sur la nature du compte de grand livre. */
    ledgerKind: z.enum(LEDGER_ACCOUNT_KINDS).optional(),
    /**
     * Recherche ILIKE sur le libellé, le code, la description, le compte
     * par défaut et le compte de contrepartie (1–100 caractères).
     */
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/accounting/categories`.
 */
export type ListAccountingCategoriesQuery = z.infer<
  typeof ListAccountingCategoriesQuerySchema
>;

/**
 * Filtres de la liste de gestion plateforme. La portée `system` exclut
 * `organizationId`; la portée `organization` peut être filtrée par UUID.
 */
export const ListPlatformAccountingCategoriesQuerySchema =
  ListAccountingCategoriesQuerySchema.extend({
    organizationId: z.uuid().optional(),
  })
    .strict()
    .superRefine((query, context) => {
      if (query.scopeKind === 'system' && query.organizationId) {
        context.addIssue({
          code: 'custom',
          path: ['organizationId'],
          message: 'Une catégorie système ne peut pas cibler une organisation.',
        });
      }
    });

/** Type inféré des filtres de la liste plateforme. */
export type ListPlatformAccountingCategoriesQuery = z.infer<
  typeof ListPlatformAccountingCategoriesQuerySchema
>;

/**
 * Corps de `POST /v1/accounting/categories`.
 *
 * ⚠️ **`organizationId` ABSENT** — déduit de `ctx.organizationId`
 *    (`OrganizationGuard`). Le client n'a pas à le fournir.
 *
 * ⚠️ **Unicité composite** — un doublon sur
 *    `(organizationId, kind, code)` → SQLSTATE 23505 → **409** via
 *    le filtre global.
 *
 * ⚠️ **`isActive` défaut `TRUE`** — une catégorie créée est
 *    immédiatement sélectionnable.
 */
export const CreateAccountingCategorySchema = z
  .object({
    /**
     * Nature de la catégorie : `income` (recette) ou `expense`
     * (dépense). Immuable après création.
     */
    kind: z.enum(ACCOUNTING_ENTRY_KINDS),
    /**
     * Code technique stable (snake_case `[a-z0-9_]+`, ≤ 60 chars).
     * Unique par couple `(kind, code)` dans sa portée. Immuable après
     * création.
     */
    code: z
      .string()
      .trim()
      .regex(
        ACCOUNTING_CATEGORY_CODE_REGEX,
        'Code technique attendu (snake_case : `[a-z0-9_]+`)',
      )
      .max(60),
    /**
     * Libellé affiché (1–120 chars). Modifiable via `PATCH`.
     */
    label: z.string().trim().min(1).max(120),
    /** Numéro du compte d'imputation par défaut, conforme au contrôle SQL. */
    defaultAccountNumber: z
      .string()
      .regex(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
      .nullable()
      .optional(),
    /** Classe comptable de 1 à 8 associée au compte par défaut. */
    accountClass: z.number().int().min(1).max(8).nullable().optional(),
    /** Description métier facultative de la catégorie. */
    description: z.string().nullable().optional(),
    /** Numéro du compte de contrepartie, conforme au contrôle SQL. */
    counterpartyAccountNumber: z
      .string()
      .regex(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
      .nullable()
      .optional(),
    /** Type de compte de grand livre associé à la catégorie. */
    ledgerKind: z.enum(LEDGER_ACCOUNT_KINDS).nullable().optional(),
    /**
     * Catégorie active dès la création (défaut `true`). Une catégorie
     * inactive n'est pas proposée dans le formulaire d'écriture.
     */
    isActive: z.boolean().default(true),
  })
  .strict()
  .superRefine((category, context) => {
    const accountNumber = category.defaultAccountNumber ?? null;
    const accountClass = category.accountClass ?? null;

    if ((accountNumber === null) !== (accountClass === null)) {
      context.addIssue({
        code: 'custom',
        path: ['accountClass'],
        message:
          'Le numéro de compte par défaut et sa classe doivent être renseignés ensemble.',
      });
    } else if (
      accountNumber !== null &&
      accountClass !== null &&
      Number(accountNumber[0]) !== accountClass
    ) {
      context.addIssue({
        code: 'custom',
        path: ['accountClass'],
        message:
          'La classe comptable doit correspondre au premier chiffre du numéro de compte.',
      });
    }
  });

/**
 * Type inféré du corps de `POST /v1/accounting/categories`.
 */
export type CreateAccountingCategoryDto = z.infer<
  typeof CreateAccountingCategorySchema
>;

/**
 * Corps de création plateforme. Cette route ne crée que des catégories
 * système; les catégories organisationnelles passent par la route scoppée.
 * Le schéma strict partagé rejette notamment `scopeKind` et `organizationId`.
 */
export const CreatePlatformAccountingCategorySchema =
  CreateAccountingCategorySchema;

/** Type inféré du corps de création plateforme. */
export type CreatePlatformAccountingCategoryDto = z.infer<
  typeof CreatePlatformAccountingCategorySchema
>;

/**
 * Corps de `PATCH /v1/accounting/categories/:id`.
 *
 * ⚠️ **`kind` et `code` EXCLUS** — immuables après création :
 *      - `kind` change la sémantique de la catégorie — casserait le
 *        lien avec les écritures passées (une « catégorie recette »
 *        devenue « catégorie dépense » n'a aucun sens métier) ;
 *      - `code` est la référence stable utilisée par les seeds, les
 *        tests, et l'API publique.
 *    `label`, `isActive` et les paramètres comptables sont modifiables.
 *
 * ⚠️ **Compte par défaut et classe** — les modifier ou les effacer
 *    ensemble évite tout état incohérent; la contrainte SQL vérifie
 *    aussi le résultat du patch fusionné avec la ligne existante.
 *
 * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
 *    UPDATE inutile (PATCH idempotent).
 */
export const UpdateAccountingCategorySchema = z
  .object({
    /**
     * Nouveau libellé (1–120 chars). Omis = pas d'UPDATE.
     */
    label: z.string().trim().min(1).max(120).optional(),
    /** Nouveau numéro de compte par défaut, ou `null` pour le retirer. */
    defaultAccountNumber: z
      .string()
      .regex(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
      .nullable()
      .optional(),
    /** Nouvelle classe comptable, ou `null` pour la retirer. */
    accountClass: z.number().int().min(1).max(8).nullable().optional(),
    /** Nouvelle description métier, ou `null` pour la retirer. */
    description: z.string().nullable().optional(),
    /** Nouveau compte de contrepartie, ou `null` pour le retirer. */
    counterpartyAccountNumber: z
      .string()
      .regex(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
      .nullable()
      .optional(),
    /** Nouveau type de compte du grand livre, ou `null` pour le retirer. */
    ledgerKind: z.enum(LEDGER_ACCOUNT_KINDS).nullable().optional(),
    /**
     * Activer/désactiver la catégorie. Utiliser `false` pour « retirer »
     * la catégorie d'usage sans la supprimer (soft-disable). Omis = pas
     * d'UPDATE.
     */
    isActive: z.boolean().optional(),
  })
  .strict()
  .superRefine((patch, context) => {
    if (
      patch.defaultAccountNumber !== undefined &&
      patch.accountClass !== undefined &&
      ((patch.defaultAccountNumber === null) !==
        (patch.accountClass === null) ||
        (patch.defaultAccountNumber !== null &&
          patch.accountClass !== null &&
          Number(patch.defaultAccountNumber[0]) !== patch.accountClass))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['accountClass'],
        message:
          'Le numéro de compte par défaut et sa classe doivent être renseignés ensemble et correspondre.',
      });
    }
  });

/**
 * Type inféré du corps de `PATCH /v1/accounting/categories/:id`.
 */
export type UpdateAccountingCategoryDto = z.infer<
  typeof UpdateAccountingCategorySchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'une catégorie comptable.
 *
 * Projection API complète des colonnes de `accounting_categories`, adaptée
 * à l'administration et au sélecteur du formulaire d'écriture. Les champs
 * introduits pour la configuration des comptes sont toujours présents dans
 * la réponse; ils valent `null` quand ils ne sont pas configurés.
 */
export class AccountingCategoryResponse {
  /**
   * UUID de la catégorie.
   */
  @ApiProperty({
    description: 'UUID de la catégorie.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /** Organisation propriétaire; `null` pour une catégorie système partagée. */
  @ApiProperty({
    description:
      'UUID de l’organisation propriétaire; null pour une catégorie système.',
    type: String,
    format: 'uuid',
    nullable: true,
  })
  organizationId!: string | null;

  /** Nom lisible de l'organisation, présent sur les réponses plateforme. */
  @ApiPropertyOptional({
    description:
      'Nom commercial, sinon nom légal, de l’organisation propriétaire.',
    type: String,
    nullable: true,
  })
  organizationName?: string | null;

  /** Vrai pour une catégorie système partagée, immuable après création. */
  @ApiProperty({
    description:
      'Vrai pour une catégorie système partagée; faux pour une catégorie propre à une organisation.',
    example: false,
  })
  isSystem!: boolean;

  /**
   * Nature : `income` (recette) ou `expense` (dépense). **Immuable
   * après création.**
   */
  @ApiProperty({
    description:
      'Nature : `income` (recette) ou `expense` (dépense). ' +
      '**Immuable après création.**',
    enum: ACCOUNTING_ENTRY_KINDS,
    example: 'income',
  })
  kind!: AccountingEntryKind;

  /**
   * Code technique stable (snake_case). **Immuable après création.**
   * Unique par couple `(kind, code)` dans sa portée.
   */
  @ApiProperty({
    description:
      'Code technique stable (snake_case). **Immuable après création.** ' +
      'Unique par couple `(kind, code)` dans sa portée.',
    pattern: '^[a-z0-9_]+$',
    maxLength: 60,
    example: 'sales_food',
  })
  code!: string;

  /**
   * Libellé affiché (1–120 chars). Modifiable via `PATCH`.
   */
  @ApiProperty({
    description: 'Libellé affiché (1–120 caractères).',
    minLength: 1,
    maxLength: 120,
    example: 'Ventes restauration',
  })
  label!: string;

  /** Numéro du compte d'imputation par défaut, ou `null` si non configuré. */
  @ApiProperty({
    description:
      'Numéro du compte d’imputation par défaut. Null si non configuré.',
    type: String,
    nullable: true,
    pattern: '^[1-8][0-9]{1,9}$',
    example: '4110',
  })
  defaultAccountNumber!: string | null;

  /** Classe comptable du compte par défaut, entre 1 et 8, ou `null`. */
  @ApiProperty({
    description:
      'Classe comptable du compte par défaut, de 1 à 8. Null si non configurée.',
    type: Number,
    minimum: 1,
    maximum: 8,
    nullable: true,
    example: 4,
  })
  accountClass!: number | null;

  /** Description métier de la catégorie, ou `null` si non renseignée. */
  @ApiProperty({
    description: 'Description métier de la catégorie, ou null.',
    type: String,
    nullable: true,
    example: 'Produits issus des ventes de marchandises.',
  })
  description!: string | null;

  /** Numéro du compte de contrepartie, ou `null` si non configuré. */
  @ApiProperty({
    description: 'Numéro du compte de contrepartie, ou null.',
    type: String,
    nullable: true,
    pattern: '^[1-8][0-9]{1,9}$',
    example: '7010',
  })
  counterpartyAccountNumber!: string | null;

  /** Type du compte de grand livre associé, ou `null` si non configuré. */
  @ApiProperty({
    description: 'Type de compte du grand livre associé, ou null.',
    enum: LEDGER_ACCOUNT_KINDS,
    nullable: true,
    example: 'income',
  })
  ledgerKind!: LedgerAccountKind | null;

  /**
   * Catégorie active — sélectionnable dans le formulaire d'écriture.
   * Une catégorie désactivée reste lisible (écritures historiques).
   */
  @ApiProperty({
    description:
      'Catégorie active — sélectionnable dans le formulaire d’écriture. ' +
      'Une catégorie désactivée reste lisible (écritures historiques).',
    example: true,
  })
  isActive!: boolean;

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
 * Réponse paginée de `GET /v1/accounting/categories`.
 */
export class ListAccountingCategoriesResponseDto {
  /**
   * Liste des catégories de la page courante.
   */
  @ApiProperty({
    description: 'Liste des catégories de la page courante.',
    type: [AccountingCategoryResponse],
  })
  items!: AccountingCategoryResponse[];

  /**
   * Curseur opaque base64url pour la page suivante. `null` si dernière
   * page. Encodage interne : `{createdAt, id}` (clé composite).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante. `null` si ' +
      'dernière page. Encodage interne : `{createdAt, id}` (clé ' +
      'composite).',
    nullable: true,
    example:
      'eyJjcmVhdGVkQXQiOiIyMDI2LTAxLTE1VDA4OjAwOjAwLjAwMFoiLCJpZCI6Ii4uLiJ9',
  })
  nextCursor!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/accounting/categories`.
 *
 * Représentation OpenAPI uniquement — voir
 * `CreateAccountingCategorySchema` pour la validation réelle. Les
 * décorateurs class-validator servent UNIQUEMENT à la doc Swagger ; le
 * `ZodValidationPipe` fait la validation runtime.
 */
export class CreateAccountingCategoryRequest {
  /**
   * Nature : `income` (recette) ou `expense` (dépense).
   */
  @ApiProperty({
    description: 'Nature : `income` (recette) ou `expense` (dépense).',
    enum: ACCOUNTING_ENTRY_KINDS,
    example: 'income',
  })
  @IsIn(ACCOUNTING_ENTRY_KINDS)
  kind!: AccountingEntryKind;

  /**
   * Code technique stable (snake_case, unique par nature dans sa portée).
   */
  @ApiProperty({
    description:
      'Code technique (snake_case, unique pour cette nature dans sa portée).',
    pattern: '^[a-z0-9_]+$',
    maxLength: 60,
    example: 'sales_food',
  })
  @IsString()
  @Matches(ACCOUNTING_CATEGORY_CODE_REGEX)
  @MaxLength(60)
  code!: string;

  /**
   * Libellé affiché (1–120 chars).
   */
  @ApiProperty({
    description: 'Libellé affiché (1–120 caractères).',
    minLength: 1,
    maxLength: 120,
    example: 'Ventes restauration',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label!: string;

  /** Numéro du compte d'imputation par défaut; null pour le retirer. */
  @ApiPropertyOptional({
    description:
      'Numéro du compte d’imputation par défaut. Doit être fourni avec ' +
      'accountClass et commencer par sa classe. Null pour le retirer.',
    type: String,
    nullable: true,
    pattern: '^[1-8][0-9]{1,9}$',
    example: '4110',
  })
  @IsOptional()
  @IsString()
  @Matches(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
  defaultAccountNumber?: string | null;

  /**
   * Classe comptable associée au numéro par défaut; doit correspondre à son
   * premier chiffre. null pour la retirer avec le numéro.
   */
  @ApiPropertyOptional({
    description:
      'Classe comptable du compte par défaut (1–8); elle doit correspondre ' +
      'au premier chiffre du numéro fourni. Null pour la retirer avec le numéro.',
    type: Number,
    minimum: 1,
    maximum: 8,
    nullable: true,
    example: 4,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(8)
  accountClass?: number | null;

  /** Description métier facultative; null pour la retirer. */
  @ApiPropertyOptional({
    description: 'Description métier de la catégorie. Null pour la retirer.',
    type: String,
    nullable: true,
    example: 'Produits issus des ventes de marchandises.',
  })
  @IsOptional()
  @IsString()
  description?: string | null;

  /** Numéro du compte de contrepartie; null pour le retirer. */
  @ApiPropertyOptional({
    description: 'Numéro du compte de contrepartie. Null pour le retirer.',
    type: String,
    nullable: true,
    pattern: '^[1-8][0-9]{1,9}$',
    example: '7010',
  })
  @IsOptional()
  @IsString()
  @Matches(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
  counterpartyAccountNumber?: string | null;

  /** Type de compte du grand livre associé; null pour le retirer. */
  @ApiPropertyOptional({
    description: 'Type de compte du grand livre associé. Null pour le retirer.',
    enum: LEDGER_ACCOUNT_KINDS,
    nullable: true,
    example: 'income',
  })
  @IsOptional()
  @IsIn(LEDGER_ACCOUNT_KINDS)
  ledgerKind?: LedgerAccountKind | null;

  /**
   * Catégorie active dès la création (défaut `true`). Une catégorie
   * inactive n'est pas proposée dans le formulaire d'écriture.
   */
  @ApiPropertyOptional({
    description:
      'Catégorie active dès la création (défaut : `true`). Une catégorie ' +
      'inactive n’est pas proposée dans le formulaire d’écriture.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Corps OpenAPI de `PATCH /v1/accounting/categories/:id`.
 *
 * Représentation OpenAPI uniquement — voir
 * `UpdateAccountingCategorySchema` pour la validation réelle. `kind`,
 * `code`, la portée et l'identité système restent immuables.
 */
export class UpdateAccountingCategoryRequest {
  /**
   * Nouveau libellé (1–120 chars). Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouveau libellé (1–120 caractères).',
    minLength: 1,
    maxLength: 120,
    example: 'Ventes restauration (2026)',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label?: string;

  /** Nouveau numéro de compte d'imputation par défaut, ou null pour l'effacer. */
  @ApiPropertyOptional({
    description:
      'Numéro du compte d’imputation par défaut. Doit être fourni avec ' +
      'accountClass et commencer par sa classe. Null pour le retirer avec la classe.',
    type: String,
    nullable: true,
    pattern: '^[1-8][0-9]{1,9}$',
    example: '4110',
  })
  @IsOptional()
  @IsString()
  @Matches(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
  defaultAccountNumber?: string | null;

  /**
   * Nouvelle classe comptable associée au numéro par défaut, ou null pour
   * retirer la classe avec le numéro.
   */
  @ApiPropertyOptional({
    description:
      'Classe comptable du compte par défaut (1–8); elle doit correspondre ' +
      'au premier chiffre du numéro fourni. Null pour la retirer avec le numéro.',
    type: Number,
    minimum: 1,
    maximum: 8,
    nullable: true,
    example: 4,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(8)
  accountClass?: number | null;

  /** Nouvelle description métier, ou null pour l'effacer. */
  @ApiPropertyOptional({
    description: 'Description métier de la catégorie. Null pour la retirer.',
    type: String,
    nullable: true,
    example: 'Produits issus des ventes de marchandises.',
  })
  @IsOptional()
  @IsString()
  description?: string | null;

  /** Nouveau numéro de compte de contrepartie, ou null pour l'effacer. */
  @ApiPropertyOptional({
    description: 'Numéro du compte de contrepartie. Null pour le retirer.',
    type: String,
    nullable: true,
    pattern: '^[1-8][0-9]{1,9}$',
    example: '7010',
  })
  @IsOptional()
  @IsString()
  @Matches(ACCOUNTING_CATEGORY_ACCOUNT_NUMBER_REGEX)
  counterpartyAccountNumber?: string | null;

  /** Nouveau type de compte du grand livre associé, ou null pour l'effacer. */
  @ApiPropertyOptional({
    description: 'Type de compte du grand livre associé. Null pour le retirer.',
    enum: LEDGER_ACCOUNT_KINDS,
    nullable: true,
    example: 'income',
  })
  @IsOptional()
  @IsIn(LEDGER_ACCOUNT_KINDS)
  ledgerKind?: LedgerAccountKind | null;

  /**
   * Activer/désactiver la catégorie. Utiliser `false` pour « retirer »
   * la catégorie d'usage sans la supprimer (soft-disable).
   */
  @ApiPropertyOptional({
    description:
      'Activer/désactiver la catégorie. Utiliser `false` pour ' +
      '« retirer » la catégorie d’usage sans la supprimer ' +
      '(soft-disable).',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Filtres OpenAPI de `GET /v1/accounting/categories`.
 *
 * Tous optionnels — un GET sans query retourne la première page
 * (limit=50, tri `createdAt DESC, id DESC`).
 */
export class ListAccountingCategoriesQueryDto {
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
   * Filtrer par nature (`income` | `expense`).
   */
  @ApiPropertyOptional({
    description: 'Filtrer par nature.',
    enum: ACCOUNTING_ENTRY_KINDS,
    example: 'income',
  })
  @IsOptional()
  @IsIn(ACCOUNTING_ENTRY_KINDS)
  kind?: AccountingEntryKind;

  /**
   * Filtrer par état d'activation. Absent = toutes (actives +
   * désactivées).
   */
  @ApiPropertyOptional({
    description:
      'Filtrer par état d’activation. Absent = toutes (actives + ' +
      'désactivées).',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: string;

  /**
   * Filtrer par portée effective de la catégorie.
   */
  @ApiPropertyOptional({
    description: 'Filtrer par portée effective de la catégorie.',
    enum: ['system', 'organization'],
  })
  @IsOptional()
  @IsIn(['system', 'organization'])
  scopeKind?: 'system' | 'organization';

  /**
   * Filtrer par classe comptable de 1 à 8.
   */
  @ApiPropertyOptional({
    description: 'Filtrer par classe comptable de 1 à 8.',
    minimum: 1,
    maximum: 8,
    type: Number,
    example: 4,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(8)
  accountClass?: number;

  /**
   * Filtrer par type de compte du grand livre.
   */
  @ApiPropertyOptional({
    description: 'Filtrer par type de compte du grand livre.',
    enum: LEDGER_ACCOUNT_KINDS,
    example: 'asset',
  })
  @IsOptional()
  @IsIn(LEDGER_ACCOUNT_KINDS)
  ledgerKind?: LedgerAccountKind;

  /**
   * Recherche ILIKE sur le libellé, le code, la description et les
   * numéros de comptes configurés (1–100 caractères).
   */
  @ApiPropertyOptional({
    description:
      'Recherche ILIKE sur le libellé, le code, la description, le compte ' +
      'par défaut et le compte de contrepartie. 1–100 caractères.',
    minLength: 1,
    maxLength: 100,
    example: 'vente',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** Filtres OpenAPI de `GET /v1/platform/accounting/categories`. */
export class ListPlatformAccountingCategoriesQueryDto extends ListAccountingCategoriesQueryDto {
  /** Restreint la liste à une organisation propriétaire. */
  @ApiPropertyOptional({
    description: 'UUID de l’organisation propriétaire.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

/** Corps OpenAPI de `POST /v1/platform/accounting/categories` (catégorie système). */
export class CreatePlatformAccountingCategoryRequest extends CreateAccountingCategoryRequest {}
