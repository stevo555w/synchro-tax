/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator (OpenAPI)
 * de la table `user_consents`. Aucune logique métier — les CHECK de la
 * base restent la référence.
 *
 * Dépend de :
 *   - `zod`
 *   - `@nestjs/swagger`
 *   - `class-validator`
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * ⚠️ **Table append-only** : `user_consents` est protégée par le trigger
 * `user_consents_append_only` (BEFORE DELETE OR UPDATE → `reject_mutation()`).
 * Aucun endpoint de ce module n'expose `DELETE` ni `PATCH`.
 *
 * ⚠️ **Contrainte UNIQUE** : `(user_id, consent, document_version)` est
 * unique. Re-poster la même acceptation est un no-op (idempotent) au
 * niveau base. Le service exploite cette propriété pour rendre
 * `POST /v1/me/consents` idempotent.
 *
 * À respecter :
 *   - `consent` : uniquement `terms_of_use` ou `personal_data_processing`
 *     (contrainte `consent_type` — migration 0001).
 *   - `documentVersion` : 1–40 caractères (contrainte
 *     `user_consents_document_version_check`).
 *   - **Retrait** : pas d'endpoint dédié. Le retrait RGPD passe par
 *     `POST /v1/platform/users/:id/anonymize` (les preuves d'acceptation
 *     sont conservées pour l'audit trail, comme l'exige la CNIL).
 *   - Ne JAMAIS exposer `user_id` côté client (self-service, implicite
 *     via `ctx.userId`).
 *
 * Migrations d'origine : 0002_identity, 0003_organizations_access
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Types de consentement — alignés sur `CREATE TYPE consent_type`
 * (migration 0001). Toute évolution du type doit être répercutée ici.
 *
 * - `terms_of_use` : conditions générales d'utilisation (obligatoire
 *   pour utiliser le service).
 * - `personal_data_processing` : traitement des données personnelles
 *   (RGPD — base légale : consentement).
 */
export const CONSENT_TYPES = [
  'terms_of_use',
  'personal_data_processing',
] as const;

export type ConsentType = (typeof CONSENT_TYPES)[number];

/**
 * Statut calculé d'un consentement pour un utilisateur.
 *
 * - `up_to_date`       : l'utilisateur a accepté la version courante.
 * - `pending_renewal`  : il a accepté une version antérieure — doit
 *                        accepter la version courante.
 * - `never_accepted`   : aucune acceptation enregistrée pour ce type.
 *
 * ⚠️ Ces statuts sont **calculés côté service**, jamais stockés
 * (respecte l'append-only : aucun UPDATE possible).
 */
export const CONSENT_STATUSES = [
  'up_to_date',
  'pending_renewal',
  'never_accepted',
] as const;

export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

/** Longueur max de `document_version` (CHECK DB). */
const MAX_VERSION_LENGTH = 40;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source de vérité runtime)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/me/consents`.
 *
 * Enregistre l'acceptation d'une version précise d'un document
 * contractuel. Idempotent : re-poster la même paire `(consent,
 * documentVersion)` retourne l'acceptation existante sans erreur.
 *
 * ⚠️ Le client doit envoyer la version EXACTE affichée à l'utilisateur
 * (typiquement `CURRENT_DOCUMENT_VERSIONS[consent]`). Le serveur
 * n'impose pas cette contrainte (l'acceptation d'une version antérieure
 * reste une preuve valide), mais l'UI doit toujours proposer la version
 * courante.
 */
export const RecordConsentSchema = z
  .object({
    consent: z.enum(CONSENT_TYPES),
    documentVersion: z
      .string()
      .trim()
      .min(1)
      .max(
        MAX_VERSION_LENGTH,
        `Version trop longue (max ${MAX_VERSION_LENGTH} caractères)`,
      ),
  })
  .strict();

export type RecordConsentDto = z.infer<typeof RecordConsentSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Entrée d'historique d'acceptation — un enregistrement brut, sans
 * statut calculé.
 */
export class ConsentHistoryEntryDto {
  @ApiProperty({ example: '1.0', description: 'Version du document accepté.' })
  documentVersion!: string;

  @ApiProperty({ format: 'date-time' })
  acceptedAt!: string;
}

/**
 * Réponse agrégée par type de consentement.
 *
 * Le client reçoit en une seule requête :
 *   - le statut calculé (up_to_date / pending_renewal / never_accepted)
 *   - la version courante attendue par l'application
 *   - la dernière version effectivement acceptée par l'utilisateur
 *   - l'historique complet (audit trail exposable à l'utilisateur)
 *
 * Le frontend peut :
 *   - afficher un bandeau « Mise à jour nécessaire » si
 *     `status === 'pending_renewal'`
 *   - bloquer l'accès si `status === 'never_accepted'`
 *   - afficher un lien « Voir l'historique de mes consentements »
 *     depuis `history`
 */
export class ConsentStatusItemDto {
  @ApiProperty({ enum: CONSENT_TYPES, example: 'terms_of_use' })
  consent!: ConsentType;

  @ApiProperty({
    example: '1.0',
    description:
      'Version attendue par l’application pour ce type de consentement. ' +
      'Définie côté serveur (config) — jamais fournie par le client.',
  })
  currentVersion!: string;

  /**
   * Dernière version effectivement acceptée. `null` si aucune acceptation n’a été enregistrée.
   */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '1.0',
    description:
      'Dernière version effectivement acceptée. `null` si aucune ' +
      'acceptation n’a été enregistrée.',
  })
  latestAcceptedVersion!: string | null;

  /**
   * Date et heure de la dernière acceptation enregistrée (UTC). `null` si aucun consentement n’a encore
   * été accepté.
   */
  @ApiPropertyOptional({
    description:
      'Date et heure de la dernière acceptation enregistrée (UTC). `null` si aucun consentement n’a encore été accepté.',
    type: String,
    nullable: true,
    format: 'date-time',
  })
  latestAcceptedAt!: string | null;

  @ApiProperty({
    enum: CONSENT_STATUSES,
    example: 'up_to_date',
    description:
      'Statut calculé : `up_to_date` (à jour), `pending_renewal` ' +
      '(version antérieure acceptée), `never_accepted` (aucune ' +
      'acceptation).',
  })
  status!: ConsentStatus;

  @ApiProperty({
    type: [ConsentHistoryEntryDto],
    description:
      'Historique complet des acceptations (ordre chronologique inverse).',
  })
  history!: ConsentHistoryEntryDto[];
}

/**
 * Réponse de `GET /v1/me/consents` — un item par type, même si
 * l’utilisateur n’a jamais accepté (status `never_accepted`).
 */
export class ListConsentsResponseDto {
  @ApiProperty({ type: [ConsentStatusItemDto] })
  items!: ConsentStatusItemDto[];
}

/**
 * Corps de `POST /v1/me/consents` (OpenAPI uniquement).
 */
export class RecordConsentRequest {
  @ApiProperty({
    enum: CONSENT_TYPES,
    example: 'terms_of_use',
    description: 'Type de consentement enregistré.',
  })
  @IsIn(CONSENT_TYPES, { message: 'Type de consentement invalide' })
  consent!: ConsentType;

  @ApiProperty({
    description:
      'Version du document accepté (affichée à l’utilisateur). ' +
      'Doit correspondre à la version courante affichée par l’UI.',
    example: '1.0',
    minLength: 1,
    maxLength: 40,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  documentVersion!: string;
}

/**
 * Réponse de `POST /v1/me/consents`.
 *
 * `idempotent: true` signale que l’acceptation existait déjà (aucune
 * nouvelle ligne insérée) — le client peut traiter la réponse comme un
 * succès sans dupliquer son état local.
 */
export class RecordConsentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: CONSENT_TYPES })
  consent!: ConsentType;

  @ApiProperty({ example: '1.0' })
  documentVersion!: string;

  @ApiProperty({ format: 'date-time' })
  acceptedAt!: string;

  @ApiProperty({
    description:
      'Vrai si l’acceptation existait déjà (aucune nouvelle ligne créée). ' +
      'Le client peut traiter la réponse comme un succès sans dupliquer ' +
      'son état local.',
    example: false,
  })
  idempotent!: boolean;
}
