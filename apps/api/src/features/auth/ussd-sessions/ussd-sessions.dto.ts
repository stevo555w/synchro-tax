/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator (OpenAPI)
 * de la table `ussd_sessions` et du webhook USSD.
 *
 * ⚠️ **Le webhook USSD n'est pas un CRUD classique.** Il reçoit un
 * payload d'un agrégateur télécom (type Twilio, Africa's Talking) et
 * doit répondre en < 5 secondes avec un texte à afficher sur le
 * téléphone de l'abonné. Le service maintient une **machine à états**
 * dans `state` + `context`.
 *
 * Dépend de :
 *   - `zod`
 *   - `@nestjs/swagger`
 *   - `class-validator`
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * À respecter :
 *   - `msisdn` (numéro de l'abonné) **n'est jamais persisté**. Seul
 *     `msisdn_hash` (HMAC-SHA256) l'est (contrainte de minimisation RGPD).
 *   - `context` JSONB ≤ 4096 octets (contrainte `ussd_sessions_context_check`).
 *   - `shortcode` : `^[*#0-9]{2,20}$` (contrainte `ussd_sessions_shortcode_check`).
 *   - `operatorSessionId` : 1–120 chars (contrainte `ussd_sessions_operator_session_id_check`).
 *   - `state` : ≤ 60 chars (contrainte `ussd_sessions_state_check`).
 *   - `expires_at > created_at` (contrainte `ussd_sessions_expiry`).
 *   - Le texte de réponse est **capé à 182 caractères** (limite USSD
 *     standard pour 2 écrans de 160, encodage GSM-7).
 *
 * Migrations d'origine : 0019_channels_security
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * États de la machine USSD.
 *
 * Chaque état est un point de décision du dialogue. Le service associe
 * à chaque état un handler (`handleStart`, `handleMainMenu`, …) qui
 * reçoit l'entrée de l'utilisateur et retourne le prochain état + le
 * texte à afficher.
 *
 * - `start`              : premier message (affiché en arrivant sur *123#).
 * - `main_menu`          : menu principal (Connexion / Aide / Quitter).
 * - `awaiting_pin`       : l'utilisateur doit saisir son code PIN.
 * - `authenticated`      : connecté (menu d'actions disponibles).
 * - `help`               : texte d'aide, session se ferme.
 * - `error`              : erreur affichée, session se ferme.
 * - `done`               : clôture volontaire, session se ferme.
 */
export const USSD_STATES = [
  'start',
  'main_menu',
  'awaiting_pin',
  'authenticated',
  'help',
  'error',
  'done',
] as const;

export type UssdState = (typeof USSD_STATES)[number];

/** Longueur max du texte de réponse (limite USSD standard). */
export const USSD_MAX_RESPONSE_LENGTH = 182;

/** Nombre maximal de tentatives PIN avant fermeture (anti brute-force). */
export const USSD_MAX_PIN_ATTEMPTS = 3;

/** Durée de vie d'une session USSD (5 minutes — standard télécom). */
export const USSD_SESSION_TTL_SECONDS = 300;

/**
 * Fenêtre d'idempotence pour les retries télécom (ms).
 *
 * Les agrégateurs USSD retentent souvent un webhook 2 à 3 fois en cas
 * de timeout réseau. Si on reçoit la même `(state, input)` dans cette
 * fenêtre, on renvoie la réponse mise en cache au lieu de faire avancer
 * la machine deux fois.
 */
export const USSD_IDEMPOTENCY_WINDOW_MS = 30_000;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD
// ══════════════════════════════════════════════════════════════════════════════

/** Regex MSISDN E.164 (alignée `users_phone_e164_check`). */
const MSISDN_REGEX = /^\+[1-9][0-9]{7,14}$/;

/** Regex code pays ISO 3166-1 alpha-2. */
const COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;

/** Regex shortcode USSD (alignée `ussd_sessions_shortcode_check`). */
const SHORTCODE_REGEX = /^[*#0-9]{2,20}$/;

/**
 * Payload envoyé par l'agrégateur télécom vers
 * `POST /v1/ussd/webhook`.
 *
 * Champs standardisées (adaptation aux agrégateurs réels à faire dans
 * un adapter dédié — Phase « intégrations »). Ce schéma est le contrat
 * **interne** normalisé.
 *
 * - `msisdn` : numéro E.164 de l'abonné. **Jamais persisté** — hashé
 *   en HMAC-SHA256 avant stockage.
 * - `input` : texte saisi par l'utilisateur. Vide = premier message de
 *   la session (dial *123#).
 * - `timestamp` : horodatage optionnel de l'agrégateur (pour
 *   l'idempotence côté service, pas pour la DB).
 */
export const UssdWebhookInputSchema = z
  .object({
    countryCode: z.string().regex(COUNTRY_CODE_REGEX),
    shortcode: z.string().regex(SHORTCODE_REGEX),
    operatorSessionId: z.string().trim().min(1).max(120),
    msisdn: z.string().regex(MSISDN_REGEX),
    input: z.string().max(160).optional().default(''),
    timestamp: z.iso.datetime().optional(),
  })
  .strict();

export type UssdWebhookInputDto = z.infer<typeof UssdWebhookInputSchema>;

/**
 * Réponse attendue par l'agrégateur.
 *
 * `response` est le texte à afficher (≤ 182 chars). `endSession = true`
 * indique à l'agrégateur de terminer le dialogue (écran final, pas
 * d'attente de saisie).
 */
export const UssdWebhookResponseSchema = z.object({
  sessionId: z.uuid(),
  response: z.string().max(USSD_MAX_RESPONSE_LENGTH),
  endSession: z.boolean(),
});

export type UssdWebhookResponseDto = z.infer<typeof UssdWebhookResponseSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES (non exposés HTTP)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contenu typé du `context` JSONB d'une session.
 *
 * ⚠️ Limité à 4096 octets par la contrainte DB. On y met uniquement
 * des données de dialogue éphémères :
 *   - `pinAttempts` : compteur d'échecs PIN dans la session courante.
 *   - `resolvedUserId` : UUID de `users` après résolution MSISDN → user.
 *   - `lastInputHash` : hash de `(state + input)` pour la détection de
 *     retries télécom (idempotence).
 *   - `lastResponse` : réponse mise en cache pour les retries.
 *   - `lastProcessedAt` : timestamp ms de dernier traitement.
 */
export interface UssdContext {
  pinAttempts?: number;
  resolvedUserId?: string;
  lastInputHash?: string;
  lastResponse?: string;
  lastProcessedAt?: number;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (uniquement pour OpenAPI)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps du webhook USSD (OpenAPI uniquement — la validation réelle
 * passe par `ZodValidationPipe` avec `UssdWebhookInputSchema`).
 */
export class UssdWebhookInputRequest {
  @ApiProperty({
    description: 'Code pays ISO 3166-1 alpha-2 (ex. CM).',
    example: 'CM',
    pattern: '^[A-Z]{2}$',
  })
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode!: string;

  @ApiProperty({
    description: 'Code court USSD composé par l’abonné.',
    example: '*123#',
    pattern: '^[*#0-9]{2,20}$',
  })
  @IsString()
  @Matches(SHORTCODE_REGEX)
  shortcode!: string;

  @ApiProperty({
    description:
      'Identifiant de session chez l’opérateur (stable par dialogue).',
    example: 'OP-SESSION-abc123',
    minLength: 1,
    maxLength: 120,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  operatorSessionId!: string;

  @ApiProperty({
    description:
      'Numéro de l’abonné au format E.164. **Jamais persisté** — hashé ' +
      'en HMAC-SHA256 avant stockage.',
    example: '+237655000000',
    pattern: '^\\+[1-9][0-9]{7,14}$',
  })
  @IsString()
  @Matches(MSISDN_REGEX)
  msisdn!: string;

  @ApiPropertyOptional({
    description:
      'Texte saisi par l’utilisateur. Vide = premier message de la ' +
      'session (dial *123#).',
    example: '1',
    maxLength: 160,
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  input?: string;

  @ApiPropertyOptional({
    description: 'Horodatage de l’agrégateur (ISO 8601).',
    example: '2026-06-01T10:00:00Z',
    format: 'date-time',
  })
  @IsOptional()
  @IsISO8601()
  timestamp?: string;
}

/**
 * Réponse du webhook (OpenAPI).
 */
export class UssdWebhookResponseBody {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({
    description: 'Texte à afficher (≤ 182 caractères).',
    example: 'Bienvenue sur GUC. 1=Connexion 2=Aide 0=Quitter',
  })
  response!: string;

  @ApiProperty({
    description: 'Vrai pour terminer le dialogue.',
    example: false,
  })
  endSession!: boolean;
}
