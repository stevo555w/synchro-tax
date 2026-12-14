/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator (OpenAPI)
 * de la table `mfa_recovery_codes`. Aucune logique métier.
 *
 * Dépend de :
 *   - `zod`
 *   - `@nestjs/swagger`
 *   - `class-validator`
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Particularité : `mfa_recovery_codes` est **user-scoped** et
 * **append-only** (seul `used_at` est mutable). Aucun `organization_id`,
 * aucun `updated_at`, aucun `row_version`.
 *
 * À respecter :
 *   - Ne JAMAIS exposer `code_hash` (secret) dans un schéma de sortie.
 *   - Ne JAMAIS exposer le code en clair APRÈS la génération initiale —
 *     il n'est retourné qu'UNE SEULE FOIS par `regenerate()`.
 *   - La liste ne renvoie que des métadonnées (id, createdAt, usedAt).
 *
 * ⚠️ **2 endpoints distincts** — bien que les deux manipulent des
 *    « recovery codes », ils n'ont PAS le même rôle :
 *      - `POST /v1/me/mfa/recovery-codes` — régénération self-service
 *        (utilisateur authentifié, révoque les anciens codes, en crée
 *        10 nouveaux). Body : `{ reason? }`. Réponse : `{ codes[] }`.
 *      - `POST /v1/auth/mfa/recovery` — login (PUBLIC, pas de session
 *        requise, alternative au TOTP perdu). Body : `{ email, code }`.
 *        Réponse : `{ session }` + cookie httpOnly.
 *    Le premier est authentifié (`SessionGuard`), le second est public
 *    (`@Public()`). Ne PAS confondre les deux dans les tests / docs.
 *
 * ⚠️ **`type: String` sur les champs `string | null`** — indispensable
 *    pour que `@nestjs/swagger` génère `{ type: "string", nullable: true }`
 *    au lieu de `{ nullable: true }` (qui devient `Record<string, never>`
 *    dans `openapi.json` puis dans `@workspace/contracts`). Tous les
 *    champs nullables (`usedAt`) portent explicitement `type: String`.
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
 * Nombre de codes générés à chaque (ré)génération.
 *
 * 10 = standard (GitHub, Google, AWS). Le formulaire affiche les 10 codes
 * sur une seule page, à imprimer/sauvegarder une fois.
 *
 * ⚠️ **Immuable côté DB** — chaque code est une ligne
 *    `mfa_recovery_codes`. La régénération fait `DELETE` (ou marque
 *    `used_at`) des anciens puis `INSERT` de `N` nouveaux dans une
 *    transaction unique. Changer `RECOVERY_CODE_COUNT` ne casse pas
 *    les codes existants (ils sont marqués utilisés/supprimés).
 */
export const RECOVERY_CODE_COUNT: number = 10;

/**
 * Alphabet des codes : base32 sans ambiguïté (exclut `I`, `O`, `L` pour
 * éviter les erreurs de saisie). Chaque code fait 10 caractères
 * (`xxxxx-xxxxx`).
 *
 * **31 caractères** = 23 lettres (26 − 3) + 8 chiffres (2–9). Le tiret
 * `-` est ajouté par le générateur, PAS inclus dans l'alphabet.
 *
 * ⚠️ **Correspondance avec `RECOVERY_CODE_REGEX`** — toute évolution
 *    de l'alphabet (ajout/retrait de caractères) DOIT être répercutée
 *    dans le regex ci-dessous, sinon les codes générés seront rejetés
 *    à la validation.
 *
 * @example
 *   const RECOVERY_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
 *   // → 31 chars : A-H (8) + J-K (2) + M-N (2) + P-Z (11) + 2-9 (8)
 */
export const RECOVERY_CODE_ALPHABET: string = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Regex d'un code de secours — format `XXXXX-XXXXX`.
 *
 * Alphabet identique à `RECOVERY_CODE_ALPHABET` (mêmes exclusions
 * `I`/`O`/`L`). Aligné sur `AUTH_RECOVERY_CODE_REGEX` de `auth.dto.ts`
 * (même pattern, même sensibilité à la casse via `.toUpperCase()`
 * appliqué côté Zod). La duplication est volontaire : les 2 constantes
 * vivent dans 2 fichiers de features distincts (auth vs mfa), et un
 * changement de format de code (ex. passage à 12 chars pour augmenter
 * l'entropie) n'affecterait que ce fichier sans casser l'auth.
 *
 * ⚠️ **Correspondance avec `RECOVERY_CODE_ALPHABET`** — même ensemble
 *    de caractères. Changer l'un sans l'autre casse la génération +
 *    validation.
 *
 * @example
 *   RECOVERY_CODE_REGEX.test('A1B2C-3D4E5') // true
 *   RECOVERY_CODE_REGEX.test('A1B2C-3D4E')  // false (5 chars)
 *   RECOVERY_CODE_REGEX.test('IIIII-OOOOO') // false (I et O exclus)
 */
export const RECOVERY_CODE_REGEX: RegExp =
  /^[A-HJ-KM-NP-Z2-9]{5}-[A-HJ-KM-NP-Z2-9]{5}$/;

/**
 * Longueur max du motif (`reason`) — aligné sur les autres DTOs
 * (`DEVICE_*`, `MFA_FACTOR_*`, etc.). Exporté pour cohérence frontend
 * (affichage dans l'UI du formulaire de révocation).
 */
export const RECOVERY_REASON_MAX: number = 200;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source de vérité runtime)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/me/mfa/recovery-codes` — régénération.
 *
 * **Endpoint authentifié** (`SessionGuard`) — l'utilisateur doit être
 * connecté. Révoque les codes existants (marqués `used_at = now()` ou
 * supprimés selon la politique V1) et génère `RECOVERY_CODE_COUNT`
 * nouveaux codes, retournés en CLAIR une seule fois dans la réponse.
 *
 * ⚠️ **Motif optionnel** — journalisé dans `audit_events.reason` pour
 *    tracer qui a régénéré les codes et pourquoi. Recommandé en
 *    production (audit RGPD).
 */
export const RegenerateRecoveryCodesSchema = z
  .object({
    /**
     * Motif de la régénération (3–200 chars). Journalisé dans
     * `audit_events.reason`. Omis = pas de motif.
     */
    reason: z.string().trim().min(3).max(RECOVERY_REASON_MAX).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/me/mfa/recovery-codes`.
 */
export type RegenerateRecoveryCodesDto = z.infer<
  typeof RegenerateRecoveryCodesSchema
>;

/**
 * Corps de `POST /v1/auth/mfa/recovery` — login MFA par code de secours.
 *
 * **Endpoint PUBLIC** (`@Public()`) — utilisé quand l'utilisateur a
 * perdu son authenticator mobile (téléphone perdu, app réinstallée).
 * Remplace le 2ᵉ facteur TOTP par un code de secours à usage unique.
 *
 * ⚠️ **Alternative au TOTP** — contrairement à `MfaChallengeSchema`
 *    (qui exige un `challengeToken` émis à l'étape 1 du login), cet
 *    endpoint prend directement `email` + `code`. **Sécurité** : le
 *    code de secours joue le rôle de 2ᵉ facteur (l'email seul ne
 *    suffit pas). Chaque code est à usage unique (marqué `used_at`).
 *
 * ⚠️ **Consommation atomique** — un code utilisé ne peut plus
 *    l'être. Si l'utilisateur a épuisé tous ses codes, il doit
 *    contacter le support (`MfaRecoveryCodesService.regenerate` est
 *    self-service — pas d'assistance requise normalement).
 *
 * ⚠️ **`code` normalisé en UPPERCASE** — accepte `a1b2c-3d4e5` ou
 *    `A1B2C-3D4E5`. Le `.toUpperCase()` évite les erreurs de saisie
 *    mobile (clavier en minuscules par défaut).
 */
export const UseRecoveryCodeSchema = z
  .object({
    /**
     * Email du compte. Normalisé `toLowerCase().trim()`.
     *
     * ⚠️ Anti-énumération : un email inconnu renvoie la même erreur
     *    `auth.recovery_code_invalid` qu'un code faux (le service
     *    masque la distinction).
     */
    email: z.string().trim().toLowerCase().email(),

    /**
     * Code de secours (format `XXXXX-XXXXX`). Normalisé en UPPERCASE.
     * Chaque code est à usage unique.
     */
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(RECOVERY_CODE_REGEX, 'Format attendu : XXXXX-XXXXX'),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/auth/mfa/recovery`.
 */
export type UseRecoveryCodeDto = z.infer<typeof UseRecoveryCodeSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: … })` et la génération OpenAPI
// (frontend devs → Swagger UI, SDK auto-généré).

/**
 * Métadonnées publiques d'un code de secours (jamais le code en clair).
 *
 * ⚠️ **`usedAt` porte `type: String`** — sans ça, `openapi-typescript`
 *    génère `Record<string, never>` (bug de réflexion `@nestjs/swagger`
 *    sur `string | null`).
 */
export class RecoveryCodeMetadataDto {
  /**
   * UUID du code.
   */
  @ApiProperty({
    description: 'UUID du code.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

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
   * Date et heure d'utilisation (UTC). `null` tant que le code n'a pas
   * été utilisé.
   */
  @ApiPropertyOptional({
    description:
      'Date et heure d’utilisation (UTC). `null` tant que le code n’a ' +
      'pas été utilisé (le code est « disponible »).',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  usedAt!: string | null;
}

/**
 * Réponse de `GET /v1/me/mfa/recovery-codes` — liste des métadonnées.
 *
 * **Endpoint authentifié** (`SessionGuard`). Ne renvoie QUE les codes
 * non utilisés par défaut (les codes utilisés sont conservés en DB
 * pour audit mais absents de la réponse).
 *
 * ⚠️ **Aucun code en clair dans la réponse** — les codes en clair ne
 *    sont accessibles qu'à la génération initiale (`regenerate`).
 *    La liste ne montre que les métadonnées (id, createdAt, usedAt)
 *    pour permettre à l'utilisateur de savoir combien il lui en reste.
 */
export class RecoveryCodesListResponseDto {
  /**
   * Codes non utilisés restants.
   */
  @ApiProperty({
    description: 'Codes non utilisés restants.',
    example: 7,
  })
  remaining!: number;

  /**
   * Nombre total de codes générés (utilisés + restants).
   */
  @ApiProperty({
    description: 'Nombre total de codes générés (utilisés + restants).',
    example: 10,
  })
  total!: number;

  /**
   * Métadonnées des codes (sans le code en clair — jamais exposé après
   * la génération).
   */
  @ApiProperty({
    description:
      'Métadonnées des codes (sans le code en clair — jamais exposé ' +
      'après la génération).',
    type: [RecoveryCodeMetadataDto],
  })
  codes!: RecoveryCodeMetadataDto[];
}

/**
 * Réponse de `POST /v1/me/mfa/recovery-codes` (régénération).
 *
 * **Endpoint authentifié** (`SessionGuard`).
 *
 * ⚠️ **Les codes en clair ne sont affichés qu'UNE SEULE FOIS ici.**
 *    Le frontend DOIT afficher les codes à l'utilisateur (avec un
 *    bouton « copier » ou « imprimer ») et avertir explicitement
 *    qu'ils ne seront plus jamais récupérables. Ne PAS stocker
 *    ces codes en `localStorage` / `sessionStorage` (XSS risk).
 *
 * ⚠️ **Anciens codes révoqués** — la régénération marque tous les
 *    codes existants de l'utilisateur comme utilisés (`used_at =
 *    now()`) puis insère `RECOVERY_CODE_COUNT` nouveaux. Les anciens
 *    codes restent en DB pour audit mais sont inutilisables.
 */
export class RegenerateRecoveryCodesResponseDto {
  /**
   * Nouveaux codes en clair — à afficher une seule fois.
   */
  @ApiProperty({
    description:
      'Nouveaux codes en clair — à afficher à l’utilisateur, à conserver ' +
      'hors ligne. Ne seront plus jamais récupérables.',
    example: ['A1B2C-3D4E5', 'F6G7H-8J9K0'],
    type: [String],
  })
  codes!: string[];
}

/**
 * Corps OpenAPI de `POST /v1/me/mfa/recovery-codes`.
 *
 * Miroir de `RegenerateRecoveryCodesSchema` pour Swagger. Les
 * décorateurs class-validator servent UNIQUEMENT à la doc OpenAPI —
 * la validation runtime est faite par le schéma Zod via
 * `ZodValidationPipe`.
 */
export class RegenerateRecoveryCodesRequest {
  /**
   * Motif (journalisé dans `audit_events`).
   */
  @ApiPropertyOptional({
    description: 'Motif (journalisé dans `audit_events`).',
    example: 'Codes épuisés',
    minLength: 3,
    maxLength: RECOVERY_REASON_MAX,
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(RECOVERY_REASON_MAX)
  reason?: string;
}

/**
 * Corps OpenAPI de `POST /v1/auth/mfa/recovery`.
 *
 * ⚠️ **Endpoint PUBLIC** (`@Public()`) — distinct de
 *    `POST /v1/me/mfa/recovery-codes` (authentifié). Voir JSDoc de
 *    `UseRecoveryCodeSchema` pour la distinction.
 *
 * Miroir de `UseRecoveryCodeSchema` pour Swagger.
 */
export class UseRecoveryCodeRequest {
  /**
   * Email du compte (normalisé en minuscules + trim).
   */
  @ApiProperty({
    description:
      'Email du compte. Anti-énumération : un email inconnu renvoie ' +
      'la même erreur `auth.recovery_code_invalid` qu’un code faux.',
    format: 'email',
    example: 'amina@example.cm',
  })
  @IsString()
  email!: string;

  /**
   * Code de secours (format `XXXXX-XXXXX`). Normalisé en UPPERCASE.
   */
  @ApiProperty({
    description:
      'Code de secours (format `XXXXX-XXXXX`). Normalisé en UPPERCASE ' +
      '— accepte `a1b2c-3d4e5` ou `A1B2C-3D4E5`.',
    pattern: '^[A-HJ-KM-NP-Z2-9]{5}-[A-HJ-KM-NP-Z2-9]{5}$',
    example: 'A1B2C-3D4E5',
  })
  @IsString()
  code!: string;
}
