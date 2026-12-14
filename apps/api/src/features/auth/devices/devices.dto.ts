/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator (OpenAPI)
 * de la table `devices`. Aucune logique métier — les CHECK de la base
 * restent la référence, ces schémas refusent plus tôt.
 *
 * Dépend de :
 *   - `zod`
 *   - `@nestjs/swagger`
 *   - `class-validator`
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Particularité : `devices` est **user-scoped** (FK `user_id`), pas
 * org-scoped. Aucun `organization_id`, aucun `row_version`, aucun
 * `updated_at` — seuls `created_at`, `last_seen_at`, `revoked_at`.
 *
 * À respecter :
 *   - `push_token_reference` n'est **jamais** exposé dans
 *     `DeviceResponseDto` (secret interne — vault key ou jeton opaque).
 *     Un booléen `pushEnabled` suffit au frontend.
 *   - `platform` : `web | android | ios | desktop` (CHECK
 *     `devices_platform_check`). **Immuable** après création — changer
 *     de plateforme = nouveau device (un mobile reste un mobile).
 *   - `label` : 0–120 caractères (CHECK `devices_label_check`).
 *   - `appVersion` : 0–40 caractères (CHECK `devices_app_version_check`).
 *   - **Limite** : `DEVICE_LIMIT_PER_USER` devices actifs par
 *     utilisateur (contrainte métier, pas DB — vérifiée dans
 *     `DevicesService.register()`).
 *   - **PATCH ≠ heartbeat** : `PATCH /:id` modifie la config ;
 *     `POST /:id/heartbeat` met à jour `last_seen_at`. Ne pas confondre
 *     les deux.
 *
 * ⚠️ **`type: String` sur les champs `string | null`** — indispensable
 *    pour que `@nestjs/swagger` génère `{ type: "string", nullable: true }`
 *    au lieu de `{ nullable: true }` (qui devient `Record<string, never>`
 *    dans `openapi.json` puis dans `@workspace/contracts`). Tous les
 *    champs nullables (`label`, `appVersion`, `revokedAt`,
 *    `pushTokenReference` sur Update) portent explicitement
 *    `type: String`.
 *
 * Migrations d'origine : 0002_identity, 0019_channels_security
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBooleanString,
  IsIn,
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
 * Plateformes supportées — alignées sur `devices_platform_check`
 * (migration 0001). Toute évolution du CHECK doit être répercutée ici.
 */
export const DEVICE_PLATFORMS: readonly ['web', 'android', 'ios', 'desktop'] = [
  'web',
  'android',
  'ios',
  'desktop',
] as const;

/**
 * Type union des plateformes de device. Dérivé de `DEVICE_PLATFORMS` —
 * un ajout dans le tuple propage automatiquement le type.
 */
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

/**
 * Nombre maximal de devices **actifs** par utilisateur.
 *
 * Contrainte métier, pas contrainte DB. Justifications :
 *   - Empêche un client buggé (boucle de POST) de créer 1000 devices ;
 *   - Empêche un attaquant de spammer les notifications push ;
 *   - Aligne la liste UI sur une taille exploitable (pas de pagination
 *     nécessaire).
 *
 * À relever si un besoin légitime (kiosque, IoT) émerge.
 */
export const DEVICE_LIMIT_PER_USER: number = 10;

/**
 * Longueur max du label (CHECK `devices_label_check`). Exporté pour
 * cohérence avec les autres DTOs (le frontend peut afficher la
 * limite dans l'UI du formulaire).
 */
export const DEVICE_LABEL_MAX: number = 120;

/**
 * Longueur max de `app_version` (CHECK `devices_app_version_check`).
 * Exporté pour cohérence avec les autres DTOs.
 */
export const DEVICE_APP_VERSION_MAX: number = 40;

/**
 * Longueur max d'une référence push (choix interne — vault keys
 * courtes). Non exposé au client (le client ne voit que
 * `pushEnabled: boolean`).
 */
const MAX_PUSH_REFERENCE_LENGTH: number = 500;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source de vérité pour la validation runtime)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/me/devices`.
 *
 * Appelé par le client au démarrage / après login, ou à la première
 * ouverture d'un appareil neuf. Un même utilisateur peut avoir plusieurs
 * devices actifs (téléphone + tablette + navigateur).
 *
 * ⚠️ Pas d'upsert : si le client veut rafraîchir un device existant, il
 *    doit **stocker `id` localement** et utiliser `PATCH /v1/me/devices/:id`.
 *    Le `POST` crée toujours — la limite `DEVICE_LIMIT_PER_USER` protège
 *    contre l'abus.
 */
export const RegisterDeviceSchema = z
  .object({
    /**
     * Plateforme de l'appareil (`web` | `android` | `ios` | `desktop`).
     * **Immuable après création** — changer de plateforme = nouveau
     * device (un mobile reste un mobile).
     */
    platform: z.enum(DEVICE_PLATFORMS),
    /**
     * Libellé utilisateur (ex. « Téléphone perso »). 0–120 chars après
     * trim. Optionnel — `null` côté réponse si non fourni.
     */
    label: z
      .string()
      .trim()
      .max(DEVICE_LABEL_MAX, 'Libellé trop long (max 120 caractères)')
      .optional(),
    /**
     * Version de l'application cliente (ex. `1.4.2`). 0–40 chars
     * après trim. Optionnel.
     */
    appVersion: z
      .string()
      .trim()
      .max(DEVICE_APP_VERSION_MAX, 'Version trop longue (max 40 caractères)')
      .optional(),
    /**
     * Référence opaque vers le jeton push (vault key ou jeton opaque).
     * **Jamais** exposée au frontend — un booléen `pushEnabled` suffit.
     * Optionnel — `null` = pas de push configurées pour ce device.
     */
    pushTokenReference: z
      .string()
      .trim()
      .min(1)
      .max(MAX_PUSH_REFERENCE_LENGTH)
      .optional(),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/me/devices`.
 */
export type RegisterDeviceDto = z.infer<typeof RegisterDeviceSchema>;

/**
 * Corps de `PATCH /v1/me/devices/:id`.
 *
 * Permet de :
 *   - mettre à jour le libellé (`label`)
 *   - mettre à jour la version (`appVersion`)
 *   - rafraîchir ou effacer la référence push (`pushTokenReference`)
 *
 * ⚠️ **`last_seen_at` n'est PAS bumpé par PATCH** — utiliser
 *    `POST /:id/heartbeat` pour signaler une activité. Changer un
 *    libellé n'est pas une activité.
 *
 * ⚠️ **`platform` n'est PAS modifiable** — un mobile reste un mobile.
 *    Changer de plateforme = nouveau device.
 *
 * Passer `null` sur un champ efface la colonne (utile pour retirer la
 * référence push sans supprimer le device).
 */
export const UpdateDeviceSchema = z
  .object({
    /**
     * Nouveau libellé (0–120 chars). `null` efface la valeur. Omis =
     * pas d'UPDATE.
     */
    label: z.string().trim().max(DEVICE_LABEL_MAX).nullable().optional(),
    /**
     * Nouvelle version d'app (0–40 chars). `null` efface la valeur.
     * Omis = pas d'UPDATE.
     */
    appVersion: z
      .string()
      .trim()
      .max(DEVICE_APP_VERSION_MAX)
      .nullable()
      .optional(),
    /**
     * Nouvelle référence push (1–500 chars). `null` désactive les push
     * pour ce device. Omis = pas d'UPDATE.
     */
    pushTokenReference: z
      .string()
      .trim()
      .min(1)
      .max(MAX_PUSH_REFERENCE_LENGTH)
      .nullable()
      .optional(),
  })
  .strict();

/**
 * Type inféré du corps de `PATCH /v1/me/devices/:id`.
 */
export type UpdateDeviceDto = z.infer<typeof UpdateDeviceSchema>;

/**
 * Corps de `POST /v1/me/devices/:id/heartbeat`.
 *
 * Signal d'activité (à envoyer au démarrage d'app ou au retour au
 * premier plan). Sans body, le serveur met simplement
 * `last_seen_at = now()` (throttlé à 1 min côté repository).
 *
 * `appVersion` est optionnel — si fourni ET différent de la valeur
 * stockée, il est mis à jour dans le même appel (le client n'a pas
 * besoin d'un PATCH séparé).
 */
export const HeartbeatDeviceSchema = z
  .object({
    /**
     * Version applicative constatée (0–40 chars). Si fournie ET
     * différente de la valeur stockée, mise à jour dans le même appel.
     * Omis = pas de check de version.
     */
    appVersion: z.string().trim().max(DEVICE_APP_VERSION_MAX).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `POST /v1/me/devices/:id/heartbeat`.
 */
export type HeartbeatDeviceDto = z.infer<typeof HeartbeatDeviceSchema>;

/**
 * Corps de `DELETE /v1/me/devices/:id`.
 *
 * Révoque un device (soft-delete via `revoked_at`). Les sessions
 * actives sur ce device sont révoquées en cascade.
 */
export const RevokeDeviceSchema = z
  .object({
    /**
     * Motif de révocation (3–200 chars). Journalisé dans
     * `revocation_reason` pour l'audit. Omis = pas de motif.
     */
    reason: z.string().trim().min(3).max(200).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `DELETE /v1/me/devices/:id`.
 */
export type RevokeDeviceDto = z.infer<typeof RevokeDeviceSchema>;

/**
 * Corps de `DELETE /v1/me/devices` (bulk — « tout révoquer sauf le
 * device courant »).
 *
 * Le device courant est déduit de `ctx.sessionId` (session qui émet la
 * requête). Si cette session n'a pas de `device_id` associé, l'appel
 * échoue avec 400 `auth.device_current_unknown` — impossible de
 * savoir quel device exclure.
 */
export const RevokeAllExceptCurrentSchema = z
  .object({
    /**
     * Motif de révocation (3–200 chars). Journalisé dans
     * `revocation_reason` pour l'audit. Omis = pas de motif.
     */
    reason: z.string().trim().min(3).max(200).optional(),
  })
  .strict();

/**
 * Type inféré du corps de `DELETE /v1/me/devices` (bulk).
 */
export type RevokeAllExceptCurrentDto = z.infer<
  typeof RevokeAllExceptCurrentSchema
>;

/**
 * Filtre de `GET /v1/me/devices`.
 *
 * ⚠️ **`includeRevoked` accepte `boolean` ou `'true'`/`'false'`** —
 *    la query HTTP arrive toujours en string. Le transform normalise
 *    en boolean pour le use-case, avec défaut `false` (seuls les
 *    devices actifs).
 */
export const ListDevicesQuerySchema = z
  .object({
    /**
     * Inclure les devices révoqués (historique). Défaut `false` (seuls
     * les actifs). Accepte `boolean` ou `'true'`/`'false'` (transform
     * → boolean).
     */
    includeRevoked: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),
    /**
     * Filtrer par plateforme (`web` | `android` | `ios` | `desktop`).
     * Omis = toutes les plateformes.
     */
    platform: z.enum(DEVICE_PLATFORMS).optional(),
  })
  .strict();

/**
 * Type inféré des query params de `GET /v1/me/devices`.
 */
export type ListDevicesQuery = z.infer<typeof ListDevicesQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (uniquement pour OpenAPI)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse publique d'un appareil.
 *
 * ⚠️ Ne contient AUCUN champ sensible : pas de `pushTokenReference`.
 *    Un booléen `pushEnabled` indique si des push sont configurées.
 *
 * ⚠️ **`type: String` sur les propriétés nullables** — sans ça,
 *    `openapi-typescript` génère `Record<string, never>` (bug de
 *    réflexion `@nestjs/swagger` sur `string | null`).
 */
export class DeviceResponseDto {
  /**
   * UUID du device.
   */
  @ApiProperty({
    description: 'UUID du device.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * Plateforme de l'appareil (web | android | ios | desktop).
   * Immuable après création.
   */
  @ApiProperty({
    description:
      'Plateforme de l’appareil. **Immuable** après création — ' +
      'changer de plateforme = nouveau device.',
    enum: DEVICE_PLATFORMS,
    example: 'android',
  })
  platform!: DevicePlatform;

  /**
   * Libellé utilisateur (ex. « Téléphone perso »). `null` si non fourni.
   */
  @ApiPropertyOptional({
    description:
      'Libellé utilisateur (ex. « Téléphone perso »). `null` si non fourni.',
    nullable: true,
    type: String,
    example: 'Téléphone perso',
  })
  label!: string | null;

  /**
   * User-Agent de la session la plus récemment active sur cet appareil.
   * Indication fournie par le navigateur, sans valeur d'authentification.
   */
  @ApiProperty({
    description:
      'User-Agent de la session la plus récemment active sur cet appareil. ' +
      'Valeur indicative fournie par le navigateur, sans valeur d’authentification.',
    nullable: true,
    type: String,
    example:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  })
  userAgent!: string | null;

  /**
   * Version de l'application cliente. `null` si non fournie.
   */
  @ApiPropertyOptional({
    description: 'Version de l’application cliente. `null` si non fournie.',
    nullable: true,
    type: String,
    example: '1.4.2',
  })
  appVersion!: string | null;

  /**
   * Vrai si une référence push est associée à ce device.
   */
  @ApiProperty({
    description: 'Vrai si une référence push est associée à ce device.',
    example: true,
  })
  pushEnabled!: boolean;

  /**
   * Vrai si ce device est celui de la session qui émet la requête.
   * Permet au frontend de distinguer « cet appareil » des autres.
   * Toujours `false` si la session courante n'a pas de device associé.
   */
  @ApiProperty({
    description:
      'Vrai si ce device est celui de la session qui émet la requête. ' +
      'Permet au frontend de distinguer « cet appareil » des autres. ' +
      'Toujours `false` si la session courante n’a pas de device associé.',
    example: false,
  })
  isCurrent!: boolean;

  /**
   * Nombre de sessions actives (non révoquées) sur ce device.
   */
  @ApiProperty({
    description: 'Nombre de sessions actives (non révoquées) sur ce device.',
    example: 2,
  })
  activeSessionsCount!: number;

  /**
   * Âge en jours du device (depuis `created_at`). Indicateur de
   * vétusté affiché par le frontend.
   */
  @ApiProperty({
    description:
      'Âge en jours du device (depuis `created_at`). Indicateur de ' +
      'vétusté affiché par le frontend.',
    example: 45,
  })
  ageInDays!: number;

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
   * Date et heure de la dernière activité (UTC, ISO 8601). Mise à jour
   * par `POST /:id/heartbeat` (throttlé à 1 min).
   */
  @ApiProperty({
    description:
      'Date et heure de la dernière activité (UTC). Mise à jour par ' +
      '`POST /:id/heartbeat` (throttlé à 1 min).',
    format: 'date-time',
    example: '2026-02-28T14:30:00.000Z',
  })
  lastSeenAt!: string;

  /**
   * Date de révocation (UTC). `null` tant que le device est actif.
   */
  @ApiPropertyOptional({
    description:
      'Date de révocation (UTC). `null` tant que le device est actif.',
    nullable: true,
    type: String,
    format: 'date-time',
  })
  revokedAt!: string | null;
}

/**
 * Réponse de `DELETE /v1/me/devices` (bulk — « tout révoquer sauf le
 * device courant »).
 *
 * Compteurs de révocation en cascade :
 *   - `revokedDevices` — nombre de devices révoqués (hors courant) ;
 *   - `revokedSessions` — nombre de sessions révoquées en cascade.
 */
export class RevokeAllResponseDto {
  /**
   * Nombre de devices révoqués (hors device courant).
   */
  @ApiProperty({
    description: 'Nombre de devices révoqués (hors device courant).',
    example: 3,
  })
  revokedDevices!: number;

  /**
   * Nombre de sessions révoquées en cascade.
   */
  @ApiProperty({
    description: 'Nombre de sessions révoquées en cascade.',
    example: 5,
  })
  revokedSessions!: number;
}

/**
 * Corps OpenAPI de `POST /v1/me/devices`.
 *
 * Miroir de `RegisterDeviceSchema` pour Swagger. Les décorateurs
 * class-validator servent UNIQUEMENT à la doc OpenAPI — la validation
 * runtime est faite par le schéma Zod via `ZodValidationPipe`.
 */
export class RegisterDeviceRequest {
  /**
   * Plateforme — non modifiable après création.
   */
  @ApiProperty({
    enum: DEVICE_PLATFORMS,
    example: 'android',
    description: 'Plateforme — non modifiable après création.',
  })
  @IsIn(DEVICE_PLATFORMS, { message: 'Plateforme invalide' })
  platform!: DevicePlatform;

  /**
   * Libellé du device (max 120 caractères).
   */
  @ApiPropertyOptional({
    description: 'Libellé du device (max 120 caractères).',
    example: 'Téléphone perso',
    maxLength: DEVICE_LABEL_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(DEVICE_LABEL_MAX)
  label?: string;

  /**
   * Version de l'application cliente.
   */
  @ApiPropertyOptional({
    description: "Version de l'application cliente.",
    example: '1.4.2',
    maxLength: DEVICE_APP_VERSION_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(DEVICE_APP_VERSION_MAX)
  appVersion?: string;

  /**
   * Référence opaque vers le jeton push. En production : clé de coffre
   * (`vault://fcm/…`). Jamais le jeton en clair.
   */
  @ApiPropertyOptional({
    description:
      'Référence opaque vers le jeton push. En production : clé de ' +
      'coffre (`vault://fcm/…`). Jamais le jeton en clair.',
    maxLength: MAX_PUSH_REFERENCE_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_PUSH_REFERENCE_LENGTH)
  pushTokenReference?: string;
}

/**
 * Corps OpenAPI de `PATCH /v1/me/devices/:id`.
 *
 * Miroir de `UpdateDeviceSchema` pour Swagger. Les champs nullables
 * (`label`, `appVersion`, `pushTokenReference`) portent
 * `type: String` — même raison que pour `DeviceResponseDto`.
 */
export class UpdateDeviceRequest {
  /**
   * Libellé (null pour effacer).
   */
  @ApiPropertyOptional({
    description: 'Libellé (null pour effacer).',
    example: 'Téléphone perso',
    maxLength: DEVICE_LABEL_MAX,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(DEVICE_LABEL_MAX)
  label?: string | null;

  /**
   * Version de l'app (null pour effacer).
   */
  @ApiPropertyOptional({
    description: "Version de l'app (null pour effacer).",
    example: '1.5.0',
    maxLength: DEVICE_APP_VERSION_MAX,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(DEVICE_APP_VERSION_MAX)
  appVersion?: string | null;

  /**
   * Référence push (null pour désactiver).
   */
  @ApiPropertyOptional({
    description: 'Référence push (null pour désactiver).',
    maxLength: MAX_PUSH_REFERENCE_LENGTH,
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_PUSH_REFERENCE_LENGTH)
  pushTokenReference?: string | null;
}

/**
 * Corps OpenAPI de `POST /v1/me/devices/:id/heartbeat`.
 */
export class HeartbeatDeviceRequest {
  /**
   * Version applicative constatée (si différente de la version
   * enregistrée).
   */
  @ApiPropertyOptional({
    description:
      'Version applicative constatée (si différente de la version enregistrée).',
    example: '1.5.1',
    maxLength: DEVICE_APP_VERSION_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(DEVICE_APP_VERSION_MAX)
  appVersion?: string;
}

/**
 * Corps OpenAPI de `DELETE /v1/me/devices/:id`.
 */
export class RevokeDeviceRequest {
  /**
   * Motif (journalisé dans `revocation_reason`).
   */
  @ApiPropertyOptional({
    description: 'Motif (journalisé dans `revocation_reason`).',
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
 * Corps OpenAPI de `DELETE /v1/me/devices` (bulk — « tout révoquer
 * sauf le device courant »).
 */
export class RevokeAllExceptCurrentRequest {
  /**
   * Motif (journalisé dans `revocation_reason`).
   */
  @ApiPropertyOptional({
    description: 'Motif (journalisé dans `revocation_reason`).',
    example: 'Perte de plusieurs appareils',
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
 * Filtre OpenAPI de `GET /v1/me/devices`.
 */
export class ListDevicesQueryDto {
  /**
   * Inclure les devices révoqués (historique).
   */
  @ApiPropertyOptional({
    description: 'Inclure les devices révoqués (historique).',
    example: 'false',
  })
  @IsOptional()
  @IsBooleanString()
  includeRevoked?: string;

  /**
   * Filtrer par plateforme.
   */
  @ApiPropertyOptional({
    description: 'Filtrer par plateforme.',
    enum: DEVICE_PLATFORMS,
  })
  @IsOptional()
  @IsIn(DEVICE_PLATFORMS)
  platform?: DevicePlatform;
}
