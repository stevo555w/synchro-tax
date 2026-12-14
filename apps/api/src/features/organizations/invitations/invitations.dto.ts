/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes OpenAPI
 * (documentation Swagger) de la table `invitations`. Aligné sur la
 * migration 0024 :
 *   - `invitation_kind` (`'staff' | 'customer' | 'supplier'`) — désormais
 *     obligatoire, avec des sémantiques métier distinctes (voir ci-dessous).
 *   - `role_id` **nullable** : NOT NULL pour `staff`, NULL pour
 *     `customer` / `supplier` (contrainte DB `invitations_role_kind`).
 *
 * ⚠️ **Le type `InvitationKind`** exporté ici est LA référence partagée
 *    par tous les use-cases d'invitation (preview, accept, list,
 *    create). Toute évolution de l'enum SQL `invitation_kind` DOIT être
 *    répercutée ici **et** dans le seed associé. Ne JAMAIS dupliquer
 *    cette liste dans un autre fichier — importer depuis ici.
 *
 * ⚠️ **Les 3 kinds sont sémantiquement distincts** :
 *    - `staff` → crée un `organization_membership` + un `access_grant`
 *      sur le `role_id` fourni à la création. Donne accès au **backoffice**.
 *    - `customer` → crée une `business_party` avec `is_customer = true`.
 *      Donne accès au **portail client** (`/portal/<slug>`), aucun droit
 *      sur l'organisation.
 *    - `supplier` → crée une `business_party` avec `is_supplier = true`.
 *      Idem, aucun droit sur l'organisation.
 *
 * ⚠️ **Le jeton brut n'est JAMAIS exposé** sauf via la réponse
 *    `POST /v1/invitations` (`CreateInvitationResponse.token`) —
 *    dernière et unique occasion de le transmettre au destinataire.
 *    `tokenHash` (HMAC du jeton brut) est persisté en base mais
 *    **jamais** retourné par aucune API.
 *
 * ⚠️ **La création passe exclusivement par `InviteMemberUseCase`**
 *    (Vague 4). Ce fichier ne fait que décrire le contrat HTTP.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * À respecter :
 *   - Ne JAMAIS autoriser l'écriture directe de `id`, `organization_id`,
 *     `invited_by`, `token_hash`, `accepted_at`, `accepted_by`,
 *     `revoked_at` — ces colonnes sont posées par le service ou la base
 *     (trigger `invitations_scope` pour la validation métier).
 *   - `kind=staff` exige `roleId` non-null ; `kind=customer|supplier`
 *     exige `roleId` null (CHECK DB `invitations_role_kind`).
 *   - `inviteeEmail` OU `inviteePhone` requis (CHECK `invitations_target`).
 *   - `expiresInSeconds` : 1 h minimum, 30 jours maximum (contrainte
 *     métier — un jeton de 30 jours est déjà très permissif ; au-delà
 *     il faut ré-inviter explicitement).
 *   - `periodFrom ≤ periodTo` si les deux fournis (CHECK `invitations_period`).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace` (invitation_kind + role_id nullable)
 */

import {
  IsBoolean,
  IsEnum,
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
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Nature de l'invitation — aligné sur `invitations.invitation_kind`
 * (migration 0024).
 *
 * Voir la docstring en tête de fichier pour la sémantique métier de
 * chaque valeur (staff / customer / supplier). Le use-case
 * `AcceptInvitationUseCase` branche sur ce champ pour déterminer ce
 * qu'il crée à l'acceptation (membership vs business_party).
 */
export const INVITATION_KINDS = ['staff', 'customer', 'supplier'] as const;
export type InvitationKind = (typeof INVITATION_KINDS)[number];

/**
 * Statut calculé d'une invitation (**jamais stocké** en base — dérivé
 * du triplet `(accepted_at, revoked_at, expires_at)`).
 *
 * - `pending` : jeton valide, ni accepté ni révoqué ni expiré.
 * - `accepted` : `accepted_at` non null (idempotent — la 1ère
 *   acceptation gagne, consommée atomiquement via
 *   `InvitationsRepository.markAccepted` avec `WHERE accepted_at IS NULL`).
 * - `revoked` : `revoked_at` non null (révocation admin ou cascade).
 * - `expired` : `expires_at <= now()` ET ni accepté ni révoqué.
 */
export const INVITATION_STATUSES = [
  'pending',
  'accepted',
  'revoked',
  'expired',
] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** Regex email minimaliste — alignée sur `users_email_check`. */
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Regex téléphone E.164 — alignée sur `users_phone_e164_check`. */
const PHONE_E164_REGEX = /^\+[1-9][0-9]{7,14}$/;

/** TTL minimum d'un jeton d'invitation : 1 heure. */
const MIN_TTL_SECONDS = 3600;

/** TTL maximum : 30 jours. Au-delà, ré-inviter explicitement. */
const MAX_TTL_SECONDS = 30 * 24 * 3600;

/** TTL par défaut : 7 jours. Compromis UX / sécurité. */
const DEFAULT_TTL_SECONDS = 7 * 24 * 3600;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — SOURCE DE VÉRITÉ RUNTIME
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/organizations/:organizationId/invitations`.
 *
 * Crée une invitation. Le service (`InviteMemberUseCase`) orchestre :
 *   1. Validation cross-org (`organizationId ∈ ctx.organizationIds`).
 *   2. Si `kind='staff'` → validation `roleId` ∈ {rôle système, rôle
 *      custom de cette org}. Rôle `platform` interdit.
 *   3. Anti-doublon : refus si une invitation en attente existe déjà
 *      pour le même contact dans la même org (409).
 *   4. Génération jeton opaque (32 octets) + HMAC-SHA256.
 *   5. INSERT `invitations` (seul le hash est persisté).
 *   6. Retour du jeton **en clair, une seule fois**.
 *
 * **Règles de cohérence (refine)** :
 *   - `inviteeEmail` OU `inviteePhone` — au moins un (CHECK DB).
 *   - `kind='staff'` ⟺ `roleId` non-null (CHECK `invitations_role_kind`).
 *   - `periodFrom ≤ periodTo` si les deux fournis (CHECK `invitations_period`).
 *
 * ⚠️ `tokenHash` n'est PAS exposé — calculé par le use-case
 *    (HMAC SHA-256 du jeton brut), jamais retourné au client.
 */
export const CreateInvitationsSchema = z
  .object({
    invitationKind: z.enum(INVITATION_KINDS).default('staff'),
    inviteeEmail: z
      .string()
      .trim()
      .toLowerCase()
      .regex(EMAIL_REGEX, 'Format email invalide')
      .optional(),
    inviteePhone: z
      .string()
      .trim()
      .regex(PHONE_E164_REGEX, 'Format E.164 requis (ex. +237655000000)')
      .optional(),
    roleId: z.uuid().nullable().optional(),
    periodFrom: z.iso.date().nullable().optional(),
    periodTo: z.iso.date().nullable().optional(),
    expiresInSeconds: z
      .number()
      .int()
      .min(MIN_TTL_SECONDS)
      .max(MAX_TTL_SECONDS)
      .default(DEFAULT_TTL_SECONDS),
  })
  .strict()
  .refine((d) => Boolean(d.inviteeEmail) || Boolean(d.inviteePhone), {
    message: 'Au moins un email ou un téléphone est requis',
    path: ['inviteeEmail'],
  })
  .refine((d) => (d.invitationKind === 'staff') === Boolean(d.roleId), {
    message:
      '`roleId` est requis pour `staff`, interdit pour `customer`/`supplier`',
    path: ['roleId'],
  })
  .refine((d) => !(d.periodFrom && d.periodTo) || d.periodFrom <= d.periodTo, {
    message: '`periodFrom` doit être ≤ `periodTo`',
    path: ['periodTo'],
  });

export type CreateInvitationsDto = z.infer<typeof CreateInvitationsSchema>;

/**
 * Corps de `PATCH /v1/organizations/:organizationId/invitations/:id`.
 *
 * Mise à jour partielle — **uniquement** la période et le TTL. Le
 * `kind`, les contacts, le rôle et le jeton sont **immuables** après
 * création. Pour changer de nature, révoquer l'invitation et en créer
 * une nouvelle.
 *
 * ⚠️ Refus 409 si l'invitation est déjà acceptée / révoquée / expirée
 *    (une invitation consommée ne peut plus être modifiée).
 */
export const UpdateInvitationsSchema = z
  .object({
    periodFrom: z.iso.date().nullable().optional(),
    periodTo: z.iso.date().nullable().optional(),
    expiresInSeconds: z
      .number()
      .int()
      .min(MIN_TTL_SECONDS)
      .max(MAX_TTL_SECONDS)
      .optional(),
  })
  .strict();

export type UpdateInvitationsDto = z.infer<typeof UpdateInvitationsSchema>;

/**
 * Filtre de `GET /v1/organizations/:organizationId/invitations`.
 *
 * Tri : `created_at DESC, id DESC` (les invitations les plus récentes
 * en tête). Filtrable par `kind` et `status` (statut calculé).
 */
export const ListInvitationsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.uuid().optional(),
    kind: z.enum(INVITATION_KINDS).optional(),
    status: z.enum(INVITATION_STATUSES).optional(),
  })
  .strict();

export type ListInvitationsQuery = z.infer<typeof ListInvitationsQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Vue admin d'une invitation (`GET /v1/organizations/:organizationId/invitations`).
 *
 * ⚠️ **Ne contient JAMAIS `tokenHash`** — le hash HMAC du jeton n'est
 *    jamais exposé par l'API. Seul le jeton brut est retourné une fois
 *    au moment de la création (`CreateInvitationResponse.token`).
 *
 * `roleCode` est joint depuis `roles.code` pour éviter un N+1 côté
 * frontend. `null` pour les invitations customer/supplier.
 */
export class InvitationResponse {
  @ApiProperty({
    description: "UUID de l'invitation.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description: "UUID de l'organisation émettrice.",
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description:
      "Nature de l'invitation. Détermine ce qui est créé à l'acceptation : " +
      '`staff` → membership + grant, `customer`/`supplier` → business_party.',
    enum: INVITATION_KINDS,
    example: 'staff',
  })
  invitationKind!: InvitationKind;

  /**
   * Email invité (normalisé minuscules). `null` si invitation par téléphone.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Email invité (normalisé minuscules). `null` si invitation par téléphone.',
    nullable: true,
    format: 'email',
    example: 'amina@example.cm',
  })
  inviteeEmail!: string | null;

  /**
   * Téléphone invité (E.164). `null` si invitation par email.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Téléphone invité (E.164). `null` si invitation par email.',
    nullable: true,
    example: '+237655000000',
  })
  inviteePhone!: string | null;

  /**
   * UUID du rôle cible (FK `roles.id`). Non null ssi `invitationKind = staff`.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du rôle cible (FK `roles.id`). Non null ssi `invitationKind = staff`.',
    format: 'uuid',
    nullable: true,
  })
  roleId!: string | null;

  /**
   * Code du rôle (joint depuis `roles.code`). `null` pour customer/supplier.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Code du rôle (joint depuis `roles.code`). `null` pour customer/supplier.',
    nullable: true,
    example: 'accountant',
  })
  roleCode!: string | null;

  /**
   * Début de la période comptable accessible (uniquement pour les invitations staff). `null` = pas de
   * limite.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Début de la période comptable accessible (uniquement pour les ' +
      'invitations staff). `null` = pas de limite.',
    format: 'date',
    nullable: true,
    example: '2026-01-01',
  })
  periodFrom!: string | null;

  /**
   * Fin de la période comptable accessible. `null` = pas de limite.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Fin de la période comptable accessible. `null` = pas de limite.',
    format: 'date',
    nullable: true,
    example: '2026-12-31',
  })
  periodTo!: string | null;

  @ApiProperty({
    description: "UUID de l'utilisateur qui a créé l'invitation.",
    format: 'uuid',
  })
  invitedBy!: string;

  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-06-01T10:00:00.000Z',
  })
  createdAt!: string;

  @ApiProperty({
    description:
      "Date d'expiration du jeton. Après cette date, `status = expired` " +
      'et le jeton ne peut plus être accepté.',
    format: 'date-time',
    example: '2026-06-08T10:00:00.000Z',
  })
  expiresAt!: string;

  /**
   * Date d'acceptation (non null ssi invitation consommée).
   */
  @ApiPropertyOptional({
    type: String,
    description: "Date d'acceptation (non null ssi invitation consommée).",
    format: 'date-time',
    nullable: true,
  })
  acceptedAt!: string | null;

  /**
   * UUID de l'utilisateur qui a accepté (non null ssi acceptée).
   */
  @ApiPropertyOptional({
    type: String,
    description: "UUID de l'utilisateur qui a accepté (non null ssi acceptée).",
    format: 'uuid',
    nullable: true,
  })
  acceptedBy!: string | null;

  /**
   * Date de révocation (non null ssi révoquée).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Date de révocation (non null ssi révoquée).',
    format: 'date-time',
    nullable: true,
  })
  revokedAt!: string | null;
}

/**
 * Réponse de `POST /v1/organizations/:organizationId/invitations`.
 *
 * ⚠️ **`token` est retourné EN CLAIR, UNE SEULE FOIS.** Aucune API ne
 *    permet de le récupérer après ce retour. Le client (frontend) doit
 *    immédiatement :
 *      - soit envoyer le lien au destinataire via le canal approprié,
 *      - soit l'afficher pour un copier-coller manuel.
 *
 * Le lien complet est `previewUrl` — prêt à envoyer par SMS/email.
 */
export class CreateInvitationResponse {
  @ApiProperty({
    description: "UUID de l'invitation créée.",
    format: 'uuid',
  })
  invitationId!: string;

  @ApiProperty({
    description: "UUID de l'organisation émettrice.",
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description: "Nature de l'invitation.",
    enum: INVITATION_KINDS,
  })
  kind!: InvitationKind;

  /**
   * Email destinataire (`null` si invitation par téléphone).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Email destinataire (`null` si invitation par téléphone).',
    nullable: true,
    format: 'email',
  })
  inviteeEmail!: string | null;

  /**
   * Téléphone destinataire (`null` si invitation par email).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Téléphone destinataire (`null` si invitation par email).',
    nullable: true,
  })
  inviteePhone!: string | null;

  @ApiProperty({
    description: "Date d'expiration du jeton.",
    format: 'date-time',
  })
  expiresAt!: string;

  @ApiProperty({
    description:
      '⚠️ **Jeton brut — à usage unique côté client.** Transporté dans ' +
      "le lien d'invitation ; ne doit JAMAIS être loggué ni stocké en " +
      'clair après transmission au destinataire.',
    example: 'guc_aZ9xK2pL_7mNqR3sT8vW',
  })
  token!: string;

  @ApiProperty({
    description:
      'URL de prévisualisation complète — prête à envoyer au destinataire. ' +
      'Contient le jeton brut en path (`/invitations/<token>`).',
    format: 'uri',
    example: 'https://guc.cm/fr/invitations/guc_aZ9xK2pL_7mNqR3sT8vW',
  })
  previewUrl!: string;
}

/**
 * Réponse de `GET /v1/invitations/:token/preview` — endpoint **public**
 * (avant authentification).
 *
 * Expose uniquement les métadonnées nécessaires au frontend pour
 * afficher la page d'accueil de l'invitation :
 *   - quelle organisation a émis l'invitation (nom + logo)
 *   - quelle est la nature (`kind` + `roleCode` pour les staff)
 *   - à qui elle est destinée (email/phone partiels, jamais en clair
 *     total — voir note RGPD)
 *   - quand elle expire
 *
 * ⚠️ **Ne contient AUCUN identifiant sensible** : pas de `tokenHash`,
 *    pas de `roleId` brut (seulement `roleCode`), pas d'`invitedBy`.
 *
 * ⚠️ **`inviteeEmail` / `inviteePhone`** sont affichés tels quels au
 *    destinataire — c'est SA donnée, le RGPD l'autorise. Ne pas les
 *    masquer ici (le frontend peut le faire s'il le souhaite pour
 *    l'affichage public, mais l'API ne présume pas).
 */
export class PreviewInvitationResponseDto {
  @ApiProperty({
    description: "UUID de l'organisation émettrice.",
    format: 'uuid',
  })
  organizationId!: string;

  /**
   * Slug URL-safe de l'organisation (utilisable pour construire un lien vers son portail). `null` si
   * l'org n'a jamais été publiée.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Slug URL-safe de l'organisation (utilisable pour construire un " +
      "lien vers son portail). `null` si l'org n'a jamais été publiée.",
    nullable: true,
    example: 'acme-cm',
  })
  organizationSlug!: string | null;

  @ApiProperty({
    description:
      "Nom d'affichage de l'organisation (`tradeName` ou `legalName`).",
    example: 'Acme SARL',
  })
  organizationName!: string;

  /**
   * URL HTTPS du logo de l'organisation.
   */
  @ApiPropertyOptional({
    type: String,
    description: "URL HTTPS du logo de l'organisation.",
    nullable: true,
    format: 'uri',
  })
  organizationLogoUrl!: string | null;

  @ApiProperty({
    description:
      "Nature de l'invitation. Détermine l'écran affiché au destinataire " +
      '(« Vous êtes invité comme comptable » / « comme client » / etc.).',
    enum: INVITATION_KINDS,
    example: 'staff',
  })
  kind!: InvitationKind;

  /**
   * Code du rôle (uniquement pour `kind = staff`). `null` sinon.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Code du rôle (uniquement pour `kind = staff`). `null` sinon.',
    nullable: true,
    example: 'accountant',
  })
  roleCode!: string | null;

  /**
   * Email destinataire (`null` si invitation par téléphone).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Email destinataire (`null` si invitation par téléphone).',
    nullable: true,
    format: 'email',
    example: 'amina@example.cm',
  })
  inviteeEmail!: string | null;

  /**
   * Téléphone destinataire (`null` si invitation par email).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Téléphone destinataire (`null` si invitation par email).',
    nullable: true,
    example: '+237655000000',
  })
  inviteePhone!: string | null;

  @ApiProperty({
    description: "Date d'expiration du jeton.",
    format: 'date-time',
  })
  expiresAt!: string;
}

/**
 * Réponse de `POST /v1/invitations/:token/accept` — endpoint authentifié
 * (SessionGuard requis).
 *
 * Le use-case (`AcceptInvitationUseCase`) branche sur `kind` :
 *   - `staff` → crée `organization_membership` + `access_grant` sur le
 *     `role_id` fourni à la création. `resourceId = membership.id`.
 *   - `customer`/`supplier` → crée `business_party` (`is_customer` /
 *     `is_supplier` selon le kind). `resourceId = business_party.id`.
 *
 * ⚠️ **Consommation atomique** : `InvitationsRepository.markAccepted`
 *    utilise `WHERE accepted_at IS NULL` → un double-clic produit un
 *    seul succès, la 2ᵉ requête renvoie 409 (`invitations.already_accepted`).
 */
export class AcceptInvitationResponseDto {
  @ApiProperty({
    description: "UUID de l'organisation.",
    format: 'uuid',
  })
  organizationId!: string;

  /**
   * Slug de l'organisation (utile pour rediriger vers `/portal/<slug>` après acceptation côté
   * customer/supplier).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Slug de l'organisation (utile pour rediriger vers `/portal/<slug>` " +
      'après acceptation côté customer/supplier).',
    nullable: true,
    example: 'acme-cm',
  })
  organizationSlug!: string | null;

  @ApiProperty({
    description: "Nature de l'invitation acceptée.",
    enum: INVITATION_KINDS,
  })
  kind!: InvitationKind;

  @ApiProperty({
    description:
      "UUID de la ressource créée par l'acceptation. Pointe vers " +
      '`organization_memberships.id` (kind=staff) ou ' +
      '`business_parties.id` (kind=customer|supplier).',
    format: 'uuid',
  })
  resourceId!: string;
}

/**
 * Réponse paginée de `GET /v1/organizations/:organizationId/invitations`.
 */
export class ListInvitationsResponseDto {
  @ApiProperty({
    description: 'Liste des invitations de la page courante.',
    type: [InvitationResponse],
  })
  items!: InvitationResponse[];

  /**
   * Curseur opaque pour la page suivante, ou `null`.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Curseur opaque pour la page suivante, ou `null`.',
    nullable: true,
    format: 'uuid',
  })
  nextCursor!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
//    `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les
//    classes n'existent que pour `@ApiBody({ type: … })` et la
//    génération OpenAPI.

/**
 * Corps OpenAPI de `POST /v1/organizations/:organizationId/invitations`.
 *
 * Miroir de `CreateInvitationsSchema`.
 */
export class CreateInvitationRequest {
  @ApiPropertyOptional({
    description:
      "Nature de l'invitation. Défaut : `staff`. Détermine ce qui sera " +
      "créé à l'acceptation (membership + grant vs business_party).",
    enum: INVITATION_KINDS,
    default: 'staff',
    example: 'staff',
  })
  @IsOptional()
  @IsEnum(INVITATION_KINDS)
  invitationKind?: InvitationKind;

  @ApiPropertyOptional({
    description:
      'Email destinataire (normalisé en minuscules). Requis si ' +
      '`inviteePhone` absent. Une invitation en attente pour le même ' +
      'contact dans la même org renvoie 409.',
    format: 'email',
    maxLength: 320,
    example: 'amina@example.cm',
  })
  @IsOptional()
  @IsString()
  @Matches(EMAIL_REGEX)
  inviteeEmail?: string;

  @ApiPropertyOptional({
    description:
      'Téléphone destinataire (E.164). Requis si `inviteeEmail` absent.',
    pattern: PHONE_E164_REGEX.source,
    example: '+237655000000',
  })
  @IsOptional()
  @IsString()
  @Matches(PHONE_E164_REGEX)
  inviteePhone?: string;

  /**
   * UUID du rôle cible. **Requis pour `invitationKind = staff`, interdit pour customer/supplier.** Doit
   * référencer un rôle scope=organization de cette org OU un rôle système (rôle plateforme interdit →
   * 400).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'UUID du rôle cible. **Requis pour `invitationKind = staff`, ' +
      'interdit pour customer/supplier.** Doit référencer un rôle ' +
      'scope=organization de cette org OU un rôle système (rôle ' +
      'plateforme interdit → 400).',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  roleId?: string | null;

  /**
   * Début de la période comptable accessible (uniquement pour `invitationKind = staff`). `null` = pas de
   * limite.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Début de la période comptable accessible (uniquement pour ' +
      '`invitationKind = staff`). `null` = pas de limite.',
    format: 'date',
    nullable: true,
    example: '2026-01-01',
  })
  @IsOptional()
  @IsString()
  periodFrom?: string | null;

  /**
   * Fin de la période comptable accessible. `null` = pas de limite. Doit être ≥ `periodFrom` si les deux
   * fournis.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Fin de la période comptable accessible. `null` = pas de limite. ' +
      'Doit être ≥ `periodFrom` si les deux fournis.',
    format: 'date',
    nullable: true,
    example: '2026-12-31',
  })
  @IsOptional()
  @IsString()
  periodTo?: string | null;

  @ApiPropertyOptional({
    description:
      'Durée de validité du jeton en secondes. Min 1 h (`3600`), max ' +
      '30 jours (`2592000`). Défaut : 7 jours (`604800`).',
    minimum: MIN_TTL_SECONDS,
    maximum: MAX_TTL_SECONDS,
    default: DEFAULT_TTL_SECONDS,
    example: DEFAULT_TTL_SECONDS,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_TTL_SECONDS)
  @Max(MAX_TTL_SECONDS)
  expiresInSeconds?: number;
}

/**
 * Corps OpenAPI de `PATCH /v1/organizations/:organizationId/invitations/:id`.
 *
 * Miroir de `UpdateInvitationsSchema`. Seules la période et le TTL sont
 * modifiables — le reste est immuable.
 */
export class UpdateInvitationRequest {
  /**
   * Nouveau début de période comptable. `null` pour effacer la limite.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Nouveau début de période comptable. `null` pour effacer la limite.',
    format: 'date',
    nullable: true,
    example: '2026-01-01',
  })
  @IsOptional()
  @IsString()
  periodFrom?: string | null;

  /**
   * Nouvelle fin de période comptable. `null` pour effacer la limite.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Nouvelle fin de période comptable. `null` pour effacer la limite.',
    format: 'date',
    nullable: true,
    example: '2026-12-31',
  })
  @IsOptional()
  @IsString()
  periodTo?: string | null;

  @ApiPropertyOptional({
    description:
      'Nouveau TTL en secondes (relatif à `now()`, PAS à la date de ' +
      'création). Min 1 h, max 30 jours.',
    minimum: MIN_TTL_SECONDS,
    maximum: MAX_TTL_SECONDS,
    example: DEFAULT_TTL_SECONDS,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_TTL_SECONDS)
  @Max(MAX_TTL_SECONDS)
  expiresInSeconds?: number;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations/:organizationId/invitations`.
 */
export class ListInvitationsQueryDto {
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

  @ApiPropertyOptional({
    description: 'Curseur opaque pour la page suivante.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({
    description: "Filtrer par nature d'invitation.",
    enum: INVITATION_KINDS,
    example: 'staff',
  })
  @IsOptional()
  @IsEnum(INVITATION_KINDS)
  kind?: InvitationKind;

  @ApiPropertyOptional({
    description:
      'Filtrer par statut calculé. `pending` = encore utilisable, ' +
      '`accepted`/`revoked`/`expired` = terminée.',
    enum: INVITATION_STATUSES,
    example: 'pending',
  })
  @IsOptional()
  @IsEnum(INVITATION_STATUSES)
  status?: InvitationStatus;
}
