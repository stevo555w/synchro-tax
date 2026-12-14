/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI uniquement) de la table `business_parties`
 * — clients et fournisseurs d'une organisation (H-05, D-006).
 *
 * ⚠️ **Table ORG-SCOPED** — chaque tiers appartient à UNE organisation.
 *    RLS `business_parties_org_isolation` (migration 0011). Un user ne
 *    voit que les tiers de ses orgs actives.
 *
 * ⚠️ **Table à double nature — STAFF vs PORTAIL** :
 *      - **Sans compte** (`user_id = NULL`) — tiers saisi manuellement
 *        par un admin (client/fournisseur historique importé, prospect
 *        non inscrit). Aucune authentification, aucune session.
 *      - **Avec compte** (`user_id = users.id`) — un compte utilisateur
 *        est lié à ce tiers (via `RegisterForOrgUseCase` ou
 *        `AcceptInvitationUseCase`). Le compte n'a AUCUN droit sur
 *        l'organisation — il voit uniquement ses propres factures et
 *        paiements via la RLS portail (`business_parties_user_idx`).
 *    Un même compte peut être staff ET client de la même org (deux
 *    tables distinctes) — pas d'anti-doublon cross-kind.
 *
 * ⚠️ **`user_id` IMMUABLE après création** — le lien compte ↔ tiers
 *    est posé une seule fois (signup ou acceptation d'invitation).
 *    Changer `user_id` casserait la RLS portail (`business_parties_user_idx`
 *    suppose que le lien est stable) et rendrait les factures
 *    existantes invisibles au bon compte. Le DTO d'`Update` n'expose
 *    PAS ce champ.
 *
 * ⚠️ **Soft-delete (`archived_at`)** — PAS de hard DELETE en usage
 *    courant. Un tiers archivé reste en base (traçabilité des
 *    factures/écritures référencées) mais est exclu de `list` par
 *    défaut (`includeArchived: false`). La méthode `archive()` du
 *    repo positionne `archived_at = now()` — opération **terminale**
 *    (aucun `unarchive` en V1). Le DELETE hard reste possible pour un
 *    admin (via le repo, FK bloquante si référencé).
 *
 * ⚠️ **Pair `tax_identifier` / `tax_identifier_scheme`** — contrainte
 *    `business_parties_identifier_pair`
 *    (`(tax_identifier IS NULL) = (tax_identifier_scheme IS NULL)`).
 *    Un identifiant fiscal DOIT avoir son schéma, et vice-versa.
 *    Enforced par le `.superRefine()` de `CreateBusinessPartySchema`.
 *    Sur `Update`, la validation est déléguée à la DB → 23514 → 422.
 *
 * ⚠️ **`tax_identifier` UPPERCASE obligatoire** — contrainte
 *    `business_parties_niu_check` (nom historique, applique sur
 *    `tax_identifier`) : `tax_identifier = upper(tax_identifier) AND
 *    tax_identifier ~ '^[A-Z0-9]{5,30}$'`. Le Zod `.toUpperCase()`
 *    normalise côté API — le client peut envoyer n'importe quelle
 *    casse, le repo reçoit l'uppercase.
 *
 * ⚠️ **`is_customer` / `is_supplier` — au moins un des deux** —
 *    contrainte `business_parties_has_role`. Enforced par
 *    `.superRefine()` sur `Create` (défauts `false` + au moins un
 *    requis). Sur `Update`, le service valide (le DTO ne connaît
 *    pas l'état actuel).
 *
 * ⚠️ **`signup_source` — attribution analytics** :
 *      - `landing`     — inscription depuis le landing de l'org
 *      - `marketplace` — inscription depuis la marketplace publique
 *      - `invitation`  — acceptation d'invitation (client ou fournisseur)
 *      - `manual`      — créé par un admin (via `create` — ce DTO)
 *      - `import`      — import CSV (via `import_batches`)
 *    Le DTO `CreateBusinessPartySchema` NE l'expose PAS — le
 *    `create()` du repo le force à `'manual'` (l'API admin est
 *    toujours une création manuelle). Les autres sources viennent
 *    des use-cases (`createForUser` avec `signupSource` explicite).
 *
 * ⚠️ **`invited_by` / `signup_at` — traçabilité** :
 *      - `invited_by` — UUID du staff qui a émis l'invitation
 *        (`NULL` pour `landing`, `marketplace`, `manual`, `import`)
 *      - `signup_at` — date de liaison compte ↔ tiers (`NULL` tant
 *        que `user_id IS NULL`). Maintenu par les use-cases
 *        d'inscription / acceptation.
 *    Enforced par les use-cases, pas par ce DTO. Les CHECK DB sur
 *    ces colonnes sont permissifs (pas de contrainte stricte
 *    `signup_at` ⇔ `user_id` — c'est une convention applicative).
 *
 * ⚠️ **`row_version` — verrou optimiste V2** — la table porte
 *    `row_version` et le trigger `bump_row_version` l'incrémente à
 *    chaque UPDATE. `UpdateBusinessPartySchema` expose `rowVersion`
 *    en **optionnel** :
 *      - fourni → UPDATE ... WHERE id = $1 AND row_version = $N.
 *        Si 0 rows → soit 404 (introuvable), soit 409 (version
 *        périmée, un autre admin a modifié la ligne entre-temps).
 *      - absent → UPDATE ... WHERE id = $1 (last-write-wins, V1
 *        par défaut). Le `row_version` est quand même bumpé par le
 *        trigger — le client peut le lire dans la réponse pour
 *        détecter un changement ultérieur.
 *
 * ⚠️ **`type: String` sur les champs `string | null`** — indispensable
 *    pour que `@nestjs/swagger` génère `{ type: "string", nullable: true }`
 *    au lieu de `{ nullable: true }` (qui devient `Record<string, never>`
 *    dans `openapi.json` puis dans `@workspace/contracts`). Tous les
 *    champs nullables (`phone`, `email`, `city`, `address`, `logoUrl`,
 *    `taxIdentifier`, `taxIdentifierScheme`, `countryCode`, `notes`,
 *    `userId`, `signupSource`, `invitedBy`, `signupAt`, `archivedAt`,
 *    `nextCursor`) portent explicitement `type: String`.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0004_accounting` (table initiale, colonne `niu` + soft-delete `archived_at`)
 *   - `0011_row_level_security` (RLS)
 *   - `0024_organization_marketplace` (renommage `niu` → `tax_identifier`,
 *     ajout `tax_identifier_scheme`, `country_code`, `user_id`,
 *     `signup_source`, `invited_by`, `signup_at`, `row_version`)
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

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum applicatif `signup_source` — origine du rattachement compte ↔
 * tiers (traçabilité analytics). Aligné sur
 * `business_parties_signup_source_check` (CHECK DB accepte NULL + ces
 * 5 valeurs).
 */
export const SIGNUP_SOURCES: readonly [
  'landing',
  'marketplace',
  'invitation',
  'manual',
  'import',
] = ['landing', 'marketplace', 'invitation', 'manual', 'import'] as const;

/**
 * Type union des origines de rattachement. Dérivé de `SIGNUP_SOURCES`
 * — un ajout dans le tuple propage automatiquement le type.
 */
export type SignupSource = (typeof SIGNUP_SOURCES)[number];

/**
 * Bornes du `name` — alignées sur `business_parties_name_check`
 * (`char_length(btrim(name)) BETWEEN 1 AND 250`).
 */
export const BUSINESS_PARTY_NAME_MIN: number = 1;
export const BUSINESS_PARTY_NAME_MAX: number = 250;

/**
 * Bornes libres pour `city` / `address` / `notes` — pas de contrainte
 * DB (juste `text`), plafonds applicatifs pour éviter les payloads
 * volumineux.
 */
export const BUSINESS_PARTY_CITY_MAX: number = 120;
export const BUSINESS_PARTY_ADDRESS_MAX: number = 500;
export const BUSINESS_PARTY_NOTES_MAX: number = 2000;

/**
 * Regex du `tax_identifier` — alignée sur `business_parties_niu_check`
 * (constraint DB conservée après renommage `niu` → `tax_identifier`) :
 * `^[A-Z0-9]{5,30}$`. Le Zod applique `.toUpperCase()` avant la
 * validation pour accepter n'importe quelle casse côté client.
 */
export const TAX_IDENTIFIER_REGEX: RegExp = /^[A-Z0-9]{5,30}$/;

/**
 * Regex du `phone` — alignée sur `business_parties_phone_check`
 * (`^\+[1-9][0-9]{7,14}$`). Format E.164 strict.
 */
export const PHONE_E164_REGEX: RegExp = /^\+[1-9][0-9]{7,14}$/;

/**
 * Regex d'une URL HTTPS — alignée sur `business_parties_logo_url_check`
 * (`logo_url ~ '^https://'`).
 */
export const HTTPS_URL_REGEX: RegExp = /^https:\/\//;

/**
 * Regex d'un code pays ISO 3166-1 alpha-2 — alignée sur les CHECKs de
 * `countries.code`.
 */
export const COUNTRY_CODE_REGEX: RegExp = /^[A-Z]{2}$/;

/**
 * Bornes `country_code` / `tax_identifier_scheme` — vérifiées
 * uniquement via la FK DB ; le Zod fait un `max` pour éviter les
 * payloads volumineux.
 */
export const COUNTRY_CODE_LENGTH: number = 2;
export const SCHEME_CODE_MAX: number = 60;

/**
 * Pagination keyset `(created_at DESC, id DESC)`. `limit` borné
 * (plafond global du projet 200).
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
 * Filtres + pagination de `GET /v1/accounting/business-parties`.
 *
 * Filtres :
 *   - `isCustomer`     — true/false (booléen exact)
 *   - `isSupplier`     — true/false
 *   - `includeArchived` — inclure les tiers archivés (défaut `false`)
 *   - `hasUser`        — filtrer par présence d'un compte lié
 *   - `q`              — recherche ILIKE sur `name` (trgm index)
 *   - `countryCode`    — filtrer par pays (ISO 3166-1 alpha-2)
 *   - `cursor` / `limit` — pagination keyset (tri `created_at DESC, id DESC`)
 */
export const ListBusinessPartiesQuerySchema = z
  .object({
    /** Nombre max de résultats par page (1–200, défaut 50). */
    limit: PAGINATION_SCHEMA.limit,
    /** Curseur opaque base64url de la page précédente. */
    cursor: PAGINATION_SCHEMA.cursor,
    /**
     * Filtrer par rôle client. Accepte `boolean` ou `'true'`/`'false'`
     * (transform → boolean). Absent = pas de filtre.
     */
    isCustomer: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    /**
     * Filtrer par rôle fournisseur. Accepte `boolean` ou
     * `'true'`/`'false'` (transform → boolean). Absent = pas de filtre.
     */
    isSupplier: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    /**
     * Inclure les tiers archivés. Défaut `false` (seuls les tiers
     * actifs sont listés). Accepte `boolean` ou `'true'`/`'false'`.
     */
    includeArchived: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    /**
     * Filtrer par présence d'un compte lié (`userId != null`).
     * Accepte `boolean` ou `'true'`/`'false'`. Absent = pas de filtre.
     */
    hasUser: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    /** Recherche ILIKE sur `name` (index trigram activé). 1–100 chars. */
    q: z.string().trim().min(1).max(100).optional(),
    /** Filtrer par code pays ISO 3166-1 alpha-2 (2 lettres majuscules). */
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/accounting/business-parties`.
 */
export type ListBusinessPartiesQuery = z.infer<
  typeof ListBusinessPartiesQuerySchema
>;

/**
 * Corps de `POST /v1/accounting/business-parties`.
 *
 * ⚠️ **`organizationId` ABSENT** — déduit de `ctx.organizationId`
 *    (`OrganizationGuard`).
 *
 * ⚠️ **`userId`, `signupSource`, `invitedBy`, `signupAt` ABSENTS** —
 *    le repo `create()` force `signupSource = 'manual'`, `userId = null`,
 *    `invitedBy = null`, `signupAt = null` (création admin d'un tiers
 *    sans compte). Le lien compte ↔ tiers se fait UNIQUEMENT via
 *    `createForUser` (interne aux use-cases d'inscription/invitation).
 *
 * ⚠️ **`isCustomer` ET `isSupplier` — au moins un des deux** —
 *    contrainte `business_parties_has_role`. Enforced par le
 *    `.superRefine()` ci-dessous.
 *
 * ⚠️ **Pair `taxIdentifier` / `taxIdentifierScheme`** — enforced par
 *    le `.superRefine()` (les deux présents ou les deux absents).
 */
export const CreateBusinessPartySchema = z
  .object({
    /**
     * Nom affiché du tiers (raison sociale, nom commercial ou nom du
     * contact). 1–250 chars après trim.
     */
    name: z
      .string()
      .trim()
      .min(BUSINESS_PARTY_NAME_MIN)
      .max(BUSINESS_PARTY_NAME_MAX),
    /**
     * Client facturable. Défaut `false`. Au moins un de `isCustomer` /
     * `isSupplier` doit être vrai (contrainte `business_parties_has_role`).
     */
    isCustomer: z.boolean().default(false),
    /**
     * Fournisseur. Défaut `false`. Au moins un de `isCustomer` /
     * `isSupplier` doit être vrai.
     */
    isSupplier: z.boolean().default(false),
    /**
     * Téléphone au format E.164. `null` = non renseigné.
     */
    phone: z
      .string()
      .trim()
      .regex(PHONE_E164_REGEX, 'Format E.164 attendu (ex. +237612345678)')
      .nullable()
      .optional(),
    /**
     * Email (forcé en minuscules). `null` = non renseigné.
     */
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.string().email())
      .nullable()
      .optional(),
    /**
     * Ville. `null` = non renseignée.
     */
    city: z.string().trim().max(BUSINESS_PARTY_CITY_MAX).nullable().optional(),
    /**
     * Adresse postale complète. `null` = non renseignée.
     */
    address: z
      .string()
      .trim()
      .max(BUSINESS_PARTY_ADDRESS_MAX)
      .nullable()
      .optional(),
    /**
     * URL HTTPS du logo du tiers. `null` = pas de logo.
     */
    logoUrl: z
      .string()
      .trim()
      .regex(HTTPS_URL_REGEX, 'URL HTTPS attendue')
      .nullable()
      .optional(),
    /**
     * Identifiant fiscal (NIU ou équivalent). UPPERCASE forcé.
     * Doit être accompagné de `taxIdentifierScheme` (contrainte
     * `business_parties_identifier_pair`). `null` = pas d'identifiant.
     */
    taxIdentifier: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        TAX_IDENTIFIER_REGEX,
        'Identifiant fiscal attendu (alphanumérique majuscule, 5–30 car.)',
      )
      .nullable()
      .optional(),
    /**
     * Schéma d'identifiant fiscal (FK `identifier_schemes.code`).
     * Requis si `taxIdentifier` est fourni. `null` = pas de schéma.
     */
    taxIdentifierScheme: z
      .string()
      .trim()
      .max(SCHEME_CODE_MAX)
      .nullable()
      .optional(),
    /**
     * Code pays ISO 3166-1 alpha-2. `null` = non renseigné.
     */
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).nullable().optional(),
    /**
     * Notes libres sur le tiers. `null` = pas de notes.
     */
    notes: z
      .string()
      .trim()
      .max(BUSINESS_PARTY_NOTES_MAX)
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((dto, ctx) => {
    if (!dto.isCustomer && !dto.isSupplier) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Un tiers doit être au moins `isCustomer` ou `isSupplier` ' +
          '(contrainte `business_parties_has_role`)',
        path: ['isCustomer'],
      });
    }
    const hasTaxId = dto.taxIdentifier != null;
    const hasScheme = dto.taxIdentifierScheme != null;
    if (hasTaxId !== hasScheme) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          '`taxIdentifier` et `taxIdentifierScheme` doivent être ' +
          'renseignés ensemble (contrainte `business_parties_identifier_pair`)',
        path: hasTaxId ? ['taxIdentifierScheme'] : ['taxIdentifier'],
      });
    }
  });

/**
 * Type inféré du corps de `POST /v1/accounting/business-parties`.
 */
export type CreateBusinessPartyDto = z.infer<typeof CreateBusinessPartySchema>;

/**
 * Corps de `PATCH /v1/accounting/business-parties/:id`.
 *
 * ⚠️ **`userId`, `organizationId`, `signupSource`, `invitedBy`,
 *    `signupAt`, `createdAt` EXCLUS** — immuables après création.
 *
 * ⚠️ **`isCustomer` / `isSupplier`** — permet de les modifier, mais la
 *    combinaison finale doit rester ≥ 1 vrai. Le DTO ne valide PAS ce
 *    point (il ne connaît pas l'état actuel — c'est le rôle du service
 *    ou de la DB via `business_parties_has_role` → 23514 → 422).
 *
 * ⚠️ **`taxIdentifier` / `taxIdentifierScheme`** — idem : la
 *    combinaison finale doit rester pair. Le DB CHECK
 *    (`business_parties_identifier_pair`) rejette sinon.
 *
 * ⚠️ **`rowVersion` optionnel** — s'il est fourni, le repo applique un
 *    verrou optimiste `WHERE row_version = $N`. Si 0 rows retournées,
 *    le service distingue 404 (introuvable) de 409 (version périmée)
 *    via un `findById`. S'il est absent, last-write-wins (V1).
 *
 * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
 *    UPDATE inutile (PATCH idempotent).
 */
export const UpdateBusinessPartySchema = z
  .object({
    /**
     * Nouveau nom affiché. 1–250 chars après trim. Omis = pas d'UPDATE.
     */
    name: z
      .string()
      .trim()
      .min(BUSINESS_PARTY_NAME_MIN)
      .max(BUSINESS_PARTY_NAME_MAX)
      .optional(),
    /**
     * Nouveau statut client. Omis = pas d'UPDATE. La combinaison
     * finale doit rester ≥ 1 vrai entre `isCustomer` / `isSupplier`.
     */
    isCustomer: z.boolean().optional(),
    /**
     * Nouveau statut fournisseur. Omis = pas d'UPDATE. La combinaison
     * finale doit rester ≥ 1 vrai.
     */
    isSupplier: z.boolean().optional(),
    /**
     * Nouveau téléphone E.164. `null` retire la valeur. Omis = pas
     * d'UPDATE.
     */
    phone: z.string().trim().regex(PHONE_E164_REGEX).nullable().optional(),
    /**
     * Nouvel email (forcé en minuscules). `null` retire la valeur.
     * Omis = pas d'UPDATE.
     */
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.string().email())
      .nullable()
      .optional(),
    /**
     * Nouvelle ville. `null` retire la valeur. Omis = pas d'UPDATE.
     */
    city: z.string().trim().max(BUSINESS_PARTY_CITY_MAX).nullable().optional(),
    /**
     * Nouvelle adresse. `null` retire la valeur. Omis = pas d'UPDATE.
     */
    address: z
      .string()
      .trim()
      .max(BUSINESS_PARTY_ADDRESS_MAX)
      .nullable()
      .optional(),
    /**
     * Nouvelle URL logo (HTTPS). `null` retire la valeur. Omis = pas
     * d'UPDATE.
     */
    logoUrl: z.string().trim().regex(HTTPS_URL_REGEX).nullable().optional(),
    /**
     * Nouvel identifiant fiscal (UPPERCASE). `null` retire la valeur
     * (le schéma doit aussi être null — contrainte DB). Omis = pas
     * d'UPDATE.
     */
    taxIdentifier: z
      .string()
      .trim()
      .toUpperCase()
      .regex(TAX_IDENTIFIER_REGEX)
      .nullable()
      .optional(),
    /**
     * Nouveau schéma d'identifiant fiscal. `null` retire la valeur.
     * Omis = pas d'UPDATE.
     */
    taxIdentifierScheme: z
      .string()
      .trim()
      .max(SCHEME_CODE_MAX)
      .nullable()
      .optional(),
    /**
     * Nouveau code pays ISO 3166-1 alpha-2. `null` retire la valeur.
     * Omis = pas d'UPDATE.
     */
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).nullable().optional(),
    /**
     * Nouvelles notes. `null` retire la valeur. Omis = pas d'UPDATE.
     */
    notes: z
      .string()
      .trim()
      .max(BUSINESS_PARTY_NOTES_MAX)
      .nullable()
      .optional(),
    /**
     * Version attendue de la ligne (verrou optimiste). Si fourni et que
     * la version ne correspond plus → 409 Conflict. Si omis,
     * last-write-wins (V1).
     */
    rowVersion: z.coerce.number().int().min(1).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `PATCH /v1/accounting/business-parties/:id`.
 */
export type UpdateBusinessPartyDto = z.infer<typeof UpdateBusinessPartySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'un tiers — **complète** (tous champs métier, y
 * compris nullables pour la traçabilité).
 *
 * ⚠️ **`type: String` sur chaque champ `string | null`** — sans lui,
 *    `@nestjs/swagger` (via `emitDecoratorMetadata`) résout le type TS
 *    `string | null` en `Object`, ce qui produit `{ nullable: true }`
 *    sans `type` → `openapi-typescript` génère `Record<string, never>`
 *    → le frontend perd le type `string`. Tous les champs nullables de
 *    cette classe portent explicitement `type: String`.
 */
export class BusinessPartyResponse {
  /**
   * UUID du tiers.
   */
  @ApiProperty({
    description: 'UUID du tiers.',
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
   * Nom affiché du tiers (raison sociale, nom commercial ou nom du
   * contact). 1–250 chars.
   */
  @ApiProperty({
    description:
      'Nom affiché du tiers (raison sociale, nom commercial ou nom du contact).',
    minLength: BUSINESS_PARTY_NAME_MIN,
    maxLength: BUSINESS_PARTY_NAME_MAX,
    example: 'Atelier Nguemo Couture',
  })
  name!: string;

  /**
   * Vrai si le tiers peut être facturé (client). Un tiers peut être à
   * la fois client et fournisseur.
   */
  @ApiProperty({
    description:
      'Vrai si le tiers peut être facturé (client). Un tiers peut être ' +
      'à la fois client et fournisseur.',
    example: true,
  })
  isCustomer!: boolean;

  /**
   * Vrai si le tiers est un fournisseur.
   */
  @ApiProperty({
    description: 'Vrai si le tiers est un fournisseur.',
    example: false,
  })
  isSupplier!: boolean;

  /**
   * Téléphone au format E.164. `null` = non renseigné.
   */
  @ApiPropertyOptional({
    description: 'Téléphone au format E.164.',
    nullable: true,
    type: String,
    example: '+237612345678',
  })
  phone!: string | null;

  /**
   * Email (forcé en minuscules). `null` = non renseigné.
   */
  @ApiPropertyOptional({
    description: 'Email (forcé en minuscules).',
    format: 'email',
    nullable: true,
    type: String,
    example: 'contact@atelier-nguemo.cm',
  })
  email!: string | null;

  /**
   * Ville. `null` = non renseignée.
   */
  @ApiPropertyOptional({
    description: 'Ville.',
    nullable: true,
    type: String,
    example: 'Douala',
  })
  city!: string | null;

  /**
   * Adresse postale complète. `null` = non renseignée.
   */
  @ApiPropertyOptional({
    description: 'Adresse postale complète.',
    nullable: true,
    type: String,
    example: '12 rue de la Réunification, Bonapriso',
  })
  address!: string | null;

  /**
   * URL HTTPS du logo du tiers. `null` = pas de logo.
   */
  @ApiPropertyOptional({
    description: 'URL HTTPS du logo du tiers.',
    nullable: true,
    type: String,
  })
  logoUrl!: string | null;

  /**
   * Identifiant fiscal (NIU ou équivalent). UPPERCASE. Toujours
   * accompagné de `taxIdentifierScheme`.
   */
  @ApiPropertyOptional({
    description:
      'Identifiant fiscal (NIU ou équivalent). UPPERCASE. Toujours ' +
      'accompagné de `taxIdentifierScheme`.',
    nullable: true,
    type: String,
    pattern: '^[A-Z0-9]{5,30}$',
    example: 'P012345678912M',
  })
  taxIdentifier!: string | null;

  /**
   * Schéma d'identifiant fiscal (FK `identifier_schemes.code`).
   * Toujours accompagné de `taxIdentifier`.
   */
  @ApiPropertyOptional({
    description:
      'Schéma d’identifiant fiscal (FK `identifier_schemes.code`). ' +
      'Toujours accompagné de `taxIdentifier`.',
    nullable: true,
    type: String,
    example: 'cm_niu',
  })
  taxIdentifierScheme!: string | null;

  /**
   * Code pays ISO 3166-1 alpha-2. `null` = non renseigné.
   */
  @ApiPropertyOptional({
    description: 'Code pays ISO 3166-1 alpha-2.',
    nullable: true,
    type: String,
    example: 'CM',
  })
  countryCode!: string | null;

  /**
   * Notes libres sur le tiers. `null` = pas de notes.
   */
  @ApiPropertyOptional({
    description: 'Notes libres sur le tiers.',
    nullable: true,
    type: String,
  })
  notes!: string | null;

  /**
   * UUID du compte applicatif lié à ce tiers (portail client /
   * fournisseur). `null` pour un tiers saisi manuellement par un
   * admin (aucun compte associé). **Immuable** une fois posé.
   */
  @ApiPropertyOptional({
    description:
      'UUID du compte applicatif lié à ce tiers (portail client / ' +
      'fournisseur). `null` pour un tiers saisi manuellement par un ' +
      'admin (aucun compte associé). **Immuable** une fois posé.',
    format: 'uuid',
    nullable: true,
    type: String,
  })
  userId!: string | null;

  /**
   * Origine du rattachement du compte à ce tiers. `null` si
   * `userId = null`. Valeurs : `landing`, `marketplace`, `invitation`,
   * `manual`, `import`.
   */
  @ApiPropertyOptional({
    description:
      'Origine du rattachement du compte à ce tiers. `null` si ' +
      '`userId = null`. Valeurs : `landing`, `marketplace`, `invitation`, ' +
      '`manual`, `import`.',
    enum: SIGNUP_SOURCES,
    nullable: true,
    type: String,
    example: 'invitation',
  })
  signupSource!: SignupSource | null;

  /**
   * UUID du staff qui a émis l'invitation, si `signupSource =
   * 'invitation'`. `null` sinon.
   */
  @ApiPropertyOptional({
    description:
      'UUID du staff qui a émis l’invitation, si `signupSource = ' +
      'invitation`. `null` sinon.',
    format: 'uuid',
    nullable: true,
    type: String,
  })
  invitedBy!: string | null;

  /**
   * Date de liaison du compte à ce tiers (ISO 8601). `null` si
   * `userId = null`.
   */
  @ApiPropertyOptional({
    description:
      'Date de liaison du compte à ce tiers (datetime ISO). `null` si ' +
      '`userId = null`.',
    format: 'date-time',
    nullable: true,
    type: String,
  })
  signupAt!: string | null;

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
   * Date d'archivage (soft-delete). `null` tant que le tiers est actif.
   * Un tiers archivé reste lisible (factures historiques) mais est
   * exclu de `list` par défaut.
   */
  @ApiPropertyOptional({
    description:
      'Date d’archivage (soft-delete). `null` tant que le tiers est ' +
      'actif. Un tiers archivé reste lisible (factures historiques) ' +
      'mais est exclu de `list` par défaut.',
    format: 'date-time',
    nullable: true,
    type: String,
  })
  archivedAt!: string | null;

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
}

/**
 * Réponse paginée de `GET /v1/accounting/business-parties`.
 */
export class ListBusinessPartiesResponseDto {
  /**
   * Liste des tiers de la page courante.
   */
  @ApiProperty({
    description: 'Liste des tiers de la page courante.',
    type: [BusinessPartyResponse],
  })
  items!: BusinessPartyResponse[];

  /**
   * Curseur opaque base64url pour la page suivante. `null` si dernière
   * page. Encodage interne : `{c: ISO, i: uuid}` (clé composite
   * `createdAt` + `id`).
   */
  @ApiPropertyOptional({
    description:
      'Curseur opaque base64url pour la page suivante. `null` si ' +
      'dernière page. Encodage interne : `{c: ISO, i: uuid}` (clé ' +
      'composite `createdAt` + `id`).',
    nullable: true,
    type: String,
    example: 'eyJjIjoiMjAyNi0wMS0xNVQwODowMDowMFoiLCJpIjoiLi4uIn0',
  })
  nextCursor!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/accounting/business-parties`.
 *
 * Miroir de `CreateBusinessPartySchema` pour Swagger. Les décorateurs
 * class-validator servent UNIQUEMENT à la doc OpenAPI — la validation
 * runtime est faite par le schéma Zod via `ZodValidationPipe`.
 *
 * ⚠️ **`type: String` sur chaque champ `string | null`** — même raison
 *    que pour `BusinessPartyResponse` (voir ce JSDoc). Sans le fix,
 *    `openapi-typescript` génère `Record<string, never>` côté frontend.
 */
export class CreateBusinessPartyRequest {
  /**
   * Nom affiché du tiers. 1–250 chars après trim.
   */
  @ApiProperty({
    description: 'Nom affiché du tiers.',
    minLength: BUSINESS_PARTY_NAME_MIN,
    maxLength: BUSINESS_PARTY_NAME_MAX,
    example: 'Atelier Nguemo Couture',
  })
  @IsString()
  @MinLength(BUSINESS_PARTY_NAME_MIN)
  @MaxLength(BUSINESS_PARTY_NAME_MAX)
  name!: string;

  /**
   * Client facturable. Au moins un de `isCustomer` / `isSupplier` doit
   * être vrai (défaut `false`).
   */
  @ApiPropertyOptional({
    description:
      'Client facturable. Au moins un de `isCustomer` / `isSupplier` ' +
      'doit être vrai (défaut `false`).',
    default: false,
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isCustomer?: boolean;

  /**
   * Fournisseur. Au moins un de `isCustomer` / `isSupplier` doit être
   * vrai.
   */
  @ApiPropertyOptional({
    description:
      'Fournisseur. Au moins un de `isCustomer` / `isSupplier` doit ' +
      'être vrai.',
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isSupplier?: boolean;

  /**
   * Téléphone au format E.164. `null` = non renseigné.
   */
  @ApiPropertyOptional({
    description: 'Téléphone au format E.164.',
    pattern: '^\\+[1-9][0-9]{7,14}$',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(PHONE_E164_REGEX)
  phone?: string | null;

  /**
   * Email (forcé en minuscules). `null` = non renseigné.
   */
  @ApiPropertyOptional({
    description: 'Email (forcé en minuscules).',
    format: 'email',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  email?: string | null;

  /**
   * Ville. `null` = non renseignée.
   */
  @ApiPropertyOptional({
    description: 'Ville.',
    maxLength: BUSINESS_PARTY_CITY_MAX,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(BUSINESS_PARTY_CITY_MAX)
  city?: string | null;

  /**
   * Adresse postale complète. `null` = non renseignée.
   */
  @ApiPropertyOptional({
    description: 'Adresse postale complète.',
    maxLength: BUSINESS_PARTY_ADDRESS_MAX,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(BUSINESS_PARTY_ADDRESS_MAX)
  address?: string | null;

  /**
   * URL HTTPS du logo. `null` = pas de logo.
   */
  @ApiPropertyOptional({
    description: 'URL HTTPS du logo.',
    pattern: '^https://',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(HTTPS_URL_REGEX)
  logoUrl?: string | null;

  /**
   * Identifiant fiscal (NIU, RCCM…). UPPERCASE forcé. Doit être
   * accompagné de `taxIdentifierScheme`. `null` = pas d'identifiant.
   */
  @ApiPropertyOptional({
    description:
      'Identifiant fiscal (NIU, RCCM…). UPPERCASE forcé. Doit être ' +
      'accompagné de `taxIdentifierScheme`.',
    pattern: '^[A-Z0-9]{5,30}$',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(TAX_IDENTIFIER_REGEX)
  taxIdentifier?: string | null;

  /**
   * Schéma d'identifiant fiscal (FK `identifier_schemes.code`). Requis
   * si `taxIdentifier` est fourni. `null` = pas de schéma.
   */
  @ApiPropertyOptional({
    description:
      'Schéma d’identifiant fiscal (FK `identifier_schemes.code`). ' +
      'Requis si `taxIdentifier` est fourni.',
    maxLength: SCHEME_CODE_MAX,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(SCHEME_CODE_MAX)
  taxIdentifierScheme?: string | null;

  /**
   * Code pays ISO 3166-1 alpha-2. `null` = non renseigné.
   */
  @ApiPropertyOptional({
    description: 'Code pays ISO 3166-1 alpha-2.',
    pattern: '^[A-Z]{2}$',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string | null;

  /**
   * Notes libres. `null` = pas de notes.
   */
  @ApiPropertyOptional({
    description: 'Notes libres.',
    maxLength: BUSINESS_PARTY_NOTES_MAX,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(BUSINESS_PARTY_NOTES_MAX)
  notes?: string | null;
}

/**
 * Corps OpenAPI de `PATCH /v1/accounting/business-parties/:id`.
 *
 * Miroir de `UpdateBusinessPartySchema` pour Swagger. Les champs
 * `string | null` portent `type: String` (même raison que ci-dessus).
 */
export class UpdateBusinessPartyRequest {
  /**
   * Nouveau nom. 1–250 chars après trim. Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouveau nom.',
    minLength: BUSINESS_PARTY_NAME_MIN,
    maxLength: BUSINESS_PARTY_NAME_MAX,
  })
  @IsOptional()
  @IsString()
  @MinLength(BUSINESS_PARTY_NAME_MIN)
  @MaxLength(BUSINESS_PARTY_NAME_MAX)
  name?: string;

  /**
   * Nouveau statut client. Omis = pas d'UPDATE. La combinaison finale
   * doit rester ≥ 1 vrai entre `isCustomer` / `isSupplier`.
   */
  @ApiPropertyOptional({ description: 'Client facturable.' })
  @IsOptional()
  @IsBoolean()
  isCustomer?: boolean;

  /**
   * Nouveau statut fournisseur. Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({ description: 'Fournisseur.' })
  @IsOptional()
  @IsBoolean()
  isSupplier?: boolean;

  /**
   * Nouveau téléphone E.164. `null` retire la valeur. Omis = pas
   * d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouveau téléphone E.164. `null` pour retirer.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(PHONE_E164_REGEX)
  phone?: string | null;

  /**
   * Nouvel email (forcé en minuscules). `null` retire la valeur.
   * Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouvel email. `null` pour retirer.',
    format: 'email',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  email?: string | null;

  /**
   * Nouvelle ville. `null` retire la valeur. Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouvelle ville. `null` pour retirer.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(BUSINESS_PARTY_CITY_MAX)
  city?: string | null;

  /**
   * Nouvelle adresse. `null` retire la valeur. Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouvelle adresse. `null` pour retirer.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(BUSINESS_PARTY_ADDRESS_MAX)
  address?: string | null;

  /**
   * Nouvelle URL logo (HTTPS). `null` retire la valeur. Omis = pas
   * d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouvelle URL logo. `null` pour retirer.',
    pattern: '^https://',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(HTTPS_URL_REGEX)
  logoUrl?: string | null;

  /**
   * Nouvel identifiant fiscal. `null` retire la valeur (le schéma doit
   * aussi être null). Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description:
      'Nouvel identifiant fiscal. `null` pour retirer (le schéma doit ' +
      'aussi être null).',
    pattern: '^[A-Z0-9]{5,30}$',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(TAX_IDENTIFIER_REGEX)
  taxIdentifier?: string | null;

  /**
   * Nouveau schéma d'identifiant fiscal. `null` retire la valeur.
   * Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouveau schéma d’identifiant fiscal. `null` pour retirer.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(SCHEME_CODE_MAX)
  taxIdentifierScheme?: string | null;

  /**
   * Nouveau code pays ISO. `null` retire la valeur. Omis = pas
   * d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouveau code pays ISO. `null` pour retirer.',
    pattern: '^[A-Z]{2}$',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string | null;

  /**
   * Nouvelles notes. `null` retire la valeur. Omis = pas d'UPDATE.
   */
  @ApiPropertyOptional({
    description: 'Nouvelles notes. `null` pour retirer.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(BUSINESS_PARTY_NOTES_MAX)
  notes?: string | null;

  /**
   * Version attendue de la ligne (verrou optimiste). Si fourni et que
   * la version ne correspond plus → 409 Conflict. Si omis,
   * last-write-wins.
   */
  @ApiPropertyOptional({
    description:
      'Version attendue de la ligne (verrou optimiste). Si fourni et ' +
      'que la version ne correspond plus → 409 Conflict. Si omis, ' +
      'last-write-wins.',
    minimum: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  rowVersion?: number;
}

/**
 * Filtres OpenAPI de `GET /v1/accounting/business-parties`.
 *
 * Tous optionnels — un GET sans query retourne la première page
 * (limit=50, tri `created_at DESC, id DESC`).
 */
export class ListBusinessPartiesQueryDto {
  /**
   * Nombre maximum de résultats par page (1–200, défaut 50).
   */
  @ApiPropertyOptional({
    description: 'Nombre maximum de résultats par page (1–200).',
    minimum: 1,
    maximum: 200,
    default: 50,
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
  @MaxLength(500)
  cursor?: string;

  /**
   * Filtrer par rôle client.
   */
  @ApiPropertyOptional({
    description: 'Filtrer par rôle client.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isCustomer?: string;

  /**
   * Filtrer par rôle fournisseur.
   */
  @ApiPropertyOptional({
    description: 'Filtrer par rôle fournisseur.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isSupplier?: string;

  /**
   * Inclure les tiers archivés. Défaut `false` (seuls les tiers actifs
   * sont listés).
   */
  @ApiPropertyOptional({
    description:
      'Inclure les tiers archivés. Défaut `false` (seuls les tiers ' +
      'actifs sont listés).',
    enum: ['true', 'false'],
    default: 'false',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  includeArchived?: string;

  /**
   * Filtrer par présence d'un compte lié. `true` = uniquement les
   * tiers avec `userId`, `false` = uniquement les tiers sans compte.
   */
  @ApiPropertyOptional({
    description:
      'Filtrer par présence d’un compte lié. `true` = uniquement les ' +
      'tiers avec `userId`, `false` = uniquement les tiers sans compte.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  hasUser?: string;

  /**
   * Recherche ILIKE sur `name` (index trigram activé). 1–100 chars.
   */
  @ApiPropertyOptional({
    description:
      'Recherche ILIKE sur `name` (index trigram activé). 1–100 car.',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  /**
   * Code pays ISO 3166-1 alpha-2 (2 lettres majuscules).
   */
  @ApiPropertyOptional({
    description: 'Code pays ISO 3166-1 alpha-2.',
    pattern: '^[A-Z]{2}$',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string;
}
