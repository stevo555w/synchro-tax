/**
 * Contrats d'entrée et de sortie de configuration des journaux comptables.
 *
 * Un journal est un référentiel propre à une organisation et sert à classer
 * ses écritures (ventes, achats, banque, caisse, mobile money, opérations
 * générales, ouverture ou clôture). L'API n'expose pas de gestion plateforme
 * de ces journaux : chaque organisation configure ses propres codes.
 *
 * Validation :
 *   - les corps et queries Zod sont stricts et rejettent tout champ inattendu;
 *   - les codes sont débarrassés de leurs espaces périphériques puis doivent
 *     déjà respecter la forme majuscule/chiffres/soulignement; aucune
 *     conversion automatique en majuscules n'est effectuée;
 *   - une mise à jour doit modifier au moins un champ;
 *   - le filtre `isActive` de la query est textuel car il provient de la
 *     query string et est converti en booléen dans le repository;
 *   - le type d'un journal existant ne peut pas être modifié après la première
 *     écriture, règle appliquée par le dépôt.
 *
 * Pagination :
 *   - 1 à 200 journaux par page, 50 par défaut;
 *   - ordre stable `(code, id)` croissant et curseur keyset opaque.
 *
 * Les types TypeScript sont inférés des schémas Zod; les classes Swagger
 * documentent les mêmes propriétés. L'identifiant de l'organisation est
 * volontairement absent des requêtes client et vient de `RequestContext`.
 *
 * Ressources DB touchées indirectement : `journals`, `organizations`,
 * `account_plans`, `journal_entries` et `audit_events`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Types de journaux pris en charge par le modèle de données et l'API.
 *
 * L'ordre de cette liste est celui exposé dans la documentation OpenAPI.
 */
export const JOURNAL_KINDS = [
  'sales',
  'purchases',
  'bank',
  'cash',
  'mobile_money',
  'general',
  'opening',
  'closing',
] as const;

/** Corps strict de création d'un journal organisationnel. */
export const CreateJournalSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Z0-9_]{2,10}$/)
      .describe('Code unique de 2 à 10 caractères, en majuscules/chiffres/_ .'),
    label: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe('Libellé affiché du journal, entre 1 et 200 caractères.'),
    kind: z
      .enum(JOURNAL_KINDS)
      .describe('Type fonctionnel parmi les valeurs documentées du ledger.'),
  })
  .strict()
  .describe('Corps de création d’un journal comptable organisationnel.');

/** Corps strict d'une mise à jour partielle d'un journal. */
export const UpdateJournalSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Z0-9_]{2,10}$/)
      .optional()
      .describe('Nouveau code unique, si le code doit changer.'),
    label: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Nouveau libellé, si le libellé doit changer.'),
    kind: z
      .enum(JOURNAL_KINDS)
      .optional()
      .describe(
        'Nouveau type; refusé après la première écriture si le type change.',
      ),
    isActive: z
      .boolean()
      .optional()
      .describe('Active ou désactive le journal sans supprimer ses écritures.'),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être modifié.',
  })
  .describe('Champs modifiables d’un journal, avec au moins une modification.');

/** Filtres stricts de liste des journaux de l'organisation. */
export const ListJournalsQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre maximal de journaux, de 1 à 200; défaut 50.'),
    cursor: z
      .string()
      .optional()
      .describe('Curseur keyset opaque retourné par la page précédente.'),
    kind: z
      .enum(JOURNAL_KINDS)
      .optional()
      .describe('Type de journal à filtrer.'),
    isActive: z
      .enum(['true', 'false'])
      .optional()
      .describe('Filtre textuel sur l’état actif du journal.'),
  })
  .strict()
  .describe('Filtre et pagination des journaux de l’organisation courante.');

/** Valeur union exacte des types de journaux publiés. */
export type JournalKind = (typeof JOURNAL_KINDS)[number];

/** Entrée normalisée d'un nouveau journal. */
export type CreateJournalDto = z.infer<typeof CreateJournalSchema>;

/** Entrée normalisée d'une modification partielle. */
export type UpdateJournalDto = z.infer<typeof UpdateJournalSchema>;

/** Filtres normalisés et limite par défaut de la liste des journaux. */
export type ListJournalsQuery = z.infer<typeof ListJournalsQuerySchema>;

/** Corps OpenAPI de création d'un journal. */
export class CreateJournalRequest {
  /** Code court et unique au sein de l'organisation. */
  @ApiProperty({
    example: 'OD',
    minLength: 2,
    maxLength: 10,
    pattern: '^[A-Z0-9_]{2,10}$',
    description: 'Code de journal en majuscules, chiffres et soulignements.',
  })
  code!: string;

  /** Libellé de l'interface et des états comptables. */
  @ApiProperty({
    example: 'Opérations diverses',
    minLength: 1,
    maxLength: 200,
    description: 'Libellé lisible du journal.',
  })
  label!: string;

  /** Type fonctionnel choisi parmi les types de journal disponibles. */
  @ApiProperty({
    enum: JOURNAL_KINDS,
    description: 'Type fonctionnel du journal.',
  })
  kind!: JournalKind;
}

/** Corps OpenAPI d'une mise à jour partielle de journal. */
export class UpdateJournalRequest {
  /** Code unique proposé, si modifié. */
  @ApiPropertyOptional({
    minLength: 2,
    maxLength: 10,
    pattern: '^[A-Z0-9_]{2,10}$',
  })
  code?: string;

  /** Libellé proposé, si modifié. */
  @ApiPropertyOptional({ minLength: 1, maxLength: 200 })
  label?: string;

  /** Type proposé; sa modification peut être refusée si déjà référencé. */
  @ApiPropertyOptional({ enum: JOURNAL_KINDS })
  kind?: JournalKind;

  /** Active ou désactive le journal. */
  @ApiPropertyOptional()
  isActive?: boolean;
}

/** Paramètres OpenAPI de recherche paginée des journaux. */
export class ListJournalsQueryDto {
  /** Nombre maximal de résultats de la page. */
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  /** Curseur keyset opaque de continuation. */
  @ApiPropertyOptional({ description: 'Curseur keyset opaque' })
  cursor?: string;

  /** Type fonctionnel utilisé pour réduire la liste. */
  @ApiPropertyOptional({ enum: JOURNAL_KINDS })
  kind?: JournalKind;

  /** État actif attendu, fourni comme texte dans l'URL. */
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  isActive?: 'true' | 'false';
}

/** Projection HTTP d'un journal organisationnel. */
export class JournalResponse {
  /** UUID primaire du journal. */
  @ApiProperty({ format: 'uuid' })
  id!: string;

  /** Organisation propriétaire. */
  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  /** Code interne, unique dans l'organisation. */
  @ApiProperty()
  code!: string;

  /** Libellé lisible du journal. */
  @ApiProperty()
  label!: string;

  /** Type fonctionnel du journal. */
  @ApiProperty({ enum: JOURNAL_KINDS })
  kind!: JournalKind;

  /** Indique si de nouvelles écritures peuvent être créées dans ce journal. */
  @ApiProperty()
  isActive!: boolean;
}

/** Enveloppe paginée des résultats de configuration. */
export class ListJournalsResponse {
  /** Journaux présents dans cette page. */
  @ApiProperty({ type: [JournalResponse] })
  items!: JournalResponse[];

  /** Curseur suivant ou null si le parcours est terminé. */
  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
