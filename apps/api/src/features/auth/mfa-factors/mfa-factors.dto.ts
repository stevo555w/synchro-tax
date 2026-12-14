/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator (OpenAPI)
 * de la table `mfa_factors`. Aucune logique métier — les CHECK de la
 * base restent la référence, ces schémas refusent plus tôt.
 *
 * Dépend de :
 *   - `zod`
 *   - `@nestjs/swagger`
 *   - `class-validator`
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Particularité : `mfa_factors` est **user-scoped** (FK `user_id`), pas
 * org-scoped. Chaque utilisateur gère ses propres facteurs via
 * `/v1/me/mfa/factors`. Pas de `organization_id`, pas de `row_version`,
 * pas de `updated_at`.
 *
 * À respecter :
 *   - Ne JAMAIS exposer `secret_reference` (secret TOTP) ni `credential_id`
 *     dans un schéma de sortie.
 *   - Ne JAMAIS autoriser l'écriture directe de `id`, `user_id`,
 *     `confirmed_at`, `last_used_at`, `created_at`, `revoked_at` —
 *     colonnes gérées par le serveur.
 *   - Seul `kind = 'totp'` est implémenté en Phase 3. `sms`, `email`,
 *     `webauthn` sont réservés (schéma accepté mais service les refuse).
 *   - `label` : 1–120 caractères (contrainte `mfa_factors_label_check`).
 *   - Contrainte `mfa_factors_one_totp_key` : un seul TOTP actif par
 *     utilisateur — le service refuse le second enrôlement tant que le
 *     premier n'est pas révoqué.
 *
 * ⚠️ **`type: String` sur les champs `string | null`** — indispensable
 *    pour que `@nestjs/swagger` génère `{ type: "string", nullable: true }`
 *    au lieu de `{ nullable: true }` (qui devient `Record<string, never>`
 *    dans `openapi.json` puis dans `@workspace/contracts`). Tous les
 *    champs nullables (`label`, `confirmedAt`, `lastUsedAt`, `revokedAt`)
 *    portent explicitement `type: String`.
 *
 * Migrations d'origine : 0002_identity, 0019_channels_security
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Types de facteur MFA — alignés sur `mfa_factors_kind_check`
 * (migration 0001). `totp` est le seul implémenté en Phase 3.
 */
export const MFA_KINDS: readonly ['totp', 'sms', 'email', 'webauthn'] = [
  'totp',
  'sms',
  'email',
  'webauthn',
] as const;

/**
 * Type union des facteurs MFA. Dérivé de `MFA_KINDS` — un ajout dans
 * le tuple propage automatiquement le type.
 */
export type MfaKind = (typeof MFA_KINDS)[number];

/**
 * Types effectivement supportés par le service en Phase 3.
 * Toute évolution doit être répercutée ici ET dans `MfaFactorsService`.
 */
export const SUPPORTED_MFA_KINDS: readonly MfaKind[] = ['totp'] as const;

/**
 * Regex code TOTP à 6 chiffres — aligné sur `AUTH_CODE_6_DIGITS_REGEX`
 * (auth.dto.ts) et `mfa_factors_*` checks. Format SMS/email universel,
 * imposé par les authenticators (Google Authenticator, Authy, 1Password).
 *
 * @example
 *   /^[0-9]{6}$/.test('482913') // true
 *   /^[0-9]{6}$/.test('48291')  // false (5 chiffres)
 */
export const MFA_CODE_6_DIGITS_REGEX: RegExp = /^[0-9]{6}$/;

/**
 * Longueur max du libellé de facteur MFA — aligné sur
 * `mfa_factors_label_check`. Exporté pour cohérence avec les autres
 * DTOs (le frontend peut afficher la limite dans l'UI du formulaire).
 */
export const MFA_FACTOR_LABEL_MAX: number = 120;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source de vérité pour la validation runtime)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/me/mfa/factors` — enrôlement d'un facteur TOTP.
 *
 * `kind` n'est PAS exposé : l'endpoint est dédié au TOTP (les autres
 * kinds auront leurs endpoints dédiés quand ils seront implémentés).
 */
export const EnrollTotpSchema = z
  .object({
    /**
     * Libellé du facteur (ex. « Google Authenticator », « 1Password »).
     * 1–120 chars après trim. Optionnel — `null` côté réponse si non
     * fourni. Affiché dans la liste des facteurs de l'utilisateur.
     */
    label: z
      .string()
      .trim()
      .min(1)
      .max(MFA_FACTOR_LABEL_MAX, 'Libellé trop long (max 120 caractères)')
      .optional(),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/me/mfa/factors`.
 */
export type EnrollTotpDto = z.infer<typeof EnrollTotpSchema>;

/**
 * Corps de `POST /v1/me/mfa/factors/:id/confirm` — confirmation du
 * premier code TOTP généré par l'authenticator mobile.
 *
 * Le secret a été renvoyé lors de l'enrôlement ; l'utilisateur a scanné
 * le QR, l'authenticator a généré un code, et l'utilisateur le saisit
 * ici pour prouver qu'il a bien enrôlé le facteur.
 */
export const ConfirmTotpSchema = z
  .object({
    /**
     * Code TOTP à 6 chiffres généré par l'authenticator. Aligné sur
     * `MFA_CODE_6_DIGITS_REGEX` (RFC 6238 — fenêtre ±30 s côté
     * serveur).
     *
     * ⚠️ Un code erroné → 422 `auth.mfa_code_invalid`. Au-delà de
     *    `mfa_factors.maxAttempts`, le service peut rejeter la
     *    confirmation (rate-limit — voir `MfaFactorsService`).
     */
    code: z
      .string()
      .trim()
      .regex(MFA_CODE_6_DIGITS_REGEX, 'Code à 6 chiffres requis'),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/me/mfa/factors/:id/confirm`.
 */
export type ConfirmTotpDto = z.infer<typeof ConfirmTotpSchema>;

/**
 * Corps de `DELETE /v1/me/mfa/factors/:id` — révocation d'un facteur.
 *
 * Si le facteur révoqué est TOTP, ses codes de secours restants sont
 * supprimés dans la même transaction (impossible d'utiliser un recovery
 * code sans TOTP actif).
 */
export const RevokeMfaFactorSchema = z
  .object({
    /**
     * Motif de révocation (3–200 chars). Journalisé dans
     * `audit_events.reason` pour l'audit. Omis = pas de motif.
     */
    reason: z.string().trim().min(3).max(200).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `DELETE /v1/me/mfa/factors/:id`.
 */
export type RevokeMfaFactorDto = z.infer<typeof RevokeMfaFactorSchema>;

/**
 * Filtre de `GET /v1/me/mfa/factors`.
 *
 * ⚠️ **`includeRevoked` accepte `boolean` ou `'true'`/`'false'`** —
 *    la query HTTP arrive toujours en string. Le transform normalise
 *    en boolean pour le use-case, avec défaut `false` (seuls les
 *    facteurs actifs).
 */
export const ListMfaFactorsQuerySchema = z
  .object({
    /**
     * Inclure les facteurs révoqués (historique). Défaut `false`
     * (seuls les actifs). Accepte `boolean` ou `'true'`/`'false'`
     * (transform → boolean).
     */
    includeRevoked: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/me/mfa/factors`.
 */
export type ListMfaFactorsQuery = z.infer<typeof ListMfaFactorsQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (uniquement pour OpenAPI)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'un facteur MFA.
 *
 * ⚠️ Ne contient AUCUN champ sensible : pas de `secret_reference`,
 * pas de `credential_id`.
 *
 * ⚠️ **`type: String` sur `label`, `confirmedAt`, `lastUsedAt`,
 *    `revokedAt`** — sans ça, `openapi-typescript` génère
 *    `Record<string, never>` (bug de réflexion `@nestjs/swagger` sur
 *    `string | null`).
 */
export class MfaFactorResponseDto {
  /**
   * UUID du facteur MFA.
   */
  @ApiProperty({
    description: 'UUID du facteur MFA.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * Type de facteur (`totp` en Phase 3). Les autres kinds
   * (`sms` | `email` | `webauthn`) sont réservés mais pas implémentés.
   */
  @ApiProperty({
    description:
      'Type de facteur. `totp` est le seul implémenté en Phase 3. ' +
      '`sms`, `email`, `webauthn` sont réservés.',
    enum: MFA_KINDS,
    example: 'totp',
  })
  kind!: MfaKind;

  /**
   * Libellé utilisateur (ex. « Google Authenticator »). `null` si non
   * fourni à l'enrôlement.
   */
  @ApiPropertyOptional({
    description:
      'Libellé utilisateur (ex. « Google Authenticator »). `null` si ' +
      'non fourni à l’enrôlement.',
    nullable: true,
    type: String,
    example: 'Google Authenticator',
  })
  label!: string | null;

  /**
   * Date de confirmation (UTC). `null` = enrôlement en cours, pas
   * encore validé par un premier code TOTP.
   */
  @ApiPropertyOptional({
    description:
      'Date de confirmation. `null` = enrôlement en cours, pas encore ' +
      'validé par un premier code.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  confirmedAt!: string | null;

  /**
   * Date de dernière utilisation (UTC). `null` = jamais utilisé depuis
   * confirmation.
   */
  @ApiPropertyOptional({
    description:
      'Date de dernière utilisation (UTC). `null` = jamais utilisé ' +
      'depuis confirmation.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  lastUsedAt!: string | null;

  /**
   * Date et heure de création (UTC, ISO 8601).
   */
  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  createdAt!: string;

  /**
   * Date de révocation (UTC). `null` tant que le facteur est actif.
   */
  @ApiPropertyOptional({
    description:
      'Date de révocation (UTC). `null` tant que le facteur est actif.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  revokedAt!: string | null;
}

/**
 * Corps OpenAPI de `POST /v1/me/mfa/factors`.
 *
 * Miroir de `EnrollTotpSchema` pour Swagger. Les décorateurs
 * class-validator servent UNIQUEMENT à la doc OpenAPI — la validation
 * runtime est faite par le schéma Zod via `ZodValidationPipe`.
 */
export class EnrollTotpRequest {
  /**
   * Libellé du facteur (affiché dans la liste des facteurs).
   */
  @ApiPropertyOptional({
    description:
      'Libellé du facteur (affiché dans la liste des facteurs). ' +
      'Ex. « Google Authenticator », « 1Password ».',
    example: 'Google Authenticator',
    minLength: 1,
    maxLength: MFA_FACTOR_LABEL_MAX,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(MFA_FACTOR_LABEL_MAX)
  label?: string;
}

/**
 * Réponse de `POST /v1/me/mfa/factors` — enrôlement d'un facteur TOTP.
 *
 * ⚠️ **`secret` et `recoveryCodes` ne sont renvoyés qu'UNE SEULE FOIS,
 *    à l'enrôlement.** Le client doit les afficher à l'utilisateur
 *    (QR code + codes de secours) avant que l'utilisateur ne confirme.
 *    Après confirmation (`POST /:id/confirm`), ces secrets ne sont
 *    plus jamais accessibles via l'API.
 *
 * ⚠️ **`secret` et `otpauthUri` sont des SECRETS** — ne JAMAIS logger
 *    la réponse de cet endpoint côté client ou serveur. Le frontend
 *    doit effacer le secret de son state immédiatement après rendu du
 *    QR code.
 */
export class EnrollTotpResponseDto {
  /**
   * UUID du facteur créé (à passer à `POST /:id/confirm`).
   */
  @ApiProperty({
    description:
      'UUID du facteur créé (à passer à `POST /:id/confirm` pour ' +
      'valider le premier code TOTP).',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  factorId!: string;

  /**
   * URI otpauth:// à convertir en QR code par le frontend.
   */
  @ApiProperty({
    description: 'URI otpauth:// à convertir en QR code par le frontend.',
    example: 'otpauth://totp/GUC:amina%40example.cm?secret=…&issuer=GUC&…',
  })
  otpauthUri!: string;

  /**
   * Secret base32 — à afficher uniquement sous forme de QR code.
   */
  @ApiProperty({
    description:
      'Secret base32 — à afficher uniquement sous forme de QR code. ' +
      'Jamais loggé, jamais stocké côté client au-delà de la session.',
    example: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
  })
  secret!: string;

  /**
   * Codes de secours à usage unique — affichés une seule fois.
   */
  @ApiProperty({
    description:
      'Codes de secours à usage unique — affichés une seule fois, ' +
      'l’utilisateur doit les conserver hors ligne.',
    example: ['A1B2C-3D4E5', 'F6G7H-8J9K0'],
    type: [String],
  })
  recoveryCodes!: string[];
}

/**
 * Corps OpenAPI de `POST /v1/me/mfa/factors/:id/confirm`.
 *
 * Miroir de `ConfirmTotpSchema` pour Swagger.
 */
export class ConfirmTotpRequest {
  /**
   * Code TOTP à 6 chiffres généré par l'authenticator.
   */
  @ApiProperty({
    description: 'Code TOTP à 6 chiffres généré par l’authenticator.',
    example: '482913',
    pattern: '^[0-9]{6}$',
  })
  @IsString()
  code!: string;
}

/**
 * Corps OpenAPI de `DELETE /v1/me/mfa/factors/:id`.
 *
 * Miroir de `RevokeMfaFactorSchema` pour Swagger.
 */
export class RevokeMfaFactorRequest {
  /**
   * Motif (journalisé dans `audit_events`).
   */
  @ApiPropertyOptional({
    description: 'Motif (journalisé dans `audit_events`).',
    example: 'Téléphone perdu',
    minLength: 3,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  reason?: string;
}

/**
 * DTO pour les paramètres de requête de liste des facteurs MFA.
 */
export class ListMfaFactorsQueryDto {
  /**
   * Inclure les facteurs révoqués (historique). Défaut `false`
   * (seuls les actifs).
   */
  @ApiPropertyOptional({
    description:
      'Inclure les facteurs révoqués (historique). Défaut `false` ' +
      '(seuls les actifs).',
    type: Boolean,
    default: false,
  })
  @IsOptional()
  includeRevoked?: boolean;
}
