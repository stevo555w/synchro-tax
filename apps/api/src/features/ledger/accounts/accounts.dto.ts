/**
 * Contrats de validation et de transport HTTP des comptes du grand livre.
 *
 * Les schémas Zod sont l'autorité d'exécution des corps et query strings;
 * les classes décorées ci-dessous décrivent les mêmes formes à Swagger.
 * Les DTO distinguent les opérations plateforme, limitées aux comptes
 * globaux de plans en brouillon, des opérations organisationnelles, limitées
 * aux sous-comptes détenus par le tenant.
 *
 * Règles structurantes :
 *   - un numéro contient de 1 à 10 chiffres et sa première position détermine
 *     la classe comptable;
 *   - un compte organisationnel doit toujours désigner un compte parent;
 *   - un compte global peut être racine (parent nul) ou enfant;
 *   - les mutations partielles refusent les objets vides et les propriétés
 *     inconnues;
 *   - les listes utilisent un curseur keyset opaque et une limite bornée.
 *
 * Dépendances :
 *   - Zod pour valider et inférer les types applicatifs;
 *   - `@nestjs/swagger` pour exposer les contrats OpenAPI;
 *   - `ledger-accounts.controller.ts` pour l'application des schémas.
 *
 * Ressources DB représentées : `account_plans`, `ledger_accounts`.
 * Ce fichier ne contient aucune logique de persistance ni d'autorisation.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Familles comptables reconnues par les comptes globaux et auxiliaires.
 *
 * Cette liste alimente simultanément le schéma Zod, les types inférés et
 * l'énumération Swagger. Elle doit rester cohérente avec l'énumération SQL
 * de `ledger_accounts.kind`.
 */
export const LEDGER_ACCOUNT_KINDS = [
  'asset',
  'liability',
  'equity',
  'income',
  'expense',
  'other',
] as const;

/**
 * Format de numéro commun aux créations et aux modifications plateforme.
 *
 * Les organisations peuvent ajouter des chiffres au numéro d'un parent;
 * la relation hiérarchique elle-même est vérifiée par le service et le dépôt.
 */
const accountNumberSchema = z.string().regex(/^[0-9]{1,10}$/);

/**
 * Contrat de création partagé des comptes.
 *
 * Le compte racine est autorisé par le contrat générique pour les
 * référentiels plateforme; les schémas spécialisés imposent un parent pour
 * les créations organisationnelles et un `planId` pour les créations
 * plateforme.
 */
export const CreateLedgerAccountSchema = z
  .object({
    /** Numéro composé de 1 à 10 chiffres, préfixé par celui du parent. */
    number: accountNumberSchema,
    /** Libellé non vide après suppression des espaces périphériques. */
    label: z.string().trim().min(1).max(200),
    /** Nature comptable persistée dans `ledger_accounts.kind`. */
    kind: z.enum(LEDGER_ACCOUNT_KINDS),
    /** UUID du compte parent; nul seulement pour un compte racine global. */
    parentId: z.uuid().nullable().optional(),
    /** Indique si le compte peut porter des lignes d'écriture; vrai par défaut. */
    isPostable: z.boolean().default(true),
  })
  .strict();

/**
 * Contrat de création d'un sous-compte propre à une organisation.
 *
 * Le parent est obligatoire; sa propriété, son plan, son activité et le
 * préfixe du numéro sont vérifiés par le service et par le SQL d'insertion.
 */
export const CreateOrganizationLedgerAccountSchema =
  CreateLedgerAccountSchema.extend({
    parentId: z.uuid(),
  });

/**
 * Contrat de création d'un compte de référence dans un plan plateforme.
 *
 * Un parent nul permet une racine de classe; un plan ne peut recevoir des
 * comptes globaux que pendant son état brouillon.
 */
export const CreatePlatformLedgerAccountSchema =
  CreateLedgerAccountSchema.extend({
    planId: z.uuid(),
  });

/**
 * Champs modifiables par une organisation sur l'un de ses comptes auxiliaires.
 *
 * Le numéro, la classe, le plan et le parent sont immuables par cette API.
 * Toute tentative de désactiver ou de rendre non imputable un compte utilisé
 * est refusée par le service/repository.
 */
export const UpdateLedgerAccountSchema = z
  .object({
    /** Nouveau libellé, normalisé et limité à 200 caractères. */
    label: z.string().trim().min(1).max(200).optional(),
    /** Nouvelle autorisation d'imputation, sous réserve de références actives. */
    isPostable: z.boolean().optional(),
    /** Nouvel état d'activité, sous réserve de références actives. */
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être modifié.',
  });

/**
 * Champs modifiables par la plateforme sur un compte global en brouillon.
 *
 * Contrairement à la mise à jour organisationnelle, le numéro, la nature et
 * le parent sont modifiables; l'ensemble doit rester cohérent avec le plan.
 */
export const UpdatePlatformLedgerAccountSchema = z
  .object({
    /** Nouveau numéro conforme au format numérique du plan. */
    number: accountNumberSchema.optional(),
    /** Nouveau libellé non vide. */
    label: z.string().trim().min(1).max(200).optional(),
    /** Nouvelle nature comptable. */
    kind: z.enum(LEDGER_ACCOUNT_KINDS).optional(),
    /** Nouvel UUID de parent, ou `null` pour faire du compte une racine. */
    parentId: z.uuid().nullable().optional(),
    /** Autorise ou interdit les nouvelles imputations. */
    isPostable: z.boolean().optional(),
    /** Active ou désactive le compte global. */
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être modifié.',
  });

/**
 * Query organisationnelle de lecture du plan et de ses comptes visibles.
 *
 * `isActive` vaut `true` par défaut. `q` est une recherche littérale partielle
 * sur le numéro ou le libellé; le curseur est décodé et validé par le dépôt.
 */
export const ListLedgerAccountsQuerySchema = z
  .object({
    /** Taille de page entière entre 1 et 200, valeur par défaut 50. */
    limit: z.coerce.number().int().min(1).max(200).default(50),
    /** Position de reprise keyset, encodée par le serveur. */
    cursor: z.string().optional(),
    /** État de compte sous forme de chaîne compatible avec une query HTTP. */
    isActive: z.enum(['true', 'false']).default('true'),
    /** Recherche facultative sur le numéro ou le libellé du compte. */
    q: z.string().trim().min(1).max(200).optional(),
    /** Ne conserve que les comptes rattachés au parent indiqué. */
    parentId: z.uuid().optional(),
    /** Classe comptable, déterminée par le premier chiffre du numéro. */
    class: z.coerce.number().int().min(1).max(9).optional(),
    /** Nature comptable persistée du compte. */
    kind: z.enum(LEDGER_ACCOUNT_KINDS).optional(),
  })
  .strict();

/**
 * Query plateforme de recherche des comptes globaux, tous plans confondus.
 *
 * `planId` et `isActive` sont facultatifs afin de permettre une recherche
 * transversale; les autres filtres et la pagination sont partagés avec la
 * liste organisationnelle.
 */
export const ListPlatformLedgerAccountsQuerySchema =
  ListLedgerAccountsQuerySchema.extend({
    planId: z.uuid().optional(),
    isActive: z.enum(['true', 'false']).optional(),
  });

/** Union littérale des valeurs de `LEDGER_ACCOUNT_KINDS`. */
export type LedgerAccountKind = (typeof LEDGER_ACCOUNT_KINDS)[number];
/** Type inféré de la création générique (avant spécialisation de périmètre). */
export type CreateLedgerAccountDto = z.infer<typeof CreateLedgerAccountSchema>;
/** Type inféré du corps de création plateforme. */
export type CreatePlatformLedgerAccountDto = z.infer<
  typeof CreatePlatformLedgerAccountSchema
>;
/** Type inféré du corps de création organisationnel. */
export type CreateOrganizationLedgerAccountDto = z.infer<
  typeof CreateOrganizationLedgerAccountSchema
>;
/** Type inféré du corps de modification organisationnel. */
export type UpdateLedgerAccountDto = z.infer<typeof UpdateLedgerAccountSchema>;
/** Type inféré du corps de modification plateforme. */
export type UpdatePlatformLedgerAccountDto = z.infer<
  typeof UpdatePlatformLedgerAccountSchema
>;
/** Type inféré des filtres organisationnels de lecture. */
export type ListLedgerAccountsQuery = z.infer<
  typeof ListLedgerAccountsQuerySchema
>;
/** Type inféré des filtres plateforme de lecture. */
export type ListPlatformLedgerAccountsQuery = z.infer<
  typeof ListPlatformLedgerAccountsQuerySchema
>;

/**
 * Représentation Swagger du corps de création partagé.
 *
 * Elle documente les propriétés communes; les contrôleurs doivent employer
 * les variantes dédiées lorsqu'une propriété est obligatoire dans un
 * périmètre donné.
 */
export class CreateLedgerAccountRequest {
  /** Numéro hiérarchique du compte, composé uniquement de chiffres. */
  @ApiProperty({ example: '411001', pattern: '^[0-9]{1,10}$' })
  number!: string;

  /** Libellé affiché dans les sélecteurs, journaux et états comptables. */
  @ApiProperty({ example: 'Client Société Exemple' })
  label!: string;

  /** Nature du compte, contrainte par l'énumération de la base. */
  @ApiProperty({ enum: LEDGER_ACCOUNT_KINDS })
  kind!: LedgerAccountKind;

  /** Compte parent; nul pour une racine globale, UUID pour un sous-compte. */
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  parentId?: string | null;

  /** Autorise l'imputation de lignes; la valeur serveur par défaut est `true`. */
  @ApiPropertyOptional({ default: true })
  isPostable?: boolean;
}

/**
 * Corps Swagger d'une création de compte de référence par un opérateur.
 */
export class CreatePlatformLedgerAccountRequest extends CreateLedgerAccountRequest {
  /** Identifiant du plan en brouillon qui recevra le compte global. */
  @ApiProperty({ format: 'uuid' })
  planId!: string;
}

/**
 * Corps Swagger d'une création organisationnelle, dont le parent est requis.
 */
export class CreateOrganizationLedgerAccountRequest {
  /** Numéro hiérarchique du compte, composé uniquement de chiffres. */
  @ApiProperty({ example: '411001', pattern: '^[0-9]{1,10}$' })
  number!: string;

  /** Libellé affiché dans les sélecteurs, journaux et états comptables. */
  @ApiProperty({ example: 'Client Société Exemple' })
  label!: string;

  /** Nature comptable persistée dans `ledger_accounts.kind`. */
  @ApiProperty({ enum: LEDGER_ACCOUNT_KINDS })
  kind!: LedgerAccountKind;

  /** Compte parent actif du plan validé affecté au tenant courant. */
  @ApiProperty({ format: 'uuid' })
  parentId!: string;

  /** Autorise l'imputation de lignes; la valeur serveur par défaut est `true`. */
  @ApiPropertyOptional({ default: true })
  isPostable?: boolean;
}

/**
 * Corps Swagger d'une mise à jour partielle par une organisation.
 */
export class UpdateLedgerAccountRequest {
  /** Nouveau libellé du sous-compte. */
  @ApiPropertyOptional({ example: 'Client Société Exemple' })
  label?: string;

  /** Modifie le caractère imputable du compte. */
  @ApiPropertyOptional()
  isPostable?: boolean;

  /** Modifie l'activité du compte, si aucune ressource ne le référence. */
  @ApiPropertyOptional()
  isActive?: boolean;
}

/**
 * Corps Swagger d'une mise à jour partielle d'un compte global en brouillon.
 */
export class UpdatePlatformLedgerAccountRequest {
  /** Nouveau numéro du compte et classe déduite de son premier chiffre. */
  @ApiPropertyOptional({ example: '411' })
  number?: string;

  /** Nouveau libellé. */
  @ApiPropertyOptional({ example: 'Clients' })
  label?: string;

  /** Nouvelle nature comptable. */
  @ApiPropertyOptional({ enum: LEDGER_ACCOUNT_KINDS })
  kind?: LedgerAccountKind;

  /** Nouveau parent ou `null` pour une racine. */
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  parentId?: string | null;

  /** Autorise ou interdit les imputations futures. */
  @ApiPropertyOptional()
  isPostable?: boolean;

  /** Active ou désactive le compte global dans le brouillon. */
  @ApiPropertyOptional()
  isActive?: boolean;
}

/**
 * Projection publique d'un compte global ou auxiliaire.
 *
 * `organizationId === null` désigne un compte système partagé; sinon le
 * compte appartient à l'organisation identifiée. `origin` est un indicateur
 * de présentation dérivé par le service, pas une colonne persistée.
 */
export class LedgerAccountResponse {
  /** Identifiant stable du compte. */
  @ApiProperty({ format: 'uuid' })
  id!: string;

  /** Plan comptable auquel appartient le compte. */
  @ApiProperty({ format: 'uuid' })
  planId!: string;

  /** Organisation propriétaire; nul pour un compte système partagé. */
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  organizationId!: string | null;

  /** Numéro hiérarchique de compte. */
  @ApiProperty({ example: '411001' })
  number!: string;

  /** Libellé du compte. */
  @ApiProperty({ example: 'Client Société Exemple' })
  label!: string;

  /** Classe déduite du premier chiffre du numéro. */
  @ApiProperty({ minimum: 1, maximum: 9 })
  class!: number;

  /** Nature comptable du compte. */
  @ApiProperty({ enum: LEDGER_ACCOUNT_KINDS })
  kind!: LedgerAccountKind;

  /** Parent immédiat, nul si le compte est une racine du plan. */
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  parentId!: string | null;

  /** Numéro lisible du parent, nul pour un compte racine. */
  @ApiProperty({ type: String, nullable: true, example: '411' })
  parentNumber!: string | null;

  /** Libellé lisible du parent, nul pour un compte racine. */
  @ApiProperty({ type: String, nullable: true, example: 'Clients' })
  parentLabel!: string | null;

  /** Indique si le compte accepte des lignes d'écriture. */
  @ApiProperty()
  isPostable!: boolean;

  /** Indique si le compte est actif et disponible pour de nouvelles opérations. */
  @ApiProperty()
  isActive!: boolean;

  /** Origine de présentation calculée à partir de la propriété du compte. */
  @ApiProperty({ enum: ['system', 'custom'] })
  origin!: 'system' | 'custom';
}

/**
 * Représentation Swagger des filtres de liste organisationnelle.
 */
export class ListLedgerAccountsQueryDto {
  /** Nombre maximal de résultats, de 1 à 200; défaut effectif : 50. */
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  /** Curseur keyset opaque retourné par la page précédente. */
  @ApiPropertyOptional({ type: String, description: 'Curseur keyset opaque' })
  cursor?: string;

  /** Filtre d'activité transporté en chaîne dans la query HTTP. */
  @ApiPropertyOptional({ enum: ['true', 'false'], default: 'true' })
  isActive?: 'true' | 'false';

  /** Recherche partielle par numéro ou libellé. */
  @ApiPropertyOptional({ type: String, example: 'Clients' })
  q?: string;

  /** Filtre UUID sur le compte parent direct. */
  @ApiPropertyOptional({ type: String, format: 'uuid' })
  parentId?: string;

  /** Filtre la classe déterminée par le premier chiffre du numéro. */
  @ApiPropertyOptional({ minimum: 1, maximum: 9, type: Number })
  class?: number;

  /** Filtre la nature comptable du compte. */
  @ApiPropertyOptional({ enum: LEDGER_ACCOUNT_KINDS })
  kind?: LedgerAccountKind;
}

/**
 * Représentation Swagger des filtres de liste plateforme.
 */
export class ListPlatformLedgerAccountsQueryDto {
  /** Nombre maximal de résultats, de 1 à 200; défaut effectif : 50. */
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  /** Curseur keyset global ordonné par plan, numéro et identifiant. */
  @ApiPropertyOptional({ type: String, description: 'Curseur keyset opaque' })
  cursor?: string;

  /** Limite la recherche au plan indiqué; absent, tous les plans sont inclus. */
  @ApiPropertyOptional({ type: String, format: 'uuid' })
  planId?: string;

  /** Filtre d'activité; absent, les comptes actifs et inactifs sont inclus. */
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  isActive?: 'true' | 'false';

  /** Recherche partielle par numéro ou libellé. */
  @ApiPropertyOptional({ type: String, example: 'Clients' })
  q?: string;

  /** Filtre UUID sur le compte parent direct. */
  @ApiPropertyOptional({ type: String, format: 'uuid' })
  parentId?: string;

  /** Filtre la classe déterminée par le premier chiffre du numéro. */
  @ApiPropertyOptional({ minimum: 1, maximum: 9, type: Number })
  class?: number;

  /** Filtre la nature comptable du compte. */
  @ApiPropertyOptional({ enum: LEDGER_ACCOUNT_KINDS })
  kind?: LedgerAccountKind;
}

/**
 * Réponse paginée commune aux listes organisationnelles.
 */
export class ListLedgerAccountsResponseDto {
  /** Page de comptes visibles dans le plan de l'organisation. */
  @ApiProperty({ type: [LedgerAccountResponse] })
  items!: LedgerAccountResponse[];

  /** Curseur de continuation, ou nul lorsque la page est terminale. */
  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}

/**
 * Page de comptes accompagnée des informations du plan affecté.
 */
export class OrganizationLedgerAccountsResponseDto extends ListLedgerAccountsResponseDto {
  /** Identifiant du plan validé actuellement affecté à l'organisation. */
  @ApiProperty({ type: String, format: 'uuid' })
  planId!: string;

  /** Nom lisible du plan utilisé pour construire la page. */
  @ApiProperty({ example: 'SYSCOHADA Révisé' })
  planName!: string;
}

/**
 * Compte de référence enrichi des informations du plan plateforme parent.
 */
export class PlatformLedgerAccountResponse extends LedgerAccountResponse {
  /** Code stable du plan parent. */
  @ApiProperty({ example: 'syscohada_revise' })
  planCode!: string;

  /** Nom lisible du plan parent. */
  @ApiProperty({ example: 'SYSCOHADA Révisé' })
  planName!: string;

  /** Code pays du plan parent, ou nul pour un plan supranational. */
  @ApiProperty({ type: String, nullable: true, example: 'CM' })
  planCountryCode!: string | null;

  /** État du plan parent, utilisé pour exposer les actions modifiables. */
  @ApiProperty({ enum: ['draft', 'validated', 'retired'] })
  planStatus!: 'draft' | 'validated' | 'retired';
}

/**
 * Page plateforme de comptes globaux, incluant la continuation éventuelle.
 */
export class ListPlatformLedgerAccountsResponseDto {
  /** Comptes globaux sélectionnés par les filtres de la requête. */
  @ApiProperty({ type: [PlatformLedgerAccountResponse] })
  items!: PlatformLedgerAccountResponse[];

  /** Curseur de continuation, ou nul en fin de parcours. */
  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
