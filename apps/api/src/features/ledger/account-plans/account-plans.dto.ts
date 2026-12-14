/**
 * Rôle : source de vérité des contrats HTTP du sous-module `account-plans`.
 * Les schémas Zod valident les requêtes à l'exécution; les classes décorées
 * avec `@ApiProperty` décrivent les formes OpenAPI et les types TypeScript
 * exposés par les services.
 *
 * Modèle de cycle de vie :
 *   - `draft` : plan modifiable et supprimable par la plateforme;
 *   - `validated` : plan validé par une autre personne que son créateur,
 *     avec référence de source et URL HTTPS; il devient immuable;
 *   - `retired` : plan conservé pour l'historique mais non sélectionnable.
 *
 * Règles des champs :
 *   - `code` est minuscule et composé de lettres ASCII, chiffres ou `_`;
 *     le couple `(code, version)` identifie un plan et n'est pas modifiable.
 *   - `version` est une chaîne de 1 à 20 caractères; elle est immuable.
 *   - `countryCode: null` désigne un plan supranational. L'absence de champ
 *     dans une création équivaut également à `null`; lors d'une mise à jour,
 *     absence signifie « ne pas modifier » et `null` signifie « effacer ».
 *   - La source peut rester incomplète en brouillon, mais sa référence non
 *     vide et son URL HTTPS sont obligatoires pour la validation.
 *
 * Recherche et pagination :
 *   - Les listes plateforme filtrent par statut, pays et texte (`code` ou
 *     `name`); les listes organisationnelles retournent uniquement les plans
 *     validés universels ou correspondant au pays courant.
 *   - `limit` est borné entre 1 et 200 (défaut 50); `cursor` est opaque et
 *     suit l'ordre keyset du dépôt.
 *   - Le schéma `.strict()` refuse les propriétés inconnues.
 *
 * Dépend de :
 *   - `zod` pour la validation runtime.
 *   - `@nestjs/swagger` pour les métadonnées des modèles OpenAPI.
 *
 * Ressources DB touchées : aucune (les schémas ne font pas de SQL).
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Valeurs du statut de cycle de vie enregistrées dans `account_plans.status`.
 *
 * `draft` est modifiable; `validated` est validé indépendamment et immuable;
 * `retired` reste disponible pour la consultation historique mais ne peut pas
 * être affecté à une nouvelle organisation.
 */
export const ACCOUNT_PLAN_STATUSES = ['draft', 'validated', 'retired'] as const;

/**
 * Champs partagés par les créations et les schémas de modification.
 *
 * Le schéma d'update réutilise les règles de validation du champ, tout en
 * rendant certaines propriétés facultatives et en réservant `code`/`version`
 * à la création.
 */
const accountPlanFields = {
  /** Code stable, normalisé en minuscules ASCII; unique avec la version. */
  code: z
    .string()
    .trim()
    .min(1)
    .regex(/^[a-z0-9_]+$/)
    .describe(
      'Code stable du plan, limité aux lettres minuscules, chiffres et _.',
    ),
  /** Numéro ou libellé de version immuable après création. */
  version: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .describe('Version immuable du référentiel, de 1 à 20 caractères.'),
  /** Nom lisible du référentiel, limité à 200 caractères. */
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe('Nom lisible du plan, limité à 200 caractères.'),
  /** Pays ISO à deux lettres; null indique un plan supranational. */
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .optional()
    .describe('Pays ISO-3166 alpha-2, ou null pour un plan supranational.'),
  /** Référence textuelle vers l'acte, la norme ou la source officielle. */
  sourceReference: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .nullable()
    .optional()
    .describe('Référence de source non vide, facultative en brouillon.'),
  /** Lien HTTPS officiel associé au référentiel. */
  sourceUrl: z
    .url()
    .startsWith('https://')
    .max(2048)
    .nullable()
    .optional()
    .describe('URL HTTPS de la source officielle, facultative en brouillon.'),
};

/**
 * Valide la création d'un brouillon de plan.
 *
 * Les champs de source sont facultatifs ici, mais doivent être renseignés
 * avant l'appel à la route de validation.
 */
export const CreateAccountPlanSchema = z
  .object(accountPlanFields)
  .strict()
  .describe('Corps de création d’un plan comptable au statut brouillon.');

/**
 * Valide une modification partielle d'un brouillon.
 *
 * `code` et `version` sont volontairement absents, car ils constituent
 * l'identité historique du plan. Au moins une propriété modifiable doit être
 * présente; une propriété nullable peut être effacée en envoyant `null`.
 */
export const UpdateAccountPlanSchema = z
  .object({
    name: accountPlanFields.name.optional(),
    countryCode: accountPlanFields.countryCode,
    sourceReference: accountPlanFields.sourceReference,
    sourceUrl: accountPlanFields.sourceUrl,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être modifié.',
  })
  .describe('Champs modifiables d’un brouillon de plan comptable.');

/**
 * Valide les paramètres de recherche plateforme, incluant statut et pays.
 */
export const ListAccountPlansQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre maximal de résultats, de 1 à 200.'),
    cursor: z.string().optional().describe('Curseur keyset opaque.'),
    status: z
      .enum(ACCOUNT_PLAN_STATUSES)
      .optional()
      .describe('Filtre sur le statut du plan.'),
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional()
      .describe('Filtre pays ISO alpha-2.'),
    q: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Recherche dans le code ou le nom du plan.'),
  })
  .strict()
  .describe('Filtres de pagination de la liste des plans plateforme.');

/**
 * Valide les filtres publics à une organisation; seuls `q`, `limit` et
 * `cursor` sont acceptés, les règles de compatibilité étant appliquées dans le
 * dépôt à partir du pays de l'organisation courante.
 */
export const ListAvailableAccountPlansQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre maximal de résultats, de 1 à 200.'),
    cursor: z.string().optional().describe('Curseur keyset opaque.'),
    q: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Recherche dans le code ou le nom du plan.'),
  })
  .strict()
  .describe('Filtres de liste des plans compatibles avec l’organisation.');

/**
 * Valide la recherche des plans durant la création d'une organisation.
 *
 * À la différence de la liste organisationnelle, ce contrat reçoit le pays
 * choisi dans le formulaire, car aucun `organizationId` n'existe encore. Le
 * statut n'est pas paramétrable : le dépôt ne retourne que les plans validés.
 */
export const ListSelectableAccountPlansQuerySchema = z
  .object({
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .describe('Pays ISO-3166 alpha-2 choisi pour la nouvelle organisation.'),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre maximal de résultats, de 1 à 200.'),
    cursor: z.string().optional().describe('Curseur keyset opaque.'),
    q: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Recherche dans le code ou le nom du plan.'),
  })
  .strict()
  .describe('Filtres de plans validés compatibles avec le pays sélectionné.');

/** Union discriminée des trois états persistés d'un plan comptable. */
export type AccountPlanStatus = (typeof ACCOUNT_PLAN_STATUSES)[number];

/** Corps runtime validé pour créer un brouillon de plan. */
export type CreateAccountPlanDto = z.infer<typeof CreateAccountPlanSchema>;

/** Corps runtime validé pour modifier partiellement un brouillon. */
export type UpdateAccountPlanDto = z.infer<typeof UpdateAccountPlanSchema>;

/** Filtres plateforme validés pour la recherche de plans. */
export type ListAccountPlansQuery = z.infer<typeof ListAccountPlansQuerySchema>;

/** Filtres organisationnels validés pour les plans sélectionnables. */
export type ListAvailableAccountPlansQuery = z.infer<
  typeof ListAvailableAccountPlansQuerySchema
>;

/** Filtres validés pour le catalogue de plans du parcours de création. */
export type ListSelectableAccountPlansQuery = z.infer<
  typeof ListSelectableAccountPlansQuerySchema
>;

/** Modèle Swagger des paramètres de recherche organisationnelle. */
export class ListAvailableAccountPlansQueryDto {
  /** Nombre maximal de plans retournés dans cette page. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments de la page, entre 1 et 200.',
  })
  limit?: number;

  /** Curseur opaque de la page précédente; absent pour la première page. */
  @ApiPropertyOptional({
    type: String,
    description: 'Curseur opaque retourné par la page précédente.',
  })
  cursor?: string;

  /** Recherche insensible à la casse dans le code ou le nom du plan. */
  @ApiPropertyOptional({
    type: String,
    example: 'SYSCOHADA',
    minLength: 1,
    maxLength: 200,
    description: 'Recherche partielle dans le code et le nom du plan.',
  })
  q?: string;
}

/**
 * Modèle Swagger des filtres de consultation avant création d'organisation.
 *
 * Le pays est obligatoire car le contexte de la nouvelle organisation n'est
 * pas encore disponible; aucun filtre de statut n'est exposé au client.
 */
export class ListSelectableAccountPlansQueryDto {
  /** Pays ISO choisi dans l'étape Localisation du parcours d'onboarding. */
  @ApiProperty({
    type: String,
    example: 'CM',
    pattern: '^[A-Z]{2}$',
    description:
      'Pays ISO-3166 alpha-2 de la nouvelle organisation; détermine les plans compatibles.',
  })
  countryCode!: string;

  /** Nombre maximal de plans retournés dans cette page. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments de la page, entre 1 et 200.',
  })
  limit?: number;

  /** Curseur opaque de la page précédente; absent pour la première page. */
  @ApiPropertyOptional({
    type: String,
    description: 'Curseur opaque retourné par la page précédente.',
  })
  cursor?: string;

  /** Recherche insensible à la casse dans le code ou le nom du plan. */
  @ApiPropertyOptional({
    type: String,
    example: 'SYSCOHADA',
    minLength: 1,
    maxLength: 200,
    description: 'Recherche partielle dans le code et le nom du plan.',
  })
  q?: string;
}

/**
 * Corps OpenAPI de création d'un plan comptable plateforme.
 *
 * Les types et descriptions sont destinés à Swagger; la validation effective
 * est effectuée par `CreateAccountPlanSchema`.
 */
export class CreateAccountPlanRequest {
  /** Code stable en minuscules, utilisé avec `version` comme identité. */
  @ApiProperty({
    example: 'ohada',
    minLength: 1,
    pattern: '^[a-z0-9_]+$',
    description: 'Code stable du plan; unique avec la version.',
  })
  code!: string;

  /** Version du référentiel; immuable après création. */
  @ApiProperty({
    example: '2017',
    minLength: 1,
    maxLength: 20,
    description: 'Version stable du référentiel, de 1 à 20 caractères.',
  })
  version!: string;

  /** Nom destiné à l'affichage dans les interfaces et les rapports. */
  @ApiProperty({
    example: 'Système comptable OHADA',
    minLength: 1,
    maxLength: 200,
    description: 'Nom lisible du plan comptable.',
  })
  name!: string;

  /** Pays de validité; `null` désigne un plan supranational. */
  @ApiPropertyOptional({
    type: String,
    example: 'CM',
    pattern: '^[A-Z]{2}$',
    nullable: true,
    description:
      'Code pays ISO-3166 alpha-2; null ou absence indique un plan supranational.',
  })
  countryCode?: string | null;

  /** Référence bibliographique ou réglementaire de la source officielle. */
  @ApiPropertyOptional({
    type: String,
    example: 'Acte uniforme OHADA relatif au droit comptable',
    nullable: true,
    minLength: 1,
    maxLength: 1000,
    description:
      'Référence textuelle de la source officielle; obligatoire avant validation.',
  })
  sourceReference?: string | null;

  /** URL HTTPS de la source officielle du plan. */
  @ApiPropertyOptional({
    type: String,
    format: 'uri',
    example: 'https://www.ohada.org/acte-uniforme/',
    pattern: '^https://',
    nullable: true,
    maxLength: 2048,
    description:
      'Lien HTTPS officiel; facultatif en brouillon et obligatoire avant validation.',
  })
  sourceUrl?: string | null;
}

/**
 * Corps OpenAPI de modification partielle d'un brouillon.
 *
 * `code` et `version` ne sont pas exposés car ils sont immuables; au moins un
 * des quatre champs présents doit être fourni.
 */
export class UpdateAccountPlanRequest {
  /** Nouveau nom lisible du plan. */
  @ApiPropertyOptional({
    type: String,
    example: 'Système comptable OHADA révisé',
    minLength: 1,
    maxLength: 200,
    description: 'Nom lisible; seules les valeurs non vides sont acceptées.',
  })
  name?: string;

  /** Nouveau pays de validité; envoyer `null` pour rendre le plan universel. */
  @ApiPropertyOptional({
    type: String,
    example: 'CM',
    pattern: '^[A-Z]{2}$',
    nullable: true,
    description: 'Pays ISO-3166 alpha-2, ou null pour effacer le pays.',
  })
  countryCode?: string | null;

  /** Référence officielle mise à jour; `null` efface la valeur. */
  @ApiPropertyOptional({
    type: String,
    example: 'Acte uniforme OHADA révisé',
    nullable: true,
    minLength: 1,
    maxLength: 1000,
    description: 'Référence de source, ou null pour effacer la valeur.',
  })
  sourceReference?: string | null;

  /** URL HTTPS de la source mise à jour; `null` efface la valeur. */
  @ApiPropertyOptional({
    type: String,
    format: 'uri',
    example: 'https://www.ohada.org/acte-uniforme/',
    pattern: '^https://',
    nullable: true,
    maxLength: 2048,
    description: 'URL HTTPS officielle, ou null pour effacer la valeur.',
  })
  sourceUrl?: string | null;
}

/**
 * Représentation HTTP d'un plan, utilisée pour les réponses plateforme et
 * organisationnelles.
 */
export class AccountPlanResponse {
  /** UUID primaire du plan comptable. */
  @ApiProperty({ format: 'uuid', description: 'UUID primaire du plan.' })
  id!: string;

  /** Code stable identifiant le référentiel dans sa version. */
  @ApiProperty({
    example: 'ohada',
    description: 'Code stable du plan, unique avec sa version.',
  })
  code!: string;

  /** Version immuable du référentiel. */
  @ApiProperty({
    example: '2017',
    description: 'Version immuable enregistrée lors de la création.',
  })
  version!: string;

  /** Nom lisible du plan comptable. */
  @ApiProperty({
    example: 'Système comptable OHADA',
    description: 'Nom d’affichage du référentiel comptable.',
  })
  name!: string;

  /** Pays ISO de validité, ou `null` pour un plan supranational. */
  @ApiProperty({
    type: String,
    example: 'CM',
    nullable: true,
    description: 'Pays ISO alpha-2, ou null pour un plan supranational.',
  })
  countryCode!: string | null;

  /** État actuel du cycle de vie du plan. */
  @ApiProperty({
    enum: ACCOUNT_PLAN_STATUSES,
    example: 'draft',
    description: 'Statut de cycle de vie du plan comptable.',
  })
  status!: AccountPlanStatus;

  /** Référence textuelle de la source officielle, si elle a été renseignée. */
  @ApiProperty({
    type: String,
    example: 'Acte uniforme OHADA',
    nullable: true,
    description: 'Référence de source officielle, ou null si non renseignée.',
  })
  sourceReference!: string | null;

  /** URL HTTPS de la source officielle, si elle a été renseignée. */
  @ApiProperty({
    type: String,
    format: 'uri',
    nullable: true,
    description: 'URL HTTPS officielle, ou null si non renseignée.',
  })
  sourceUrl!: string | null;

  /** UUID de l'utilisateur ayant validé le plan; `null` avant validation. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Utilisateur validateur; null avant validation.',
  })
  validatedBy!: string | null;

  /** Horodatage ISO de validation; `null` avant validation. */
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Date ISO-8601 de validation; null avant validation.',
  })
  validatedAt!: string | null;

  /** UUID de l'utilisateur créateur du plan. */
  @ApiProperty({
    format: 'uuid',
    description: 'Utilisateur qui a créé le plan.',
  })
  createdBy!: string;

  /** Horodatage ISO de création du plan. */
  @ApiProperty({
    format: 'date-time',
    description: 'Date ISO-8601 de création du plan.',
  })
  createdAt!: string;
}

/**
 * Enveloppe de réponse des endpoints organisationnels `current` et `select`.
 *
 * `accountPlan: null` signifie que l'organisation n'a pas encore effectué sa
 * sélection initiale.
 */
export class OrganizationAccountPlanResponse {
  /** Plan courant de l'organisation, ou `null` avant toute sélection. */
  @ApiProperty({
    type: AccountPlanResponse,
    nullable: true,
    description: 'Plan actuellement lié, ou null avant la sélection initiale.',
  })
  accountPlan!: AccountPlanResponse | null;
}

/** Modèle Swagger des paramètres de recherche plateforme. */
export class ListAccountPlansQueryDto {
  /** Nombre maximal de plans dans la page. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments de la page, entre 1 et 200.',
  })
  limit?: number;

  /** Curseur opaque retourné par la page précédente. */
  @ApiPropertyOptional({
    type: String,
    description: 'Curseur opaque de pagination keyset.',
  })
  cursor?: string;

  /** Filtre sur l'état du cycle de vie. */
  @ApiPropertyOptional({
    type: String,
    enum: ACCOUNT_PLAN_STATUSES,
    description: 'Filtre facultatif sur le statut du plan.',
  })
  status?: AccountPlanStatus;

  /** Filtre par pays ISO-3166 alpha-2. */
  @ApiPropertyOptional({
    type: String,
    example: 'CM',
    pattern: '^[A-Z]{2}$',
    description: 'Pays ISO-3166 alpha-2 du plan.',
  })
  countryCode?: string;

  /** Recherche partielle, insensible à la casse, dans le code et le nom. */
  @ApiPropertyOptional({
    type: String,
    example: 'OHADA',
    minLength: 1,
    maxLength: 200,
    description: 'Recherche partielle dans le code et le nom.',
  })
  q?: string;
}

/**
 * Enveloppe paginée commune aux listes plateforme et organisationnelles.
 */
export class ListAccountPlansResponseDto {
  /** Plans inclus dans la page, dans l'ordre keyset du dépôt. */
  @ApiProperty({
    type: [AccountPlanResponse],
    description: 'Plans présents dans cette page de résultats.',
  })
  items!: AccountPlanResponse[];

  /** Curseur de continuation, ou `null` lorsque la page est la dernière. */
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Curseur à transmettre pour obtenir la page suivante, sinon null.',
  })
  nextCursor!: string | null;
}
