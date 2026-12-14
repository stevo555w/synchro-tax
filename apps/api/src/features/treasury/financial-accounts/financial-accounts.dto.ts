/**
 * Rôle : source de vérité des contrats d'entrée et de réponse de
 * `financial_accounts`.
 *
 * Les schémas Zod valident les requêtes à l'exécution. Les classes décorées
 * avec `@ApiProperty` décrivent les mêmes formes dans OpenAPI ainsi que les
 * projections sérialisées par le contrôleur. Toute organisation est dérivée
 * du contexte authentifié, jamais du corps ou des paramètres client.
 *
 * Invariants :
 * - les montants `NUMERIC(18,2)` et les compteurs SQL restent des chaînes
 *   pour préserver leur précision;
 * - la devise est un code ISO 4217 en majuscules;
 * - une référence de compte est déjà masquée, jamais un numéro complet;
 * - le solde d'ouverture et sa date ne sont modifiables qu'à la création;
 * - seules les métadonnées d'un compte ouvert sont modifiables;
 * - la clôture est refusée tant qu'il existe des mouvements `unmatched`.
 *
 * Recherche et pagination :
 * - les listes filtrent par nature, devise et état d'ouverture/clôture;
 * - `limit` est borné entre 1 et 200 (défaut 50);
 * - `cursor` est opaque et suit l'ordre keyset du dépôt;
 * - les schémas `.strict()` refusent les propriétés inconnues.
 *
 * Dépend de :
 * - `zod` pour la validation runtime;
 * - `@nestjs/swagger` pour les métadonnées des modèles OpenAPI.
 *
 * Ressources DB : `financial_accounts`, `account_transactions`,
 * `ledger_accounts` et la vue `v_financial_account_balances`.
 * Permissions : lecture `accounting.read`, écriture `accounting.write`.
 * Migrations : `0017_treasury_ledger`, `0021_rls_supabase_hardening`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Chaîne décimale compatible avec PostgreSQL `NUMERIC(18,2)`.
 *
 * La représentation textuelle évite les arrondis binaires des nombres
 * JavaScript et borne la précision à 16 chiffres entiers et 2 décimales.
 */
const decimalAmount = z
  .string()
  .regex(/^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/)
  .describe('Montant décimal exact compatible avec NUMERIC(18,2).');

/**
 * Natures de comptes financiers persistées par Treasury.
 *
 * La liste correspond à l'énumération PostgreSQL `financial_account_kind`.
 */
export const FINANCIAL_ACCOUNT_KINDS = [
  'cash',
  'bank',
  'mobile_money',
  'other',
] as const;
/** Union TypeScript des catégories acceptées et persistées pour un compte. */
export type FinancialAccountKind = (typeof FINANCIAL_ACCOUNT_KINDS)[number];

export const CreateFinancialAccountsSchema = z
  .object({
    /** Nature du compte de trésorerie. */
    kind: z
      .enum(FINANCIAL_ACCOUNT_KINDS)
      .describe('Nature du compte : caisse, banque, mobile money ou autre.'),
    /** Nom non vide affiché aux utilisateurs. */
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .describe('Nom non vide du compte, limité à 120 caractères.'),
    /** Devise ISO 4217 en majuscules. */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Code devise ISO 4217 en majuscules, par exemple XAF.'),
    /** Nom facultatif de la banque ou du fournisseur mobile-money. */
    providerLabel: z
      .string()
      .trim()
      .max(120)
      .nullable()
      .optional()
      .describe('Libellé fournisseur facultatif, ou null.'),
    /** Référence masquée; ne jamais y transmettre de numéro de compte complet. */
    maskedReference: z
      .string()
      .trim()
      .max(12)
      .nullable()
      .optional()
      .describe('Référence déjà masquée, limitée à 12 caractères, ou null.'),
    /** Solde d'ouverture exact; vaut zéro en l'absence de valeur. */
    openingBalance: decimalAmount.default('0'),
    /** Date d'ouverture ISO; la date courante est utilisée par défaut. */
    openingDate: z.iso
      .date()
      .optional()
      .describe(
        'Date ISO YYYY-MM-DD; la date courante est utilisée par défaut.',
      ),
    /** Compte du grand livre associé, si le rapprochement comptable est activé. */
    ledgerAccountId: z
      .uuid()
      .nullable()
      .optional()
      .describe('UUID du compte du grand livre associé, ou null.'),
  })
  .strict()
  .describe('Champs autorisés lors de la création d’un compte financier.');

/**
 * Valide la modification partielle des métadonnées d'un compte ouvert.
 *
 * Les propriétés absentes ne changent pas. Une propriété nullable fournie
 * avec `null` efface la valeur; le schéma interdit une mise à jour vide.
 */
export const UpdateFinancialAccountsSchema = z
  .object({
    /** Nouveau nom du compte, s'il doit être modifié. */
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe('Nouveau nom non vide du compte, limité à 120 caractères.'),
    /** Nouveau libellé fournisseur, ou null pour l'effacer. */
    providerLabel: z
      .string()
      .trim()
      .max(120)
      .nullable()
      .optional()
      .describe('Nouveau libellé fournisseur, ou null pour l’effacer.'),
    /** Nouvelle référence masquée, ou null pour l'effacer. */
    maskedReference: z
      .string()
      .trim()
      .max(12)
      .nullable()
      .optional()
      .describe('Nouvelle référence déjà masquée, ou null pour l’effacer.'),
    /** Nouveau compte du grand livre, ou null pour supprimer l'association. */
    ledgerAccountId: z
      .uuid()
      .nullable()
      .optional()
      .describe('Nouvel UUID du compte comptable, ou null pour le dissocier.'),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être modifié.',
  })
  .describe(
    'Modification partielle des métadonnées d’un compte financier ouvert.',
  );

/**
 * Valide les filtres de la liste des comptes et transforme les valeurs HTTP.
 *
 * `includeClosed` est reçu comme chaîne (`true`/`false`) puis converti en
 * booléen; les autres valeurs inconnues sont rejetées.
 */
export const ListFinancialAccountsQuerySchema = z
  .object({
    /** Taille de page keyset, limitée à 200 lignes. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre de résultats demandé, de 1 à 200 (défaut 50).'),
    /** Curseur opaque retourné par la page précédente. */
    cursor: z.string().optional().describe('Curseur keyset opaque.'),
    /** Filtre facultatif par nature de compte. */
    kind: z
      .enum(FINANCIAL_ACCOUNT_KINDS)
      .optional()
      .describe('Filtre facultatif par nature de compte financier.'),
    /** Filtre facultatif par devise ISO 4217. */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional()
      .describe('Filtre facultatif par code devise ISO 4217.'),
    /** Inclut les comptes clôturés lorsque la valeur est « true ». */
    includeClosed: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true')
      .describe('Inclure les comptes clôturés; false par défaut.'),
  })
  .strict()
  .describe('Filtres de liste des comptes et de leur solde courant.');

/** Type runtime inféré des champs de création validés par Zod. */
export type CreateFinancialAccountsDto = z.infer<
  typeof CreateFinancialAccountsSchema
>;
/** Type runtime inféré des champs modifiables validés par Zod. */
export type UpdateFinancialAccountsDto = z.infer<
  typeof UpdateFinancialAccountsSchema
>;
/** Type runtime inféré des filtres après coercion et transformation Zod. */
export type ListFinancialAccountsQuery = z.infer<
  typeof ListFinancialAccountsQuerySchema
>;

/**
 * Modèle OpenAPI du corps de création d'un compte financier.
 *
 * Le schéma runtime correspondant est `CreateFinancialAccountsSchema`.
 * L'organisation est volontairement absente et sera définie depuis le
 * contexte authentifié; le solde de départ et sa date sont initialisés ici.
 */
export class CreateFinancialAccountBodyDto {
  /** Catégorie du compte bancaire, de caisse ou mobile-money. */
  @ApiProperty({
    enum: FINANCIAL_ACCOUNT_KINDS,
    example: 'bank',
    description: 'Nature du compte de trésorerie.',
  })
  kind!: FinancialAccountKind;

  /** Nom lisible du compte. */
  @ApiProperty({
    minLength: 1,
    maxLength: 120,
    example: 'Compte principal',
    description: 'Nom non vide affiché aux utilisateurs.',
  })
  name!: string;

  /** Devise ISO 4217 du compte. */
  @ApiProperty({
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
    description: 'Code de devise ISO 4217 en majuscules.',
  })
  currency!: string;

  /** Banque ou fournisseur, si renseigné. */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 120,
    example: 'Banque Exemple',
    description: 'Nom facultatif de la banque ou du fournisseur.',
  })
  providerLabel?: string | null;

  /** Référence déjà masquée, jamais un numéro complet. */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 12,
    example: '••••1234',
    description: 'Référence déjà masquée; ne jamais envoyer un numéro complet.',
  })
  maskedReference?: string | null;

  /** Solde d'ouverture en chaîne décimale exacte. */
  @ApiPropertyOptional({
    type: String,
    default: '0',
    pattern: '^-?(?:0|[1-9][0-9]{0,15})(?:\\.[0-9]{1,2})?$',
    example: '12500.00',
    description: 'Montant NUMERIC(18,2) exact; vaut zéro par défaut.',
  })
  openingBalance?: string;

  /** Date d'ouverture ISO-8601; omise, elle prend la date courante. */
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-01-01',
    description:
      'Date ISO d’ouverture; la date courante est utilisée par défaut.',
  })
  openingDate?: string;

  /** UUID du compte comptable associé, ou null pour retirer l'association. */
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Compte du grand livre associé, ou null si non configuré.',
  })
  ledgerAccountId?: string | null;
}

/**
 * Modèle OpenAPI des champs modifiables d'un compte financier ouvert.
 *
 * Les propriétés absentes sont conservées; les champs nullable acceptent
 * `null` pour effacer une association ou une valeur facultative.
 */
export class UpdateFinancialAccountBodyDto {
  /** Nouveau nom non vide du compte. */
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 120,
    description: 'Nouveau nom non vide du compte.',
  })
  name?: string;

  /** Nouveau fournisseur, ou null pour effacer la valeur. */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 120,
    description: 'Nouveau fournisseur, ou null pour effacer la valeur.',
  })
  providerLabel?: string | null;

  /** Nouvelle référence masquée, ou null pour effacer la valeur. */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 12,
    description: 'Nouvelle référence masquée, ou null pour effacer la valeur.',
  })
  maskedReference?: string | null;

  /** UUID du compte comptable, ou null pour retirer l'association. */
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Compte du grand livre, ou null pour retirer l’association.',
  })
  ledgerAccountId?: string | null;
}

/**
 * Modèle OpenAPI des paramètres de recherche paginée des comptes.
 *
 * Les query strings sont validées et transformées par
 * `ListFinancialAccountsQuerySchema` avant leur transmission au service.
 */
export class ListFinancialAccountsQueryDto {
  /** Nombre de lignes demandé; la valeur est convertie en entier par Zod. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments demandé (1–200, défaut 50).',
  })
  limit?: number;

  /** Curseur opaque de pagination keyset. */
  @ApiPropertyOptional({ type: String, description: 'Curseur keyset opaque.' })
  cursor?: string;

  /** Filtre par catégorie de compte. */
  @ApiPropertyOptional({
    enum: FINANCIAL_ACCOUNT_KINDS,
    description: 'Filtre par nature de compte.',
  })
  kind?: FinancialAccountKind;

  /** Filtre par devise ISO 4217. */
  @ApiPropertyOptional({
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
    description: 'Filtre par devise ISO 4217.',
  })
  currency?: string;

  /** Inclure les comptes clôturés; les valeurs HTTP acceptées sont textuelles. */
  @ApiPropertyOptional({
    enum: ['true', 'false'],
    default: 'false',
    description: 'Inclut les comptes clôturés si la valeur vaut true.',
  })
  includeClosed?: 'true' | 'false';
}

/**
 * Modèle OpenAPI et contrat partagé de réponse d'un compte financier.
 *
 * Les montants, les compteurs SQL et les dates sérialisées sont exposés sous
 * forme de chaînes afin de conserver les valeurs PostgreSQL exactes.
 */
export class FinancialAccountResponseDto {
  /** UUID primaire du compte. */
  @ApiProperty({ format: 'uuid', description: 'UUID primaire du compte.' })
  id!: string;

  /** UUID de l'organisation propriétaire, dérivé du contexte authentifié. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID de l’organisation propriétaire.',
  })
  organizationId!: string;

  /** Nature du compte financier. */
  @ApiProperty({
    enum: FINANCIAL_ACCOUNT_KINDS,
    description: 'Nature du compte financier.',
  })
  kind!: FinancialAccountKind;

  /** Nom affiché du compte. */
  @ApiProperty({
    example: 'Compte principal',
    description: 'Nom affiché du compte.',
  })
  name!: string;

  /** Devise ISO 4217 des montants du compte. */
  @ApiProperty({
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
    description: 'Code devise ISO 4217.',
  })
  currency!: string;

  /** Banque ou fournisseur; null si non renseigné. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Banque ou fournisseur, ou null si absent.',
  })
  providerLabel!: string | null;

  /** Référence masquée; null si non renseignée. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Référence masquée, ou null si non configurée.',
  })
  maskedReference!: string | null;

  /** Montant de départ conservé sans perte de précision. */
  @ApiProperty({
    type: String,
    example: '12500.00',
    description: 'Solde d’ouverture exact en chaîne décimale.',
  })
  openingBalance!: string;

  /** Date d'ouverture au format ISO-8601. */
  @ApiProperty({
    type: String,
    format: 'date',
    description: 'Date d’ouverture au format ISO-8601.',
  })
  openingDate!: string;

  /** UUID du compte comptable associé, ou null. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Compte du grand livre associé, ou null.',
  })
  ledgerAccountId!: string | null;

  /** Horodatage ISO de création. */
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Horodatage ISO de création.',
  })
  createdAt!: string;

  /** Horodatage de clôture; null tant que le compte reste ouvert. */
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Horodatage ISO de clôture, ou null si le compte est ouvert.',
  })
  closedAt!: string | null;

  /** Solde actuel exact, incluant le solde d'ouverture et les mouvements. */
  @ApiProperty({
    type: String,
    example: '15750.00',
    description: 'Solde courant exact, incluant les mouvements persistés.',
  })
  balance!: string;

  /** Nombre de mouvements toujours en attente de rapprochement. */
  @ApiProperty({
    type: String,
    example: '2',
    description: 'Nombre de mouvements non rapprochés.',
  })
  unmatchedTransactions!: string;
}

/**
 * Enveloppe OpenAPI d'une page de comptes avec son curseur keyset.
 */
export class FinancialAccountsPageResponseDto {
  /** Comptes inclus dans la page courante. */
  @ApiProperty({
    type: [FinancialAccountResponseDto],
    description: 'Comptes inclus dans la page courante.',
  })
  items!: FinancialAccountResponseDto[];

  /** Curseur de continuation, ou null si la page est terminale. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Curseur de continuation, ou null si la page est terminale.',
  })
  nextCursor!: string | null;
}

/**
 * Résultat paginé partagé entre le repository et le service.
 *
 * `rows` contient les projections de compte destinées au mapping de réponse;
 * le contrôleur les expose sous la propriété HTTP `items`.
 */
export interface FinancialAccountsListResultDto {
  /** Projections des comptes composant la page courante. */
  rows: FinancialAccountResponseDto[];
  /** Curseur keyset suivant, ou null lorsque la page est terminale. */
  nextCursor: string | null;
}
