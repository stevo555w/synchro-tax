/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator (OpenAPI)
 * de la table `user_sessions`. Aucune logique métier — les CHECK de la
 * base restent la référence, ces schémas refusent plus tôt.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source unique de vérité)
 *   - `@nestjs/swagger` (ApiProperty pour OpenAPI)
 *   - `class-validator` (validation déclarative pour @ApiBody)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * ⚠️ **`SessionResponseDto` est réutilisé partout** — c'est le type de
 *    session retourné par :
 *      - `POST /v1/auth/login` (via `LoginResponse.session`) ;
 *      - `POST /v1/auth/login/:slug` (via `LoginWithOrganizationResponse.session`) ;
 *      - `POST /v1/auth/mfa/challenge` (via `MfaChallengeResponse.session`) ;
 *      - `POST /v1/auth/refresh` (via `RefreshSessionResponse.session`) ;
 *      - `GET /v1/me/sessions` (items de `ListSessionsResponseDto`).
 *    Toute modification de cette classe affecte TOUS ces endpoints.
 *    Tester la régression à chaque changement (particulièrement sur
 *    `isCurrent` et les champs nullables).
 *
 * ⚠️ **`type: String` sur les champs `string | null`** — indispensable
 *    pour que `@nestjs/swagger` génère `{ type: "string", nullable: true }`
 *    au lieu de `{ nullable: true }` (qui devient `Record<string, never>`
 *    dans `openapi.json` puis dans `@workspace/contracts`). Les 6 champs
 *    nullables (`ipAddress`, `userAgent`, `revokedAt`, `revocationReason`,
 *    `deviceId`, `organizationId`) portent explicitement `type: String`.
 *    Sans ce fix, `LoginResponse.session.ipAddress` serait typé
 *    `Record<string, never>` côté frontend — inutilisable.
 *
 * ⚠️ **`isCurrent` — champ CALCULÉ côté service, PAS stocké en DB** — la
 *    valeur est dérivée à la volée par `SessionsService.list()` en
 *    comparant `session.id` avec `ctx.sessionId` (session qui émet la
 *    requête). C'est un champ **runtime-only** : un job cron qui
 *    appellerait `list()` sans `ctx.sessionId` recevrait `isCurrent:
 *    false` partout. Le frontend l'utilise pour distinguer « cette
 *    session » des autres et éviter un « logout de cette session »
 *    accidentel.
 *
 * ⚠️ **`includeRevoked` — transform booléen** — la query HTTP arrive
 *    toujours en string (`?includeRevoked=true`), le `.transform()`
 *    Zod normalise en `boolean` pour le use-case. Défaut `false`
 *    (seuls les sessions actives : `revoked_at IS NULL AND
 *    expires_at > now()`).
 *
 * À respecter :
 *   - Ne JAMAIS exposer `token_hash` dans un schéma de sortie (secret).
 *   - Ne JAMAIS autoriser l'écriture de `user_id`, `token_hash`,
 *     `created_at`, `expires_at` depuis un body HTTP — ces colonnes sont
 *     gérées par le serveur (via `LoginUseCase` + `SessionTokenService`).
 *   - `ip_address` et `user_agent` ne sont jamais fournis par le client ;
 *     ils sont extraits de la requête HTTP par le `LoginUseCase`.
 *   - `includeRevoked` accepte booléen ou `'true'`/`'false'` (query string).
 *
 * Migrations d'origine : 0002_identity
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBooleanString,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Longueur minimale du motif de révocation (`reason`). Cohérent avec
 * les autres DTOs d'audit (motif ≥ 3 chars après trim). Exporté pour
 * cohérence frontend (affichage dans l'UI du formulaire de révocation).
 */
export const SESSION_REVOKE_REASON_MIN: number = 3;

/**
 * Longueur maximale du motif de révocation (`reason`). Cohérent avec
 * les autres DTOs d'audit (motif ≤ 200 chars — même borne que
 * `devices.revocation_reason`, `mfa_factors.revocation_reason`).
 */
export const SESSION_REVOKE_REASON_MAX: number = 200;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source de vérité pour la validation runtime)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtre de `GET /v1/me/sessions`.
 *
 * `includeRevoked` permet de voir l'historique complet des sessions
 * (utile pour l'audit « d'où ai-je été connecté ? »). Défaut : seulement
 * les sessions actives (non révoquées ET non expirées — l'expiration
 * est vérifiée côté SQL via `expires_at > now()`).
 */
export const ListSessionsQuerySchema = z
  .object({
    /**
     * Inclure les sessions révoquées et expirées (historique complet).
     * Défaut `false` (seules les sessions actives). Accepte `boolean`
     * ou `'true'`/`'false'` (transform → boolean).
     */
    includeRevoked: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/me/sessions`.
 */
export type ListSessionsQuery = z.infer<typeof ListSessionsQuerySchema>;

/**
 * Corps de `DELETE /v1/me/sessions/:id` (revoke one) et
 * `DELETE /v1/me/sessions` (bulk — revoke all others).
 *
 * Le motif est facultatif mais journalisé dans `revocation_reason`
 * (colonne `user_sessions.revocation_reason`) et dans `audit_events`
 * (action `auth.session.revoked`).
 *
 * ⚠️ **Pour le bulk (`DELETE /v1/me/sessions`)** — la session courante
 *    (`ctx.sessionId`) est TOUJOURS exclue de la révocation en masse.
 *    Sinon le client se déconnecterait lui-même et ne pourrait pas
 *    lire la réponse. Le service garantit cette exclusion (pas de
 *    champ pour la contourner).
 */
export const RevokeSessionSchema = z
  .object({
    /**
     * Motif de révocation (3–200 chars). Journalisé pour l'audit.
     * Omis = pas de motif (l'audit conserve un `reason: null`).
     */
    reason: z
      .string()
      .trim()
      .min(SESSION_REVOKE_REASON_MIN)
      .max(SESSION_REVOKE_REASON_MAX)
      .optional(),
  })
  .strict();

/**
 * Type inféré du corps des 2 endpoints de révocation.
 */
export type RevokeSessionDto = z.infer<typeof RevokeSessionSchema>;

/**
 * Sélection ou désélection de l'organisation active pour la session courante.
 */
export const SetCurrentOrganizationSchema = z
  .object({
    organizationId: z.uuid().nullable(),
  })
  .strict();

export type SetCurrentOrganizationDto = z.infer<
  typeof SetCurrentOrganizationSchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody` / `@ApiResponse` et la génération OpenAPI
// (frontend devs → Swagger UI, SDK auto-généré).

/**
 * Réponse publique d'une session — **sans `token_hash`**.
 *
 * ⚠️ **`isCurrent` est CALCULÉ côté service, PAS stocké en DB** — la
 *    valeur est dérivée à la volée par `SessionsService.list()` en
 *    comparant `session.id` avec `ctx.sessionId`. Le frontend utilise
 *    ce flag pour distinguer « cette session » des autres (permet
 *    d'empêcher un « logout de cette session » accidentel via un
 *    bouton désactivé).
 *
 * ⚠️ **`type: String` sur les 6 champs nullables** — sans ça,
 *    `openapi-typescript` génère `Record<string, never>` (bug de
 *    réflexion `@nestjs/swagger` sur `string | null`). Ces champs
 *    apparaissent dans TOUS les endpoints qui retournent une session
 *    (login, mfa, refresh, list) — le fix bénéficie à tous.
 */
export class SessionResponseDto {
  /**
   * UUID de la session.
   */
  @ApiProperty({
    description: 'UUID de la session.',
    format: 'uuid',
    example: '11111111-1111-4111-8111-111111111111',
  })
  id!: string;

  /**
   * Adresse IP de la session (extraite de la requête par le
   * `LoginUseCase`, jamais fournie par le client). `null` si le
   * proxy/load-balancer ne transmet pas `X-Forwarded-For`.
   */
  @ApiPropertyOptional({
    description:
      'Adresse IP de la session (extraite de la requête par le ' +
      '`LoginUseCase`, jamais fournie par le client). `null` si le ' +
      'proxy/load-balancer ne transmet pas `X-Forwarded-For`.',
    nullable: true,
    type: String,
    example: '203.0.113.7',
  })
  ipAddress!: string | null;

  /**
   * User-Agent de la session (tronqué à 512 chars par la DB). `null`
   * si absent.
   */
  @ApiPropertyOptional({
    description:
      'User-Agent de la session (tronqué à 512 chars par la DB). ' +
      '`null` si absent de la requête.',
    nullable: true,
    type: String,
    example: 'Mozilla/5.0 (Macintosh…',
  })
  userAgent!: string | null;

  /**
   * Date et heure de création de la session (UTC, ISO 8601).
   */
  @ApiProperty({
    description: 'Date et heure de création de la session (UTC).',
    format: 'date-time',
    example: '2026-06-01T10:00:00.000Z',
  })
  createdAt!: string;

  /**
   * Date et heure de la dernière activité (UTC, ISO 8601). Mise à jour
   * à chaque requête authentifiée (throttlé à 1 min côté
   * `SessionGuard`).
   */
  @ApiProperty({
    description:
      'Date et heure de la dernière activité (UTC). Mise à jour à ' +
      'chaque requête authentifiée (throttlé à 1 min côté ' +
      '`SessionGuard`).',
    format: 'date-time',
    example: '2026-06-02T08:00:00.000Z',
  })
  lastSeenAt!: string;

  /**
   * Date et heure d'expiration (UTC, ISO 8601). Calculée à la création
   * (`now() + ttlSeconds`), prolongée par `POST /v1/auth/refresh`.
   */
  @ApiProperty({
    description:
      'Date et heure d’expiration (UTC). Calculée à la création ' +
      '(`now() + ttlSeconds`), prolongée par `POST /v1/auth/refresh`.',
    format: 'date-time',
    example: '2026-06-03T08:00:00.000Z',
  })
  expiresAt!: string;

  /**
   * Date de révocation (UTC). `null` tant que la session est active.
   */
  @ApiPropertyOptional({
    description:
      'Date de révocation (UTC). `null` tant que la session est active.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  revokedAt!: string | null;

  /**
   * Motif de la révocation (3–200 chars). `null` tant que la session
   * est active, ou si l'utilisateur n'a pas fourni de motif.
   */
  @ApiPropertyOptional({
    description:
      'Motif de la révocation (3–200 chars). `null` tant que la session ' +
      'est active, ou si l’utilisateur n’a pas fourni de motif.',
    nullable: true,
    type: String,
    example: 'user_logout',
  })
  revocationReason!: string | null;

  /**
   * UUID de l'appareil associé (FK `devices.id`). `null` si la session
   * n'a pas été créée via un device enregistré.
   */
  @ApiPropertyOptional({
    description:
      'UUID de l’appareil associé (FK `devices.id`). `null` si la ' +
      'session n’a pas été créée via un device enregistré.',
    nullable: true,
    type: String,
    format: 'uuid',
  })
  deviceId!: string | null;

  /**
   * UUID de l'organisation d'où provient la session (login via
   * `<slug>.guc.cm`). Purement informatif — n'accorde aucun droit
   * (les permissions viennent de `v_user_effective_permissions`).
   */
  @ApiPropertyOptional({
    description:
      'UUID de l’organisation d’où provient la session (login via ' +
      '`<slug>.guc.cm`). Purement informatif — n’accorde aucun droit ' +
      '(les permissions viennent de `v_user_effective_permissions`).',
    nullable: true,
    type: String,
    format: 'uuid',
  })
  organizationId!: string | null;

  /**
   * Pays fiscal actif pour cette session. `null` signifie le périmètre
   * supranational. Une affectation limitée à un pays est imposée côté base.
   */
  @ApiPropertyOptional({
    description:
      'Pays fiscal actif pour cette session. `null` signifie le périmètre ' +
      'supranational; une affectation limitée à un pays est imposée côté base.',
    type: String,
    nullable: true,
    example: 'CM',
  })
  taxCountryCode!: string | null;

  /**
   * Vrai pour la session qui a émis la requête (calculé côté service
   * en comparant `session.id` avec `ctx.sessionId`). `false` pour
   * toutes les autres. Le frontend l'utilise pour distinguer « cette
   * session » et désactiver le bouton de révocation.
   */
  @ApiProperty({
    description:
      'Vrai pour la session qui a émis la requête (calculé côté service ' +
      'en comparant `session.id` avec `ctx.sessionId`). `false` pour ' +
      'toutes les autres. Le frontend l’utilise pour distinguer « cette ' +
      'session » et désactiver le bouton de révocation.',
    example: true,
  })
  isCurrent!: boolean;
}

/**
 * Corps optionnel des 2 endpoints de révocation.
 *
 * Miroir de `RevokeSessionSchema` pour Swagger. Les décorateurs
 * class-validator servent UNIQUEMENT à la doc OpenAPI — la validation
 * runtime est faite par le schéma Zod via `ZodValidationPipe`.
 */
export class RevokeSessionRequest {
  /**
   * Motif journalisé dans `user_sessions.revocation_reason` et
   * `audit_events`. Omis = pas de motif.
   */
  @ApiPropertyOptional({
    description:
      'Motif journalisé dans `user_sessions.revocation_reason` et ' +
      '`audit_events`. Omis = pas de motif.',
    example: 'user_logout_other_devices',
    minLength: SESSION_REVOKE_REASON_MIN,
    maxLength: SESSION_REVOKE_REASON_MAX,
  })
  @IsOptional()
  @IsString()
  @MinLength(SESSION_REVOKE_REASON_MIN)
  @MaxLength(SESSION_REVOKE_REASON_MAX)
  reason?: string;
}

export class SetCurrentOrganizationRequest {
  @ApiProperty({
    description:
      'UUID de l’organisation à associer à la session courante, ou null ' +
      'pour désassocier toute organisation.',
    type: String,
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  organizationId!: string | null;
}

/**
 * Filtre de liste — uniquement pour la doc OpenAPI.
 *
 * Miroir de `ListSessionsQuerySchema` pour Swagger.
 */
export class ListSessionsQueryDto {
  /**
   * Inclure les sessions révoquées et expirées (historique complet).
   * Défaut `false` (seules les sessions actives).
   */
  @ApiPropertyOptional({
    description:
      'Inclure les sessions révoquées et expirées (historique complet). ' +
      'Défaut `false` (seules les sessions actives : `revoked_at IS NULL ' +
      'AND expires_at > now()`).',
    enum: ['true', 'false'],
    default: 'false',
    example: 'false',
  })
  @IsOptional()
  @IsBooleanString()
  includeRevoked?: string;
}
