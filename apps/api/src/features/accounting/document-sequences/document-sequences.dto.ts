/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table `document_sequences`
 * — compteurs de numérotation par organisation, clé et année.
 *
 * ⚠️ **Table sans UUID, sans `created_at`, sans soft-delete** — la PK
 *    est **composite** `(organization_id, sequence_key, sequence_year)`.
 *    Pas de `id`, pas de `created_by`, pas de `row_version`. Le
 *    compteur est **monotone croissant** — il ne se réinitialise
 *    jamais, il ne se supprime jamais. `nextValue()` est un
 *    `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` atomique
 *    (single-statement, pas de race).
 *
 * ⚠️ **`sequence_key` regex `^[a-z_]+$`** — alignée sur
 *    `document_sequences_sequence_key_check`. Exemples canoniques :
 *    `entry_number` (accounting_entries), `invoice`, `quote`,
 *    `credit_note` (invoices), `declaration` (declaration_cases),
 *    `payment_receipt` (payment_receipts), `import_batch`
 *    (import_batches). Aucun chiffre, aucun tiret, aucun point.
 *
 * ⚠️ **`sequence_year` borné 2000–9999** — alignée sur
 *    `document_sequences_sequence_year_check`. La séquence est
 *    **annuelle** : chaque année démarre un nouveau compteur
 *    indépendant (TRX-2026-0042 vs TRX-2027-0001). Pas de reset
 *    entre années — la clé `(org, key, 2027)` est une NOUVELLE ligne.
 *
 * ⚠️ **`last_value bigint` — exposé en STRING** — un `bigint`
 *    PostgreSQL dépasse `Number.MAX_SAFE_INTEGER` (2^53−1) au-delà
 *    de ~9 quadrillions. Même si un compteur annuel par org reste
 *    très loin de cette limite (~millions max en pratique), le cast
 *    `::text` est **systématique** dans le repo pour éviter toute
 *    perte silencieuse si l'usage évolue (bulk import, migrations
 *    massives). Le client peut faire `BigInt(str)` ou `Number(str)`
 *    selon ses besoins.
 *
 * ⚠️ **Pas d'endpoint HTTP pour `nextValue`** — `nextValue()` est
 *    appelé uniquement par les use-cases (`RecordEntryUseCase`,
 *    `CorrectEntryUseCase`, futurs `InvoiceUseCase`, etc.) qui
 *    numérotent leurs documents. L'incrément est **internal-only**.
 *    Seul `peek()` est exposé via HTTP (`GET .../peek?key=&year=`)
 *    pour l'UI « prochain numéro prévu ».
 *
 * ⚠️ **`peek()` — prévisualisation, PAS de garantie** — entre le
 *    moment où le client appelle `peek()` et le moment où il appelle
 *    `nextValue()` (via POST), un autre utilisateur peut avoir
 *    consommé le numéro. Le client NE DOIT PAS utiliser `peek()` pour
 *    présenter un numéro comme définitif — uniquement comme
 *    "prochain numéro prévu". Le plan le sait (badge UI, jamais
 *    affiché comme engagement).
 *
 * ⚠️ **Pas de `delete`, pas de `reset`, pas d'`unvalidate`** — les
 *    séquences sont permanentes. Supprimer une ligne
 *    `document_sequences` casserait la numérotation historique (les
 *    `entry_number` / `invoice.number` déjà émis seraient sans
 *    référence de compteur). Aucune méthode de mutation en dehors de
 *    `nextValue()`.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0001_foundations` (table + fonction `next_sequence_value`)
 *   - `0003_organizations_access` (FK `organization_id`)
 */

import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Regex du `sequence_key` — alignée sur
 * `document_sequences_sequence_key_check` (`^[a-z_]+$`).
 *
 * ⚠️ **Exemples canoniques** (documentés ici pour référence) :
 *    - `entry_number` — accounting_entries.entry_number
 *    - `invoice`      — invoices.number (doc_type='invoice')
 *    - `quote`        — invoices.number (doc_type='quote')
 *    - `credit_note`  — invoices.number (doc_type='credit_note')
 *    - `declaration`  — declaration_cases.reference
 *    - `payment_receipt` — payment_receipts.receipt_number
 *    - `import_batch` — import_batches (si un numéro est requis)
 *
 * ⚠️ **Aucun chiffre, aucun tiret, aucun point** — la regex est
 *    stricte (`^[a-z_]+$`). Un nouveau `key` avec des chiffres
 *    échouerait la DB CHECK → 23514 → 422.
 */
export const SEQUENCE_KEY_REGEX = /^[a-z_]+$/;

/**
 * Longueur maximale applicative du `sequence_key` — PAS de contrainte
 * DB (juste le regex), mais on plafonne à 40 caractères pour éviter
 * les payloads/abus (les clés canoniques sont ≤ 20 chars).
 */
export const SEQUENCE_KEY_MAX = 40;

/**
 * Borne basse de `sequence_year` — alignée sur
 * `document_sequences_sequence_year_check` (`BETWEEN 2000 AND 9999`).
 */
export const SEQUENCE_YEAR_MIN = 2000;

/**
 * Borne haute de `sequence_year` — même CHECK.
 */
export const SEQUENCE_YEAR_MAX = 9999;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — SOURCE DE VÉRITÉ RUNTIME
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Query params de `GET /v1/accounting/document-sequences/peek`.
 *
 * ⚠️ **`organizationId` ABSENT** — déduit de `ctx.organizationId`
 *    (`OrganizationGuard`). Le peek est org-scoped.
 *
 * ⚠️ **`year` coerce** — la query HTTP arrive toujours en string
 *    (`?year=2026`). `z.coerce.number()` normalise, puis `.int()` +
 *    `.min(2000)` + `.max(9999)` valident les bornes DB.
 */
export const PeekSequenceQuerySchema = z
  .object({
    key: z
      .string()
      .trim()
      .regex(
        SEQUENCE_KEY_REGEX,
        'Clé de séquence attendue (`snake_case` minuscule : `^[a-z_]+$`)',
      )
      .max(SEQUENCE_KEY_MAX),
    year: z.coerce.number().int().min(SEQUENCE_YEAR_MIN).max(SEQUENCE_YEAR_MAX),
  })
  .strict();

export type PeekSequenceQuery = z.infer<typeof PeekSequenceQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse de `GET /v1/accounting/document-sequences/peek`.
 *
 * ⚠️ **`nextValue` = prochain numéro qui SERA alloué** — calculé par
 *    le service (`peek() + 1` avec fallback "1" si aucune allocation
 *    encore). Le client NE DOIT PAS persister cette valeur — c'est
 *    un aperçu, pas un engagement (race avec d'autres utilisateurs
 *    documentée dans la JSDoc du DTO).
 *
 * ⚠️ **`"1"` pour la première allocation** — si aucune ligne
 *    `document_sequences` n'existe pour ce triplet `(org, key, year)`,
 *    le service retourne `"1"` (le prochain `nextValue()` créera la
 *    ligne avec `last_value = 1`).
 */
export class DocumentSequencePeekResponse {
  @ApiProperty({
    description:
      'Prochain numéro qui SERA alloué par `nextValue()` pour ce triplet ' +
      '`(org, key, year)`. `"1"` pour la première allocation. **Valeur ' +
      'de prévisualisation** — ne pas persister (race possible avec ' +
      'd’autres utilisateurs).',
    example: '43',
  })
  nextValue!: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Query params OpenAPI de `GET /v1/accounting/document-sequences/peek`.
 */
export class PeekSequenceQueryDto {
  @ApiProperty({
    description:
      'Clé de séquence (`snake_case` minuscule). Exemples : ' +
      '`entry_number`, `invoice`, `quote`, `credit_note`, ' +
      '`declaration`, `payment_receipt`, `import_batch`.',
    pattern: '^[a-z_]+$',
    maxLength: SEQUENCE_KEY_MAX,
    example: 'entry_number',
  })
  @IsString()
  @Matches(SEQUENCE_KEY_REGEX)
  @MaxLength(SEQUENCE_KEY_MAX)
  key!: string;

  @ApiProperty({
    description:
      'Année de la séquence (2000–9999). Chaque année démarre un ' +
      'compteur indépendant (TRX-2026-0042 vs TRX-2027-0001).',
    minimum: SEQUENCE_YEAR_MIN,
    maximum: SEQUENCE_YEAR_MAX,
    example: 2026,
  })
  @IsInt()
  @Min(SEQUENCE_YEAR_MIN)
  @Max(SEQUENCE_YEAR_MAX)
  year!: number;
}
