/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator (OpenAPI)
 * de la table `verification_challenges`. Aucune logique métier — les
 * CHECK de la base restent la référence.
 *
 * Dépend de :
 *   - `zod`
 *   - `@nestjs/swagger`
 *   - `class-validator`
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * À respecter :
 *   - Ne JAMAIS exposer `code_hash` (secret) ni `user_id` interne dans
 *     les schémas publics.
 *   - Ne JAMAIS autoriser l'écriture directe de `id`, `attempts`,
 *     `max_attempts`, `created_at`, `expires_at`, `consumed_at`,
 *     `code_hash`, `user_id` — colonnes gérées par le serveur.
 *   - L'endpoint `POST /v1/auth/verify` accepte uniquement
 *     `signup` et `contact_change` comme purposes (voir
 *     `VERIFY_CONTACT_ALLOWED_PURPOSES`). Les autres flux
 *     (`password_reset`, `sensitive_action`) ont leurs propres endpoints.
 *   - `code` : exactement 6 chiffres (format SMS/email universel).
 *   - `email` XOR `phoneE164` : un seul des deux doit être fourni.
 *
 * Migrations d'origine : 0002_identity
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches } from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Canaux de vérification — alignés sur `CREATE TYPE contact_channel`
 * (migration 0001).
 */
export const CHALLENGE_CHANNELS = ['email', 'phone'] as const;
export type ChallengeChannel = (typeof CHALLENGE_CHANNELS)[number];

/**
 * Finalités d'un challenge — alignées sur `CREATE TYPE challenge_purpose`
 * (migration 0001).
 *
 * - `signup`           : vérification d'un nouveau compte (register flow).
 * - `contact_change`   : modification d'email ou de téléphone (self-service).
 * - `password_reset`   : réinitialisation de mot de passe (endpoint dédié).
 * - `sensitive_action` : action sensible (MFA, changement de mot de passe).
 */
export const CHALLENGE_PURPOSES = [
  'signup',
  'contact_change',
  'password_reset',
  'sensitive_action',
] as const;
export type ChallengePurpose = (typeof CHALLENGE_PURPOSES)[number];

/**
 * Purposes acceptés par l'endpoint `POST /v1/auth/verify`.
 * Les autres (`password_reset`, `sensitive_action`) sont traités par
 * leurs endpoints dédiés (`/password-reset/confirm`, `/me/mfa/challenge`).
 */
export const VERIFY_CONTACT_ALLOWED_PURPOSES: readonly ChallengePurpose[] = [
  'signup',
  'contact_change',
];

/** Regex code de vérification — exactement 6 chiffres. */
const CODE_REGEX = /^[0-9]{6}$/;

/** Regex téléphone E.164 (alignée `users_phone_e164_check`). */
const PHONE_E164_REGEX = /^\+[1-9][0-9]{7,14}$/;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source de vérité pour la validation runtime)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/auth/verify`.
 *
 * Le client fournit l'identifiant visé (`email` XOR `phoneE164`) et le
 * code reçu. Le serveur résout l'utilisateur, retrouve les challenges
 * actifs, vérifie le code, et consomme le challenge en cas de succès.
 *
 * ⚠️ Ne PAS exposer `purpose` au client : le serveur renvoie la purpose
 * réelle du challenge consommé dans la réponse. Restreindre la purpose
 * en entrée éviterait au client de deviner, mais c'est inutile — un
 * code valide est un code valide, quelle que soit l'intention.
 */
export const VerifySchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Format email invalide')
      .optional(),
    phoneE164: z
      .string()
      .trim()
      .regex(PHONE_E164_REGEX, 'Format E.164 requis (ex. +237655000000)')
      .optional(),
    code: z.string().trim().regex(CODE_REGEX, 'Code à 6 chiffres requis'),
  })
  .strict()
  .refine((d) => (d.email === undefined) !== (d.phoneE164 === undefined), {
    message: 'Fournir exactement un des deux champs : email OU phoneE164',
  });

export type VerifyDto = z.infer<typeof VerifySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (uniquement pour OpenAPI)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec le schéma Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody` / `@ApiResponse` et la génération OpenAPI.

/**
 * Corps OpenAPI de `POST /v1/auth/verify`.
 */
export class VerifyRequest {
  @ApiPropertyOptional({
    description: 'Email à vérifier (exactement un de email/phoneE164).',
    example: 'amina@example.cm',
    format: 'email',
    maxLength: 320,
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    description:
      'Téléphone E.164 à vérifier (exactement un de email/phoneE164).',
    example: '+237655000000',
    pattern: '^\\+[1-9][0-9]{7,14}$',
  })
  @IsOptional()
  @IsString()
  @Matches(PHONE_E164_REGEX)
  phoneE164?: string;

  @ApiProperty({
    description: 'Code à 6 chiffres reçu par email ou SMS.',
    example: '482913',
    pattern: '^[0-9]{6}$',
  })
  @IsString()
  @Matches(CODE_REGEX)
  code!: string;
}

/**
 * Réponse de `POST /v1/auth/verify` en cas de succès.
 *
 * Le client utilise `purpose` pour savoir quelle suite donner (rediriger
 * vers la page de login si `signup`, rafraîchir le profil si
 * `contact_change`).
 */
export class VerifyResponse {
  @ApiProperty({ example: true })
  verified!: true;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({
    description: 'Purpose réelle du challenge consommé.',
    enum: VERIFY_CONTACT_ALLOWED_PURPOSES,
    example: 'signup',
  })
  purpose!: ChallengePurpose;
}
