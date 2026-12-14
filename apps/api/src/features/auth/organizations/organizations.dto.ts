/**
 * Rôle : DTOs de la vue « mes organisations ». Agrège les DEUX natures
 * d'appartenance d'un compte dans une seule liste :
 *
 *   - `staff` → backoffice `/o/:orgId/*` — dérivé de
 *     `organization_memberships.status = 'active'`.
 *   - `customer` / `supplier` → portail `/portal/:slug/*` — dérivé de
 *     `business_parties.user_id` non null + `archived_at IS NULL`.
 *
 * ⚠️ **Un compte peut apparaître DEUX FOIS pour la même organisation**
 *    (membre staff **ET** client). C'est intentionnel : les deux lignes
 *    portent des `kind` différents et ouvrent des interfaces
 *    différentes. Le frontend doit router selon `kind` :
 *      - `staff`    → `/o/<orgId>/dashboard` (backoffice)
 *      · `customer` → `/portal/<slug>` (portail client)
 *      · `supplier` → `/portal/<slug>` (portail fournisseur)
 *    Si le frontend veut dédupliquer visuellement, il peut grouper par
 *    `id` et prendre `kind='staff'` en priorité.
 *
 * ⚠️ **Endpoint self-service (`GET /v1/me/organizations`)** — pas de
 *    `:organizationId` dans le path, donc pas de contexte org-scoped.
 *    Le `PermissionsGuard` skippe (membershipId = null).
 *    `ctx.organizationIds` est rempli par le service à partir de
 *    `repo.listUserOrgIds(ctx, userId)` AVANT la lecture, pour que la
 *    RLS laisse passer le JOIN sur `organizations`.
 *
 * ⚠️ **Ne JAMAIS exposer** : `createdBy`, `rowVersion`, les motifs de
 *    clôture ou les identifiants fiscaux bruts. Les détails et compteurs
 *    de backoffice ne sont présents que sur les entrées `staff`.
 *
 * Dépend de :
 *   - `zod` (validation runtime — pour l'enum `kind` réutilisable)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (memberships)
 *   - `0024_organization_marketplace` (business_parties.user_id + slug +
 *     logo_url + cover_url)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import {
  ORGANIZATION_KINDS,
  VERIFICATION_STATUSES,
} from '../../organizations/organizations.dto';

import type {
  OrganizationKind,
  VerificationStatus,
} from '../../organizations/organizations.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Nature d'appartenance à une organisation, du point de vue
 * **self-service** (vue « mes organisations »).
 *
 * - `staff` : le compte a un `organization_membership.status = 'active'`.
 *   Accès backoffice via `access_grants` (rôle + permissions effectives
 *   calculées par `v_user_effective_permissions`).
 * - `customer` : le compte est lié à une `business_party` avec
 *   `is_customer = true`, dans une organisation dont il n'est **pas**
 *   membre staff. Accès portail uniquement (voir ses factures, ses
 *   paiements — jamais le backoffice).
 * - `supplier` : idem avec `is_supplier = true`.
 *
 * ⚠️ Un même user peut apparaître en `staff` pour l'org A et en
 *    `customer` pour l'org B — deux entrées distinctes dans la liste.
 */
export const MY_ORGANIZATION_KINDS = ['staff', 'customer', 'supplier'] as const;
export type MyOrganizationKind = (typeof MY_ORGANIZATION_KINDS)[number];

/**
 * Schéma Zod de `MyOrganizationKind` — pour réutilisation par les
 * filtres futurs (ex. `?kind=staff`) et la cohérence avec les autres
 * enums de la feature. Aujourd'hui inutilisé en runtime (l'endpoint
 * n'accepte aucun filtre), mais exporté pour éviter la duplication
 * quand un filtre sera ajouté.
 */
export const MyOrganizationKindSchema = z.enum(MY_ORGANIZATION_KINDS);

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Synthèse serveur des éléments de profil nécessaires au dossier
 * de vérification.
 */
export class MyOrganizationVerificationProgressDto {
  @ApiProperty({ minimum: 0, maximum: 100, example: 60 })
  percentage!: number;

  @ApiProperty({ minimum: 0, example: 3 })
  completedCount!: number;

  @ApiProperty({ minimum: 1, example: 5 })
  totalCount!: number;

  @ApiProperty({
    type: [String],
    description:
      'Codes des éléments manquants : `sector`, `location`, `address`, `contact`, `logo`.',
    example: ['address', 'contact'],
  })
  missingFields!: string[];
}

/**
 * Détails de profil de l'organisation.
 *
 * Cette propriété est `null` lorsque l'entrée ne dispose pas de
 * `organization.read` ou lorsque `kind` vaut `customer`/`supplier`.
 * Elle exclut les identifiants fiscaux, les motifs de clôture et les
 * champs d'audit internes.
 */
export class MyOrganizationDetailsDto {
  /**
   * Nature juridique de l'organisation, immuable après sa création.
   * Valeurs possibles : `individual` (personne physique) ou
   * `legal_entity` (personne morale).
   */
  @ApiProperty({
    description:
      'Nature juridique immuable : `individual` (personne physique) ou `legal_entity` (personne morale).',
    enum: ORGANIZATION_KINDS,
    example: 'legal_entity',
  })
  organizationKind!: OrganizationKind;

  /**
   * Raison sociale enregistrée de l'organisation. Peut différer du nom
   * affiché lorsque `tradeName` est renseigné.
   */
  @ApiProperty({
    description: "Raison sociale légale de l'organisation.",
    example: 'Acme SARL',
  })
  legalName!: string;

  /**
   * Nom commercial facultatif. `null` lorsqu'aucun nom commercial
   * n'est défini; `displayName` le privilégie à `legalName`.
   */
  @ApiProperty({
    description:
      "Nom commercial facultatif; `null` s'il n'est pas renseigné. Il est prioritaire sur `legalName` pour `displayName`.",
    type: String,
    nullable: true,
    example: 'Acme Distribution',
  })
  tradeName!: string | null;

  /**
   * Secteur d'activité déclaré. `null` si non renseigné.
   */
  @ApiProperty({
    description:
      "Secteur d'activité déclaré, ou `null` s'il n'est pas renseigné.",
    type: String,
    nullable: true,
    example: 'Agroalimentaire',
  })
  sector!: string | null;

  /**
   * Région ou province de l'organisation. `null` si non renseignée.
   */
  @ApiProperty({
    description: 'Région ou province, ou `null` si elle n’est pas renseignée.',
    type: String,
    nullable: true,
    example: 'Centre',
  })
  region!: string | null;

  /**
   * Ville de l'organisation. `null` si elle n'est pas renseignée.
   */
  @ApiProperty({
    description: 'Ville, ou `null` si elle n’est pas renseignée.',
    type: String,
    nullable: true,
    example: 'Yaoundé',
  })
  city!: string | null;

  /**
   * Adresse postale de l'organisation. `null` si elle n'est pas renseignée.
   */
  @ApiProperty({
    description: 'Adresse postale, ou `null` si elle n’est pas renseignée.',
    type: String,
    nullable: true,
  })
  address!: string | null;

  /**
   * Devise de base ISO 4217 (par exemple `XAF`). Immuable après création;
   * les montants comptables de l'organisation sont exprimés dans cette devise.
   */
  @ApiProperty({
    description:
      'Code devise ISO 4217 de base, immuable après création (ex. `XAF`).',
    example: 'XAF',
  })
  baseCurrency!: string;

  /**
   * État du processus de vérification : `to_complete`, `in_verification`,
   * `verified`, `to_correct` ou `suspended`.
   */
  @ApiProperty({
    description:
      'Statut faisant foi pour la vérification officielle : `to_complete`, `in_verification`, `verified`, `to_correct` ou `suspended`. `verificationProgress` décrit uniquement la complétude des champs du profil.',
    enum: VERIFICATION_STATUSES,
    example: 'verified',
  })
  verificationStatus!: VerificationStatus;

  /**
   * Progression calculée du dossier de profil nécessaire à la vérification.
   * Les champs manquants sont des codes destinés à être traduits par le client.
   */
  @ApiProperty({
    description:
      'Complétude des champs du profil calculée côté serveur. Un profil à 100 % ne signifie pas que l’organisation est vérifiée : le statut officiel est `verificationStatus`. Les codes `missingFields` sont destinés à être traduits par le client.',
    type: MyOrganizationVerificationProgressDto,
    example: {
      percentage: 60,
      completedCount: 3,
      totalCount: 5,
      missingFields: ['address', 'contact'],
    },
  })
  verificationProgress!: MyOrganizationVerificationProgressDto;

  /**
   * Date de validation de l'organisation en UTC au format ISO 8601.
   * `null` tant que le statut n'est pas `verified`.
   */
  @ApiProperty({
    description:
      'Date de validation en UTC (ISO 8601); `null` tant que le statut n’est pas `verified`.',
    type: String,
    format: 'date-time',
    nullable: true,
  })
  verifiedAt!: string | null;

  /**
   * Indique si une déclaration doit être approuvée par une autre personne
   * que son préparateur (principe des quatre yeux).
   */
  @ApiProperty({
    description:
      'Si `true`, une déclaration doit être approuvée par une personne différente de son préparateur.',
    example: false,
  })
  requireDeclarationReview!: boolean;

  /**
   * Mois de début de l'exercice fiscal, de 1 (janvier) à 12 (décembre).
   */
  @ApiProperty({
    description:
      "Mois de début de l'exercice fiscal, de 1 (janvier) à 12 (décembre).",
    minimum: 1,
    maximum: 12,
    example: 1,
  })
  fiscalYearStartMonth!: number;

  /**
   * Courriel de contact public de l'organisation. `null` s'il n'est pas
   * renseigné; distinct du courriel privé de l'utilisateur connecté.
   */
  @ApiProperty({
    description:
      "Courriel de contact de l'organisation; `null` s'il n'est pas renseigné. Ce n'est pas le courriel du compte connecté.",
    type: String,
    format: 'email',
    nullable: true,
  })
  contactEmail!: string | null;

  /**
   * Téléphone de contact de l'organisation au format E.164
   * (par exemple `+237655000000`), ou `null` s'il n'est pas renseigné.
   */
  @ApiProperty({
    description:
      "Téléphone de contact au format E.164 (ex. `+237655000000`), ou `null` s'il n'est pas renseigné.",
    type: String,
    nullable: true,
  })
  contactPhone!: string | null;

  /**
   * URL HTTPS du site web de l'organisation, ou `null` si non renseignée.
   */
  @ApiProperty({
    description:
      'URL HTTPS du site web, ou `null` si elle n’est pas renseignée.',
    type: String,
    format: 'uri',
    nullable: true,
  })
  websiteUrl!: string | null;

  /**
   * Présentation courte de l'organisation (200 caractères maximum),
   * ou `null` si elle n'est pas renseignée.
   */
  @ApiProperty({
    description:
      "Présentation courte (200 caractères maximum), ou `null` si elle n'est pas renseignée.",
    type: String,
    nullable: true,
  })
  shortDescription!: string | null;

  /**
   * Présentation détaillée de l'organisation, ou `null` si elle n'est
   * pas renseignée.
   */
  @ApiProperty({
    description:
      "Présentation détaillée, ou `null` si elle n'est pas renseignée.",
    type: String,
    nullable: true,
  })
  longDescription!: string | null;

  /**
   * Indique si la fiche est publiée et visible sur la marketplace.
   * La publication n'implique pas que les données privées de l'organisation
   * soient publiques.
   */
  @ApiProperty({
    description:
      'Indique si la fiche est publiée sur la marketplace; cela ne rend pas publiques les autres données privées.',
    example: false,
  })
  isMarketplacePublic!: boolean;

  /**
   * Date de création de l'organisation en UTC au format ISO 8601.
   */
  @ApiProperty({
    description: 'Date de création en UTC au format ISO 8601.',
    format: 'date-time',
  })
  createdAt!: string;

  /**
   * Date de dernière mise à jour de l'organisation en UTC au format ISO 8601.
   */
  @ApiProperty({
    description: 'Date de dernière mise à jour en UTC au format ISO 8601.',
    format: 'date-time',
  })
  updatedAt!: string;
}

/**
 * Effectifs des adhésions staff, regroupés par statut. Cette synthèse
 * est `null` sans la permission `members.read`.
 */
export class MyOrganizationMemberCountsDto {
  /**
   * Nombre de membres dont le statut d'adhésion est `active`.
   */
  @ApiProperty({
    description: "Nombre d'adhésions staff au statut `active`.",
    minimum: 0,
    example: 8,
  })
  active!: number;

  /**
   * Nombre de membres dont le statut d'adhésion est `suspended`.
   * Les adhésions révoquées ne sont pas incluses.
   */
  @ApiProperty({
    description:
      "Nombre d'adhésions staff au statut `suspended`; les adhésions révoquées sont exclues.",
    minimum: 0,
    example: 1,
  })
  suspended!: number;
}

/**
 * Invitations encore utilisables, ventilées par type. Cette synthèse
 * est `null` sans la permission `members.read`.
 */
export class MyOrganizationInvitationCountsDto {
  /**
   * Nombre d'invitations non acceptées, non révoquées et dont la date
   * d'expiration est dans le futur.
   */
  @ApiProperty({
    description:
      "Nombre d'invitations non acceptées, non révoquées et non expirées (`expiresAt > maintenant`).",
    minimum: 0,
    example: 3,
  })
  total!: number;

  /**
   * Sous-ensemble de `total` destiné aux collaborateurs staff.
   */
  @ApiProperty({
    description:
      'Nombre d’invitations staff encore en attente; inclus dans `total`.',
    minimum: 0,
    example: 2,
  })
  staff!: number;

  /**
   * Sous-ensemble de `total` destiné aux clients.
   */
  @ApiProperty({
    description:
      'Nombre d’invitations client encore en attente; inclus dans `total`.',
    minimum: 0,
    example: 1,
  })
  customer!: number;

  /**
   * Sous-ensemble de `total` destiné aux fournisseurs.
   */
  @ApiProperty({
    description:
      'Nombre d’invitations fournisseur encore en attente; inclus dans `total`.',
    minimum: 0,
    example: 0,
  })
  supplier!: number;
}

/**
 * Exercice fiscal qui contient la date courante. Absent de la réponse
 * lorsqu'aucun exercice ne couvre aujourd'hui.
 */
export class MyOrganizationCurrentFiscalYearDto {
  /**
   * Identifiant UUID de l'exercice fiscal.
   */
  @ApiProperty({
    description: "Identifiant UUID de l'exercice fiscal.",
    format: 'uuid',
  })
  id!: string;

  /**
   * Libellé de l'exercice tel qu'enregistré.
   */
  @ApiProperty({
    description: "Libellé de l'exercice tel qu'enregistré.",
    example: 'Exercice 2026',
  })
  label!: string;

  /**
   * Premier jour inclusif de la période, au format ISO `YYYY-MM-DD`.
   */
  @ApiProperty({
    description: 'Premier jour inclusif de la période (`YYYY-MM-DD`).',
    format: 'date',
  })
  startsAt!: string;

  /**
   * Dernier jour inclusif de la période, au format ISO `YYYY-MM-DD`.
   */
  @ApiProperty({
    description:
      'Dernier jour inclusif de la période (`YYYY-MM-DD`); la borne supérieure de la plage SQL est exclusive.',
    format: 'date',
  })
  endsAt!: string;
}

/**
 * Synthèse des exercices fiscaux. Disponible avec `organization.read`.
 */
export class MyOrganizationFiscalYearCountsDto {
  /**
   * Nombre d'exercices dont le statut est `open`.
   */
  @ApiProperty({
    description: "Nombre d'exercices fiscaux au statut `open`.",
    minimum: 0,
    example: 1,
  })
  open!: number;

  /**
   * Nombre d'exercices dont le statut est `closed`.
   */
  @ApiProperty({
    description: "Nombre d'exercices fiscaux au statut `closed`.",
    minimum: 0,
    example: 4,
  })
  closed!: number;

  /**
   * Exercice contenant la date courante, sinon `null` lorsqu'aucun
   * exercice n'est ouvert sur cette date.
   */
  @ApiProperty({
    type: MyOrganizationCurrentFiscalYearDto,
    nullable: true,
    description:
      "Exercice dont la période inclut aujourd'hui, ou `null` si aucun exercice ne couvre cette date.",
  })
  current!: MyOrganizationCurrentFiscalYearDto | null;
}

/**
 * Indicateurs de suivi associés à l'organisation et à l'utilisateur
 * connecté. Les notifications ne représentent que celles de cet utilisateur.
 */
export class MyOrganizationAlertsDto {
  /**
   * Nombre de notifications non lues de l'utilisateur connecté pour
   * cette organisation. N'inclut ni les notifications d'autres membres
   * ni une estimation de toutes les alertes métier.
   */
  @ApiProperty({
    minimum: 0,
    description:
      "Nombre de notifications non lues de l'utilisateur connecté pour cette organisation; ne compte pas les notifications des autres membres.",
    example: 2,
  })
  unreadNotificationsCount!: number;

  /**
   * `true` si le statut de vérification est `to_complete` ou `to_correct`,
   * `false` pour les autres statuts; `null` sans `organization.read` ou
   * pour une entrée client/fournisseur.
   */
  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'Vrai si le statut vaut `to_complete` ou `to_correct`; faux autrement. `null` sans `organization.read` ou pour les accès client/fournisseur.',
    example: false,
  })
  verificationNeedsAction!: boolean | null;
}

/**
 * Synthèse calculée de l'organisation. Les champs non autorisés sont
 * retournés à `null` afin de conserver une forme stable entre les rôles.
 */
export class MyOrganizationOverviewDto {
  /**
   * Effectifs staff. `null` si le membre ne possède pas `members.read`
   * ou si l'entrée est de type client/fournisseur.
   */
  @ApiProperty({
    type: MyOrganizationMemberCountsDto,
    nullable: true,
    description:
      'Effectifs staff. `null` sans `members.read` et pour les accès client/fournisseur.',
  })
  members!: MyOrganizationMemberCountsDto | null;

  /**
   * Invitations en attente. `null` si le membre ne possède pas
   * `members.read` ou si l'entrée est de type client/fournisseur.
   */
  @ApiProperty({
    type: MyOrganizationInvitationCountsDto,
    nullable: true,
    description:
      'Invitations non acceptées, non révoquées et non expirées. `null` sans `members.read` et pour les accès client/fournisseur.',
  })
  pendingInvitations!: MyOrganizationInvitationCountsDto | null;

  /**
   * Exercices fiscaux. `null` si le membre ne possède pas
   * `organization.read` ou si l'entrée est de type client/fournisseur.
   */
  @ApiProperty({
    type: MyOrganizationFiscalYearCountsDto,
    nullable: true,
    description:
      'Synthèse des exercices fiscaux. `null` sans `organization.read` et pour les accès client/fournisseur.',
  })
  fiscalYears!: MyOrganizationFiscalYearCountsDto | null;

  /**
   * Indicateurs personnalisés à l'utilisateur courant : ses notifications
   * non lues et, si autorisé, l'état d'action sur la vérification.
   */
  @ApiProperty({
    description:
      "Indicateurs de suivi : notifications non lues propres à l'utilisateur courant et état de vérification si `organization.read` est accordé.",
    type: MyOrganizationAlertsDto,
  })
  alerts!: MyOrganizationAlertsDto;
}

/**
 * Une entrée de la vue « mes organisations ».
 *
 * ⚠️ **Le couple `(id, kind)` est unique** — la même organisation peut
 *    apparaître deux fois si l'utilisateur est à la fois staff et
 *    client. Le frontend doit utiliser `(id, kind)` comme clé de
 *    liste (pas `id` seul).
 */
export class MyOrganizationItemDto {
  @ApiProperty({
    description:
      "UUID de l'organisation. **Non unique dans la liste** — un même " +
      'user peut avoir deux entrées (staff + client) pour la même org.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description:
      "Nature juridique de l'organisation, indépendante du type d'adhésion " +
      "`kind` et des rôles d'accès. `individual` désigne une personne physique; " +
      '`legal_entity` une personne morale.',
    enum: ORGANIZATION_KINDS,
    example: 'legal_entity',
  })
  organizationKind!: OrganizationKind;

  /**
   * Slug URL-safe de l'organisation. `null` si l'org n'a jamais été publiée sur la marketplace
   * (obligatoire pour construire un lien `/portal/<slug>` côté customer/supplier).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Slug URL-safe de l'organisation. `null` si l'org n'a jamais été " +
      'publiée sur la marketplace (obligatoire pour construire un lien ' +
      '`/portal/<slug>` côté customer/supplier).',
    nullable: true,
    example: 'acme-cm',
  })
  slug!: string | null;

  @ApiProperty({
    description: "Nom d'affichage (`tradeName` si présent, sinon `legalName`).",
    example: 'Acme SARL',
  })
  displayName!: string;

  /**
   * URL HTTPS du logo de l'organisation (branding 0024). `null` si l'organisation n'a pas téléversé de
   * logo.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL HTTPS du logo de l'organisation (branding 0024). `null` si " +
      "l'organisation n'a pas téléversé de logo.",
    nullable: true,
    format: 'uri',
  })
  logoUrl!: string | null;

  /**
   * URL HTTPS de l'image de couverture de l'organisation (branding 0024).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL HTTPS de l'image de couverture de l'organisation. `null` si aucune couverture n'est configurée.",
    nullable: true,
    format: 'uri',
  })
  coverUrl!: string | null;

  @ApiProperty({
    description:
      "Code pays ISO 3166-1 alpha-2 de l'organisation (pour afficher " +
      'un drapeau ou grouper par pays dans le sélecteur).',
    pattern: '^[A-Z]{2}$',
    example: 'CM',
  })
  countryCode!: string;

  @ApiProperty({
    description:
      "Nature de l'appartenance. Détermine vers quelle interface router : " +
      '`staff` → `/o/<orgId>/dashboard`, `customer`/`supplier` → ' +
      '`/portal/<slug>`.',
    enum: MY_ORGANIZATION_KINDS,
    example: 'staff',
  })
  kind!: MyOrganizationKind;

  @ApiProperty({
    description:
      "Statut de l'appartenance. Toujours `active` en pratique (le " +
      'repository filtre les status ≠ actifs) — exposé pour cohérence ' +
      'future (suspension affichée en grisé).',
    example: 'active',
  })
  status!: string;

  @ApiProperty({
    description:
      "Date d'adhésion. Pour `kind=staff` : `organization_memberships.joined_at`. " +
      'Pour `kind=customer|supplier` : `business_parties.signup_at` (fallback ' +
      '`created_at` si `signup_at` null — cas des parties créées manuellement).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  joinedAt!: string;

  /**
   * Code du rôle principal (uniquement pour `kind=staff`). Premier `role.code` parmi les `access_grants`
   * actifs triés par date d'octroi. `null` pour customer/supplier, ou si le membre staff n'a encore
   * aucun grant actif (cas transitoire après acceptation d'invitation mais avant attribution du rôle).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Code du rôle principal (uniquement pour `kind=staff`). Premier ' +
      "`role.code` parmi les `access_grants` actifs triés par date d'octroi. " +
      "`null` pour customer/supplier, ou si le membre staff n'a encore " +
      "aucun grant actif (cas transitoire après acceptation d'invitation " +
      'mais avant attribution du rôle).',
    nullable: true,
    example: 'accountant',
  })
  roleCode!: string | null;

  /**
   * Détails de profil de l'organisation si `organization.read` est accordé;
   * sinon `null`. Toujours `null` pour les accès client/fournisseur.
   */
  @ApiProperty({
    type: MyOrganizationDetailsDto,
    nullable: true,
    description:
      'Détails métier disponibles avec `organization.read`. ' +
      '`null` sans cette permission et pour les accès client/fournisseur.',
  })
  details!: MyOrganizationDetailsDto | null;

  /**
   * Synthèse d'effectifs, d'invitations, d'exercices et d'indicateurs.
   * Chaque sous-objet protégé est `null` si sa permission manque; la forme
   * de la réponse reste identique pour tous les types d'accès.
   */
  @ApiProperty({
    type: MyOrganizationOverviewDto,
    description:
      'Synthèse calculée avec les permissions `members.read` et `organization.read`; ' +
      "les notifications non lues sont propres à l'utilisateur courant.",
  })
  overview!: MyOrganizationOverviewDto;
}

/**
 * Événement récent d'une organisation accessible, rendu uniquement si
 * l'utilisateur possède la permission `audit.read` pour cette organisation.
 * Les métadonnées, adresses IP et identifiants des acteurs ne sont pas exposés.
 */
export class MyOrganizationActivityEventDto {
  @ApiProperty({
    description: "Identifiant de l'événement d'audit.",
    example: '42',
  })
  id!: string;

  @ApiProperty({ description: "Nom d'affichage de l'organisation concernée." })
  organizationName!: string;

  @ApiProperty({
    description: "Action métier enregistrée dans le journal d'audit.",
    example: 'invitations.create',
  })
  action!: string;

  @ApiProperty({
    description: "Type d'acteur (`user`, `system`, `support` ou `app`).",
    example: 'user',
  })
  actorType!: string;

  @ApiProperty({
    format: 'date-time',
    description: "Date de l'événement en UTC.",
  })
  occurredAt!: string;
}

/**
 * Réponse de `GET /v1/me/organizations`.
 *
 * Liste non paginée (un compte humain a rarement > 50 orgs — au-delà,
 * c'est probablement un compte de service ou une anomalie à
 * investiguer).
 *
 * ⚠️ Tri implicite : `joinedAt DESC`, puis `displayName ASC` (les
 *    adhésions les plus récentes en tête, alphabétique ensuite). Ce tri
 *    est appliqué par `MyOrganizationsRepository.listForUser` — pas par
 *    un paramètre client.
 */
export class ListMyOrganizationsResponseDto {
  @ApiProperty({
    description:
      'Toutes les organisations accessibles au compte authentifié ' +
      '(staff + client + fournisseur). Peut contenir plusieurs entrées ' +
      'pour la même organisation (kind différent).',
    type: [MyOrganizationItemDto],
  })
  items!: MyOrganizationItemDto[];

  @ApiProperty({
    type: [MyOrganizationActivityEventDto],
    description:
      "Activité récente de toutes les organisations accessibles où l'utilisateur possède `audit.read`, sans restriction aux actions effectuées par le compte courant.",
  })
  recentActivity!: MyOrganizationActivityEventDto[];
}
