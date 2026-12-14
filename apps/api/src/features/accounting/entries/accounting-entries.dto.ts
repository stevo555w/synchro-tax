/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table `accounting_entries`
 * — recettes et dépenses d'une organisation (UC-03).
 *
 * ⚠️ **Table ORG-SCOPED** — chaque écriture appartient à UNE organisation.
 *    RLS `accounting_entries_org_isolation` (migration 0011). Un user ne
 *    voit que les écritures de ses orgs actives.
 *
 * ⚠️ **Workflow append-only après validation** :
 *      - `draft`      → mutable (PATCH possible, DELETE possible tant que
 *                       pas référencée)
 *      - `validated`  → **immuable** (toute modification passe par
 *                       `CorrectEntryUseCase` ou `CancelEntryUseCase`)
 *      - `corrected`  → **terminal** (l'écriture a été remplacée par une
 *                       corrective `corrects_entry_id`)
 *      - `cancelled`  → **terminal** (annulée avec motif, jamais supprimée)
 *    Le trigger `accounting_entries_transition` + `accounting_entry_guard`
 *    enforce les transitions autorisées (table `state_transitions`,
 *    entité `accounting_entry`).
 *
 * ⚠️ **Champs IMMUABLES après création** : `organizationId`, `entryNumber`,
 *    `kind`, `createdBy`. `kind` et `entryNumber` sont référencés par les
 *    seeds et l'API publique ; `createdBy` est un invariant de traçabilité.
 *
 * ⚠️ **Champs SERVEUR** (jamais fournis par le client) :
 *      - `entryNumber` — généré par `DocumentSequencesRepository.nextValue`
 *      - `amountBase` — calculé par `ConvertAmountUseCase` (devise org)
 *      - `exchangeRate` — idem
 *      - `exchangeRateId` — idem (FK vers `exchange_rates.id` si pertinent)
 *      - `status` — toujours `draft` à la création
 *      - `createdBy` / `createdAt` / `updatedAt` — serveur
 *      - `validatedAt` / `validatedBy` — via `ValidateEntryUseCase`
 *      - `cancelledAt` / `cancelledBy` / `cancellationReason` — via
 *        `CancelEntryUseCase`
 *      - `correctsEntryId` / `correctionReason` — via
 *        `CorrectEntryUseCase`
 *      - `rowVersion` — trigger `bump_row_version`
 *
 * ⚠️ **Montants numériques en STRING** — `amount`, `amount_base`,
 *    `exchange_rate` sont exposés en string (comme `exchange_rates.rate`
 *    dans le module reference). Cela évite toute perte de précision JSON
 *    (`numeric(18,2)` peut dépasser `Number.MAX_SAFE_INTEGER`).
 *
 * ⚠️ **`entry_date` en string `YYYY-MM-DD`** — type SQL `date`, pas
 *    `timestamptz`. Le repo fait `entry_date::text` pour éviter les
 *    conversions Date ↔ timezone.
 *
 * ⚠️ **Recherche `q`** — ILIKE sur `description` ET `entry_number`.
 *    Un `TRX-2026` dans `q` matche les écritures de l'année.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *   - `../accounting-categories/accounting-categories.dto.ts`
 *     (`ACCOUNTING_ENTRY_KINDS`, `AccountingEntryKind` — même enum PG)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `0003_organizations_access` (state_transitions)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
  ACCOUNTING_ENTRY_KINDS,
  type AccountingEntryKind,
} from '../categories/accounting-categories.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum PostgreSQL `entry_status` — état du cycle de vie d'une écriture.
 *
 * Transitions autorisées (`state_transitions`, entité `accounting_entry`) :
 *   draft     → validated, cancelled
 *   validated → corrected, cancelled
 *   corrected → ∅ (terminal)
 *   cancelled → ∅ (terminal)
 */
export const ACCOUNTING_ENTRY_STATUSES: readonly [
  'draft',
  'validated',
  'corrected',
  'cancelled',
] = ['draft', 'validated', 'corrected', 'cancelled'] as const;

/**
 * Type union des statuts d'écriture comptable. Dérivé de
 * `ACCOUNTING_ENTRY_STATUSES` — un ajout dans le tuple propage
 * automatiquement le type.
 */
export type AccountingEntryStatus = (typeof ACCOUNTING_ENTRY_STATUSES)[number];

/**
 * Enum PostgreSQL `payment_method` — mode de paiement connu de
 * l'opération. Partagé avec `invoice_payments.method` et
 * `payment_attempts.method` (même type natif).
 */
export const PAYMENT_METHODS: readonly [
  'cash',
  'bank_transfer',
  'mobile_money',
  'other',
] = ['cash', 'bank_transfer', 'mobile_money', 'other'] as const;

/**
 * Type union des modes de paiement. Dérivé de `PAYMENT_METHODS` — un
 * ajout dans le tuple propage automatiquement le type.
 */
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Bornes applicatives de `description` — alignées sur
 * `accounting_entries_description_check` (1 ≤ btrim(description) ≤ 500).
 */
export const ACCOUNTING_ENTRY_DESCRIPTION_MIN: number = 1;
export const ACCOUNTING_ENTRY_DESCRIPTION_MAX: number = 500;

/**
 * Borne applicative de `correction_reason` — alignée sur
 * `accounting_entries_correction_reason`
 * (`corrects_entry_id IS NULL OR char_length(btrim(reason)) >= 3`).
 */
export const CORRECTION_REASON_MIN: number = 3;

/**
 * Borne applicative de `cancellation_reason` — la DB impose
 * `NOT NULL` quand `status = 'cancelled'` (via
 * `accounting_entries_cancelled_trace`) mais pas de minimum.
 * On impose 3 chars pour UX (cohérent avec correction).
 */
export const CANCELLATION_REASON_MIN: number = 3;

/**
 * Regex d'un montant NUMERIC(18,2) : 1 à 16 chiffres entiers, 0 à 2
 * décimales, strictement positif. Le signe est exclu — le sens
 * (recette/dépense) est porté par `kind`.
 */
export const AMOUNT_REGEX: RegExp = /^\d{1,16}(\.\d{1,2})?$/;

/**
 * Regex d'un code devise ISO 4217 (3 lettres majuscules).
 */
export const CURRENCY_CODE_REGEX: RegExp = /^[A-Z]{3}$/;

/**
 * Pagination keyset `(entry_date DESC, id DESC)`. `limit` borné pour
 * éviter les abus (plafond global du projet 200).
 *
 * ⚠️ **Constante partagée entre schémas** — le `PAGINATION_SCHEMA`
 *    inline évite de dupliquer les règles `limit`/`cursor` sur chaque
 *    `List*QuerySchema` de la feature. Si un besoin diverge, créer un
 *    schéma dédié.
 */
const PAGINATION_SCHEMA: {
  limit: z.ZodDefault<z.ZodNumber>;
  cursor: z.ZodOptional<z.ZodString>;
} = {
  limit: z.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
};

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — SOURCE DE VÉRITÉ RUNTIME
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /v1/accounting/entries`.
 *
 * Filtres :
 *   - `kind`           — income | expense
 *   - `status`         — draft | validated | corrected | cancelled
 *   - `categoryId`     — UUID catégorie
 *   - `partyId`        — UUID tiers
 *   - `entryDateFrom`  — date basse (inclusive)
 *   - `entryDateTo`    — date haute (inclusive)
 *   - `q`              — ILIKE sur description + entryNumber
 *   - `cursor` / `limit` — pagination keyset
 *     (tri `entryDate DESC, id DESC`)
 */
export const ListAccountingEntriesQuerySchema = z
  .object({
    /** Nombre max de résultats par page (1–200, défaut 50). */
    limit: PAGINATION_SCHEMA.limit,
    /** Curseur opaque base64url de la page précédente. */
    cursor: PAGINATION_SCHEMA.cursor,
    /** Filtrer par nature (`income` | `expense`). */
    kind: z.enum(ACCOUNTING_ENTRY_KINDS).optional(),
    /** Filtrer par statut dans le cycle de vie. */
    status: z.enum(ACCOUNTING_ENTRY_STATUSES).optional(),
    /** Filtrer par catégorie comptable (UUID). */
    categoryId: z.uuid().optional(),
    /** Filtrer par tiers (client/fournisseur, UUID). */
    partyId: z.uuid().optional(),
    /** Date basse inclusive (YYYY-MM-DD). */
    entryDateFrom: z.iso.date().optional(),
    /** Date haute inclusive (YYYY-MM-DD). */
    entryDateTo: z.iso.date().optional(),
    /** Recherche ILIKE sur `description` et `entryNumber` (1–100 chars). */
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/accounting/entries`.
 */
export type ListAccountingEntriesQuery = z.infer<
  typeof ListAccountingEntriesQuerySchema
>;

/**
 * Corps de `POST /v1/accounting/entries`.
 *
 * ⚠️ **`organizationId` ABSENT** — déduit de `ctx.organizationId`
 *    (`OrganizationGuard`).
 *
 * ⚠️ **`entryNumber`, `amountBase`, `exchangeRate`, `exchangeRateId`,
 *    `status`, `createdBy` ABSENTS** — calculés / renseignés côté
 *    serveur par `RecordEntryUseCase` (conversion FX +
 *    numérotation + statut initial).
 *
 * ⚠️ **`currency` optionnel** — si absent, le use-case utilise la
 *    devise de référence de l'organisation (`organizations.base_currency`)
 *    et `amountBase = amount`, `exchangeRate = 1`. Si fourni,
 *    conversion via `ConvertAmountUseCase` (fallback plateforme inclus).
 *
 * ⚠️ **`financialAccountId` optionnel** — compte de trésorerie
 *    rattaché (utile pour le rapprochement bancaire). Le use-case
 *    valide l'appartenance à l'org si fourni.
 */
export const CreateAccountingEntrySchema = z
  .object({
    /**
     * Nature : `income` (recette) ou `expense` (dépense). Immuable
     * après création.
     */
    kind: z.enum(ACCOUNTING_ENTRY_KINDS),
    /**
     * Date de l'opération au format ISO 8601 `YYYY-MM-DD` (type SQL
     * `date`, pas `timestamptz` — pas de timezone).
     */
    entryDate: z.iso.date(),
    /**
     * Montant strictement positif (NUMERIC(18,2)). Le signe est
     * porté par `kind` — pas par le montant.
     *
     * La valeur reste en string pour préserver exactement la précision
     * NUMERIC(18,2) lors de la persistance.
     */
    amount: z
      .string()
      .regex(AMOUNT_REGEX, 'Montant décimal positif (18,2) attendu')
      .refine((v) => parseFloat(v) > 0, 'Le montant doit être > 0')
      .describe('Montant à convertir'),
    /**
     * Code devise ISO 4217 (3 lettres majuscules). Omis = devise de
     * référence de l'organisation (`organizations.base_currency`).
     */
    currency: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 (3 lettres) attendu')
      .optional(),
    /**
     * UUID de la catégorie comptable. Le `kind` de la catégorie DOIT
     * correspondre au `kind` de l'écriture (vérifié côté service).
     */
    categoryId: z.uuid(),
    /**
     * Description libre (1–500 chars). Affichée dans toutes les vues
     * liste/détail. Peut contenir des caractères accentués (UTF-8).
     */
    description: z
      .string()
      .trim()
      .min(ACCOUNTING_ENTRY_DESCRIPTION_MIN)
      .max(ACCOUNTING_ENTRY_DESCRIPTION_MAX),
    /**
     * Mode de paiement connu de l'opération. `null` = non renseigné.
     * Ne conditionne pas la création — purement informatif (rapprochement
     * bancaire).
     */
    paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
    /**
     * UUID du tiers (client/fournisseur) concerné. `null` = écriture
     * sans tiers identifié. Le service vérifie l'appartenance à l'org.
     */
    partyId: z.uuid().nullable().optional(),
    /**
     * UUID du compte de trésorerie rattaché (rapprochement bancaire).
     * `null` = pas de compte (cash, opération hors trésorerie). Le
     * service vérifie l'appartenance à l'org.
     */
    financialAccountId: z.uuid().nullable().optional(),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/accounting/entries`.
 */
export type CreateAccountingEntryDto = z.infer<
  typeof CreateAccountingEntrySchema
>;

/**
 * Corps de `PATCH /v1/accounting/entries/:id` — **brouillon uniquement**.
 *
 * ⚠️ **`kind`, `entryNumber`, `organizationId`, `status` EXCLUS** —
 *    immuables. `kind` change la sémantique (income → expense n'a
 *    aucun sens). `entryNumber` est la référence stable publique.
 *    `status` change via les endpoints dédiés (`/validate`,
 *    `/correct`, `/cancel`).
 *
 * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
 *    UPDATE inutile (PATCH idempotent).
 *
 * ⚠️ **Recalcul FX** — si `amount` ou `currency` change, le use-case
 *    (Vague 3) recalcule `amountBase` et `exchangeRate` avant d'appeler
 *    le repo. Le client ne fournit JAMAIS ces valeurs.
 */
export const UpdateAccountingEntrySchema = z
  .object({
    /**
     * Nouvelle date de l'opération (YYYY-MM-DD). Omis = pas d'UPDATE.
     */
    entryDate: z.iso.date().optional(),
    /**
     * Nouveau montant en string (NUMERIC(18,2)). Le use-case parse
     * et valide `> 0`. Omis = pas d'UPDATE.
     *
     * ⚠️ **Différence de type avec `Create`** — voir JSDoc du fichier
     *    pour la note de cohérence (Create utilise `number`, Update
     *    utilise `string` pour préserver la précision).
     */
    amount: z
      .string()
      .regex(AMOUNT_REGEX, 'Montant décimal positif (18,2) attendu')
      .refine((v) => parseFloat(v) > 0, 'Le montant doit être > 0')
      .optional(),
    /**
     * Nouvelle devise ISO 4217. Omis = pas d'UPDATE (conserve la
     * devise courante).
     */
    currency: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 (3 lettres) attendu')
      .optional(),
    /**
     * Nouvelle catégorie comptable. Le `kind` de la catégorie doit
     * correspondre au `kind` de l'écriture. Omis = pas d'UPDATE.
     */
    categoryId: z.uuid().optional(),
    /**
     * Nouvelle description (1–500 chars). Omis = pas d'UPDATE.
     */
    description: z
      .string()
      .trim()
      .min(ACCOUNTING_ENTRY_DESCRIPTION_MIN)
      .max(ACCOUNTING_ENTRY_DESCRIPTION_MAX)
      .optional(),
    /**
     * Nouveau mode de paiement. `null` retire la valeur. Omis = pas
     * d'UPDATE.
     */
    paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
    /**
     * Nouveau tiers. `null` retire la valeur. Omis = pas d'UPDATE.
     */
    partyId: z.uuid().nullable().optional(),
    /**
     * Nouveau compte de trésorerie. `null` retire la valeur. Omis =
     * pas d'UPDATE.
     */
    financialAccountId: z.uuid().nullable().optional(),
  })
  .strict();

/**
 * Type inféré du corps de `PATCH /v1/accounting/entries/:id`.
 */
export type UpdateAccountingEntryDto = z.infer<
  typeof UpdateAccountingEntrySchema
>;

/**
 * Corps de `POST /v1/accounting/entries/:id/validate`.
 *
 * **Vide** — la validation utilise `ctx.userId` comme `validatedBy`.
 * Le schéma existe uniquement pour la cohérence OpenAPI (pas de body).
 */
export const ValidateAccountingEntrySchema = z.object({}).strict();

/**
 * Corps de `POST /v1/accounting/entries/:id/correct`.
 *
 * Crée une **nouvelle** écriture corrective (`correctsEntryId` =
 * original, `correctionReason` = `reason`) avec les valeurs corrigées
 * fournies. L'original passe `status = 'corrected'`.
 *
 * ⚠️ **`reason` requis (≥ 3 chars)** — CHECK DB
 *    `accounting_entries_correction_reason`. Traçabilité obligatoire
 *    pour un audit comptable.
 *
 * ⚠️ **Champs corrigés** — mêmes champs que `CreateAccountingEntry`,
 *    plus `reason`. L'`entryNumber` de la corrective est généré par
 *    le use-case (`DocumentSequencesRepository.nextValue`).
 */
export const CorrectAccountingEntrySchema = z
  .object({
    /**
     * Motif de la correction (≥ 3 chars). Journalisé dans
     * `correction_reason` (colonne) et `audit_events.reason`.
     */
    reason: z
      .string()
      .trim()
      .min(
        CORRECTION_REASON_MIN,
        `Motif de correction trop court (min ${CORRECTION_REASON_MIN} caractères)`,
      )
      .max(500),
    /**
     * Nouvelle date de l'opération (YYYY-MM-DD).
     */
    entryDate: z.iso.date(),
    /**
     * Nouveau montant (NUMERIC(18,2)). Strictement positif.
     *
     * La valeur reste en string pour préserver exactement la précision
     * NUMERIC(18,2) lors de la persistance.
     */
    amount: z
      .string()
      .regex(AMOUNT_REGEX, 'Montant décimal positif (18,2) attendu')
      .refine((v) => parseFloat(v) > 0, 'Le montant doit être > 0')
      .describe('Montant à convertir'),
    /**
     * Nouvelle devise ISO 4217. Omis = devise de référence de
     * l'organisation.
     */
    currency: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 (3 lettres) attendu')
      .optional(),
    /**
     * Nouvelle catégorie comptable. Le `kind` doit correspondre.
     */
    categoryId: z.uuid(),
    /**
     * Nouvelle description (1–500 chars).
     */
    description: z
      .string()
      .trim()
      .min(ACCOUNTING_ENTRY_DESCRIPTION_MIN)
      .max(ACCOUNTING_ENTRY_DESCRIPTION_MAX),
    /**
     * Nouveau mode de paiement. `null` retire la valeur.
     */
    paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
    /**
     * Nouveau tiers. `null` retire la valeur.
     */
    partyId: z.uuid().nullable().optional(),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/accounting/entries/:id/correct`.
 */
export type CorrectAccountingEntryDto = z.infer<
  typeof CorrectAccountingEntrySchema
>;

/**
 * Corps de `POST /v1/accounting/entries/:id/cancel`.
 *
 * ⚠️ **`reason` requis (≥ 3 chars)** — CHECK DB
 *    `accounting_entries_cancelled_trace` (cancellation_reason NOT NULL
 *    quand `status = 'cancelled'`). Traçabilité obligatoire.
 */
export const CancelAccountingEntrySchema = z
  .object({
    /**
     * Motif de l'annulation (≥ 3 chars). Journalisé dans
     * `cancellation_reason` (colonne) et `audit_events.reason`.
     */
    reason: z
      .string()
      .trim()
      .min(
        CANCELLATION_REASON_MIN,
        `Motif d'annulation trop court (min ${CANCELLATION_REASON_MIN} caractères)`,
      )
      .max(500),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/accounting/entries/:id/cancel`.
 */
export type CancelAccountingEntryDto = z.infer<
  typeof CancelAccountingEntrySchema
>;

/**
 * Query params de détection de doublons.
 *
 * - `periodFrom` / `periodTo` — bornes INCLUSIVES (`YYYY-MM-DD`),
 *   filtrées sur `entry_date`.
 * - `minOccurrences` — nombre minimum d'écritures dans un cluster pour
 *   le retourner (défaut 2 = toute paire potentielle).
 */
export const DetectDuplicatesQuerySchema = z
  .object({
    periodFrom: z.iso.date('Date YYYY-MM-DD attendue'),
    periodTo: z.iso.date('Date YYYY-MM-DD attendue'),
    minOccurrences: z.coerce.number().int().min(2).max(10).default(2),
  })
  .strict()
  .refine((dto) => dto.periodFrom <= dto.periodTo, {
    message: '`periodTo` doit être ≥ `periodFrom`',
    path: ['periodTo'],
  });

export type DetectDuplicatesQuery = z.infer<typeof DetectDuplicatesQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'une écriture comptable — **complète** (tous
 * champs métier, y compris nullables pour l'historique).
 *
 * ⚠️ **Ordre d'affichage** — les champs sont regroupés par nature
 *    (identité → montants → workflow → FX → traçabilité) pour la
 *    lisibilité de la doc générée.
 */
export class AccountingEntryResponse {
  /**
   * UUID de l'écriture.
   */
  @ApiProperty({
    description: 'UUID de l’écriture.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * UUID de l'organisation propriétaire. Déduit de
   * `ctx.organizationId` à la création, immuable.
   */
  @ApiProperty({
    description:
      'UUID de l’organisation propriétaire. Déduit de ' +
      '`ctx.organizationId` à la création, immuable.',
    format: 'uuid',
  })
  organizationId!: string;

  /**
   * Numéro lisible unique par organisation (ex. `TRX-2026-0042`).
   * Généré par `DocumentSequencesRepository.nextValue`. **Immuable.**
   */
  @ApiProperty({
    description:
      'Numéro lisible unique par organisation (ex. `TRX-2026-0042`). ' +
      'Généré par `DocumentSequencesRepository.nextValue`. ' +
      '**Immuable.**',
    maxLength: 40,
    example: 'TRX-2026-0042',
  })
  entryNumber!: string;

  /**
   * Nature : `income` (recette) ou `expense` (dépense). **Immuable.**
   */
  @ApiProperty({
    description:
      'Nature : `income` (recette) ou `expense` (dépense). ' + '**Immuable.**',
    enum: ACCOUNTING_ENTRY_KINDS,
    example: 'expense',
  })
  kind!: AccountingEntryKind;

  /**
   * Date de l'opération (YYYY-MM-DD). Type SQL `date`, pas de
   * timezone.
   */
  @ApiProperty({
    description: 'Date de l’opération (YYYY-MM-DD).',
    format: 'date',
    example: '2026-01-15',
  })
  entryDate!: string;

  /**
   * Montant dans la devise de l'écriture (`currency`), NUMERIC(18,2).
   * Strictement positif.
   */
  @ApiProperty({
    description:
      'Montant dans la devise de l’écriture (`currency`), ' +
      'NUMERIC(18,2). Sérieusement positif.',
    example: '150000.00',
  })
  amount!: string;

  /**
   * Code devise ISO 4217 du montant.
   */
  @ApiProperty({
    description: 'Code devise ISO 4217 du montant.',
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
  })
  currency!: string;

  /**
   * UUID de la catégorie comptable (`kind` doit correspondre).
   */
  @ApiProperty({
    description: 'UUID de la catégorie comptable (`kind` doit correspondre).',
    format: 'uuid',
  })
  categoryId!: string;

  /**
   * Description libre (1–500 chars).
   */
  @ApiProperty({
    description: 'Description libre (1–500 caractères).',
    minLength: 1,
    maxLength: 500,
    example: 'Achat fournitures bureau',
  })
  description!: string;

  /**
   * Mode de paiement connu de l'opération. `null` = non renseigné.
   */
  @ApiPropertyOptional({
    description: 'Mode de paiement connu de l’opération.',
    enum: PAYMENT_METHODS,
    nullable: true,
    example: 'mobile_money',
  })
  paymentMethod!: PaymentMethod | null;

  /**
   * UUID du tiers (client ou fournisseur) concerné, si applicable.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du tiers (client ou fournisseur) concerné, si applicable.',
    format: 'uuid',
    nullable: true,
  })
  partyId!: string | null;

  /**
   * Statut dans le cycle de vie : `draft`, `validated`, `corrected`
   * ou `cancelled`.
   */
  @ApiProperty({
    description:
      'Statut dans le cycle de vie : `draft`, `validated`, ' +
      '`corrected` ou `cancelled`.',
    enum: ACCOUNTING_ENTRY_STATUSES,
    example: 'draft',
  })
  status!: AccountingEntryStatus;

  /**
   * UUID de l'utilisateur créateur (immuable).
   */
  @ApiProperty({
    description: 'UUID de l’utilisateur créateur (immuable).',
    format: 'uuid',
  })
  createdBy!: string;

  /**
   * Date et heure de création (UTC, ISO 8601).
   */
  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
  })
  createdAt!: string;

  /**
   * Date et heure de la dernière modification (UTC, ISO 8601).
   */
  @ApiProperty({
    description: 'Date et heure de la dernière modification (UTC).',
    format: 'date-time',
  })
  updatedAt!: string;

  /**
   * Date de validation. `null` tant que `status` n'est pas `validated`
   * / `corrected` / `cancelled`.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Date de validation. `null` tant que `status` n’est pas ' +
      '`validated` / `corrected` / `cancelled`.',
    format: 'date-time',
    nullable: true,
  })
  validatedAt!: string | null;

  /**
   * UUID de l'utilisateur qui a validé.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'UUID de l’utilisateur qui a validé.',
    format: 'uuid',
    nullable: true,
  })
  validatedBy!: string | null;

  /**
   * UUID de l'écriture corrigée par celle-ci. Renseigné uniquement
   * pour les écritures correctives.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID de l’écriture corrigée par celle-ci. Renseigné ' +
      'uniquement pour les écritures correctives.',
    format: 'uuid',
    nullable: true,
  })
  correctsEntryId!: string | null;

  /**
   * Motif de la correction (≥ 3 chars). Renseigné uniquement pour
   * les écritures correctives.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Motif de la correction (≥ 3 caractères). Renseigné ' +
      'uniquement pour les écritures correctives.',
    nullable: true,
  })
  correctionReason!: string | null;

  /**
   * Date d'annulation. `null` tant que `status ≠ cancelled`.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Date d’annulation. `null` tant que `status ≠ cancelled`.',
    format: 'date-time',
    nullable: true,
  })
  cancelledAt!: string | null;

  /**
   * UUID de l'utilisateur qui a annulé.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'UUID de l’utilisateur qui a annulé.',
    format: 'uuid',
    nullable: true,
  })
  cancelledBy!: string | null;

  /**
   * Motif de l'annulation (≥ 3 chars). Renseigné uniquement pour les
   * écritures annulées.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Motif de l’annulation (≥ 3 caractères). Renseigné ' +
      'uniquement pour les écritures annulées.',
    nullable: true,
  })
  cancellationReason!: string | null;

  /**
   * Taux de conversion appliqué de `currency` vers la devise de
   * référence de l'organisation. `1` si `currency` == devise org.
   */
  @ApiProperty({
    description:
      'Taux de conversion appliqué de `currency` vers la devise de ' +
      'référence de l’organisation. `1` si `currency` == devise org.',
    example: '1.0000000000',
  })
  exchangeRate!: string;

  /**
   * Montant converti dans la devise de référence de l'organisation,
   * NUMERIC(18,2). Positif.
   */
  @ApiProperty({
    description:
      'Montant converti dans la devise de référence de l’organisation, ' +
      'NUMERIC(18,2). Positif.',
    example: '150000.00',
  })
  amountBase!: string;

  /**
   * UUID du taux de change utilisé (FK `exchange_rates.id`). `null`
   * si conversion par défaut (devise = devise org).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du taux de change utilisé (FK `exchange_rates.id`). ' +
      '`null` si conversion par défaut (devise = devise org).',
    format: 'uuid',
    nullable: true,
  })
  exchangeRateId!: string | null;

  /**
   * UUID du compte de trésorerie rattaché (pour le rapprochement).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du compte de trésorerie rattaché (pour le rapprochement).',
    format: 'uuid',
    nullable: true,
  })
  financialAccountId!: string | null;

  /**
   * UUID de l'écriture de journal liée (partie double).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'UUID de l’écriture de journal liée (partie double).',
    format: 'uuid',
    nullable: true,
  })
  journalEntryId!: string | null;

  /**
   * Version de la ligne, incrémentée à chaque modification (verrou
   * optimiste — voir `bump_row_version`).
   */
  @ApiProperty({
    description:
      'Version de la ligne, incrémentée à chaque modification ' +
      '(verrou optimiste — voir `bump_row_version`).',
    minimum: 1,
    example: 1,
  })
  rowVersion!: number;

  /**
   * Indicateur calculé par la vue `v_accounting_entries_overview` :
   * **vrai** si l'écriture a AU MOINS UNE pièce justificative
   * rattachée. Présent uniquement dans les réponses `GET /` (liste)
   * et `GET /:id` (détail). Absent des réponses de mutation.
   */
  @ApiPropertyOptional({
    description:
      'Indicateur calculé par la vue `v_accounting_entries_overview` : ' +
      '**vrai** si l’écriture a AU MOINS UNE pièce justificative ' +
      'rattachée (`document_links` pointant sur cette écriture, dont ' +
      'le `documents.deleted_at IS NULL`). ' +
      '**Présent uniquement** dans les réponses de `GET /` (liste) et ' +
      '`GET /:id` (détail). Absent des réponses de mutation.',
    example: false,
  })
  hasDocument?: boolean;

  /**
   * Indicateur calculé par la vue : **vrai** si l'écriture est
   * `validated` ET n'a **AUCUNE** pièce justificative rattachée.
   * Pilote le badge « Receipt missing » de l'écran Transactions
   * (cf. UC-03).
   */
  @ApiPropertyOptional({
    description:
      'Indicateur calculé par la vue : **vrai** si l’écriture est ' +
      '`validated` ET n’a **AUCUNE** pièce justificative rattachée. ' +
      'Pilote le badge « Receipt missing » de l’écran Transactions ' +
      '(cf. UC-03). Faux pour les brouillons et les écritures non ' +
      'validées (l’absence de justificatif n’est pas encore un ' +
      'manquement). **Présent uniquement** dans les réponses de ' +
      '`GET /` (liste) et `GET /:id` (détail). Absent des réponses de ' +
      'mutation.',
    example: false,
  })
  receiptMissing?: boolean;
}

/**
 * Réponse paginée de `GET /v1/accounting/entries`.
 */
export class ListAccountingEntriesResponseDto {
  /**
   * Liste des écritures de la page courante.
   */
  @ApiProperty({
    description: 'Liste des écritures de la page courante.',
    type: [AccountingEntryResponse],
  })
  items!: AccountingEntryResponse[];

  /**
   * Curseur opaque base64url pour la page suivante. `null` si dernière
   * page. Encodage interne : `{d: "YYYY-MM-DD", i: uuid}` (clé
   * composite `entryDate` + `id`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante. `null` si ' +
      'dernière page. Encodage interne : `{d: "YYYY-MM-DD", i: uuid}` ' +
      '(clé composite `entryDate` + `id`).',
    nullable: true,
    example: 'eyJkIjoiMjAyNi0wMS0xNSIsImkiOiIuLi4ifQ',
  })
  nextCursor!: string | null;
}

/** Point mensuel du cashflow retourné par le dashboard comptable. */
export class DashboardCashflowItemResponse {
  @ApiProperty({ example: '2026-01' })
  month!: string;

  @ApiProperty({ example: '125000.00' })
  income!: string;

  @ApiProperty({ example: '45000.00' })
  expenses!: string;

  @ApiProperty({ example: '80000.00' })
  net!: string;

  @ApiProperty({ example: 12 })
  entries!: number;
}

/** Solde d’un compte inclus dans la balance du dashboard. */
export class DashboardTrialBalanceItemResponse {
  @ApiProperty({ format: 'uuid' })
  ledgerAccountId!: string;

  @ApiProperty({ example: '411' })
  number!: string;

  @ApiProperty({ example: 'Clients' })
  label!: string;

  @ApiProperty({ example: '100000.00' })
  totalDebit!: string;

  @ApiProperty({ example: '25000.00' })
  totalCredit!: string;

  @ApiProperty({ example: '75000.00' })
  balance!: string;
}

/** Totaux consolidés du cashflow. */
export class DashboardTotalsResponse {
  @ApiProperty({ example: '125000.00' })
  totalIncome!: string;

  @ApiProperty({ example: '45000.00' })
  totalExpenses!: string;

  @ApiProperty({ example: '80000.00' })
  totalNet!: string;
}

/** Réponse complète de `GET /v1/accounting/entries/dashboard`. */
export class DashboardSummaryResponseDto {
  @ApiProperty({ type: [DashboardCashflowItemResponse] })
  cashflow!: DashboardCashflowItemResponse[];

  @ApiProperty({ type: [DashboardTrialBalanceItemResponse] })
  trialBalance!: DashboardTrialBalanceItemResponse[];

  @ApiProperty({ type: DashboardTotalsResponse })
  totals!: DashboardTotalsResponse;
}

/** Référence minimale à une écriture dans un groupe de doublons. */
export class DuplicateEntryRefResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'TRX-2026-0042' })
  entryNumber!: string;

  @ApiProperty({ format: 'date', example: '2026-01-15' })
  entryDate!: string;

  @ApiProperty({ example: 'validated' })
  status!: string;

  @ApiProperty({ example: 'Vente comptant' })
  description!: string;
}

/** Groupe d’écritures potentiellement dupliquées. */
export class DuplicateGroupResponse {
  @ApiProperty({ enum: ACCOUNTING_ENTRY_KINDS })
  kind!: AccountingEntryKind;

  @ApiProperty({ example: '25000.00' })
  amount!: string;

  @ApiProperty({ example: 'XAF' })
  currency!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  partyId!: string | null;

  @ApiProperty({ example: 2 })
  count!: number;

  @ApiProperty({ type: [DuplicateEntryRefResponse] })
  entries!: DuplicateEntryRefResponse[];
}

/** Réponse complète de `GET /v1/accounting/entries/duplicates`. */
export class DetectDuplicatesResponseDto {
  @ApiProperty({ type: [DuplicateGroupResponse] })
  groups!: DuplicateGroupResponse[];

  @ApiProperty({ example: 1 })
  totalGroups!: number;

  @ApiProperty({ example: 2 })
  totalEntries!: number;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/accounting/entries`.
 *
 * Miroir de `CreateAccountingEntrySchema` pour Swagger. Les
 * décorateurs class-validator servent UNIQUEMENT à la doc OpenAPI —
 * la validation runtime est faite par le schéma Zod via
 * `ZodValidationPipe`.
 */
export class CreateAccountingEntryRequest {
  /**
   * Nature : `income` (recette) ou `expense` (dépense).
   */
  @ApiProperty({
    description: 'Nature : `income` (recette) ou `expense` (dépense).',
    enum: ACCOUNTING_ENTRY_KINDS,
    example: 'expense',
  })
  @IsIn(ACCOUNTING_ENTRY_KINDS)
  kind!: AccountingEntryKind;

  /**
   * Date de l'opération (YYYY-MM-DD).
   */
  @ApiProperty({
    description: 'Date de l’opération (YYYY-MM-DD).',
    format: 'date',
    example: '2026-01-15',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  entryDate!: string;

  /**
   * Montant positif (NUMERIC(18,2) — 16 chiffres entiers + 2
   * décimales max). Le signe est porté par `kind`.
   */
  @ApiProperty({
    description:
      'Montant positif (NUMERIC(18,2) — 16 chiffres entiers + 2 ' +
      'décimales max). Le signe est porté par `kind` (income/expense).',
    example: '150000.00',
  })
  @IsString()
  @Matches(AMOUNT_REGEX)
  amount!: string;

  /**
   * Code devise ISO 4217. Omis = devise de référence de
   * l'organisation (`organizations.base_currency`).
   */
  @ApiPropertyOptional({
    description:
      'Code devise ISO 4217. Omis = devise de référence de ' +
      'l’organisation (`organizations.base_currency`).',
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
  })
  @IsOptional()
  @IsString()
  @Matches(CURRENCY_CODE_REGEX)
  currency?: string;

  /**
   * UUID de la catégorie comptable (le `kind` doit correspondre).
   */
  @ApiProperty({
    description:
      'UUID de la catégorie comptable (le `kind` doit correspondre).',
    format: 'uuid',
  })
  @IsUUID()
  categoryId!: string;

  /**
   * Description libre (1–500 chars).
   */
  @ApiProperty({
    description: 'Description libre (1–500 caractères).',
    minLength: 1,
    maxLength: 500,
    example: 'Achat fournitures bureau',
  })
  @IsString()
  @MinLength(ACCOUNTING_ENTRY_DESCRIPTION_MIN)
  @MaxLength(ACCOUNTING_ENTRY_DESCRIPTION_MAX)
  description!: string;

  /**
   * Mode de paiement connu de l'opération.
   */
  @ApiPropertyOptional({
    description: 'Mode de paiement connu de l’opération.',
    enum: PAYMENT_METHODS,
    nullable: true,
  })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: PaymentMethod | null;

  /**
   * UUID du tiers (client/fournisseur), si applicable. Le use-case
   * vérifie l'appartenance à l'organisation.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du tiers (client ou fournisseur), si applicable. ' +
      'Le use-case vérifie l’appartenance à l’organisation.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  partyId?: string | null;

  /**
   * UUID du compte de trésorerie rattaché (rapprochement bancaire).
   * Le use-case vérifie l'appartenance si fourni.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du compte de trésorerie rattaché (rapprochement ' +
      'bancaire). Le use-case vérifie l’appartenance si fourni.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  financialAccountId?: string | null;
}

/**
 * Corps OpenAPI de `PATCH /v1/accounting/entries/:id`.
 *
 * Miroir de `UpdateAccountingEntrySchema` pour Swagger. Seuls les
 * brouillons (`status = draft`) sont modifiables — un `validated`
 * rejette le PATCH côté service (workflow append-only).
 */
export class UpdateAccountingEntryRequest {
  /**
   * Nouvelle date de l'opération (YYYY-MM-DD).
   */
  @ApiPropertyOptional({
    description: 'Nouvelle date de l’opération (YYYY-MM-DD).',
    format: 'date',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  entryDate?: string;

  /**
   * Nouveau montant (NUMERIC(18,2)). Le use-case recalcule
   * `amountBase` et `exchangeRate` côté serveur.
   */
  @ApiPropertyOptional({
    description:
      'Nouveau montant (NUMERIC(18,2)). Le use-case recalcule ' +
      '`amountBase` et `exchangeRate` côté serveur.',
  })
  @IsOptional()
  @IsString()
  @Matches(AMOUNT_REGEX)
  amount?: string;

  /**
   * Nouvelle devise ISO 4217.
   */
  @ApiPropertyOptional({
    description: 'Nouvelle devise ISO 4217.',
    pattern: '^[A-Z]{3}$',
  })
  @IsOptional()
  @IsString()
  @Matches(CURRENCY_CODE_REGEX)
  currency?: string;

  /**
   * Nouvelle catégorie comptable.
   */
  @ApiPropertyOptional({
    description: 'Nouvelle catégorie comptable.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  /**
   * Nouvelle description (1–500 chars).
   */
  @ApiPropertyOptional({
    description: 'Nouvelle description (1–500 caractères).',
    minLength: 1,
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MinLength(ACCOUNTING_ENTRY_DESCRIPTION_MIN)
  @MaxLength(ACCOUNTING_ENTRY_DESCRIPTION_MAX)
  description?: string;

  /**
   * Nouveau mode de paiement. `null` pour retirer la valeur.
   */
  @ApiPropertyOptional({
    description: 'Nouveau mode de paiement. `null` pour retirer la valeur.',
    enum: PAYMENT_METHODS,
    nullable: true,
  })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: PaymentMethod | null;

  /**
   * Nouveau tiers. `null` pour retirer la valeur.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau tiers. `null` pour retirer la valeur.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  partyId?: string | null;

  /**
   * Nouveau compte de trésorerie. `null` pour retirer la valeur.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau compte de trésorerie. `null` pour retirer la valeur.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  financialAccountId?: string | null;
}

/**
 * Corps OpenAPI de `POST /v1/accounting/entries/:id/correct`.
 *
 * Miroir de `CorrectAccountingEntrySchema` pour Swagger. L'`entryNumber`
 * de la corrective est généré côté serveur — jamais fourni par le
 * client.
 */
export class CorrectAccountingEntryRequest {
  /**
   * Motif de la correction (≥ 3 chars, journalisé dans
   * `correction_reason` et `audit_events.reason`).
   */
  @ApiProperty({
    description:
      'Motif de la correction (≥ 3 caractères, journalisé dans ' +
      '`correction_reason` et `audit_events.reason`).',
    minLength: CORRECTION_REASON_MIN,
    maxLength: 500,
    example: 'Erreur de saisie — montant inversé',
  })
  @IsString()
  @MinLength(CORRECTION_REASON_MIN)
  @MaxLength(500)
  reason!: string;

  /**
   * Nouvelle date de l'opération (YYYY-MM-DD).
   */
  @ApiProperty({
    description: 'Nouvelle date de l’opération (YYYY-MM-DD).',
    format: 'date',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  entryDate!: string;

  /**
   * Nouveau montant (NUMERIC(18,2)).
   */
  @ApiProperty({
    description: 'Nouveau montant (NUMERIC(18,2)).',
    example: '150000.00',
  })
  @IsString()
  @Matches(AMOUNT_REGEX)
  amount!: string;

  /**
   * Nouvelle devise. Omis = devise de référence de l'organisation.
   */
  @ApiPropertyOptional({
    description:
      'Nouvelle devise. Omis = devise de référence de l’organisation.',
    pattern: '^[A-Z]{3}$',
  })
  @IsOptional()
  @IsString()
  @Matches(CURRENCY_CODE_REGEX)
  currency?: string;

  /**
   * Nouvelle catégorie comptable.
   */
  @ApiProperty({
    description: 'Nouvelle catégorie comptable.',
    format: 'uuid',
  })
  @IsUUID()
  categoryId!: string;

  /**
   * Nouvelle description (1–500 chars).
   */
  @ApiProperty({
    description: 'Nouvelle description (1–500 caractères).',
    minLength: 1,
    maxLength: 500,
  })
  @IsString()
  @MinLength(ACCOUNTING_ENTRY_DESCRIPTION_MIN)
  @MaxLength(ACCOUNTING_ENTRY_DESCRIPTION_MAX)
  description!: string;

  /**
   * Nouveau mode de paiement.
   */
  @ApiPropertyOptional({
    description: 'Nouveau mode de paiement.',
    enum: PAYMENT_METHODS,
    nullable: true,
  })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: PaymentMethod | null;

  /**
   * Nouveau tiers.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau tiers.',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  partyId?: string | null;
}

/**
 * Corps OpenAPI de `POST /v1/accounting/entries/:id/cancel`.
 *
 * Miroir de `CancelAccountingEntrySchema` pour Swagger. La transition
 * `cancelled` est **terminale** — l'écriture ne peut plus être modifiée
 * ni re-validée.
 */
export class CancelAccountingEntryRequest {
  /**
   * Motif de l'annulation (≥ 3 chars, journalisé dans
   * `cancellation_reason` et `audit_events.reason`).
   */
  @ApiProperty({
    description:
      'Motif de l’annulation (≥ 3 caractères, journalisé dans ' +
      '`cancellation_reason` et `audit_events.reason`).',
    minLength: CANCELLATION_REASON_MIN,
    maxLength: 500,
    example: 'Doublon détecté — écriture annulée',
  })
  @IsString()
  @MinLength(CANCELLATION_REASON_MIN)
  @MaxLength(500)
  reason!: string;
}

/**
 * Filtres OpenAPI de `GET /v1/accounting/entries`.
 *
 * Tous optionnels — un GET sans query retourne la première page
 * (limit=50, tri `entryDate DESC, id DESC`).
 */
export class ListAccountingEntriesQueryDto {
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
  })
  @IsOptional()
  @IsIn(ACCOUNTING_ENTRY_KINDS)
  kind?: AccountingEntryKind;

  /**
   * Filtrer par statut dans le cycle de vie.
   */
  @ApiPropertyOptional({
    description: 'Filtrer par statut.',
    enum: ACCOUNTING_ENTRY_STATUSES,
  })
  @IsOptional()
  @IsIn(ACCOUNTING_ENTRY_STATUSES)
  status?: AccountingEntryStatus;

  /**
   * Filtrer par catégorie comptable (UUID).
   */
  @ApiPropertyOptional({
    description: 'Filtrer par catégorie comptable.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  /**
   * Filtrer par tiers (UUID).
   */
  @ApiPropertyOptional({
    description: 'Filtrer par tiers.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  partyId?: string;

  /**
   * Date basse inclusive (YYYY-MM-DD).
   */
  @ApiPropertyOptional({
    description: 'Date basse (inclusive) — YYYY-MM-DD.',
    format: 'date',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  entryDateFrom?: string;

  /**
   * Date haute inclusive (YYYY-MM-DD).
   */
  @ApiPropertyOptional({
    description: 'Date haute (inclusive) — YYYY-MM-DD.',
    format: 'date',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  entryDateTo?: string;

  /**
   * Recherche ILIKE sur `description` et `entryNumber` (1–100 chars).
   */
  @ApiPropertyOptional({
    description:
      'Recherche ILIKE sur `description` et `entryNumber`. ' +
      '1–100 caractères.',
    minLength: 1,
    maxLength: 100,
    example: 'fourniture',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
