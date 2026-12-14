/**
 * Contrats d'entrée et de sortie de la configuration organisationnelle
 * catégorie comptable → compte du grand livre.
 *
 * Portée métier :
 *   - chaque correspondance persistée appartient à une organisation;
 *   - une catégorie système peut être personnalisée différemment par chaque
 *     organisation, tandis qu'une catégorie locale n'est visible que par son
 *     organisation propriétaire;
 *   - l'API expose également le numéro recommandé de la catégorie, mais cette
 *     suggestion ne constitue pas à elle seule une correspondance persistée;
 *   - la validation d'une écriture exige une correspondance active et
 *     imputable. La sélection du plan crée au préalable les correspondances
 *     système recommandées lorsqu'un compte correspondant existe.
 *
 * Validation :
 *   - les corps et query strings sont validés à l'exécution par Zod;
 *   - les objets `.strict()` refusent les propriétés inconnues;
 *   - `limit` est compris entre 1 et 200 et vaut 50 par défaut;
 *   - `isActive` accepte les chaînes de query `'true'` et `'false'` et vaut
 *     `'true'` par défaut;
 *   - l'identifiant de compte et les identifiants de route sont des UUID.
 *
 * OpenAPI :
 *   Les classes décorées ci-dessous décrivent les mêmes contrats pour
 *   Swagger; les schémas Zod restent la source de validation d'exécution.
 *
 * Dépend de : `zod`, `@nestjs/swagger`.
 * Ressources DB touchées : aucune.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Corps strict permettant de créer ou remplacer la correspondance
 * organisationnelle d'une catégorie.
 *
 * Le compte doit être actif, imputable et appartenir au plan sélectionné par
 * l'organisation; cette contrainte est revérifiée par le dépôt avec le
 * contexte organisationnel.
 */
export const SetAccountingCategoryAccountSchema = z
  .object({
    ledgerAccountId: z
      .uuid()
      .describe('UUID du compte actif et imputable du plan de l’organisation.'),
  })
  .strict()
  .describe('Compte du grand livre à associer à une catégorie comptable.');

/**
 * Paramètres de pagination et de filtre de la liste des catégories
 * accessibles à l'organisation courante.
 */
export const ListAccountingCategoryAccountsQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre de résultats demandé, entre 1 et 200; défaut 50.'),
    cursor: z
      .string()
      .optional()
      .describe('Curseur opaque retourné par la page précédente.'),
    kind: z
      .enum(['income', 'expense'])
      .optional()
      .describe('Limite la liste aux recettes ou aux dépenses.'),
    isActive: z
      .enum(['true', 'false'])
      .default('true')
      .describe('Filtre textuel sur l’activité; défaut true.'),
  })
  .strict()
  .describe('Filtres de pagination et de visibilité des catégories.');

/** Type inféré du corps de remplacement de correspondance. */
export type SetAccountingCategoryAccountDto = z.infer<
  typeof SetAccountingCategoryAccountSchema
>;

/** Type inféré des filtres de liste après application des valeurs par défaut. */
export type ListAccountingCategoryAccountsQuery = z.infer<
  typeof ListAccountingCategoryAccountsQuerySchema
>;

/**
 * Schéma OpenAPI du corps de remplacement de correspondance.
 *
 * La validation runtime correspondante est
 * `SetAccountingCategoryAccountSchema`.
 */
export class SetAccountingCategoryAccountRequest {
  /** UUID du compte actif et imputable appartenant au plan de l'organisation. */
  @ApiProperty({
    format: 'uuid',
    example: 'c3333333-3333-4333-8333-333333333333',
    description:
      'Compte du grand livre à associer; doit appartenir au plan de l’organisation et être actif et imputable.',
  })
  ledgerAccountId!: string;
}

/**
 * Paramètres OpenAPI de la liste organisationnelle des catégories et mappings.
 */
export class ListAccountingCategoryAccountsQueryDto {
  /** Nombre maximal de résultats dans la page. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments de la page, entre 1 et 200.',
  })
  limit?: number;

  /** Curseur keyset opaque de continuation. */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque de la page précédente; absent pour la première page.',
  })
  cursor?: string;

  /** Filtre sur la nature métier de la catégorie. */
  @ApiPropertyOptional({
    enum: ['income', 'expense'],
    description: 'Filtre facultatif sur les recettes ou les dépenses.',
  })
  kind?: 'income' | 'expense';

  /** Inclut les catégories actives ou inactives. */
  @ApiPropertyOptional({
    enum: ['true', 'false'],
    default: 'true',
    description:
      'Filtre textuel sur l’activité de la catégorie; seules les actives par défaut.',
  })
  isActive?: 'true' | 'false';
}

/**
 * Projection HTTP d'une catégorie comptable et de sa correspondance
 * organisationnelle éventuelle.
 *
 * Les propriétés `defaultAccountNumber` et `counterpartyAccountNumber` sont
 * des suggestions de référence; seules les propriétés `ledgerAccount*`
 * décrivent la correspondance actuellement enregistrée dans
 * `accounting_category_accounts`.
 */
export class AccountingCategoryAccountResponse {
  /** UUID de la catégorie comptable système ou locale. */
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant de la catégorie comptable.',
  })
  categoryId!: string;

  /** Code métier stable de la catégorie. */
  @ApiProperty({
    example: 'office_rent',
    description: 'Code de référence de la catégorie.',
  })
  categoryCode!: string;

  /** Libellé de la catégorie affichable dans les interfaces. */
  @ApiProperty({
    example: 'Loyer de bureau',
    description: 'Libellé de la catégorie comptable.',
  })
  categoryLabel!: string;

  /** Distingue les recettes des dépenses. */
  @ApiProperty({
    enum: ['income', 'expense'],
    description: 'Nature de l’écriture de trésorerie associée.',
  })
  kind!: 'income' | 'expense';

  /** Indique si la catégorie est partagée comme référence système. */
  @ApiProperty({
    description:
      'Vrai pour une catégorie système partagée; faux pour une catégorie locale.',
  })
  isSystem!: boolean;

  /** État de disponibilité de la catégorie pour les nouvelles écritures. */
  @ApiProperty({
    description: 'Indique si la catégorie peut être utilisée actuellement.',
  })
  isActive!: boolean;

  /** Détail descriptif facultatif de la catégorie. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Description facultative de la catégorie, sinon null.',
  })
  description!: string | null;

  /** Numéro du compte du plan suggéré par la référence de catégorie. */
  @ApiProperty({
    type: String,
    nullable: true,
    example: '622',
    description:
      'Numéro recommandé par le référentiel; ne garantit pas qu’un mapping existe.',
  })
  defaultAccountNumber!: string | null;

  /** Compte de contrepartie recommandé à titre informatif. */
  @ApiProperty({
    type: String,
    nullable: true,
    example: '401',
    description:
      'Numéro de contrepartie recommandé par le référentiel, à titre informatif.',
  })
  counterpartyAccountNumber!: string | null;

  /** Classe comptable de référence associée à la catégorie. */
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Classe comptable de référence, ou null si non définie.',
  })
  accountClass!: number | null;

  /** Type comptable de référence, si défini. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nature/type de compte recommandé, ou null si non défini.',
  })
  ledgerKind!: string | null;

  /** UUID du compte effectivement relié dans cette organisation. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Compte actuellement associé pour cette organisation; null si non configuré.',
  })
  ledgerAccountId!: string | null;

  /** Numéro du compte actuellement lié, s'il existe. */
  @ApiProperty({
    type: String,
    nullable: true,
    example: '622100',
    description: 'Numéro du compte lié; null si aucune correspondance.',
  })
  ledgerAccountNumber!: string | null;

  /** Libellé du compte actuellement lié, s'il existe. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Libellé du compte lié; null si aucune correspondance.',
  })
  ledgerAccountLabel!: string | null;

  /** Nature du compte de grand livre actuellement lié. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Type du compte lié; null si aucune correspondance.',
  })
  ledgerAccountKind!: string | null;

  /** Propriétaire du compte lié; null indique un compte global partagé. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Organisation propriétaire du compte, ou null pour un compte global.',
  })
  ledgerAccountOrganizationId!: string | null;

  /** État d'activité du compte actuellement lié. */
  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'Activité du compte lié; null en l’absence de correspondance.',
  })
  ledgerAccountIsActive!: boolean | null;
}

/**
 * Enveloppe paginée de la liste des catégories accessibles à l'organisation.
 */
export class ListAccountingCategoryAccountsResponseDto {
  /** Catégories et correspondances organisationnelles de cette page. */
  @ApiProperty({
    type: [AccountingCategoryAccountResponse],
    description:
      'Catégories système ou locales visibles et leur mapping éventuel.',
  })
  items!: AccountingCategoryAccountResponse[];

  /** Curseur à transmettre pour obtenir la page suivante, ou `null`. */
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Curseur opaque de continuation, ou null lorsque la dernière page est atteinte.',
  })
  nextCursor!: string | null;
}
