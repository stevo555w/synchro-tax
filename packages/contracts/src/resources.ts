// ⚠️  FICHIER AUTO-GÉNÉRÉ — ne pas éditer manuellement.
// Source     : packages/contracts/openapi.json
// Générateur : packages/contracts/scripts/generate.ts
// Régénérer  : pnpm contracts:all
//
// Contient :
//   1. Tous les schémas OpenAPI, ré-exportés à plat et groupés par domaine
//   2. Tous les enums extraits des propriétés de schémas
//   3. Pour chaque opération : Query / PathParams / Header / Body / Response
//
// Exemples :
//   import type {
//     UserResponse,                                  // schéma
//     ConsentStatusItemDtoStatus,                    // enum extrait
//     AuthControllerLoginEndpointBody,               // body d'un endpoint
//     AuthControllerLoginEndpointResponse,           // réponse d'un endpoint
//     AccountingEntriesControllerListQuery,          // query params
//     InvitationsPublicControllerAcceptPathParams,   // path params
//   } from '@guc/contracts';

import type { components, operations, paths } from './api.js';

type S = components['schemas'];
type O = operations;

export type { components, operations, paths };

// ═════════════════════════════════════════════════════════════
// 1. SCHEMAS
// ═════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────
// ME — profil, sessions, MFA factors, devices, consents
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `code` (obligatoire) : Code TOTP à 6 chiffres généré par l’authenticator.; type: string
 */
export type ConfirmTotpRequest = S['ConfirmTotpRequest'];
/**
 * Propriétés :
 * - `documentVersion` (obligatoire) : Version du document accepté.; type: string
 * - `acceptedAt` (obligatoire) : format: date-time; type: string
 */
export type ConsentHistoryEntryDto = S['ConsentHistoryEntryDto'];
/**
 * Propriétés :
 * - `consent` (obligatoire) : type: string; values: terms_of_use, personal_data_processing
 * - `currentVersion` (obligatoire) : Version attendue par l’application pour ce type de consentement. Définie côté serveur (config) — jamais fournie par le client.; type: string
 * - `latestAcceptedVersion` (facultative) : Dernière version effectivement acceptée. `null` si aucune acceptation n’a été enregistrée.; type: string; nullable
 * - `latestAcceptedAt` (facultative) : Date et heure de la dernière acceptation enregistrée (UTC). `null` si aucun consentement n’a encore été accepté.; format: date-time; type: string; nullable
 * - `status` (obligatoire) : Statut calculé : `up_to_date` (à jour), `pending_renewal` (version antérieure acceptée), `never_accepted` (aucune acceptation).; type: string; values: up_to_date, pending_renewal, never_accepted
 * - `history` (obligatoire) : Historique complet des acceptations (ordre chronologique inverse).; type: array
 */
export type ConsentStatusItemDto = S['ConsentStatusItemDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du device.; format: uuid; type: string
 * - `platform` (obligatoire) : Plateforme de l’appareil. **Immuable** après création — changer de plateforme = nouveau device.; type: string; values: web, android, ios, desktop
 * - `label` (facultative) : Libellé utilisateur (ex. « Téléphone perso »). `null` si non fourni.; type: string; nullable
 * - `userAgent` (obligatoire) : User-Agent de la session la plus récemment active sur cet appareil. Valeur indicative fournie par le navigateur, sans valeur d’authentification.; type: string; nullable
 * - `appVersion` (facultative) : Version de l’application cliente. `null` si non fournie.; type: string; nullable
 * - `pushEnabled` (obligatoire) : Vrai si une référence push est associée à ce device.; type: boolean
 * - `isCurrent` (obligatoire) : Vrai si ce device est celui de la session qui émet la requête. Permet au frontend de distinguer « cet appareil » des autres. Toujours `false` si la session courante n’a pas de device associé.; type: boolean
 * - `activeSessionsCount` (obligatoire) : Nombre de sessions actives (non révoquées) sur ce device.; type: number
 * - `ageInDays` (obligatoire) : Âge en jours du device (depuis `created_at`). Indicateur de vétusté affiché par le frontend.; type: number
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `lastSeenAt` (obligatoire) : Date et heure de la dernière activité (UTC). Mise à jour par `POST /:id/heartbeat` (throttlé à 1 min).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date de révocation (UTC). `null` tant que le device est actif.; format: date-time; type: string; nullable
 */
export type DeviceResponseDto = S['DeviceResponseDto'];
/**
 * Propriétés :
 * - `label` (facultative) : Libellé du facteur (affiché dans la liste des facteurs). Ex. « Google Authenticator », « 1Password ».; type: string
 */
export type EnrollTotpRequest = S['EnrollTotpRequest'];
/**
 * Propriétés :
 * - `factorId` (obligatoire) : UUID du facteur créé (à passer à `POST /:id/confirm` pour valider le premier code TOTP).; format: uuid; type: string
 * - `otpauthUri` (obligatoire) : URI otpauth:// à convertir en QR code par le frontend.; type: string
 * - `secret` (obligatoire) : Secret base32 — à afficher uniquement sous forme de QR code. Jamais loggé, jamais stocké côté client au-delà de la session.; type: string
 * - `recoveryCodes` (obligatoire) : Codes de secours à usage unique — affichés une seule fois, l’utilisateur doit les conserver hors ligne.; type: array
 */
export type EnrollTotpResponseDto = S['EnrollTotpResponseDto'];
/**
 * Propriétés :
 * - `appVersion` (facultative) : Version applicative constatée (si différente de la version enregistrée).; type: string
 */
export type HeartbeatDeviceRequest = S['HeartbeatDeviceRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 */
export type ListConsentsResponseDto = S['ListConsentsResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du facteur MFA.; format: uuid; type: string
 * - `kind` (obligatoire) : Type de facteur. `totp` est le seul implémenté en Phase 3. `sms`, `email`, `webauthn` sont réservés.; type: string; values: totp, sms, email, webauthn
 * - `label` (facultative) : Libellé utilisateur (ex. « Google Authenticator »). `null` si non fourni à l’enrôlement.; type: string; nullable
 * - `confirmedAt` (facultative) : Date de confirmation. `null` = enrôlement en cours, pas encore validé par un premier code.; format: date-time; type: string; nullable
 * - `lastUsedAt` (facultative) : Date de dernière utilisation (UTC). `null` = jamais utilisé depuis confirmation.; format: date-time; type: string; nullable
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date de révocation (UTC). `null` tant que le facteur est actif.; format: date-time; type: string; nullable
 */
export type MfaFactorResponseDto = S['MfaFactorResponseDto'];
/**
 * Propriétés :
 * - `consent` (obligatoire) : Type de consentement enregistré.; type: string; values: terms_of_use, personal_data_processing
 * - `documentVersion` (obligatoire) : Version du document accepté (affichée à l’utilisateur). Doit correspondre à la version courante affichée par l’UI.; type: string
 */
export type RecordConsentRequest = S['RecordConsentRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `consent` (obligatoire) : type: string; values: terms_of_use, personal_data_processing
 * - `documentVersion` (obligatoire) : type: string
 * - `acceptedAt` (obligatoire) : format: date-time; type: string
 * - `idempotent` (obligatoire) : Vrai si l’acceptation existait déjà (aucune nouvelle ligne créée). Le client peut traiter la réponse comme un succès sans dupliquer son état local.; type: boolean
 */
export type RecordConsentResponseDto = S['RecordConsentResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du code.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `usedAt` (facultative) : Date et heure d’utilisation (UTC). `null` tant que le code n’a pas été utilisé (le code est « disponible »).; format: date-time; type: string; nullable
 */
export type RecoveryCodeMetadataDto = S['RecoveryCodeMetadataDto'];
/**
 * Propriétés :
 * - `remaining` (obligatoire) : Codes non utilisés restants.; type: number
 * - `total` (obligatoire) : Nombre total de codes générés (utilisés + restants).; type: number
 * - `codes` (obligatoire) : Métadonnées des codes (sans le code en clair — jamais exposé après la génération).; type: array
 */
export type RecoveryCodesListResponseDto = S['RecoveryCodesListResponseDto'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif (journalisé dans `audit_events`).; type: string
 */
export type RegenerateRecoveryCodesRequest = S['RegenerateRecoveryCodesRequest'];
/**
 * Propriétés :
 * - `codes` (obligatoire) : Nouveaux codes en clair — à afficher à l’utilisateur, à conserver hors ligne. Ne seront plus jamais récupérables.; type: array
 */
export type RegenerateRecoveryCodesResponseDto = S['RegenerateRecoveryCodesResponseDto'];
/**
 * Propriétés :
 * - `platform` (obligatoire) : Plateforme — non modifiable après création.; type: string; values: web, android, ios, desktop
 * - `label` (facultative) : Libellé du device (max 120 caractères).; type: string
 * - `appVersion` (facultative) : Version de l'application cliente.; type: string
 * - `pushTokenReference` (facultative) : Référence opaque vers le jeton push. En production : clé de coffre (`vault://fcm/…`). Jamais le jeton en clair.; type: string
 */
export type RegisterDeviceRequest = S['RegisterDeviceRequest'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif (journalisé dans `revocation_reason`).; type: string
 */
export type RevokeAllExceptCurrentRequest = S['RevokeAllExceptCurrentRequest'];
/**
 * Propriétés :
 * - `revokedDevices` (obligatoire) : Nombre de devices révoqués (hors device courant).; type: number
 * - `revokedSessions` (obligatoire) : Nombre de sessions révoquées en cascade.; type: number
 */
export type RevokeAllResponseDto = S['RevokeAllResponseDto'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif (journalisé dans `revocation_reason`).; type: string
 */
export type RevokeDeviceRequest = S['RevokeDeviceRequest'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif (journalisé dans `audit_events`).; type: string
 */
export type RevokeMfaFactorRequest = S['RevokeMfaFactorRequest'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif journalisé dans `user_sessions.revocation_reason` et `audit_events`. Omis = pas de motif.; type: string
 */
export type RevokeSessionRequest = S['RevokeSessionRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la session.; format: uuid; type: string
 * - `ipAddress` (facultative) : Adresse IP de la session (extraite de la requête par le `LoginUseCase`, jamais fournie par le client). `null` si le proxy/load-balancer ne transmet pas `X-Forwarded-For`.; type: string; nullable
 * - `userAgent` (facultative) : User-Agent de la session (tronqué à 512 chars par la DB). `null` si absent de la requête.; type: string; nullable
 * - `createdAt` (obligatoire) : Date et heure de création de la session (UTC).; format: date-time; type: string
 * - `lastSeenAt` (obligatoire) : Date et heure de la dernière activité (UTC). Mise à jour à chaque requête authentifiée (throttlé à 1 min côté `SessionGuard`).; format: date-time; type: string
 * - `expiresAt` (obligatoire) : Date et heure d’expiration (UTC). Calculée à la création (`now() + ttlSeconds`), prolongée par `POST /v1/auth/refresh`.; format: date-time; type: string
 * - `revokedAt` (facultative) : Date de révocation (UTC). `null` tant que la session est active.; format: date-time; type: string; nullable
 * - `revocationReason` (facultative) : Motif de la révocation (3–200 chars). `null` tant que la session est active, ou si l’utilisateur n’a pas fourni de motif.; type: string; nullable
 * - `deviceId` (facultative) : UUID de l’appareil associé (FK `devices.id`). `null` si la session n’a pas été créée via un device enregistré.; format: uuid; type: string; nullable
 * - `organizationId` (facultative) : UUID de l’organisation d’où provient la session (login via `<slug>.guc.cm`). Purement informatif — n’accorde aucun droit (les permissions viennent de `v_user_effective_permissions`).; format: uuid; type: string; nullable
 * - `taxCountryCode` (facultative) : Pays fiscal actif pour cette session. `null` signifie le périmètre supranational; une affectation limitée à un pays est imposée côté base.; type: string; nullable
 * - `isCurrent` (obligatoire) : Vrai pour la session qui a émis la requête (calculé côté service en comparant `session.id` avec `ctx.sessionId`). `false` pour toutes les autres. Le frontend l’utilise pour distinguer « cette session » et désactiver le bouton de révocation.; type: boolean
 */
export type SessionResponseDto = S['SessionResponseDto'];
/**
 * Propriétés :
 * - `label` (facultative) : Libellé (null pour effacer).; type: string; nullable
 * - `appVersion` (facultative) : Version de l'app (null pour effacer).; type: string; nullable
 * - `pushTokenReference` (facultative) : Référence push (null pour désactiver).; type: string; nullable
 */
export type UpdateDeviceRequest = S['UpdateDeviceRequest'];
/**
 * Propriétés :
 * - `fullName` (facultative) : Nom complet (2 à 200 caractères, espaces superflus retirés).; type: string
 * - `locale` (facultative) : Code langue ISO 639 (2–3 lettres, doit exister dans `locales`).; type: string
 */
export type UpdateUserRequest = S['UpdateUserRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `fullName` (obligatoire) : type: string
 * - `email` (obligatoire) : Adresse e-mail de l’utilisateur. `null` si le compte a été créé uniquement avec un numéro de téléphone.; format: email; type: string; nullable
 * - `avatarUrl` (obligatoire) : URL de l’avatar de l’utilisateur. `null` si aucun avatar n’a été défini.; format: uri; type: string; nullable
 * - `emailVerifiedAt` (obligatoire) : Date et heure de vérification de l’adresse e-mail (UTC). `null` si aucune adresse e-mail n’a été vérifiée.; format: date-time; type: string; nullable
 * - `phoneE164` (obligatoire) : Numéro de téléphone de l’utilisateur au format E.164. `null` si le compte a été créé uniquement avec une adresse e-mail.; type: string; nullable
 * - `phoneVerifiedAt` (obligatoire) : Date et heure de vérification du numéro de téléphone (UTC). `null` si aucun numéro n’a été vérifié.; format: date-time; type: string; nullable
 * - `status` (obligatoire) : type: string; values: pending_verification, active, locked, disabled, anonymized
 * - `locale` (obligatoire) : type: string
 * - `lastLoginAt` (obligatoire) : Date et heure de la dernière connexion réussie (UTC). `null` si l’utilisateur ne s’est jamais connecté.; format: date-time; type: string; nullable
 * - `createdAt` (obligatoire) : format: date-time; type: string
 * - `updatedAt` (obligatoire) : format: date-time; type: string
 * - `anonymizedAt` (obligatoire) : Date et heure de l’anonymisation RGPD (UTC). `null` tant que le compte n’a pas été anonymisé.; format: date-time; type: string; nullable
 */
export type UserResponse = S['UserResponse'];

// ─────────────────────────────────────────────────────────────
// AUTH — inscription, connexion, MFA, OAuth, mots de passe
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `consent` (obligatoire) : Type de consentement. Les 2 types (terms_of_use + personal_data_processing) doivent être acceptés à l’inscription.; type: string; values: terms_of_use, personal_data_processing
 * - `documentVersion` (obligatoire) : Version du document accepté (ex. `1.0`). Doit correspondre à la version courante — sinon 422 `auth.consent_outdated`.; type: string
 */
export type AcceptedConsentItem = S['AcceptedConsentItem'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liens OAuth actifs (ordre canonique : Google, Facebook, Apple).; type: array
 */
export type ListOAuthIdentitiesResponseDto = S['ListOAuthIdentitiesResponseDto'];
/**
 * Propriétés :
 * - `email` (facultative) : Email du compte (exactement un de `email` / `phoneE164`). Normalisé en minuscules.; format: email; type: string
 * - `phoneE164` (facultative) : Téléphone E.164 (exactement un de `email` / `phoneE164`). Indicatif pays obligatoire.; type: string
 * - `password` (obligatoire) : Mot de passe en clair. En cas de TOTP enrôlé, la réponse est 401 `auth.mfa_required` + `challengeToken` (voir `MfaRequiredResponse`).; type: string
 */
export type LoginRequest = S['LoginRequest'];
/**
 * Propriétés :
 * - `user` (obligatoire) : Utilisateur authentifié (sans champ sensible : pas de `passwordHash`, `failedLoginCount`, `lockedUntil`).
 * - `session` (obligatoire) : Session créée — métadonnées (sans `token_hash`).
 */
export type LoginResponse = S['LoginResponse'];
/**
 * Propriétés :
 * - `user` (obligatoire) : Utilisateur authentifié (sans champ sensible : pas de `passwordHash`, `failedLoginCount`, `lockedUntil`).
 * - `session` (obligatoire) : Session créée — métadonnées (sans `token_hash`).
 * - `organization` (obligatoire) : Contexte de l’organisation cible (slug, nom d’affichage, logo).
 * - `isStaff` (obligatoire) : Vrai si membre staff (accès backoffice complet). Faux sinon.; type: boolean
 * - `isCustomer` (obligatoire) : Vrai si client/fournisseur (accès portail : factures, paiements).; type: boolean
 * - `needsOnboarding` (obligatoire) : Vrai si ni staff ni client — le frontend peut proposer « Rejoindre l’organisation » (`POST /v1/me/business-parties/join`).; type: boolean
 */
export type LoginWithOrganizationResponse = S['LoginWithOrganizationResponse'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif journalisé dans `user_sessions.revocation_reason`. Optionnel.; type: string
 */
export type LogoutRequest = S['LogoutRequest'];
/**
 * Propriétés :
 * - `revoked` (obligatoire) : Vrai si une ligne `user_sessions` a été révoquée. Faux si la session était déjà révoquée/introuvable (idempotence).; type: boolean
 */
export type LogoutResponse = S['LogoutResponse'];
/**
 * Propriétés :
 * - `challengeToken` (obligatoire) : Challenge token HMAC signé, retourné par `login` dans le 401 `auth.mfa_required` (champ `challengeToken`). Transporte l’`userId` sans l’exposer. TTL 5 min.; type: string
 * - `totpCode` (facultative) : Code TOTP à 6 chiffres généré par l’application d’authentification (Google Authenticator, Authy, 1Password). Exactement un de `totpCode` / `recoveryCode`.; type: string
 * - `recoveryCode` (facultative) : Code de secours à usage unique — format `XXXXX-XXXXX` (ex. `A1B2C-3D4E5`). Utilisable une seule fois. Exactement un de `totpCode` / `recoveryCode`.; type: string
 */
export type MfaChallengeRequest = S['MfaChallengeRequest'];
/**
 * Propriétés :
 * - `session` (obligatoire) : Session créée — cookie httpOnly posé. **Le token de session n’est PAS dans le body** (httpOnly = invisible au JS).
 */
export type MfaChallengeResponse = S['MfaChallengeResponse'];
/**
 * Propriétés :
 * - `type` (obligatoire) : URI identifiant le type d’erreur (RFC 9457).; type: string
 * - `title` (obligatoire) : Titre court lisible (traduit).; type: string
 * - `status` (obligatoire) : Code HTTP (toujours 401 pour ce cas).; type: number
 * - `detail` (obligatoire) : Instruction pour le client (transmettre le `challengeToken` + un code à `POST /v1/auth/mfa/challenge`).; type: string
 * - `code` (obligatoire) : Code applicatif stable (utilisable pour le branchement).; type: string
 * - `requiresMfa` (obligatoire) : Indicateur client : un code MFA est attendu. Équivalent à `code === "auth.mfa_required"` mais plus rapide à tester.; type: boolean
 * - `challengeToken` (obligatoire) : Challenge token HMAC signé — à transmettre tel quel à `POST /v1/auth/mfa/challenge`. Transporte l’`userId` sans l’exposer. TTL 5 min (au-delà → 401 `auth.mfa_challenge_expired`).; type: string
 */
export type MfaRequiredResponse = S['MfaRequiredResponse'];
/**
 * Propriétés :
 * - `authorizationUrl` (obligatoire) : URL complète d'autorisation du provider (avec `client_id`, `redirect_uri`, `scope`, `state` pré-encodés). À ouvrir telle quelle (popup ou redirection top-level).; format: uri; type: string
 * - `state` (obligatoire) : State opaque signé HMAC. À conserver et à renvoyer au backend dans le callback (login) ou le `POST /link` (link). Usage unique.; type: string
 */
export type OAuthAuthorizationResponse = S['OAuthAuthorizationResponse'];
/**
 * Propriétés :
 * - `type` (obligatoire) : URI de documentation de la catégorie d'erreur.; format: uri; type: string
 * - `title` (obligatoire) : Message court (i18n).; type: string
 * - `status` (obligatoire) : Code HTTP standard.; type: number
 * - `detail` (obligatoire) : Message détaillé (i18n).; type: string
 * - `code` (obligatoire) : Code d'erreur stable pour la logique frontend. Voir la liste exhaustive dans le JSDoc en tête de fichier (`oauth.disabled`, `oauth.state_invalid`, `oauth.already_linked`, etc.).; type: string
 * - `instance` (facultative) : Chemin de la requête ayant produit l'erreur (RFC 7807 §3.1).; format: uri; type: string
 */
export type OAuthErrorResponse = S['OAuthErrorResponse'];
/**
 * Propriétés :
 * - `provider` (obligatoire) : Nom canonique du provider lié.; type: string; values: google, facebook, apple
 * - `email` (facultative) : Email retourné par le provider (vérifié si présent — voir la politique de chaque provider). `null` si le provider n'a pas retourné d'email ou si l'utilisateur l'a retiré.; format: email; type: string; nullable
 * - `displayName` (facultative) : Nom affiché retourné par le provider (Google `name`, Facebook `name`, Apple `name` — ce dernier uniquement au premier login).; type: string; nullable
 * - `avatarUrl` (facultative) : URL HTTPS de l'avatar (Google `picture`, Facebook `picture.data.url` filtrée sur `is_silhouette=false`, Apple n'en fournit pas). `null` si absent ou silhouette par défaut.; format: uri; type: string; nullable
 * - `linkedAt` (obligatoire) : Date et heure de la liaison initiale (UTC).; format: date-time; type: string
 * - `lastUsedAt` (facultative) : Date et heure de la dernière utilisation de ce lien (login réussi via ce provider). `null` si le lien n'a jamais servi pour un login (ex. lié depuis les paramètres mais pas encore utilisé pour se connecter).; format: date-time; type: string; nullable
 */
export type OAuthIdentityResponse = S['OAuthIdentityResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code d'autorisation OAuth 2.0 obtenu par le frontend après sa propre OAuth dance (popup). Opaque, dépend du provider.; type: string
 * - `state` (obligatoire) : State opaque signé HMAC par le backend, obtenu via `GET /v1/auth/oauth/:provider` (Accept: application/json). Requis pour la protection CSRF.; type: string
 */
export type OAuthLinkRequest = S['OAuthLinkRequest'];
/**
 * Propriétés :
 * - `linked` (obligatoire) : Toujours `true` (une erreur est levée sinon).; type: boolean; values: true
 * - `identity` (obligatoire) : Le lien créé (projection publique complète).
 */
export type OAuthLinkResponse = S['OAuthLinkResponse'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif de la déliaison (optionnel, 3–500 chars). Journalisé dans `audit_events.metadata.reason`.; type: string
 */
export type OAuthUnlinkRequest = S['OAuthUnlinkRequest'];
/**
 * Propriétés :
 * - `unlinked` (obligatoire) : Toujours `true` (une erreur est levée sinon).; type: boolean; values: true
 * - `provider` (obligatoire) : Provider dont le lien a été retiré (echo du path).; type: string; values: google, facebook, apple
 */
export type OAuthUnlinkResponse = S['OAuthUnlinkResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’organisation.; format: uuid; type: string
 * - `slug` (obligatoire) : Slug URL-safe de l’organisation (utilisé dans `<slug>.guc.cm`).; type: string
 * - `displayName` (obligatoire) : Nom d’affichage de l’organisation (`tradeName` si défini, sinon `legalName`).; type: string
 * - `logoUrl` (facultative) : URL HTTPS du logo de l’organisation (nullable).; type: string; nullable
 */
export type OrganizationContextDto = S['OrganizationContextDto'];
/**
 * Propriétés :
 * - `resetToken` (obligatoire) : Reset token HMAC signé, retourné par `POST /v1/auth/password-reset/verify-code` (champ `resetToken`). Transporte `{ userId, challengeId }` sans exposer de PII. TTL 10 min.; type: string
 * - `newPassword` (obligatoire) : Nouveau mot de passe. Politique GUC appliquée (12+ chars, uppercase, lowercase, digit, special). Violation → 400 `auth.password_weak` avec la liste exhaustive des règles non respectées. Révoque TOUTES les sessions existantes.; type: string
 */
export type PasswordResetConfirmRequest = S['PasswordResetConfirmRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : Toujours `true` (mot de passe mis à jour, sessions révoquées).; type: boolean
 */
export type PasswordResetConfirmResponse = S['PasswordResetConfirmResponse'];
/**
 * Propriétés :
 * - `email` (facultative) : Email ciblé (exactement un de `email` / `phoneE164`). Anti-énumération : 200 même si le compte n’existe pas.; format: email; type: string
 * - `phoneE164` (facultative) : Téléphone E.164 ciblé (exactement un de `email` / `phoneE164`). Anti-énumération : 200 même si le compte n’existe pas.; type: string
 */
export type PasswordResetRequest = S['PasswordResetRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : Toujours `true`.; type: boolean
 * - `nextStep` (obligatoire) : Étape suivante: `verify_contact` pour vérifier d’abord le contact, ou `reset_password` pour saisir directement le code de réinitialisation.; type: string; values: verify_contact, reset_password
 * - `linkWatchId` (obligatoire) : UUID opaque valable 10 minutes; permet uniquement de vérifier si le lien associé a été utilisé.; format: uuid; type: string
 * - `challengeExpiresAt` (obligatoire) : ISO 8601 — échéance indicative du code. La valeur est toujours présente pour préserver une réponse uniforme; le backend reste l’autorité pour valider le challenge.; format: date-time; type: string
 * - `resendAvailableAt` (obligatoire) : ISO 8601 — date indicative du prochain renvoi. Les codes password_reset et les demandes non éligibles autorisent un renvoi immédiat; les challenges signup conservent leur cooldown.; format: date-time; type: string
 */
export type PasswordResetRequestResponse = S['PasswordResetRequestResponse'];
/**
 * Propriétés :
 * - `email` (facultative) : Email ciblé (exactement un de `email` / `phoneE164`). Anti-énumération stricte : 200 même si le compte n’existe pas ou qu’aucun challenge actif n’existe.; format: email; type: string
 * - `phoneE164` (facultative) : Téléphone E.164 ciblé (exactement un de `email` / `phoneE164`). Anti-énumération stricte : 200 même si le compte n’existe pas.; type: string
 */
export type PasswordResetResendRequest = S['PasswordResetResendRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : Toujours `true` (une erreur est levée sinon).; type: boolean; values: true
 * - `resendAvailableAt` (obligatoire) : ISO 8601 — timestamp de disponibilité du renvoi. Pour password_reset, le renvoi est immédiat; les limites par contact sont appliquées séparément.; format: date-time; type: string
 * - `challengeExpiresAt` (obligatoire) : ISO 8601 — échéance indicative du code OTP. Le backend vérifie l’expiration réelle du challenge.; format: date-time; type: string
 */
export type PasswordResetResendResponse = S['PasswordResetResendResponse'];
/**
 * Propriétés :
 * - `email` (facultative) : Email ciblé (exactement un de `email` / `phoneE164`). Anti-énumération : code faux, compte inconnu et challenge expiré renvoient tous 400 `auth.challenge_invalid`.; format: email; type: string
 * - `phoneE164` (facultative) : Téléphone E.164 ciblé (exactement un de `email` / `phoneE164`).; type: string
 * - `code` (obligatoire) : Code à 6 chiffres reçu par email ou SMS.; type: string
 */
export type PasswordResetVerifyCodeRequest = S['PasswordResetVerifyCodeRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : Toujours `true` (une erreur est levée sinon).; type: boolean; values: true
 * - `resetToken` (obligatoire) : Reset token HMAC signé — à transmettre à `POST /v1/auth/password-reset/confirm` dans le champ `resetToken`. Transporte `{ userId, challengeId }` sans exposer de PII. TTL 10 min. **Ne PAS logger ni mettre en URL**.; type: string
 * - `expiresAt` (obligatoire) : Date d’expiration du `resetToken` (ISO 8601). Le client peut afficher un compte à rebours dans l’étape 3.; format: date-time; type: string
 */
export type PasswordResetVerifyCodeResponse = S['PasswordResetVerifyCodeResponse'];
/**
 * Propriétés :
 * - `user` (obligatoire) : Utilisateur créé (statut `pending_verification`).
 * - `linkWatchIds` (obligatoire) : Identifiants opaques à utiliser uniquement pour écouter la validation du lien correspondant.
 * - `organization` (obligatoire) : Contexte de l’organisation cible.
 * - `businessPartyId` (obligatoire) : UUID de la `business_party` créée automatiquement (`is_customer = true`, `signup_source = "landing"`).; format: uuid; type: string
 */
export type RegisterForOrgResponse = S['RegisterForOrgResponse'];
/**
 * Propriétés :
 * - `email` (facultative) : WatchId du lien de vérification email, si un email est présent.; format: uuid; type: string
 * - `phone` (facultative) : WatchId du lien de vérification SMS, si un téléphone est présent.; format: uuid; type: string
 */
export type RegisterLinkWatchIdsDto = S['RegisterLinkWatchIdsDto'];
/**
 * Propriétés :
 * - `fullName` (obligatoire) : Nom complet affiché (header, factures, cartes de membre).; type: string
 * - `email` (facultative) : Email (au moins un de `email` / `phoneE164`). Unicité vérifiée côté DB — un email existant renvoie 409 `auth.email_taken`.; format: email; type: string
 * - `phoneE164` (facultative) : Téléphone E.164 (au moins un de `email` / `phoneE164`). Unicité vérifiée côté DB — un téléphone existant renvoie 409 `auth.phone_taken`.; type: string
 * - `password` (obligatoire) : Mot de passe en clair. Politique GUC appliquée (longueur, complexité) par `PasswordService.validate`.; type: string
 * - `locale` (obligatoire) : Code langue ISO 639 (2-3 lettres). Utilisé pour traduire les emails et notifications dans la langue de l’utilisateur.; type: string
 * - `acceptedConsents` (obligatoire) : Les 2 consentements obligatoires. Types distincts requis. Versions à la version courante (sinon 422 `auth.consent_outdated`).; type: array
 */
export type RegisterRequest = S['RegisterRequest'];
/**
 * Propriétés :
 * - `user` (obligatoire) : Utilisateur créé (statut `pending_verification`).
 * - `linkWatchIds` (obligatoire) : Identifiants opaques à utiliser uniquement pour écouter la validation du lien correspondant.
 */
export type RegisterResponse = S['RegisterResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’utilisateur créé.; format: uuid; type: string
 * - `fullName` (obligatoire) : Nom complet affiché.; type: string
 * - `email` (facultative) : Email (null si l’utilisateur s’est inscrit par téléphone uniquement).; format: email; type: string; nullable
 * - `phoneE164` (facultative) : Téléphone E.164 (null si l’utilisateur s’est inscrit par email uniquement).; type: string; nullable
 * - `status` (obligatoire) : Statut du compte (toujours `pending_verification` à l’inscription). Passe `active` après `verify`.; type: string; values: pending_verification, active, locked, disabled, anonymized
 */
export type RegisterUserDto = S['RegisterUserDto'];
/**
 * Propriétés :
 * - `code` (facultative) : Code à 6 chiffres reçu sur le NOUVEAU contact. Exactement un de `code` / `changeToken`. Mode session (`/v1/me/...`).; type: string
 * - `changeToken` (facultative) : Token HMAC signé, inclus dans le lien `{{verifyUrl}}` du mail de vérification. Exactement un de `code` / `changeToken`. Mode public (`/v1/auth/...`) — pas besoin de session.; type: string
 */
export type VerifyContactChangeRequest = S['VerifyContactChangeRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : type: boolean; values: true
 * - `channel` (obligatoire) : Canal effectivement traité.; type: string; values: email, phone
 * - `newValue` (obligatoire) : Nouvelle valeur appliquée (email normalisé en minuscules ou E.164 selon le canal).; type: string
 * - `changedAt` (obligatoire) : Date du changement effectif (ISO 8601). Un mail de confirmation a été envoyé à l’ANCIEN contact (s’il existe et diffère du nouveau).; format: date-time; type: string
 */
export type VerifyContactChangeResponse = S['VerifyContactChangeResponse'];
/**
 * Propriétés :
 * - `result` (obligatoire) : Résultat de la vérification. `verified` exige `source` non null.; type: string; values: pending, verified, failed, unavailable
 * - `source` (facultative) : Origine du résultat. Requis si `result = verified`.; type: string; nullable; values: manual_review, integration
 * - `externalReference` (facultative) : Référence externe attribuée par l'administration (numéro d'accusé, ID de dossier, etc.).; type: string; nullable
 */
export type VerifyIdentifierRequest = S['VerifyIdentifierRequest'];
/**
 * Propriétés :
 * - `email` (facultative) : Email ciblé (exactement un de `email` / `phoneE164`).; format: email; type: string
 * - `phoneE164` (facultative) : Téléphone E.164 ciblé (exactement un de `email` / `phoneE164`).; type: string
 * - `code` (obligatoire) : Code à 6 chiffres reçu par email ou SMS.; type: string
 */
export type VerifyRequest = S['VerifyRequest'];
/**
 * Propriétés :
 * - `email` (facultative) : Email ciblé (exactement un de `email` / `phoneE164`). Anti-énumération partielle : 404 `auth.no_active_challenge` si aucun challenge actif n’existe pour ce contact — comportement intentionnel (le user est déjà en train de vérifier SON contact).; format: email; type: string
 * - `phoneE164` (facultative) : Téléphone E.164 ciblé (exactement un de `email` / `phoneE164`).; type: string
 * - `next` (facultative) : Destination de reprise après vérification. Valeur autorisée: `password-reset`.; type: string; values: password-reset
 */
export type VerifyResendRequest = S['VerifyResendRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : Toujours `true` (une erreur est levée sinon).; type: boolean; values: true
 * - `resendAvailableAt` (obligatoire) : ISO 8601 — prochain timestamp à partir duquel un nouveau renvoi est autorisé (`AUTH_RESEND_COOLDOWN_SECONDS` = 60 s). Le frontend pilote le countdown du bouton « Renvoyer » avec cette valeur (`useCountdown({ targetIso })`).; format: date-time; type: string
 * - `challengeExpiresAt` (obligatoire) : ISO 8601 — expiration du nouveau challenge.; format: date-time; type: string
 */
export type VerifyResendResponse = S['VerifyResendResponse'];
/**
 * Propriétés :
 * - `verified` (obligatoire) : Vrai si la vérification a réussi.; type: boolean
 * - `userId` (obligatoire) : UUID de l’utilisateur vérifié.; format: uuid; type: string
 * - `alreadyActive` (obligatoire) : Vrai si l’utilisateur était déjà `active` avant l’appel (idempotence — un re-verify ne casse pas).; type: boolean
 * - `channel` (obligatoire) : Canal utilisé pour la vérification.; type: string; values: email, phone
 * - `passwordSetup` (facultative) : Présent pour un lien signup prévu pour la définition du premier mot de passe.
 */
export type VerifyResponse = S['VerifyResponse'];

// ─────────────────────────────────────────────────────────────
// PLATFORM — USSD, users, organisations, curation marketplace
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `reason` (obligatoire) : Motif de l’effacement (RGPD / demande explicite). Journalisé dans `audit_events`.; type: string
 */
export type AnonymizeUserRequest = S['AnonymizeUserRequest'];
/**
 * Propriétés :
 * - `status` (obligatoire) : Statut cible. Les transitions sont validées par le service (`active` ↔ `locked`/`disabled`, pas de retour depuis `anonymized`).; type: string; values: active, locked, disabled
 * - `reason` (facultative) : Motif journalisé dans `audit_events`.; type: string
 */
export type ChangeUserStatusRequest = S['ChangeUserStatusRequest'];
/**
 * Propriétés :
 * - `reason` (obligatoire) : Motif de dépublication forcée (3–500 chars après trim). Tracé dans `audit_events.metadata.reason` (conformité : contenu illicite, fraude, décision légale).; type: string
 */
export type ForceUnpublishRequest = S['ForceUnpublishRequest'];
/**
 * Propriétés :
 * - `isFeatured` (facultative) : Vrai = mise en avant dans la marketplace. `false` = retirer la mise en avant. Absent = ne pas modifier.; type: boolean
 * - `sortOrder` (facultative) : Ordre d'affichage (0..32767, petites valeurs en tête). Absent = ne pas modifier.; type: number
 */
export type UpdateFeatureRequest = S['UpdateFeatureRequest'];
/**
 * Propriétés :
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2 (ex. CM).; type: string
 * - `shortcode` (obligatoire) : Code court USSD composé par l’abonné.; type: string
 * - `operatorSessionId` (obligatoire) : Identifiant de session chez l’opérateur (stable par dialogue).; type: string
 * - `msisdn` (obligatoire) : Numéro de l’abonné au format E.164. **Jamais persisté** — hashé en HMAC-SHA256 avant stockage.; type: string
 * - `input` (facultative) : Texte saisi par l’utilisateur. Vide = premier message de la session (dial *123#).; type: string
 * - `timestamp` (facultative) : Horodatage de l’agrégateur (ISO 8601).; format: date-time; type: string
 */
export type UssdWebhookInputRequest = S['UssdWebhookInputRequest'];
/**
 * Propriétés :
 * - `sessionId` (obligatoire) : format: uuid; type: string
 * - `response` (obligatoire) : Texte à afficher (≤ 182 caractères).; type: string
 * - `endSession` (obligatoire) : Vrai pour terminer le dialogue.; type: boolean
 */
export type UssdWebhookResponseBody = S['UssdWebhookResponseBody'];

// ─────────────────────────────────────────────────────────────
// ORGANIZATIONS — création, profil, branding, publication
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `authorityId` (obligatoire) : UUID actif de l’administration dans le référentiel.; format: uuid; type: string
 * - `centreId` (facultative) : UUID du centre appartenant à cette administration.; format: uuid; type: string; nullable
 * - `isPrimary` (facultative) : Désigne l’administration principale de l’organisation. Une seule peut l’être.; type: boolean
 * - `registeredAt` (facultative) : Date d’affiliation administrative.; format: date; type: string; nullable
 * - `identifiers` (facultative) : Identifiants à créer atomiquement sous ce rattachement, par schéma.; type: array
 * - `regimes` (facultative) : Régimes et périodes à déclarer atomiquement sous ce rattachement.; type: array
 */
export type CreateOrganizationAuthorityRequest = S['CreateOrganizationAuthorityRequest'];
/**
 * Propriétés :
 * - `capabilityCode` (obligatoire) : Code existant du catalogue des types de capacité.; type: string
 * - `priority` (obligatoire) : Priorité de cette étape dans la portée de l’organisation.; type: number
 * - `capabilityId` (facultative) : UUID d’une capacité existante; à omettre ou mettre à null pour une étape de repli.; format: uuid; type: string; nullable
 * - `fallbackKind` (facultative) : Mode de repli; à omettre ou mettre à null lorsqu’une capacité est sélectionnée.; type: string; nullable; values: manual, queue
 * - `isEnabled` (facultative) : Indique si le moteur peut sélectionner cette route.; type: boolean
 */
export type CreateOrganizationIntegrationRouteRequest =
  S['CreateOrganizationIntegrationRouteRequest'];
/**
 * Propriétés :
 * - `number` (obligatoire) : type: string
 * - `label` (obligatoire) : type: string
 * - `kind` (obligatoire) : type: string; values: asset, liability, equity, income, expense, other
 * - `parentId` (obligatoire) : format: uuid; type: string
 * - `isPostable` (facultative) : type: boolean
 */
export type CreateOrganizationLedgerAccountRequest = S['CreateOrganizationLedgerAccountRequest'];
/**
 * Propriétés :
 * - `regimeId` (obligatoire) : Identifiant d’un régime actif global ou applicable au pays de l’organisation.; format: uuid; type: string
 * - `validDuring` (obligatoire) : Période de rattachement `[from, to)`. `to` est exclusive; null ouvre la période sans borne supérieure.; type: object
 */
export type CreateOrganizationRegimeAssignmentRequest =
  S['CreateOrganizationRegimeAssignmentRequest'];
/**
 * Propriétés :
 * - `kind` (obligatoire) : Nature juridique : personne physique (`individual`) ou personne morale (`legal_entity`). **Immuable après création.**; type: string; values: individual, legal_entity
 * - `legalName` (obligatoire) : Dénomination légale (2–250 chars). Pour `kind=individual`, c'est le nom de la personne.; type: string
 * - `tradeName` (facultative) : Nom commercial. `null` si non renseigné.; type: string; nullable
 * - `sector` (facultative) : Secteurs d'activité sélectionnés. `null` si non renseigné.; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2. **Immuable après création.** Détermine la devise par défaut et les obligations fiscales.; type: string
 * - `region` (facultative) : Région administrative. `null` si non renseigné.; type: string; nullable
 * - `city` (facultative) : Ville. `null` si non renseigné.; type: string; nullable
 * - `address` (facultative) : Adresse postale complète. `null` si non renseigné.; type: string; nullable
 * - `slug` (facultative) : Slug URL-safe de l’organisation, généré côté client.; type: string; nullable
 * - `websiteUrl` (facultative) : Site web de l’organisation (URL HTTPS).; type: string; nullable
 * - `contactEmail` (facultative) : Adresse e-mail de contact de l’organisation.; format: email; type: string; nullable
 * - `contactPhone` (facultative) : Téléphone de contact au format international E.164.; type: string; nullable
 * - `shortDescription` (facultative) : Présentation courte de l’organisation (200 caractères max).; type: string; nullable
 * - `longDescription` (facultative) : Présentation détaillée de l’organisation (20 000 caractères max).; type: string; nullable
 * - `logoUrl` (facultative) : URL publique Supabase Storage du logo (HTTPS hors développement local).; type: string; nullable
 * - `coverUrl` (facultative) : URL publique Supabase Storage de la couverture (HTTPS hors développement local).; type: string; nullable
 * - `loginHeroText` (facultative) : Texte d’accueil de la page de connexion (300 caractères max).; type: string; nullable
 * - `loginBackgroundUrl` (facultative) : URL publique Supabase Storage de l’image de fond (HTTPS hors développement local).; type: string; nullable
 * - `theme` (facultative) : Thème visuel de l’organisation.
 * - `fiscalYearStartMonth` (facultative) : Mois de début de l’exercice fiscal (1 = janvier, 12 = décembre).; type: number
 * - `requireDeclarationReview` (facultative) : Exiger une validation par une seconde personne avant l’envoi des déclarations.; type: boolean
 * - `taxAuthorityId` (facultative) : UUID de l’administration fiscale compétente pour le pays choisi.; format: uuid; type: string; nullable
 * - `taxCentreId` (facultative) : UUID du centre fiscal actif rattaché à `taxAuthorityId`. Ne peut être renseigné que si une administration est sélectionnée.; format: uuid; type: string; nullable
 * - `authorities` (facultative) : Administrations, centres facultatifs, identifiants par schéma et régimes déclarés à créer avec l’organisation. Une seule administration doit être principale. Les anciennes propriétés taxAuthorityId et taxCentreId restent acceptées pour compatibilité.; type: array
 * - `baseCurrency` (obligatoire) : Devise de référence (ISO 4217). **Immuable après création.** Au lancement, seule `XAF` est active (D-019).; type: string
 * - `createDefaultFiscalYear` (facultative) : Créer un exercice fiscal pour l'année courante (défaut `true`). Passer `false` pour un bootstrap sans exercice (migration, setup manuel via l'UI).; type: boolean
 */
export type CreateOrganizationRequest = S['CreateOrganizationRequest'];
/**
 * Propriétés :
 * - `organization` (obligatoire) : L'organisation créée (row complète mappée).
 * - `fiscalYear` (facultative) : L'exercice fiscal initial créé pour l'année courante. `null` si `createDefaultFiscalYear = false`.; type: object; nullable
 */
export type CreateOrganizationResponse = S['CreateOrganizationResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code du rôle personnalisé, en snake_case.; type: string
 * - `label` (obligatoire) : Libellé affiché du rôle.; type: string
 */
export type CreateOrganizationRoleRequest = S['CreateOrganizationRoleRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'exercice fiscal.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation propriétaire.; format: uuid; type: string
 * - `label` (obligatoire) : Libellé libre (1–40 chars). Exemples : "2026", "Exercice 2026-2027".; type: string
 * - `period` (obligatoire) : Période de l'exercice (`to` **exclusif**). Exemple : `{ from: '2026-01-01', to: '2027-01-01' }` couvre l'année 2026.; type: object
 * - `status` (obligatoire) : Statut de l'exercice (`closed` est terminal).; type: string; values: open, closed
 * - `closedAt` (facultative) : Date de clôture (non null ssi `status = closed`).; format: date-time; type: string; nullable
 * - `closedBy` (facultative) : UUID de l'admin ayant clôturé (non null ssi `status = closed`).; format: uuid; type: string; nullable
 */
export type FiscalYearResponse = S['FiscalYearResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des organisations de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque pour la page suivante, ou `null` si dernière page.; type: string; nullable
 */
export type ListMarketplaceOrganizationsResponseDto = S['ListMarketplaceOrganizationsResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'organisation.; format: uuid; type: string
 * - `slug` (obligatoire) : Slug URL-safe actuel. `null` **uniquement** si l'org a été dépubliée ET que son slug a été effacé par un admin plateforme (via SQL direct — pas d'endpoint API pour ça en V1). En pratique, toujours **non-null** après un `publish` réussi.; type: string; nullable
 * - `displayName` (obligatoire) : Nom affiché — `COALESCE(trade_name, legal_name)`. Utile pour la confirmation UI (« Acme Distribution a été publiée »).; type: string
 * - `isMarketplacePublic` (obligatoire) : Vrai si publiée sur la marketplace publique. Reflète l'état **APRÈS** la mutation (`true` après publish, `false` après unpublish).; type: boolean
 * - `isFeatured` (obligatoire) : Vrai si mise en avant par un admin plateforme. Contrôlé **uniquement** via `PATCH /v1/platform/organizations/:id/marketplace/feature`. Toujours `false` à la première publication (l'org admin ne peut pas s'auto-promouvoir).; type: boolean
 * - `sortOrder` (obligatoire) : Ordre d'affichage dans la marketplace (petites valeurs d'abord, plage 0..32767). Contrôlé par un admin plateforme (même endpoint que `isFeatured`). Toujours `0` à la première publication.; type: number
 * - `marketplacePublishedAt` (facultative) : Date de **première** publication dans la marketplace (UTC). Maintenue par le trigger `organizations_marketplace_publish_guard` via `COALESCE(marketplace_published_at, now())` — **ne change pas** lors des cycles unpublish → publish. `null` si l'org n'a jamais été publiée.; format: date-time; type: string; nullable
 */
export type MarketplacePublicationStateDto = S['MarketplacePublicationStateDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'organisation (clé primaire).; format: uuid; type: string
 * - `kind` (obligatoire) : Nature juridique : personne physique (`individual`) ou personne morale (`legal_entity`). **Immuable après création.**; type: string; values: individual, legal_entity
 * - `legalName` (obligatoire) : Dénomination légale. Pour `kind=individual`, c'est le nom de la personne (donnée personnelle). 2 à 250 caractères.; type: string
 * - `tradeName` (facultative) : Nom commercial (enseigne). Optionnel — `null` si non renseigné. 1 à 250 caractères.; type: string; nullable
 * - `sector` (facultative) : Secteurs d'activité sélectionnés.; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2. **Immuable après création.** Détermine la devise par défaut et les obligations fiscales.; type: string
 * - `region` (facultative) : Région administrative (texte libre ≤ 120 chars).; type: string; nullable
 * - `city` (facultative) : Ville (donnée personnelle si `kind=individual`). ≤ 120 chars.; type: string; nullable
 * - `address` (facultative) : Adresse postale complète. ≤ 500 chars. Donnée personnelle.; type: string; nullable
 * - `baseCurrency` (obligatoire) : Devise de référence (code ISO 4217). **Immuable après création.** Au lancement, seule `XAF` est autorisée (D-019).; type: string
 * - `verificationStatus` (obligatoire) : Statut de vérification du profil fiscal. Les transitions sont contrôlées par `state_transitions` (trigger DB).; type: string; values: to_complete, in_verification, verified, to_correct, suspended
 * - `verifiedAt` (facultative) : Date de la dernière vérification réussie. `null` si jamais vérifié.; format: date-time; type: string; nullable
 * - `requireDeclarationReview` (obligatoire) : Si `true`, toute déclaration exige l'approbation d'une personne différente du préparateur (principe des quatre yeux).; type: boolean
 * - `createdBy` (obligatoire) : UUID de l'utilisateur ayant créé l'organisation. Jamais exposé en écriture.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 * - `closedAt` (facultative) : Date de fermeture logique de l'organisation. `null` si active.; format: date-time; type: string; nullable
 * - `closedBy` (facultative) : UUID de l’utilisateur ayant fermé l’organisation.; format: uuid; type: string; nullable
 * - `closedReason` (facultative) : Motif de la fermeture (3–500 chars). `null` si active.; type: string; nullable
 * - `taxAuthorityId` (facultative) : UUID de l'administration fiscale compétente (DGI, etc.).; format: uuid; type: string; nullable
 * - `taxCentreId` (facultative) : UUID du centre de rattachement fiscal (CDI, CGE, etc.). Ne peut être renseigné que si `taxAuthorityId` l'est aussi.; format: uuid; type: string; nullable
 * - `authorities` (obligatoire) : Rattachements administratifs de l’organisation. Une liste non vide doit contenir exactement une administration principale.; type: array
 * - `fiscalYearStartMonth` (obligatoire) : Mois de début de l'exercice fiscal (1 = janvier, 12 = décembre).; type: number
 * - `accountPlanId` (facultative) : UUID du plan comptable de l'organisation. `null` tant qu'aucun plan validé n'a été assigné.; format: uuid; type: string; nullable
 * - `rowVersion` (obligatoire) : Version de la ligne, incrémentée à chaque modification (trigger DB). Utilisable côté frontend pour détecter une édition concurrente.; type: number
 * - `slug` (facultative) : Slug URL-safe unique (marketplace + sous-domaines). Requis si `isMarketplacePublic = true`.; type: string; nullable
 * - `logoUrl` (facultative) : URL publique Supabase Storage du logo. Affiché dans la marketplace et les pages de connexion personnalisées.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL publique Supabase Storage de l'image de couverture (bannière marketplace + page de connexion).; format: uri; type: string; nullable
 * - `websiteUrl` (facultative) : URL HTTPS du site officiel de l'organisation.; format: uri; type: string; nullable
 * - `contactEmail` (facultative) : Email de contact public de l'organisation (commercial, pas personnel au sens RGPD sauf si `kind=individual`).; format: email; type: string; nullable
 * - `contactPhone` (facultative) : Téléphone de contact public (E.164).; type: string; nullable
 * - `shortDescription` (facultative) : Accroche marketing (max 200 caractères).; type: string; nullable
 * - `longDescription` (facultative) : Description longue (markdown) affichée sur la page marketplace.; type: string; nullable
 * - `loginHeroText` (facultative) : Texte d'accroche affiché sur les pages de connexion personnalisées.; type: string; nullable
 * - `loginBackgroundUrl` (facultative) : URL publique Supabase Storage de l'image de fond des pages de connexion/inscription.; format: uri; type: string; nullable
 * - `theme` (obligatoire) : Thème JSONB des pages de connexion : couleurs, police, radius. Objet vide `{}` = branding neutre.
 * - `isMarketplacePublic` (obligatoire) : Vrai si l'organisation est visible dans la marketplace publique.; type: boolean
 * - `isFeatured` (obligatoire) : Vrai si l'organisation est mise en avant dans la marketplace.; type: boolean
 * - `sortOrder` (obligatoire) : Ordre d'affichage dans la marketplace (petites valeurs d'abord).; type: number
 * - `marketplacePublishedAt` (facultative) : Date de première publication dans la marketplace. Maintenue automatiquement par le trigger `organizations_marketplace_publish_guard`.; format: date-time; type: string; nullable
 */
export type OrganizationResponse = S['OrganizationResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'organisation.; format: uuid; type: string
 * - `slug` (obligatoire) : Slug URL-safe unique (sous-domaine marketplace).; type: string
 * - `displayName` (obligatoire) : Nom affiché — `COALESCE(trade_name, legal_name)`. Toujours utiliser ce champ (jamais `legal_name` seul).; type: string
 * - `logoUrl` (facultative) : URL publique Supabase Storage du logo.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL publique Supabase Storage de l'image de couverture (bannière).; format: uri; type: string; nullable
 * - `shortDescription` (facultative) : Accroche marketing (max 200 chars).; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2.; type: string
 * - `region` (facultative) : Région administrative.; type: string; nullable
 * - `city` (facultative) : Ville.; type: string; nullable
 * - `isFeatured` (obligatoire) : Vrai si mise en avant par la plateforme.; type: boolean
 * - `longDescription` (facultative) : Description longue (markdown) affichée sur la marketplace.; type: string; nullable
 * - `websiteUrl` (facultative) : URL HTTPS du site officiel.; format: uri; type: string; nullable
 * - `contactEmail` (facultative) : Email de contact public.; format: email; type: string; nullable
 * - `contactPhone` (facultative) : Téléphone de contact public (E.164).; type: string; nullable
 * - `theme` (obligatoire) : Thème JSONB : { primaryColor?, secondaryColor?, accentColor?, fontFamily?, borderRadius? }. Objet vide `{}` = branding neutre.
 * - `loginHeroText` (facultative) : Texte d'accroche de la page de connexion.; type: string; nullable
 * - `loginBackgroundUrl` (facultative) : URL publique Supabase Storage de l'image de fond de la page de connexion.; format: uri; type: string; nullable
 * - `sortOrder` (obligatoire) : Ordre d'affichage dans la marketplace (petites valeurs d'abord).; type: number
 * - `marketplacePublishedAt` (obligatoire) : Date de première publication dans la marketplace.; format: date-time; type: string
 * - `catalogItems` (facultative) : Articles actifs du catalogue de l'organisation. Présent uniquement si `includeCatalogItems=true` (défaut). Limité à `catalogItemLimit` (max 50).; type: array; nullable
 */
export type PublicOrganizationDetails = S['PublicOrganizationDetails'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'organisation.; format: uuid; type: string
 * - `slug` (obligatoire) : Slug (identique au path).; type: string
 * - `displayName` (obligatoire) : Nom affiché pour le header de la page de connexion.; type: string
 * - `legalName` (facultative) : Dénomination légale, uniquement pour une personne morale. Toujours `null` pour une personne physique.; type: string; nullable
 * - `tradeName` (facultative) : Nom commercial, si renseigné.; type: string; nullable
 * - `sector` (facultative) : Secteur d'activité déclaré, si renseigné.; type: string; nullable
 * - `logoUrl` (facultative) : URL publique Supabase Storage du logo.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL publique Supabase Storage de l'image de couverture.; format: uri; type: string; nullable
 * - `city` (facultative) : Ville de l'organisation, si renseignée.; type: string; nullable
 * - `countryNameFr` (obligatoire) : Nom français du pays de rattachement.; type: string
 * - `countryNameEn` (obligatoire) : Nom anglais du pays de rattachement.; type: string
 * - `theme` (obligatoire) : Thème JSONB de personnalisation CSS.
 * - `loginHeroText` (facultative) : Texte hero de la page de connexion.; type: string; nullable
 * - `loginBackgroundUrl` (facultative) : URL publique Supabase Storage du fond de la page de connexion.; format: uri; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2.; type: string
 */
export type PublicOrganizationLookup = S['PublicOrganizationLookup'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'organisation.; format: uuid; type: string
 * - `slug` (obligatoire) : Slug URL-safe unique (sous-domaine marketplace).; type: string
 * - `displayName` (obligatoire) : Nom affiché — `COALESCE(trade_name, legal_name)`. Toujours utiliser ce champ (jamais `legal_name` seul).; type: string
 * - `logoUrl` (facultative) : URL publique Supabase Storage du logo.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL publique Supabase Storage de l'image de couverture (bannière).; format: uri; type: string; nullable
 * - `shortDescription` (facultative) : Accroche marketing (max 200 chars).; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2.; type: string
 * - `region` (facultative) : Région administrative.; type: string; nullable
 * - `city` (facultative) : Ville.; type: string; nullable
 * - `isFeatured` (obligatoire) : Vrai si mise en avant par la plateforme.; type: boolean
 */
export type PublicOrganizationSummary = S['PublicOrganizationSummary'];
/**
 * Propriétés :
 * - `slug` (obligatoire) : Slug URL-safe unique (3–62 chars). Devient l'identifiant public de l'organisation (`<slug>.guc.cm`, `/marketplace/<slug>`, `/login/<slug>`).
 *
 * ⚠️ Un slug déjà pris par une autre org active → 409 `marketplace.slug_taken`.
 * ⚠️ Changer de slug casse les liens externes existants — avertir l'admin dans l'UI.; type: string
 */
export type PublishMarketplaceRequest = S['PublishMarketplaceRequest'];
/**
 * Propriétés :
 * - `reason` (facultative) : Motif de la fermeture (3–500 caractères). Persisté dans `organizations.closed_reason` et journalisé dans `audit_events`.; type: string
 */
export type SoftCloseOrganizationRequest = S['SoftCloseOrganizationRequest'];
/**
 * Propriétés :
 * - `primaryColor` (facultative) : Couleur primaire (hex 6 digits, ex. `#2563eb`).; type: string
 * - `secondaryColor` (facultative) : Couleur secondaire (hex 6 digits).; type: string
 * - `accentColor` (facultative) : Couleur d'accent (hex 6 digits).; type: string
 * - `fontFamily` (facultative) : Famille de police.; type: string; values: inter, manrope, geist, system-ui
 * - `borderRadius` (facultative) : Valeur d'arrondi des coins.; type: string; values: none, sm, md, lg, full
 */
export type ThemeRequest = S['ThemeRequest'];
/**
 * Schéma OpenAPI UnpublishMarketplaceRequest.
 */
export type UnpublishMarketplaceRequest = S['UnpublishMarketplaceRequest'];
/**
 * Propriétés :
 * - `centreId` (facultative) : Nouveau centre local, ou null pour retirer le centre.; format: uuid; type: string; nullable
 * - `isPrimary` (facultative) : Nouvelle valeur de l’indicateur principal.; type: boolean
 * - `status` (facultative) : État du rattachement. `deregistered` conserve les identifiants et régimes historiques.; type: string; values: active, suspended, deregistered
 * - `registeredAt` (facultative) : Date d’affiliation, ou null si elle est inconnue.; format: date; type: string; nullable
 */
export type UpdateOrganizationAuthorityRequest = S['UpdateOrganizationAuthorityRequest'];
/**
 * Propriétés :
 * - `slug` (facultative) : Slug URL-safe unique. `null` interdit si `isMarketplacePublic = true`. Conflit d'unicité → 409.; type: string; nullable
 * - `logoUrl` (facultative) : URL publique Supabase Storage du logo (HTTPS hors développement local). `null` pour effacer.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL publique Supabase Storage de l'image de couverture (HTTPS hors développement local). `null` pour effacer.; format: uri; type: string; nullable
 * - `websiteUrl` (facultative) : URL HTTPS du site officiel. `null` pour effacer.; format: uri; type: string; nullable
 * - `contactEmail` (facultative) : Email de contact public. Normalisé en minuscules. `null` pour effacer.; format: email; type: string; nullable
 * - `contactPhone` (facultative) : Téléphone de contact (E.164). `null` pour effacer.; type: string; nullable
 * - `shortDescription` (facultative) : Accroche marketing (max 200 chars). `null` pour effacer.; type: string; nullable
 * - `longDescription` (facultative) : Description longue markdown (max 20 000 chars). `null` pour effacer.; type: string; nullable
 * - `loginHeroText` (facultative) : Texte d'accroche de la page de connexion (max 300 chars). `null` pour effacer.; type: string; nullable
 * - `loginBackgroundUrl` (facultative) : URL publique Supabase Storage de l'image de fond (HTTPS hors développement local). `null` pour effacer.; format: uri; type: string; nullable
 * - `theme` (facultative) : Thème JSONB. `null` pour réinitialiser au thème par défaut.; type: object; nullable
 */
export type UpdateOrganizationBrandingRequest = S['UpdateOrganizationBrandingRequest'];
/**
 * Propriétés :
 * - `capabilityCode` (facultative) : Code existant du catalogue des types de capacité.; type: string
 * - `priority` (facultative) : Nouvelle priorité, comprise entre 1 et 32 767.; type: number
 * - `capabilityId` (facultative) : UUID de la capacité de remplacement, ou null.; format: uuid; type: string; nullable
 * - `fallbackKind` (facultative) : Type de repli de remplacement, ou null.; type: string; nullable; values: manual, queue
 * - `isEnabled` (facultative) : Nouvel état d’activation de la route.; type: boolean
 */
export type UpdateOrganizationIntegrationRouteRequest =
  S['UpdateOrganizationIntegrationRouteRequest'];
/**
 * Propriétés :
 * - `legalName` (facultative) : Nouvelle dénomination légale (2–250 caractères).; type: string
 * - `tradeName` (facultative) : Nom commercial. `null` pour effacer, absent pour conserver. 1–250 caractères.; type: string; nullable
 * - `sector` (facultative) : Secteurs d'activité sélectionnés. `null` pour effacer.; type: string; nullable
 * - `region` (facultative) : Région administrative. `null` pour effacer.; type: string; nullable
 * - `city` (facultative) : Ville. `null` pour effacer.; type: string; nullable
 * - `address` (facultative) : Adresse postale. `null` pour effacer.; type: string; nullable
 * - `fiscalYearStartMonth` (facultative) : Mois de début de l'exercice fiscal (1–12).; type: number
 * - `requireDeclarationReview` (facultative) : Activer/désactiver le contrôle à quatre yeux sur les déclarations.; type: boolean
 * - `taxAuthorityId` (facultative) : UUID de l'administration fiscale compétente. `null` pour effacer (implique d'effacer aussi `taxCentreId`).; format: uuid; type: string; nullable
 * - `taxCentreId` (facultative) : UUID du centre de rattachement. `null` pour effacer. Nécessite `taxAuthorityId` non null (CHECK DB).; format: uuid; type: string; nullable
 */
export type UpdateOrganizationRequest = S['UpdateOrganizationRequest'];

// ─────────────────────────────────────────────────────────────
// ORGANIZATION — identifiants & vérifications
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `schemeCode` (obligatoire) : Code du schéma (FK vers `identifier_schemes.code`). Exemples : `cm_niu`, `cm_rccm`.; type: string
 * - `value` (obligatoire) : Valeur de l'identifiant (3–40 chars, MAJUSCULES + chiffres + `./-`). Normalisée en MAJUSCULES côté serveur.; type: string
 * - `isPrimary` (facultative) : Marquer comme identifiant principal pour son schéma. Un seul par (organisation, schéma).; type: boolean
 */
export type CreateIdentifierRequest = S['CreateIdentifierRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code technique (snake_case, unique global).; type: string
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2. `null` pour un schéma global.; type: string; nullable
 * - `authorityId` (facultative) : Administration fiscale associée au schéma, si applicable.; format: uuid; type: string; nullable
 * - `logoUrl` (facultative) : URL HTTPS du logo propre au schéma.; format: uri; type: string; nullable
 * - `kind` (obligatoire) : type: string; values: tax_id, company_registry, national_id, social_security, other
 * - `label` (obligatoire) : type: string
 * - `exampleValue` (facultative) : Exemple fictif de valeur pour illustrer le format attendu. Ne pas utiliser de donnée personnelle réelle.; type: string; nullable
 * - `formatRegex` (facultative) : Regex de validation. Nécessite `formatConfirmed = true`.; type: string; nullable
 * - `formatConfirmed` (facultative) : Format confirmé par une source officielle. Si `formatRegex` est fourni (non null), ce champ DOIT être `true`.; type: boolean
 * - `isEnabled` (facultative) : Schéma activé dès la création (défaut : `true`).; type: boolean
 */
export type CreateIdentifierSchemeRequest = S['CreateIdentifierSchemeRequest'];
/**
 * Propriétés :
 * - `checkType` (obligatoire) : Type de contrôle effectué.; type: string; values: niu, identity, activity
 * - `result` (obligatoire) : Résultat du contrôle.; type: string; values: pending, verified, failed, unavailable
 * - `source` (obligatoire) : Origine du contrôle. `manual_review` implique que l'appelant est un admin plateforme (checkedBy posé automatiquement).; type: string; values: manual_review, integration
 * - `externalReference` (facultative) : Référence externe (numéro de dossier, ID d'accusé).; type: string; nullable
 * - `details` (facultative) : Détails structurés (JSONB). ≤ 20 000 chars sérialisés. Ne PAS inclure de secrets ni de PII brutes.; type: object
 */
export type CreateVerificationRequest = S['CreateVerificationRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'identifiant.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation propriétaire.; format: uuid; type: string
 * - `schemeCode` (obligatoire) : Code du schéma d'identifiant (FK vers `identifier_schemes.code`). Exemples : `cm_niu`, `cm_rccm`, `ga_niu`.; type: string
 * - `value` (obligatoire) : Valeur de l'identifiant (MAJUSCULES, 3–40 chars). Format contrôlé par `IDENTIFIER_VALUE_REGEX`.; type: string
 * - `verificationResult` (obligatoire) : Résultat de la dernière vérification. `verified` ⟺ `verifiedAt` + `verificationSource` non null.; type: string; values: pending, verified, failed, unavailable
 * - `verificationSource` (facultative) : Origine du résultat : revue manuelle ou intégration API.; type: string; nullable; values: manual_review, integration
 * - `verifiedAt` (facultative) : Date de la vérification (non null ssi `verificationResult = verified`).; format: date-time; type: string; nullable
 * - `isPrimary` (obligatoire) : Vrai si c'est l'identifiant principal pour son schéma. Un seul par (organisation, schéma).; type: boolean
 * - `active` (obligatoire) : Vrai tant que l'organisation propriétaire n'est pas clôturée. Positionné par le trigger `organizations_close_identifiers`.; type: boolean
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 */
export type IdentifierResponse = S['IdentifierResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des identifiants de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque pour la page suivante, ou `null`.; format: uuid; type: string; nullable
 */
export type ListIdentifiersResponseDto = S['ListIdentifiersResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des vérifications (plus récentes en tête).; type: array
 * - `nextCursor` (facultative) : Curseur opaque pour la page suivante, ou `null`.; format: uuid; type: string; nullable
 */
export type ListVerificationsResponseDto = S['ListVerificationsResponseDto'];
/**
 * Propriétés :
 * - `value` (facultative) : Nouvelle valeur (3–40 chars, MAJUSCULES + chiffres + `./-`).; type: string
 * - `isPrimary` (facultative) : Marquer comme identifiant principal. Si une autre ligne du même schéma est déjà primaire, la contrainte unique renvoie 409.; type: boolean
 */
export type UpdateIdentifierRequest = S['UpdateIdentifierRequest'];
/**
 * Propriétés :
 * - `kind` (facultative) : type: string; values: tax_id, company_registry, national_id, social_security, other
 * - `authorityId` (facultative) : format: uuid; type: string; nullable
 * - `logoUrl` (facultative) : format: uri; type: string; nullable
 * - `label` (facultative) : type: string
 * - `exampleValue` (facultative) : Exemple fictif de valeur pour illustrer le format attendu. Ne pas utiliser de donnée personnelle réelle.; type: string; nullable
 * - `formatRegex` (facultative) : Regex de validation. Si fourni (non null), `formatConfirmed` DOIT être `true` dans le même update.; type: string; nullable
 * - `formatConfirmed` (facultative) : Format confirmé. Si passe à `false`, `formatRegex` DOIT être explicitement `null` dans le même update.; type: boolean
 * - `isEnabled` (facultative) : Schéma activé. Utiliser `false` pour « retirer » un schéma d’usage sans le supprimer (soft-disable).; type: boolean
 */
export type UpdateIdentifierSchemeRequest = S['UpdateIdentifierSchemeRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la ligne de vérification.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation concernée.; format: uuid; type: string
 * - `checkType` (obligatoire) : Type de contrôle effectué.; type: string; values: niu, identity, activity
 * - `result` (obligatoire) : Résultat du contrôle.; type: string; values: pending, verified, failed, unavailable
 * - `source` (obligatoire) : Origine du contrôle. `integration` = appel API, `manual_review` = revue humaine (checkedBy non null dans ce cas).; type: string; values: manual_review, integration
 * - `externalReference` (facultative) : Référence externe attribuée par l'administration ou le fournisseur (numéro de dossier, ID d'accusé).; type: string; nullable
 * - `checkedBy` (facultative) : UUID de l'admin ayant effectué le contrôle (null pour `integration`). Posé automatiquement par le use-case à partir de `ctx.userId`.; format: uuid; type: string; nullable
 * - `checkedAt` (obligatoire) : Date et heure du contrôle (UTC).; format: date-time; type: string
 * - `details` (obligatoire) : Détails structurés (JSONB) — champs utiles au support uniquement (`provider`, `httpStatus`, `errorCode`).; type: object
 */
export type VerificationResponse = S['VerificationResponse'];

// ─────────────────────────────────────────────────────────────
// ORGANIZATION — memberships, grants, invitations
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `organizationId` (obligatoire) : UUID de l'organisation.; format: uuid; type: string
 * - `organizationSlug` (facultative) : Slug de l'organisation (utile pour rediriger vers `/portal/<slug>` après acceptation côté customer/supplier).; type: string; nullable
 * - `kind` (obligatoire) : Nature de l'invitation acceptée.; type: string; values: staff, customer, supplier
 * - `resourceId` (obligatoire) : UUID de la ressource créée par l'acceptation. Pointe vers `organization_memberships.id` (kind=staff) ou `business_parties.id` (kind=customer|supplier).; format: uuid; type: string
 */
export type AcceptInvitationResponseDto = S['AcceptInvitationResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du grant.; format: uuid; type: string
 * - `membershipId` (obligatoire) : UUID du membership auquel le grant est rattaché.; format: uuid; type: string
 * - `roleId` (obligatoire) : UUID du rôle attribué.; format: uuid; type: string
 * - `status` (obligatoire) : Statut du grant (terminal = `revoked`).; type: string; values: active, revoked
 * - `periodFrom` (facultative) : Début de la période comptable accessible. `null` = pas de limite.; format: date; type: string; nullable
 * - `periodTo` (facultative) : Fin de la période comptable accessible. `null` = pas de limite.; format: date; type: string; nullable
 * - `validUntil` (facultative) : Date d'expiration de l'accès (indépendante de la période de données). `null` = jusqu'à révocation.; format: date-time; type: string; nullable
 * - `grantedBy` (obligatoire) : UUID de l'admin ayant accordé le grant.; format: uuid; type: string
 * - `grantedAt` (obligatoire) : Date d'octroi (UTC).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date de révocation (non null ssi `status = revoked`).; format: date-time; type: string; nullable
 * - `revokedBy` (facultative) : UUID de l'admin ayant révoqué (non null ssi `status = revoked`).; format: uuid; type: string; nullable
 */
export type AccessGrantResponse = S['AccessGrantResponse'];
/**
 * Propriétés :
 * - `roleId` (obligatoire) : UUID du rôle à attribuer. Doit être un rôle scope=organization de cette org OU un rôle système (organization_id IS NULL).; format: uuid; type: string
 * - `periodFrom` (facultative) : Début de la période comptable accessible. `null` = pas de limite.; format: date; type: string; nullable
 * - `periodTo` (facultative) : Fin de la période comptable accessible. `null` = pas de limite. Doit être ≥ `periodFrom` si les deux fournis.; format: date; type: string; nullable
 * - `validUntil` (facultative) : Date d'expiration de l'accès (datetime ISO 8601). `null` = jusqu'à révocation.; format: date-time; type: string; nullable
 */
export type CreateAccessGrantRequest = S['CreateAccessGrantRequest'];
/**
 * Propriétés :
 * - `invitationKind` (facultative) : Nature de l'invitation. Défaut : `staff`. Détermine ce qui sera créé à l'acceptation (membership + grant vs business_party).; type: string; values: staff, customer, supplier
 * - `inviteeEmail` (facultative) : Email destinataire (normalisé en minuscules). Requis si `inviteePhone` absent. Une invitation en attente pour le même contact dans la même org renvoie 409.; format: email; type: string
 * - `inviteePhone` (facultative) : Téléphone destinataire (E.164). Requis si `inviteeEmail` absent.; type: string
 * - `roleId` (facultative) : UUID du rôle cible. **Requis pour `invitationKind = staff`, interdit pour customer/supplier.** Doit référencer un rôle scope=organization de cette org OU un rôle système (rôle plateforme interdit → 400).; format: uuid; type: string; nullable
 * - `periodFrom` (facultative) : Début de la période comptable accessible (uniquement pour `invitationKind = staff`). `null` = pas de limite.; format: date; type: string; nullable
 * - `periodTo` (facultative) : Fin de la période comptable accessible. `null` = pas de limite. Doit être ≥ `periodFrom` si les deux fournis.; format: date; type: string; nullable
 * - `expiresInSeconds` (facultative) : Durée de validité du jeton en secondes. Min 1 h (`3600`), max 30 jours (`2592000`). Défaut : 7 jours (`604800`).; type: number
 */
export type CreateInvitationRequest = S['CreateInvitationRequest'];
/**
 * Propriétés :
 * - `invitationId` (obligatoire) : UUID de l'invitation créée.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation émettrice.; format: uuid; type: string
 * - `kind` (obligatoire) : Nature de l'invitation.; type: string; values: staff, customer, supplier
 * - `inviteeEmail` (facultative) : Email destinataire (`null` si invitation par téléphone).; format: email; type: string; nullable
 * - `inviteePhone` (facultative) : Téléphone destinataire (`null` si invitation par email).; type: string; nullable
 * - `expiresAt` (obligatoire) : Date d'expiration du jeton.; format: date-time; type: string
 * - `token` (obligatoire) : ⚠️ **Jeton brut — à usage unique côté client.** Transporté dans le lien d'invitation ; ne doit JAMAIS être loggué ni stocké en clair après transmission au destinataire.; type: string
 * - `previewUrl` (obligatoire) : URL de prévisualisation complète — prête à envoyer au destinataire. Contient le jeton brut en path (`/invitations/<token>`).; format: uri; type: string
 */
export type CreateInvitationResponse = S['CreateInvitationResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'invitation.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation émettrice.; format: uuid; type: string
 * - `invitationKind` (obligatoire) : Nature de l'invitation. Détermine ce qui est créé à l'acceptation : `staff` → membership + grant, `customer`/`supplier` → business_party.; type: string; values: staff, customer, supplier
 * - `inviteeEmail` (facultative) : Email invité (normalisé minuscules). `null` si invitation par téléphone.; format: email; type: string; nullable
 * - `inviteePhone` (facultative) : Téléphone invité (E.164). `null` si invitation par email.; type: string; nullable
 * - `roleId` (facultative) : UUID du rôle cible (FK `roles.id`). Non null ssi `invitationKind = staff`.; format: uuid; type: string; nullable
 * - `roleCode` (facultative) : Code du rôle (joint depuis `roles.code`). `null` pour customer/supplier.; type: string; nullable
 * - `periodFrom` (facultative) : Début de la période comptable accessible (uniquement pour les invitations staff). `null` = pas de limite.; format: date; type: string; nullable
 * - `periodTo` (facultative) : Fin de la période comptable accessible. `null` = pas de limite.; format: date; type: string; nullable
 * - `invitedBy` (obligatoire) : UUID de l'utilisateur qui a créé l'invitation.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `expiresAt` (obligatoire) : Date d'expiration du jeton. Après cette date, `status = expired` et le jeton ne peut plus être accepté.; format: date-time; type: string
 * - `acceptedAt` (facultative) : Date d'acceptation (non null ssi invitation consommée).; format: date-time; type: string; nullable
 * - `acceptedBy` (facultative) : UUID de l'utilisateur qui a accepté (non null ssi acceptée).; format: uuid; type: string; nullable
 * - `revokedAt` (facultative) : Date de révocation (non null ssi révoquée).; format: date-time; type: string; nullable
 */
export type InvitationResponse = S['InvitationResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des grants de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur opaques pour la page suivante, ou `null`.; format: uuid; type: string; nullable
 */
export type ListAccessGrantsResponseDto = S['ListAccessGrantsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des invitations de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque pour la page suivante, ou `null`.; format: uuid; type: string; nullable
 */
export type ListInvitationsResponseDto = S['ListInvitationsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des memberships de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque pour la page suivante, ou `null`.; format: uuid; type: string; nullable
 */
export type ListMembershipsResponseDto = S['ListMembershipsResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du membership.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation.; format: uuid; type: string
 * - `userId` (obligatoire) : UUID de l'utilisateur membre.; format: uuid; type: string
 * - `status` (obligatoire) : Statut du membership.; type: string; values: active, suspended, revoked
 * - `joinedAt` (obligatoire) : Date d'adhésion (UTC).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date de révocation (non null ssi `status = revoked`).; format: date-time; type: string; nullable
 * - `revokedBy` (facultative) : UUID de l'admin ayant révoqué (non null ssi `status = revoked`).; format: uuid; type: string; nullable
 * - `createdAt` (obligatoire) : Date et heure de création de la ligne (UTC).; format: date-time; type: string
 */
export type MembershipResponse = S['MembershipResponse'];
/**
 * Propriétés :
 * - `organizationId` (obligatoire) : UUID de l'organisation émettrice.; format: uuid; type: string
 * - `organizationSlug` (facultative) : Slug URL-safe de l'organisation (utilisable pour construire un lien vers son portail). `null` si l'org n'a jamais été publiée.; type: string; nullable
 * - `organizationName` (obligatoire) : Nom d'affichage de l'organisation (`tradeName` ou `legalName`).; type: string
 * - `organizationLogoUrl` (facultative) : URL HTTPS du logo de l'organisation.; format: uri; type: string; nullable
 * - `kind` (obligatoire) : Nature de l'invitation. Détermine l'écran affiché au destinataire (« Vous êtes invité comme comptable » / « comme client » / etc.).; type: string; values: staff, customer, supplier
 * - `roleCode` (facultative) : Code du rôle (uniquement pour `kind = staff`). `null` sinon.; type: string; nullable
 * - `inviteeEmail` (facultative) : Email destinataire (`null` si invitation par téléphone).; format: email; type: string; nullable
 * - `inviteePhone` (facultative) : Téléphone destinataire (`null` si invitation par email).; type: string; nullable
 * - `expiresAt` (obligatoire) : Date d'expiration du jeton.; format: date-time; type: string
 */
export type PreviewInvitationResponseDto = S['PreviewInvitationResponseDto'];
/**
 * Propriétés :
 * - `reason` (obligatoire) : Motif de la révocation (3–200 chars). Journalisé dans `audit_events.metadata`, non stocké sur le grant.; type: string
 */
export type RevokeAccessGrantRequest = S['RevokeAccessGrantRequest'];
/**
 * Propriétés :
 * - `periodFrom` (facultative) : Nouveau début de période comptable. `null` pour effacer la limite.; format: date; type: string; nullable
 * - `periodTo` (facultative) : Nouvelle fin de période comptable. `null` pour effacer la limite.; format: date; type: string; nullable
 * - `expiresInSeconds` (facultative) : Nouveau TTL en secondes (relatif à `now()`, PAS à la date de création). Min 1 h, max 30 jours.; type: number
 */
export type UpdateInvitationRequest = S['UpdateInvitationRequest'];
/**
 * Propriétés :
 * - `status` (obligatoire) : Nouveau statut. `revoked` est **terminal** — irréversible. Transitions valides : active↔suspended, active→revoked, suspended→revoked.; type: string; values: active, suspended, revoked
 * - `reason` (facultative) : Motif de la transition (obligatoire si `status=revoked`). 3 à 200 caractères. Journalisé dans `audit_events.metadata`.; type: string
 */
export type UpdateMembershipStatusRequest = S['UpdateMembershipStatusRequest'];

// ─────────────────────────────────────────────────────────────
// ORGANIZATION — exercices fiscaux & mes organisations
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `note` (facultative) : Note optionnelle (≤ 500 chars). Journalisée dans `audit_events.metadata` — pas de colonne dédiée en base.; type: string
 */
export type CloseFiscalYearRequest = S['CloseFiscalYearRequest'];
/**
 * Propriétés :
 * - `label` (obligatoire) : Libellé libre (1–40 chars). Exemples : "2026", "Exercice 2026-2027".; type: string
 * - `period` (obligatoire) : Période de l'exercice. `to` est **exclusif** (voir `FiscalYearPeriodRequest`). Le chevauchement avec un exercice existant renvoie 409.
 */
export type CreateFiscalYearRequest = S['CreateFiscalYearRequest'];
/**
 * Propriétés :
 * - `from` (obligatoire) : Début de la période (inclus).; format: date; type: string
 * - `to` (obligatoire) : Fin de la période (**exclusif**). Doit être strictement postérieur à `from`.; format: date; type: string
 */
export type FiscalYearPeriodRequest = S['FiscalYearPeriodRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des exercices (plus récents en tête).; type: array
 * - `nextCursor` (facultative) : Curseur opaque pour la page suivante, ou `null`.; format: uuid; type: string; nullable
 */
export type ListFiscalYearsResponseDto = S['ListFiscalYearsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Toutes les organisations accessibles au compte authentifié (staff + client + fournisseur). Peut contenir plusieurs entrées pour la même organisation (kind différent).; type: array
 * - `recentActivity` (obligatoire) : Activité récente de toutes les organisations accessibles où l'utilisateur possède `audit.read`, sans restriction aux actions effectuées par le compte courant.; type: array
 */
export type ListMyOrganizationsResponseDto = S['ListMyOrganizationsResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant de l'événement d'audit.; type: string
 * - `organizationName` (obligatoire) : Nom d'affichage de l'organisation concernée.; type: string
 * - `action` (obligatoire) : Action métier enregistrée dans le journal d'audit.; type: string
 * - `actorType` (obligatoire) : Type d'acteur (`user`, `system`, `support` ou `app`).; type: string
 * - `occurredAt` (obligatoire) : Date de l'événement en UTC.; format: date-time; type: string
 */
export type MyOrganizationActivityEventDto = S['MyOrganizationActivityEventDto'];
/**
 * Propriétés :
 * - `unreadNotificationsCount` (obligatoire) : Nombre de notifications non lues de l'utilisateur connecté pour cette organisation; ne compte pas les notifications des autres membres.; type: number
 * - `verificationNeedsAction` (obligatoire) : Vrai si le statut vaut `to_complete` ou `to_correct`; faux autrement. `null` sans `organization.read` ou pour les accès client/fournisseur.; type: boolean; nullable
 */
export type MyOrganizationAlertsDto = S['MyOrganizationAlertsDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant UUID de l'exercice fiscal.; format: uuid; type: string
 * - `label` (obligatoire) : Libellé de l'exercice tel qu'enregistré.; type: string
 * - `startsAt` (obligatoire) : Premier jour inclusif de la période (`YYYY-MM-DD`).; format: date; type: string
 * - `endsAt` (obligatoire) : Dernier jour inclusif de la période (`YYYY-MM-DD`); la borne supérieure de la plage SQL est exclusive.; format: date; type: string
 */
export type MyOrganizationCurrentFiscalYearDto = S['MyOrganizationCurrentFiscalYearDto'];
/**
 * Propriétés :
 * - `organizationKind` (obligatoire) : Nature juridique immuable : `individual` (personne physique) ou `legal_entity` (personne morale).; type: string; values: individual, legal_entity
 * - `legalName` (obligatoire) : Raison sociale légale de l'organisation.; type: string
 * - `tradeName` (obligatoire) : Nom commercial facultatif; `null` s'il n'est pas renseigné. Il est prioritaire sur `legalName` pour `displayName`.; type: string; nullable
 * - `sector` (obligatoire) : Secteur d'activité déclaré, ou `null` s'il n'est pas renseigné.; type: string; nullable
 * - `region` (obligatoire) : Région ou province, ou `null` si elle n’est pas renseignée.; type: string; nullable
 * - `city` (obligatoire) : Ville, ou `null` si elle n’est pas renseignée.; type: string; nullable
 * - `address` (obligatoire) : Adresse postale, ou `null` si elle n’est pas renseignée.; type: string; nullable
 * - `baseCurrency` (obligatoire) : Code devise ISO 4217 de base, immuable après création (ex. `XAF`).; type: string
 * - `verificationStatus` (obligatoire) : Statut faisant foi pour la vérification officielle : `to_complete`, `in_verification`, `verified`, `to_correct` ou `suspended`. `verificationProgress` décrit uniquement la complétude des champs du profil.; type: string; values: to_complete, in_verification, verified, to_correct, suspended
 * - `verificationProgress` (obligatoire) : Complétude des champs du profil calculée côté serveur. Un profil à 100 % ne signifie pas que l’organisation est vérifiée : le statut officiel est `verificationStatus`. Les codes `missingFields` sont destinés à être traduits par le client.
 * - `verifiedAt` (obligatoire) : Date de validation en UTC (ISO 8601); `null` tant que le statut n’est pas `verified`.; format: date-time; type: string; nullable
 * - `requireDeclarationReview` (obligatoire) : Si `true`, une déclaration doit être approuvée par une personne différente de son préparateur.; type: boolean
 * - `fiscalYearStartMonth` (obligatoire) : Mois de début de l'exercice fiscal, de 1 (janvier) à 12 (décembre).; type: number
 * - `contactEmail` (obligatoire) : Courriel de contact de l'organisation; `null` s'il n'est pas renseigné. Ce n'est pas le courriel du compte connecté.; format: email; type: string; nullable
 * - `contactPhone` (obligatoire) : Téléphone de contact au format E.164 (ex. `+237655000000`), ou `null` s'il n'est pas renseigné.; type: string; nullable
 * - `websiteUrl` (obligatoire) : URL HTTPS du site web, ou `null` si elle n’est pas renseignée.; format: uri; type: string; nullable
 * - `shortDescription` (obligatoire) : Présentation courte (200 caractères maximum), ou `null` si elle n'est pas renseignée.; type: string; nullable
 * - `longDescription` (obligatoire) : Présentation détaillée, ou `null` si elle n'est pas renseignée.; type: string; nullable
 * - `isMarketplacePublic` (obligatoire) : Indique si la fiche est publiée sur la marketplace; cela ne rend pas publiques les autres données privées.; type: boolean
 * - `createdAt` (obligatoire) : Date de création en UTC au format ISO 8601.; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date de dernière mise à jour en UTC au format ISO 8601.; format: date-time; type: string
 */
export type MyOrganizationDetailsDto = S['MyOrganizationDetailsDto'];
/**
 * Propriétés :
 * - `open` (obligatoire) : Nombre d'exercices fiscaux au statut `open`.; type: number
 * - `closed` (obligatoire) : Nombre d'exercices fiscaux au statut `closed`.; type: number
 * - `current` (obligatoire) : Exercice dont la période inclut aujourd'hui, ou `null` si aucun exercice ne couvre cette date.; type: object; nullable
 */
export type MyOrganizationFiscalYearCountsDto = S['MyOrganizationFiscalYearCountsDto'];
/**
 * Propriétés :
 * - `total` (obligatoire) : Nombre d'invitations non acceptées, non révoquées et non expirées (`expiresAt > maintenant`).; type: number
 * - `staff` (obligatoire) : Nombre d’invitations staff encore en attente; inclus dans `total`.; type: number
 * - `customer` (obligatoire) : Nombre d’invitations client encore en attente; inclus dans `total`.; type: number
 * - `supplier` (obligatoire) : Nombre d’invitations fournisseur encore en attente; inclus dans `total`.; type: number
 */
export type MyOrganizationInvitationCountsDto = S['MyOrganizationInvitationCountsDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'organisation. **Non unique dans la liste** — un même user peut avoir deux entrées (staff + client) pour la même org.; format: uuid; type: string
 * - `organizationKind` (obligatoire) : Nature juridique de l'organisation, indépendante du type d'adhésion `kind` et des rôles d'accès. `individual` désigne une personne physique; `legal_entity` une personne morale.; type: string; values: individual, legal_entity
 * - `slug` (facultative) : Slug URL-safe de l'organisation. `null` si l'org n'a jamais été publiée sur la marketplace (obligatoire pour construire un lien `/portal/<slug>` côté customer/supplier).; type: string; nullable
 * - `displayName` (obligatoire) : Nom d'affichage (`tradeName` si présent, sinon `legalName`).; type: string
 * - `logoUrl` (facultative) : URL HTTPS du logo de l'organisation (branding 0024). `null` si l'organisation n'a pas téléversé de logo.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL HTTPS de l'image de couverture de l'organisation. `null` si aucune couverture n'est configurée.; format: uri; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2 de l'organisation (pour afficher un drapeau ou grouper par pays dans le sélecteur).; type: string
 * - `kind` (obligatoire) : Nature de l'appartenance. Détermine vers quelle interface router : `staff` → `/o/<orgId>/dashboard`, `customer`/`supplier` → `/portal/<slug>`.; type: string; values: staff, customer, supplier
 * - `status` (obligatoire) : Statut de l'appartenance. Toujours `active` en pratique (le repository filtre les status ≠ actifs) — exposé pour cohérence future (suspension affichée en grisé).; type: string
 * - `joinedAt` (obligatoire) : Date d'adhésion. Pour `kind=staff` : `organization_memberships.joined_at`. Pour `kind=customer|supplier` : `business_parties.signup_at` (fallback `created_at` si `signup_at` null — cas des parties créées manuellement).; format: date-time; type: string
 * - `roleCode` (facultative) : Code du rôle principal (uniquement pour `kind=staff`). Premier `role.code` parmi les `access_grants` actifs triés par date d'octroi. `null` pour customer/supplier, ou si le membre staff n'a encore aucun grant actif (cas transitoire après acceptation d'invitation mais avant attribution du rôle).; type: string; nullable
 * - `details` (obligatoire) : Détails métier disponibles avec `organization.read`. `null` sans cette permission et pour les accès client/fournisseur.; type: object; nullable
 * - `overview` (obligatoire) : Synthèse calculée avec les permissions `members.read` et `organization.read`; les notifications non lues sont propres à l'utilisateur courant.
 */
export type MyOrganizationItemDto = S['MyOrganizationItemDto'];
/**
 * Propriétés :
 * - `active` (obligatoire) : Nombre d'adhésions staff au statut `active`.; type: number
 * - `suspended` (obligatoire) : Nombre d'adhésions staff au statut `suspended`; les adhésions révoquées sont exclues.; type: number
 */
export type MyOrganizationMemberCountsDto = S['MyOrganizationMemberCountsDto'];
/**
 * Propriétés :
 * - `members` (obligatoire) : Effectifs staff. `null` sans `members.read` et pour les accès client/fournisseur.; type: object; nullable
 * - `pendingInvitations` (obligatoire) : Invitations non acceptées, non révoquées et non expirées. `null` sans `members.read` et pour les accès client/fournisseur.; type: object; nullable
 * - `fiscalYears` (obligatoire) : Synthèse des exercices fiscaux. `null` sans `organization.read` et pour les accès client/fournisseur.; type: object; nullable
 * - `alerts` (obligatoire) : Indicateurs de suivi : notifications non lues propres à l'utilisateur courant et état de vérification si `organization.read` est accordé.
 */
export type MyOrganizationOverviewDto = S['MyOrganizationOverviewDto'];
/**
 * Propriétés :
 * - `percentage` (obligatoire) : type: number
 * - `completedCount` (obligatoire) : type: number
 * - `totalCount` (obligatoire) : type: number
 * - `missingFields` (obligatoire) : Codes des éléments manquants : `sector`, `location`, `address`, `contact`, `logo`.; type: array
 */
export type MyOrganizationVerificationProgressDto = S['MyOrganizationVerificationProgressDto'];

// ─────────────────────────────────────────────────────────────
// REFERENCE — pays, devises, locales
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `code` (obligatoire) : Code pays ISO 3166-1 alpha-2.; type: string
 * - `nameFr` (obligatoire) : type: string
 * - `nameEn` (obligatoire) : type: string
 * - `phonePrefix` (obligatoire) : Indicatif téléphonique international (E.164).; type: string
 * - `defaultCurrency` (obligatoire) : Code devise ISO 4217 par défaut du pays.; type: string
 * - `defaultLocale` (obligatoire) : Code locale ISO 639 par défaut.; type: string
 * - `timezone` (obligatoire) : Fuseau horaire IANA.; type: string
 * - `logoUrl` (obligatoire) : URL du logo associé. `null` si aucun logo n’est défini.; format: uri; type: string; nullable
 * - `isCemac` (obligatoire) : Pays membre de la CEMAC.; type: boolean
 * - `isOhada` (obligatoire) : Pays membre de l’OHADA.; type: boolean
 * - `isEnabled` (obligatoire) : Pays activé pour l’inscription. Un pays désactivé ne peut pas être choisi à la création d’organisation.; type: boolean
 */
export type CountryResponse = S['CountryResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code pays ISO 3166-1 alpha-2 (2 lettres majuscules).; type: string
 * - `nameFr` (obligatoire) : type: string
 * - `nameEn` (obligatoire) : type: string
 * - `phonePrefix` (obligatoire) : Indicatif téléphonique international.; type: string
 * - `defaultCurrency` (obligatoire) : type: string
 * - `defaultLocale` (obligatoire) : type: string
 * - `timezone` (obligatoire) : type: string
 * - `logoUrl` (facultative) : URL du logo associé. `null` si aucun logo n’est défini.; format: uri; type: string; nullable
 * - `isCemac` (facultative) : type: boolean
 * - `isOhada` (facultative) : type: boolean
 * - `isEnabled` (facultative) : type: boolean
 */
export type CreateCountryRequest = S['CreateCountryRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code devise ISO 4217 (3 lettres majuscules).; type: string
 * - `name` (obligatoire) : Nom ou libellé de la devise.; type: string
 * - `minorUnit` (obligatoire) : Nombre de décimales (0 = pas de centime, 2 = centime, 3 = millime).; type: number
 * - `isEnabled` (facultative) : Devise activée dès la création (défaut : `true`).; type: boolean
 */
export type CreateCurrencyRequest = S['CreateCurrencyRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code locale ISO 639 (2–3 lettres minuscules, ex. `fr`, `ar`, `swa`).; type: string
 * - `name` (obligatoire) : Nom de la langue dans sa propre graphie (endonyme).; type: string
 * - `logoUrl` (facultative) : URL HTTPS du logo (drapeau stylisé).; format: uri; type: string; nullable
 * - `isRtl` (facultative) : Langue à écriture droite-à-gauche (arabe, hébreu, persan). Défaut : `false`.; type: boolean
 * - `isEnabled` (facultative) : Locale activée dès la création (défaut : `true`).; type: boolean
 */
export type CreateLocaleRequest = S['CreateLocaleRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code devise ISO 4217.; type: string
 * - `name` (obligatoire) : type: string
 * - `minorUnit` (obligatoire) : Nombre de décimales (0 pour XAF/XOF, 2 pour EUR/USD). Utilisé pour arrondir les montants après conversion.; type: number
 * - `isEnabled` (obligatoire) : Devise activée pour les nouveaux enregistrements. Une devise désactivée reste lisible (historique).; type: boolean
 */
export type CurrencyResponse = S['CurrencyResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : Code ISO du dernier pays de la page (curseur keyset). `null` si dernière page.; type: string; nullable
 */
export type ListCountriesResponseDto = S['ListCountriesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : Code ISO du dernier currency de la page (curseur keyset). `null` si dernière page.; type: string; nullable
 */
export type ListCurrenciesResponseDto = S['ListCurrenciesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : Code ISO du dernier locale de la page (curseur keyset). `null` si dernière page.; type: string; nullable
 */
export type ListLocalesResponseDto = S['ListLocalesResponseDto'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code locale ISO 639 (2–3 lettres minuscules).; type: string
 * - `name` (obligatoire) : type: string
 * - `logoUrl` (facultative) : URL HTTPS du logo (drapeau stylisé).; format: uri; type: string; nullable
 * - `isRtl` (obligatoire) : La langue s’écrit de droite à gauche (arabe). Utilisé par le frontend pour basculer `dir="rtl"` sur la page HTML.; type: boolean
 * - `isEnabled` (obligatoire) : Locale activée pour les nouveaux enregistrements. Une locale désactivée reste lisible (historique) mais n’est plus proposée aux nouveaux utilisateurs.; type: boolean
 */
export type LocaleResponse = S['LocaleResponse'];
/**
 * Propriétés :
 * - `nameFr` (facultative) : type: string
 * - `nameEn` (facultative) : type: string
 * - `phonePrefix` (facultative) : type: string
 * - `defaultCurrency` (facultative) : type: string
 * - `defaultLocale` (facultative) : type: string
 * - `timezone` (facultative) : type: string
 * - `logoUrl` (facultative) : URL du logo associé. `null` si aucun logo n’est défini.; format: uri; type: string; nullable
 * - `isCemac` (facultative) : type: boolean
 * - `isOhada` (facultative) : type: boolean
 * - `isEnabled` (facultative) : Pays activé pour l’inscription. Utiliser `false` pour « retirer » un pays sans le supprimer (soft-disable).; type: boolean
 */
export type UpdateCountryRequest = S['UpdateCountryRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : type: string
 * - `minorUnit` (facultative) : Nombre de décimales (0–4).; type: number
 * - `isEnabled` (facultative) : Devise activée. Utiliser `false` pour « retirer » une devise sans la supprimer (soft-disable).; type: boolean
 */
export type UpdateCurrencyRequest = S['UpdateCurrencyRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : type: string
 * - `logoUrl` (facultative) : URL HTTPS du logo. `null` pour retirer le logo.; format: uri; type: string; nullable
 * - `isRtl` (facultative) : Langue à écriture droite-à-gauche.; type: boolean
 * - `isEnabled` (facultative) : Locale activée. Utiliser `false` pour « retirer » une locale sans la supprimer (soft-disable).; type: boolean
 */
export type UpdateLocaleRequest = S['UpdateLocaleRequest'];

// ─────────────────────────────────────────────────────────────
// REFERENCE — administrations & centres fiscaux
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2.; type: string
 * - `code` (obligatoire) : Code technique (snake_case, unique global).; type: string
 * - `name` (obligatoire) : type: string
 * - `kind` (obligatoire) : type: string; values: tax, customs, social_security, treasury, other
 * - `logoUrl` (facultative) : URL du logo associé. `null` si aucun logo n’est défini.; format: uri; type: string; nullable
 * - `websiteUrl` (facultative) : URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.; format: uri; type: string; nullable
 */
export type CreateTaxAuthorityRequest = S['CreateTaxAuthorityRequest'];
/**
 * Propriétés :
 * - `authorityId` (obligatoire) : UUID de l’administration fiscale parente.; format: uuid; type: string
 * - `code` (obligatoire) : Code technique (snake_case, unique par administration).; type: string
 * - `name` (obligatoire) : type: string
 * - `category` (facultative) : Catégorie libre (`CGE`, `CDI`, `CIME`).; type: string; nullable
 * - `city` (facultative) : Ville où se trouve le centre des impôts. `null` si aucune ville n’est renseignée.; type: string; nullable
 * - `isActive` (facultative) : Centre actif dès la création (défaut : `true`).; type: boolean
 */
export type CreateTaxCentreRequest = S['CreateTaxCentreRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : Curseur opaque (base64url) pour la page suivante. `null` si dernière page.; type: string; nullable
 */
export type ListTaxAuthoritiesResponseDto = S['ListTaxAuthoritiesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `count` (obligatoire) : Nombre de résultats retournés (borné par `limit`). Si égal à `limit`, il se peut qu’il y ait d’autres résultats — affiner le filtre `authorityId` pour voir le reste.; type: number
 */
export type ListTaxCentresResponseDto = S['ListTaxCentresResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2.; type: string
 * - `code` (obligatoire) : Code technique (unique global, snake_case).; type: string
 * - `name` (obligatoire) : Nom officiel de l’administration.; type: string
 * - `kind` (obligatoire) : Type d’administration. `tax` = impôts, `customs` = douanes, `social_security` = sécurité sociale, `treasury` = trésor, `other` = autre.; type: string; values: tax, customs, social_security, treasury, other
 * - `logoUrl` (facultative) : URL du logo associé. `null` si aucun logo n’est défini.; format: uri; type: string; nullable
 * - `websiteUrl` (facultative) : URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.; format: uri; type: string; nullable
 * - `createdAt` (obligatoire) : format: date-time; type: string
 */
export type TaxAuthorityResponse = S['TaxAuthorityResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `authorityId` (obligatoire) : format: uuid; type: string
 * - `code` (obligatoire) : Code technique (unique par administration — pas globalement).; type: string
 * - `name` (obligatoire) : Nom officiel du centre.; type: string
 * - `category` (facultative) : Catégorie libre (ex. `CGE`, `CDI`, `CIME`).; type: string; nullable
 * - `city` (facultative) : Ville du centre (donnée personnelle potentielle).; type: string; nullable
 * - `isActive` (obligatoire) : Centre actif. Un centre inactif n’est plus proposé pour le rattachement fiscal d’une nouvelle organisation, mais reste référencé par les organisations existantes.; type: boolean
 */
export type TaxCentreResponse = S['TaxCentreResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : Code du dernier centre de la page courante, à envoyer comme curseur. `null` si dernière page.; type: string; nullable
 */
export type TaxCentresByAuthorityResponseDto = S['TaxCentresByAuthorityResponseDto'];
/**
 * Propriétés :
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2. Le code doit correspondre à un pays existant.; type: string
 * - `code` (facultative) : Code technique unique global (snake_case).; type: string
 * - `name` (facultative) : type: string
 * - `kind` (facultative) : type: string; values: tax, customs, social_security, treasury, other
 * - `logoUrl` (facultative) : URL du logo associé. `null` si aucun logo n’est défini.; format: uri; type: string; nullable
 * - `websiteUrl` (facultative) : URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.; format: uri; type: string; nullable
 */
export type UpdateTaxAuthorityRequest = S['UpdateTaxAuthorityRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : type: string
 * - `category` (facultative) : Catégorie administrative du centre des impôts (ex. `CGE`, `CDI`, `CIME`). `null` si aucune catégorie n’est renseignée.; type: string; nullable
 * - `city` (facultative) : Ville où se trouve le centre des impôts. `null` si aucune ville n’est renseignée.; type: string; nullable
 * - `isActive` (facultative) : Centre actif. Utiliser `false` pour « retirer » un centre d’usage sans le supprimer (soft-disable).; type: boolean
 */
export type UpdateTaxCentreRequest = S['UpdateTaxCentreRequest'];

// ─────────────────────────────────────────────────────────────
// REFERENCE — schémas d'identifiant & taux de change
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `from` (obligatoire) : Devise source (ISO 4217).; type: string
 * - `to` (obligatoire) : Devise cible (ISO 4217).; type: string
 * - `amount` (obligatoire) : Montant à convertir. Le use-case le sérialise en string côté serveur pour préserver la précision NUMERIC(18,2).; type: number
 * - `date` (facultative) : Date de référence (YYYY-MM-DD). Défaut : aujourd’hui. Utilise le taux le plus récent ≤ cette date.; format: date; type: string
 */
export type ConvertAmountRequest = S['ConvertAmountRequest'];
/**
 * Propriétés :
 * - `amount` (obligatoire) : Montant source (inchangé).; type: number
 * - `from` (obligatoire) : type: string
 * - `to` (obligatoire) : type: string
 * - `rate` (obligatoire) : Taux appliqué (1 unité de `from` = `rate` unités de `to`). `1` si `from === to`.; type: string
 * - `rateDate` (obligatoire) : Date du taux appliqué.; type: string
 * - `converted` (obligatoire) : Montant converti (Decimal sérialisé en string pour éviter les pertes de précision JSON).; type: string
 * - `rateSource` (facultative) : Source du taux appliqué. `null` si `from === to` (pas de conversion nécessaire).; type: string; nullable; values: fixed_parity, central_bank, provider, manual,
 * - `isFixed` (obligatoire) : Le taux appliqué est une parité fixe officielle.; type: boolean
 */
export type ConvertAmountResponse = S['ConvertAmountResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `baseCurrency` (obligatoire) : Devise de base.; type: string
 * - `quoteCurrency` (obligatoire) : Devise de cotation.; type: string
 * - `rate` (obligatoire) : Taux : 1 unité de base = `rate` unités de cotation. Sérialisé en string pour préserver la précision NUMERIC(20,10).; type: string
 * - `rateDate` (obligatoire) : Date de validité du taux (YYYY-MM-DD).; type: string
 * - `source` (obligatoire) : type: string; values: fixed_parity, central_bank, provider, manual
 * - `sourceReference` (obligatoire) : Référence officielle de la source (BEAC, contrat…).; type: string
 * - `isFixed` (obligatoire) : Parité officielle fixe (ex. EUR/XAF). Dérivé de la source : `isFixed = (source === "fixed_parity")`.; type: boolean
 * - `recordedBy` (facultative) : Utilisateur qui a enregistré le taux. `null` si enregistré par un automatisme (worker sync, seed).; format: uuid; type: string; nullable
 * - `recordedAt` (obligatoire) : format: date-time; type: string
 */
export type ExchangeRateResponse = S['ExchangeRateResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `code` (obligatoire) : type: string
 * - `name` (obligatoire) : type: string
 * - `countryCode` (obligatoire) : type: string
 * - `logoUrl` (facultative) : format: uri; type: string; nullable
 */
export type IdentifierSchemeAuthorityResponse = S['IdentifierSchemeAuthorityResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code technique (unique global, snake_case).; type: string
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2. `null` pour un schéma global (applicable à tous les pays, ex. `iban`).; type: string; nullable
 * - `authorityId` (obligatoire) : Administration fiscale associée au schéma, si applicable.; format: uuid; type: string; nullable
 * - `logoUrl` (obligatoire) : Logo propre au schéma, affiché avant celui de son administration.; format: uri; type: string; nullable
 * - `authority` (obligatoire) : Administration fiscale résolue avec son logo de repli.; type: object; nullable
 * - `kind` (obligatoire) : Type d’identifiant. `tax_id` = identifiant fiscal (NIU), `company_registry` = registre du commerce (RCCM), `national_id` = pièce d’identité nationale (CNI), `social_security` = sécurité sociale, `other` = autre.; type: string; values: tax_id, company_registry, national_id, social_security, other
 * - `label` (obligatoire) : Libellé affiché.; type: string
 * - `exampleValue` (obligatoire) : Exemple fictif de valeur pour illustrer le format attendu. Ne pas utiliser de donnée personnelle réelle.; type: string; nullable
 * - `formatRegex` (facultative) : Regex de validation du format. **Non null uniquement si `formatConfirmed = true`** (CHECK DB `identifier_schemes_regex_needs_confirmation`).; type: string; nullable
 * - `formatConfirmed` (obligatoire) : Le format a été confirmé par une source officielle. Tant que faux, aucune validation de format n’est appliquée côté serveur (saisie libre, mais traçée).; type: boolean
 * - `isEnabled` (obligatoire) : Schéma activé pour les nouveaux enregistrements. Un schéma désactivé reste visible sur les organisations existantes mais n’est plus proposé aux nouvelles saisies.; type: boolean
 */
export type IdentifierSchemeResponse = S['IdentifierSchemeResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : Curseur opaque (base64url) pour la page suivante. `null` si dernière page.; type: string; nullable
 */
export type ListExchangeRatesResponseDto = S['ListExchangeRatesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : Code technique du dernier schéma de la page (curseur keyset). `null` si dernière page.; type: string; nullable
 */
export type ListIdentifierSchemesResponseDto = S['ListIdentifierSchemesResponseDto'];

// ─────────────────────────────────────────────────────────────
// TAX — référentiels, règles, obligations et calculs
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `obligationId` (obligatoire) : Obligation appartenant à l’organisation active; sa période, sa règle et sa devise sont résolues par le serveur.; format: uuid; type: string
 * - `inputs` (obligatoire) : Valeurs numériques nommées requises par la formule publiée. Les montants transmis sous forme de chaîne conservent leur précision décimale.; type: object
 * - `accountingEntryIds` (facultative) : UUID d’écritures validées, de la même organisation et période, conservées comme pièces justificatives.; type: array
 * - `supersedesId` (facultative) : Calcul antérieur remplacé; il doit appartenir à la même organisation et à la même obligation.; format: uuid; type: object; nullable
 */
export type CalculateTaxRequest = S['CalculateTaxRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code technique unique et stable. Une fois créé, il ne peut plus être modifié.; type: string
 * - `label` (obligatoire) : Libellé affiché aux organisations.; type: string
 * - `description` (facultative) : Description fonctionnelle facultative.; type: string; nullable
 * - `frequency` (obligatoire) : Périodicité déclarative du type.; type: string; values: monthly, quarterly, annual, one_off
 * - `countryCode` (facultative) : Pays ISO alpha-2; null définit un type supranational. Une administration impose un pays.; type: string; nullable
 * - `authorityId` (facultative) : Administration compétente, nécessairement dans le pays choisi.; format: uuid; type: string; nullable
 * - `logoUrl` (facultative) : URL HTTPS du logo propre au type d’obligation.; format: uri; type: string; nullable
 * - `sourceReference` (facultative) : Citation légale ou administrative documentaire; sa présence ne vaut pas validation juridique.; type: string; nullable
 * - `sourceUrl` (facultative) : URL HTTPS vers la source officielle.; format: uri; type: string; nullable
 * - `isActive` (facultative) : Active le type pour les lectures organisationnelles.; type: boolean
 */
export type CreateTaxObligationTypeRequest = S['CreateTaxObligationTypeRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code technique unique, en minuscules; il est immuable après création.; type: string
 * - `label` (obligatoire) : Libellé descriptif du régime, sans valeur normative implicite.; type: string
 * - `description` (facultative) : Description facultative. Les règles juridiques restent documentées dans leurs jeux de règles.; type: string; nullable
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2; null ou absent pour un régime global.; type: string; nullable
 * - `authorityKind` (facultative) : Type d’administration auquel le régime s’applique.; type: string; values: tax, customs, social_security, treasury, other
 * - `isActive` (facultative) : Activation initiale. Un régime inactif reste consultable par la plateforme mais ne peut pas être affecté.; type: boolean
 */
export type CreateTaxRegimeRequest = S['CreateTaxRegimeRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Écritures justificatives de la page courante.; type: array
 * - `nextCursor` (facultative) : UUID de la dernière source de cette page, utilisable comme cursor; null si la page est terminale.; type: object; nullable
 */
export type ListTaxCalculationEntriesResponseDto = S['ListTaxCalculationEntriesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (facultative) : type: object; nullable
 */
export type ListTaxCalculationsResponseDto = S['ListTaxCalculationsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `total` (obligatoire) : type: number
 * - `nextCursor` (obligatoire) : Curseur opaque de la page suivante, ou null en fin de liste.; type: string; nullable
 */
export type ListTaxCalculatorsResponse = S['ListTaxCalculatorsResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Types correspondant aux filtres, dans l’ordre du plus récent.; type: array
 * - `nextCursor` (obligatoire) : Curseur opaque de la page suivante.; type: string; nullable
 */
export type ListTaxObligationTypesResponseDto = S['ListTaxObligationTypesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Régimes correspondant aux filtres, triés du plus récent.; type: array
 * - `nextCursor` (obligatoire) : Curseur opaque à fournir pour obtenir la page suivante, ou null en fin de liste.; type: string; nullable
 */
export type ListTaxRegimesResponseDto = S['ListTaxRegimesResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant immuable de l’obligation.; format: uuid; type: string
 * - `organizationId` (obligatoire) : Organisation propriétaire; exposée dans la vue plateforme.; format: uuid; type: string
 * - `obligationTypeId` (obligatoire) : Type d’obligation référencé.; format: uuid; type: string
 * - `obligationCode` (obligatoire) : Code stable du type d’obligation.; type: string
 * - `obligationLabel` (obligatoire) : Libellé du type d’obligation.; type: string
 * - `frequency` (obligatoire) : type: string; values: monthly, quarterly, annual, one_off
 * - `periodStart` (obligatoire) : Premier jour inclus de la période.; format: date; type: string
 * - `periodEnd` (obligatoire) : Dernier jour inclus de la période.; format: date; type: string
 * - `dueDate` (obligatoire) : Échéance déterminée par la règle publiée.; format: date; type: string
 * - `status` (obligatoire) : type: string; values: open, completed, waived
 * - `generatedAt` (obligatoire) : Instant de génération UTC.; format: date-time; type: string
 * - `completedAt` (facultative) : format: date-time; type: object; nullable
 * - `waivedReason` (facultative) : Motif de dispense, uniquement si le statut est waived.; type: object; nullable
 * - `declarationCaseId` (facultative) : format: uuid; type: object; nullable
 * - `declarationReference` (facultative) : type: object; nullable
 * - `declarationStatus` (facultative) : type: object; nullable
 * - `daysUntilDue` (obligatoire) : Nombre de jours entre aujourd’hui et l’échéance; peut être négatif.; type: number
 * - `isOverdue` (obligatoire) : Vrai si l’obligation ouverte est échue et non déclarée.; type: boolean
 */
export type OrganizationObligationResponse = S['OrganizationObligationResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant immuable de l’affectation.; format: uuid; type: string
 * - `organizationId` (obligatoire) : Organisation propriétaire, déterminée par le contexte de session.; format: uuid; type: string
 * - `regime` (obligatoire) : Référence du régime choisi pour la période.
 * - `validDuring` (obligatoire) : Période `[from, to)`; `from` est inclusif et `to` exclusif. `to: null` signifie sans borne supérieure.; type: object
 * - `source` (obligatoire) : Origine enregistrée. Les clients organisationnels ne peuvent créer que `declared_by_user`.; type: string; values: declared_by_user, determined_by_rules, official_confirmation
 * - `assignedBy` (obligatoire) : Utilisateur ayant soumis la déclaration; null pour les données importées sans acteur.; format: uuid; type: string; nullable
 * - `createdAt` (obligatoire) : Date et heure de création de l’affectation.; format: date-time; type: string
 */
export type OrganizationRegimeAssignmentResponse = S['OrganizationRegimeAssignmentResponse'];
/**
 * Propriétés :
 * - `calculationId` (obligatoire) : Calcul fiscal propriétaire de cette preuve comptable.; format: uuid; type: string
 * - `accountingEntryId` (obligatoire) : Écriture comptable validée qui a été utilisée comme justificatif.; format: uuid; type: string
 * - `organizationId` (obligatoire) : Organisation propriétaire, identique à celle du calcul et de l’écriture.; format: uuid; type: string
 * - `amountUsed` (obligatoire) : Montant de référence de l’écriture comptable conservé pour ce calcul, en devise de base et avec sa précision décimale.; type: string
 */
export type TaxCalculationEntryResponse = S['TaxCalculationEntryResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant immuable du calcul.; format: uuid; type: string
 * - `organizationId` (obligatoire) : Organisation propriétaire, déterminée par les gardes tenant.; format: uuid; type: string
 * - `obligationId` (obligatoire) : Obligation fiscale dont ce calcul constitue un instantané.; format: uuid; type: string
 * - `ruleId` (obligatoire) : Règle fiscale exacte référencée par l’obligation calculée.; format: uuid; type: string
 * - `periodStart` (obligatoire) : Premier jour inclus de la période de l’obligation.; format: date; type: string
 * - `periodEnd` (obligatoire) : Dernier jour inclus de la période de l’obligation.; format: date; type: string
 * - `inputs` (obligatoire) : Entrées numériques fournies pour l’évaluation et conservées sans modification. Les clés correspondent aux variables de la formule publiée.; type: object
 * - `resultAmount` (obligatoire) : Montant proposé par tax-engine, arrondi à deux décimales et conservé dans la devise de base de l’organisation.; type: string
 * - `currency` (obligatoire) : Devise de base de l’organisation.; type: string
 * - `explanation` (obligatoire) : Étapes explicatives déterministes retournées par tax-engine; chaque objet expose les libellés et valeurs de calcul correspondants.; type: array
 * - `isOfficial` (obligatoire) : Valeur calculée par la base; vrai uniquement si la règle était publiée, non démonstrative et valide à la fin de période.; type: boolean
 * - `isDemonstration` (obligatoire) : Valeur calculée par la base à partir du jeu de règles; un calcul démonstratif ne devient jamais officiel.; type: boolean
 * - `calculatedBy` (obligatoire) : Utilisateur authentifié qui a déclenché ce calcul.; format: uuid; type: string
 * - `calculatedAt` (obligatoire) : Date et heure UTC auxquelles le résultat a été enregistré.; format: date-time; type: string
 * - `supersedesId` (facultative) : Calcul antérieur de la même obligation remplacé par cet instantané, le cas échéant.; format: uuid; type: object; nullable
 */
export type TaxCalculationResponse = S['TaxCalculationResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant de l’administration fiscale.; format: uuid; type: string
 * - `code` (obligatoire) : Code technique stable de l’administration.; type: string
 * - `name` (obligatoire) : Nom public de l’administration.; type: string
 * - `kind` (obligatoire) : Nature administrative normalisée.; type: string; values: tax, customs, social_security, treasury, other
 * - `countryCode` (obligatoire) : Pays associé à l’administration.; type: string
 * - `logoUrl` (obligatoire) : URL du logo, si elle est renseignée.; format: uri; type: string; nullable
 * - `websiteUrl` (obligatoire) : Site officiel de l’administration, si disponible.; format: uri; type: string; nullable
 */
export type TaxObligationTypeAuthorityDto = S['TaxObligationTypeAuthorityDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant immuable du type.; format: uuid; type: string
 * - `code` (obligatoire) : Code métier stable, unique et non modifiable.; type: string
 * - `label` (obligatoire) : Libellé destiné aux utilisateurs.; type: string
 * - `description` (obligatoire) : Description fonctionnelle, absente si non documentée.; type: string; nullable
 * - `frequency` (obligatoire) : Périodicité déclarative du type.; type: string; values: monthly, quarterly, annual, one_off
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2; null signifie supranational.; type: string; nullable
 * - `authority` (obligatoire) : Administration compétente du même pays, si associée.; type: object; nullable
 * - `logoUrl` (obligatoire) : URL HTTPS du logo propre au type, si elle est renseignée.; format: uri; type: string; nullable
 * - `sourceReference` (obligatoire) : Référence légale ou administrative documentée, si elle a été fournie; sa présence ne vaut pas validation juridique.; type: string; nullable
 * - `sourceUrl` (obligatoire) : Lien HTTPS vers la source officielle, si disponible.; format: uri; type: string; nullable
 * - `isActive` (obligatoire) : Si false, le type n’est plus proposé aux organisations.; type: boolean
 * - `createdAt` (obligatoire) : Date de création au format ISO 8601.; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date de dernière modification au format ISO 8601.; format: date-time; type: string
 */
export type TaxObligationTypeResponse = S['TaxObligationTypeResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant immuable du régime fiscal.; format: uuid; type: string
 * - `code` (obligatoire) : Code métier unique et immuable du régime.; type: string
 * - `label` (obligatoire) : Libellé administratif du régime.; type: string
 * - `description` (obligatoire) : Description non normative; les conditions fiscales vérifiées restent dans les jeux de règles.; type: string; nullable
 * - `countryCode` (obligatoire) : Pays ISO associé; null signifie que le référentiel est global ou supranational.; type: string; nullable
 * - `authorityKind` (obligatoire) : Type d’administration auquel ce régime est applicable.; type: string; values: tax, customs, social_security, treasury, other
 * - `isActive` (obligatoire) : Indique si le régime est proposé pour les nouvelles affectations.; type: boolean
 * - `createdAt` (obligatoire) : Horodatage de création au format ISO 8601.; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Horodatage de la dernière modification au format ISO 8601.; format: date-time; type: string
 */
export type TaxRegimeResponse = S['TaxRegimeResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : type: string; values: progressive_standard, progressive_with_fixed, social_contribution, corporate_tax, vat_standard, percentage_with_regime, simple_percentage
 * - `standardRate` (facultative) : Obligatoire pour corporate_tax et percentage_with_regime. Taux normal appliqué lorsqu’aucune condition de taux réduit ne correspond.; nullable
 * - `minimumAmount` (facultative) : nullable
 * - `minimumRate` (facultative) : nullable
 * - `minimumBase` (facultative) : type: string; nullable
 * - `atRate` (facultative) : nullable
 * - `reducedRate` (facultative) : nullable
 * - `reducedRateCondition` (facultative) : type: object; nullable
 * - `exemptionRules` (facultative) : type: object; nullable
 */
export type TaxRuleCalculatorRequest = S['TaxRuleCalculatorRequest'];
/**
 * Propriétés :
 * - `label` (facultative) : Nouveau libellé affiché aux organisations.; type: string
 * - `description` (facultative) : Nouvelle description; null efface la description actuelle.; type: string; nullable
 * - `frequency` (facultative) : Nouvelle périodicité déclarative.; type: string; values: monthly, quarterly, annual, one_off
 * - `countryCode` (facultative) : Nouveau pays ISO alpha-2; null signifie supranational et nécessite de retirer l’administration associée.; type: string; nullable
 * - `authorityId` (facultative) : Nouvelle administration; null retire l’association actuelle.; format: uuid; type: string; nullable
 * - `logoUrl` (facultative) : Nouvelle URL HTTPS du logo; null retire le logo propre au type.; format: uri; type: string; nullable
 * - `sourceReference` (facultative) : Nouvelle citation légale ou administrative documentaire; sa présence ne vaut pas validation juridique.; type: string; nullable
 * - `sourceUrl` (facultative) : Nouvelle URL HTTPS; null efface la référence web.; format: uri; type: string; nullable
 * - `isActive` (facultative) : Désactive ou réactive le type sans supprimer son historique.; type: boolean
 */
export type UpdateTaxObligationTypeRequest = S['UpdateTaxObligationTypeRequest'];
/**
 * Propriétés :
 * - `label` (facultative) : Nouveau libellé; le code stable ne peut pas être modifié.; type: string
 * - `description` (facultative) : Nouvelle description; null efface la description existante.; type: string; nullable
 * - `isActive` (facultative) : Désactive ou réactive la proposition du régime sans supprimer les affectations historiques.; type: boolean
 */
export type UpdateTaxRegimeRequest = S['UpdateTaxRegimeRequest'];

// ─────────────────────────────────────────────────────────────
// ACCOUNTING — catégories, écritures, périodes, tiers
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `categoryId` (obligatoire) : Identifiant de la catégorie comptable.; format: uuid; type: string
 * - `categoryCode` (obligatoire) : Code de référence de la catégorie.; type: string
 * - `categoryLabel` (obligatoire) : Libellé de la catégorie comptable.; type: string
 * - `kind` (obligatoire) : Nature de l’écriture de trésorerie associée.; type: string; values: income, expense
 * - `isSystem` (obligatoire) : Vrai pour une catégorie système partagée; faux pour une catégorie locale.; type: boolean
 * - `isActive` (obligatoire) : Indique si la catégorie peut être utilisée actuellement.; type: boolean
 * - `description` (obligatoire) : Description facultative de la catégorie, sinon null.; type: string; nullable
 * - `defaultAccountNumber` (obligatoire) : Numéro recommandé par le référentiel; ne garantit pas qu’un mapping existe.; type: string; nullable
 * - `counterpartyAccountNumber` (obligatoire) : Numéro de contrepartie recommandé par le référentiel, à titre informatif.; type: string; nullable
 * - `accountClass` (obligatoire) : Classe comptable de référence, ou null si non définie.; type: number; nullable
 * - `ledgerKind` (obligatoire) : Nature/type de compte recommandé, ou null si non défini.; type: string; nullable
 * - `ledgerAccountId` (obligatoire) : Compte actuellement associé pour cette organisation; null si non configuré.; format: uuid; type: string; nullable
 * - `ledgerAccountNumber` (obligatoire) : Numéro du compte lié; null si aucune correspondance.; type: string; nullable
 * - `ledgerAccountLabel` (obligatoire) : Libellé du compte lié; null si aucune correspondance.; type: string; nullable
 * - `ledgerAccountKind` (obligatoire) : Type du compte lié; null si aucune correspondance.; type: string; nullable
 * - `ledgerAccountOrganizationId` (obligatoire) : Organisation propriétaire du compte, ou null pour un compte global.; format: uuid; type: string; nullable
 * - `ledgerAccountIsActive` (obligatoire) : Activité du compte lié; null en l’absence de correspondance.; type: boolean; nullable
 */
export type AccountingCategoryAccountResponse = S['AccountingCategoryAccountResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la catégorie.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire; null pour une catégorie système.; format: uuid; type: string; nullable
 * - `organizationName` (facultative) : Nom commercial, sinon nom légal, de l’organisation propriétaire.; type: string; nullable
 * - `isSystem` (obligatoire) : Vrai pour une catégorie système partagée; faux pour une catégorie propre à une organisation.; type: boolean
 * - `kind` (obligatoire) : Nature : `income` (recette) ou `expense` (dépense). **Immuable après création.**; type: string; values: income, expense
 * - `code` (obligatoire) : Code technique stable (snake_case). **Immuable après création.** Unique par couple `(kind, code)` dans sa portée.; type: string
 * - `label` (obligatoire) : Libellé affiché (1–120 caractères).; type: string
 * - `defaultAccountNumber` (obligatoire) : Numéro du compte d’imputation par défaut. Null si non configuré.; type: string; nullable
 * - `accountClass` (obligatoire) : Classe comptable du compte par défaut, de 1 à 8. Null si non configurée.; type: number; nullable
 * - `description` (obligatoire) : Description métier de la catégorie, ou null.; type: string; nullable
 * - `counterpartyAccountNumber` (obligatoire) : Numéro du compte de contrepartie, ou null.; type: string; nullable
 * - `ledgerKind` (obligatoire) : Type de compte du grand livre associé, ou null.; type: string; nullable; values: asset, liability, equity, income, expense, other
 * - `isActive` (obligatoire) : Catégorie active — sélectionnable dans le formulaire d’écriture. Une catégorie désactivée reste lisible (écritures historiques).; type: boolean
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 */
export type AccountingCategoryResponse = S['AccountingCategoryResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’écriture.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire. Déduit de `ctx.organizationId` à la création, immuable.; format: uuid; type: string
 * - `entryNumber` (obligatoire) : Numéro lisible unique par organisation (ex. `TRX-2026-0042`). Généré par `DocumentSequencesRepository.nextValue`. **Immuable.**; type: string
 * - `kind` (obligatoire) : Nature : `income` (recette) ou `expense` (dépense). **Immuable.**; type: string; values: income, expense
 * - `entryDate` (obligatoire) : Date de l’opération (YYYY-MM-DD).; format: date; type: string
 * - `amount` (obligatoire) : Montant dans la devise de l’écriture (`currency`), NUMERIC(18,2). Sérieusement positif.; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217 du montant.; type: string
 * - `categoryId` (obligatoire) : UUID de la catégorie comptable (`kind` doit correspondre).; format: uuid; type: string
 * - `description` (obligatoire) : Description libre (1–500 caractères).; type: string
 * - `paymentMethod` (facultative) : Mode de paiement connu de l’opération.; type: string; nullable; values: cash, bank_transfer, mobile_money, other
 * - `partyId` (facultative) : UUID du tiers (client ou fournisseur) concerné, si applicable.; format: uuid; type: string; nullable
 * - `status` (obligatoire) : Statut dans le cycle de vie : `draft`, `validated`, `corrected` ou `cancelled`.; type: string; values: draft, validated, corrected, cancelled
 * - `createdBy` (obligatoire) : UUID de l’utilisateur créateur (immuable).; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 * - `validatedAt` (facultative) : Date de validation. `null` tant que `status` n’est pas `validated` / `corrected` / `cancelled`.; format: date-time; type: string; nullable
 * - `validatedBy` (facultative) : UUID de l’utilisateur qui a validé.; format: uuid; type: string; nullable
 * - `correctsEntryId` (facultative) : UUID de l’écriture corrigée par celle-ci. Renseigné uniquement pour les écritures correctives.; format: uuid; type: string; nullable
 * - `correctionReason` (facultative) : Motif de la correction (≥ 3 caractères). Renseigné uniquement pour les écritures correctives.; type: string; nullable
 * - `cancelledAt` (facultative) : Date d’annulation. `null` tant que `status ≠ cancelled`.; format: date-time; type: string; nullable
 * - `cancelledBy` (facultative) : UUID de l’utilisateur qui a annulé.; format: uuid; type: string; nullable
 * - `cancellationReason` (facultative) : Motif de l’annulation (≥ 3 caractères). Renseigné uniquement pour les écritures annulées.; type: string; nullable
 * - `exchangeRate` (obligatoire) : Taux de conversion appliqué de `currency` vers la devise de référence de l’organisation. `1` si `currency` == devise org.; type: string
 * - `amountBase` (obligatoire) : Montant converti dans la devise de référence de l’organisation, NUMERIC(18,2). Positif.; type: string
 * - `exchangeRateId` (facultative) : UUID du taux de change utilisé (FK `exchange_rates.id`). `null` si conversion par défaut (devise = devise org).; format: uuid; type: string; nullable
 * - `financialAccountId` (facultative) : UUID du compte de trésorerie rattaché (pour le rapprochement).; format: uuid; type: string; nullable
 * - `journalEntryId` (facultative) : UUID de l’écriture de journal liée (partie double).; format: uuid; type: string; nullable
 * - `rowVersion` (obligatoire) : Version de la ligne, incrémentée à chaque modification (verrou optimiste — voir `bump_row_version`).; type: number
 * - `hasDocument` (facultative) : Indicateur calculé par la vue `v_accounting_entries_overview` : **vrai** si l’écriture a AU MOINS UNE pièce justificative rattachée (`document_links` pointant sur cette écriture, dont le `documents.deleted_at IS NULL`). **Présent uniquement** dans les réponses de `GET /` (liste) et `GET /:id` (détail). Absent des réponses de mutation.; type: boolean
 * - `receiptMissing` (facultative) : Indicateur calculé par la vue : **vrai** si l’écriture est `validated` ET n’a **AUCUNE** pièce justificative rattachée. Pilote le badge « Receipt missing » de l’écran Transactions (cf. UC-03). Faux pour les brouillons et les écritures non validées (l’absence de justificatif n’est pas encore un manquement). **Présent uniquement** dans les réponses de `GET /` (liste) et `GET /:id` (détail). Absent des réponses de mutation.; type: boolean
 */
export type AccountingEntryResponse = S['AccountingEntryResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la période.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire. Déduit de `ctx.organizationId` à la création, immuable.; format: uuid; type: string
 * - `periodFrom` (obligatoire) : Borne BASSE de la période — INCLUSIVE (YYYY-MM-DD). Correspond à `lower(period)` en base.; format: date; type: string
 * - `periodTo` (obligatoire) : Borne HAUTE de la période — INCLUSIVE (YYYY-MM-DD). Correspond à `(upper(period) - 1 jour)` en base (le `daterange` PostgreSQL est `[lower, upper)` — la conversion rend la borne haute inclusive côté client).; format: date; type: string
 * - `status` (obligatoire) : Statut : `open` (mutable via close) ou `closed` (terminal).; type: string; values: open, closed
 * - `closedAt` (facultative) : Date et heure de clôture (UTC). `null` tant que `status = open`.; format: date-time; type: string; nullable
 * - `closedBy` (facultative) : UUID de l’utilisateur qui a clôturé. `null` tant que `status = open`.; format: uuid; type: string; nullable
 */
export type AccountingPeriodResponse = S['AccountingPeriodResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du tiers.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire. Déduit de `ctx.organizationId` à la création, immuable.; format: uuid; type: string
 * - `name` (obligatoire) : Nom affiché du tiers (raison sociale, nom commercial ou nom du contact).; type: string
 * - `isCustomer` (obligatoire) : Vrai si le tiers peut être facturé (client). Un tiers peut être à la fois client et fournisseur.; type: boolean
 * - `isSupplier` (obligatoire) : Vrai si le tiers est un fournisseur.; type: boolean
 * - `phone` (facultative) : Téléphone au format E.164.; type: string; nullable
 * - `email` (facultative) : Email (forcé en minuscules).; format: email; type: string; nullable
 * - `city` (facultative) : Ville.; type: string; nullable
 * - `address` (facultative) : Adresse postale complète.; type: string; nullable
 * - `logoUrl` (facultative) : URL HTTPS du logo du tiers.; type: string; nullable
 * - `taxIdentifier` (facultative) : Identifiant fiscal (NIU ou équivalent). UPPERCASE. Toujours accompagné de `taxIdentifierScheme`.; type: string; nullable
 * - `taxIdentifierScheme` (facultative) : Schéma d’identifiant fiscal (FK `identifier_schemes.code`). Toujours accompagné de `taxIdentifier`.; type: string; nullable
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2.; type: string; nullable
 * - `notes` (facultative) : Notes libres sur le tiers.; type: string; nullable
 * - `userId` (facultative) : UUID du compte applicatif lié à ce tiers (portail client / fournisseur). `null` pour un tiers saisi manuellement par un admin (aucun compte associé). **Immuable** une fois posé.; format: uuid; type: string; nullable
 * - `signupSource` (facultative) : Origine du rattachement du compte à ce tiers. `null` si `userId = null`. Valeurs : `landing`, `marketplace`, `invitation`, `manual`, `import`.; type: string; nullable; values: landing, marketplace, invitation, manual, import
 * - `invitedBy` (facultative) : UUID du staff qui a émis l’invitation, si `signupSource = invitation`. `null` sinon.; format: uuid; type: string; nullable
 * - `signupAt` (facultative) : Date de liaison du compte à ce tiers (datetime ISO). `null` si `userId = null`.; format: date-time; type: string; nullable
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 * - `archivedAt` (facultative) : Date d’archivage (soft-delete). `null` tant que le tiers est actif. Un tiers archivé reste lisible (factures historiques) mais est exclu de `list` par défaut.; format: date-time; type: string; nullable
 * - `rowVersion` (obligatoire) : Version de la ligne, incrémentée à chaque modification (verrou optimiste — voir `bump_row_version`).; type: number
 */
export type BusinessPartyResponse = S['BusinessPartyResponse'];
/**
 * Propriétés :
 * - `reason` (obligatoire) : Motif de l’annulation (≥ 3 caractères, journalisé dans `cancellation_reason` et `audit_events.reason`).; type: string
 */
export type CancelAccountingEntryRequest = S['CancelAccountingEntryRequest'];
/**
 * Propriétés :
 * - `reason` (obligatoire) : Motif de la correction (≥ 3 caractères, journalisé dans `correction_reason` et `audit_events.reason`).; type: string
 * - `entryDate` (obligatoire) : Nouvelle date de l’opération (YYYY-MM-DD).; format: date; type: string
 * - `amount` (obligatoire) : Nouveau montant (NUMERIC(18,2)).; type: string
 * - `currency` (facultative) : Nouvelle devise. Omis = devise de référence de l’organisation.; type: string
 * - `categoryId` (obligatoire) : Nouvelle catégorie comptable.; format: uuid; type: string
 * - `description` (obligatoire) : Nouvelle description (1–500 caractères).; type: string
 * - `paymentMethod` (facultative) : Nouveau mode de paiement.; type: string; nullable; values: cash, bank_transfer, mobile_money, other
 * - `partyId` (facultative) : Nouveau tiers.; format: uuid; type: string; nullable
 */
export type CorrectAccountingEntryRequest = S['CorrectAccountingEntryRequest'];
/**
 * Propriétés :
 * - `kind` (obligatoire) : Nature : `income` (recette) ou `expense` (dépense).; type: string; values: income, expense
 * - `code` (obligatoire) : Code technique (snake_case, unique pour cette nature dans sa portée).; type: string
 * - `label` (obligatoire) : Libellé affiché (1–120 caractères).; type: string
 * - `defaultAccountNumber` (facultative) : Numéro du compte d’imputation par défaut. Doit être fourni avec accountClass et commencer par sa classe. Null pour le retirer.; type: string; nullable
 * - `accountClass` (facultative) : Classe comptable du compte par défaut (1–8); elle doit correspondre au premier chiffre du numéro fourni. Null pour la retirer avec le numéro.; type: number; nullable
 * - `description` (facultative) : Description métier de la catégorie. Null pour la retirer.; type: string; nullable
 * - `counterpartyAccountNumber` (facultative) : Numéro du compte de contrepartie. Null pour le retirer.; type: string; nullable
 * - `ledgerKind` (facultative) : Type de compte du grand livre associé. Null pour le retirer.; type: string; nullable; values: asset, liability, equity, income, expense, other
 * - `isActive` (facultative) : Catégorie active dès la création (défaut : `true`). Une catégorie inactive n’est pas proposée dans le formulaire d’écriture.; type: boolean
 */
export type CreateAccountingCategoryRequest = S['CreateAccountingCategoryRequest'];
/**
 * Propriétés :
 * - `kind` (obligatoire) : Nature : `income` (recette) ou `expense` (dépense).; type: string; values: income, expense
 * - `entryDate` (obligatoire) : Date de l’opération (YYYY-MM-DD).; format: date; type: string
 * - `amount` (obligatoire) : Montant positif (NUMERIC(18,2) — 16 chiffres entiers + 2 décimales max). Le signe est porté par `kind` (income/expense).; type: string
 * - `currency` (facultative) : Code devise ISO 4217. Omis = devise de référence de l’organisation (`organizations.base_currency`).; type: string
 * - `categoryId` (obligatoire) : UUID de la catégorie comptable (le `kind` doit correspondre).; format: uuid; type: string
 * - `description` (obligatoire) : Description libre (1–500 caractères).; type: string
 * - `paymentMethod` (facultative) : Mode de paiement connu de l’opération.; type: string; nullable; values: cash, bank_transfer, mobile_money, other
 * - `partyId` (facultative) : UUID du tiers (client ou fournisseur), si applicable. Le use-case vérifie l’appartenance à l’organisation.; format: uuid; type: string; nullable
 * - `financialAccountId` (facultative) : UUID du compte de trésorerie rattaché (rapprochement bancaire). Le use-case vérifie l’appartenance si fourni.; format: uuid; type: string; nullable
 */
export type CreateAccountingEntryRequest = S['CreateAccountingEntryRequest'];
/**
 * Propriétés :
 * - `periodFrom` (obligatoire) : Borne basse de la période — INCLUSIVE (YYYY-MM-DD).; format: date; type: string
 * - `periodTo` (obligatoire) : Borne haute de la période — INCLUSIVE (YYYY-MM-DD). Doit être ≥ `periodFrom`.; format: date; type: string
 */
export type CreateAccountingPeriodRequest = S['CreateAccountingPeriodRequest'];
/**
 * Propriétés :
 * - `name` (obligatoire) : Nom affiché du tiers.; type: string
 * - `isCustomer` (facultative) : Client facturable. Au moins un de `isCustomer` / `isSupplier` doit être vrai (défaut `false`).; type: boolean
 * - `isSupplier` (facultative) : Fournisseur. Au moins un de `isCustomer` / `isSupplier` doit être vrai.; type: boolean
 * - `phone` (facultative) : Téléphone au format E.164.; type: string; nullable
 * - `email` (facultative) : Email (forcé en minuscules).; format: email; type: string; nullable
 * - `city` (facultative) : Ville.; type: string; nullable
 * - `address` (facultative) : Adresse postale complète.; type: string; nullable
 * - `logoUrl` (facultative) : URL HTTPS du logo.; type: string; nullable
 * - `taxIdentifier` (facultative) : Identifiant fiscal (NIU, RCCM…). UPPERCASE forcé. Doit être accompagné de `taxIdentifierScheme`.; type: string; nullable
 * - `taxIdentifierScheme` (facultative) : Schéma d’identifiant fiscal (FK `identifier_schemes.code`). Requis si `taxIdentifier` est fourni.; type: string; nullable
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2.; type: string; nullable
 * - `notes` (facultative) : Notes libres.; type: string; nullable
 */
export type CreateBusinessPartyRequest = S['CreateBusinessPartyRequest'];
/**
 * Propriétés :
 * - `nextValue` (obligatoire) : Prochain numéro qui SERA alloué par `nextValue()` pour ce triplet `(org, key, year)`. `"1"` pour la première allocation. **Valeur de prévisualisation** — ne pas persister (race possible avec d’autres utilisateurs).; type: string
 */
export type DocumentSequencePeekResponse = S['DocumentSequencePeekResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des catégories de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante. `null` si dernière page. Encodage interne : `{createdAt, id}` (clé composite).; type: string; nullable
 */
export type ListAccountingCategoriesResponseDto = S['ListAccountingCategoriesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Catégories système ou locales visibles et leur mapping éventuel.; type: array
 * - `nextCursor` (obligatoire) : Curseur opaque de continuation, ou null lorsque la dernière page est atteinte.; type: string; nullable
 */
export type ListAccountingCategoryAccountsResponseDto =
  S['ListAccountingCategoryAccountsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des écritures de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante. `null` si dernière page. Encodage interne : `{d: "YYYY-MM-DD", i: uuid}` (clé composite `entryDate` + `id`).; type: string; nullable
 */
export type ListAccountingEntriesResponseDto = S['ListAccountingEntriesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des périodes de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante. `null` si dernière page. Encodage interne : `{d: "YYYY-MM-DD", i: uuid}` (clé composite `periodFrom` + `id`).; type: string; nullable
 */
export type ListAccountingPeriodsResponseDto = S['ListAccountingPeriodsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des tiers de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante. `null` si dernière page. Encodage interne : `{c: ISO, i: uuid}` (clé composite `createdAt` + `id`).; type: string; nullable
 */
export type ListBusinessPartiesResponseDto = S['ListBusinessPartiesResponseDto'];
/**
 * Propriétés :
 * - `label` (facultative) : Nouveau libellé (1–120 caractères).; type: string
 * - `defaultAccountNumber` (facultative) : Numéro du compte d’imputation par défaut. Doit être fourni avec accountClass et commencer par sa classe. Null pour le retirer avec la classe.; type: string; nullable
 * - `accountClass` (facultative) : Classe comptable du compte par défaut (1–8); elle doit correspondre au premier chiffre du numéro fourni. Null pour la retirer avec le numéro.; type: number; nullable
 * - `description` (facultative) : Description métier de la catégorie. Null pour la retirer.; type: string; nullable
 * - `counterpartyAccountNumber` (facultative) : Numéro du compte de contrepartie. Null pour le retirer.; type: string; nullable
 * - `ledgerKind` (facultative) : Type de compte du grand livre associé. Null pour le retirer.; type: string; nullable; values: asset, liability, equity, income, expense, other
 * - `isActive` (facultative) : Activer/désactiver la catégorie. Utiliser `false` pour « retirer » la catégorie d’usage sans la supprimer (soft-disable).; type: boolean
 */
export type UpdateAccountingCategoryRequest = S['UpdateAccountingCategoryRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : Nouveau nom.; type: string
 * - `isCustomer` (facultative) : Client facturable.; type: boolean
 * - `isSupplier` (facultative) : Fournisseur.; type: boolean
 * - `phone` (facultative) : Nouveau téléphone E.164. `null` pour retirer.; type: string; nullable
 * - `email` (facultative) : Nouvel email. `null` pour retirer.; format: email; type: string; nullable
 * - `city` (facultative) : Nouvelle ville. `null` pour retirer.; type: string; nullable
 * - `address` (facultative) : Nouvelle adresse. `null` pour retirer.; type: string; nullable
 * - `logoUrl` (facultative) : Nouvelle URL logo. `null` pour retirer.; type: string; nullable
 * - `taxIdentifier` (facultative) : Nouvel identifiant fiscal. `null` pour retirer (le schéma doit aussi être null).; type: string; nullable
 * - `taxIdentifierScheme` (facultative) : Nouveau schéma d’identifiant fiscal. `null` pour retirer.; type: string; nullable
 * - `countryCode` (facultative) : Nouveau code pays ISO. `null` pour retirer.; type: string; nullable
 * - `notes` (facultative) : Nouvelles notes. `null` pour retirer.; type: string; nullable
 * - `rowVersion` (facultative) : Version attendue de la ligne (verrou optimiste). Si fourni et que la version ne correspond plus → 409 Conflict. Si omis, last-write-wins.; type: number
 */
export type UpdateBusinessPartyRequest = S['UpdateBusinessPartyRequest'];

// ─────────────────────────────────────────────────────────────
// TREASURY — comptes, mouvements et imports de relevés
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID primaire du mouvement.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire.; format: uuid; type: string
 * - `financialAccountId` (obligatoire) : UUID du compte financier associé.; format: uuid; type: string
 * - `occurredOn` (obligatoire) : Date effective au format ISO-8601.; format: date; type: string
 * - `amount` (obligatoire) : Montant signé exact; recette positive, dépense négative.; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217 du mouvement.; type: string
 * - `description` (obligatoire) : Libellé métier du mouvement.; type: string
 * - `externalId` (obligatoire) : Référence externe, ou null si absente.; type: string; nullable
 * - `source` (obligatoire) : Origine persistée du mouvement.; type: string; values: manual, import, api, provider
 * - `matchStatus` (obligatoire) : État courant du rapprochement.; type: string; values: unmatched, matched, ignored
 * - `accountingEntryId` (obligatoire) : UUID de l’écriture liée, null hors statut matched.; format: uuid; type: string; nullable
 * - `importBatchId` (obligatoire) : UUID du lot source, null hors import.; format: uuid; type: string; nullable
 * - `createdAt` (obligatoire) : Horodatage ISO de création.; format: date-time; type: string
 */
export type AccountTransactionResponseDto = S['AccountTransactionResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Mouvements inclus dans la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur de continuation, ou null si la page est terminale.; type: string; nullable
 */
export type AccountTransactionsPageResponseDto = S['AccountTransactionsPageResponseDto'];
/**
 * Propriétés :
 * - `batch` (obligatoire) : Lot après transition vers son état appliqué.
 * - `createdTransactions` (obligatoire) : Nombre de mouvements créés dans la transaction.; type: number
 */
export type AppliedImportResponseDto = S['AppliedImportResponseDto'];
/**
 * Propriétés :
 * - `acceptedRowIds` (obligatoire) : IDs bigint des propositions à appliquer. Les doublons sont refusés.; type: array
 */
export type ApplyImportBodyDto = S['ApplyImportBodyDto'];
/**
 * Propriétés :
 * - `financialAccountId` (obligatoire) : Compte de trésorerie ouvert auquel rattacher le mouvement.; format: uuid; type: string
 * - `occurredOn` (obligatoire) : Date effective du mouvement au format ISO-8601.; format: date; type: string
 * - `amount` (obligatoire) : Montant NUMERIC(18,2) exact et non nul; positif = recette, négatif = dépense.; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217 identique à celui du compte.; type: string
 * - `description` (obligatoire) : Libellé métier non vide, nettoyé des espaces périphériques.; type: string
 * - `externalId` (facultative) : Identifiant externe stable, ou null si non applicable.; type: string; nullable
 */
export type CreateAccountTransactionBodyDto = S['CreateAccountTransactionBodyDto'];
/**
 * Propriétés :
 * - `kind` (obligatoire) : Nature du compte de trésorerie.; type: string; values: cash, bank, mobile_money, other
 * - `name` (obligatoire) : Nom non vide affiché aux utilisateurs.; type: string
 * - `currency` (obligatoire) : Code de devise ISO 4217 en majuscules.; type: string
 * - `providerLabel` (facultative) : Nom facultatif de la banque ou du fournisseur.; type: string; nullable
 * - `maskedReference` (facultative) : Référence déjà masquée; ne jamais envoyer un numéro complet.; type: string; nullable
 * - `openingBalance` (facultative) : Montant NUMERIC(18,2) exact; vaut zéro par défaut.; type: string
 * - `openingDate` (facultative) : Date ISO d’ouverture; la date courante est utilisée par défaut.; format: date; type: string
 * - `ledgerAccountId` (facultative) : Compte du grand livre associé, ou null si non configuré.; format: uuid; type: string; nullable
 */
export type CreateFinancialAccountBodyDto = S['CreateFinancialAccountBodyDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID primaire du compte.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire.; format: uuid; type: string
 * - `kind` (obligatoire) : Nature du compte financier.; type: string; values: cash, bank, mobile_money, other
 * - `name` (obligatoire) : Nom affiché du compte.; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217.; type: string
 * - `providerLabel` (obligatoire) : Banque ou fournisseur, ou null si absent.; type: string; nullable
 * - `maskedReference` (obligatoire) : Référence masquée, ou null si non configurée.; type: string; nullable
 * - `openingBalance` (obligatoire) : Solde d’ouverture exact en chaîne décimale.; type: string
 * - `openingDate` (obligatoire) : Date d’ouverture au format ISO-8601.; format: date; type: string
 * - `ledgerAccountId` (obligatoire) : Compte du grand livre associé, ou null.; format: uuid; type: string; nullable
 * - `createdAt` (obligatoire) : Horodatage ISO de création.; format: date-time; type: string
 * - `closedAt` (obligatoire) : Horodatage ISO de clôture, ou null si le compte est ouvert.; format: date-time; type: string; nullable
 * - `balance` (obligatoire) : Solde courant exact, incluant les mouvements persistés.; type: string
 * - `unmatchedTransactions` (obligatoire) : Nombre de mouvements non rapprochés.; type: string
 */
export type FinancialAccountResponseDto = S['FinancialAccountResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Comptes inclus dans la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur de continuation, ou null si la page est terminale.; type: string; nullable
 */
export type FinancialAccountsPageResponseDto = S['FinancialAccountsPageResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Lots inclus dans la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur de continuation, ou null si la page est terminale.; type: string; nullable
 */
export type ImportBatchesPageResponseDto = S['ImportBatchesPageResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID primaire du lot.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire.; format: uuid; type: string
 * - `kind` (obligatoire) : Nature du traitement ayant créé le lot.; type: string; values: bank_statement, accounting_entries, parties, invoices
 * - `sourceDocumentId` (obligatoire) : UUID du document source, ou null s’il n’est pas conservé.; format: uuid; type: string; nullable
 * - `financialAccountId` (obligatoire) : UUID du compte source, ou null hors relevé bancaire.; format: uuid; type: string; nullable
 * - `status` (obligatoire) : État courant du cycle d’import.; type: string; values: uploaded, validated, applied, failed, cancelled
 * - `totalRows` (obligatoire) : Nombre total de propositions dans le lot.; type: number
 * - `acceptedRows` (obligatoire) : Nombre de propositions actuellement acceptées.; type: number
 * - `rejectedRows` (obligatoire) : Nombre de propositions rejetées.; type: number
 * - `duplicateRows` (obligatoire) : Nombre de propositions reconnues comme doublons.; type: number
 * - `errorSummary` (obligatoire) : Résumé des avertissements d’import, ou null.; type: string; nullable
 * - `createdBy` (obligatoire) : UUID de l’utilisateur créateur.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Horodatage ISO de création.; format: date-time; type: string
 * - `appliedAt` (obligatoire) : Horodatage ISO d’application, ou null avant application.; format: date-time; type: string; nullable
 * - `appliedBy` (obligatoire) : UUID de l’utilisateur ayant appliqué le lot, ou null.; format: uuid; type: string; nullable
 */
export type ImportBatchResponseDto = S['ImportBatchResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant bigint décimal sérialisé sans perte de précision.; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire.; format: uuid; type: string
 * - `batchId` (obligatoire) : UUID du lot parent.; format: uuid; type: string
 * - `rowNumber` (obligatoire) : Position de la ligne dans le relevé, à partir de 1.; type: number
 * - `status` (obligatoire) : État de validation ou déduplication de la proposition.; type: string; values: accepted, rejected, duplicate
 * - `fingerprint` (obligatoire) : Empreinte de déduplication, ou null si indisponible.; type: string; nullable
 * - `raw` (obligatoire) : Valeurs normalisées de la ligne source, dépendantes du format.; type: object
 * - `errorCode` (obligatoire) : Code d’erreur stable, ou null si la ligne est valide.; type: string; nullable
 * - `errorDetail` (obligatoire) : Détail lisible de l’erreur, ou null.; type: string; nullable
 * - `targetType` (obligatoire) : Type d’entité créée après application, ou null.; type: string; nullable
 * - `targetId` (obligatoire) : Identifiant de l’entité cible, ou null avant application.; type: string; nullable
 */
export type ImportRowResponseDto = S['ImportRowResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Lignes incluses dans la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur de continuation, ou null si la page est terminale.; type: string; nullable
 */
export type ImportRowsPageResponseDto = S['ImportRowsPageResponseDto'];
/**
 * Propriétés :
 * - `accountingEntryId` (obligatoire) : UUID de l’écriture comptable validée à lier au mouvement.; format: uuid; type: string
 */
export type MatchAccountTransactionBodyDto = S['MatchAccountTransactionBodyDto'];
/**
 * Propriétés :
 * - `financialAccountId` (obligatoire) : Compte financier de destination, ouvert et appartenant au tenant.; format: uuid; type: string
 * - `filename` (obligatoire) : Nom du fichier sans chemin local.; type: string
 * - `mimeType` (obligatoire) : Type MIME exact correspondant au contenu téléversé.; type: string; values: text/csv, application/csv, application/pdf, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
 * - `contentBase64` (obligatoire) : Fichier complet encodé en base64, limité à 14 000 000 caractères.; format: byte; type: string
 * - `dateFormat` (facultative) : Ordre de date à utiliser si le relevé reste ambigu.; type: string; values: DMY, MDY, YMD
 */
export type ParseStatementImportBodyDto = S['ParseStatementImportBodyDto'];
/**
 * Propriétés :
 * - `batch` (obligatoire) : Lot créé à l’état uploaded, sans mouvement appliqué.
 * - `detectedFormat` (obligatoire) : Format reconnu par le parseur.; type: string; values: csv, xlsx, pdf
 * - `proposalCount` (obligatoire) : Nombre de lignes proposées pour revue.; type: number
 * - `warnings` (obligatoire) : Avertissements de parsing associés au lot.; type: array
 */
export type ParseStatementImportResponseDto = S['ParseStatementImportResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `entryNumber` (obligatoire) : type: string
 * - `entryDate` (obligatoire) : format: date; type: string
 * - `amount` (obligatoire) : type: string
 * - `currency` (obligatoire) : type: string
 * - `kind` (obligatoire) : type: string; values: income, expense
 * - `score` (obligatoire) : type: number
 * - `threshold` (obligatoire) : type: number
 * - `eligible` (obligatoire) : type: boolean
 * - `scoreBreakdown` (obligatoire)
 * - `reasons` (obligatoire) : type: array
 */
export type ReconciliationCandidateResponseDto = S['ReconciliationCandidateResponseDto'];
/**
 * Propriétés :
 * - `transactionId` (obligatoire) : format: uuid; type: string
 * - `threshold` (obligatoire) : type: number
 * - `candidates` (obligatoire) : type: array
 */
export type ReconciliationMatchResponseDto = S['ReconciliationMatchResponseDto'];
/**
 * Propriétés :
 * - `amount` (obligatoire) : type: number
 * - `date` (obligatoire) : type: number
 * - `label` (obligatoire) : type: number
 * - `direction` (obligatoire) : type: number
 */
export type ReconciliationScoreBreakdownDto = S['ReconciliationScoreBreakdownDto'];
/**
 * Propriétés :
 * - `name` (facultative) : Nouveau nom non vide du compte.; type: string
 * - `providerLabel` (facultative) : Nouveau fournisseur, ou null pour effacer la valeur.; type: string; nullable
 * - `maskedReference` (facultative) : Nouvelle référence masquée, ou null pour effacer la valeur.; type: string; nullable
 * - `ledgerAccountId` (facultative) : Compte du grand livre, ou null pour retirer l’association.; format: uuid; type: string; nullable
 */
export type UpdateFinancialAccountBodyDto = S['UpdateFinancialAccountBodyDto'];

// ─────────────────────────────────────────────────────────────
// ACCESS CONTROL — permissions, rôles, rôles plateforme
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `code` (obligatoire) : Code unique au format `domaine.verbe` (snake_case). Convention : préfixe `platform.` → scope plateforme, sinon scope organisation.; type: string
 * - `scopeKind` (obligatoire) : Portée : `organization` (ressource org-scoped) ou `platform` (outil plateforme). DOIT être cohérent avec le préfixe du code.; type: string; values: organization, platform
 * - `description` (obligatoire) : Description lisible (affichée dans l’UI de gestion des rôles). 3 à 500 caractères.; type: string
 */
export type CreatePermissionRequest = S['CreatePermissionRequest'];
/**
 * Propriétés :
 * - `userId` (obligatoire) : UUID de l’utilisateur à qui le rôle plateforme est attribué. DOIT correspondre à un utilisateur existant (FK `users.id`).; format: uuid; type: string
 * - `roleId` (obligatoire) : UUID du rôle plateforme à attribuer. DOIT être un rôle avec `scope_kind = platform` (vérifié côté service). Un rôle org-scoped est refusé (400).; format: uuid; type: string
 * - `taxScopeCountryCode` (facultative) : Pays ISO alpha-2 fixe du validateur fiscal. `null` signifie tous les pays; un code limite l’affectation à ce pays.; type: string; nullable
 * - `reason` (obligatoire) : Motif de l’attribution (5 à 500 caractères, journalisé). Sera persisté dans la ligne ET copié dans `audit_events`.; type: string
 */
export type CreatePlatformRoleAssignmentRequest = S['CreatePlatformRoleAssignmentRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code unique au format snake_case (`[a-z_]+`). Convention : préfixer par le domaine (`billing_viewer`, `report_reader`). Réservé aux rôles système : `org_owner`, `org_admin`, `accountant`, `preparer`, `approver`, `viewer`, `platform_admin`, `rules_validator`, `support_agent`.; type: string
 * - `label` (obligatoire) : Libellé lisible (2 à 120 caractères).; type: string
 * - `scopeKind` (obligatoire) : Portée fixe `platform`; les rôles organisationnels ne sont pas créés ici.; type: string; values: platform
 * - `organizationId` (facultative) : UUID de l’organisation propriétaire (rôle custom uniquement). DOIT être `null` si `isSystem = true`. `null` interdit si `isSystem = false` (CHECK DB `roles_custom_needs_organization`).; format: uuid; type: string; nullable
 * - `isSystem` (facultative) : Créer un rôle système (modèle GUC disponible à toutes les organisations). Défaut `false` (rôle custom). Un rôle système ne peut PAS être lié à une organisation.; type: boolean
 */
export type CreateRoleRequest = S['CreateRoleRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des permissions de la page courante.; type: array
 * - `nextCursor` (facultative) : Code de la dernière permission de la page (curseur keyset brut — non encodé). `null` si dernière page.; type: string; nullable
 */
export type ListPermissionsResponseDto = S['ListPermissionsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des assignations de la page courante (actives ET révoquées, sauf si `isActive` est filtré).; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante, ou `null` si dernière page. Encodage interne : `{grantedAt, id}` (clé composite).; type: string; nullable
 */
export type ListPlatformRoleAssignmentsResponseDto = S['ListPlatformRoleAssignmentsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des rôles de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante, ou `null` si dernière page. Encodage interne : `{createdAt, id}` (clé composite).; type: string; nullable
 */
export type ListRolesResponseDto = S['ListRolesResponseDto'];
/**
 * Propriétés :
 * - `permissions` (obligatoire) : Codes de permission effectifs pour l’utilisateur dans l’organisation ciblée. **Triés alphabétiquement**. Peut contenir à la fois des codes `organization.*` (rôles org) et `platform.*` (rôles plateforme via fallback). Vide si aucune permission.; type: array
 */
export type MyPermissionsResponseDto = S['MyPermissionsResponseDto'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code unique de la permission (format `domaine.verbe`). Immuable après création.; type: string
 * - `scopeKind` (obligatoire) : Portée de la permission. `organization` = ressource org-scoped, `platform` = outil plateforme. Immuable après création.; type: string; values: organization, platform
 * - `description` (obligatoire) : Description lisible (affichée dans l’UI de gestion des rôles). Seul champ modifiable après création.; type: string
 */
export type PermissionResponse = S['PermissionResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’assignation (clé primaire).; format: uuid; type: string
 * - `userId` (obligatoire) : UUID de l’utilisateur qui porte le rôle (FK `users.id`).; format: uuid; type: string
 * - `roleId` (obligatoire) : UUID du rôle plateforme attribué (FK `roles.id`, scope_kind = `platform`).; format: uuid; type: string
 * - `taxScopeCountryCode` (facultative) : Pays fiscal fixe de l’affectation; `null` signifie supranational.; type: string; nullable
 * - `reason` (obligatoire) : Motif de l’attribution (persisté en base). Distinct du motif de révocation (qui va dans `audit_events`, pas dans la ligne).; type: string
 * - `grantedBy` (obligatoire) : UUID de l’admin plateforme qui a créé l’assignation (déduit de `ctx.userId` à la création).; format: uuid; type: string
 * - `grantedAt` (obligatoire) : Date et heure d’attribution (UTC).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date et heure de révocation (UTC). `null` tant que l’assignation est active.; format: date-time; type: string; nullable
 * - `revokedBy` (facultative) : UUID de l’admin plateforme qui a révoqué (déduit de `ctx.userId` à la révocation). `null` tant que l’assignation est active.; format: uuid; type: string; nullable
 * - `userFullName` (obligatoire) : Nom affiché de l’utilisateur bénéficiaire.; type: string
 * - `userEmail` (obligatoire) : Adresse e-mail de l’utilisateur, si elle est renseignée.; type: string; nullable
 * - `roleCode` (obligatoire) : Code métier du rôle plateforme attribué.; type: string
 * - `roleLabel` (obligatoire) : Libellé du rôle plateforme attribué.; type: string
 * - `grantedByFullName` (obligatoire) : Nom affiché de l’administrateur ayant accordé le rôle.; type: string
 * - `revokedByFullName` (obligatoire) : Nom affiché de l’administrateur ayant révoqué le rôle, le cas échéant.; type: string; nullable
 */
export type PlatformRoleAssignmentListItemResponse = S['PlatformRoleAssignmentListItemResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’assignation (clé primaire).; format: uuid; type: string
 * - `userId` (obligatoire) : UUID de l’utilisateur qui porte le rôle (FK `users.id`).; format: uuid; type: string
 * - `roleId` (obligatoire) : UUID du rôle plateforme attribué (FK `roles.id`, scope_kind = `platform`).; format: uuid; type: string
 * - `taxScopeCountryCode` (facultative) : Pays fiscal fixe de l’affectation; `null` signifie supranational.; type: string; nullable
 * - `reason` (obligatoire) : Motif de l’attribution (persisté en base). Distinct du motif de révocation (qui va dans `audit_events`, pas dans la ligne).; type: string
 * - `grantedBy` (obligatoire) : UUID de l’admin plateforme qui a créé l’assignation (déduit de `ctx.userId` à la création).; format: uuid; type: string
 * - `grantedAt` (obligatoire) : Date et heure d’attribution (UTC).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date et heure de révocation (UTC). `null` tant que l’assignation est active.; format: date-time; type: string; nullable
 * - `revokedBy` (facultative) : UUID de l’admin plateforme qui a révoqué (déduit de `ctx.userId` à la révocation). `null` tant que l’assignation est active.; format: uuid; type: string; nullable
 */
export type PlatformRoleAssignmentResponse = S['PlatformRoleAssignmentResponse'];
/**
 * Propriétés :
 * - `reason` (obligatoire) : Motif de la révocation (5 à 500 caractères). **NON persisté dans la ligne** (pas de colonne `revocation_reason`) — journalisé dans `audit_events.reason` par le service.; type: string
 */
export type RevokePlatformRoleAssignmentRequest = S['RevokePlatformRoleAssignmentRequest'];
/**
 * Propriétés :
 * - `roleId` (obligatoire) : UUID du rôle dont les permissions sont listées.; format: uuid; type: string
 * - `permissionCodes` (obligatoire) : Codes de permission assignés au rôle, **triés alphabétiquement**. Tableau vide si le rôle ne porte aucune permission (rôle « coquille » — pas d’erreur, juste vide).; type: array
 */
export type RolePermissionsResponseDto = S['RolePermissionsResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du rôle (clé primaire).; format: uuid; type: string
 * - `code` (obligatoire) : Code unique au format snake_case (`[a-z_]+`). Immuable après création. Ex. `org_owner`, `org_admin`, `accountant` pour les rôles système, ou `custom_billing_viewer` pour un rôle custom.; type: string
 * - `label` (obligatoire) : Libellé lisible (affiché dans l’UI). 2–120 caractères.; type: string
 * - `scopeKind` (obligatoire) : Portée : `organization` (rôle org-scoped) ou `platform` (rôle plateforme). Immuable après création.; type: string; values: organization, platform
 * - `organizationId` (facultative) : UUID de l’organisation propriétaire (rôle custom uniquement). `null` pour un rôle système (modèle GUC disponible à toutes les organisations).; format: uuid; type: string; nullable
 * - `isSystem` (obligatoire) : Vrai si le rôle est un modèle système (seedé ou ajouté par un administrateur plateforme). Son identité est immuable et il ne peut pas être supprimé; son libellé et ses permissions restent gérables.; type: boolean
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 */
export type RoleResponse = S['RoleResponse'];
/**
 * Propriétés :
 * - `permissionCodes` (obligatoire) : Liste COMPLÈTE des codes de permission à assigner au rôle (remplace l’existant). Tableau vide = retire toutes les permissions du rôle. Chaque code DOIT exister dans le catalogue (`permissions.code`).; type: array
 */
export type SetRolePermissionsRequest = S['SetRolePermissionsRequest'];
/**
 * Propriétés :
 * - `description` (facultative) : Nouvelle description (3 à 500 caractères). Seul champ modifiable.; type: string
 */
export type UpdatePermissionRequest = S['UpdatePermissionRequest'];
/**
 * Propriétés :
 * - `label` (facultative) : Nouveau libellé (2 à 120 caractères). Seul champ modifiable — `code`, `scopeKind`, `organizationId`, `isSystem` sont immuables.; type: string
 */
export type UpdateRoleRequest = S['UpdateRoleRequest'];

// ─────────────────────────────────────────────────────────────
// MARKETPLACE — articles du catalogue
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `url` (obligatoire) : URL HTTPS de l'image.; format: uri; type: string
 * - `altText` (facultative) : Texte alternatif (accessibilité, SEO).; type: string; nullable
 * - `position` (obligatoire) : Position d'affichage (0 = première).; type: number
 * - `isPrimary` (obligatoire) : Vrai pour l'image principale (`is_primary=true`).; type: boolean
 */
export type CatalogItemImageSummary = S['CatalogItemImageSummary'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'article.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation propriétaire. Déduit de `ctx.organizationId` à la création, immuable.; format: uuid; type: string
 * - `kind` (obligatoire) : Nature : `product` (bien physique) ou `service` (prestation). **Immuable** après création.; type: string; values: product, service
 * - `sku` (facultative) : SKU — référence unique par organisation quand fourni. `null` autorisé. Un SKU libéré par soft-disable n'est **pas** réutilisable (unicité permanente).; type: string; nullable
 * - `name` (obligatoire) : Nom affiché (1–200 chars).; type: string
 * - `slug` (facultative) : Slug URL-safe unique par organisation (pour `/organizations/:slug/catalog-items/:itemSlug`).; type: string; nullable
 * - `description` (facultative) : Description libre (max 5000 chars).; type: string; nullable
 * - `unit` (facultative) : Unité de vente (`pièce`, `kg`, `heure`, `forfait`).; type: string; nullable
 * - `unitPrice` (obligatoire) : Prix unitaire NUMERIC(18,4) — 4 décimales. Sérialisé en string (précision préservée au-delà de 2^53).; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217. **Immuable** après création.; type: string
 * - `imageUrl` (facultative) : URL de l'image principale — dénormalisation maintenue par trigger `catalog_item_images_sync`. Préférer `images[]` (endpoint dédié) pour la galerie complète.; format: uri; type: string; nullable
 * - `defaultTaxRatePercent` (facultative) : Taux de TVA par défaut (0–100, 4 décimales). `null` = pas de taux par défaut (zone non assujettie, export, exonération).; type: string; nullable
 * - `categoryId` (facultative) : UUID de la catégorie (FK `product_categories`).; format: uuid; type: string; nullable
 * - `productTypeCode` (facultative) : Code du type de produit (référentiel global `product_types`).; type: string; nullable
 * - `metadata` (obligatoire) : Métadonnées JSONB libres (≤ 8 Ko). Champ client-managed, **ne pas y stocker de PII ni de secrets**.; type: object
 * - `tags` (obligatoire) : Tags de recherche (max 20).; type: array
 * - `isFeatured` (obligatoire) : Mise en avant dans la marketplace de l'organisation.; type: boolean
 * - `viewCount` (obligatoire) : Compteur de vues (analytics internes). Jamais modifiable via l'API — incrémenté par un trigger ou un worker côté lecture publique.; type: number
 * - `stockQuantity` (facultative) : Stock disponible (nullable — NULL si non suivi). Typiquement pertinent pour `kind=product`.; type: object; nullable
 * - `isActive` (obligatoire) : Article actif — sélectionnable dans les nouvelles lignes de facture. Un article désactivé reste lisible (factures historiques) mais exclu de `list` par défaut.; type: boolean
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 */
export type CatalogItemResponse = S['CatalogItemResponse'];
/**
 * Propriétés :
 * - `kind` (obligatoire) : Nature : `product` (bien physique) ou `service`.; type: string; values: product, service
 * - `sku` (facultative) : SKU — référence unique par organisation. Alphanumérique + `.` `_` `-`, 1–40 caractères, insensible à la casse.; type: string; nullable
 * - `name` (obligatoire) : Nom affiché (1–200 chars).; type: string
 * - `slug` (facultative) : Slug URL-safe unique par organisation. `null` = pas d'URL courte (fiche accessible par UUID uniquement).; type: string; nullable
 * - `description` (facultative) : Description marketing (max 5000 chars).; type: string; nullable
 * - `unit` (facultative) : Unité de vente (`pièce`, `kg`, `heure`, `forfait`).; type: string; nullable
 * - `unitPrice` (obligatoire) : Prix unitaire NUMERIC(18,4) — chaîne décimale, ≥ 0, 4 décimales max.; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217 (3 lettres majuscules). **Immuable** après création.; type: string
 * - `imageUrl` (facultative) : URL HTTPS de l'image principale (legacy). Préférer l'endpoint `/images` pour gérer la galerie.; format: uri; type: string; nullable
 * - `defaultTaxRatePercent` (facultative) : Taux TVA par défaut (0–100, 4 décimales) — string ou null.; type: string; nullable
 * - `categoryId` (facultative) : UUID de la catégorie (FK `product_categories`).; format: uuid; type: string; nullable
 * - `productTypeCode` (facultative) : Code du type de produit (référentiel global `product_types`).; type: string; nullable
 * - `metadata` (facultative) : Métadonnées JSONB libres (≤ 8 Ko). Ne pas y stocker de PII ni de secrets.; type: object
 * - `tags` (facultative) : Tags de recherche (max 20, chaque tag 1–50 chars).; type: array
 * - `isFeatured` (facultative) : Mise en avant dans la marketplace de l'organisation.; type: boolean
 * - `stockQuantity` (facultative) : Stock disponible (nullable — NULL si non suivi). Typiquement pour `kind=product`.; type: object; nullable
 * - `isActive` (facultative) : Article actif dès la création (défaut `true`). Un article inactif n'est pas proposé dans les nouvelles lignes de facture.; type: boolean
 */
export type CreateCatalogItemRequest = S['CreateCatalogItemRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des articles de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante. `null` si dernière page.; type: string; nullable
 */
export type ListCatalogItemsResponseDto = S['ListCatalogItemsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des articles de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque pour la page suivante. `null` si dernière page.; type: string; nullable
 */
export type ListPublicCatalogItemsResponseDto = S['ListPublicCatalogItemsResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'article.; format: uuid; type: string
 * - `slug` (facultative) : Slug URL-safe (permet un lien profond direct vers la fiche).; type: string; nullable
 * - `name` (obligatoire) : Nom affiché.; type: string
 * - `kind` (obligatoire) : Nature : `product` (bien physique) ou `service`.; type: string; values: product, service
 * - `unit` (facultative) : Unité de vente.; type: string; nullable
 * - `unitPrice` (obligatoire) : Prix unitaire NUMERIC(18,4) sérialisé en string.; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217.; type: string
 * - `primaryImageUrl` (facultative) : URL HTTPS de l'image principale.; format: uri; type: string; nullable
 * - `categoryCode` (facultative) : Code de la catégorie principale.; type: string; nullable
 * - `productTypeCode` (facultative) : Code du type de produit (référentiel global).; type: string; nullable
 * - `tags` (obligatoire) : Tags de recherche.; type: array
 * - `isFeatured` (obligatoire) : Mise en avant dans la marketplace de l'organisation.; type: boolean
 * - `description` (facultative) : Description marketing (markdown, max 5000 chars).; type: string; nullable
 * - `defaultTaxRatePercent` (facultative) : Taux de TVA par défaut (0–100, 4 décimales) — informatif, le taux réellement appliqué dépend de la facture.; type: string; nullable
 * - `categoryName` (facultative) : Nom de la catégorie principale.; type: string; nullable
 * - `categoryImageUrl` (facultative) : URL HTTPS de l'image de couverture de la catégorie principale.; format: uri; type: string; nullable
 * - `metadata` (obligatoire) : Métadonnées JSONB libres — attributs ad-hoc non couverts par les définitions structurées.; type: object
 * - `stockQuantity` (facultative) : Stock disponible (NULL = non suivi). Typiquement pertinent pour `kind=product`.; type: object; nullable
 * - `images` (obligatoire) : Galerie complète ordonnée par position.; type: array
 * - `attributes` (obligatoire) : Valeurs d'attributs structurés — objet `{ code_definition: valeur }`. La forme de `valeur` dépend du `value_type` de la définition (string, number, boolean, ou string[] pour multiselect).; type: object
 */
export type PublicCatalogItemDetails = S['PublicCatalogItemDetails'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'article.; format: uuid; type: string
 * - `slug` (facultative) : Slug URL-safe unique par organisation.; type: string; nullable
 * - `name` (obligatoire) : Nom affiché.; type: string
 * - `kind` (obligatoire) : Nature : produit physique ou prestation de service.; type: string; values: product, service
 * - `unit` (facultative) : Unité de vente (`pièce`, `kg`, `heure`, `forfait`).; type: string; nullable
 * - `unitPrice` (obligatoire) : Prix unitaire `NUMERIC(18,4)` sérialisé en string (précision préservée).; type: string
 * - `currency` (obligatoire) : Code devise ISO 4217.; type: string
 * - `primaryImageUrl` (facultative) : URL HTTPS de l'image principale (première image primaire).; format: uri; type: string; nullable
 * - `categoryCode` (facultative) : Code de la catégorie principale.; type: string; nullable
 * - `productTypeCode` (facultative) : Code du type de produit (référentiel global).; type: string; nullable
 * - `tags` (obligatoire) : Étiquettes libres pour la recherche.; type: array
 * - `isFeatured` (obligatoire) : Vrai si mis en avant dans la marketplace.; type: boolean
 */
export type PublicCatalogItemSummary = S['PublicCatalogItemSummary'];
/**
 * Propriétés :
 * - `sku` (facultative) : Nouveau SKU (`null` pour retirer). Unicité org si fourni.; type: string; nullable
 * - `name` (facultative) : Nouveau nom (1–200 chars).; type: string
 * - `slug` (facultative) : Nouveau slug (`null` pour retirer).; type: string; nullable
 * - `description` (facultative) : Nouvelle description (`null` pour effacer).; type: string; nullable
 * - `unit` (facultative) : Nouvelle unité (`null` pour effacer).; type: string; nullable
 * - `unitPrice` (facultative) : Nouveau prix unitaire NUMERIC(18,4).; type: string
 * - `imageUrl` (facultative) : Nouvelle image principale legacy (`null` pour effacer).; format: uri; type: string; nullable
 * - `defaultTaxRatePercent` (facultative) : Nouveau taux TVA (`null` pour effacer).; type: string; nullable
 * - `categoryId` (facultative) : Nouvelle catégorie (`null` pour retirer).; format: uuid; type: string; nullable
 * - `productTypeCode` (facultative) : Nouveau type de produit (`null` pour retirer).; type: string; nullable
 * - `metadata` (facultative) : Remplace **intégralement** les métadonnées JSONB (pas de merge).; type: object
 * - `tags` (facultative) : Remplace **intégralement** les tags (pas de merge).; type: array
 * - `isFeatured` (facultative) : Mise en avant (`false` pour retirer).; type: boolean
 * - `stockQuantity` (facultative) : Stock (`null` pour désactiver le suivi).; type: object; nullable
 * - `isActive` (facultative) : `false` = soft-disable (retirer des nouvelles lignes de facture). `true` = réactiver.; type: boolean
 */
export type UpdateCatalogItemRequest = S['UpdateCatalogItemRequest'];

// ─────────────────────────────────────────────────────────────
// MARKETPLACE — catégories & attributs
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la définition d'attribut.; format: uuid; type: string
 * - `productTypeScope` (obligatoire) : Scope de type produit qui partage cette définition avec les autres types du même domaine.; type: string; values: fashion, footwear, electronics, food, home, beauty, service, digital, other
 * - `code` (obligatoire) : Code snake_case unique par scope produit (commence par une lettre). **Immuable** après création (référence stable dans les webhooks et exports).; type: string
 * - `name` (obligatoire) : Nom affiché (1–60 chars).; type: string
 * - `valueType` (obligatoire) : Type de valeur. **Immuable** après création.; type: string; values: text, number, color, select, multiselect, boolean
 * - `possibleValues` (facultative) : Valeurs possibles (uniquement `select`/`multiselect`). Array unique, 1–50 éléments, chaque élément 1–100 chars. `null` pour les 4 autres types.; type: array; nullable
 * - `isRequired` (obligatoire) : Indicatif UI — signal que ce champ doit être rempli pour chaque article. Pas de validation côté backend.; type: boolean
 * - `sortOrder` (obligatoire) : Ordre d'affichage (0..32767, plus petit = plus haut).; type: number
 * - `isActive` (obligatoire) : Définition active — proposée dans le formulaire de création d'article. Une définition désactivée n'est plus proposée mais les valeurs existantes restent en base.; type: boolean
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 */
export type AttributeDefinitionResponse = S['AttributeDefinitionResponse'];
/**
 * Propriétés :
 * - `catalogItemId` (obligatoire) : UUID de l'article du catalogue concerné.; format: uuid; type: string
 * - `attributeDefinitionId` (obligatoire) : UUID de la définition d'attribut.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation propriétaire (dénormalisé).; format: uuid; type: string
 * - `value` (obligatoire) : Valeur — forme dépendante du `value_type` de la définition : string pour text/color/select, number pour number, boolean pour boolean, string[] pour multiselect.
 */
export type AttributeValueResponse = S['AttributeValueResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la catégorie.; format: uuid; type: string
 * - `parentId` (obligatoire) : UUID de la catégorie parente. `null` = catégorie racine.; format: uuid; type: string; nullable
 * - `code` (obligatoire) : Code snake_case stable, unique parmi les catégories sélectionnées par une même organisation. **Immuable** après création.; type: string
 * - `name` (obligatoire) : Nom affiché (1–100 chars).; type: string
 * - `description` (obligatoire) : Description libre (max 2000 chars).; type: string; nullable
 * - `imageUrl` (obligatoire) : URL HTTPS de l'image de couverture (marketplace). Optionnel — le frontend fallback sur l'image du parent ou une bannière par défaut.; format: uri; type: string; nullable
 * - `iconName` (obligatoire) : Nom d'icône (bibliothèque frontend, ex. `shirt`, `footprints`). Pas de validation serveur — le frontend fallback sur une icône par défaut si la clé est inconnue.; type: string; nullable
 * - `sortOrder` (obligatoire) : Ordre d'affichage au sein de la fratrie (petites valeurs d'abord, plage 0..32767).; type: number
 * - `isActive` (obligatoire) : Catégorie active et sélectionnable par les organisations. Une catégorie désactivée reste lisible et ses articles historiques conservent leur référence.; type: boolean
 * - `productCount` (facultative) : Nombre d'articles actifs de cette catégorie dans l'organisation courante. Absent des réponses du référentiel global.; type: number
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 * - `children` (obligatoire) : Sous-catégories récursives (peut être vide).; type: array
 */
export type CategoryNode = S['CategoryNode'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la catégorie.; format: uuid; type: string
 * - `parentId` (obligatoire) : UUID de la catégorie parente. `null` = catégorie racine.; format: uuid; type: string; nullable
 * - `code` (obligatoire) : Code snake_case stable, unique parmi les catégories sélectionnées par une même organisation. **Immuable** après création.; type: string
 * - `name` (obligatoire) : Nom affiché (1–100 chars).; type: string
 * - `description` (obligatoire) : Description libre (max 2000 chars).; type: string; nullable
 * - `imageUrl` (obligatoire) : URL HTTPS de l'image de couverture (marketplace). Optionnel — le frontend fallback sur l'image du parent ou une bannière par défaut.; format: uri; type: string; nullable
 * - `iconName` (obligatoire) : Nom d'icône (bibliothèque frontend, ex. `shirt`, `footprints`). Pas de validation serveur — le frontend fallback sur une icône par défaut si la clé est inconnue.; type: string; nullable
 * - `sortOrder` (obligatoire) : Ordre d'affichage au sein de la fratrie (petites valeurs d'abord, plage 0..32767).; type: number
 * - `isActive` (obligatoire) : Catégorie active et sélectionnable par les organisations. Une catégorie désactivée reste lisible et ses articles historiques conservent leur référence.; type: boolean
 * - `productCount` (facultative) : Nombre d'articles actifs de cette catégorie dans l'organisation courante. Absent des réponses du référentiel global.; type: number
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 */
export type CategoryResponse = S['CategoryResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Arbre complet des catégories (racines en tête). Chaque nœud contient ses `children` récursifs.; type: array
 */
export type CategoryTreeResponseDto = S['CategoryTreeResponseDto'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code snake_case unique par scope produit (commence par une lettre, 1–40 chars). **Immuable** après création.; type: string
 * - `name` (obligatoire) : Nom affiché (1–60 chars).; type: string
 * - `valueType` (obligatoire) : Type de valeur. **Immuable** après création. Détermine la forme autorisée pour `value` sur les assignations.; type: string; values: text, number, color, select, multiselect, boolean
 * - `possibleValues` (facultative) : Valeurs possibles (obligatoire pour `select`/`multiselect`, interdit sinon). Array unique, 1–50 éléments, chaque élément 1–100 chars.; type: array; nullable
 * - `isRequired` (facultative) : Signale à l'UI que ce champ doit être rempli pour chaque article. Pas de validation backend.; type: boolean
 * - `sortOrder` (facultative) : Ordre d'affichage (0..32767, plus petit = plus haut).; type: number
 * - `isActive` (facultative) : Définition active dès la création (défaut `true`).; type: boolean
 */
export type CreateAttributeDefinitionRequest = S['CreateAttributeDefinitionRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code snake_case stable. **Immuable** après création (référence stable exports/webhooks).; type: string
 * - `name` (obligatoire) : Nom affiché (1–100 chars).; type: string
 * - `parentId` (facultative) : UUID de la catégorie parente globale (`null` = racine).; format: uuid; type: string; nullable
 * - `description` (facultative) : Description libre (max 2000 chars).; type: string; nullable
 * - `imageUrl` (facultative) : URL HTTPS de l'image de couverture (marketplace).; format: uri; type: string; nullable
 * - `iconName` (facultative) : Nom d'icône (bibliothèque frontend, ex. `shirt`). Max 60 chars.; type: string; nullable
 * - `sortOrder` (facultative) : Ordre d'affichage (0..32767, plus petit = plus haut).; type: number
 * - `isActive` (facultative) : Catégorie active dès la création (défaut `true`). Une catégorie inactive n'est pas proposée dans les sélections ou les articles.; type: boolean
 */
export type CreateCategoryRequest = S['CreateCategoryRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des définitions de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante. `null` si dernière page.; type: string; nullable
 */
export type ListAttributeDefinitionsResponseDto = S['ListAttributeDefinitionsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Valeurs d'attributs assignées à l'article.; type: array
 */
export type ListAttributeValuesForItemResponseDto = S['ListAttributeValuesForItemResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des catégories de la page courante (plates).; type: array
 * - `nextCursor` (obligatoire) : Curseur opaque base64url pour la page suivante. `null` si dernière page. Encodage interne : `{so: sortOrder, n: name, i: id}`.; type: string; nullable
 */
export type ListCategoriesResponseDto = S['ListCategoriesResponseDto'];
/**
 * Propriétés :
 * - `value` (obligatoire) : Valeur de l'attribut. La forme doit correspondre au `value_type` de la définition — vérification faite par le service.
 *
 * - `text` : string (max 500 chars)
 * - `number` : number (fini, non-NaN)
 * - `color` : string matchant `^#[0-9a-fA-F]{6}$`
 * - `select` : string ∈ `possible_values`
 * - `multiselect` : string[] ⊆ `possible_values` (max 50 éléments)
 * - `boolean` : boolean
 *
 * Taille totale ≤ 2048 octets JSON.
 */
export type SetAttributeValueRequest = S['SetAttributeValueRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : Nouveau nom (1–60 chars).; type: string
 * - `possibleValues` (facultative) : Nouvelles valeurs possibles (remplace intégralement l'array). Array unique, 1–50 éléments. `null` autorisé uniquement pour les types non-select (vérification service).; type: array; nullable
 * - `isRequired` (facultative) : Nouveau flag "requis" (indicatif UI).; type: boolean
 * - `sortOrder` (facultative) : Nouvel ordre d'affichage.; type: number
 * - `isActive` (facultative) : `false` = soft-disable (n'est plus proposée pour de nouvelles assignations). `true` = réactiver.; type: boolean
 */
export type UpdateAttributeDefinitionRequest = S['UpdateAttributeDefinitionRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : Nouveau nom (1–100 chars).; type: string
 * - `parentId` (facultative) : Nouvelle catégorie parente (`null` = promouvoir en racine). Le service rejette les cycles (422 `categories.cycle_detected`) et le self-parent (CHECK DB → 422).; format: uuid; type: string; nullable
 * - `description` (facultative) : Nouvelle description (`null` pour effacer).; type: string; nullable
 * - `imageUrl` (facultative) : Nouvelle image de couverture (`null` pour effacer).; format: uri; type: string; nullable
 * - `iconName` (facultative) : Nouvelle icône (`null` pour effacer).; type: string; nullable
 * - `sortOrder` (facultative) : Nouvel ordre d'affichage.; type: number
 * - `isActive` (facultative) : `false` = soft-disable (retirer des nouvelles sélections). `true` = réactiver.; type: boolean
 */
export type UpdateCategoryRequest = S['UpdateCategoryRequest'];

// ─────────────────────────────────────────────────────────────
// MARKETPLACE — images, types de produits, suggestions IA
// ─────────────────────────────────────────────────────────────
/**
 * Schéma OpenAPI AcceptSuggestionRequest.
 */
export type AcceptSuggestionRequest = S['AcceptSuggestionRequest'];
/**
 * Propriétés :
 * - `url` (obligatoire) : URL HTTPS de l'image (Supabase Storage). HTTP simple refusé (mixed-content).; format: uri; type: string
 * - `altText` (facultative) : Texte alternatif (accessibilité, SEO) — max 200 chars.; type: string; nullable
 * - `position` (obligatoire) : Position d'affichage (0..20). Doit être **libre** dans la galerie — sinon 409 `images.position_taken`.; type: number
 * - `isPrimary` (facultative) : Vrai pour l'image principale (au plus une par article). Pour changer : `POST /images/:id/primary`.; type: boolean
 * - `width` (facultative) : Largeur en pixels (métadonnée client, optionnel) — évite le CLS.; type: object; nullable
 * - `height` (facultative) : Hauteur en pixels (métadonnée client, optionnel).; type: object; nullable
 */
export type CreateImageRequest = S['CreateImageRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'image.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation propriétaire (dénormalisé).; format: uuid; type: string
 * - `catalogItemId` (obligatoire) : UUID de l'article du catalogue concerné.; format: uuid; type: string
 * - `url` (obligatoire) : URL HTTPS de l'image (Supabase Storage — URL signée avec expiration ou publique selon la config).; format: uri; type: string
 * - `altText` (facultative) : Texte alternatif (accessibilité, SEO) — max 200 chars.; type: string; nullable
 * - `position` (obligatoire) : Position d'affichage (0 = première, plus petite = plus haut).; type: number
 * - `isPrimary` (obligatoire) : Vrai pour l'image principale. Au plus une par article. Synchronise `catalog_items.image_url` via trigger.; type: boolean
 * - `width` (facultative) : Largeur en pixels (métadonnée client) — utile pour éviter le CLS (Cumulative Layout Shift).; type: object; nullable
 * - `height` (facultative) : Hauteur en pixels (métadonnée client).; type: object; nullable
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 */
export type ImageResponse = S['ImageResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Galerie complète de l'article, triée par `position` croissante.; type: array
 */
export type ListImagesResponseDto = S['ListImagesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des types de produits de la page courante.; type: array
 * - `total` (obligatoire) : Nombre total de types correspondant aux filtres (sans pagination). Nombre de types correspondant aux filtres avant pagination.; type: number
 * - `limit` (obligatoire) : Nombre max de résultats par page (echo de la requête).; type: number
 * - `offset` (obligatoire) : Décalage de la page courante (echo de la requête).; type: number
 */
export type ListProductTypesResponseDto = S['ListProductTypesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des suggestions de la page courante.; type: array
 * - `nextCursor` (facultative) : Curseur opaque base64url pour la page suivante. `null` si dernière page. Encodage interne : `{c: ISO, i: uuid}` (clé composite `created_at` + `id`).; type: string; nullable
 */
export type ListSuggestionsResponseDto = S['ListSuggestionsResponseDto'];
/**
 * Propriétés :
 * - `productTypeCode` (obligatoire) : type: string
 * - `attributeDefinitionId` (obligatoire) : format: uuid; type: string
 * - `productTypeScope` (obligatoire) : type: string; values: fashion, footwear, electronics, food, home, beauty, service, digital, other
 * - `isRequiredOverride` (obligatoire) : Override du caractère obligatoire; `null` hérite de la définition.; type: boolean; nullable
 * - `sortOrder` (obligatoire) : type: number
 * - `createdAt` (obligatoire) : format: date-time; type: string
 */
export type ProductTypeAttributeLinkResponse = S['ProductTypeAttributeLinkResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code snake_case unique (clé primaire). Utilisé comme FK dans `catalog_items.product_type_code` et comme clé dans les payloads de webhooks.; type: string
 * - `label` (obligatoire) : Libellé affiché (1–60 chars, français). Le frontend peut traduire côté client si d'autres langues sont nécessaires (V2 — table `product_type_translations`).; type: string
 * - `scope` (obligatoire) : Catégorisation métier large. Utilisée pour filtrer et grouper dans la marketplace publique.; type: string; values: fashion, footwear, electronics, food, home, beauty, service, digital, other
 * - `iconName` (facultative) : Nom d'icône (bibliothèque frontend `lucide-react`). Max 60 chars. `null` = pas d'icône spécifique (le frontend utilise une icône par défaut du scope).; type: string; nullable
 * - `attributeDefinitionCodes` (obligatoire) : Codes des définitions actives explicitement associées au type.; type: array
 * - `attributeDefinitionCount` (obligatoire) : Nombre de définitions actives associées à ce type de produit.; type: number
 * - `isActive` (obligatoire) : Type actif — proposé dans les formulaires de sélection. Un type désactivé n'apparaît plus dans `GET /product-types` par défaut mais reste résolu si un article historique le référence.; type: boolean
 * - `sortOrder` (obligatoire) : Ordre d'affichage au sein d'une liste (petites valeurs d'abord, plage 0..32767).; type: number
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 */
export type ProductTypeResponse = S['ProductTypeResponse'];
/**
 * Schéma OpenAPI RejectSuggestionRequest.
 */
export type RejectSuggestionRequest = S['RejectSuggestionRequest'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Liste des réaffectations de position (id → nouvelle position). IDs uniques, positions uniques, chaque ID ∈ galerie de l'article.; type: array
 */
export type ReorderImagesRequest = S['ReorderImagesRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'image à repositionner.; format: uuid; type: string
 * - `position` (obligatoire) : Nouvelle position cible (0..20).; type: number
 */
export type ReorderItemDto = S['ReorderItemDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la suggestion.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation. Déduit de `ctx.organizationId` à la création, immuable.; format: uuid; type: string
 * - `inputText` (obligatoire) : Description du produit envoyée à l'IA (1–500 chars).; type: string
 * - `inputImages` (obligatoire) : URLs HTTPS des images envoyées à l'IA (0 à 5).; type: array
 * - `suggestedTypeCode` (facultative) : Code du type de produit suggéré par l'IA. `null` si l'IA n'a pas pu classifier (stub, ambiguïté, erreur). Le client DOIT gérer ce cas (sélection manuelle).; type: string; nullable
 * - `suggestedAttributes` (obligatoire) : Attributs suggérés par l'IA — map `{ code_attribut: valeur }`. Utilisable comme **valeurs par défaut** du formulaire, l'admin peut les modifier avant de créer l'article. `{}` si aucune suggestion d'attributs (stub ou IA sans détail).; type: object
 * - `confidence` (facultative) : Score de confiance de l'IA (0.00 à 1.00, 2 décimales) sérialisé en string. `null` si l'IA n'a pas fourni de score.; type: string; nullable
 * - `accepted` (facultative) : Décision utilisateur : `true` = acceptée, `false` = refusée, `null` = en attente d'arbitrage.; type: object; nullable
 * - `acceptedAt` (facultative) : Date de la décision (acceptation ou refus). `null` tant que `accepted IS NULL`. Une fois non-null, la suggestion est terminale.; format: date-time; type: string; nullable
 * - `createdBy` (obligatoire) : UUID de l'utilisateur qui a lancé la suggestion.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date et heure de la suggestion (UTC).; format: date-time; type: string
 */
export type SuggestionResponse = S['SuggestionResponse'];
/**
 * Propriétés :
 * - `inputText` (obligatoire) : Description du produit (1–500 chars). Sert d'entrée principale à l'IA. Ex. « T-shirt coton noir homme taille M », « Sac de riz 5 kg », « Prestation de conseil fiscal 2 heures ».; type: string
 * - `inputImages` (facultative) : URLs HTTPS des images du produit (0 à 5). Le client uploade d'abord via Supabase Storage, puis envoie les URLs. `[]` ou absent = classification texte seule.; type: array
 */
export type SuggestProductTypeRequest = S['SuggestProductTypeRequest'];
/**
 * Propriétés :
 * - `url` (facultative) : Nouvelle URL HTTPS (re-upload).; format: uri; type: string
 * - `altText` (facultative) : Nouveau texte alt (`null` pour effacer).; type: string; nullable
 * - `position` (facultative) : Nouvelle position (0..20). **Peut échouer avec 409** si la position est occupée — utiliser `/reorder` pour les swaps.; type: number
 * - `width` (facultative) : Nouvelle largeur (`null` pour effacer).; type: object; nullable
 * - `height` (facultative) : Nouvelle hauteur (`null` pour effacer).; type: object; nullable
 */
export type UpdateImageRequest = S['UpdateImageRequest'];

// ─────────────────────────────────────────────────────────────
// MISC — schémas non classés
// ─────────────────────────────────────────────────────────────
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID primaire du plan.; format: uuid; type: string
 * - `code` (obligatoire) : Code stable du plan, unique avec sa version.; type: string
 * - `version` (obligatoire) : Version immuable enregistrée lors de la création.; type: string
 * - `name` (obligatoire) : Nom d’affichage du référentiel comptable.; type: string
 * - `countryCode` (obligatoire) : Pays ISO alpha-2, ou null pour un plan supranational.; type: string; nullable
 * - `status` (obligatoire) : Statut de cycle de vie du plan comptable.; type: string; values: draft, validated, retired
 * - `sourceReference` (obligatoire) : Référence de source officielle, ou null si non renseignée.; type: string; nullable
 * - `sourceUrl` (obligatoire) : URL HTTPS officielle, ou null si non renseignée.; format: uri; type: string; nullable
 * - `validatedBy` (obligatoire) : Utilisateur validateur; null avant validation.; format: uuid; type: string; nullable
 * - `validatedAt` (obligatoire) : Date ISO-8601 de validation; null avant validation.; format: date-time; type: string; nullable
 * - `createdBy` (obligatoire) : Utilisateur qui a créé le plan.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date ISO-8601 de création du plan.; format: date-time; type: string
 */
export type AccountPlanResponse = S['AccountPlanResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du régime fiscal.; format: uuid; type: string
 * - `code` (obligatoire) : Code métier stable du régime.; type: string
 * - `label` (obligatoire) : Libellé actuel du régime dans le catalogue.; type: string
 * - `countryCode` (obligatoire) : Pays associé au régime, ou null pour une référence globale.; type: string; nullable
 */
export type AssignedTaxRegimeSummary = S['AssignedTaxRegimeSummary'];
/**
 * Propriétés :
 * - `token` (obligatoire) : Jeton HMAC de vérification, à usage unique.; type: string
 */
export type AuthVerificationLinkRequest = S['AuthVerificationLinkRequest'];
/**
 * Propriétés :
 * - `watchId` (obligatoire) : UUID opaque retourné avec la demande de code.; format: uuid; type: string
 */
export type AuthVerificationLinkStatusRequest = S['AuthVerificationLinkStatusRequest'];
/**
 * Propriétés :
 * - `verified` (obligatoire) : Vrai si le lien du challenge a été validé.; type: boolean
 */
export type AuthVerificationLinkStatusResponse = S['AuthVerificationLinkStatusResponse'];
/**
 * Propriétés :
 * - `base` (obligatoire) : Code ISO 4217 de la devise source.; type: string
 * - `quote` (obligatoire) : Code ISO 4217 de la devise cible.; type: string
 */
export type AvailableExchangeRatePairDto = S['AvailableExchangeRatePairDto'];
/**
 * Propriétés :
 * - `cancelToken` (obligatoire) : Token HMAC signé, inclus dans le lien `{{cancelUrl}}` du mail de notification envoyé à l’ANCIEN contact. TTL 24 h. Le lien dans le mail est un `GET` (page de confirmation), l’annulation réelle est ce `POST` (prévention des prefetchers email).; type: string
 */
export type CancelContactChangeRequest = S['CancelContactChangeRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : type: boolean; values: true
 * - `cancelled` (obligatoire) : `true` si un changement en attente a été effectivement annulé. `false` si aucun changement en attente n’existait (challenge expiré, déjà annulé, ou changement déjà confirmé — idempotent).; type: boolean
 */
export type CancelContactChangeResponse = S['CancelContactChangeResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant UUID global de la capacité.; format: uuid; type: string
 * - `providerId` (obligatoire) : Identifiant du fournisseur parent de la connexion, ou null.; format: uuid; type: string; nullable
 * - `providerCode` (obligatoire) : Code du fournisseur parent, ou null.; type: string; nullable
 * - `connectionId` (obligatoire) : Identifiant UUID de la connexion parent.; format: uuid; type: string
 * - `connectionCode` (obligatoire) : Code de la connexion utilisée par le moteur.; type: string
 * - `connectionEnvironment` (obligatoire) : Environnement de la connexion parent.; type: string; values: sandbox, production
 * - `connectionEnabled` (obligatoire) : Indique si la connexion parent est activée.; type: boolean
 * - `accessConfirmed` (obligatoire) : Indique si l’accès à l’API du fournisseur a été confirmé.; type: boolean
 * - `capabilityCode` (obligatoire) : Code du type de capacité référencé dans le catalogue global.; type: string
 * - `category` (obligatoire) : Catégorie du type de capacité.; type: string
 * - `description` (obligatoire) : Description catalogue du type de capacité.; type: string
 * - `mode` (obligatoire) : Mode d’exploitation sélectionné.; type: string; values: live, sandbox, assisted, disabled
 * - `isEnabled` (obligatoire) : Indique si le routeur peut utiliser cette capacité.; type: boolean
 * - `timeoutMs` (obligatoire) : Délai maximal d’appel en millisecondes.; type: number
 * - `maxRetries` (obligatoire) : Nombre maximal de reprises configuré.; type: number
 * - `breakerThreshold` (obligatoire) : Seuil d’échecs consécutifs du disjoncteur.; type: number
 * - `breakerCooldownSeconds` (obligatoire) : Délai du disjoncteur avant une sonde, en secondes.; type: number
 * - `lastVerifiedAt` (obligatoire) : Date de la dernière vérification système; ce champ est en lecture seule.; format: date-time; type: string; nullable
 */
export type CapabilityResponse = S['CapabilityResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code stable utilisé par les capacités et les routes.; type: string
 * - `category` (obligatoire) : Domaine fonctionnel de la capacité.; type: string
 * - `description` (obligatoire) : Description destinée à l’administration et aux formulaires.; type: string
 */
export type CapabilityTypeResponse = S['CapabilityTypeResponse'];
/**
 * Propriétés :
 * - `currentPassword` (facultative) : Mot de passe actuel. **Requis** si le compte a déjà un mot de passe (mode CHANGE). **Omettre** pour définir un mot de passe sur un compte OAuth-only (mode SET).; type: string
 * - `newPassword` (obligatoire) : Nouveau mot de passe. Politique GUC appliquée (12+ chars, uppercase, lowercase, digit, special). Violation → 400 `auth.password_weak` avec la liste exhaustive des règles non respectées.; type: string
 */
export type ChangePasswordRequest = S['ChangePasswordRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : Toujours `true` (une erreur est levée sinon).; type: boolean; values: true
 * - `wasFirstPassword` (obligatoire) : `true` si c’était le PREMIER mot de passe (compte OAuth-only, `password_hash` était NULL). `false` si c’était un change classique d’un mot de passe existant.; type: boolean
 * - `sessionsRevoked` (obligatoire) : Nombre de sessions autres que la courante révoquées. La session courante est préservée (non comptée). `0` si aucune autre session n’était active.; type: number
 */
export type ChangePasswordResponse = S['ChangePasswordResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `countryCode` (obligatoire) : type: string
 * - `sectorCode` (obligatoire) : type: string
 * - `sectorLabel` (obligatoire) : type: string
 * - `riskGroup` (obligatoire) : type: string; values: A, B, C
 * - `atRate` (obligatoire) : type: string; values: 0.0175, 0.025, 0.05
 * - `createdAt` (obligatoire) : format: date-time; type: string
 */
export type CnpsSectorRiskGroupResponse = S['CnpsSectorRiskGroupResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant UUID global de la connexion.; format: uuid; type: string
 * - `providerId` (obligatoire) : UUID du fournisseur parent, ou null.; format: uuid; type: string; nullable
 * - `code` (obligatoire) : Code stable utilisé par les adaptateurs.; type: string
 * - `kind` (obligatoire) : Domaine d’intégration de la connexion.; type: string; values: tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd, reference
 * - `environment` (obligatoire) : Environnement cible de la connexion.; type: string; values: sandbox, production
 * - `label` (obligatoire) : Nom lisible de la configuration.; type: string
 * - `isEnabled` (obligatoire) : Indique si le moteur de routage peut utiliser la connexion.; type: boolean
 * - `isPrimary` (obligatoire) : Indique si la connexion active est marquée comme principale.; type: boolean
 * - `baseUrl` (obligatoire) : URL HTTPS de base configurée, ou null.; format: uri; type: string; nullable
 * - `hasSecret` (obligatoire) : Indique seulement si un secret est configuré; aucune valeur ni référence Vault n’est renvoyée.; type: boolean
 * - `accessConfirmed` (obligatoire) : Indique si l’accès à l’API a été confirmé.; type: boolean
 * - `evidenceReference` (obligatoire) : Référence documentaire non secrète, ou null.; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO alpha-2, ou null.; type: string; nullable
 * - `secretRotatedAt` (obligatoire) : Horodatage ISO de la dernière rotation du secret; null si aucun secret n’a été enregistré.; format: date-time; type: string; nullable
 * - `secretExpiresAt` (obligatoire) : Date d’expiration ISO du secret, ou null.; format: date-time; type: string; nullable
 * - `sortOrder` (obligatoire) : Valeur de tri persistée.; type: number
 * - `createdAt` (obligatoire) : Horodatage UTC de création.; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Horodatage UTC de la dernière modification.; format: date-time; type: string
 */
export type ConnectionResponse = S['ConnectionResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code stable du plan; unique avec la version.; type: string
 * - `version` (obligatoire) : Version stable du référentiel, de 1 à 20 caractères.; type: string
 * - `name` (obligatoire) : Nom lisible du plan comptable.; type: string
 * - `countryCode` (facultative) : Code pays ISO-3166 alpha-2; null ou absence indique un plan supranational.; type: string; nullable
 * - `sourceReference` (facultative) : Référence textuelle de la source officielle; obligatoire avant validation.; type: string; nullable
 * - `sourceUrl` (facultative) : Lien HTTPS officiel; facultatif en brouillon et obligatoire avant validation.; format: uri; type: string; nullable
 */
export type CreateAccountPlanRequest = S['CreateAccountPlanRequest'];
/**
 * Propriétés :
 * - `capabilityCode` (obligatoire) : Code stable existant dans le catalogue `integration_capability_types`.; type: string
 * - `mode` (facultative) : Mode de fonctionnement de la capacité; `live` exige une connexion production confirmée.; type: string; values: live, sandbox, assisted, disabled
 * - `isEnabled` (facultative) : Indique si le routeur peut sélectionner la capacité; false par défaut.; type: boolean
 * - `timeoutMs` (facultative) : Timeout maximal d’appel, exprimé en millisecondes.; type: number
 * - `maxRetries` (facultative) : Nombre maximal de reprises après un échec transitoire.; type: number
 * - `breakerThreshold` (facultative) : Nombre d’échecs consécutifs avant ouverture du disjoncteur.; type: number
 * - `breakerCooldownSeconds` (facultative) : Délai avant la prochaine sonde après ouverture du disjoncteur, en secondes.; type: number
 */
export type CreateCapabilityRequest = S['CreateCapabilityRequest'];
/**
 * Propriétés :
 * - `sectorCode` (obligatoire) : Code stable en minuscules, sans espace ni accent.; type: string
 * - `sectorLabel` (obligatoire) : type: string
 * - `riskGroup` (obligatoire) : type: string; values: A, B, C
 * - `atRate` (obligatoire) : type: string; values: 0.0175, 0.025, 0.05
 */
export type CreateCnpsSectorRiskGroupRequest = S['CreateCnpsSectorRiskGroupRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code unique de la connexion, composé de minuscules, chiffres, tirets ou underscores.; type: string
 * - `kind` (obligatoire) : Domaine d’intégration de la connexion.; type: string; values: tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd, reference
 * - `environment` (obligatoire) : Environnement cible de la connexion.; type: string; values: sandbox, production
 * - `label` (obligatoire) : Nom court affiché pour identifier cette configuration.; type: string
 * - `isEnabled` (facultative) : Indique si le moteur peut sélectionner cette connexion; false par défaut.; type: boolean
 * - `isPrimary` (facultative) : Marque la connexion comme principale parmi les connexions actives de cet environnement.; type: boolean
 * - `baseUrl` (facultative) : URL HTTPS de base utilisée par l’adaptateur; les identifiants intégrés sont interdits.; format: uri; type: string; nullable
 * - `secret` (facultative) : Credential en clair à stocker dans Vault; jamais renvoyé par l’API ni inclus dans les journaux.; type: string
 * - `accessConfirmed` (facultative) : Confirme qu’un test d’accès a été réalisé; requis pour activer une connexion production.; type: boolean
 * - `evidenceReference` (facultative) : Référence non secrète vers la preuve d’accès; requise pour une connexion production activée.; type: string; nullable
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2; null signifie qu’aucun pays n’est associé.; type: string; nullable
 * - `secretExpiresAt` (facultative) : Échéance du secret en date-heure ISO 8601 avec fuseau; null pour supprimer l’échéance.; format: date-time; type: string; nullable
 * - `sortOrder` (facultative) : Ordre numérique de présentation; les valeurs les plus petites apparaissent en premier.; type: number
 */
export type CreateConnectionRequest = S['CreateConnectionRequest'];
/**
 * Propriétés :
 * - `planId` (obligatoire) : Plan tarifaire actif; le fournisseur, le prix et la devise sont résolus côté serveur.; format: uuid; type: string
 */
export type CreateIntegrationSubscriptionDto = S['CreateIntegrationSubscriptionDto'];
/**
 * Propriétés :
 * - `journalId` (obligatoire) : UUID du journal destinataire de l’écriture.; format: uuid; type: string
 * - `entryDate` (obligatoire) : Date comptable de l’écriture au format ISO YYYY-MM-DD.; format: date; type: string
 * - `reference` (facultative) : Référence facultative de l’écriture, ou null.; type: object; nullable
 * - `description` (obligatoire) : Libellé obligatoire de l’écriture.; type: string
 * - `lines` (obligatoire) : Lignes de débit/crédit à créer atomiquement avec l’écriture.; type: array
 */
export type CreateJournalEntryRequest = S['CreateJournalEntryRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code de journal en majuscules, chiffres et soulignements.; type: string
 * - `label` (obligatoire) : Libellé lisible du journal.; type: string
 * - `kind` (obligatoire) : Type fonctionnel du journal.; type: string; values: sales, purchases, bank, cash, mobile_money, general, opening, closing
 */
export type CreateJournalRequest = S['CreateJournalRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code stable et unique au sein du fournisseur, en minuscules avec chiffres, tirets ou underscores.; type: string
 * - `name` (obligatoire) : Nom lisible du plan tarifaire.; type: string
 * - `description` (facultative) : Description fonctionnelle du plan; omettre pour ne rien définir ou transmettre null pour l’effacer.; type: string; nullable
 * - `priceAmount` (facultative) : Montant décimal non négatif sous forme de chaîne, avec au plus deux décimales; défaut 0.; type: string
 * - `priceCurrency` (obligatoire) : Code devise ISO 4217 en majuscules; la devise doit exister dans le référentiel.; type: string
 * - `billingInterval` (obligatoire) : Périodicité de facturation appliquée à ce plan.; type: string; values: one_time, monthly, annual, usage
 * - `trialDays` (facultative) : Durée d’essai gratuite en jours.; type: number
 * - `includedCapabilities` (facultative) : Codes uniques des types de capacité inclus; chaque code suit le format du référentiel de capacités.; type: array
 * - `isActive` (facultative) : Indique si ce plan est actuellement disponible.; type: boolean
 * - `sortOrder` (facultative) : Ordre d’affichage dans les listes du fournisseur.; type: number
 */
export type CreatePlanRequest = S['CreatePlanRequest'];
/**
 * Propriétés :
 * - `kind` (obligatoire) : Nature : `income` (recette) ou `expense` (dépense).; type: string; values: income, expense
 * - `code` (obligatoire) : Code technique (snake_case, unique pour cette nature dans sa portée).; type: string
 * - `label` (obligatoire) : Libellé affiché (1–120 caractères).; type: string
 * - `defaultAccountNumber` (facultative) : Numéro du compte d’imputation par défaut. Doit être fourni avec accountClass et commencer par sa classe. Null pour le retirer.; type: string; nullable
 * - `accountClass` (facultative) : Classe comptable du compte par défaut (1–8); elle doit correspondre au premier chiffre du numéro fourni. Null pour la retirer avec le numéro.; type: number; nullable
 * - `description` (facultative) : Description métier de la catégorie. Null pour la retirer.; type: string; nullable
 * - `counterpartyAccountNumber` (facultative) : Numéro du compte de contrepartie. Null pour le retirer.; type: string; nullable
 * - `ledgerKind` (facultative) : Type de compte du grand livre associé. Null pour le retirer.; type: string; nullable; values: asset, liability, equity, income, expense, other
 * - `isActive` (facultative) : Catégorie active dès la création (défaut : `true`). Une catégorie inactive n’est pas proposée dans le formulaire d’écriture.; type: boolean
 */
export type CreatePlatformAccountingCategoryRequest = S['CreatePlatformAccountingCategoryRequest'];
/**
 * Propriétés :
 * - `capabilityCode` (obligatoire) : Code existant du catalogue des types de capacité.; type: string
 * - `priority` (obligatoire) : Priorité de cette étape dans sa portée.; type: number
 * - `capabilityId` (facultative) : UUID d’une capacité existante; à omettre ou mettre à null pour une étape de repli.; format: uuid; type: string; nullable
 * - `fallbackKind` (facultative) : Mode de repli; à omettre ou mettre à null lorsqu’une capacité est sélectionnée.; type: string; nullable; values: manual, queue
 * - `routeScope` (obligatoire) : Portée de la route; `country` exige un code pays et `platform` l’interdit.; type: string; values: platform, country
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2; obligatoire si la portée vaut `country`.; type: string; nullable
 * - `isEnabled` (facultative) : Indique si le moteur peut sélectionner cette route.; type: boolean
 */
export type CreatePlatformIntegrationRouteRequest = S['CreatePlatformIntegrationRouteRequest'];
/**
 * Propriétés :
 * - `number` (obligatoire) : type: string
 * - `label` (obligatoire) : type: string
 * - `kind` (obligatoire) : type: string; values: asset, liability, equity, income, expense, other
 * - `parentId` (facultative) : format: uuid; type: string; nullable
 * - `isPostable` (facultative) : type: boolean
 * - `planId` (obligatoire) : format: uuid; type: string
 */
export type CreatePlatformLedgerAccountRequest = S['CreatePlatformLedgerAccountRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code snake_case unique et immuable, référencé par les articles.; type: string
 * - `label` (obligatoire) : Libellé affiché du type de produit (1 à 60 caractères).; type: string
 * - `scope` (obligatoire) : Scope métier du type; doit correspondre à un enum PostgreSQL.; type: string; values: fashion, footwear, electronics, food, home, beauty, service, digital, other
 * - `iconName` (facultative) : Nom d’icône Lucide facultatif. `null` utilise l’icône par défaut du scope.; type: string; nullable
 * - `sortOrder` (facultative) : Ordre d’affichage, de 0 à 32767; défaut 0.; type: number
 * - `isActive` (facultative) : État initial du type. Un type inactif est exclu des listes actives; défaut true.; type: boolean
 */
export type CreateProductTypeBodyDto = S['CreateProductTypeBodyDto'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code stable du fournisseur, composé de minuscules, chiffres et underscores.; type: string
 * - `name` (obligatoire) : Nom lisible du fournisseur d’intégration.; type: string
 * - `kind` (obligatoire) : Famille fonctionnelle à laquelle appartient le fournisseur.; type: string; values: tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd, reference
 * - `countryCodes` (facultative) : Codes pays ISO 3166-1 alpha-2 pris en charge.; type: array
 * - `apiAvailability` (facultative) : Niveau de disponibilité de l’API confirmé par les éléments de preuve.; type: string; values: public_documented, access_on_request, vendor_advertised, reported_unconfirmed, portal_only, unknown
 * - `docsUrl` (facultative) : URL HTTPS de la documentation technique officielle.; format: uri; type: string; nullable
 * - `portalUrl` (facultative) : URL HTTPS du portail métier du fournisseur.; format: uri; type: string; nullable
 * - `evidenceNote` (obligatoire) : Note non vide expliquant l’évaluation actuelle de disponibilité API.; type: string
 * - `evidenceUrls` (facultative) : URLs HTTPS des sources justifiant l’état API; au moins une hors état unknown.; type: array
 * - `verifiedOn` (obligatoire) : Date de la dernière vérification des preuves, au format ISO 8601.; format: date; type: string
 * - `shortSummary` (facultative) : Résumé facultatif affiché sur les cartes du catalogue.; type: string; nullable
 * - `description` (facultative) : Description éditoriale détaillée du fournisseur.; type: string; nullable
 * - `logoUrl` (facultative) : URL HTTPS de l’image du logo.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL HTTPS de l’image de couverture.; format: uri; type: string; nullable
 * - `contactEmail` (facultative) : Adresse de contact du fournisseur.; format: email; type: string; nullable
 * - `contactUrl` (facultative) : URL HTTPS de contact ou d’assistance.; format: uri; type: string; nullable
 * - `isPublic` (facultative) : Indique si le fournisseur est visible dans le catalogue public.; type: boolean
 * - `isFeatured` (facultative) : Indique si le fournisseur doit être mis en avant.; type: boolean
 * - `sortOrder` (facultative) : Ordre de tri croissant utilisé dans les listes du catalogue.; type: number
 */
export type CreateProviderRequest = S['CreateProviderRequest'];
/**
 * Propriétés :
 * - `ruleSetId` (obligatoire) : Jeu de règles contenant cette règle.; format: uuid; type: string
 * - `obligationTypeId` (obligatoire) : Type d’obligation ciblé.; format: uuid; type: string
 * - `applicability` (facultative) : Critères d’applicabilité explicitement pris en charge par le générateur.; type: object
 * - `formula` (obligatoire) : Formule déclarative sans code exécutable.; type: object
 * - `dueDateRule` (obligatoire) : Règle déclarative de calcul de l’échéance.; type: object
 * - `calculator` (facultative) : type: object; nullable
 */
export type CreateRuleRequest = S['CreateRuleRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code minuscule stable (lettres, chiffres, _, ., -).; type: string
 * - `version` (obligatoire) : type: number
 * - `name` (obligatoire) : type: string
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2 du jeu.; type: string
 * - `isDemonstration` (facultative) : Vrai pour un jeu de démonstration non publiable.; type: boolean
 * - `authorityId` (facultative) : format: uuid; type: string; nullable
 * - `sourceReference` (facultative) : type: string; nullable
 * - `sourceUrl` (facultative) : format: uri; type: string; nullable
 * - `publishedOn` (facultative) : format: date; type: string; nullable
 * - `validDuring` (facultative) : Période de validité semi-ouverte [from, to).; type: object; nullable
 */
export type CreateRuleSetRequest = S['CreateRuleSetRequest'];
/**
 * Propriétés :
 * - `ruleId` (obligatoire) : Règle testée.; format: uuid; type: string
 * - `name` (obligatoire) : Nom unique parmi les scénarios de la règle.; type: string
 * - `inputs` (obligatoire) : Entrées métier fournies au moteur de test.; type: object
 * - `expected` (obligatoire) : Résultats et invariants attendus du moteur.; type: object
 * - `isErrorTest` (facultative) : Scénario qui vérifie un code d’erreur attendu.; type: boolean
 */
export type CreateRuleTestCaseRequest = S['CreateRuleTestCaseRequest'];
/**
 * Propriétés :
 * - `month` (obligatoire) : type: string
 * - `income` (obligatoire) : type: string
 * - `expenses` (obligatoire) : type: string
 * - `net` (obligatoire) : type: string
 * - `entries` (obligatoire) : type: number
 */
export type DashboardCashflowItemResponse = S['DashboardCashflowItemResponse'];
/**
 * Propriétés :
 * - `cashflow` (obligatoire) : type: array
 * - `trialBalance` (obligatoire) : type: array
 * - `totals` (obligatoire)
 */
export type DashboardSummaryResponseDto = S['DashboardSummaryResponseDto'];
/**
 * Propriétés :
 * - `totalIncome` (obligatoire) : type: string
 * - `totalExpenses` (obligatoire) : type: string
 * - `totalNet` (obligatoire) : type: string
 */
export type DashboardTotalsResponse = S['DashboardTotalsResponse'];
/**
 * Propriétés :
 * - `ledgerAccountId` (obligatoire) : format: uuid; type: string
 * - `number` (obligatoire) : type: string
 * - `label` (obligatoire) : type: string
 * - `totalDebit` (obligatoire) : type: string
 * - `totalCredit` (obligatoire) : type: string
 * - `balance` (obligatoire) : type: string
 */
export type DashboardTrialBalanceItemResponse = S['DashboardTrialBalanceItemResponse'];
/**
 * Propriétés :
 * - `groups` (obligatoire) : type: array
 * - `totalGroups` (obligatoire) : type: number
 * - `totalEntries` (obligatoire) : type: number
 */
export type DetectDuplicatesResponseDto = S['DetectDuplicatesResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `entryNumber` (obligatoire) : type: string
 * - `entryDate` (obligatoire) : format: date; type: string
 * - `status` (obligatoire) : type: string
 * - `description` (obligatoire) : type: string
 */
export type DuplicateEntryRefResponse = S['DuplicateEntryRefResponse'];
/**
 * Propriétés :
 * - `kind` (obligatoire) : type: string; values: income, expense
 * - `amount` (obligatoire) : type: string
 * - `currency` (obligatoire) : type: string
 * - `partyId` (obligatoire) : format: uuid; type: object; nullable
 * - `count` (obligatoire) : type: number
 * - `entries` (obligatoire) : type: array
 */
export type DuplicateGroupResponse = S['DuplicateGroupResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant bigint décimal de l’échange, transmis comme chaîne pour préserver sa précision.; format: int64; type: string
 * - `connectionId` (obligatoire) : Identifiant de la connexion d’intégration concernée.; format: uuid; type: string; nullable
 * - `connectionCode` (obligatoire) : Code stable de la connexion concernée.; type: string; nullable
 * - `connectionEnvironment` (obligatoire) : Environnement de la connexion ayant traité l’échange.; type: string; nullable; values: sandbox, production
 * - `providerId` (obligatoire) : Identifiant du fournisseur parent, ou null.; format: uuid; type: string; nullable
 * - `providerCode` (obligatoire) : Code stable du fournisseur parent, ou null.; type: string; nullable
 * - `direction` (obligatoire) : Indique si l’échange est sortant ou entrant.; type: string; values: outbound, inbound
 * - `operation` (obligatoire) : Nom technique de l’opération exécutée.; type: string
 * - `correlationId` (obligatoire) : Identifiant de corrélation de l’appel, ou null.; format: uuid; type: string; nullable
 * - `relatedObjectType` (obligatoire) : Type de l’objet métier associé, ou null.; type: string; nullable
 * - `relatedObjectId` (obligatoire) : Identifiant de l’objet métier associé, ou null.; format: uuid; type: string; nullable
 * - `capabilityCode` (obligatoire) : Code du type de capacité concerné, ou null.; type: string; nullable
 * - `routeStep` (obligatoire) : Rang de la route essayée, ou null si non applicable.; type: number; nullable
 * - `attemptNo` (obligatoire) : Rang de la tentative consignée dans le journal.; type: number
 * - `httpStatus` (obligatoire) : Statut HTTP reçu du système distant, ou null.; type: number; nullable
 * - `errorCode` (obligatoire) : Code d’erreur stable, expurgé du message distant, ou null.; type: string; nullable
 * - `durationMs` (obligatoire) : Durée de l’échange en millisecondes, ou null.; type: number; nullable
 * - `occurredAt` (obligatoire) : Date et heure UTC auxquelles l’échange a été enregistré.; format: date-time; type: string
 */
export type ExchangeResponse = S['ExchangeResponse'];
/**
 * Résultat du dernier contrôle de l’identifiant.
 *
 * Schéma OpenAPI IdentifierVerificationResult.
 */
export type IdentifierVerificationResult = S['IdentifierVerificationResult'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant bigint décimal de l’événement, transmis comme chaîne pour préserver sa précision.; format: int64; type: string
 * - `connectionId` (obligatoire) : Identifiant de la connexion d’intégration concernée.; format: uuid; type: string
 * - `connectionCode` (obligatoire) : Code stable de la connexion ayant reçu l’événement.; type: string
 * - `connectionEnvironment` (obligatoire) : Environnement de la connexion ayant reçu l’événement.; type: string; values: sandbox, production
 * - `providerId` (obligatoire) : Identifiant du fournisseur parent, ou null.; format: uuid; type: string; nullable
 * - `providerCode` (obligatoire) : Code stable du fournisseur parent, ou null.; type: string; nullable
 * - `providerEventId` (obligatoire) : Identifiant externe utilisé pour dédupliquer le webhook.; type: string
 * - `eventType` (obligatoire) : Nom normalisé du type d’événement reçu.; type: string
 * - `signatureVerified` (obligatoire) : Indique si la signature du webhook a été vérifiée.; type: boolean
 * - `receivedAt` (obligatoire) : Date et heure UTC de réception du webhook.; format: date-time; type: string
 * - `processedAt` (obligatoire) : Date de fin de traitement, ou null si non traité.; format: date-time; type: string; nullable
 * - `processingStatus` (obligatoire) : État calculé : en attente, terminé sans erreur ou en échec; le message interne reste masqué.; type: string; values: pending, processed, failed
 */
export type InboundEventResponse = S['InboundEventResponse'];
/**
 * Propriétés :
 * - `capabilityId` (obligatoire) : UUID de la capacité dont l’état du disjoncteur est exposé.; format: uuid; type: string
 * - `capabilityCode` (obligatoire) : Code métier du type de capacité.; type: string
 * - `state` (obligatoire) : État courant du disjoncteur.; type: string; values: closed, open, half_open
 * - `consecutiveFailures` (obligatoire) : Nombre d’échecs consécutifs enregistrés.; type: number
 * - `lastSuccessAt` (obligatoire) : Date du dernier succès, ou null si aucun succès n’est connu.; format: date-time; type: string; nullable
 * - `lastFailureAt` (obligatoire) : Date du dernier échec, ou null si aucun échec n’est connu.; format: date-time; type: string; nullable
 * - `lastErrorCode` (obligatoire) : Code d’erreur normalisé reçu lors du dernier échec; aucun détail brut n’est exposé.; type: string; nullable
 * - `openedAt` (obligatoire) : Date d’ouverture du disjoncteur, ou null.; format: date-time; type: string; nullable
 * - `nextProbeAt` (obligatoire) : Prochaine date de sonde autorisée, ou null.; format: date-time; type: string; nullable
 * - `updatedAt` (obligatoire) : Date de la dernière mise à jour de cet état.; format: date-time; type: string
 * - `connectionId` (obligatoire) : UUID de la connexion à laquelle appartient la capacité.; format: uuid; type: string
 * - `connectionCode` (obligatoire) : Code stable de la connexion.; type: string
 * - `connectionEnvironment` (obligatoire) : Environnement de la connexion.; type: string; values: sandbox, production
 * - `providerId` (obligatoire) : UUID du fournisseur associé, ou null pour une connexion système.; format: uuid; type: string; nullable
 * - `providerCode` (obligatoire) : Code du fournisseur associé, ou null pour une connexion système.; type: string; nullable
 * - `capabilityMode` (obligatoire) : Mode d’exécution configuré pour la capacité.; type: string; values: live, sandbox, assisted, disabled
 * - `capabilityEnabled` (obligatoire) : Indique si le routeur peut sélectionner cette capacité.; type: boolean
 */
export type IntegrationHealthResponse = S['IntegrationHealthResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant unique de la route.; format: uuid; type: string
 * - `capabilityCode` (obligatoire) : Code catalogue de capacité associé à cette route.; type: string
 * - `routeScope` (obligatoire) : Portée de routage enregistrée pour cette route.; type: string; values: platform, organization, country
 * - `countryCode` (obligatoire) : Code pays de la portée, ou null pour les autres portées.; type: string; nullable
 * - `priority` (obligatoire) : Ordre de résolution; les valeurs inférieures sont prioritaires.; type: number
 * - `capabilityId` (obligatoire) : UUID de la capacité sélectionnée, ou null pour un repli.; format: uuid; type: string; nullable
 * - `fallbackKind` (obligatoire) : Type de repli configuré, ou null pour une capacité concrète.; type: string; nullable; values: manual, queue
 * - `isEnabled` (obligatoire) : Indique si la route est activée.; type: boolean
 */
export type IntegrationRouteResponse = S['IntegrationRouteResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant UUID de la souscription.; format: uuid; type: string
 * - `organizationId` (obligatoire) : Identifiant UUID de l’organisation propriétaire; la portée tenant ne retourne que son organisation active.; format: uuid; type: string
 * - `providerId` (obligatoire) : Identifiant UUID du fournisseur d’intégration.; format: uuid; type: string
 * - `providerCode` (obligatoire) : Code stable du fournisseur d’intégration.; type: string
 * - `providerName` (obligatoire) : Nom affiché du fournisseur.; type: string
 * - `planId` (obligatoire) : Identifiant UUID du plan tarifaire.; format: uuid; type: string
 * - `planCode` (obligatoire) : Code stable du plan tarifaire.; type: string
 * - `planName` (obligatoire) : Nom affiché du plan tarifaire.; type: string
 * - `priceAmount` (obligatoire) : Montant exact du plan, sérialisé sous forme décimale textuelle.; type: string
 * - `priceCurrency` (obligatoire) : Code devise ISO 4217 du plan.; type: string
 * - `billingInterval` (obligatoire) : Périodicité de facturation du plan.; type: string; values: one_time, monthly, annual, usage
 * - `includedCapabilities` (obligatoire) : Codes des capacités d’intégration comprises dans le plan.; type: array
 * - `status` (obligatoire) : État courant du cycle de vie de la souscription.; type: string; values: pending, trialing, active, suspended, cancelled, expired
 * - `subscribedAt` (obligatoire) : Date de création de la souscription.; format: date-time; type: string
 * - `activatedAt` (obligatoire) : Date d’activation, ou null si la souscription n’est pas activée.; format: date-time; type: string; nullable
 * - `trialEndsAt` (obligatoire) : Fin de la période d’essai, ou null si elle ne s’applique pas.; format: date-time; type: string; nullable
 * - `currentPeriodEnd` (obligatoire) : Fin de la période courante, ou null si elle ne s’applique pas.; format: date-time; type: string; nullable
 * - `cancelledAt` (obligatoire) : Date d’annulation, ou null si la souscription n’est pas annulée.; format: date-time; type: string; nullable
 * - `createdAt` (obligatoire) : Date de création, utilisée pour le tri stable de la liste.; format: date-time; type: string
 */
export type IntegrationSubscriptionResponse = S['IntegrationSubscriptionResponse'];
/**
 * Propriétés :
 * - `organizationId` (obligatoire) : UUID de l’organisation associée à la session courante.; format: uuid; type: string
 * - `businessPartyId` (obligatoire) : UUID de la fiche client liée au compte.; format: uuid; type: string
 * - `isCustomer` (obligatoire) : Indique si le compte est associé comme client.; type: boolean
 * - `alreadyJoined` (obligatoire) : Vrai si le compte était déjà associé à cette organisation.; type: boolean
 */
export type JoinOrganizationResponse = S['JoinOrganizationResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `organizationId` (obligatoire) : format: uuid; type: string
 * - `journalId` (obligatoire) : format: uuid; type: string
 * - `entryDate` (obligatoire) : format: date; type: string
 * - `reference` (obligatoire) : type: object; nullable
 * - `description` (obligatoire) : type: string
 * - `status` (obligatoire) : type: string; values: draft, posted, reversed
 * - `journalKind` (obligatoire) : type: string; values: sales, purchases, bank, cash, mobile_money, general, opening, closing
 * - `currency` (obligatoire) : type: string
 * - `createdBy` (obligatoire) : format: uuid; type: string
 * - `createdAt` (obligatoire) : format: date-time; type: string
 * - `postedAt` (obligatoire) : format: date-time; type: object; nullable
 * - `postedBy` (obligatoire) : format: uuid; type: object; nullable
 * - `reversalEntryId` (obligatoire) : format: uuid; type: object; nullable
 * - `sourceType` (obligatoire) : Flux métier ayant créé l’écriture, si applicable.; type: string; nullable; values: accounting_entry, invoice, invoice_payment, payroll_run, manual
 * - `sourceId` (obligatoire) : Identifiant de l’opération source.; format: uuid; type: string; nullable
 * - `lines` (obligatoire) : type: array
 */
export type JournalEntryResponse = S['JournalEntryResponse'];
/**
 * Propriétés :
 * - `ledgerAccountId` (obligatoire) : UUID du compte de grand livre à imputer.; format: uuid; type: string
 * - `debit` (facultative) : Montant débité; omis équivaut à 0.; type: string
 * - `credit` (facultative) : Montant crédité; omis équivaut à 0.; type: string
 * - `description` (facultative) : Libellé de la ligne, ou null.; type: object; nullable
 * - `partyId` (facultative) : UUID du tiers associé, ou null.; format: uuid; type: object; nullable
 */
export type JournalLineInputRequest = S['JournalLineInputRequest'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `organizationId` (obligatoire) : format: uuid; type: string
 * - `journalEntryId` (obligatoire) : format: uuid; type: string
 * - `lineNo` (obligatoire) : type: number
 * - `ledgerAccountId` (obligatoire) : format: uuid; type: string
 * - `accountNumber` (obligatoire) : type: string
 * - `accountLabel` (obligatoire) : type: string
 * - `debit` (obligatoire) : type: string
 * - `credit` (obligatoire) : type: string
 * - `description` (obligatoire) : type: object; nullable
 * - `partyId` (obligatoire) : format: uuid; type: object; nullable
 * - `originalCurrency` (obligatoire) : type: object; nullable
 * - `originalAmount` (obligatoire) : type: object; nullable
 * - `exchangeRate` (obligatoire) : type: object; nullable
 */
export type JournalLineResponse = S['JournalLineResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `organizationId` (obligatoire) : format: uuid; type: string
 * - `code` (obligatoire) : type: string
 * - `label` (obligatoire) : type: string
 * - `kind` (obligatoire) : type: string; values: sales, purchases, bank, cash, mobile_money, general, opening, closing
 * - `isActive` (obligatoire) : type: boolean
 */
export type JournalResponse = S['JournalResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `planId` (obligatoire) : format: uuid; type: string
 * - `organizationId` (obligatoire) : format: uuid; type: string; nullable
 * - `number` (obligatoire) : type: string
 * - `label` (obligatoire) : type: string
 * - `class` (obligatoire) : type: number
 * - `kind` (obligatoire) : type: string; values: asset, liability, equity, income, expense, other
 * - `parentId` (obligatoire) : format: uuid; type: string; nullable
 * - `parentNumber` (obligatoire) : type: string; nullable
 * - `parentLabel` (obligatoire) : type: string; nullable
 * - `isPostable` (obligatoire) : type: boolean
 * - `isActive` (obligatoire) : type: boolean
 * - `origin` (obligatoire) : type: string; values: system, custom
 */
export type LedgerAccountResponse = S['LedgerAccountResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Plans présents dans cette page de résultats.; type: array
 * - `nextCursor` (obligatoire) : Curseur à transmettre pour obtenir la page suivante, sinon null.; type: string; nullable
 */
export type ListAccountPlansResponseDto = S['ListAccountPlansResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Capacités de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur à transmettre pour lire la page suivante, ou null.; type: string; nullable
 */
export type ListCapabilitiesResponse = S['ListCapabilitiesResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Types de capacité de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Code à transmettre comme `cursor`, ou null en fin de liste.; type: string; nullable
 */
export type ListCapabilityTypesResponseDto = S['ListCapabilityTypesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 */
export type ListCnpsSectorRiskGroupsResponse = S['ListCnpsSectorRiskGroupsResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Connexions de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur à transmettre au paramètre `cursor` pour lire la page suivante, ou null.; type: string; nullable
 */
export type ListConnectionsResponse = S['ListConnectionsResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Éléments publics de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur de continuation opaque, ou null si la liste est terminée.; type: string; nullable
 */
export type ListExchangesResponse = S['ListExchangesResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Éléments publics de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur opaque de continuation, ou null si la liste est terminée.; type: string; nullable
 */
export type ListInboundEventsResponse = S['ListInboundEventsResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : États de santé de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur de continuation à transmettre, ou null en fin de liste.; type: string; nullable
 */
export type ListIntegrationHealthResponse = S['ListIntegrationHealthResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Routes correspondant aux filtres de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur à transmettre pour la page suivante, ou null.; type: string; nullable
 */
export type ListIntegrationRoutesResponse = S['ListIntegrationRoutesResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Souscriptions de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur à transmettre pour lire la page suivante, ou null.; type: string; nullable
 */
export type ListIntegrationSubscriptionsResponse = S['ListIntegrationSubscriptionsResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : type: string; nullable
 */
export type ListJournalEntriesResponse = S['ListJournalEntriesResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : type: string; nullable
 */
export type ListJournalLinesResponse = S['ListJournalLinesResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : type: string; nullable
 */
export type ListJournalsResponse = S['ListJournalsResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Rattachements actifs et historiques de l’organisation.; type: array
 * - `nextCursor` (facultative) : Curseur opaque de la page suivante, ou null sur la dernière page.; type: string; nullable
 */
export type ListOrganizationAuthoritiesResponse = S['ListOrganizationAuthoritiesResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (facultative) : Curseur opaque pour lire la page suivante.; type: object; nullable
 */
export type ListOrganizationObligationsResponseDto = S['ListOrganizationObligationsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Affectations classées de la plus récente à la plus ancienne.; type: array
 * - `nextCursor` (obligatoire) : Curseur opaque de la page suivante, ou null en fin de liste.; type: string; nullable
 */
export type ListOrganizationRegimeAssignmentsResponse =
  S['ListOrganizationRegimeAssignmentsResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Plans correspondant à la page et au filtre courant.; type: array
 * - `nextCursor` (obligatoire) : Curseur opaque à transmettre à la requête suivante, ou null en fin de liste.; type: string; nullable
 */
export type ListPlansResponse = S['ListPlansResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : type: string; nullable
 */
export type ListPlatformLedgerAccountsResponseDto = S['ListPlatformLedgerAccountsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (facultative) : Curseur opaque pour lire la page suivante.; type: object; nullable
 */
export type ListPlatformObligationsResponseDto = S['ListPlatformObligationsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 */
export type ListProductTypeAttributeLinksResponseDto =
  S['ListProductTypeAttributeLinksResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Fournisseurs de la page courante.; type: array
 * - `nextCursor` (obligatoire) : Curseur à envoyer comme `cursor`, ou null en fin de liste.; type: string; nullable
 */
export type ListProvidersResponseDto = S['ListProvidersResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (facultative) : Curseur opaque de la page suivante, ou null en fin de liste.; type: string; nullable
 */
export type ListRuleSetsResponseDto = S['ListRuleSetsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (facultative) : Curseur opaque de la page suivante, ou null en fin de liste.; type: string; nullable
 */
export type ListRulesResponseDto = S['ListRulesResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (facultative) : Curseur opaque de la page suivante, ou null en fin de liste.; type: string; nullable
 */
export type ListRuleTestCasesResponseDto = S['ListRuleTestCasesResponseDto'];
/**
 * Propriétés :
 * - `accountPlan` (obligatoire) : Plan actuellement lié, ou null avant la sélection initiale.; type: object; nullable
 */
export type OrganizationAccountPlanResponse = S['OrganizationAccountPlanResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant du fichier.; format: uuid; type: string
 * - `name` (obligatoire) : Nom d’origine affiché dans le formulaire.; type: string
 * - `size` (obligatoire) : Taille du fichier en octets.; type: number
 * - `mimeType` (obligatoire) : type: string; values: image/jpeg, image/png, image/webp
 * - `url` (obligatoire) : URL publique durable de Supabase Storage (HTTPS déployé ; HTTP pour Supabase local).; format: uri; type: string
 */
export type OrganizationAssetResponseDto = S['OrganizationAssetResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du centre.; format: uuid; type: string
 * - `code` (obligatoire) : Code de référence du centre.; type: string
 * - `name` (obligatoire) : Nom officiel du centre.; type: string
 * - `city` (facultative) : Ville du centre, si elle est renseignée.; type: string; nullable
 */
export type OrganizationAuthorityCentre = S['OrganizationAuthorityCentre'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’identifiant.; format: uuid; type: string
 * - `schemeCode` (obligatoire) : Code du schéma d’identifiant.; type: string
 * - `value` (obligatoire) : Valeur normalisée de l’identifiant.; type: string
 * - `verificationResult` (obligatoire) : Résultat du dernier contrôle de l’identifiant.
 * - `verificationSource` (obligatoire) : Source de vérification, si une vérification a eu lieu.; type: string; nullable
 * - `verifiedAt` (obligatoire) : Date de la dernière vérification.; format: date-time; type: string; nullable
 * - `isPrimary` (obligatoire) : Identifiant principal de cette administration.; type: boolean
 * - `active` (obligatoire) : Identifiant encore actif.; type: boolean
 * - `createdAt` (obligatoire) : Date de création.; format: date-time; type: string
 */
export type OrganizationAuthorityIdentifierSummary = S['OrganizationAuthorityIdentifierSummary'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’administration.; format: uuid; type: string
 * - `code` (obligatoire) : Code de référence de l’administration.; type: string
 * - `name` (obligatoire) : Nom officiel de l’administration.; type: string
 * - `countryCode` (obligatoire) : Pays ISO 3166-1 alpha-2 de l’administration.; type: string
 * - `kind` (obligatoire) : Nature de l’administration dans le référentiel.; type: string; values: tax, customs, social_security, treasury, other
 * - `logoUrl` (facultative) : URL du logo de l’administration.; type: string; nullable
 */
export type OrganizationAuthorityReference = S['OrganizationAuthorityReference'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’affectation.; format: uuid; type: string
 * - `regime` (obligatoire) : Régime affecté à cette administration.
 * - `validDuring` (obligatoire) : Période de validité semi-ouverte `[from, to)`.; type: object
 * - `source` (obligatoire) : Origine de l’affectation.; type: string; values: declared_by_user, determined_by_rules, official_confirmation
 * - `assignedBy` (obligatoire) : Utilisateur déclarant, ou null pour une importation.; format: uuid; type: string; nullable
 * - `createdAt` (obligatoire) : Date de création.; format: date-time; type: string
 */
export type OrganizationAuthorityRegimeAssignmentSummary =
  S['OrganizationAuthorityRegimeAssignmentSummary'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du rattachement.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire.; format: uuid; type: string
 * - `authority` (obligatoire) : Administration de référence.
 * - `centre` (obligatoire) : Centre local rattaché, ou null si aucun centre.; type: object; nullable
 * - `isPrimary` (obligatoire) : Administration principale utilisée par défaut.; type: boolean
 * - `status` (obligatoire) : État du rattachement administratif.; type: string; values: active, suspended, deregistered
 * - `registeredAt` (obligatoire) : Date d’affiliation, ou null si elle est inconnue.; format: date; type: string; nullable
 * - `createdAt` (obligatoire) : Création du rattachement.; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Dernière mise à jour.; format: date-time; type: string
 * - `identifiers` (obligatoire) : Identifiants officiels rattachés à cette administration.; type: array
 * - `regimeAssignments` (obligatoire) : Historique des régimes affectés à cette administration.; type: array
 */
export type OrganizationAuthorityResponse = S['OrganizationAuthorityResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du rattachement.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation propriétaire.; format: uuid; type: string
 * - `authority` (obligatoire) : Administration de référence.
 * - `centre` (obligatoire) : Centre local rattaché, ou null si aucun centre.; type: object; nullable
 * - `isPrimary` (obligatoire) : Administration principale utilisée par défaut.; type: boolean
 * - `status` (obligatoire) : État du rattachement administratif.; type: string; values: active, suspended, deregistered
 * - `registeredAt` (obligatoire) : Date d’affiliation, ou null si elle est inconnue.; format: date; type: string; nullable
 * - `createdAt` (obligatoire) : Création du rattachement.; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Dernière mise à jour.; format: date-time; type: string
 */
export type OrganizationAuthoritySummary = S['OrganizationAuthoritySummary'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : type: string; nullable
 * - `planId` (obligatoire) : format: uuid; type: string
 * - `planName` (obligatoire) : type: string
 */
export type OrganizationLedgerAccountsResponseDto = S['OrganizationLedgerAccountsResponseDto'];
/**
 * Propriétés :
 * - `resetToken` (obligatoire) : Jeton signé à utiliser pour définir le premier mot de passe.; type: string
 * - `expiresAt` (obligatoire) : Date d’expiration du jeton.; format: date-time; type: string
 * - `email` (obligatoire) : Adresse e-mail à préremplir sur la page de connexion.; format: email; type: string
 */
export type PasswordSetupTokenResponse = S['PasswordSetupTokenResponse'];
/**
 * Propriétés :
 * - `received` (obligatoire) : Vrai si le webhook a été authentifié et pris en charge.; type: boolean
 * - `duplicate` (obligatoire) : Vrai si cet événement signé avait déjà été traité.; type: boolean
 * - `status` (obligatoire) : État interne résultant du traitement idempotent.; type: string; values: created, pending, succeeded, failed, expired, cancelled, refund_required, refunded
 */
export type PaymentSubscriptionWebhookResponse = S['PaymentSubscriptionWebhookResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant UUID du plan.; format: uuid; type: string
 * - `providerId` (obligatoire) : Identifiant UUID du fournisseur parent.; format: uuid; type: string
 * - `code` (obligatoire) : Code stable unique dans le fournisseur.; type: string
 * - `name` (obligatoire) : Nom lisible du plan.; type: string
 * - `description` (obligatoire) : Description du plan, ou null si aucune n’est configurée.; type: string; nullable
 * - `priceAmount` (obligatoire) : Montant exact stocké en numeric(18,2), sérialisé comme chaîne.; type: string
 * - `priceCurrency` (obligatoire) : Devise ISO 4217 du montant.; type: string
 * - `billingInterval` (obligatoire) : Périodicité de facturation.; type: string; values: one_time, monthly, annual, usage
 * - `trialDays` (obligatoire) : Durée de l’essai gratuit en jours.; type: number
 * - `includedCapabilities` (obligatoire) : Codes des capacités incluses dans le plan.; type: array
 * - `isActive` (obligatoire) : Indique si le plan est disponible à la souscription.; type: boolean
 * - `sortOrder` (obligatoire) : Ordre d’affichage relatif aux autres plans du fournisseur.; type: number
 * - `createdAt` (obligatoire) : Horodatage UTC de création.; format: date-time; type: string
 */
export type PlanResponse = S['PlanResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du grant.; format: uuid; type: string
 * - `membershipId` (obligatoire) : UUID du membership auquel le grant est rattaché.; format: uuid; type: string
 * - `roleId` (obligatoire) : UUID du rôle attribué.; format: uuid; type: string
 * - `status` (obligatoire) : Statut du grant (terminal = `revoked`).; type: string; values: active, revoked
 * - `periodFrom` (facultative) : Début de la période comptable accessible. `null` = pas de limite.; format: date; type: string; nullable
 * - `periodTo` (facultative) : Fin de la période comptable accessible. `null` = pas de limite.; format: date; type: string; nullable
 * - `validUntil` (facultative) : Date d'expiration de l'accès (indépendante de la période de données). `null` = jusqu'à révocation.; format: date-time; type: string; nullable
 * - `grantedBy` (obligatoire) : UUID de l'admin ayant accordé le grant.; format: uuid; type: string
 * - `grantedAt` (obligatoire) : Date d'octroi (UTC).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date de révocation (non null ssi `status = revoked`).; format: date-time; type: string; nullable
 * - `revokedBy` (facultative) : UUID de l'admin ayant révoqué (non null ssi `status = revoked`).; format: uuid; type: string; nullable
 * - `membership` (obligatoire)
 * - `role` (obligatoire)
 * - `grantedByUser` (obligatoire) : type: object; nullable
 * - `revokedByUser` (obligatoire) : type: object; nullable
 */
export type PlatformAccessGrantResponse = S['PlatformAccessGrantResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'exercice fiscal.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation propriétaire.; format: uuid; type: string
 * - `label` (obligatoire) : Libellé libre (1–40 chars). Exemples : "2026", "Exercice 2026-2027".; type: string
 * - `period` (obligatoire) : Période de l'exercice (`to` **exclusif**). Exemple : `{ from: '2026-01-01', to: '2027-01-01' }` couvre l'année 2026.; type: object
 * - `status` (obligatoire) : Statut de l'exercice (`closed` est terminal).; type: string; values: open, closed
 * - `closedAt` (facultative) : Date de clôture (non null ssi `status = closed`).; format: date-time; type: string; nullable
 * - `closedBy` (facultative) : UUID de l'admin ayant clôturé (non null ssi `status = closed`).; format: uuid; type: string; nullable
 * - `organizationName` (obligatoire) : Nom légal ou commercial de l'organisation propriétaire.; type: string
 */
export type PlatformFiscalYearResponse = S['PlatformFiscalYearResponse'];
/**
 * Propriétés :
 * - `fullName` (obligatoire) : type: string; nullable
 * - `email` (obligatoire) : format: email; type: string; nullable
 * - `avatarUrl` (obligatoire) : format: uri; type: string; nullable
 */
export type PlatformGrantActorReference = S['PlatformGrantActorReference'];
/**
 * Propriétés :
 * - `userId` (obligatoire) : format: uuid; type: string
 * - `userFullName` (obligatoire) : type: string; nullable
 * - `userEmail` (obligatoire) : format: email; type: string; nullable
 * - `userAvatarUrl` (obligatoire) : format: uri; type: string; nullable
 */
export type PlatformGrantMembershipReference = S['PlatformGrantMembershipReference'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `code` (obligatoire) : type: string
 * - `label` (obligatoire) : type: string
 * - `scopeKind` (obligatoire) : type: string; values: organization, platform
 * - `isSystem` (obligatoire) : type: boolean
 */
export type PlatformGrantRoleReference = S['PlatformGrantRoleReference'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'identifiant.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation propriétaire.; format: uuid; type: string
 * - `schemeCode` (obligatoire) : Code du schéma d'identifiant (FK vers `identifier_schemes.code`). Exemples : `cm_niu`, `cm_rccm`, `ga_niu`.; type: string
 * - `value` (obligatoire) : Valeur de l'identifiant (MAJUSCULES, 3–40 chars). Format contrôlé par `IDENTIFIER_VALUE_REGEX`.; type: string
 * - `verificationResult` (obligatoire) : Résultat de la dernière vérification. `verified` ⟺ `verifiedAt` + `verificationSource` non null.; type: string; values: pending, verified, failed, unavailable
 * - `verificationSource` (facultative) : Origine du résultat : revue manuelle ou intégration API.; type: string; nullable; values: manual_review, integration
 * - `verifiedAt` (facultative) : Date de la vérification (non null ssi `verificationResult = verified`).; format: date-time; type: string; nullable
 * - `isPrimary` (obligatoire) : Vrai si c'est l'identifiant principal pour son schéma. Un seul par (organisation, schéma).; type: boolean
 * - `active` (obligatoire) : Vrai tant que l'organisation propriétaire n'est pas clôturée. Positionné par le trigger `organizations_close_identifiers`.; type: boolean
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `organizationName` (obligatoire) : Nom légal ou commercial de l'organisation propriétaire.; type: string
 */
export type PlatformIdentifierResponse = S['PlatformIdentifierResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'invitation.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation émettrice.; format: uuid; type: string
 * - `invitationKind` (obligatoire) : Nature de l'invitation. Détermine ce qui est créé à l'acceptation : `staff` → membership + grant, `customer`/`supplier` → business_party.; type: string; values: staff, customer, supplier
 * - `inviteeEmail` (facultative) : Email invité (normalisé minuscules). `null` si invitation par téléphone.; format: email; type: string; nullable
 * - `inviteePhone` (facultative) : Téléphone invité (E.164). `null` si invitation par email.; type: string; nullable
 * - `roleId` (facultative) : UUID du rôle cible (FK `roles.id`). Non null ssi `invitationKind = staff`.; format: uuid; type: string; nullable
 * - `roleCode` (facultative) : Code du rôle (joint depuis `roles.code`). `null` pour customer/supplier.; type: string; nullable
 * - `periodFrom` (facultative) : Début de la période comptable accessible (uniquement pour les invitations staff). `null` = pas de limite.; format: date; type: string; nullable
 * - `periodTo` (facultative) : Fin de la période comptable accessible. `null` = pas de limite.; format: date; type: string; nullable
 * - `invitedBy` (obligatoire) : UUID de l'utilisateur qui a créé l'invitation.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `expiresAt` (obligatoire) : Date d'expiration du jeton. Après cette date, `status = expired` et le jeton ne peut plus être accepté.; format: date-time; type: string
 * - `acceptedAt` (facultative) : Date d'acceptation (non null ssi invitation consommée).; format: date-time; type: string; nullable
 * - `acceptedBy` (facultative) : UUID de l'utilisateur qui a accepté (non null ssi acceptée).; format: uuid; type: string; nullable
 * - `revokedAt` (facultative) : Date de révocation (non null ssi révoquée).; format: date-time; type: string; nullable
 * - `organizationName` (obligatoire) : Nom légal ou commercial de l'organisation propriétaire.; type: string
 * - `status` (obligatoire) : Statut calculé à la lecture depuis accepted_at, revoked_at et expires_at.; type: string; values: pending, accepted, revoked, expired
 */
export type PlatformInvitationResponse = S['PlatformInvitationResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `planId` (obligatoire) : format: uuid; type: string
 * - `organizationId` (obligatoire) : format: uuid; type: string; nullable
 * - `number` (obligatoire) : type: string
 * - `label` (obligatoire) : type: string
 * - `class` (obligatoire) : type: number
 * - `kind` (obligatoire) : type: string; values: asset, liability, equity, income, expense, other
 * - `parentId` (obligatoire) : format: uuid; type: string; nullable
 * - `parentNumber` (obligatoire) : type: string; nullable
 * - `parentLabel` (obligatoire) : type: string; nullable
 * - `isPostable` (obligatoire) : type: boolean
 * - `isActive` (obligatoire) : type: boolean
 * - `origin` (obligatoire) : type: string; values: system, custom
 * - `planCode` (obligatoire) : type: string
 * - `planName` (obligatoire) : type: string
 * - `planCountryCode` (obligatoire) : type: string; nullable
 * - `planStatus` (obligatoire) : type: string; values: draft, validated, retired
 */
export type PlatformLedgerAccountResponse = S['PlatformLedgerAccountResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : type: string; nullable
 */
export type PlatformListAccessGrantsResponseDto = S['PlatformListAccessGrantsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Exercices fiscaux de la page courante, avec contexte organisation.; type: array
 * - `nextCursor` (obligatoire) : Curseur keyset opaque de la page suivante, ou null.; type: string; nullable
 */
export type PlatformListFiscalYearsResponseDto = S['PlatformListFiscalYearsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Identifiants de la page courante, avec contexte organisation.; type: array
 * - `nextCursor` (obligatoire) : Curseur keyset opaque de la page suivante, ou null.; type: string; nullable
 */
export type PlatformListIdentifiersResponseDto = S['PlatformListIdentifiersResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Invitations de la page courante, sans hash de jeton.; type: array
 * - `nextCursor` (obligatoire) : Curseur keyset opaque de la page suivante, ou null.; type: string; nullable
 */
export type PlatformListInvitationsResponseDto = S['PlatformListInvitationsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Memberships de la page courante, avec contexte organisation.; type: array
 * - `nextCursor` (obligatoire) : Curseur keyset opaque de la page suivante, ou null.; type: string; nullable
 */
export type PlatformListMembershipsResponseDto = S['PlatformListMembershipsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Organisations actives correspondantes à la recherche.; type: array
 * - `nextCursor` (obligatoire) : Curseur keyset de la page suivante, ou null.; type: string; nullable
 */
export type PlatformListOrganizationOptionsResponseDto =
  S['PlatformListOrganizationOptionsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : type: array
 * - `nextCursor` (obligatoire) : type: string; nullable
 */
export type PlatformListOrganizationsResponseDto = S['PlatformListOrganizationsResponseDto'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Vérifications de la page courante, avec contexte organisation.; type: array
 * - `nextCursor` (obligatoire) : Curseur keyset opaque de la page suivante, ou null.; type: string; nullable
 */
export type PlatformListVerificationsResponseDto = S['PlatformListVerificationsResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID du membership.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation.; format: uuid; type: string
 * - `userId` (obligatoire) : UUID de l'utilisateur membre.; format: uuid; type: string
 * - `status` (obligatoire) : Statut du membership.; type: string; values: active, suspended, revoked
 * - `joinedAt` (obligatoire) : Date d'adhésion (UTC).; format: date-time; type: string
 * - `revokedAt` (facultative) : Date de révocation (non null ssi `status = revoked`).; format: date-time; type: string; nullable
 * - `revokedBy` (facultative) : UUID de l'admin ayant révoqué (non null ssi `status = revoked`).; format: uuid; type: string; nullable
 * - `createdAt` (obligatoire) : Date et heure de création de la ligne (UTC).; format: date-time; type: string
 * - `organizationName` (obligatoire) : Nom légal ou commercial de l'organisation propriétaire.; type: string
 * - `organizationSecondaryName` (facultative) : Autre nom connu de l'organisation, lorsqu'il diffère du nom affiché.; type: string; nullable
 * - `organizationLogoUrl` (facultative) : URL du logo de l'organisation.; type: string; nullable
 * - `organizationRoles` (obligatoire) : Rôles actuellement effectifs pour ce membre dans l'organisation.; type: array
 * - `userFullName` (facultative) : Nom complet du membre, résolu côté serveur.; type: string; nullable
 * - `userAvatarUrl` (facultative) : Avatar du membre, résolu côté serveur.; type: string; nullable
 * - `userEmail` (facultative) : Adresse e-mail du membre, résolue côté serveur.; type: string; nullable
 * - `revokerFullName` (facultative) : Nom complet de l’utilisateur ayant révoqué le membership.; type: string; nullable
 * - `revokerAvatarUrl` (facultative) : Avatar de l’utilisateur ayant révoqué le membership.; type: string; nullable
 */
export type PlatformMembershipResponse = S['PlatformMembershipResponse'];
/**
 * Propriétés :
 * - `roleCode` (obligatoire) : Code du rôle attribué.; type: string
 * - `roleLabel` (obligatoire) : Libellé du rôle attribué.; type: string
 */
export type PlatformMembershipRoleResponse = S['PlatformMembershipRoleResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `organizationId` (obligatoire) : Organisation propriétaire de l’obligation.; format: uuid; type: string
 * - `obligationCode` (obligatoire) : type: string
 * - `obligationLabel` (obligatoire) : type: string
 * - `frequency` (obligatoire) : type: string; values: monthly, quarterly, annual, one_off
 * - `periodStart` (obligatoire) : format: date; type: string
 * - `periodEnd` (obligatoire) : format: date; type: string
 * - `dueDate` (obligatoire) : format: date; type: string
 * - `status` (obligatoire) : type: string; values: open, completed, waived
 * - `declarationCaseId` (facultative) : format: uuid; type: object; nullable
 * - `declarationReference` (facultative) : type: object; nullable
 * - `declarationStatus` (facultative) : type: object; nullable
 * - `daysUntilDue` (obligatoire) : type: number
 * - `isOverdue` (obligatoire) : type: boolean
 */
export type PlatformOrganizationObligationResponse = S['PlatformOrganizationObligationResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l’organisation.; format: uuid; type: string
 * - `legalName` (obligatoire) : Dénomination légale de l’organisation.; type: string
 * - `tradeName` (facultative) : Enseigne de l’organisation, si elle est renseignée.; type: object; nullable
 */
export type PlatformOrganizationOptionResponseDto = S['PlatformOrganizationOptionResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de l'organisation (clé primaire).; format: uuid; type: string
 * - `kind` (obligatoire) : Nature juridique : personne physique (`individual`) ou personne morale (`legal_entity`). **Immuable après création.**; type: string; values: individual, legal_entity
 * - `legalName` (obligatoire) : Dénomination légale. Pour `kind=individual`, c'est le nom de la personne (donnée personnelle). 2 à 250 caractères.; type: string
 * - `tradeName` (facultative) : Nom commercial (enseigne). Optionnel — `null` si non renseigné. 1 à 250 caractères.; type: string; nullable
 * - `sector` (facultative) : Secteurs d'activité sélectionnés.; type: string; nullable
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2. **Immuable après création.** Détermine la devise par défaut et les obligations fiscales.; type: string
 * - `region` (facultative) : Région administrative (texte libre ≤ 120 chars).; type: string; nullable
 * - `city` (facultative) : Ville (donnée personnelle si `kind=individual`). ≤ 120 chars.; type: string; nullable
 * - `address` (facultative) : Adresse postale complète. ≤ 500 chars. Donnée personnelle.; type: string; nullable
 * - `baseCurrency` (obligatoire) : Devise de référence (code ISO 4217). **Immuable après création.** Au lancement, seule `XAF` est autorisée (D-019).; type: string
 * - `verificationStatus` (obligatoire) : Statut de vérification du profil fiscal. Les transitions sont contrôlées par `state_transitions` (trigger DB).; type: string; values: to_complete, in_verification, verified, to_correct, suspended
 * - `verifiedAt` (facultative) : Date de la dernière vérification réussie. `null` si jamais vérifié.; format: date-time; type: string; nullable
 * - `requireDeclarationReview` (obligatoire) : Si `true`, toute déclaration exige l'approbation d'une personne différente du préparateur (principe des quatre yeux).; type: boolean
 * - `createdBy` (obligatoire) : UUID de l'utilisateur ayant créé l'organisation. Jamais exposé en écriture.; format: uuid; type: string
 * - `createdAt` (obligatoire) : Date et heure de création (UTC).; format: date-time; type: string
 * - `updatedAt` (obligatoire) : Date et heure de la dernière modification (UTC).; format: date-time; type: string
 * - `closedAt` (facultative) : Date de fermeture logique de l'organisation. `null` si active.; format: date-time; type: string; nullable
 * - `closedBy` (facultative) : UUID de l’utilisateur ayant fermé l’organisation.; format: uuid; type: string; nullable
 * - `closedReason` (facultative) : Motif de la fermeture (3–500 chars). `null` si active.; type: string; nullable
 * - `taxAuthorityId` (facultative) : UUID de l'administration fiscale compétente (DGI, etc.).; format: uuid; type: string; nullable
 * - `taxCentreId` (facultative) : UUID du centre de rattachement fiscal (CDI, CGE, etc.). Ne peut être renseigné que si `taxAuthorityId` l'est aussi.; format: uuid; type: string; nullable
 * - `authorities` (obligatoire) : Rattachements administratifs de l’organisation. Une liste non vide doit contenir exactement une administration principale.; type: array
 * - `fiscalYearStartMonth` (obligatoire) : Mois de début de l'exercice fiscal (1 = janvier, 12 = décembre).; type: number
 * - `accountPlanId` (facultative) : UUID du plan comptable de l'organisation. `null` tant qu'aucun plan validé n'a été assigné.; format: uuid; type: string; nullable
 * - `rowVersion` (obligatoire) : Version de la ligne, incrémentée à chaque modification (trigger DB). Utilisable côté frontend pour détecter une édition concurrente.; type: number
 * - `slug` (facultative) : Slug URL-safe unique (marketplace + sous-domaines). Requis si `isMarketplacePublic = true`.; type: string; nullable
 * - `logoUrl` (facultative) : URL publique Supabase Storage du logo. Affiché dans la marketplace et les pages de connexion personnalisées.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : URL publique Supabase Storage de l'image de couverture (bannière marketplace + page de connexion).; format: uri; type: string; nullable
 * - `websiteUrl` (facultative) : URL HTTPS du site officiel de l'organisation.; format: uri; type: string; nullable
 * - `contactEmail` (facultative) : Email de contact public de l'organisation (commercial, pas personnel au sens RGPD sauf si `kind=individual`).; format: email; type: string; nullable
 * - `contactPhone` (facultative) : Téléphone de contact public (E.164).; type: string; nullable
 * - `shortDescription` (facultative) : Accroche marketing (max 200 caractères).; type: string; nullable
 * - `longDescription` (facultative) : Description longue (markdown) affichée sur la page marketplace.; type: string; nullable
 * - `loginHeroText` (facultative) : Texte d'accroche affiché sur les pages de connexion personnalisées.; type: string; nullable
 * - `loginBackgroundUrl` (facultative) : URL publique Supabase Storage de l'image de fond des pages de connexion/inscription.; format: uri; type: string; nullable
 * - `theme` (obligatoire) : Thème JSONB des pages de connexion : couleurs, police, radius. Objet vide `{}` = branding neutre.
 * - `isMarketplacePublic` (obligatoire) : Vrai si l'organisation est visible dans la marketplace publique.; type: boolean
 * - `isFeatured` (obligatoire) : Vrai si l'organisation est mise en avant dans la marketplace.; type: boolean
 * - `sortOrder` (obligatoire) : Ordre d'affichage dans la marketplace (petites valeurs d'abord).; type: number
 * - `marketplacePublishedAt` (facultative) : Date de première publication dans la marketplace. Maintenue automatiquement par le trigger `organizations_marketplace_publish_guard`.; format: date-time; type: string; nullable
 * - `createdByName` (obligatoire) : type: string; nullable
 * - `createdByAvatarUrl` (obligatoire) : format: uri; type: string; nullable
 * - `closedByName` (obligatoire) : type: string; nullable
 * - `closedByAvatarUrl` (obligatoire) : format: uri; type: string; nullable
 * - `taxAuthorityName` (obligatoire) : type: string; nullable
 * - `taxAuthorityCode` (obligatoire) : type: string; nullable
 * - `taxAuthorityLogoUrl` (obligatoire) : format: uri; type: string; nullable
 * - `taxAuthorityWebsiteUrl` (obligatoire) : format: uri; type: string; nullable
 * - `taxCentreName` (obligatoire) : type: string; nullable
 * - `taxCentreCode` (obligatoire) : type: string; nullable
 * - `accountPlanName` (obligatoire) : type: string; nullable
 * - `accountPlanCode` (obligatoire) : type: string; nullable
 * - `accountPlanVersion` (obligatoire) : type: string; nullable
 */
export type PlatformOrganizationResponseDto = S['PlatformOrganizationResponseDto'];
/**
 * Propriétés :
 * - `roleCode` (obligatoire) : Code métier du rôle attribué.; type: string
 * - `roleLabel` (obligatoire) : Libellé du rôle dans le catalogue.; type: string
 * - `organizationId` (obligatoire) : UUID de l’organisation concernée.; format: uuid; type: string
 * - `organizationName` (obligatoire) : Nom d’affichage de l’organisation.; type: string
 */
export type PlatformOrganizationRoleResponse = S['PlatformOrganizationRoleResponse'];
/**
 * Propriétés :
 * - `countryCode` (obligatoire) : Pays actif de la session; null désigne tous les pays.; type: string; nullable
 * - `assignedCountryCode` (obligatoire) : Pays fixe de l’affectation du validateur; null signifie supranational.; type: string; nullable
 * - `roleCode` (obligatoire) : Code du rôle plateforme actif associé à cette portée fiscale.; type: string
 * - `canSelectCountry` (obligatoire) : Indique si l’utilisateur peut modifier le périmètre de cette session.; type: boolean
 */
export type PlatformTaxScopeResponseDto = S['PlatformTaxScopeResponseDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `fullName` (obligatoire) : type: string
 * - `email` (obligatoire) : Adresse e-mail de l’utilisateur. `null` si le compte a été créé uniquement avec un numéro de téléphone.; format: email; type: string; nullable
 * - `avatarUrl` (obligatoire) : URL de l’avatar de l’utilisateur. `null` si aucun avatar n’a été défini.; format: uri; type: string; nullable
 * - `emailVerifiedAt` (obligatoire) : Date et heure de vérification de l’adresse e-mail (UTC). `null` si aucune adresse e-mail n’a été vérifiée.; format: date-time; type: string; nullable
 * - `phoneE164` (obligatoire) : Numéro de téléphone de l’utilisateur au format E.164. `null` si le compte a été créé uniquement avec une adresse e-mail.; type: string; nullable
 * - `phoneVerifiedAt` (obligatoire) : Date et heure de vérification du numéro de téléphone (UTC). `null` si aucun numéro n’a été vérifié.; format: date-time; type: string; nullable
 * - `status` (obligatoire) : type: string; values: pending_verification, active, locked, disabled, anonymized
 * - `locale` (obligatoire) : type: string
 * - `lastLoginAt` (obligatoire) : Date et heure de la dernière connexion réussie (UTC). `null` si l’utilisateur ne s’est jamais connecté.; format: date-time; type: string; nullable
 * - `createdAt` (obligatoire) : format: date-time; type: string
 * - `updatedAt` (obligatoire) : format: date-time; type: string
 * - `anonymizedAt` (obligatoire) : Date et heure de l’anonymisation RGPD (UTC). `null` tant que le compte n’a pas été anonymisé.; format: date-time; type: string; nullable
 * - `platformRoles` (obligatoire) : Codes des rôles globaux actuellement attribués au compte.; type: array
 * - `organizationRoles` (obligatoire) : Rôles actuellement accordés par les grants effectifs des organisations auxquelles le compte appartient.; type: array
 */
export type PlatformUserDetailResponse = S['PlatformUserDetailResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `fullName` (obligatoire) : type: string
 * - `email` (obligatoire) : Adresse e-mail de l’utilisateur. `null` si le compte a été créé uniquement avec un numéro de téléphone.; format: email; type: string; nullable
 * - `avatarUrl` (obligatoire) : URL de l’avatar de l’utilisateur. `null` si aucun avatar n’a été défini.; format: uri; type: string; nullable
 * - `emailVerifiedAt` (obligatoire) : Date et heure de vérification de l’adresse e-mail (UTC). `null` si aucune adresse e-mail n’a été vérifiée.; format: date-time; type: string; nullable
 * - `phoneE164` (obligatoire) : Numéro de téléphone de l’utilisateur au format E.164. `null` si le compte a été créé uniquement avec une adresse e-mail.; type: string; nullable
 * - `phoneVerifiedAt` (obligatoire) : Date et heure de vérification du numéro de téléphone (UTC). `null` si aucun numéro n’a été vérifié.; format: date-time; type: string; nullable
 * - `status` (obligatoire) : type: string; values: pending_verification, active, locked, disabled, anonymized
 * - `locale` (obligatoire) : type: string
 * - `lastLoginAt` (obligatoire) : Date et heure de la dernière connexion réussie (UTC). `null` si l’utilisateur ne s’est jamais connecté.; format: date-time; type: string; nullable
 * - `createdAt` (obligatoire) : format: date-time; type: string
 * - `updatedAt` (obligatoire) : format: date-time; type: string
 * - `anonymizedAt` (obligatoire) : Date et heure de l’anonymisation RGPD (UTC). `null` tant que le compte n’a pas été anonymisé.; format: date-time; type: string; nullable
 * - `platformRoles` (obligatoire) : Codes des rôles globaux actuellement attribués au compte.; type: array
 * - `organizationRoles` (obligatoire) : Rôles actuellement accordés par les grants effectifs des organisations auxquelles le compte appartient.; type: array
 */
export type PlatformUserListItemResponse = S['PlatformUserListItemResponse'];
/**
 * Propriétés :
 * - `items` (obligatoire) : Attributions de rôle effectives et permissions associées.; type: array
 */
export type PlatformUserPermissionsResponse = S['PlatformUserPermissionsResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : UUID de la ligne de vérification.; format: uuid; type: string
 * - `organizationId` (obligatoire) : UUID de l'organisation concernée.; format: uuid; type: string
 * - `checkType` (obligatoire) : Type de contrôle effectué.; type: string; values: niu, identity, activity
 * - `result` (obligatoire) : Résultat du contrôle.; type: string; values: pending, verified, failed, unavailable
 * - `source` (obligatoire) : Origine du contrôle. `integration` = appel API, `manual_review` = revue humaine (checkedBy non null dans ce cas).; type: string; values: manual_review, integration
 * - `externalReference` (facultative) : Référence externe attribuée par l'administration ou le fournisseur (numéro de dossier, ID d'accusé).; type: string; nullable
 * - `checkedBy` (facultative) : UUID de l'admin ayant effectué le contrôle (null pour `integration`). Posé automatiquement par le use-case à partir de `ctx.userId`.; format: uuid; type: string; nullable
 * - `checkedAt` (obligatoire) : Date et heure du contrôle (UTC).; format: date-time; type: string
 * - `details` (obligatoire) : Détails structurés (JSONB) — champs utiles au support uniquement (`provider`, `httpStatus`, `errorCode`).; type: object
 * - `organizationName` (obligatoire) : Nom légal ou commercial de l'organisation propriétaire, selon disponibilité.; type: string
 */
export type PlatformVerificationResponse = S['PlatformVerificationResponse'];
/**
 * Propriétés :
 * - `ruleId` (obligatoire) : Identifiant de la règle brouillon.; format: uuid; type: string
 * - `inputs` (obligatoire) : Entrées décimales de formule; country_code accepte un code ISO alpha-2.; type: object
 */
export type PreviewRuleTestCaseRequest = S['PreviewRuleTestCaseRequest'];
/**
 * Propriétés :
 * - `ruleId` (obligatoire) : Règle canonique évaluée.; format: uuid; type: string
 * - `ruleVersion` (obligatoire) : Version du jeu de règles en brouillon.; type: number
 * - `expected` (obligatoire) : Montants et métriques attendus calculés par tax-engine. Clés prises en charge : tax_amount, total_amount, amount, total_ttc, employee_amount, employer_amount, acompte, minimum_amount, rate, effective_rate, at_rate_used, pf_rate_used, note.; type: object
 * - `explanation` (obligatoire) : Étapes émises par le moteur; chaque objet contient step, operation, description, formula, calculation et value.; type: array
 */
export type PreviewRuleTestCaseResponse = S['PreviewRuleTestCaseResponse'];
/**
 * Propriétés :
 * - `type` (obligatoire) : URI stable identifiant le type d’erreur.; type: string
 * - `title` (obligatoire) : Titre de l’erreur, traduit selon Accept-Language.; type: string
 * - `status` (obligatoire) : Code HTTP.; type: number
 * - `detail` (facultative) : Détail de l’erreur, traduit selon Accept-Language.; type: string
 * - `instance` (facultative) : URL de la requête concernée.; type: string
 * - `code` (facultative) : Code métier stable, non traduit.; type: string
 * - `correlationId` (facultative) : Identifiant de corrélation de la requête.; type: string
 * - `errors` (facultative) : Détails de validation Zod, un élément par erreur de champ.; type: array
 */
export type ProblemDetailsResponse = S['ProblemDetailsResponse'];
/**
 * Propriétés :
 * - `path` (obligatoire) : Chemin du champ invalide, en notation pointée.; type: string
 * - `code` (obligatoire) : Code de validation stable.; type: string
 * - `message` (obligatoire) : Message de validation traduit dans la langue demandée.; type: string
 */
export type ProblemFieldErrorResponse = S['ProblemFieldErrorResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant UUID du fournisseur.; format: uuid; type: string
 * - `code` (obligatoire) : Code stable utilisé par les intégrations.; type: string
 * - `name` (obligatoire) : Nom lisible du fournisseur.; type: string
 * - `kind` (obligatoire) : Famille fonctionnelle du fournisseur.; type: string; values: tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd, reference
 * - `countryCodes` (obligatoire) : Codes pays ISO 3166-1 alpha-2 pris en charge.; type: array
 * - `apiAvailability` (obligatoire) : Niveau de disponibilité API établi par les éléments de preuve.; type: string; values: public_documented, access_on_request, vendor_advertised, reported_unconfirmed, portal_only, unknown
 * - `docsUrl` (obligatoire) : URL HTTPS de documentation; null si non renseignée.; format: uri; type: string; nullable
 * - `portalUrl` (obligatoire) : URL HTTPS du portail fournisseur; null si non renseignée.; format: uri; type: string; nullable
 * - `evidenceNote` (obligatoire) : Justification éditoriale de l’état de disponibilité API.; type: string
 * - `evidenceUrls` (obligatoire) : URLs HTTPS des sources de vérification.; type: array
 * - `verifiedOn` (obligatoire) : Date de vérification au format ISO 8601.; format: date; type: string
 * - `shortSummary` (obligatoire) : Résumé court du catalogue; null si non renseigné.; type: string; nullable
 * - `description` (obligatoire) : Description éditoriale du fournisseur; null si non renseignée.; type: string; nullable
 * - `logoUrl` (obligatoire) : URL HTTPS du logo; null si non renseignée.; format: uri; type: string; nullable
 * - `coverUrl` (obligatoire) : URL HTTPS de couverture; null si non renseignée.; format: uri; type: string; nullable
 * - `contactEmail` (obligatoire) : Adresse électronique de contact; null si non renseignée.; format: email; type: string; nullable
 * - `contactUrl` (obligatoire) : URL HTTPS de contact; null si non renseignée.; format: uri; type: string; nullable
 * - `isPublic` (obligatoire) : Indique si le fournisseur est visible dans le catalogue public.; type: boolean
 * - `isFeatured` (obligatoire) : Indique si le fournisseur est mis en avant.; type: boolean
 * - `sortOrder` (obligatoire) : Ordre de tri croissant du fournisseur.; type: number
 * - `createdAt` (obligatoire) : Horodatage UTC de création au format ISO 8601.; format: date-time; type: string
 */
export type ProviderResponse = S['ProviderResponse'];
/**
 * Propriétés :
 * - `ruleSet` (obligatoire)
 * - `validation` (obligatoire)
 */
export type PublishRuleSetResultDto = S['PublishRuleSetResultDto'];
/**
 * Schéma OpenAPI ReferenceAssetResponseDto.
 */
export type ReferenceAssetResponseDto = S['ReferenceAssetResponseDto'];
/**
 * Propriétés :
 * - `session` (obligatoire) : Métadonnées de session après rotation — `expiresAt` prolongé, `lastSeenAt` mis à jour. **Le token n’est PAS dans le body** (Set-Cookie uniquement).
 */
export type RefreshSessionResponse = S['RefreshSessionResponse'];
/**
 * Propriétés :
 * - `channel` (obligatoire) : Canal de contact à modifier. `email` → `newEmail` requis. `phone` → `newPhoneE164` requis.; type: string; values: email, phone
 * - `newEmail` (facultative) : Nouvelle adresse email (requis si `channel=email`). Normalisée en minuscules. Rejet 409 `auth.email_taken` si déjà utilisée par un autre compte.; format: email; type: string
 * - `newPhoneE164` (facultative) : Nouveau numéro de téléphone E.164 (requis si `channel=phone`). Rejet 409 `auth.phone_taken` si déjà utilisé.; type: string
 * - `currentPassword` (facultative) : Mot de passe actuel (argon2id). **Requis si le compte a un password** (mode CHANGE). **Ignoré** si le compte est OAuth-only (pas de password à vérifier). Le use-case rejette 400 `auth.password_required` si le password est requis mais absent, et 400 `auth.password_unexpected` s’il est fourni sur un compte sans password.; type: string
 */
export type RequestContactChangeRequest = S['RequestContactChangeRequest'];
/**
 * Propriétés :
 * - `ok` (obligatoire) : type: boolean; values: true
 * - `channel` (obligatoire) : Canal effectivement traité (copie du body).; type: string; values: email, phone
 * - `expiresAt` (obligatoire) : Date d’expiration du challenge (ISO 8601). TTL 15 min (`AUTH_CONTACT_CHANGE_TTL_SECONDS`). Au-delà, l’utilisateur doit refaire une demande.; format: date-time; type: string
 * - `resendAvailableAt` (obligatoire) : Date à partir de laquelle un nouveau renvoi est autorisé (cooldown 60 s, `AUTH_CONTACT_CHANGE_RESEND_COOLDOWN_SECONDS`). Le frontend pilote un countdown sur le bouton « Renvoyer ».; format: date-time; type: string
 */
export type RequestContactChangeResponse = S['RequestContactChangeResponse'];
/**
 * Propriétés :
 * - `reversalDate` (obligatoire) : Date ISO de l’extourne; doit être couverte par une période ouverte.; format: date; type: string
 * - `reason` (obligatoire) : type: string
 */
export type ReverseJournalEntryRequest = S['ReverseJournalEntryRequest'];
/**
 * Propriétés :
 * - `code` (obligatoire) : type: string; values: progressive_standard, progressive_with_fixed, social_contribution, corporate_tax, vat_standard, percentage_with_regime, simple_percentage
 * - `config` (obligatoire) : type: object
 * - `standardRate` (obligatoire) : Taux normal du calculateur; utilisé comme repli lorsque la condition de taux réduit ne correspond pas.; type: string; nullable
 * - `minimumAmount` (facultative) : type: string; nullable
 * - `minimumRate` (facultative) : type: string; nullable
 * - `minimumBase` (facultative) : type: string; nullable
 * - `atRate` (facultative) : type: string; nullable
 * - `reducedRate` (facultative) : type: string; nullable
 * - `reducedRateCondition` (facultative) : type: object; nullable
 * - `exemptionRules` (facultative) : type: object; nullable
 */
export type RuleCalculatorResponse = S['RuleCalculatorResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant unique de la règle.; format: uuid; type: string
 * - `ruleSetId` (obligatoire) : Jeu de règles contenant cette règle.; format: uuid; type: string
 * - `obligationTypeId` (obligatoire) : Type d’obligation ciblé.; format: uuid; type: string
 * - `obligationCode` (obligatoire) : Code stable du type d’obligation.; type: string
 * - `obligationLabel` (obligatoire) : Libellé du type d’obligation.; type: string
 * - `applicability` (obligatoire) : Critères déclaratifs reconnus. Une réponse peut aussi conserver des champs historiques présents en base.; type: object
 * - `formula` (obligatoire) : Expression de calcul interprétée par tax-engine; aucun code arbitraire.; type: object
 * - `calculator` (facultative) : Calculateur associé et ses exceptions de taux, seuil ou exonération.; type: object; nullable
 * - `dueDateRule` (obligatoire) : Expression structurée déterminant la date d’échéance.; type: object
 * - `createdAt` (obligatoire) : Date de création UTC.; format: date-time; type: string
 */
export type RuleResponse = S['RuleResponse'];
/**
 * Propriétés :
 * - `id` (obligatoire) : format: uuid; type: string
 * - `code` (obligatoire) : Code stable du catalogue versionné.; type: string
 * - `version` (obligatoire) : type: number
 * - `name` (obligatoire) : type: string
 * - `status` (obligatoire) : type: string; values: draft, in_validation, validated, retired
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2 du jeu.; type: string
 * - `isDemonstration` (obligatoire) : Vrai pour un jeu de démonstration non publiable.; type: boolean
 * - `authorityId` (facultative) : format: uuid; type: string; nullable
 * - `sourceReference` (facultative) : type: string; nullable
 * - `sourceUrl` (facultative) : format: uri; type: string; nullable
 * - `publishedOn` (facultative) : format: date; type: string; nullable
 * - `validDuring` (facultative) : Période de validité semi-ouverte [from, to).; type: object; nullable
 * - `createdBy` (obligatoire) : Utilisateur ayant créé le brouillon.; format: uuid; type: string
 * - `createdByName` (obligatoire) : Nom d’affichage du créateur, sans données de profil supplémentaires.; type: string; nullable
 * - `createdAt` (obligatoire) : format: date-time; type: string
 * - `validatedBy` (facultative) : format: uuid; type: string; nullable
 * - `validatedAt` (facultative) : format: date-time; type: string; nullable
 * - `retiredAt` (facultative) : format: date-time; type: string; nullable
 */
export type RuleSetResponse = S['RuleSetResponse'];
/**
 * Propriétés :
 * - `ruleId` (obligatoire) : format: uuid; type: string
 * - `testCaseId` (obligatoire) : format: uuid; type: string
 * - `name` (obligatoire) : type: string
 * - `passed` (obligatoire) : type: boolean
 * - `expectedAmount` (facultative) : type: string; nullable
 * - `actualAmount` (facultative) : type: string; nullable
 * - `isErrorTest` (obligatoire) : type: boolean
 * - `expectedError` (facultative) : type: string; nullable
 * - `actualError` (facultative) : type: string; nullable
 */
export type RuleSetTestResultDto = S['RuleSetTestResultDto'];
/**
 * Propriétés :
 * - `total` (obligatoire) : type: number
 * - `passed` (obligatoire) : type: number
 * - `failed` (obligatoire) : type: number
 * - `results` (obligatoire) : type: array
 */
export type RuleSetValidationSummaryDto = S['RuleSetValidationSummaryDto'];
/**
 * Propriétés :
 * - `id` (obligatoire) : Identifiant unique du scénario.; format: uuid; type: string
 * - `ruleId` (obligatoire) : Règle testée.; format: uuid; type: string
 * - `ruleSetId` (obligatoire) : Jeu de règles propriétaire.; format: uuid; type: string
 * - `name` (obligatoire) : Nom unique parmi les scénarios de la règle.; type: string
 * - `inputs` (obligatoire) : Entrées métier fournies au moteur de test.; type: object
 * - `expected` (obligatoire) : Résultats et invariants attendus du moteur.; type: object
 * - `isErrorTest` (obligatoire) : Indique que le scénario doit produire le code d’erreur attendu.; type: boolean
 * - `createdAt` (obligatoire) : Date de création UTC.; format: date-time; type: string
 */
export type RuleTestCaseResponse = S['RuleTestCaseResponse'];
/**
 * Propriétés :
 * - `testCaseId` (obligatoire) : Scénario exécuté.; format: uuid; type: string
 * - `ruleId` (obligatoire) : Règle évaluée.; format: uuid; type: string
 * - `ruleSetId` (obligatoire) : Jeu contenant la règle.; format: uuid; type: string
 * - `ruleVersion` (obligatoire) : Version de formule envoyée au moteur.; type: number
 * - `name` (obligatoire) : Nom du scénario exécuté.; type: string
 * - `isErrorTest` (obligatoire) : Indique qu’un code d’erreur est attendu.; type: boolean
 * - `passed` (obligatoire) : Vrai si les montants calculé et attendu sont égaux après arrondi monétaire.; type: boolean
 * - `expectedAmount` (facultative) : Montant attendu; absent pour un scénario d’erreur.; type: string; nullable
 * - `actualAmount` (facultative) : Montant calculé; absent si le moteur a levé une erreur.; type: string; nullable
 * - `expectedError` (facultative) : Code d’erreur attendu pour un scénario négatif.; type: string; nullable
 * - `actualError` (facultative) : Code d’erreur réellement renvoyé par le moteur.; type: string; nullable
 * - `actualOutputs` (obligatoire) : Toutes les sorties déterministes du moteur, dans l’ordre défini par le type de formule.; type: object
 * - `explanation` (obligatoire) : Étapes émises par le moteur; chaque objet contient step, operation, description, formula, calculation et value.; type: array
 */
export type RunRuleTestCaseResponse = S['RunRuleTestCaseResponse'];
/**
 * Propriétés :
 * - `ruleId` (obligatoire) : Identifiant de la règle dont les scénarios sont exécutés.; format: uuid; type: string
 */
export type RunRuleTestCasesRequest = S['RunRuleTestCasesRequest'];
/**
 * Propriétés :
 * - `ruleId` (obligatoire) : format: uuid; type: string
 * - `ruleSetId` (obligatoire) : format: uuid; type: string
 * - `ruleVersion` (obligatoire) : type: number
 * - `total` (obligatoire) : type: number
 * - `passed` (obligatoire) : type: number
 * - `results` (obligatoire) : type: array
 */
export type RunRuleTestCasesResponse = S['RunRuleTestCasesResponse'];
/**
 * Propriétés :
 * - `ledgerAccountId` (obligatoire) : Compte du grand livre à associer; doit appartenir au plan de l’organisation et être actif et imputable.; format: uuid; type: string
 */
export type SetAccountingCategoryAccountRequest = S['SetAccountingCategoryAccountRequest'];
/**
 * Propriétés :
 * - `organizationId` (obligatoire) : UUID de l’organisation à associer à la session courante, ou null pour désassocier toute organisation.; format: uuid; type: string; nullable
 */
export type SetCurrentOrganizationRequest = S['SetCurrentOrganizationRequest'];
/**
 * Propriétés :
 * - `countryCode` (obligatoire) : Code pays ISO 3166-1 alpha-2, ou null pour rétablir le périmètre global.; type: string; nullable
 */
export type SetPlatformTaxScopeRequest = S['SetPlatformTaxScopeRequest'];
/**
 * Propriétés :
 * - `isRequiredOverride` (facultative) : Override du caractère obligatoire. `null` ou absent hérite de la définition.; type: boolean; nullable
 * - `sortOrder` (facultative) : Ordre d'affichage propre à ce type.; type: number
 */
export type SetProductTypeAttributeLinkRequest = S['SetProductTypeAttributeLinkRequest'];
/**
 * Propriétés :
 * - `paymentMethod` (obligatoire) : Canal de paiement accepté; les autres fournisseurs restent désactivés.; type: string; values: mobile_money
 * - `payerEmail` (facultative) : Courriel de reçu transmis uniquement au prestataire; à défaut, le courriel de la session est utilisé.; format: email; type: string
 * - `payerPhone` (facultative) : Téléphone E.164 mobile du payeur, non persisté par GUC.; type: string
 */
export type StartSubscriptionCheckoutDto = S['StartSubscriptionCheckoutDto'];
/**
 * Propriétés :
 * - `subscription` (obligatoire) : Projection tenant de la souscription après préparation du paiement.
 * - `chargeId` (obligatoire) : Identifiant de charge interne, sans identifiant de coffre.; format: uuid; type: string; nullable
 * - `checkoutUrl` (obligatoire) : URL HTTPS du paiement hébergé par le prestataire; null pour un plan sans frais.; format: uri; type: string; nullable
 */
export type SubscriptionCheckoutResponse = S['SubscriptionCheckoutResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code stable utilisé par les règles fiscales.; type: string
 * - `name` (obligatoire) : Nom du calculateur dans le catalogue de référence.; type: string
 * - `description` (facultative) : Description technique du comportement pris en charge.; type: string; nullable
 * - `kind` (obligatoire) : type: string; values: progressive, percentage, composite, threshold, special
 * - `config` (obligatoire) : Configuration statique fournie au moteur fiscal.; type: object
 * - `rulesCount` (obligatoire) : Nombre de règles qui utilisent ce calculateur.; type: number
 * - `createdAt` (obligatoire) : Date d’ajout au catalogue.; format: date-time; type: string
 */
export type TaxCalculatorCatalogResponse = S['TaxCalculatorCatalogResponse'];
/**
 * Propriétés :
 * - `accountId` (obligatoire) : Identifiant du compte.; format: uuid; type: string
 * - `number` (obligatoire) : Numéro du compte comptable.; type: string
 * - `label` (obligatoire) : Libellé du compte.; type: string
 * - `debit` (obligatoire) : Somme des débits, en devise de base.; type: string
 * - `credit` (obligatoire) : Somme des crédits, en devise de base.; type: string
 * - `balance` (obligatoire) : Solde net : débit moins crédit.; type: string
 */
export type TrialBalanceAccountResponse = S['TrialBalanceAccountResponse'];
/**
 * Propriétés :
 * - `organizationId` (obligatoire) : Organisation calculée.; format: uuid; type: string
 * - `planId` (obligatoire) : Plan comptable appliqué.; format: uuid; type: string
 * - `currency` (obligatoire) : Devise de base.; type: string
 * - `from` (obligatoire) : Début inclusif appliqué, ou null.; format: date; type: object; nullable
 * - `to` (obligatoire) : Fin inclusive appliquée, ou null.; format: date; type: object; nullable
 * - `accounts` (obligatoire) : Soldes et mouvements par compte du plan.; type: array
 * - `totals` (obligatoire)
 */
export type TrialBalanceResponseDto = S['TrialBalanceResponseDto'];
/**
 * Propriétés :
 * - `debit` (obligatoire) : Total des débits.; type: string
 * - `credit` (obligatoire) : Total des crédits.; type: string
 * - `balance` (obligatoire) : Écart débit moins crédit; normalement égal à 0.00.; type: string
 */
export type TrialBalanceTotalsResponse = S['TrialBalanceTotalsResponse'];
/**
 * Propriétés :
 * - `name` (facultative) : Nom lisible; seules les valeurs non vides sont acceptées.; type: string
 * - `countryCode` (facultative) : Pays ISO-3166 alpha-2, ou null pour effacer le pays.; type: string; nullable
 * - `sourceReference` (facultative) : Référence de source, ou null pour effacer la valeur.; type: string; nullable
 * - `sourceUrl` (facultative) : URL HTTPS officielle, ou null pour effacer la valeur.; format: uri; type: string; nullable
 */
export type UpdateAccountPlanRequest = S['UpdateAccountPlanRequest'];
/**
 * Propriétés :
 * - `mode` (facultative) : Nouveau mode d’exploitation; `live` exige une connexion production confirmée.; type: string; values: live, sandbox, assisted, disabled
 * - `isEnabled` (facultative) : Active ou désactive la capacité.; type: boolean
 * - `timeoutMs` (facultative) : Timeout maximal d’appel, exprimé en millisecondes.; type: number
 * - `maxRetries` (facultative) : Nombre maximal de reprises après un échec transitoire.; type: number
 * - `breakerThreshold` (facultative) : Nombre d’échecs consécutifs avant ouverture du disjoncteur.; type: number
 * - `breakerCooldownSeconds` (facultative) : Délai avant la prochaine sonde après ouverture du disjoncteur, en secondes.; type: number
 */
export type UpdateCapabilityRequest = S['UpdateCapabilityRequest'];
/**
 * Propriétés :
 * - `sectorLabel` (facultative) : type: string
 * - `riskGroup` (facultative) : type: string; values: A, B, C
 * - `atRate` (facultative) : type: string; values: 0.0175, 0.025, 0.05
 */
export type UpdateCnpsSectorRiskGroupRequest = S['UpdateCnpsSectorRiskGroupRequest'];
/**
 * Propriétés :
 * - `code` (facultative) : Code unique de la connexion, composé de minuscules, chiffres, tirets ou underscores.; type: string
 * - `kind` (facultative) : Domaine d’intégration de la connexion.; type: string; values: tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd, reference
 * - `environment` (facultative) : Environnement cible de la connexion.; type: string; values: sandbox, production
 * - `label` (facultative) : Nom court affiché pour identifier cette configuration.; type: string
 * - `isEnabled` (facultative) : Indique si le moteur peut sélectionner cette connexion; false par défaut.; type: boolean
 * - `isPrimary` (facultative) : Marque la connexion comme principale parmi les connexions actives de cet environnement.; type: boolean
 * - `baseUrl` (facultative) : URL HTTPS de base utilisée par l’adaptateur; les identifiants intégrés sont interdits.; format: uri; type: string; nullable
 * - `secret` (facultative) : Credential en clair à stocker dans Vault; jamais renvoyé par l’API ni inclus dans les journaux.; type: string
 * - `accessConfirmed` (facultative) : Confirme qu’un test d’accès a été réalisé; requis pour activer une connexion production.; type: boolean
 * - `evidenceReference` (facultative) : Référence non secrète vers la preuve d’accès; requise pour une connexion production activée.; type: string; nullable
 * - `countryCode` (facultative) : Code pays ISO 3166-1 alpha-2; null signifie qu’aucun pays n’est associé.; type: string; nullable
 * - `secretExpiresAt` (facultative) : Échéance du secret en date-heure ISO 8601 avec fuseau; null pour supprimer l’échéance.; format: date-time; type: string; nullable
 * - `sortOrder` (facultative) : Ordre numérique de présentation; les valeurs les plus petites apparaissent en premier.; type: number
 */
export type UpdateConnectionRequest = S['UpdateConnectionRequest'];
/**
 * Propriétés :
 * - `planId` (obligatoire) : Nouveau plan actif du même fournisseur; seuls les plans en attente sans charge ouverte sont modifiables.; format: uuid; type: string
 */
export type UpdateIntegrationSubscriptionDto = S['UpdateIntegrationSubscriptionDto'];
/**
 * Propriétés :
 * - `code` (facultative) : type: string
 * - `label` (facultative) : type: string
 * - `kind` (facultative) : type: string; values: sales, purchases, bank, cash, mobile_money, general, opening, closing
 * - `isActive` (facultative) : type: boolean
 */
export type UpdateJournalRequest = S['UpdateJournalRequest'];
/**
 * Propriétés :
 * - `label` (facultative) : type: string
 * - `isPostable` (facultative) : type: boolean
 * - `isActive` (facultative) : type: boolean
 */
export type UpdateLedgerAccountRequest = S['UpdateLedgerAccountRequest'];
/**
 * Propriétés :
 * - `code` (facultative) : Nouveau code stable unique au sein du fournisseur.; type: string
 * - `name` (facultative) : Nouveau nom lisible du plan.; type: string
 * - `description` (facultative) : Nouvelle description; null efface la description actuelle.; type: string; nullable
 * - `priceAmount` (facultative) : Nouveau montant décimal exact, exprimé sous forme de chaîne.; type: string
 * - `priceCurrency` (facultative) : Nouveau code devise ISO 4217 existant dans le référentiel.; type: string
 * - `billingInterval` (facultative) : Nouvelle périodicité de facturation.; type: string; values: one_time, monthly, annual, usage
 * - `trialDays` (facultative) : Nouvelle durée d’essai gratuite en jours.; type: number
 * - `includedCapabilities` (facultative) : Nouvelle liste de codes de capacités inclus.; type: array
 * - `isActive` (facultative) : Active ou désactive ce plan.; type: boolean
 * - `sortOrder` (facultative) : Nouvel ordre d’affichage.; type: number
 */
export type UpdatePlanRequest = S['UpdatePlanRequest'];
/**
 * Propriétés :
 * - `capabilityCode` (facultative) : Code existant du catalogue des types de capacité.; type: string
 * - `priority` (facultative) : Nouvelle priorité, comprise entre 1 et 32 767.; type: number
 * - `capabilityId` (facultative) : UUID de la capacité de remplacement, ou null.; format: uuid; type: string; nullable
 * - `fallbackKind` (facultative) : Type de repli de remplacement, ou null.; type: string; nullable; values: manual, queue
 * - `countryCode` (facultative) : Code ISO du pays; requis pour une portée pays et interdit pour une portée globale.; type: string; nullable
 * - `isEnabled` (facultative) : Nouvel état d’activation de la route.; type: boolean
 */
export type UpdatePlatformIntegrationRouteRequest = S['UpdatePlatformIntegrationRouteRequest'];
/**
 * Propriétés :
 * - `number` (facultative) : type: string
 * - `label` (facultative) : type: string
 * - `kind` (facultative) : type: string; values: asset, liability, equity, income, expense, other
 * - `parentId` (facultative) : format: uuid; type: string; nullable
 * - `isPostable` (facultative) : type: boolean
 * - `isActive` (facultative) : type: boolean
 */
export type UpdatePlatformLedgerAccountRequest = S['UpdatePlatformLedgerAccountRequest'];
/**
 * Propriétés :
 * - `label` (facultative) : Nouveau libellé affiché (1 à 60 caractères).; type: string
 * - `scope` (facultative) : Nouveau scope métier. Son changement retire les associations d’attributs de l’ancien scope.; type: string; values: fashion, footwear, electronics, food, home, beauty, service, digital, other
 * - `iconName` (facultative) : Nom d’icône Lucide facultatif; `null` retire l’icône personnalisée.; type: string; nullable
 * - `sortOrder` (facultative) : Nouvel ordre d’affichage (0 à 32767).; type: number
 * - `isActive` (facultative) : Active ou désactive le type sans supprimer les articles associés.; type: boolean
 */
export type UpdateProductTypeBodyDto = S['UpdateProductTypeBodyDto'];
/**
 * Propriétés :
 * - `code` (facultative) : Nouveau code stable, composé de minuscules, chiffres et underscores.; type: string
 * - `name` (facultative) : Nouveau nom lisible du fournisseur.; type: string
 * - `kind` (facultative) : Nouvelle famille fonctionnelle du fournisseur.; type: string; values: tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd, reference
 * - `countryCodes` (facultative) : Nouvelle liste de codes pays ISO 3166-1 alpha-2.; type: array
 * - `apiAvailability` (facultative) : Nouvel état de disponibilité de l’API.; type: string; values: public_documented, access_on_request, vendor_advertised, reported_unconfirmed, portal_only, unknown
 * - `docsUrl` (facultative) : Nouvelle URL HTTPS de documentation, ou null pour l’effacer.; format: uri; type: string; nullable
 * - `portalUrl` (facultative) : Nouvelle URL HTTPS du portail, ou null pour l’effacer.; format: uri; type: string; nullable
 * - `evidenceNote` (facultative) : Nouvelle justification non vide de l’évaluation API.; type: string
 * - `evidenceUrls` (facultative) : Nouvelles URLs HTTPS des sources de preuve.; type: array
 * - `verifiedOn` (facultative) : Date de vérification au format ISO 8601 `YYYY-MM-DD`.; format: date; type: string
 * - `shortSummary` (facultative) : Résumé court, limité à 140 caractères, ou null pour l’effacer.; type: string; nullable
 * - `description` (facultative) : Description éditoriale détaillée, ou null pour l’effacer.; type: string; nullable
 * - `logoUrl` (facultative) : Nouvelle URL HTTPS du logo, ou null pour l’effacer.; format: uri; type: string; nullable
 * - `coverUrl` (facultative) : Nouvelle URL HTTPS de couverture, ou null pour l’effacer.; format: uri; type: string; nullable
 * - `contactEmail` (facultative) : Nouvelle adresse électronique de contact, ou null pour l’effacer.; format: email; type: string; nullable
 * - `contactUrl` (facultative) : Nouvelle URL HTTPS de contact, ou null pour l’effacer.; format: uri; type: string; nullable
 * - `isPublic` (facultative) : Nouvelle visibilité dans le catalogue public.; type: boolean
 * - `isFeatured` (facultative) : Nouvel état de mise en avant du fournisseur.; type: boolean
 * - `sortOrder` (facultative) : Nouvelle position de tri croissant.; type: number
 */
export type UpdateProviderRequest = S['UpdateProviderRequest'];
/**
 * Propriétés :
 * - `applicability` (facultative) : Critères d’applicabilité explicitement pris en charge par le générateur.; type: object
 * - `formula` (facultative) : Expression de calcul interprétée par tax-engine; aucun code arbitraire.; type: object
 * - `dueDateRule` (facultative) : Expression structurée déterminant la date d’échéance.; type: object
 * - `calculator` (facultative) : type: object; nullable
 */
export type UpdateRuleRequest = S['UpdateRuleRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : type: string
 * - `authorityId` (facultative) : format: uuid; type: string; nullable
 * - `sourceReference` (facultative) : type: string; nullable
 * - `sourceUrl` (facultative) : format: uri; type: string; nullable
 * - `publishedOn` (facultative) : format: date; type: string; nullable
 * - `validDuring` (facultative) : Période de validité semi-ouverte [from, to).; type: object; nullable
 */
export type UpdateRuleSetRequest = S['UpdateRuleSetRequest'];
/**
 * Propriétés :
 * - `name` (facultative) : Nom unique parmi les scénarios de la règle.; type: string
 * - `inputs` (facultative) : Entrées métier fournies au moteur de test.; type: object
 * - `expected` (facultative) : Résultats et invariants attendus du moteur.; type: object
 * - `isErrorTest` (facultative) : Indique que le scénario doit produire le code d’erreur attendu.; type: boolean
 */
export type UpdateRuleTestCaseRequest = S['UpdateRuleTestCaseRequest'];
/**
 * Propriétés :
 * - `assignmentId` (obligatoire) : UUID de l’attribution de rôle.; format: uuid; type: string
 * - `source` (obligatoire) : Origine de l’attribution.; type: string; values: platform, organization
 * - `roleId` (obligatoire) : UUID du rôle attribué.; format: uuid; type: string
 * - `roleCode` (obligatoire) : Code métier du rôle attribué.; type: string
 * - `roleLabel` (obligatoire) : Libellé du rôle attribué.; type: string
 * - `membershipId` (obligatoire) : UUID du membership concerné; `null` pour une attribution plateforme.; format: uuid; type: string; nullable
 * - `organizationId` (obligatoire) : UUID de l’organisation concernée; `null` pour une attribution plateforme.; format: uuid; type: string; nullable
 * - `organizationName` (obligatoire) : Nom de l’organisation concernée; `null` pour une attribution plateforme.; type: string; nullable
 * - `reason` (obligatoire) : Motif d’attribution plateforme; `null` pour un grant d’organisation.; type: string; nullable
 * - `grantedBy` (obligatoire) : UUID de la personne ayant accordé le rôle.; format: uuid; type: string
 * - `grantedByFullName` (obligatoire) : Nom affiché de la personne ayant accordé le rôle.; type: string
 * - `grantedAt` (obligatoire) : Date et heure d’attribution (UTC).; format: date-time; type: string
 * - `periodFrom` (obligatoire) : Début de période du grant, `null` si sans limite.; format: date; type: string; nullable
 * - `periodTo` (obligatoire) : Fin de période du grant, `null` si sans limite.; format: date; type: string; nullable
 * - `validUntil` (obligatoire) : Expiration du grant, `null` si sans limite.; format: date-time; type: string; nullable
 * - `permissions` (obligatoire) : Permissions héritées du rôle, avec leurs descriptions.; type: array
 */
export type UserRolePermissionAssignmentResponse = S['UserRolePermissionAssignmentResponse'];
/**
 * Propriétés :
 * - `code` (obligatoire) : Code stable de la permission.; type: string
 * - `description` (obligatoire) : Description lisible du droit accordé.; type: string
 */
export type UserRolePermissionResponse = S['UserRolePermissionResponse'];

// ═════════════════════════════════════════════════════════════
// 2. ENUMS (extraits des propriétés de schémas)
// ═════════════════════════════════════════════════════════════

/**
 * Type de consentement. Les 2 types (terms_of_use + personal_data_processing) doivent être acceptés à l’inscription.
 */
export type AcceptedConsentItemConsent = 'terms_of_use' | 'personal_data_processing';
/**
 * Nature de l'invitation acceptée.
 */
export type AcceptInvitationResponseDtoKind = 'staff' | 'customer' | 'supplier';
/**
 * Statut du grant (terminal = `revoked`).
 */
export type AccessGrantResponseStatus = 'active' | 'revoked';
/**
 * Nature de l’écriture de trésorerie associée.
 */
export type AccountingCategoryAccountResponseKind = 'income' | 'expense';
/**
 * Nature : `income` (recette) ou `expense` (dépense). **Immuable après création.**
 */
export type AccountingCategoryResponseKind = 'income' | 'expense';
/**
 * Type de compte du grand livre associé, ou null.
 */
export type AccountingCategoryResponseLedgerKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
/**
 * Nature : `income` (recette) ou `expense` (dépense). **Immuable.**
 */
export type AccountingEntryResponseKind = 'income' | 'expense';
/**
 * Mode de paiement connu de l’opération.
 */
export type AccountingEntryResponsePaymentMethod =
  'cash' | 'bank_transfer' | 'mobile_money' | 'other';
/**
 * Statut dans le cycle de vie : `draft`, `validated`, `corrected` ou `cancelled`.
 */
export type AccountingEntryResponseStatus = 'draft' | 'validated' | 'corrected' | 'cancelled';
/**
 * Statut : `open` (mutable via close) ou `closed` (terminal).
 */
export type AccountingPeriodResponseStatus = 'open' | 'closed';
/**
 * Statut de cycle de vie du plan comptable.
 */
export type AccountPlanResponseStatus = 'draft' | 'validated' | 'retired';
/**
 * État courant du rapprochement.
 */
export type AccountTransactionResponseDtoMatchStatus = 'unmatched' | 'matched' | 'ignored';
/**
 * Origine persistée du mouvement.
 */
export type AccountTransactionResponseDtoSource = 'manual' | 'import' | 'api' | 'provider';
/**
 * Scope de type produit qui partage cette définition avec les autres types du même domaine.
 */
export type AttributeDefinitionResponseProductTypeScope =
  | 'fashion'
  | 'footwear'
  | 'electronics'
  | 'food'
  | 'home'
  | 'beauty'
  | 'service'
  | 'digital'
  | 'other';
/**
 * Type de valeur. **Immuable** après création.
 */
export type AttributeDefinitionResponseValueType =
  'text' | 'number' | 'color' | 'select' | 'multiselect' | 'boolean';
/**
 * Origine du rattachement du compte à ce tiers. `null` si `userId = null`. Valeurs : `landing`, `marketplace`, `invitation`, `manual`, `import`.
 */
export type BusinessPartyResponseSignupSource =
  'landing' | 'marketplace' | 'invitation' | 'manual' | 'import';
/**
 * Environnement de la connexion parent.
 */
export type CapabilityResponseConnectionEnvironment = 'sandbox' | 'production';
/**
 * Mode d’exploitation sélectionné.
 */
export type CapabilityResponseMode = 'live' | 'sandbox' | 'assisted' | 'disabled';
/**
 * Nature : `product` (bien physique) ou `service` (prestation). **Immuable** après création.
 */
export type CatalogItemResponseKind = 'product' | 'service';
/**
 * Statut cible. Les transitions sont validées par le service (`active` ↔ `locked`/`disabled`, pas de retour depuis `anonymized`).
 */
export type ChangeUserStatusRequestStatus = 'active' | 'locked' | 'disabled';
export type CnpsSectorRiskGroupResponseAtRate = '0.0175' | '0.025' | '0.05';
export type CnpsSectorRiskGroupResponseRiskGroup = 'A' | 'B' | 'C';
/**
 * Environnement cible de la connexion.
 */
export type ConnectionResponseEnvironment = 'sandbox' | 'production';
/**
 * Domaine d’intégration de la connexion.
 */
export type ConnectionResponseKind =
  | 'tax_administration'
  | 'taxpayer_identity'
  | 'payment'
  | 'sms'
  | 'email'
  | 'push'
  | 'accounting_import'
  | 'ussd'
  | 'reference';
export type ConsentStatusItemDtoConsent = 'terms_of_use' | 'personal_data_processing';
/**
 * Statut calculé : `up_to_date` (à jour), `pending_renewal` (version antérieure acceptée), `never_accepted` (aucune acceptation).
 */
export type ConsentStatusItemDtoStatus = 'up_to_date' | 'pending_renewal' | 'never_accepted';
/**
 * Nouveau mode de paiement.
 */
export type CorrectAccountingEntryRequestPaymentMethod =
  'cash' | 'bank_transfer' | 'mobile_money' | 'other';
/**
 * Nature : `income` (recette) ou `expense` (dépense).
 */
export type CreateAccountingCategoryRequestKind = 'income' | 'expense';
/**
 * Type de compte du grand livre associé. Null pour le retirer.
 */
export type CreateAccountingCategoryRequestLedgerKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
/**
 * Nature : `income` (recette) ou `expense` (dépense).
 */
export type CreateAccountingEntryRequestKind = 'income' | 'expense';
/**
 * Mode de paiement connu de l’opération.
 */
export type CreateAccountingEntryRequestPaymentMethod =
  'cash' | 'bank_transfer' | 'mobile_money' | 'other';
/**
 * Type de valeur. **Immuable** après création. Détermine la forme autorisée pour `value` sur les assignations.
 */
export type CreateAttributeDefinitionRequestValueType =
  'text' | 'number' | 'color' | 'select' | 'multiselect' | 'boolean';
/**
 * Mode de fonctionnement de la capacité; `live` exige une connexion production confirmée.
 */
export type CreateCapabilityRequestMode = 'live' | 'sandbox' | 'assisted' | 'disabled';
/**
 * Nature : `product` (bien physique) ou `service`.
 */
export type CreateCatalogItemRequestKind = 'product' | 'service';
export type CreateCnpsSectorRiskGroupRequestAtRate = '0.0175' | '0.025' | '0.05';
export type CreateCnpsSectorRiskGroupRequestRiskGroup = 'A' | 'B' | 'C';
/**
 * Environnement cible de la connexion.
 */
export type CreateConnectionRequestEnvironment = 'sandbox' | 'production';
/**
 * Domaine d’intégration de la connexion.
 */
export type CreateConnectionRequestKind =
  | 'tax_administration'
  | 'taxpayer_identity'
  | 'payment'
  | 'sms'
  | 'email'
  | 'push'
  | 'accounting_import'
  | 'ussd'
  | 'reference';
/**
 * Nature du compte de trésorerie.
 */
export type CreateFinancialAccountBodyDtoKind = 'cash' | 'bank' | 'mobile_money' | 'other';
export type CreateIdentifierSchemeRequestKind =
  'tax_id' | 'company_registry' | 'national_id' | 'social_security' | 'other';
/**
 * Nature de l'invitation. Défaut : `staff`. Détermine ce qui sera créé à l'acceptation (membership + grant vs business_party).
 */
export type CreateInvitationRequestInvitationKind = 'staff' | 'customer' | 'supplier';
/**
 * Nature de l'invitation.
 */
export type CreateInvitationResponseKind = 'staff' | 'customer' | 'supplier';
/**
 * Type fonctionnel du journal.
 */
export type CreateJournalRequestKind =
  'sales' | 'purchases' | 'bank' | 'cash' | 'mobile_money' | 'general' | 'opening' | 'closing';
/**
 * Mode de repli; à omettre ou mettre à null lorsqu’une capacité est sélectionnée.
 */
export type CreateOrganizationIntegrationRouteRequestFallbackKind = 'manual' | 'queue';
export type CreateOrganizationLedgerAccountRequestKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
/**
 * Nature juridique : personne physique (`individual`) ou personne morale (`legal_entity`). **Immuable après création.**
 */
export type CreateOrganizationRequestKind = 'individual' | 'legal_entity';
/**
 * Portée : `organization` (ressource org-scoped) ou `platform` (outil plateforme). DOIT être cohérent avec le préfixe du code.
 */
export type CreatePermissionRequestScopeKind = 'organization' | 'platform';
/**
 * Périodicité de facturation appliquée à ce plan.
 */
export type CreatePlanRequestBillingInterval = 'one_time' | 'monthly' | 'annual' | 'usage';
/**
 * Nature : `income` (recette) ou `expense` (dépense).
 */
export type CreatePlatformAccountingCategoryRequestKind = 'income' | 'expense';
/**
 * Type de compte du grand livre associé. Null pour le retirer.
 */
export type CreatePlatformAccountingCategoryRequestLedgerKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
/**
 * Mode de repli; à omettre ou mettre à null lorsqu’une capacité est sélectionnée.
 */
export type CreatePlatformIntegrationRouteRequestFallbackKind = 'manual' | 'queue';
/**
 * Portée de la route; `country` exige un code pays et `platform` l’interdit.
 */
export type CreatePlatformIntegrationRouteRequestRouteScope = 'platform' | 'country';
export type CreatePlatformLedgerAccountRequestKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
/**
 * Scope métier du type; doit correspondre à un enum PostgreSQL.
 */
export type CreateProductTypeBodyDtoScope =
  | 'fashion'
  | 'footwear'
  | 'electronics'
  | 'food'
  | 'home'
  | 'beauty'
  | 'service'
  | 'digital'
  | 'other';
/**
 * Niveau de disponibilité de l’API confirmé par les éléments de preuve.
 */
export type CreateProviderRequestApiAvailability =
  | 'public_documented'
  | 'access_on_request'
  | 'vendor_advertised'
  | 'reported_unconfirmed'
  | 'portal_only'
  | 'unknown';
/**
 * Famille fonctionnelle à laquelle appartient le fournisseur.
 */
export type CreateProviderRequestKind =
  | 'tax_administration'
  | 'taxpayer_identity'
  | 'payment'
  | 'sms'
  | 'email'
  | 'push'
  | 'accounting_import'
  | 'ussd'
  | 'reference';
export type CreateTaxAuthorityRequestKind =
  'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
/**
 * Périodicité déclarative du type.
 */
export type CreateTaxObligationTypeRequestFrequency =
  'monthly' | 'quarterly' | 'annual' | 'one_off';
/**
 * Type d’administration auquel le régime s’applique.
 */
export type CreateTaxRegimeRequestAuthorityKind =
  'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
/**
 * Type de contrôle effectué.
 */
export type CreateVerificationRequestCheckType = 'niu' | 'identity' | 'activity';
/**
 * Résultat du contrôle.
 */
export type CreateVerificationRequestResult = 'pending' | 'verified' | 'failed' | 'unavailable';
/**
 * Origine du contrôle. `manual_review` implique que l'appelant est un admin plateforme (checkedBy posé automatiquement).
 */
export type CreateVerificationRequestSource = 'manual_review' | 'integration';
/**
 * Plateforme de l’appareil. **Immuable** après création — changer de plateforme = nouveau device.
 */
export type DeviceResponseDtoPlatform = 'web' | 'android' | 'ios' | 'desktop';
export type DuplicateGroupResponseKind = 'income' | 'expense';
export type ExchangeRateResponseSource = 'fixed_parity' | 'central_bank' | 'provider' | 'manual';
/**
 * Environnement de la connexion ayant traité l’échange.
 */
export type ExchangeResponseConnectionEnvironment = 'sandbox' | 'production';
/**
 * Indique si l’échange est sortant ou entrant.
 */
export type ExchangeResponseDirection = 'outbound' | 'inbound';
/**
 * Nature du compte financier.
 */
export type FinancialAccountResponseDtoKind = 'cash' | 'bank' | 'mobile_money' | 'other';
/**
 * Statut de l'exercice (`closed` est terminal).
 */
export type FiscalYearResponseStatus = 'open' | 'closed';
/**
 * Résultat de la dernière vérification. `verified` ⟺ `verifiedAt` + `verificationSource` non null.
 */
export type IdentifierResponseVerificationResult =
  'pending' | 'verified' | 'failed' | 'unavailable';
/**
 * Origine du résultat : revue manuelle ou intégration API.
 */
export type IdentifierResponseVerificationSource = 'manual_review' | 'integration';
/**
 * Type d’identifiant. `tax_id` = identifiant fiscal (NIU), `company_registry` = registre du commerce (RCCM), `national_id` = pièce d’identité nationale (CNI), `social_security` = sécurité sociale, `other` = autre.
 */
export type IdentifierSchemeResponseKind =
  'tax_id' | 'company_registry' | 'national_id' | 'social_security' | 'other';
/**
 * Nature du traitement ayant créé le lot.
 */
export type ImportBatchResponseDtoKind =
  'bank_statement' | 'accounting_entries' | 'parties' | 'invoices';
/**
 * État courant du cycle d’import.
 */
export type ImportBatchResponseDtoStatus =
  'uploaded' | 'validated' | 'applied' | 'failed' | 'cancelled';
/**
 * État de validation ou déduplication de la proposition.
 */
export type ImportRowResponseDtoStatus = 'accepted' | 'rejected' | 'duplicate';
/**
 * Environnement de la connexion ayant reçu l’événement.
 */
export type InboundEventResponseConnectionEnvironment = 'sandbox' | 'production';
/**
 * État calculé : en attente, terminé sans erreur ou en échec; le message interne reste masqué.
 */
export type InboundEventResponseProcessingStatus = 'pending' | 'processed' | 'failed';
/**
 * Mode d’exécution configuré pour la capacité.
 */
export type IntegrationHealthResponseCapabilityMode = 'live' | 'sandbox' | 'assisted' | 'disabled';
/**
 * Environnement de la connexion.
 */
export type IntegrationHealthResponseConnectionEnvironment = 'sandbox' | 'production';
/**
 * État courant du disjoncteur.
 */
export type IntegrationHealthResponseState = 'closed' | 'open' | 'half_open';
/**
 * Type de repli configuré, ou null pour une capacité concrète.
 */
export type IntegrationRouteResponseFallbackKind = 'manual' | 'queue';
/**
 * Portée de routage enregistrée pour cette route.
 */
export type IntegrationRouteResponseRouteScope = 'platform' | 'organization' | 'country';
/**
 * Périodicité de facturation du plan.
 */
export type IntegrationSubscriptionResponseBillingInterval =
  'one_time' | 'monthly' | 'annual' | 'usage';
/**
 * État courant du cycle de vie de la souscription.
 */
export type IntegrationSubscriptionResponseStatus =
  'pending' | 'trialing' | 'active' | 'suspended' | 'cancelled' | 'expired';
/**
 * Nature de l'invitation. Détermine ce qui est créé à l'acceptation : `staff` → membership + grant, `customer`/`supplier` → business_party.
 */
export type InvitationResponseInvitationKind = 'staff' | 'customer' | 'supplier';
export type JournalEntryResponseJournalKind =
  'sales' | 'purchases' | 'bank' | 'cash' | 'mobile_money' | 'general' | 'opening' | 'closing';
/**
 * Flux métier ayant créé l’écriture, si applicable.
 */
export type JournalEntryResponseSourceType =
  'accounting_entry' | 'invoice' | 'invoice_payment' | 'payroll_run' | 'manual';
export type JournalEntryResponseStatus = 'draft' | 'posted' | 'reversed';
export type JournalResponseKind =
  'sales' | 'purchases' | 'bank' | 'cash' | 'mobile_money' | 'general' | 'opening' | 'closing';
export type LedgerAccountResponseKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
export type LedgerAccountResponseOrigin = 'system' | 'custom';
/**
 * Statut du membership.
 */
export type MembershipResponseStatus = 'active' | 'suspended' | 'revoked';
/**
 * Type de facteur. `totp` est le seul implémenté en Phase 3. `sms`, `email`, `webauthn` sont réservés.
 */
export type MfaFactorResponseDtoKind = 'totp' | 'sms' | 'email' | 'webauthn';
/**
 * Nature juridique immuable : `individual` (personne physique) ou `legal_entity` (personne morale).
 */
export type MyOrganizationDetailsDtoOrganizationKind = 'individual' | 'legal_entity';
/**
 * Statut faisant foi pour la vérification officielle : `to_complete`, `in_verification`, `verified`, `to_correct` ou `suspended`. `verificationProgress` décrit uniquement la complétude des champs du profil.
 */
export type MyOrganizationDetailsDtoVerificationStatus =
  'to_complete' | 'in_verification' | 'verified' | 'to_correct' | 'suspended';
/**
 * Nature de l'appartenance. Détermine vers quelle interface router : `staff` → `/o/<orgId>/dashboard`, `customer`/`supplier` → `/portal/<slug>`.
 */
export type MyOrganizationItemDtoKind = 'staff' | 'customer' | 'supplier';
/**
 * Nature juridique de l'organisation, indépendante du type d'adhésion `kind` et des rôles d'accès. `individual` désigne une personne physique; `legal_entity` une personne morale.
 */
export type MyOrganizationItemDtoOrganizationKind = 'individual' | 'legal_entity';
/**
 * Nom canonique du provider lié.
 */
export type OAuthIdentityResponseProvider = 'google' | 'facebook' | 'apple';
/**
 * Provider dont le lien a été retiré (echo du path).
 */
export type OAuthUnlinkResponseProvider = 'google' | 'facebook' | 'apple';
export type OrganizationAssetResponseDtoMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
/**
 * Nature de l’administration dans le référentiel.
 */
export type OrganizationAuthorityReferenceKind =
  'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
/**
 * Origine de l’affectation.
 */
export type OrganizationAuthorityRegimeAssignmentSummarySource =
  'declared_by_user' | 'determined_by_rules' | 'official_confirmation';
/**
 * État du rattachement administratif.
 */
export type OrganizationAuthorityResponseStatus = 'active' | 'suspended' | 'deregistered';
/**
 * État du rattachement administratif.
 */
export type OrganizationAuthoritySummaryStatus = 'active' | 'suspended' | 'deregistered';
export type OrganizationObligationResponseFrequency =
  'monthly' | 'quarterly' | 'annual' | 'one_off';
export type OrganizationObligationResponseStatus = 'open' | 'completed' | 'waived';
/**
 * Origine enregistrée. Les clients organisationnels ne peuvent créer que `declared_by_user`.
 */
export type OrganizationRegimeAssignmentResponseSource =
  'declared_by_user' | 'determined_by_rules' | 'official_confirmation';
/**
 * Nature juridique : personne physique (`individual`) ou personne morale (`legal_entity`). **Immuable après création.**
 */
export type OrganizationResponseKind = 'individual' | 'legal_entity';
/**
 * Statut de vérification du profil fiscal. Les transitions sont contrôlées par `state_transitions` (trigger DB).
 */
export type OrganizationResponseVerificationStatus =
  'to_complete' | 'in_verification' | 'verified' | 'to_correct' | 'suspended';
/**
 * Ordre de date à utiliser si le relevé reste ambigu.
 */
export type ParseStatementImportBodyDtoDateFormat = 'DMY' | 'MDY' | 'YMD';
/**
 * Type MIME exact correspondant au contenu téléversé.
 */
export type ParseStatementImportBodyDtoMimeType =
  | 'text/csv'
  | 'application/csv'
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/**
 * Format reconnu par le parseur.
 */
export type ParseStatementImportResponseDtoDetectedFormat = 'csv' | 'xlsx' | 'pdf';
/**
 * Étape suivante: `verify_contact` pour vérifier d’abord le contact, ou `reset_password` pour saisir directement le code de réinitialisation.
 */
export type PasswordResetRequestResponseNextStep = 'verify_contact' | 'reset_password';
/**
 * État interne résultant du traitement idempotent.
 */
export type PaymentSubscriptionWebhookResponseStatus =
  | 'created'
  | 'pending'
  | 'succeeded'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refund_required'
  | 'refunded';
/**
 * Portée de la permission. `organization` = ressource org-scoped, `platform` = outil plateforme. Immuable après création.
 */
export type PermissionResponseScopeKind = 'organization' | 'platform';
/**
 * Périodicité de facturation.
 */
export type PlanResponseBillingInterval = 'one_time' | 'monthly' | 'annual' | 'usage';
/**
 * Statut du grant (terminal = `revoked`).
 */
export type PlatformAccessGrantResponseStatus = 'active' | 'revoked';
/**
 * Statut de l'exercice (`closed` est terminal).
 */
export type PlatformFiscalYearResponseStatus = 'open' | 'closed';
export type PlatformGrantRoleReferenceScopeKind = 'organization' | 'platform';
/**
 * Résultat de la dernière vérification. `verified` ⟺ `verifiedAt` + `verificationSource` non null.
 */
export type PlatformIdentifierResponseVerificationResult =
  'pending' | 'verified' | 'failed' | 'unavailable';
/**
 * Origine du résultat : revue manuelle ou intégration API.
 */
export type PlatformIdentifierResponseVerificationSource = 'manual_review' | 'integration';
/**
 * Nature de l'invitation. Détermine ce qui est créé à l'acceptation : `staff` → membership + grant, `customer`/`supplier` → business_party.
 */
export type PlatformInvitationResponseInvitationKind = 'staff' | 'customer' | 'supplier';
/**
 * Statut calculé à la lecture depuis accepted_at, revoked_at et expires_at.
 */
export type PlatformInvitationResponseStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type PlatformLedgerAccountResponseKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
export type PlatformLedgerAccountResponseOrigin = 'system' | 'custom';
export type PlatformLedgerAccountResponsePlanStatus = 'draft' | 'validated' | 'retired';
/**
 * Statut du membership.
 */
export type PlatformMembershipResponseStatus = 'active' | 'suspended' | 'revoked';
export type PlatformOrganizationObligationResponseFrequency =
  'monthly' | 'quarterly' | 'annual' | 'one_off';
export type PlatformOrganizationObligationResponseStatus = 'open' | 'completed' | 'waived';
/**
 * Nature juridique : personne physique (`individual`) ou personne morale (`legal_entity`). **Immuable après création.**
 */
export type PlatformOrganizationResponseDtoKind = 'individual' | 'legal_entity';
/**
 * Statut de vérification du profil fiscal. Les transitions sont contrôlées par `state_transitions` (trigger DB).
 */
export type PlatformOrganizationResponseDtoVerificationStatus =
  'to_complete' | 'in_verification' | 'verified' | 'to_correct' | 'suspended';
export type PlatformUserDetailResponseStatus =
  'pending_verification' | 'active' | 'locked' | 'disabled' | 'anonymized';
export type PlatformUserListItemResponseStatus =
  'pending_verification' | 'active' | 'locked' | 'disabled' | 'anonymized';
/**
 * Type de contrôle effectué.
 */
export type PlatformVerificationResponseCheckType = 'niu' | 'identity' | 'activity';
/**
 * Résultat du contrôle.
 */
export type PlatformVerificationResponseResult = 'pending' | 'verified' | 'failed' | 'unavailable';
/**
 * Origine du contrôle. `integration` = appel API, `manual_review` = revue humaine (checkedBy non null dans ce cas).
 */
export type PlatformVerificationResponseSource = 'manual_review' | 'integration';
/**
 * Nature de l'invitation. Détermine l'écran affiché au destinataire (« Vous êtes invité comme comptable » / « comme client » / etc.).
 */
export type PreviewInvitationResponseDtoKind = 'staff' | 'customer' | 'supplier';
export type ProductTypeAttributeLinkResponseProductTypeScope =
  | 'fashion'
  | 'footwear'
  | 'electronics'
  | 'food'
  | 'home'
  | 'beauty'
  | 'service'
  | 'digital'
  | 'other';
/**
 * Catégorisation métier large. Utilisée pour filtrer et grouper dans la marketplace publique.
 */
export type ProductTypeResponseScope =
  | 'fashion'
  | 'footwear'
  | 'electronics'
  | 'food'
  | 'home'
  | 'beauty'
  | 'service'
  | 'digital'
  | 'other';
/**
 * Niveau de disponibilité API établi par les éléments de preuve.
 */
export type ProviderResponseApiAvailability =
  | 'public_documented'
  | 'access_on_request'
  | 'vendor_advertised'
  | 'reported_unconfirmed'
  | 'portal_only'
  | 'unknown';
/**
 * Famille fonctionnelle du fournisseur.
 */
export type ProviderResponseKind =
  | 'tax_administration'
  | 'taxpayer_identity'
  | 'payment'
  | 'sms'
  | 'email'
  | 'push'
  | 'accounting_import'
  | 'ussd'
  | 'reference';
/**
 * Nature : `product` (bien physique) ou `service`.
 */
export type PublicCatalogItemDetailsKind = 'product' | 'service';
/**
 * Nature : produit physique ou prestation de service.
 */
export type PublicCatalogItemSummaryKind = 'product' | 'service';
export type ReconciliationCandidateResponseDtoKind = 'income' | 'expense';
/**
 * Type de consentement enregistré.
 */
export type RecordConsentRequestConsent = 'terms_of_use' | 'personal_data_processing';
export type RecordConsentResponseDtoConsent = 'terms_of_use' | 'personal_data_processing';
/**
 * Plateforme — non modifiable après création.
 */
export type RegisterDeviceRequestPlatform = 'web' | 'android' | 'ios' | 'desktop';
/**
 * Statut du compte (toujours `pending_verification` à l’inscription). Passe `active` après `verify`.
 */
export type RegisterUserDtoStatus =
  'pending_verification' | 'active' | 'locked' | 'disabled' | 'anonymized';
/**
 * Canal de contact à modifier. `email` → `newEmail` requis. `phone` → `newPhoneE164` requis.
 */
export type RequestContactChangeRequestChannel = 'email' | 'phone';
/**
 * Canal effectivement traité (copie du body).
 */
export type RequestContactChangeResponseChannel = 'email' | 'phone';
/**
 * Portée : `organization` (rôle org-scoped) ou `platform` (rôle plateforme). Immuable après création.
 */
export type RoleResponseScopeKind = 'organization' | 'platform';
export type RuleCalculatorResponseCode =
  | 'progressive_standard'
  | 'progressive_with_fixed'
  | 'social_contribution'
  | 'corporate_tax'
  | 'vat_standard'
  | 'percentage_with_regime'
  | 'simple_percentage';
export type RuleSetResponseStatus = 'draft' | 'in_validation' | 'validated' | 'retired';
/**
 * Type d’administration. `tax` = impôts, `customs` = douanes, `social_security` = sécurité sociale, `treasury` = trésor, `other` = autre.
 */
export type TaxAuthorityResponseKind = 'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
export type TaxCalculatorCatalogResponseKind =
  'progressive' | 'percentage' | 'composite' | 'threshold' | 'special';
/**
 * Nature administrative normalisée.
 */
export type TaxObligationTypeAuthorityDtoKind =
  'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
/**
 * Périodicité déclarative du type.
 */
export type TaxObligationTypeResponseFrequency = 'monthly' | 'quarterly' | 'annual' | 'one_off';
/**
 * Type d’administration auquel ce régime est applicable.
 */
export type TaxRegimeResponseAuthorityKind =
  'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
export type TaxRuleCalculatorRequestCode =
  | 'progressive_standard'
  | 'progressive_with_fixed'
  | 'social_contribution'
  | 'corporate_tax'
  | 'vat_standard'
  | 'percentage_with_regime'
  | 'simple_percentage';
/**
 * Valeur d'arrondi des coins.
 */
export type ThemeRequestBorderRadius = 'none' | 'sm' | 'md' | 'lg' | 'full';
/**
 * Famille de police.
 */
export type ThemeRequestFontFamily = 'inter' | 'manrope' | 'geist' | 'system-ui';
/**
 * Type de compte du grand livre associé. Null pour le retirer.
 */
export type UpdateAccountingCategoryRequestLedgerKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
/**
 * Nouveau mode d’exploitation; `live` exige une connexion production confirmée.
 */
export type UpdateCapabilityRequestMode = 'live' | 'sandbox' | 'assisted' | 'disabled';
export type UpdateCnpsSectorRiskGroupRequestAtRate = '0.0175' | '0.025' | '0.05';
export type UpdateCnpsSectorRiskGroupRequestRiskGroup = 'A' | 'B' | 'C';
/**
 * Environnement cible de la connexion.
 */
export type UpdateConnectionRequestEnvironment = 'sandbox' | 'production';
/**
 * Domaine d’intégration de la connexion.
 */
export type UpdateConnectionRequestKind =
  | 'tax_administration'
  | 'taxpayer_identity'
  | 'payment'
  | 'sms'
  | 'email'
  | 'push'
  | 'accounting_import'
  | 'ussd'
  | 'reference';
export type UpdateIdentifierSchemeRequestKind =
  'tax_id' | 'company_registry' | 'national_id' | 'social_security' | 'other';
export type UpdateJournalRequestKind =
  'sales' | 'purchases' | 'bank' | 'cash' | 'mobile_money' | 'general' | 'opening' | 'closing';
/**
 * Nouveau statut. `revoked` est **terminal** — irréversible. Transitions valides : active↔suspended, active→revoked, suspended→revoked.
 */
export type UpdateMembershipStatusRequestStatus = 'active' | 'suspended' | 'revoked';
/**
 * État du rattachement. `deregistered` conserve les identifiants et régimes historiques.
 */
export type UpdateOrganizationAuthorityRequestStatus = 'active' | 'suspended' | 'deregistered';
/**
 * Type de repli de remplacement, ou null.
 */
export type UpdateOrganizationIntegrationRouteRequestFallbackKind = 'manual' | 'queue';
/**
 * Nouvelle périodicité de facturation.
 */
export type UpdatePlanRequestBillingInterval = 'one_time' | 'monthly' | 'annual' | 'usage';
/**
 * Type de repli de remplacement, ou null.
 */
export type UpdatePlatformIntegrationRouteRequestFallbackKind = 'manual' | 'queue';
export type UpdatePlatformLedgerAccountRequestKind =
  'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
/**
 * Nouveau scope métier. Son changement retire les associations d’attributs de l’ancien scope.
 */
export type UpdateProductTypeBodyDtoScope =
  | 'fashion'
  | 'footwear'
  | 'electronics'
  | 'food'
  | 'home'
  | 'beauty'
  | 'service'
  | 'digital'
  | 'other';
/**
 * Nouvel état de disponibilité de l’API.
 */
export type UpdateProviderRequestApiAvailability =
  | 'public_documented'
  | 'access_on_request'
  | 'vendor_advertised'
  | 'reported_unconfirmed'
  | 'portal_only'
  | 'unknown';
/**
 * Nouvelle famille fonctionnelle du fournisseur.
 */
export type UpdateProviderRequestKind =
  | 'tax_administration'
  | 'taxpayer_identity'
  | 'payment'
  | 'sms'
  | 'email'
  | 'push'
  | 'accounting_import'
  | 'ussd'
  | 'reference';
export type UpdateTaxAuthorityRequestKind =
  'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
/**
 * Nouvelle périodicité déclarative.
 */
export type UpdateTaxObligationTypeRequestFrequency =
  'monthly' | 'quarterly' | 'annual' | 'one_off';
export type UserResponseStatus =
  'pending_verification' | 'active' | 'locked' | 'disabled' | 'anonymized';
/**
 * Origine de l’attribution.
 */
export type UserRolePermissionAssignmentResponseSource = 'platform' | 'organization';
/**
 * Type de contrôle effectué.
 */
export type VerificationResponseCheckType = 'niu' | 'identity' | 'activity';
/**
 * Résultat du contrôle.
 */
export type VerificationResponseResult = 'pending' | 'verified' | 'failed' | 'unavailable';
/**
 * Origine du contrôle. `integration` = appel API, `manual_review` = revue humaine (checkedBy non null dans ce cas).
 */
export type VerificationResponseSource = 'manual_review' | 'integration';
/**
 * Canal effectivement traité.
 */
export type VerifyContactChangeResponseChannel = 'email' | 'phone';
/**
 * Résultat de la vérification. `verified` exige `source` non null.
 */
export type VerifyIdentifierRequestResult = 'pending' | 'verified' | 'failed' | 'unavailable';
/**
 * Origine du résultat. Requis si `result = verified`.
 */
export type VerifyIdentifierRequestSource = 'manual_review' | 'integration';
/**
 * Canal utilisé pour la vérification.
 */
export type VerifyResponseChannel = 'email' | 'phone';

// ═════════════════════════════════════════════════════════════
// 3. OPERATIONS (Query / PathParams / Header / Body / Response)
// ═════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────
// AccessGrantsController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/memberships/{membershipId}/grants
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/memberships/{membershipId}/grants.
 *
 * Attribuer un rôle à un membre
 *
 * Crée un access grant sur le membership ciblé. Le rôle doit être org-scoped (custom de cette org OU système). Les bornes de période limitent l’accès comptable, `validUntil` limite l’accès dans le temps. Doublon actif identique → 409.
 */
export type AccessGrantsControllerCreatePathParams = NonNullable<
  O['AccessGrantsController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/memberships/{membershipId}/grants.
 *
 * Attribuer un rôle à un membre
 *
 * Crée un access grant sur le membership ciblé. Le rôle doit être org-scoped (custom de cette org OU système). Les bornes de période limitent l’accès comptable, `validUntil` limite l’accès dans le temps. Doublon actif identique → 409.
 */
export type AccessGrantsControllerCreateBody = NonNullable<
  O['AccessGrantsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/{organizationId}/memberships/{membershipId}/grants.
 *
 * Attribuer un rôle à un membre
 *
 * Crée un access grant sur le membership ciblé. Le rôle doit être org-scoped (custom de cette org OU système). Les bornes de période limitent l’accès comptable, `validUntil` limite l’accès dans le temps. Doublon actif identique → 409.
 *
 * Grant créé (status=active)
 */
export type AccessGrantsControllerCreateResponse =
  O['AccessGrantsController_create']['responses']['201']['content']['application/json'];

// GET /v1/organizations/{organizationId}/{grantId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/{grantId}.
 *
 * Détail d’un grant d’accès
 *
 * Retourne un grant avec son membership, son rôle, sa période et son statut. Réservé à `members.read`.
 */
export type AccessGrantsControllerFindByIdPathParams = NonNullable<
  O['AccessGrantsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/{grantId}.
 *
 * Détail d’un grant d’accès
 *
 * Retourne un grant avec son membership, son rôle, sa période et son statut. Réservé à `members.read`.
 */
export type AccessGrantsControllerFindByIdResponse =
  O['AccessGrantsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/grants
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/grants.
 *
 * Liste paginée des access grants
 *
 * Retourne les grants de l’organisation avec filtres (`membershipId`, `roleId`, `status`) et pagination par curseur. Tri : `granted_at DESC, id DESC`.
 */
export type AccessGrantsControllerListQuery = NonNullable<
  O['AccessGrantsController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/grants.
 *
 * Liste paginée des access grants
 *
 * Retourne les grants de l’organisation avec filtres (`membershipId`, `roleId`, `status`) et pagination par curseur. Tri : `granted_at DESC, id DESC`.
 */
export type AccessGrantsControllerListPathParams = NonNullable<
  O['AccessGrantsController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/grants.
 *
 * Liste paginée des access grants
 *
 * Retourne les grants de l’organisation avec filtres (`membershipId`, `roleId`, `status`) et pagination par curseur. Tri : `granted_at DESC, id DESC`.
 */
export type AccessGrantsControllerListResponse =
  O['AccessGrantsController_list']['responses']['200']['content']['application/json'];

// DELETE /v1/organizations/{organizationId}/grants/{grantId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/{organizationId}/grants/{grantId}.
 *
 * Révoquer un access grant
 *
 * Révoque définitivement un grant (terminal). Le dernier `org_owner` actif ne peut pas être révoqué (trigger DB → 409). Le motif `reason` est journalisé dans `audit_events` mais non persisté en base.
 */
export type AccessGrantsControllerRevokePathParams = NonNullable<
  O['AccessGrantsController_revoke']['parameters']['path']
>;
/**
 * Corps JSON de la requête de DELETE /v1/organizations/{organizationId}/grants/{grantId}.
 *
 * Révoquer un access grant
 *
 * Révoque définitivement un grant (terminal). Le dernier `org_owner` actif ne peut pas être révoqué (trigger DB → 409). Le motif `reason` est journalisé dans `audit_events` mais non persisté en base.
 */
export type AccessGrantsControllerRevokeBody = NonNullable<
  O['AccessGrantsController_revoke']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/organizations/{organizationId}/grants/{grantId}.
 *
 * Révoquer un access grant
 *
 * Révoque définitivement un grant (terminal). Le dernier `org_owner` actif ne peut pas être révoqué (trigger DB → 409). Le motif `reason` est journalisé dans `audit_events` mais non persisté en base.
 *
 * Grant révoqué (status=revoked)
 */
export type AccessGrantsControllerRevokeResponse =
  O['AccessGrantsController_revoke']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AccountingCategoriesController
// ─────────────────────────────────────────────────────────────
// POST /v1/accounting/categories
/**
 * Corps JSON de la requête de POST /v1/accounting/categories.
 *
 * Créer une catégorie comptable
 *
 * Ajoute une catégorie (income ou expense) au catalogue de l’organisation courante. Le code est unique par couple `(kind, code)` — un doublon retourne 409.
 */
export type AccountingCategoriesControllerCreateBody = NonNullable<
  O['AccountingCategoriesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/accounting/categories.
 *
 * Créer une catégorie comptable
 *
 * Ajoute une catégorie (income ou expense) au catalogue de l’organisation courante. Le code est unique par couple `(kind, code)` — un doublon retourne 409.
 */
export type AccountingCategoriesControllerCreateResponse =
  O['AccountingCategoriesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/accounting/categories/{id}
/**
 * Paramètres de chemin de DELETE /v1/accounting/categories/{id}.
 *
 * Supprimer une catégorie comptable
 *
 * Supprime définitivement la catégorie. Échoue (409) si elle est encore référencée par au moins une écriture — préférer `PATCH { isActive: false }` pour la retirer d’usage.
 */
export type AccountingCategoriesControllerDeletePathParams = NonNullable<
  O['AccountingCategoriesController_delete']['parameters']['path']
>;

// GET /v1/accounting/categories/{id}
/**
 * Paramètres de chemin de GET /v1/accounting/categories/{id}.
 *
 * Détail d’une catégorie comptable
 *
 * Retourne la catégorie identifiée par `:id` (code, label, kind, isActive, createdAt).
 */
export type AccountingCategoriesControllerFindByIdPathParams = NonNullable<
  O['AccountingCategoriesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/categories/{id}.
 *
 * Détail d’une catégorie comptable
 *
 * Retourne la catégorie identifiée par `:id` (code, label, kind, isActive, createdAt).
 */
export type AccountingCategoriesControllerFindByIdResponse =
  O['AccountingCategoriesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/accounting/categories
/**
 * Paramètres de requête de GET /v1/accounting/categories.
 *
 * Liste paginée des catégories comptables
 *
 * Retourne les catégories de l’organisation courante avec filtres (`kind`, `isActive`, `q`) et pagination keyset. Tri : `createdAt DESC, id DESC`.
 */
export type AccountingCategoriesControllerListQuery = NonNullable<
  O['AccountingCategoriesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/categories.
 *
 * Liste paginée des catégories comptables
 *
 * Retourne les catégories de l’organisation courante avec filtres (`kind`, `isActive`, `q`) et pagination keyset. Tri : `createdAt DESC, id DESC`.
 */
export type AccountingCategoriesControllerListResponse =
  O['AccountingCategoriesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/accounting/categories/{id}
/**
 * Paramètres de chemin de PATCH /v1/accounting/categories/{id}.
 *
 * Mettre à jour une catégorie comptable
 *
 * Patch partiel du libellé, de l’activation et des paramètres comptables. Le kind, le code et la portée restent immuables. Body vide accepté (idempotent).
 */
export type AccountingCategoriesControllerUpdatePathParams = NonNullable<
  O['AccountingCategoriesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/accounting/categories/{id}.
 *
 * Mettre à jour une catégorie comptable
 *
 * Patch partiel du libellé, de l’activation et des paramètres comptables. Le kind, le code et la portée restent immuables. Body vide accepté (idempotent).
 */
export type AccountingCategoriesControllerUpdateBody = NonNullable<
  O['AccountingCategoriesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/accounting/categories/{id}.
 *
 * Mettre à jour une catégorie comptable
 *
 * Patch partiel du libellé, de l’activation et des paramètres comptables. Le kind, le code et la portée restent immuables. Body vide accepté (idempotent).
 */
export type AccountingCategoriesControllerUpdateResponse =
  O['AccountingCategoriesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AccountingCategoryAccountsController
// ─────────────────────────────────────────────────────────────
// DELETE /v1/ledger/accounting-category-accounts/{categoryId}
/**
 * Paramètres de chemin de DELETE /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Retirer la correspondance d’une catégorie
 *
 * Supprime uniquement la personnalisation de cette organisation; les suggestions de la catégorie système restent disponibles.
 */
export type AccountingCategoryAccountsControllerClearPathParams = NonNullable<
  O['AccountingCategoryAccountsController_clear']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Retirer la correspondance d’une catégorie
 *
 * Supprime uniquement la personnalisation de cette organisation; les suggestions de la catégorie système restent disponibles.
 */
export type AccountingCategoryAccountsControllerClearHeader = NonNullable<
  O['AccountingCategoryAccountsController_clear']['parameters']['header']
>;

// GET /v1/ledger/accounting-category-accounts/{categoryId}
/**
 * Paramètres de chemin de GET /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Consulter la correspondance comptable d’une catégorie
 *
 * Retourne les métadonnées d’une catégorie système ou locale visible par l’organisation courante, le numéro de compte recommandé et le mapping effectivement enregistré pour cette organisation. Si aucune personnalisation n’existe, les champs ledgerAccount* sont null; une catégorie locale d’une autre organisation est masquée comme introuvable.
 */
export type AccountingCategoryAccountsControllerFindByCategoryIdPathParams = NonNullable<
  O['AccountingCategoryAccountsController_findByCategoryId']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Consulter la correspondance comptable d’une catégorie
 *
 * Retourne les métadonnées d’une catégorie système ou locale visible par l’organisation courante, le numéro de compte recommandé et le mapping effectivement enregistré pour cette organisation. Si aucune personnalisation n’existe, les champs ledgerAccount* sont null; une catégorie locale d’une autre organisation est masquée comme introuvable.
 */
export type AccountingCategoryAccountsControllerFindByCategoryIdResponse =
  O['AccountingCategoryAccountsController_findByCategoryId']['responses']['200']['content']['application/json'];

// GET /v1/ledger/accounting-category-accounts
/**
 * Paramètres de requête de GET /v1/ledger/accounting-category-accounts.
 *
 * Lister les comptes associés aux catégories comptables
 *
 * Liste les catégories système et locales visibles pour l’organisation courante, avec le mapping éventuellement enregistré et les suggestions de référence. Une suggestion ne remplace pas un mapping requis lors de la validation d’une écriture.
 */
export type AccountingCategoryAccountsControllerListQuery = NonNullable<
  O['AccountingCategoryAccountsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/accounting-category-accounts.
 *
 * Lister les comptes associés aux catégories comptables
 *
 * Liste les catégories système et locales visibles pour l’organisation courante, avec le mapping éventuellement enregistré et les suggestions de référence. Une suggestion ne remplace pas un mapping requis lors de la validation d’une écriture.
 */
export type AccountingCategoryAccountsControllerListResponse =
  O['AccountingCategoryAccountsController_list']['responses']['200']['content']['application/json'];

// PUT /v1/ledger/accounting-category-accounts/{categoryId}
/**
 * Paramètres de chemin de PUT /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Associer un compte du plan à une catégorie
 *
 * Crée ou remplace la correspondance de cette organisation. Le compte doit être actif, imputable et appartenir au plan affecté.
 */
export type AccountingCategoryAccountsControllerSetPathParams = NonNullable<
  O['AccountingCategoryAccountsController_set']['parameters']['path']
>;
/**
 * En-têtes de requête de PUT /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Associer un compte du plan à une catégorie
 *
 * Crée ou remplace la correspondance de cette organisation. Le compte doit être actif, imputable et appartenir au plan affecté.
 */
export type AccountingCategoryAccountsControllerSetHeader = NonNullable<
  O['AccountingCategoryAccountsController_set']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PUT /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Associer un compte du plan à une catégorie
 *
 * Crée ou remplace la correspondance de cette organisation. Le compte doit être actif, imputable et appartenir au plan affecté.
 */
export type AccountingCategoryAccountsControllerSetBody = NonNullable<
  O['AccountingCategoryAccountsController_set']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PUT /v1/ledger/accounting-category-accounts/{categoryId}.
 *
 * Associer un compte du plan à une catégorie
 *
 * Crée ou remplace la correspondance de cette organisation. Le compte doit être actif, imputable et appartenir au plan affecté.
 */
export type AccountingCategoryAccountsControllerSetResponse =
  O['AccountingCategoryAccountsController_set']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AccountingEntriesController
// ─────────────────────────────────────────────────────────────
// POST /v1/accounting/entries/{id}/cancel
/**
 * Paramètres de chemin de POST /v1/accounting/entries/{id}/cancel.
 *
 * Annuler une écriture (validated|corrected → cancelled)
 *
 * Transition terminale vers cancelled avec motif obligatoire (≥ 3 caractères). Un brouillon n’est pas annulable via cette route.
 */
export type AccountingEntriesControllerCancelPathParams = NonNullable<
  O['AccountingEntriesController_cancel']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/accounting/entries/{id}/cancel.
 *
 * Annuler une écriture (validated|corrected → cancelled)
 *
 * Transition terminale vers cancelled avec motif obligatoire (≥ 3 caractères). Un brouillon n’est pas annulable via cette route.
 */
export type AccountingEntriesControllerCancelBody = NonNullable<
  O['AccountingEntriesController_cancel']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/accounting/entries/{id}/cancel.
 *
 * Annuler une écriture (validated|corrected → cancelled)
 *
 * Transition terminale vers cancelled avec motif obligatoire (≥ 3 caractères). Un brouillon n’est pas annulable via cette route.
 */
export type AccountingEntriesControllerCancelResponse =
  O['AccountingEntriesController_cancel']['responses']['200']['content']['application/json'];

// POST /v1/accounting/entries/{id}/correct
/**
 * Paramètres de chemin de POST /v1/accounting/entries/{id}/correct.
 *
 * Corriger une écriture (validated → corrected)
 *
 * Crée une écriture corrective liée (draft) et marque l’originale corrected. La corrective doit être validée séparément. Motif obligatoire (≥ 3 caractères).
 */
export type AccountingEntriesControllerCorrectPathParams = NonNullable<
  O['AccountingEntriesController_correct']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/accounting/entries/{id}/correct.
 *
 * Corriger une écriture (validated → corrected)
 *
 * Crée une écriture corrective liée (draft) et marque l’originale corrected. La corrective doit être validée séparément. Motif obligatoire (≥ 3 caractères).
 */
export type AccountingEntriesControllerCorrectBody = NonNullable<
  O['AccountingEntriesController_correct']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/accounting/entries/{id}/correct.
 *
 * Corriger une écriture (validated → corrected)
 *
 * Crée une écriture corrective liée (draft) et marque l’originale corrected. La corrective doit être validée séparément. Motif obligatoire (≥ 3 caractères).
 */
export type AccountingEntriesControllerCorrectResponse =
  O['AccountingEntriesController_correct']['responses']['201']['content']['application/json'];

// POST /v1/accounting/entries
/**
 * Corps JSON de la requête de POST /v1/accounting/entries.
 *
 * Créer une écriture comptable (draft)
 *
 * Crée une écriture en brouillon. Numérotation automatique (`TRX-YYYY-NNNN`), conversion FX server-side vers la devise de référence de l’organisation.
 */
export type AccountingEntriesControllerCreateBody = NonNullable<
  O['AccountingEntriesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/accounting/entries.
 *
 * Créer une écriture comptable (draft)
 *
 * Crée une écriture en brouillon. Numérotation automatique (`TRX-YYYY-NNNN`), conversion FX server-side vers la devise de référence de l’organisation.
 */
export type AccountingEntriesControllerCreateResponse =
  O['AccountingEntriesController_create']['responses']['201']['content']['application/json'];

// GET /v1/accounting/entries/dashboard
/**
 * Paramètres de requête de GET /v1/accounting/entries/dashboard.
 *
 * Tableau de bord — cashflow + balance
 *
 * Agrège le cashflow mensuel (`v_monthly_cashflow`) filtré par période et la balance comptable (`v_trial_balance`) non filtrée (snapshot as-of-now).
 */
export type AccountingEntriesControllerDashboardQuery = NonNullable<
  O['AccountingEntriesController_dashboard']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/entries/dashboard.
 *
 * Tableau de bord — cashflow + balance
 *
 * Agrège le cashflow mensuel (`v_monthly_cashflow`) filtré par période et la balance comptable (`v_trial_balance`) non filtrée (snapshot as-of-now).
 *
 * Résumé du tableau de bord : { cashflow, trialBalance, totals }
 */
export type AccountingEntriesControllerDashboardResponse =
  O['AccountingEntriesController_dashboard']['responses']['200']['content']['application/json'];

// GET /v1/accounting/entries/duplicates
/**
 * Paramètres de requête de GET /v1/accounting/entries/duplicates.
 *
 * Détecter les écritures potentiellement dupliquées
 *
 * Scanne les écritures non-annulées de la période et regroupe les écritures partageant `(kind, amount, currency, partyId)` et tombant à ±1 jour les unes des autres.
 */
export type AccountingEntriesControllerDuplicatesQuery = NonNullable<
  O['AccountingEntriesController_duplicates']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/entries/duplicates.
 *
 * Détecter les écritures potentiellement dupliquées
 *
 * Scanne les écritures non-annulées de la période et regroupe les écritures partageant `(kind, amount, currency, partyId)` et tombant à ±1 jour les unes des autres.
 *
 * Groupes de doublons potentiels : { groups, totalGroups, totalEntries }
 */
export type AccountingEntriesControllerDuplicatesResponse =
  O['AccountingEntriesController_duplicates']['responses']['200']['content']['application/json'];

// GET /v1/accounting/entries/{id}
/**
 * Paramètres de chemin de GET /v1/accounting/entries/{id}.
 *
 * Détail d’une écriture comptable
 *
 * Retourne l’écriture identifiée par `:id` (tous les champs métier, y compris les flags `hasDocument` / `receiptMissing` si la vue est branchée).
 */
export type AccountingEntriesControllerFindByIdPathParams = NonNullable<
  O['AccountingEntriesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/entries/{id}.
 *
 * Détail d’une écriture comptable
 *
 * Retourne l’écriture identifiée par `:id` (tous les champs métier, y compris les flags `hasDocument` / `receiptMissing` si la vue est branchée).
 */
export type AccountingEntriesControllerFindByIdResponse =
  O['AccountingEntriesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/accounting/entries
/**
 * Paramètres de requête de GET /v1/accounting/entries.
 *
 * Liste paginée des écritures comptables
 *
 * Retourne les écritures de l’organisation courante avec filtres (`kind`, `status`, `categoryId`, `partyId`, `entryDateFrom`, `entryDateTo`, `q`) et pagination keyset. Tri : `entryDate DESC, id DESC`.
 */
export type AccountingEntriesControllerListQuery = NonNullable<
  O['AccountingEntriesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/entries.
 *
 * Liste paginée des écritures comptables
 *
 * Retourne les écritures de l’organisation courante avec filtres (`kind`, `status`, `categoryId`, `partyId`, `entryDateFrom`, `entryDateTo`, `q`) et pagination keyset. Tri : `entryDate DESC, id DESC`.
 */
export type AccountingEntriesControllerListResponse =
  O['AccountingEntriesController_list']['responses']['200']['content']['application/json'];

// POST /v1/accounting/entries/{id}/validate
/**
 * Paramètres de chemin de POST /v1/accounting/entries/{id}/validate.
 *
 * Valider une écriture (draft → validated)
 *
 * Transition draft → validated. Opération irréversible. Pas de body (validatedBy = user de la session).
 */
export type AccountingEntriesControllerValidatePathParams = NonNullable<
  O['AccountingEntriesController_validate']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/accounting/entries/{id}/validate.
 *
 * Valider une écriture (draft → validated)
 *
 * Transition draft → validated. Opération irréversible. Pas de body (validatedBy = user de la session).
 */
export type AccountingEntriesControllerValidateResponse =
  O['AccountingEntriesController_validate']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AccountingPeriodsController
// ─────────────────────────────────────────────────────────────
// POST /v1/accounting/periods/{id}/close
/**
 * Paramètres de chemin de POST /v1/accounting/periods/{id}/close.
 *
 * Clôturer une période (open → closed)
 *
 * Transition terminale open → closed. Refusée (409) si des écritures draft existent dans la plage. Cascade fiscal-year si la période correspond à un exercice complet. Pas de body.
 */
export type AccountingPeriodsControllerClosePathParams = NonNullable<
  O['AccountingPeriodsController_close']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/accounting/periods/{id}/close.
 *
 * Clôturer une période (open → closed)
 *
 * Transition terminale open → closed. Refusée (409) si des écritures draft existent dans la plage. Cascade fiscal-year si la période correspond à un exercice complet. Pas de body.
 */
export type AccountingPeriodsControllerCloseResponse =
  O['AccountingPeriodsController_close']['responses']['200']['content']['application/json'];

// POST /v1/accounting/periods
/**
 * Corps JSON de la requête de POST /v1/accounting/periods.
 *
 * Créer une période comptable
 *
 * Ajoute une période `open` (bornes INCLUSIVES). Chevauchement → 409. Le `status` est forcé à `open` (la clôture passe par `POST /:id/close`).
 */
export type AccountingPeriodsControllerCreateBody = NonNullable<
  O['AccountingPeriodsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/accounting/periods.
 *
 * Créer une période comptable
 *
 * Ajoute une période `open` (bornes INCLUSIVES). Chevauchement → 409. Le `status` est forcé à `open` (la clôture passe par `POST /:id/close`).
 */
export type AccountingPeriodsControllerCreateResponse =
  O['AccountingPeriodsController_create']['responses']['201']['content']['application/json'];

// GET /v1/accounting/periods/{id}
/**
 * Paramètres de chemin de GET /v1/accounting/periods/{id}.
 *
 * Détail d’une période comptable
 *
 * Retourne la période identifiée par `:id` (bornes inclusives, status, closedAt, closedBy).
 */
export type AccountingPeriodsControllerFindByIdPathParams = NonNullable<
  O['AccountingPeriodsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/periods/{id}.
 *
 * Détail d’une période comptable
 *
 * Retourne la période identifiée par `:id` (bornes inclusives, status, closedAt, closedBy).
 */
export type AccountingPeriodsControllerFindByIdResponse =
  O['AccountingPeriodsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/accounting/periods
/**
 * Paramètres de requête de GET /v1/accounting/periods.
 *
 * Liste paginée des périodes comptables
 *
 * Retourne les périodes de l’organisation courante avec filtre `status` et pagination keyset. Tri : `periodFrom DESC, id DESC`.
 */
export type AccountingPeriodsControllerListQuery = NonNullable<
  O['AccountingPeriodsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/periods.
 *
 * Liste paginée des périodes comptables
 *
 * Retourne les périodes de l’organisation courante avec filtre `status` et pagination keyset. Tri : `periodFrom DESC, id DESC`.
 */
export type AccountingPeriodsControllerListResponse =
  O['AccountingPeriodsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AccountPlansController
// ─────────────────────────────────────────────────────────────
// GET /v1/ledger/accounts/plans/catalog
/**
 * Paramètres de requête de GET /v1/ledger/accounts/plans/catalog.
 *
 * Lister les plans validés avant la création d’une organisation
 *
 * Lecture authentifiée du catalogue de plans : le pays fourni doit correspondre au pays du plan ou le plan doit être supranational. Les brouillons et plans retirés ne sont jamais retournés. Cette route ne sélectionne aucun plan et ne requiert pas de permission comptable d’organisation.
 */
export type AccountPlansControllerCatalogQuery = NonNullable<
  O['AccountPlansController_catalog']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/accounts/plans/catalog.
 *
 * Lister les plans validés avant la création d’une organisation
 *
 * Lecture authentifiée du catalogue de plans : le pays fourni doit correspondre au pays du plan ou le plan doit être supranational. Les brouillons et plans retirés ne sont jamais retournés. Cette route ne sélectionne aucun plan et ne requiert pas de permission comptable d’organisation.
 */
export type AccountPlansControllerCatalogResponse =
  O['AccountPlansController_catalog']['responses']['200']['content']['application/json'];

// GET /v1/ledger/accounts/plans/current
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/accounts/plans/current.
 *
 * Consulter le plan actuellement sélectionné
 *
 * Retourne le plan associé à l’organisation courante. Avant la sélection initiale, accountPlan vaut null.
 */
export type AccountPlansControllerCurrentResponse =
  O['AccountPlansController_current']['responses']['200']['content']['application/json'];

// GET /v1/ledger/accounts/plans
/**
 * Paramètres de requête de GET /v1/ledger/accounts/plans.
 *
 * Lister les plans comptables validés et compatibles
 *
 * Retourne une page de plans validés supranationaux ou compatibles avec le pays de l’organisation. Le filtre q cherche dans le code et le nom; limit et cursor pilotent la pagination keyset.
 */
export type AccountPlansControllerListQuery = NonNullable<
  O['AccountPlansController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/accounts/plans.
 *
 * Lister les plans comptables validés et compatibles
 *
 * Retourne une page de plans validés supranationaux ou compatibles avec le pays de l’organisation. Le filtre q cherche dans le code et le nom; limit et cursor pilotent la pagination keyset.
 */
export type AccountPlansControllerListResponse =
  O['AccountPlansController_list']['responses']['200']['content']['application/json'];

// POST /v1/ledger/accounts/plans/{planId}/select
/**
 * Paramètres de chemin de POST /v1/ledger/accounts/plans/{planId}/select.
 *
 * Sélectionner un plan comptable validé
 *
 * Affecte initialement un plan validé compatible avec le pays de l’organisation. La transaction initialise aussi les journaux standards et les correspondances suggérées des catégories. La sélection du même plan est idempotente; un plan différent ne remplace jamais l’affectation existante.
 */
export type AccountPlansControllerSelectPathParams = NonNullable<
  O['AccountPlansController_select']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/ledger/accounts/plans/{planId}/select.
 *
 * Sélectionner un plan comptable validé
 *
 * Affecte initialement un plan validé compatible avec le pays de l’organisation. La transaction initialise aussi les journaux standards et les correspondances suggérées des catégories. La sélection du même plan est idempotente; un plan différent ne remplace jamais l’affectation existante.
 */
export type AccountPlansControllerSelectHeader = NonNullable<
  O['AccountPlansController_select']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/ledger/accounts/plans/{planId}/select.
 *
 * Sélectionner un plan comptable validé
 *
 * Affecte initialement un plan validé compatible avec le pays de l’organisation. La transaction initialise aussi les journaux standards et les correspondances suggérées des catégories. La sélection du même plan est idempotente; un plan différent ne remplace jamais l’affectation existante.
 */
export type AccountPlansControllerSelectResponse =
  O['AccountPlansController_select']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AccountTransactionsController
// ─────────────────────────────────────────────────────────────
// POST /v1/treasury/account-transactions
/**
 * En-têtes de requête de POST /v1/treasury/account-transactions.
 *
 * Saisit un mouvement non rapproché
 */
export type AccountTransactionsControllerCreateHeader = NonNullable<
  O['AccountTransactionsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/treasury/account-transactions.
 *
 * Saisit un mouvement non rapproché
 */
export type AccountTransactionsControllerCreateBody = NonNullable<
  O['AccountTransactionsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/treasury/account-transactions.
 *
 * Saisit un mouvement non rapproché
 */
export type AccountTransactionsControllerCreateResponse =
  O['AccountTransactionsController_create']['responses']['201']['content']['application/json'];

// GET /v1/treasury/account-transactions/{id}
/**
 * Paramètres de chemin de GET /v1/treasury/account-transactions/{id}.
 *
 * Détail d’un mouvement de trésorerie
 */
export type AccountTransactionsControllerGetPathParams = NonNullable<
  O['AccountTransactionsController_get']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/account-transactions/{id}.
 *
 * Détail d’un mouvement de trésorerie
 */
export type AccountTransactionsControllerGetResponse =
  O['AccountTransactionsController_get']['responses']['200']['content']['application/json'];

// POST /v1/treasury/account-transactions/{id}/ignore
/**
 * Paramètres de chemin de POST /v1/treasury/account-transactions/{id}/ignore.
 *
 * Exclut un mouvement du rapprochement
 */
export type AccountTransactionsControllerIgnorePathParams = NonNullable<
  O['AccountTransactionsController_ignore']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/treasury/account-transactions/{id}/ignore.
 *
 * Exclut un mouvement du rapprochement
 */
export type AccountTransactionsControllerIgnoreHeader = NonNullable<
  O['AccountTransactionsController_ignore']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/treasury/account-transactions/{id}/ignore.
 *
 * Exclut un mouvement du rapprochement
 */
export type AccountTransactionsControllerIgnoreResponse =
  O['AccountTransactionsController_ignore']['responses']['200']['content']['application/json'];

// GET /v1/treasury/account-transactions
/**
 * Paramètres de requête de GET /v1/treasury/account-transactions.
 *
 * Liste les mouvements de trésorerie
 */
export type AccountTransactionsControllerListQuery = NonNullable<
  O['AccountTransactionsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/account-transactions.
 *
 * Liste les mouvements de trésorerie
 */
export type AccountTransactionsControllerListResponse =
  O['AccountTransactionsController_list']['responses']['200']['content']['application/json'];

// POST /v1/treasury/account-transactions/{id}/match
/**
 * Paramètres de chemin de POST /v1/treasury/account-transactions/{id}/match.
 *
 * Confirme le rapprochement avec une écriture validée
 */
export type AccountTransactionsControllerMatchPathParams = NonNullable<
  O['AccountTransactionsController_match']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/treasury/account-transactions/{id}/match.
 *
 * Confirme le rapprochement avec une écriture validée
 */
export type AccountTransactionsControllerMatchHeader = NonNullable<
  O['AccountTransactionsController_match']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/treasury/account-transactions/{id}/match.
 *
 * Confirme le rapprochement avec une écriture validée
 */
export type AccountTransactionsControllerMatchBody = NonNullable<
  O['AccountTransactionsController_match']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/treasury/account-transactions/{id}/match.
 *
 * Confirme le rapprochement avec une écriture validée
 */
export type AccountTransactionsControllerMatchResponse =
  O['AccountTransactionsController_match']['responses']['200']['content']['application/json'];

// POST /v1/treasury/account-transactions/{id}/reopen
/**
 * Paramètres de chemin de POST /v1/treasury/account-transactions/{id}/reopen.
 *
 * Remet un mouvement rapproché ou ignoré en attente
 */
export type AccountTransactionsControllerReopenPathParams = NonNullable<
  O['AccountTransactionsController_reopen']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/treasury/account-transactions/{id}/reopen.
 *
 * Remet un mouvement rapproché ou ignoré en attente
 */
export type AccountTransactionsControllerReopenHeader = NonNullable<
  O['AccountTransactionsController_reopen']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/treasury/account-transactions/{id}/reopen.
 *
 * Remet un mouvement rapproché ou ignoré en attente
 */
export type AccountTransactionsControllerReopenResponse =
  O['AccountTransactionsController_reopen']['responses']['200']['content']['application/json'];

// POST /v1/treasury/account-transactions/{id}/match-suggestions
/**
 * Paramètres de chemin de POST /v1/treasury/account-transactions/{id}/match-suggestions.
 *
 * Propose les écritures comptables à rapprocher
 */
export type AccountTransactionsControllerSuggestMatchesPathParams = NonNullable<
  O['AccountTransactionsController_suggestMatches']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/treasury/account-transactions/{id}/match-suggestions.
 *
 * Propose les écritures comptables à rapprocher
 */
export type AccountTransactionsControllerSuggestMatchesHeader = NonNullable<
  O['AccountTransactionsController_suggestMatches']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/treasury/account-transactions/{id}/match-suggestions.
 *
 * Propose les écritures comptables à rapprocher
 */
export type AccountTransactionsControllerSuggestMatchesResponse =
  O['AccountTransactionsController_suggestMatches']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AdvanceApplicationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/invoicing/advance-applications/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invoicing/advance-applications/{id}.
 *
 * Détail
 */
export type AdvanceApplicationsControllerGetPathParams = NonNullable<
  O['AdvanceApplicationsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/invoicing/advance-applications
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invoicing/advance-applications.
 *
 * Liste
 */
export type AdvanceApplicationsControllerListQuery = NonNullable<
  O['AdvanceApplicationsController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// AppPartnerActivityController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/app-partner/activity

// ─────────────────────────────────────────────────────────────
// AppPartnerAppsController
// ─────────────────────────────────────────────────────────────
// POST /v1/me/app-partner/apps

// GET /v1/me/app-partner/apps/{id}
/**
 * Paramètres de chemin de GET /v1/me/app-partner/apps/{id}.
 *
 * Consulter une application éditeur et ses versions
 */
export type AppPartnerAppsControllerGetPathParams = NonNullable<
  O['AppPartnerAppsController_get']['parameters']['path']
>;

// GET /v1/me/app-partner/apps
/**
 * Paramètres de requête de GET /v1/me/app-partner/apps.
 *
 * Lister les applications appartenant au partenaire éditeur connecté
 */
export type AppPartnerAppsControllerListQuery = NonNullable<
  O['AppPartnerAppsController_list']['parameters']['query']
>;

// POST /v1/me/app-partner/apps/{id}/submit-review
/**
 * Paramètres de chemin de POST /v1/me/app-partner/apps/{id}/submit-review.
 *
 * Soumettre une fiche SaaS complète à la revue de la plateforme
 */
export type AppPartnerAppsControllerSubmitForReviewPathParams = NonNullable<
  O['AppPartnerAppsController_submitForReview']['parameters']['path']
>;

// PATCH /v1/me/app-partner/apps/{id}
/**
 * Paramètres de chemin de PATCH /v1/me/app-partner/apps/{id}.
 *
 * Modifier une fiche SaaS brouillon appartenant à l’éditeur courant
 */
export type AppPartnerAppsControllerUpdatePathParams = NonNullable<
  O['AppPartnerAppsController_update']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// AppPartnerIntegrationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/app-partner/integrations

// ─────────────────────────────────────────────────────────────
// AppPartnerProfileController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/app-partner

// PATCH /v1/me/app-partner

// ─────────────────────────────────────────────────────────────
// AppPartnersController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/app-partners/{id}/activate
/**
 * Paramètres de chemin de POST /v1/platform/app-partners/{id}/activate.
 *
 * Associe le compte vérifié du contact et active le partenaire
 */
export type AppPartnersControllerActivatePathParams = NonNullable<
  O['AppPartnersController_activate']['parameters']['path']
>;

// POST /v1/platform/app-partners

// DELETE /v1/platform/app-partners/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/app-partners/{id}.
 *
 * Supprime un profil partenaire en attente et son compte d’invitation non revendiqué
 */
export type AppPartnersControllerDeletePendingPathParams = NonNullable<
  O['AppPartnersController_deletePending']['parameters']['path']
>;

// GET /v1/platform/app-partners/{id}
/**
 * Paramètres de chemin de GET /v1/platform/app-partners/{id}.
 *
 * Consulter la fiche détaillée d’un partenaire éditeur
 */
export type AppPartnersControllerGetPathParams = NonNullable<
  O['AppPartnersController_get']['parameters']['path']
>;

// GET /v1/platform/app-partners/{id}/invitation-delivery
/**
 * Paramètres de chemin de GET /v1/platform/app-partners/{id}/invitation-delivery.
 *
 * Consulter le statut sans contenu sensible du dernier email d’invitation
 */
export type AppPartnersControllerInvitationDeliveryPathParams = NonNullable<
  O['AppPartnersController_invitationDelivery']['parameters']['path']
>;

// POST /v1/platform/app-partners/{id}/invite
/**
 * Paramètres de chemin de POST /v1/platform/app-partners/{id}/invite.
 *
 * Lie le compte éditeur et envoie un lien sécurisé de vérification et de définition du mot de passe
 */
export type AppPartnersControllerInvitePathParams = NonNullable<
  O['AppPartnersController_invite']['parameters']['path']
>;

// GET /v1/platform/app-partners
/**
 * Paramètres de requête de GET /v1/platform/app-partners.
 *
 * Liste les profils partenaires éditeurs SaaS
 */
export type AppPartnersControllerListQuery = NonNullable<
  O['AppPartnersController_list']['parameters']['query']
>;

// GET /v1/platform/app-partners/{id}/apps
/**
 * Paramètres de chemin de GET /v1/platform/app-partners/{id}/apps.
 *
 * Lister les fiches et versions d’un partenaire éditeur
 */
export type AppPartnersControllerListAppsPathParams = NonNullable<
  O['AppPartnersController_listApps']['parameters']['path']
>;

// POST /v1/platform/app-partners/{id}/apps/{appId}/review
/**
 * Paramètres de chemin de POST /v1/platform/app-partners/{id}/apps/{appId}/review.
 *
 * Approuver et publier une fiche en revue ou la renvoyer au brouillon
 */
export type AppPartnersControllerReviewAppPathParams = NonNullable<
  O['AppPartnersController_reviewApp']['parameters']['path']
>;

// POST /v1/platform/app-partners/{id}/suspend
/**
 * Paramètres de chemin de POST /v1/platform/app-partners/{id}/suspend.
 *
 * Suspend un partenaire actif
 */
export type AppPartnersControllerSuspendPathParams = NonNullable<
  O['AppPartnersController_suspend']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// AppPlatformAdminController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/app-platform/app-credentials/{id}
/**
 * Paramètres de chemin de GET /v1/platform/app-platform/app-credentials/{id}.
 *
 * Consulter les métadonnées d’un identifiant sans relire son secret
 */
export type AppPlatformAdminControllerGetCredentialPathParams = NonNullable<
  O['AppPlatformAdminController_getCredential']['parameters']['path']
>;

// GET /v1/platform/app-platform/app-listings/{id}
/**
 * Paramètres de chemin de GET /v1/platform/app-platform/app-listings/{id}.
 *
 * Consulter une fiche et ses versions et identifiants non secrets
 */
export type AppPlatformAdminControllerGetListingPathParams = NonNullable<
  O['AppPlatformAdminController_getListing']['parameters']['path']
>;

// GET /v1/platform/app-platform/app-versions/{id}
/**
 * Paramètres de chemin de GET /v1/platform/app-platform/app-versions/{id}.
 *
 * Consulter les détails d’une version
 */
export type AppPlatformAdminControllerGetVersionPathParams = NonNullable<
  O['AppPlatformAdminController_getVersion']['parameters']['path']
>;

// GET /v1/platform/app-platform/app-credentials
/**
 * Paramètres de requête de GET /v1/platform/app-platform/app-credentials.
 *
 * Lister les identifiants OAuth sans leurs secrets
 */
export type AppPlatformAdminControllerListCredentialsQuery = NonNullable<
  O['AppPlatformAdminController_listCredentials']['parameters']['query']
>;

// GET /v1/platform/app-platform/app-listings
/**
 * Paramètres de requête de GET /v1/platform/app-platform/app-listings.
 *
 * Lister les fiches d’applications de la plateforme
 */
export type AppPlatformAdminControllerListListingsQuery = NonNullable<
  O['AppPlatformAdminController_listListings']['parameters']['query']
>;

// GET /v1/platform/app-platform/app-versions
/**
 * Paramètres de requête de GET /v1/platform/app-platform/app-versions.
 *
 * Lister les versions enregistrées des applications
 */
export type AppPlatformAdminControllerListVersionsQuery = NonNullable<
  O['AppPlatformAdminController_listVersions']['parameters']['query']
>;

// POST /v1/platform/app-platform/app-listings/{id}/review
/**
 * Paramètres de chemin de POST /v1/platform/app-platform/app-listings/{id}/review.
 *
 * Approuver et publier une fiche en revue ou la renvoyer au brouillon
 */
export type AppPlatformAdminControllerReviewPathParams = NonNullable<
  O['AppPlatformAdminController_review']['parameters']['path']
>;

// POST /v1/platform/app-platform/app-listings/{id}/suspend
/**
 * Paramètres de chemin de POST /v1/platform/app-platform/app-listings/{id}/suspend.
 *
 * Suspendre une fiche publique actuellement publiée
 */
export type AppPlatformAdminControllerSuspendPathParams = NonNullable<
  O['AppPlatformAdminController_suspend']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// AttributesController
// ─────────────────────────────────────────────────────────────
// DELETE /v1/marketplace/catalog-items/{itemId}/attributes/{definitionId}
/**
 * Paramètres de chemin de DELETE /v1/marketplace/catalog-items/{itemId}/attributes/{definitionId}.
 *
 * Supprimer la valeur d'un attribut d'article
 */
export type AttributesControllerDeleteValuePathParams = NonNullable<
  O['AttributesController_deleteValue']['parameters']['path']
>;

// GET /v1/marketplace/product-types/{code}/attribute-definitions
/**
 * Paramètres de requête de GET /v1/marketplace/product-types/{code}/attribute-definitions.
 *
 * Lister les définitions actives d’un type de produit
 */
export type AttributesControllerListDefinitionsQuery = NonNullable<
  O['AttributesController_listDefinitions']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/marketplace/product-types/{code}/attribute-definitions.
 *
 * Lister les définitions actives d’un type de produit
 */
export type AttributesControllerListDefinitionsPathParams = NonNullable<
  O['AttributesController_listDefinitions']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/product-types/{code}/attribute-definitions.
 *
 * Lister les définitions actives d’un type de produit
 */
export type AttributesControllerListDefinitionsResponse =
  O['AttributesController_listDefinitions']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/catalog-items/{itemId}/attributes
/**
 * Paramètres de chemin de GET /v1/marketplace/catalog-items/{itemId}/attributes.
 *
 * Lister les valeurs d'attributs d'un article
 *
 * Retourne les valeurs enregistrées pour l'article de l'organisation courante. Les définitions associées sont globales au type de produit.
 */
export type AttributesControllerListValuesForItemPathParams = NonNullable<
  O['AttributesController_listValuesForItem']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/catalog-items/{itemId}/attributes.
 *
 * Lister les valeurs d'attributs d'un article
 *
 * Retourne les valeurs enregistrées pour l'article de l'organisation courante. Les définitions associées sont globales au type de produit.
 */
export type AttributesControllerListValuesForItemResponse =
  O['AttributesController_listValuesForItem']['responses']['200']['content']['application/json'];

// PUT /v1/marketplace/catalog-items/{itemId}/attributes/{definitionId}
/**
 * Paramètres de chemin de PUT /v1/marketplace/catalog-items/{itemId}/attributes/{definitionId}.
 *
 * Enregistrer la valeur d'un attribut d'article
 *
 * Vérifie que la définition appartient au type de produit de l'article et que la valeur respecte son type et ses valeurs possibles.
 */
export type AttributesControllerUpsertValuePathParams = NonNullable<
  O['AttributesController_upsertValue']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PUT /v1/marketplace/catalog-items/{itemId}/attributes/{definitionId}.
 *
 * Enregistrer la valeur d'un attribut d'article
 *
 * Vérifie que la définition appartient au type de produit de l'article et que la valeur respecte son type et ses valeurs possibles.
 */
export type AttributesControllerUpsertValueBody = NonNullable<
  O['AttributesController_upsertValue']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PUT /v1/marketplace/catalog-items/{itemId}/attributes/{definitionId}.
 *
 * Enregistrer la valeur d'un attribut d'article
 *
 * Vérifie que la définition appartient au type de produit de l'article et que la valeur respecte son type et ses valeurs possibles.
 */
export type AttributesControllerUpsertValueResponse =
  O['AttributesController_upsertValue']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// AuthController
// ─────────────────────────────────────────────────────────────
// POST /v1/auth/contact-change/cancel
/**
 * Corps JSON de la requête de POST /v1/auth/contact-change/cancel.
 *
 * Annuler un changement de contact en attente (mode public)
 *
 * Annule un changement de contact en attente identifié par le `cancelToken` HMAC reçu dans le lien `{{cancelUrl}}` du mail de notification à l’ancien contact. **Idempotent** — un rejeu ou un clic après expiration renvoie `cancelled: false` (pas d’erreur). Endpoint `@Public()` — aucune session requise (le token signé, TTL 24 h, est la preuve).
 */
export type AuthControllerContactChangeCancelEndpointBody = NonNullable<
  O['AuthController_contactChangeCancelEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/contact-change/cancel.
 *
 * Annuler un changement de contact en attente (mode public)
 *
 * Annule un changement de contact en attente identifié par le `cancelToken` HMAC reçu dans le lien `{{cancelUrl}}` du mail de notification à l’ancien contact. **Idempotent** — un rejeu ou un clic après expiration renvoie `cancelled: false` (pas d’erreur). Endpoint `@Public()` — aucune session requise (le token signé, TTL 24 h, est la preuve).
 *
 * `cancelled: true` si un changement en attente a été annulé, `cancelled: false` si aucun changement n’était en attente (déjà confirmé, déjà annulé, ou expiré — idempotent).
 */
export type AuthControllerContactChangeCancelEndpointResponse =
  O['AuthController_contactChangeCancelEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/contact-change/verify
/**
 * Corps JSON de la requête de POST /v1/auth/contact-change/verify.
 *
 * Vérifier le token de changement de contact (mode public)
 *
 * Étape 2 du flow de changement de contact — mode token (clic depuis le mail). Vérifie le `changeToken` HMAC reçu dans le lien `{{verifyUrl}}`, consomme le challenge, applique le changement ET révoque TOUTES les sessions de l’utilisateur. Endpoint `@Public()` — aucune session requise (le token est la preuve d’identité). Pour le mode saisie manuelle du code, voir `POST /v1/me/contact-change/verify`.
 */
export type AuthControllerContactChangeVerifyByTokenEndpointBody = NonNullable<
  O['AuthController_contactChangeVerifyByTokenEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/contact-change/verify.
 *
 * Vérifier le token de changement de contact (mode public)
 *
 * Étape 2 du flow de changement de contact — mode token (clic depuis le mail). Vérifie le `changeToken` HMAC reçu dans le lien `{{verifyUrl}}`, consomme le challenge, applique le changement ET révoque TOUTES les sessions de l’utilisateur. Endpoint `@Public()` — aucune session requise (le token est la preuve d’identité). Pour le mode saisie manuelle du code, voir `POST /v1/me/contact-change/verify`.
 *
 * Changement appliqué, toutes les sessions révoquées, mail de confirmation envoyé à l’ancien contact (best-effort).
 */
export type AuthControllerContactChangeVerifyByTokenEndpointResponse =
  O['AuthController_contactChangeVerifyByTokenEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/login/{slug}
/**
 * Paramètres de chemin de POST /v1/auth/login/{slug}.
 *
 * Connexion depuis le landing d’une organisation
 *
 * Équivalent de `POST /v1/auth/login`, contextualisé par le slug. Si TOTP enrôlé → 401 `auth.mfa_required` + `challengeToken`. Retourne `needsOnboarding = true` si ni staff ni client.
 */
export type AuthControllerLoginByOrgEndpointPathParams = NonNullable<
  O['AuthController_loginByOrgEndpoint']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/auth/login/{slug}.
 *
 * Connexion depuis le landing d’une organisation
 *
 * Équivalent de `POST /v1/auth/login`, contextualisé par le slug. Si TOTP enrôlé → 401 `auth.mfa_required` + `challengeToken`. Retourne `needsOnboarding = true` si ni staff ni client.
 */
export type AuthControllerLoginByOrgEndpointHeader = NonNullable<
  O['AuthController_loginByOrgEndpoint']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/auth/login/{slug}.
 *
 * Connexion depuis le landing d’une organisation
 *
 * Équivalent de `POST /v1/auth/login`, contextualisé par le slug. Si TOTP enrôlé → 401 `auth.mfa_required` + `challengeToken`. Retourne `needsOnboarding = true` si ni staff ni client.
 */
export type AuthControllerLoginByOrgEndpointBody = NonNullable<
  O['AuthController_loginByOrgEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/login/{slug}.
 *
 * Connexion depuis le landing d’une organisation
 *
 * Équivalent de `POST /v1/auth/login`, contextualisé par le slug. Si TOTP enrôlé → 401 `auth.mfa_required` + `challengeToken`. Retourne `needsOnboarding = true` si ni staff ni client.
 *
 * Connexion réussie — cookie httpOnly posé avec contexte org.
 */
export type AuthControllerLoginByOrgEndpointResponse =
  O['AuthController_loginByOrgEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/login
/**
 * En-têtes de requête de POST /v1/auth/login.
 *
 * Connexion
 *
 * Email OU téléphone + mot de passe. Si un TOTP est enrôlé, retourne 401 `auth.mfa_required` + `challengeToken` (le client appelle `POST /v1/auth/mfa/challenge`). En cas de succès, pose un cookie httpOnly.
 */
export type AuthControllerLoginEndpointHeader = NonNullable<
  O['AuthController_loginEndpoint']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/auth/login.
 *
 * Connexion
 *
 * Email OU téléphone + mot de passe. Si un TOTP est enrôlé, retourne 401 `auth.mfa_required` + `challengeToken` (le client appelle `POST /v1/auth/mfa/challenge`). En cas de succès, pose un cookie httpOnly.
 */
export type AuthControllerLoginEndpointBody = NonNullable<
  O['AuthController_loginEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/login.
 *
 * Connexion
 *
 * Email OU téléphone + mot de passe. Si un TOTP est enrôlé, retourne 401 `auth.mfa_required` + `challengeToken` (le client appelle `POST /v1/auth/mfa/challenge`). En cas de succès, pose un cookie httpOnly.
 *
 * Connexion réussie — cookie httpOnly posé.
 */
export type AuthControllerLoginEndpointResponse =
  O['AuthController_loginEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/logout
/**
 * Corps JSON de la requête de POST /v1/auth/logout.
 *
 * Déconnexion
 *
 * Révoque la session courante et supprime le cookie. Idempotent — toujours 200, même si la session était déjà révoquée.
 */
export type AuthControllerLogoutEndpointBody = NonNullable<
  O['AuthController_logoutEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/logout.
 *
 * Déconnexion
 *
 * Révoque la session courante et supprime le cookie. Idempotent — toujours 200, même si la session était déjà révoquée.
 *
 * Session révoquée (ou déjà révoquée).
 */
export type AuthControllerLogoutEndpointResponse =
  O['AuthController_logoutEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/mfa/challenge
/**
 * En-têtes de requête de POST /v1/auth/mfa/challenge.
 *
 * Second facteur (TOTP ou recovery code)
 *
 * Consomme le `challengeToken` du 401 `auth.mfa_required`, vérifie le code TOTP/recovery, pose le cookie de session.
 */
export type AuthControllerMfaChallengeEndpointHeader = NonNullable<
  O['AuthController_mfaChallengeEndpoint']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/auth/mfa/challenge.
 *
 * Second facteur (TOTP ou recovery code)
 *
 * Consomme le `challengeToken` du 401 `auth.mfa_required`, vérifie le code TOTP/recovery, pose le cookie de session.
 */
export type AuthControllerMfaChallengeEndpointBody = NonNullable<
  O['AuthController_mfaChallengeEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/mfa/challenge.
 *
 * Second facteur (TOTP ou recovery code)
 *
 * Consomme le `challengeToken` du 401 `auth.mfa_required`, vérifie le code TOTP/recovery, pose le cookie de session.
 *
 * Second facteur validé — cookie httpOnly posé.
 */
export type AuthControllerMfaChallengeEndpointResponse =
  O['AuthController_mfaChallengeEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/password-reset/confirm
/**
 * Corps JSON de la requête de POST /v1/auth/password-reset/confirm.
 *
 * Confirmer un reset de mot de passe
 *
 * Étape 3 du flow password-reset (3 étapes). Vérifie le `resetToken` retourné par `/password-reset/verify-code`, applique la politique sur le nouveau mot de passe, hashe, et révoque toutes les sessions de l’utilisateur.
 */
export type AuthControllerPasswordResetConfirmEndpointBody = NonNullable<
  O['AuthController_passwordResetConfirmEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/password-reset/confirm.
 *
 * Confirmer un reset de mot de passe
 *
 * Étape 3 du flow password-reset (3 étapes). Vérifie le `resetToken` retourné par `/password-reset/verify-code`, applique la politique sur le nouveau mot de passe, hashe, et révoque toutes les sessions de l’utilisateur.
 *
 * Mot de passe mis à jour, sessions révoquées.
 */
export type AuthControllerPasswordResetConfirmEndpointResponse =
  O['AuthController_passwordResetConfirmEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/password-reset/request
/**
 * Corps JSON de la requête de POST /v1/auth/password-reset/request.
 *
 * Demander un reset de mot de passe
 *
 * Met en file un code si le compte peut réinitialiser son mot de passe. Un compte en attente reçoit d’abord un code de vérification de contact. Le champ nextStep guide la suite du parcours. Les comptes sans mot de passe retournent 401 auth.password_login_unavailable.
 */
export type AuthControllerPasswordResetRequestEndpointBody = NonNullable<
  O['AuthController_passwordResetRequestEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/password-reset/request.
 *
 * Demander un reset de mot de passe
 *
 * Met en file un code si le compte peut réinitialiser son mot de passe. Un compte en attente reçoit d’abord un code de vérification de contact. Le champ nextStep guide la suite du parcours. Les comptes sans mot de passe retournent 401 auth.password_login_unavailable.
 *
 * Réponse uniforme avec dates indicatives et étape suivante. Un compte en attente reçoit un code de vérification de contact avant le reset.
 */
export type AuthControllerPasswordResetRequestEndpointResponse =
  O['AuthController_passwordResetRequestEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/password-reset/resend-code
/**
 * Corps JSON de la requête de POST /v1/auth/password-reset/resend-code.
 *
 * Renvoyer un code de reset de mot de passe
 *
 * Étape 1bis du flow password-reset. Redemande un nouveau code OTP pour vérifier un compte en attente ou réinitialiser le mot de passe d’un compte actif. **Anti-énumération stricte** : 200 même si le compte est inconnu ou qu’aucun challenge actif n’existe. Pour un reset actif, chaque demande éligible met un nouveau code en file sans invalider les codes récents; un compte en attente garde le cooldown signup.
 */
export type AuthControllerPasswordResetResendEndpointBody = NonNullable<
  O['AuthController_passwordResetResendEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/password-reset/resend-code.
 *
 * Renvoyer un code de reset de mot de passe
 *
 * Étape 1bis du flow password-reset. Redemande un nouveau code OTP pour vérifier un compte en attente ou réinitialiser le mot de passe d’un compte actif. **Anti-énumération stricte** : 200 même si le compte est inconnu ou qu’aucun challenge actif n’existe. Pour un reset actif, chaque demande éligible met un nouveau code en file sans invalider les codes récents; un compte en attente garde le cooldown signup.
 *
 * Réponse uniforme avec les échéances indicatives du code et du prochain renvoi. Une demande de livraison est enregistrée pour chaque demande de reset éligible; le parcours signup conserve son cooldown. `resendAvailableAt` (ISO 8601) pilote le countdown du bouton « Renvoyer ».
 */
export type AuthControllerPasswordResetResendEndpointResponse =
  O['AuthController_passwordResetResendEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/password-reset/verify-code
/**
 * Corps JSON de la requête de POST /v1/auth/password-reset/verify-code.
 *
 * Vérifier un code de reset de mot de passe
 *
 * Étape 2 du flow password-reset (3 étapes). Vérifie le code à 6 chiffres et retourne un `resetToken` (HMAC signé, TTL 10 min) à utiliser dans `POST /v1/auth/password-reset/confirm`. **Ne modifie PAS le mot de passe.** Anti-énumération stricte : compte inconnu et code faux renvoient la même erreur.
 */
export type AuthControllerPasswordResetVerifyCodeEndpointBody = NonNullable<
  O['AuthController_passwordResetVerifyCodeEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/password-reset/verify-code.
 *
 * Vérifier un code de reset de mot de passe
 *
 * Étape 2 du flow password-reset (3 étapes). Vérifie le code à 6 chiffres et retourne un `resetToken` (HMAC signé, TTL 10 min) à utiliser dans `POST /v1/auth/password-reset/confirm`. **Ne modifie PAS le mot de passe.** Anti-énumération stricte : compte inconnu et code faux renvoient la même erreur.
 *
 * Code valide — `resetToken` émis (à transmettre à l’étape 3).
 */
export type AuthControllerPasswordResetVerifyCodeEndpointResponse =
  O['AuthController_passwordResetVerifyCodeEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/password-reset/verify-link
/**
 * Corps JSON de la requête de POST /v1/auth/password-reset/verify-link.
 *
 * Valider un lien de réinitialisation signé
 *
 * Consomme le challenge password_reset lié au jeton et retourne le resetToken de l’étape finale.
 */
export type AuthControllerPasswordResetVerifyLinkEndpointBody = NonNullable<
  O['AuthController_passwordResetVerifyLinkEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/password-reset/verify-link.
 *
 * Valider un lien de réinitialisation signé
 *
 * Consomme le challenge password_reset lié au jeton et retourne le resetToken de l’étape finale.
 */
export type AuthControllerPasswordResetVerifyLinkEndpointResponse =
  O['AuthController_passwordResetVerifyLinkEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/refresh
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/refresh.
 *
 * Rafraîchir la session
 *
 * Prolonge la durée de vie de la session en ROTANT le token. L’ancien cookie `guc_session` devient invalide. Une session expirée peut être récupérée pendant 7 jours si elle n’a pas été révoquée.
 *
 * Session rafraîchie — nouveau cookie httpOnly posé.
 */
export type AuthControllerRefreshEndpointResponse =
  O['AuthController_refreshEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/register
/**
 * Corps JSON de la requête de POST /v1/auth/register.
 *
 * Inscription
 *
 * Crée un compte en `pending_verification`, enregistre les 2 consentements obligatoires et met en file la livraison du code de vérification.
 */
export type AuthControllerRegisterEndpointBody = NonNullable<
  O['AuthController_registerEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/auth/register.
 *
 * Inscription
 *
 * Crée un compte en `pending_verification`, enregistre les 2 consentements obligatoires et met en file la livraison du code de vérification.
 *
 * Compte créé et demande de livraison du code enregistrée durablement.
 */
export type AuthControllerRegisterEndpointResponse =
  O['AuthController_registerEndpoint']['responses']['201']['content']['application/json'];

// POST /v1/auth/register/{slug}
/**
 * Paramètres de chemin de POST /v1/auth/register/{slug}.
 *
 * Inscription depuis le landing d’une organisation
 *
 * Crée un compte `pending_verification` et une `business_party` liée à l’organisation. Ne pose pas de cookie.
 */
export type AuthControllerRegisterForOrgEndpointPathParams = NonNullable<
  O['AuthController_registerForOrgEndpoint']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/auth/register/{slug}.
 *
 * Inscription depuis le landing d’une organisation
 *
 * Crée un compte `pending_verification` et une `business_party` liée à l’organisation. Ne pose pas de cookie.
 */
export type AuthControllerRegisterForOrgEndpointBody = NonNullable<
  O['AuthController_registerForOrgEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/auth/register/{slug}.
 *
 * Inscription depuis le landing d’une organisation
 *
 * Crée un compte `pending_verification` et une `business_party` liée à l’organisation. Ne pose pas de cookie.
 *
 * Compte et business_party créés — demande de livraison du code enregistrée.
 */
export type AuthControllerRegisterForOrgEndpointResponse =
  O['AuthController_registerForOrgEndpoint']['responses']['201']['content']['application/json'];

// POST /v1/auth/verification-link/status
/**
 * Corps JSON de la requête de POST /v1/auth/verification-link/status.
 *
 * Consulter la validation d’un lien sur un autre appareil
 *
 * Retourne uniquement un booléen pour le watchId opaque émis avec la demande de code. Ne révèle aucun détail de compte.
 */
export type AuthControllerVerificationLinkStatusEndpointBody = NonNullable<
  O['AuthController_verificationLinkStatusEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/verification-link/status.
 *
 * Consulter la validation d’un lien sur un autre appareil
 *
 * Retourne uniquement un booléen pour le watchId opaque émis avec la demande de code. Ne révèle aucun détail de compte.
 */
export type AuthControllerVerificationLinkStatusEndpointResponse =
  O['AuthController_verificationLinkStatusEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/verify
/**
 * Corps JSON de la requête de POST /v1/auth/verify.
 *
 * Vérifier un code de contact
 *
 * Consomme le challenge `signup` (ou `contact_change`) et active le compte si `pending_verification`. Ne crée pas de session.
 */
export type AuthControllerVerifyEndpointBody = NonNullable<
  O['AuthController_VerifyEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/verify.
 *
 * Vérifier un code de contact
 *
 * Consomme le challenge `signup` (ou `contact_change`) et active le compte si `pending_verification`. Ne crée pas de session.
 *
 * Contact vérifié — compte activé si nécessaire.
 */
export type AuthControllerVerifyEndpointResponse =
  O['AuthController_VerifyEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/verify/link
/**
 * Corps JSON de la requête de POST /v1/auth/verify/link.
 *
 * Vérifier un compte avec un lien signé
 *
 * Consomme un jeton HMAC lié au challenge signup actif. Le code OTP ne figure pas dans l’URL.
 */
export type AuthControllerVerifyLinkEndpointBody = NonNullable<
  O['AuthController_VerifyLinkEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/verify/link.
 *
 * Vérifier un compte avec un lien signé
 *
 * Consomme un jeton HMAC lié au challenge signup actif. Le code OTP ne figure pas dans l’URL.
 */
export type AuthControllerVerifyLinkEndpointResponse =
  O['AuthController_VerifyLinkEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/auth/verify/resend
/**
 * Corps JSON de la requête de POST /v1/auth/verify/resend.
 *
 * Renvoyer un code de vérification de contact
 *
 * Redemande un nouveau code OTP `signup` / `contact_change` pour un contact déjà en attente de vérification. Utilise le même endpoint que `POST /v1/auth/verify` mais SANS le code. Rate-limited : 429 `auth.resend_too_early` si trop tôt. Ancien challenge invalidé — seul le nouveau code est valide.
 */
export type AuthControllerVerifyResendEndpointBody = NonNullable<
  O['AuthController_VerifyResendEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/verify/resend.
 *
 * Renvoyer un code de vérification de contact
 *
 * Redemande un nouveau code OTP `signup` / `contact_change` pour un contact déjà en attente de vérification. Utilise le même endpoint que `POST /v1/auth/verify` mais SANS le code. Rate-limited : 429 `auth.resend_too_early` si trop tôt. Ancien challenge invalidé — seul le nouveau code est valide.
 *
 * Demande de livraison du nouveau code enregistrée — `resendAvailableAt` (ISO 8601) pour piloter le countdown du bouton « Renvoyer ».
 */
export type AuthControllerVerifyResendEndpointResponse =
  O['AuthController_VerifyResendEndpoint']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// BusinessPartiesController
// ─────────────────────────────────────────────────────────────
// DELETE /v1/accounting/business-parties/{id}
/**
 * Paramètres de chemin de DELETE /v1/accounting/business-parties/{id}.
 *
 * Archiver un tiers (soft-delete)
 *
 * Archive le tiers (`archived_at = now()`). Le tiers reste lisible en base (FK historiques préservées) mais est exclu de `list` par défaut. Opération TERMINALE en V1 (pas d’unarchive).
 */
export type BusinessPartiesControllerArchivePathParams = NonNullable<
  O['BusinessPartiesController_archive']['parameters']['path']
>;

// POST /v1/accounting/business-parties
/**
 * Corps JSON de la requête de POST /v1/accounting/business-parties.
 *
 * Créer un tiers (client / fournisseur)
 *
 * Ajoute un tiers `manual` (sans compte lié). Au moins un de `isCustomer` / `isSupplier` doit être vrai. `taxIdentifier` et `taxIdentifierScheme` vont par paire.
 */
export type BusinessPartiesControllerCreateBody = NonNullable<
  O['BusinessPartiesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/accounting/business-parties.
 *
 * Créer un tiers (client / fournisseur)
 *
 * Ajoute un tiers `manual` (sans compte lié). Au moins un de `isCustomer` / `isSupplier` doit être vrai. `taxIdentifier` et `taxIdentifierScheme` vont par paire.
 */
export type BusinessPartiesControllerCreateResponse =
  O['BusinessPartiesController_create']['responses']['201']['content']['application/json'];

// GET /v1/accounting/business-parties/{id}
/**
 * Paramètres de chemin de GET /v1/accounting/business-parties/{id}.
 *
 * Détail d’un tiers
 *
 * Retourne le tiers identifié par `:id` (tous les champs métier, y compris nullables pour la traçabilité). Inclut les tiers archivés.
 */
export type BusinessPartiesControllerFindByIdPathParams = NonNullable<
  O['BusinessPartiesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/business-parties/{id}.
 *
 * Détail d’un tiers
 *
 * Retourne le tiers identifié par `:id` (tous les champs métier, y compris nullables pour la traçabilité). Inclut les tiers archivés.
 */
export type BusinessPartiesControllerFindByIdResponse =
  O['BusinessPartiesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/accounting/business-parties
/**
 * Paramètres de requête de GET /v1/accounting/business-parties.
 *
 * Liste paginée des tiers (clients / fournisseurs)
 *
 * Retourne les tiers de l’organisation courante avec filtres (`isCustomer`, `isSupplier`, `includeArchived`, `hasUser`, `q`, `countryCode`) et pagination keyset. Tri : `createdAt DESC, id DESC`. Les tiers archivés sont exclus par défaut (`includeArchived=false`).
 */
export type BusinessPartiesControllerListQuery = NonNullable<
  O['BusinessPartiesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/business-parties.
 *
 * Liste paginée des tiers (clients / fournisseurs)
 *
 * Retourne les tiers de l’organisation courante avec filtres (`isCustomer`, `isSupplier`, `includeArchived`, `hasUser`, `q`, `countryCode`) et pagination keyset. Tri : `createdAt DESC, id DESC`. Les tiers archivés sont exclus par défaut (`includeArchived=false`).
 */
export type BusinessPartiesControllerListResponse =
  O['BusinessPartiesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/accounting/business-parties/{id}
/**
 * Paramètres de chemin de PATCH /v1/accounting/business-parties/{id}.
 *
 * Mettre à jour un tiers
 *
 * Patch partiel. Si `rowVersion` est fourni dans le body, applique un verrou optimiste (WHERE row_version = $N) — 409 si la version a changé entre-temps. Sinon last-write-wins. Body vide accepté (idempotent).
 */
export type BusinessPartiesControllerUpdatePathParams = NonNullable<
  O['BusinessPartiesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/accounting/business-parties/{id}.
 *
 * Mettre à jour un tiers
 *
 * Patch partiel. Si `rowVersion` est fourni dans le body, applique un verrou optimiste (WHERE row_version = $N) — 409 si la version a changé entre-temps. Sinon last-write-wins. Body vide accepté (idempotent).
 */
export type BusinessPartiesControllerUpdateBody = NonNullable<
  O['BusinessPartiesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/accounting/business-parties/{id}.
 *
 * Mettre à jour un tiers
 *
 * Patch partiel. Si `rowVersion` est fourni dans le body, applique un verrou optimiste (WHERE row_version = $N) — 409 si la version a changé entre-temps. Sinon last-write-wins. Body vide accepté (idempotent).
 */
export type BusinessPartiesControllerUpdateResponse =
  O['BusinessPartiesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// CapabilitiesController
// ─────────────────────────────────────────────────────────────
// POST /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities
/**
 * Paramètres de chemin de POST /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities.
 *
 * Créer une capacité pour une connexion
 *
 * Configure une capacité de catalogue pour la connexion. Le mode, l’environnement et la confirmation de connexion sont validés avant insertion et par le trigger SQL.
 */
export type CapabilitiesControllerCreatePathParams = NonNullable<
  O['CapabilitiesController_create']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities.
 *
 * Créer une capacité pour une connexion
 *
 * Configure une capacité de catalogue pour la connexion. Le mode, l’environnement et la confirmation de connexion sont validés avant insertion et par le trigger SQL.
 */
export type CapabilitiesControllerCreateHeader = NonNullable<
  O['CapabilitiesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities.
 *
 * Créer une capacité pour une connexion
 *
 * Configure une capacité de catalogue pour la connexion. Le mode, l’environnement et la confirmation de connexion sont validés avant insertion et par le trigger SQL.
 *
 * Type de capacité et paramètres d’exécution.
 */
export type CapabilitiesControllerCreateBody = NonNullable<
  O['CapabilitiesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities.
 *
 * Créer une capacité pour une connexion
 *
 * Configure une capacité de catalogue pour la connexion. Le mode, l’environnement et la confirmation de connexion sont validés avant insertion et par le trigger SQL.
 *
 * Capacité créée.
 */
export type CapabilitiesControllerCreateResponse =
  O['CapabilitiesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}
/**
 * Paramètres de chemin de DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Supprimer une capacité inutilisée
 *
 * Refuse les capacités actives et les capacités référencées par une route; les contraintes FK demeurent la dernière protection.
 */
export type CapabilitiesControllerDeletePathParams = NonNullable<
  O['CapabilitiesController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Supprimer une capacité inutilisée
 *
 * Refuse les capacités actives et les capacités référencées par une route; les contraintes FK demeurent la dernière protection.
 */
export type CapabilitiesControllerDeleteHeader = NonNullable<
  O['CapabilitiesController_delete']['parameters']['header']
>;

// GET /v1/integrations/capabilities/{capabilityId}
/**
 * Paramètres de chemin de GET /v1/integrations/capabilities/{capabilityId}.
 *
 * Consulter une capacité
 *
 * Retourne les paramètres de la capacité et les métadonnées non secrètes de sa connexion et de son fournisseur.
 */
export type CapabilitiesControllerFindByIdPathParams = NonNullable<
  O['CapabilitiesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/capabilities/{capabilityId}.
 *
 * Consulter une capacité
 *
 * Retourne les paramètres de la capacité et les métadonnées non secrètes de sa connexion et de son fournisseur.
 *
 * Détail de la capacité.
 */
export type CapabilitiesControllerFindByIdResponse =
  O['CapabilitiesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}
/**
 * Paramètres de chemin de GET /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Consulter une capacité de connexion
 *
 * Retourne une capacité uniquement si elle appartient à la connexion et au fournisseur du chemin.
 */
export type CapabilitiesControllerFindForConnectionPathParams = NonNullable<
  O['CapabilitiesController_findForConnection']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Consulter une capacité de connexion
 *
 * Retourne une capacité uniquement si elle appartient à la connexion et au fournisseur du chemin.
 *
 * Détail de la capacité imbriquée.
 */
export type CapabilitiesControllerFindForConnectionResponse =
  O['CapabilitiesController_findForConnection']['responses']['200']['content']['application/json'];

// GET /v1/integrations/capabilities
/**
 * Paramètres de requête de GET /v1/integrations/capabilities.
 *
 * Lister les capacités d’intégration
 *
 * Recherche les capacités par connexion, fournisseur, type, mode ou état. La pagination keyset utilise un curseur UUID opaque, car la table ne possède pas de date de création.
 */
export type CapabilitiesControllerListQuery = NonNullable<
  O['CapabilitiesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/capabilities.
 *
 * Lister les capacités d’intégration
 *
 * Recherche les capacités par connexion, fournisseur, type, mode ou état. La pagination keyset utilise un curseur UUID opaque, car la table ne possède pas de date de création.
 *
 * Page de capacités.
 */
export type CapabilitiesControllerListResponse =
  O['CapabilitiesController_list']['responses']['200']['content']['application/json'];

// GET /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities
/**
 * Paramètres de requête de GET /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities.
 *
 * Lister les capacités d’une connexion
 *
 * Retourne les capacités de la connexion seulement si elle appartient au fournisseur du chemin.
 */
export type CapabilitiesControllerListForConnectionQuery = NonNullable<
  O['CapabilitiesController_listForConnection']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities.
 *
 * Lister les capacités d’une connexion
 *
 * Retourne les capacités de la connexion seulement si elle appartient au fournisseur du chemin.
 */
export type CapabilitiesControllerListForConnectionPathParams = NonNullable<
  O['CapabilitiesController_listForConnection']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities.
 *
 * Lister les capacités d’une connexion
 *
 * Retourne les capacités de la connexion seulement si elle appartient au fournisseur du chemin.
 *
 * Page des capacités de la connexion.
 */
export type CapabilitiesControllerListForConnectionResponse =
  O['CapabilitiesController_listForConnection']['responses']['200']['content']['application/json'];

// PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}
/**
 * Paramètres de chemin de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Modifier une capacité de connexion
 *
 * Met à jour les paramètres d’exécution; le code de capacité est immuable afin de conserver la cohérence des routes qui y font référence.
 */
export type CapabilitiesControllerUpdatePathParams = NonNullable<
  O['CapabilitiesController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Modifier une capacité de connexion
 *
 * Met à jour les paramètres d’exécution; le code de capacité est immuable afin de conserver la cohérence des routes qui y font référence.
 */
export type CapabilitiesControllerUpdateHeader = NonNullable<
  O['CapabilitiesController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Modifier une capacité de connexion
 *
 * Met à jour les paramètres d’exécution; le code de capacité est immuable afin de conserver la cohérence des routes qui y font référence.
 *
 * Un ou plusieurs paramètres modifiables.
 */
export type CapabilitiesControllerUpdateBody = NonNullable<
  O['CapabilitiesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}/capabilities/{capabilityId}.
 *
 * Modifier une capacité de connexion
 *
 * Met à jour les paramètres d’exécution; le code de capacité est immuable afin de conserver la cohérence des routes qui y font référence.
 *
 * Capacité mise à jour.
 */
export type CapabilitiesControllerUpdateResponse =
  O['CapabilitiesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// CapabilityTypesController
// ─────────────────────────────────────────────────────────────
// GET /v1/integrations/capability-types/{code}
/**
 * Paramètres de chemin de GET /v1/integrations/capability-types/{code}.
 *
 * Consulter un type de capacité
 *
 * Retourne la définition du type identifié par son code, par exemple `payment.collect`.
 */
export type CapabilityTypesControllerFindByCodePathParams = NonNullable<
  O['CapabilityTypesController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/capability-types/{code}.
 *
 * Consulter un type de capacité
 *
 * Retourne la définition du type identifié par son code, par exemple `payment.collect`.
 */
export type CapabilityTypesControllerFindByCodeResponse =
  O['CapabilityTypesController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/integrations/capability-types
/**
 * Paramètres de requête de GET /v1/integrations/capability-types.
 *
 * Lister les types de capacité
 *
 * Recherche le référentiel global, filtrable par catégorie et par texte. La pagination keyset suit `code ASC`; transmettre `nextCursor` comme `cursor` pour obtenir la page suivante.
 */
export type CapabilityTypesControllerListQuery = NonNullable<
  O['CapabilityTypesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/capability-types.
 *
 * Lister les types de capacité
 *
 * Recherche le référentiel global, filtrable par catégorie et par texte. La pagination keyset suit `code ASC`; transmettre `nextCursor` comme `cursor` pour obtenir la page suivante.
 */
export type CapabilityTypesControllerListResponse =
  O['CapabilityTypesController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// CatalogItemsController
// ─────────────────────────────────────────────────────────────
// POST /v1/marketplace/catalog-items
/**
 * Corps JSON de la requête de POST /v1/marketplace/catalog-items.
 *
 * Créer un article du catalogue (produit ou service)
 *
 * Ajoute un article au catalogue. `kind` requis (product/service). `currency` requis. `unitPrice` en chaîne décimale 18,4. `sku` optionnel mais unique quand fourni.
 */
export type CatalogItemsControllerCreateBody = NonNullable<
  O['CatalogItemsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/marketplace/catalog-items.
 *
 * Créer un article du catalogue (produit ou service)
 *
 * Ajoute un article au catalogue. `kind` requis (product/service). `currency` requis. `unitPrice` en chaîne décimale 18,4. `sku` optionnel mais unique quand fourni.
 *
 * Article créé
 */
export type CatalogItemsControllerCreateResponse =
  O['CatalogItemsController_create']['responses']['201']['content']['application/json'];

// GET /v1/marketplace/catalog-items/{id}
/**
 * Paramètres de chemin de GET /v1/marketplace/catalog-items/{id}.
 *
 * Détail d’un article du catalogue (admin)
 *
 * Retourne l’article identifié par `:id` (tous les champs métier, y compris nullables). Inclut les articles désactivés (historique).
 */
export type CatalogItemsControllerFindByIdPathParams = NonNullable<
  O['CatalogItemsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/catalog-items/{id}.
 *
 * Détail d’un article du catalogue (admin)
 *
 * Retourne l’article identifié par `:id` (tous les champs métier, y compris nullables). Inclut les articles désactivés (historique).
 *
 * Article retourné
 */
export type CatalogItemsControllerFindByIdResponse =
  O['CatalogItemsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/{slug}/catalog-items/{itemSlug}
/**
 * Paramètres de chemin de GET /v1/marketplace/{slug}/catalog-items/{itemSlug}.
 *
 * Fiche publique d’un article (galerie + attributs)
 *
 * Retourne la fiche détaillée d’un article publié (galerie d’images, attributs structurés, description longue, stock). Résolu par `(orgSlug, itemSlug)`. Aucune authentification requise.
 */
export type CatalogItemsControllerFindPublicBySlugAndIdPathParams = NonNullable<
  O['CatalogItemsController_findPublicBySlugAndId']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/{slug}/catalog-items/{itemSlug}.
 *
 * Fiche publique d’un article (galerie + attributs)
 *
 * Retourne la fiche détaillée d’un article publié (galerie d’images, attributs structurés, description longue, stock). Résolu par `(orgSlug, itemSlug)`. Aucune authentification requise.
 *
 * Fiche publique complète
 */
export type CatalogItemsControllerFindPublicBySlugAndIdResponse =
  O['CatalogItemsController_findPublicBySlugAndId']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/catalog-items
/**
 * Paramètres de requête de GET /v1/marketplace/catalog-items.
 *
 * Liste paginée des articles (admin, org-scoped)
 *
 * Retourne les articles (produits et services) de l’organisation courante avec filtres (`kind`, `categoryId`, `productTypeCode`, `isActive`, `search`) et pagination keyset. `isActive` absent retourne TOUS les articles (actifs + désactivés).
 */
export type CatalogItemsControllerListQuery = NonNullable<
  O['CatalogItemsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/catalog-items.
 *
 * Liste paginée des articles (admin, org-scoped)
 *
 * Retourne les articles (produits et services) de l’organisation courante avec filtres (`kind`, `categoryId`, `productTypeCode`, `isActive`, `search`) et pagination keyset. `isActive` absent retourne TOUS les articles (actifs + désactivés).
 *
 * Liste paginée des articles
 */
export type CatalogItemsControllerListResponse =
  O['CatalogItemsController_list']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/{slug}/catalog-items
/**
 * Paramètres de requête de GET /v1/marketplace/{slug}/catalog-items.
 *
 * Liste publique des articles d’une organisation publiée
 *
 * Liste paginée des articles actifs de la vitrine d’une organisation publiée, résolue par son slug. Filtres : `categoryCode`, `productTypeCode`, `tag`, `featured`, `search`. Aucune authentification requise — lecture via `v_public_catalog_items` (filtre déjà `is_active = TRUE AND is_marketplace_public = TRUE AND closed_at IS NULL`).
 */
export type CatalogItemsControllerListPublicBySlugQuery = NonNullable<
  O['CatalogItemsController_listPublicBySlug']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/marketplace/{slug}/catalog-items.
 *
 * Liste publique des articles d’une organisation publiée
 *
 * Liste paginée des articles actifs de la vitrine d’une organisation publiée, résolue par son slug. Filtres : `categoryCode`, `productTypeCode`, `tag`, `featured`, `search`. Aucune authentification requise — lecture via `v_public_catalog_items` (filtre déjà `is_active = TRUE AND is_marketplace_public = TRUE AND closed_at IS NULL`).
 */
export type CatalogItemsControllerListPublicBySlugPathParams = NonNullable<
  O['CatalogItemsController_listPublicBySlug']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/{slug}/catalog-items.
 *
 * Liste publique des articles d’une organisation publiée
 *
 * Liste paginée des articles actifs de la vitrine d’une organisation publiée, résolue par son slug. Filtres : `categoryCode`, `productTypeCode`, `tag`, `featured`, `search`. Aucune authentification requise — lecture via `v_public_catalog_items` (filtre déjà `is_active = TRUE AND is_marketplace_public = TRUE AND closed_at IS NULL`).
 *
 * Liste paginée des articles publiés
 */
export type CatalogItemsControllerListPublicBySlugResponse =
  O['CatalogItemsController_listPublicBySlug']['responses']['200']['content']['application/json'];

// DELETE /v1/marketplace/catalog-items/{id}
/**
 * Paramètres de chemin de DELETE /v1/marketplace/catalog-items/{id}.
 *
 * Désactiver un article du catalogue (soft-disable)
 *
 * Désactive l’article (`is_active = false`). L’article reste lisible en base (factures historiques préservées) mais n’est plus proposé dans les nouvelles lignes de facture. Réversible via `PATCH { isActive: true }`.
 */
export type CatalogItemsControllerSoftDisablePathParams = NonNullable<
  O['CatalogItemsController_softDisable']['parameters']['path']
>;

// PATCH /v1/marketplace/catalog-items/{id}
/**
 * Paramètres de chemin de PATCH /v1/marketplace/catalog-items/{id}.
 *
 * Mettre à jour un article du catalogue
 *
 * Patch partiel : `sku`, `name`, `slug`, `description`, `unit`, `unitPrice`, `imageUrl`, `defaultTaxRatePercent`, `categoryId`, `productTypeCode`, `metadata`, `tags`, `isFeatured`, `stockQuantity`, `isActive`. `kind` et `currency` sont IMMUABLES (tentative → 400 par Zod `.strict()`). `isActive: true` réactive un article désactivé. Body vide accepté (idempotent).
 */
export type CatalogItemsControllerUpdatePathParams = NonNullable<
  O['CatalogItemsController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/marketplace/catalog-items/{id}.
 *
 * Mettre à jour un article du catalogue
 *
 * Patch partiel : `sku`, `name`, `slug`, `description`, `unit`, `unitPrice`, `imageUrl`, `defaultTaxRatePercent`, `categoryId`, `productTypeCode`, `metadata`, `tags`, `isFeatured`, `stockQuantity`, `isActive`. `kind` et `currency` sont IMMUABLES (tentative → 400 par Zod `.strict()`). `isActive: true` réactive un article désactivé. Body vide accepté (idempotent).
 */
export type CatalogItemsControllerUpdateBody = NonNullable<
  O['CatalogItemsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/marketplace/catalog-items/{id}.
 *
 * Mettre à jour un article du catalogue
 *
 * Patch partiel : `sku`, `name`, `slug`, `description`, `unit`, `unitPrice`, `imageUrl`, `defaultTaxRatePercent`, `categoryId`, `productTypeCode`, `metadata`, `tags`, `isFeatured`, `stockQuantity`, `isActive`. `kind` et `currency` sont IMMUABLES (tentative → 400 par Zod `.strict()`). `isActive: true` réactive un article désactivé. Body vide accepté (idempotent).
 *
 * Article mis à jour
 */
export type CatalogItemsControllerUpdateResponse =
  O['CatalogItemsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// CategoriesController
// ─────────────────────────────────────────────────────────────
// POST /v1/marketplace/global-categories
/**
 * Corps JSON de la requête de POST /v1/marketplace/global-categories.
 *
 * Créer une catégorie globale
 *
 * Ajoute une définition globale, sans organisation propriétaire. Le rôle plateforme et la permission `platform.manage_references` sont requis. `code` immuable après création. `parentId` optionnel (racine si absent). Une organisation ne peut sélectionner deux catégories de même code.
 */
export type CategoriesControllerCreateBody = NonNullable<
  O['CategoriesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/marketplace/global-categories.
 *
 * Créer une catégorie globale
 *
 * Ajoute une définition globale, sans organisation propriétaire. Le rôle plateforme et la permission `platform.manage_references` sont requis. `code` immuable après création. `parentId` optionnel (racine si absent). Une organisation ne peut sélectionner deux catégories de même code.
 *
 * Catégorie créée
 */
export type CategoriesControllerCreateResponse =
  O['CategoriesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/marketplace/categories/{id}/selection
/**
 * Paramètres de chemin de DELETE /v1/marketplace/categories/{id}/selection.
 *
 * Retirer une catégorie de la sélection de l’organisation
 *
 * Supprime l’association entre la catégorie globale et l’organisation courante. La réponse est `204` sans corps. L’opération n’est pas idempotente au niveau HTTP : une sélection absente renvoie `404`. Le retrait est refusé si des enfants restent sélectionnés ou si un article référence encore la catégorie. Requiert `marketplace.write`.
 */
export type CategoriesControllerDeselectPathParams = NonNullable<
  O['CategoriesController_deselect']['parameters']['path']
>;

// GET /v1/marketplace/categories/{id}
/**
 * Paramètres de chemin de GET /v1/marketplace/categories/{id}.
 *
 * Détail d’une catégorie
 *
 * Retourne la catégorie identifiée par `:id`. Inclut les catégories désactivées (audit / réactivation).
 */
export type CategoriesControllerFindByIdPathParams = NonNullable<
  O['CategoriesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/categories/{id}.
 *
 * Détail d’une catégorie
 *
 * Retourne la catégorie identifiée par `:id`. Inclut les catégories désactivées (audit / réactivation).
 *
 * Catégorie retournée
 */
export type CategoriesControllerFindByIdResponse =
  O['CategoriesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/global-categories/{id}
/**
 * Paramètres de chemin de GET /v1/marketplace/global-categories/{id}.
 *
 * Détail d’une catégorie globale
 *
 * Retourne une définition globale par UUID, y compris si elle est désactivée. Réservé au rôle plateforme avec `platform.manage_references`.
 */
export type CategoriesControllerFindGlobalByIdPathParams = NonNullable<
  O['CategoriesController_findGlobalById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/global-categories/{id}.
 *
 * Détail d’une catégorie globale
 *
 * Retourne une définition globale par UUID, y compris si elle est désactivée. Réservé au rôle plateforme avec `platform.manage_references`.
 *
 * Définition globale retournée.
 */
export type CategoriesControllerFindGlobalByIdResponse =
  O['CategoriesController_findGlobalById']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/global-categories/tree
/**
 * Paramètres de requête de GET /v1/marketplace/global-categories/tree.
 *
 * Arbre du référentiel global de catégories
 *
 * Retourne les racines et descendants du référentiel global. `includeInactive` vaut `false` par défaut; `maxDepth` est borné de 1 à 10. Réservé au rôle plateforme avec `platform.manage_references`.
 */
export type CategoriesControllerFindGlobalTreeQuery = NonNullable<
  O['CategoriesController_findGlobalTree']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/global-categories/tree.
 *
 * Arbre du référentiel global de catégories
 *
 * Retourne les racines et descendants du référentiel global. `includeInactive` vaut `false` par défaut; `maxDepth` est borné de 1 à 10. Réservé au rôle plateforme avec `platform.manage_references`.
 *
 * Arbre global des catégories.
 */
export type CategoriesControllerFindGlobalTreeResponse =
  O['CategoriesController_findGlobalTree']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/categories/tree
/**
 * Paramètres de requête de GET /v1/marketplace/categories/tree.
 *
 * Arbre complet des catégories (racines + descendants)
 *
 * Retourne la hiérarchie des catégories en une seule requête (`WITH RECURSIVE`). Filtres : `includeInactive` (défaut `false`), `maxDepth` (1–10, défaut 5). Pas de pagination — arbre borné.
 */
export type CategoriesControllerFindTreeQuery = NonNullable<
  O['CategoriesController_findTree']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/categories/tree.
 *
 * Arbre complet des catégories (racines + descendants)
 *
 * Retourne la hiérarchie des catégories en une seule requête (`WITH RECURSIVE`). Filtres : `includeInactive` (défaut `false`), `maxDepth` (1–10, défaut 5). Pas de pagination — arbre borné.
 *
 * Arbre complet des catégories
 */
export type CategoriesControllerFindTreeResponse =
  O['CategoriesController_findTree']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/categories
/**
 * Paramètres de requête de GET /v1/marketplace/categories.
 *
 * Liste paginée des catégories (plates)
 *
 * Retourne les catégories de l’organisation courante avec filtres (`parentId` — 3 états, `isActive`, `search`) et pagination keyset (sortOrder ASC, name ASC, id ASC). `isActive` absent retourne TOUTES les catégories (actives + désactivées). Pour l’arbre hiérarchique, utiliser `/tree`.
 */
export type CategoriesControllerListQuery = NonNullable<
  O['CategoriesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/categories.
 *
 * Liste paginée des catégories (plates)
 *
 * Retourne les catégories de l’organisation courante avec filtres (`parentId` — 3 états, `isActive`, `search`) et pagination keyset (sortOrder ASC, name ASC, id ASC). `isActive` absent retourne TOUTES les catégories (actives + désactivées). Pour l’arbre hiérarchique, utiliser `/tree`.
 *
 * Liste paginée des catégories
 */
export type CategoriesControllerListResponse =
  O['CategoriesController_list']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/categories/available
/**
 * Paramètres de requête de GET /v1/marketplace/categories/available.
 *
 * Lister les catégories globales disponibles à la sélection
 *
 * Retourne les définitions globales non sélectionnées par l’organisation courante. Une sous-catégorie n’est disponible que si son parent est sélectionné. `isActive` absent signifie actives seulement. Requiert `marketplace.read`.
 */
export type CategoriesControllerListAvailableQuery = NonNullable<
  O['CategoriesController_listAvailable']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/categories/available.
 *
 * Lister les catégories globales disponibles à la sélection
 *
 * Retourne les définitions globales non sélectionnées par l’organisation courante. Une sous-catégorie n’est disponible que si son parent est sélectionné. `isActive` absent signifie actives seulement. Requiert `marketplace.read`.
 *
 * Page de catégories disponibles et curseur suivant éventuel.
 */
export type CategoriesControllerListAvailableResponse =
  O['CategoriesController_listAvailable']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/global-categories
/**
 * Paramètres de requête de GET /v1/marketplace/global-categories.
 *
 * Lister les catégories globales
 *
 * Liste paginée du référentiel complet, indépendant des sélections d’organisation. `parentId`, `isActive`, `search`, `cursor` et `limit` sont optionnels. Sans `isActive`, les catégories inactives sont aussi retournées. Permission requise : `platform.manage_references`.
 */
export type CategoriesControllerListGlobalQuery = NonNullable<
  O['CategoriesController_listGlobal']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/global-categories.
 *
 * Lister les catégories globales
 *
 * Liste paginée du référentiel complet, indépendant des sélections d’organisation. `parentId`, `isActive`, `search`, `cursor` et `limit` sont optionnels. Sans `isActive`, les catégories inactives sont aussi retournées. Permission requise : `platform.manage_references`.
 *
 * Page du référentiel global et curseur suivant éventuel.
 */
export type CategoriesControllerListGlobalResponse =
  O['CategoriesController_listGlobal']['responses']['200']['content']['application/json'];

// POST /v1/marketplace/categories/{id}/selection
/**
 * Paramètres de chemin de POST /v1/marketplace/categories/{id}/selection.
 *
 * Sélectionner une catégorie globale pour l’organisation
 *
 * Ajoute la catégorie globale à la sélection de l’organisation courante. L’opération est idempotente sur l’état : si la catégorie est déjà sélectionnée, la réponse reste `201` avec la catégorie. Une sous-catégorie exige que son parent soit sélectionné. Requiert `marketplace.write`.
 */
export type CategoriesControllerSelectPathParams = NonNullable<
  O['CategoriesController_select']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 201 de POST /v1/marketplace/categories/{id}/selection.
 *
 * Sélectionner une catégorie globale pour l’organisation
 *
 * Ajoute la catégorie globale à la sélection de l’organisation courante. L’opération est idempotente sur l’état : si la catégorie est déjà sélectionnée, la réponse reste `201` avec la catégorie. Une sous-catégorie exige que son parent soit sélectionné. Requiert `marketplace.write`.
 *
 * Catégorie globale sélectionnée (ou déjà sélectionnée).
 */
export type CategoriesControllerSelectResponse =
  O['CategoriesController_select']['responses']['201']['content']['application/json'];

// DELETE /v1/marketplace/global-categories/{id}
/**
 * Paramètres de chemin de DELETE /v1/marketplace/global-categories/{id}.
 *
 * Désactiver une catégorie (soft-disable)
 *
 * Désactive la définition globale (`is_active = false`). Cette route est réservée au rôle plateforme avec la permission `platform.manage_references`. Les articles et sous-catégories référencés restent en base (historique préservé). Pas de cascade. Réversible via `PATCH { isActive: true }`. Retourne la catégorie désactivée (200 OK avec body).
 */
export type CategoriesControllerSoftDisablePathParams = NonNullable<
  O['CategoriesController_softDisable']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/marketplace/global-categories/{id}.
 *
 * Désactiver une catégorie (soft-disable)
 *
 * Désactive la définition globale (`is_active = false`). Cette route est réservée au rôle plateforme avec la permission `platform.manage_references`. Les articles et sous-catégories référencés restent en base (historique préservé). Pas de cascade. Réversible via `PATCH { isActive: true }`. Retourne la catégorie désactivée (200 OK avec body).
 *
 * Catégorie désactivée (avec body)
 */
export type CategoriesControllerSoftDisableResponse =
  O['CategoriesController_softDisable']['responses']['200']['content']['application/json'];

// PATCH /v1/marketplace/global-categories/{id}
/**
 * Paramètres de chemin de PATCH /v1/marketplace/global-categories/{id}.
 *
 * Mettre à jour une catégorie
 *
 * Modifie une définition globale. Patch partiel : `name`, `parentId`, `description`, `imageUrl`, `iconName`, `sortOrder`, `isActive`. `code` est IMMUABLE. `parentId` est validé contre les cycles (`wouldCreateCycle`) — cycle → 422 `categories.cycle_detected`. Body vide accepté (idempotent).
 */
export type CategoriesControllerUpdatePathParams = NonNullable<
  O['CategoriesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/marketplace/global-categories/{id}.
 *
 * Mettre à jour une catégorie
 *
 * Modifie une définition globale. Patch partiel : `name`, `parentId`, `description`, `imageUrl`, `iconName`, `sortOrder`, `isActive`. `code` est IMMUABLE. `parentId` est validé contre les cycles (`wouldCreateCycle`) — cycle → 422 `categories.cycle_detected`. Body vide accepté (idempotent).
 */
export type CategoriesControllerUpdateBody = NonNullable<
  O['CategoriesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/marketplace/global-categories/{id}.
 *
 * Mettre à jour une catégorie
 *
 * Modifie une définition globale. Patch partiel : `name`, `parentId`, `description`, `imageUrl`, `iconName`, `sortOrder`, `isActive`. `code` est IMMUABLE. `parentId` est validé contre les cycles (`wouldCreateCycle`) — cycle → 422 `categories.cycle_detected`. Body vide accepté (idempotent).
 *
 * Catégorie mise à jour
 */
export type CategoriesControllerUpdateResponse =
  O['CategoriesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ConnectionsController
// ─────────────────────────────────────────────────────────────
// POST /v1/integrations/providers/{providerId}/connections
/**
 * Paramètres de chemin de POST /v1/integrations/providers/{providerId}/connections.
 *
 * Créer une connexion pour un fournisseur
 *
 * Crée une connexion désactivée par défaut. Un secret fourni est stocké dans Vault avant la persistance; son plaintext et sa référence ne sont jamais renvoyés.
 */
export type ConnectionsControllerCreatePathParams = NonNullable<
  O['ConnectionsController_create']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/integrations/providers/{providerId}/connections.
 *
 * Créer une connexion pour un fournisseur
 *
 * Crée une connexion désactivée par défaut. Un secret fourni est stocké dans Vault avant la persistance; son plaintext et sa référence ne sont jamais renvoyés.
 */
export type ConnectionsControllerCreateHeader = NonNullable<
  O['ConnectionsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/providers/{providerId}/connections.
 *
 * Créer une connexion pour un fournisseur
 *
 * Crée une connexion désactivée par défaut. Un secret fourni est stocké dans Vault avant la persistance; son plaintext et sa référence ne sont jamais renvoyés.
 *
 * Paramètres non secrets et credential facultatif.
 */
export type ConnectionsControllerCreateBody = NonNullable<
  O['ConnectionsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/providers/{providerId}/connections.
 *
 * Créer une connexion pour un fournisseur
 *
 * Crée une connexion désactivée par défaut. Un secret fourni est stocké dans Vault avant la persistance; son plaintext et sa référence ne sont jamais renvoyés.
 *
 * Connexion créée.
 */
export type ConnectionsControllerCreateResponse =
  O['ConnectionsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}
/**
 * Paramètres de chemin de DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Supprimer une connexion inutilisée
 *
 * La connexion doit être désactivée et sans secret; les clés étrangères préservent les ressources dépendantes.
 */
export type ConnectionsControllerDeletePathParams = NonNullable<
  O['ConnectionsController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Supprimer une connexion inutilisée
 *
 * La connexion doit être désactivée et sans secret; les clés étrangères préservent les ressources dépendantes.
 */
export type ConnectionsControllerDeleteHeader = NonNullable<
  O['ConnectionsController_delete']['parameters']['header']
>;

// GET /v1/integrations/connections/{connectionId}
/**
 * Paramètres de chemin de GET /v1/integrations/connections/{connectionId}.
 *
 * Consulter une connexion
 *
 * Retourne les paramètres non sensibles d’une connexion et un indicateur de présence du secret, jamais le secret ou sa référence Vault.
 */
export type ConnectionsControllerFindByIdPathParams = NonNullable<
  O['ConnectionsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/connections/{connectionId}.
 *
 * Consulter une connexion
 *
 * Retourne les paramètres non sensibles d’une connexion et un indicateur de présence du secret, jamais le secret ou sa référence Vault.
 *
 * Détail de la connexion.
 */
export type ConnectionsControllerFindByIdResponse =
  O['ConnectionsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/providers/{providerId}/connections/{connectionId}
/**
 * Paramètres de chemin de GET /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Consulter une connexion d’un fournisseur
 *
 * Retourne une connexion seulement si elle appartient au fournisseur du chemin; les références Vault restent privées.
 */
export type ConnectionsControllerFindForProviderPathParams = NonNullable<
  O['ConnectionsController_findForProvider']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Consulter une connexion d’un fournisseur
 *
 * Retourne une connexion seulement si elle appartient au fournisseur du chemin; les références Vault restent privées.
 *
 * Détail de la connexion du fournisseur.
 */
export type ConnectionsControllerFindForProviderResponse =
  O['ConnectionsController_findForProvider']['responses']['200']['content']['application/json'];

// GET /v1/integrations/connections
/**
 * Paramètres de requête de GET /v1/integrations/connections.
 *
 * Lister les connexions d’intégration
 *
 * Recherche les connexions globales par fournisseur, code ou libellé, avec filtres et pagination keyset. Aucun secret ni identifiant Vault n’est exposé.
 */
export type ConnectionsControllerListQuery = NonNullable<
  O['ConnectionsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/connections.
 *
 * Lister les connexions d’intégration
 *
 * Recherche les connexions globales par fournisseur, code ou libellé, avec filtres et pagination keyset. Aucun secret ni identifiant Vault n’est exposé.
 *
 * Page de connexions.
 */
export type ConnectionsControllerListResponse =
  O['ConnectionsController_list']['responses']['200']['content']['application/json'];

// GET /v1/integrations/providers/{providerId}/connections
/**
 * Paramètres de requête de GET /v1/integrations/providers/{providerId}/connections.
 *
 * Lister les connexions d’un fournisseur
 *
 * Retourne uniquement les connexions du fournisseur parent, avec les mêmes filtres et curseurs que l’index transversal.
 */
export type ConnectionsControllerListForProviderQuery = NonNullable<
  O['ConnectionsController_listForProvider']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/integrations/providers/{providerId}/connections.
 *
 * Lister les connexions d’un fournisseur
 *
 * Retourne uniquement les connexions du fournisseur parent, avec les mêmes filtres et curseurs que l’index transversal.
 */
export type ConnectionsControllerListForProviderPathParams = NonNullable<
  O['ConnectionsController_listForProvider']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers/{providerId}/connections.
 *
 * Lister les connexions d’un fournisseur
 *
 * Retourne uniquement les connexions du fournisseur parent, avec les mêmes filtres et curseurs que l’index transversal.
 *
 * Page des connexions du fournisseur.
 */
export type ConnectionsControllerListForProviderResponse =
  O['ConnectionsController_listForProvider']['responses']['200']['content']['application/json'];

// DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}/secret
/**
 * Paramètres de chemin de DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}/secret.
 *
 * Révoquer le credential d’une connexion désactivée
 *
 * Supprime le secret de Vault et efface sa référence après désactivation; la valeur en clair n’est jamais retournée.
 */
export type ConnectionsControllerRemoveSecretPathParams = NonNullable<
  O['ConnectionsController_removeSecret']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/providers/{providerId}/connections/{connectionId}/secret.
 *
 * Révoquer le credential d’une connexion désactivée
 *
 * Supprime le secret de Vault et efface sa référence après désactivation; la valeur en clair n’est jamais retournée.
 */
export type ConnectionsControllerRemoveSecretHeader = NonNullable<
  O['ConnectionsController_removeSecret']['parameters']['header']
>;

// PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}
/**
 * Paramètres de chemin de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Modifier une connexion
 *
 * Applique un patch partiel. Un nouveau secret fait tourner le credential; l’omission conserve le secret actuel. La suppression passe par la route dédiée.
 */
export type ConnectionsControllerUpdatePathParams = NonNullable<
  O['ConnectionsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Modifier une connexion
 *
 * Applique un patch partiel. Un nouveau secret fait tourner le credential; l’omission conserve le secret actuel. La suppression passe par la route dédiée.
 */
export type ConnectionsControllerUpdateHeader = NonNullable<
  O['ConnectionsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Modifier une connexion
 *
 * Applique un patch partiel. Un nouveau secret fait tourner le credential; l’omission conserve le secret actuel. La suppression passe par la route dédiée.
 *
 * Un ou plusieurs champs mutables de la connexion.
 */
export type ConnectionsControllerUpdateBody = NonNullable<
  O['ConnectionsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/integrations/providers/{providerId}/connections/{connectionId}.
 *
 * Modifier une connexion
 *
 * Applique un patch partiel. Un nouveau secret fait tourner le credential; l’omission conserve le secret actuel. La suppression passe par la route dédiée.
 *
 * Connexion mise à jour.
 */
export type ConnectionsControllerUpdateResponse =
  O['ConnectionsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// CountriesController
// ─────────────────────────────────────────────────────────────
// POST /v1/reference/countries
/**
 * Corps JSON de la requête de POST /v1/reference/countries.
 *
 * Créer un pays (admin plateforme)
 *
 * Crée un nouveau pays. Défauts : `isCemac/isOhada/isEnabled = false` — un `PATCH` explicite est requis pour l’activer. Requiert un rôle plateforme actif.
 */
export type CountriesControllerCreateBody = NonNullable<
  O['CountriesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/reference/countries.
 *
 * Créer un pays (admin plateforme)
 *
 * Crée un nouveau pays. Défauts : `isCemac/isOhada/isEnabled = false` — un `PATCH` explicite est requis pour l’activer. Requiert un rôle plateforme actif.
 */
export type CountriesControllerCreateResponse =
  O['CountriesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/reference/countries/{code}
/**
 * Paramètres de chemin de DELETE /v1/reference/countries/{code}.
 *
 * Supprimer un pays (admin plateforme)
 *
 * Supprime définitivement un pays. Échoue (409) si le pays est référencé par une organisation, un taux de change, un tiers, etc. Pour « retirer » un pays d’usage, préférer `PATCH { isEnabled: false }`.
 */
export type CountriesControllerDeletePathParams = NonNullable<
  O['CountriesController_delete']['parameters']['path']
>;

// GET /v1/reference/countries/{code}
/**
 * Paramètres de chemin de GET /v1/reference/countries/{code}.
 *
 * Détail d’un pays
 *
 * Retourne le pays identifié par `:code` (ISO 3166-1 alpha-2, 2 lettres majuscules).
 */
export type CountriesControllerFindByCodePathParams = NonNullable<
  O['CountriesController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/countries/{code}.
 *
 * Détail d’un pays
 *
 * Retourne le pays identifié par `:code` (ISO 3166-1 alpha-2, 2 lettres majuscules).
 */
export type CountriesControllerFindByCodeResponse =
  O['CountriesController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/reference/countries
/**
 * Paramètres de requête de GET /v1/reference/countries.
 *
 * Liste paginée des pays
 *
 * Retourne les pays avec filtres (`isCemac`, `isOhada`, `isEnabled`, recherche par nom) et pagination keyset. Tri : `code ASC`.
 */
export type CountriesControllerListQuery = NonNullable<
  O['CountriesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/countries.
 *
 * Liste paginée des pays
 *
 * Retourne les pays avec filtres (`isCemac`, `isOhada`, `isEnabled`, recherche par nom) et pagination keyset. Tri : `code ASC`.
 */
export type CountriesControllerListResponse =
  O['CountriesController_list']['responses']['200']['content']['application/json'];

// GET /v1/reference/countries/cemac
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/countries/cemac.
 *
 * Pays membres de la CEMAC
 *
 * Retourne les 6 pays CEMAC (`is_cemac = TRUE`). Utilisé par la page marketing « zone CEMAC » et les règles fiscales régionales.
 *
 * Liste des pays CEMAC
 */
export type CountriesControllerListCemacResponse =
  O['CountriesController_listCemac']['responses']['200']['content']['application/json'];

// GET /v1/reference/countries/enabled
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/countries/enabled.
 *
 * Pays activés (public)
 *
 * Retourne les pays activés (`is_enabled = TRUE`) — endpoint anonyme utilisé par le formulaire d’inscription. Pas de pagination.
 *
 * Liste des pays activés
 */
export type CountriesControllerListEnabledResponse =
  O['CountriesController_listEnabled']['responses']['200']['content']['application/json'];

// PATCH /v1/reference/countries/{code}
/**
 * Paramètres de chemin de PATCH /v1/reference/countries/{code}.
 *
 * Mettre à jour un pays (admin plateforme)
 *
 * Met à jour partiellement un pays. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type CountriesControllerUpdatePathParams = NonNullable<
  O['CountriesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/reference/countries/{code}.
 *
 * Mettre à jour un pays (admin plateforme)
 *
 * Met à jour partiellement un pays. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type CountriesControllerUpdateBody = NonNullable<
  O['CountriesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/reference/countries/{code}.
 *
 * Mettre à jour un pays (admin plateforme)
 *
 * Met à jour partiellement un pays. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type CountriesControllerUpdateResponse =
  O['CountriesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// CreditNoteApplicationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/invoicing/credit-note-applications/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invoicing/credit-note-applications/{id}.
 *
 * Détail
 */
export type CreditNoteApplicationsControllerGetPathParams = NonNullable<
  O['CreditNoteApplicationsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/invoicing/credit-note-applications
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invoicing/credit-note-applications.
 *
 * Liste
 */
export type CreditNoteApplicationsControllerListQuery = NonNullable<
  O['CreditNoteApplicationsController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// CurrenciesController
// ─────────────────────────────────────────────────────────────
// POST /v1/reference/currencies
/**
 * Corps JSON de la requête de POST /v1/reference/currencies.
 *
 * Créer une devise (admin plateforme)
 *
 * Crée une nouvelle devise. `isEnabled = true` par défaut — la devise est immédiatement sélectionnable. Requiert un rôle plateforme actif.
 */
export type CurrenciesControllerCreateBody = NonNullable<
  O['CurrenciesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/reference/currencies.
 *
 * Créer une devise (admin plateforme)
 *
 * Crée une nouvelle devise. `isEnabled = true` par défaut — la devise est immédiatement sélectionnable. Requiert un rôle plateforme actif.
 */
export type CurrenciesControllerCreateResponse =
  O['CurrenciesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/reference/currencies/{code}
/**
 * Paramètres de chemin de DELETE /v1/reference/currencies/{code}.
 *
 * Supprimer une devise (admin plateforme)
 *
 * Supprime définitivement une devise. Échoue (409) si référencée par une organisation, un taux de change, une facture, etc. Pour « retirer » une devise d’usage, préférer `PATCH { isEnabled: false }`.
 */
export type CurrenciesControllerDeletePathParams = NonNullable<
  O['CurrenciesController_delete']['parameters']['path']
>;

// GET /v1/reference/currencies/{code}
/**
 * Paramètres de chemin de GET /v1/reference/currencies/{code}.
 *
 * Détail d’une devise
 *
 * Retourne la devise identifiée par `:code` (ISO 4217 alpha-3, 3 lettres majuscules).
 */
export type CurrenciesControllerFindByCodePathParams = NonNullable<
  O['CurrenciesController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/currencies/{code}.
 *
 * Détail d’une devise
 *
 * Retourne la devise identifiée par `:code` (ISO 4217 alpha-3, 3 lettres majuscules).
 */
export type CurrenciesControllerFindByCodeResponse =
  O['CurrenciesController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/reference/currencies
/**
 * Paramètres de requête de GET /v1/reference/currencies.
 *
 * Liste paginée des devises
 *
 * Retourne les devises avec recherche `q` sur le code et le nom, filtre `isEnabled` et pagination keyset. Tri : `code ASC`.
 */
export type CurrenciesControllerListQuery = NonNullable<
  O['CurrenciesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/currencies.
 *
 * Liste paginée des devises
 *
 * Retourne les devises avec recherche `q` sur le code et le nom, filtre `isEnabled` et pagination keyset. Tri : `code ASC`.
 */
export type CurrenciesControllerListResponse =
  O['CurrenciesController_list']['responses']['200']['content']['application/json'];

// GET /v1/reference/currencies/enabled
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/currencies/enabled.
 *
 * Devises activées (public)
 *
 * Retourne les devises activées — endpoint anonyme utilisé par le formulaire d’inscription. Pas de pagination.
 *
 * Liste des devises activées
 */
export type CurrenciesControllerListEnabledResponse =
  O['CurrenciesController_listEnabled']['responses']['200']['content']['application/json'];

// PATCH /v1/reference/currencies/{code}
/**
 * Paramètres de chemin de PATCH /v1/reference/currencies/{code}.
 *
 * Mettre à jour une devise (admin plateforme)
 *
 * Met à jour partiellement une devise. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type CurrenciesControllerUpdatePathParams = NonNullable<
  O['CurrenciesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/reference/currencies/{code}.
 *
 * Mettre à jour une devise (admin plateforme)
 *
 * Met à jour partiellement une devise. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type CurrenciesControllerUpdateBody = NonNullable<
  O['CurrenciesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/reference/currencies/{code}.
 *
 * Mettre à jour une devise (admin plateforme)
 *
 * Met à jour partiellement une devise. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type CurrenciesControllerUpdateResponse =
  O['CurrenciesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// CustomerAdvancesController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/invoicing/customer-advances/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invoicing/customer-advances/{id}.
 *
 * Détail
 */
export type CustomerAdvancesControllerGetPathParams = NonNullable<
  O['CustomerAdvancesController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/invoicing/customer-advances
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invoicing/customer-advances.
 *
 * Liste
 */
export type CustomerAdvancesControllerListQuery = NonNullable<
  O['CustomerAdvancesController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// DeclarationCasesController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/declaration-cases/{id}/amend
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/amend.
 *
 * Crée un brouillon rectificatif pour une déclaration déposée
 */
export type DeclarationCasesControllerAmendPathParams = NonNullable<
  O['DeclarationCasesController_amend']['parameters']['path']
>;

// POST /v1/organizations/{organizationId}/declaration-cases/{id}/approve
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/approve.
 */
export type DeclarationCasesControllerApprovePathParams = NonNullable<
  O['DeclarationCasesController_approve']['parameters']['path']
>;

// POST /v1/organizations/{organizationId}/declaration-cases/{id}/confirm
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/confirm.
 *
 * Enregistre une confirmation manuelle avec preuve jointe
 */
export type DeclarationCasesControllerConfirmPathParams = NonNullable<
  O['DeclarationCasesController_confirm']['parameters']['path']
>;

// POST /v1/organizations/{organizationId}/declaration-cases

// GET /v1/organizations/{organizationId}/declaration-cases/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/declaration-cases/{id}.
 *
 * Retourne un dossier de déclaration
 */
export type DeclarationCasesControllerGetPathParams = NonNullable<
  O['DeclarationCasesController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/declaration-cases

// POST /v1/organizations/{organizationId}/declaration-cases/{id}/prepare
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/prepare.
 */
export type DeclarationCasesControllerPreparePathParams = NonNullable<
  O['DeclarationCasesController_prepare']['parameters']['path']
>;

// POST /v1/organizations/{organizationId}/declaration-cases/{id}/record-submission
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/record-submission.
 */
export type DeclarationCasesControllerRecordSubmissionPathParams = NonNullable<
  O['DeclarationCasesController_recordSubmission']['parameters']['path']
>;

// POST /v1/organizations/{organizationId}/declaration-cases/{id}/reject
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/reject.
 */
export type DeclarationCasesControllerRejectPathParams = NonNullable<
  O['DeclarationCasesController_reject']['parameters']['path']
>;

// POST /v1/organizations/{organizationId}/declaration-cases/{id}/request-review
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/request-review.
 */
export type DeclarationCasesControllerRequestReviewPathParams = NonNullable<
  O['DeclarationCasesController_requestReview']['parameters']['path']
>;

// POST /v1/organizations/{organizationId}/declaration-cases/{id}/submit
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-cases/{id}/submit.
 *
 * Démarre le suivi d’un dépôt manuel
 */
export type DeclarationCasesControllerSubmitPathParams = NonNullable<
  O['DeclarationCasesController_submit']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/organizations/{organizationId}/declaration-cases/{id}/submit.
 *
 * Démarre le suivi d’un dépôt manuel
 */
export type DeclarationCasesControllerSubmitHeader = NonNullable<
  O['DeclarationCasesController_submit']['parameters']['header']
>;

// PATCH /v1/organizations/{organizationId}/declaration-cases/{id}
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}/declaration-cases/{id}.
 *
 * Modifie un brouillon de déclaration
 */
export type DeclarationCasesControllerUpdatePathParams = NonNullable<
  O['DeclarationCasesController_update']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// DeclarationEventsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/declaration-events/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/declaration-events/{id}.
 */
export type DeclarationEventsControllerGetPathParams = NonNullable<
  O['DeclarationEventsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/declaration-events

// ─────────────────────────────────────────────────────────────
// DeclarationReviewFlagsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/declaration-review-flags/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/declaration-review-flags/{id}.
 */
export type DeclarationReviewFlagsControllerGetPathParams = NonNullable<
  O['DeclarationReviewFlagsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/declaration-review-flags

// POST /v1/organizations/{organizationId}/declaration-review-flags/{id}/resolve
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/declaration-review-flags/{id}/resolve.
 *
 * Résout une alerte de revue par note ou déclaration rectificative
 */
export type DeclarationReviewFlagsControllerResolvePathParams = NonNullable<
  O['DeclarationReviewFlagsController_resolve']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// DeclarationsPlatformController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/organizations/{organizationId}/declarations
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/declarations.
 *
 * Lecture plateforme des dossiers, événements et alertes de déclarations
 */
export type DeclarationsPlatformControllerReadOrganizationDeclarationsPathParams = NonNullable<
  O['DeclarationsPlatformController_readOrganizationDeclarations']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// DevicesController
// ─────────────────────────────────────────────────────────────
// POST /v1/me/devices/{id}/heartbeat
/**
 * Paramètres de chemin de POST /v1/me/devices/{id}/heartbeat.
 *
 * Heartbeat
 *
 * Met à jour `last_seen_at` (throttlé à 1 min) et `app_version` si fourni. Retourne l’état actualisé du device.
 */
export type DevicesControllerHeartbeatPathParams = NonNullable<
  O['DevicesController_heartbeat']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/me/devices/{id}/heartbeat.
 *
 * Heartbeat
 *
 * Met à jour `last_seen_at` (throttlé à 1 min) et `app_version` si fourni. Retourne l’état actualisé du device.
 */
export type DevicesControllerHeartbeatBody = NonNullable<
  O['DevicesController_heartbeat']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/me/devices/{id}/heartbeat.
 *
 * Heartbeat
 *
 * Met à jour `last_seen_at` (throttlé à 1 min) et `app_version` si fourni. Retourne l’état actualisé du device.
 */
export type DevicesControllerHeartbeatResponse =
  O['DevicesController_heartbeat']['responses']['200']['content']['application/json'];

// GET /v1/me/devices
/**
 * Paramètres de requête de GET /v1/me/devices.
 *
 * Liste des appareils
 *
 * Retourne les appareils de l’utilisateur (actifs par défaut, ou tous avec `includeRevoked=true`, filtrés par `platform` si fourni). Chaque device est enrichi : `isCurrent` (session courante), `activeSessionsCount`, `ageInDays`, `pushEnabled` et le User-Agent de sa session la plus récente, fourni à titre indicatif.
 */
export type DevicesControllerListQuery = NonNullable<
  O['DevicesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/me/devices.
 *
 * Liste des appareils
 *
 * Retourne les appareils de l’utilisateur (actifs par défaut, ou tous avec `includeRevoked=true`, filtrés par `platform` si fourni). Chaque device est enrichi : `isCurrent` (session courante), `activeSessionsCount`, `ageInDays`, `pushEnabled` et le User-Agent de sa session la plus récente, fourni à titre indicatif.
 */
export type DevicesControllerListResponse =
  O['DevicesController_list']['responses']['200']['content']['application/json'];

// POST /v1/me/devices
/**
 * Corps JSON de la requête de POST /v1/me/devices.
 *
 * Enregistrer un appareil
 *
 * Crée un nouvel appareil (limite `DEVICE_LIMIT_PER_USER`). `platform` est immuable. Le `pushTokenReference` est une référence opaque (vault key) — jamais renvoyé par l’API.
 */
export type DevicesControllerRegisterBody = NonNullable<
  O['DevicesController_register']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/me/devices.
 *
 * Enregistrer un appareil
 *
 * Crée un nouvel appareil (limite `DEVICE_LIMIT_PER_USER`). `platform` est immuable. Le `pushTokenReference` est une référence opaque (vault key) — jamais renvoyé par l’API.
 */
export type DevicesControllerRegisterResponse =
  O['DevicesController_register']['responses']['201']['content']['application/json'];

// DELETE /v1/me/devices/{id}
/**
 * Paramètres de chemin de DELETE /v1/me/devices/{id}.
 *
 * Révoquer un appareil
 *
 * Révoque l’appareil ET ses sessions actives (cascade atomique). Utile après perte ou vol.
 */
export type DevicesControllerRevokePathParams = NonNullable<
  O['DevicesController_revoke']['parameters']['path']
>;
/**
 * Corps JSON de la requête de DELETE /v1/me/devices/{id}.
 *
 * Révoquer un appareil
 *
 * Révoque l’appareil ET ses sessions actives (cascade atomique). Utile après perte ou vol.
 */
export type DevicesControllerRevokeBody = NonNullable<
  O['DevicesController_revoke']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/me/devices/{id}.
 *
 * Révoquer un appareil
 *
 * Révoque l’appareil ET ses sessions actives (cascade atomique). Utile après perte ou vol.
 */
export type DevicesControllerRevokeResponse =
  O['DevicesController_revoke']['responses']['200']['content']['application/json'];

// DELETE /v1/me/devices
/**
 * Corps JSON de la requête de DELETE /v1/me/devices.
 *
 * Révoquer tous les autres appareils
 *
 * Révoque tous les devices sauf celui de la session courante, avec cascade sur les sessions. Requiert que la session courante ait un device associé.
 */
export type DevicesControllerRevokeAllExceptCurrentBody = NonNullable<
  O['DevicesController_revokeAllExceptCurrent']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/me/devices.
 *
 * Révoquer tous les autres appareils
 *
 * Révoque tous les devices sauf celui de la session courante, avec cascade sur les sessions. Requiert que la session courante ait un device associé.
 */
export type DevicesControllerRevokeAllExceptCurrentResponse =
  O['DevicesController_revokeAllExceptCurrent']['responses']['200']['content']['application/json'];

// PATCH /v1/me/devices/{id}
/**
 * Paramètres de chemin de PATCH /v1/me/devices/{id}.
 *
 * Mise à jour partielle (config)
 *
 * Met à jour `label`, `appVersion` ou `pushTokenReference`. `null` efface le champ. **NE bump PAS** `last_seen_at` — utiliser `POST /:id/heartbeat` pour l’activité.
 */
export type DevicesControllerUpdatePathParams = NonNullable<
  O['DevicesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/me/devices/{id}.
 *
 * Mise à jour partielle (config)
 *
 * Met à jour `label`, `appVersion` ou `pushTokenReference`. `null` efface le champ. **NE bump PAS** `last_seen_at` — utiliser `POST /:id/heartbeat` pour l’activité.
 */
export type DevicesControllerUpdateBody = NonNullable<
  O['DevicesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/me/devices/{id}.
 *
 * Mise à jour partielle (config)
 *
 * Met à jour `label`, `appVersion` ou `pushTokenReference`. `null` efface le champ. **NE bump PAS** `last_seen_at` — utiliser `POST /:id/heartbeat` pour l’activité.
 */
export type DevicesControllerUpdateResponse =
  O['DevicesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// DocumentItemLinksController
// ─────────────────────────────────────────────────────────────
// POST /v1/documents/{documentId}/links
/**
 * Paramètres de chemin de POST /v1/documents/{documentId}/links.
 *
 * Rattacher un document à une ressource métier
 */
export type DocumentItemLinksControllerCreatePathParams = NonNullable<
  O['DocumentItemLinksController_create']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/documents/{documentId}/links.
 *
 * Rattacher un document à une ressource métier
 */
export type DocumentItemLinksControllerCreateHeader = NonNullable<
  O['DocumentItemLinksController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/documents/{documentId}/links.
 *
 * Rattacher un document à une ressource métier
 */
export type DocumentItemLinksControllerCreateBody = NonNullable<
  O['DocumentItemLinksController_create']['requestBody']
>['content']['application/json'];

// DELETE /v1/documents/{documentId}/links/{linkId}
/**
 * Paramètres de chemin de DELETE /v1/documents/{documentId}/links/{linkId}.
 *
 * Détacher un document d’une ressource métier
 */
export type DocumentItemLinksControllerDeletePathParams = NonNullable<
  O['DocumentItemLinksController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/documents/{documentId}/links/{linkId}.
 *
 * Détacher un document d’une ressource métier
 */
export type DocumentItemLinksControllerDeleteHeader = NonNullable<
  O['DocumentItemLinksController_delete']['parameters']['header']
>;

// ─────────────────────────────────────────────────────────────
// DocumentLinksController
// ─────────────────────────────────────────────────────────────
// GET /v1/documents/links

// ─────────────────────────────────────────────────────────────
// DocumentsController
// ─────────────────────────────────────────────────────────────
// DELETE /v1/documents/{documentId}
/**
 * Paramètres de chemin de DELETE /v1/documents/{documentId}.
 *
 * Supprimer logiquement un document
 *
 * Ne supprime ni la ligne ni l’objet : la rétention et l’audit sont préservés.
 */
export type DocumentsControllerDeletePathParams = NonNullable<
  O['DocumentsController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/documents/{documentId}.
 *
 * Supprimer logiquement un document
 *
 * Ne supprime ni la ligne ni l’objet : la rétention et l’audit sont préservés.
 */
export type DocumentsControllerDeleteHeader = NonNullable<
  O['DocumentsController_delete']['parameters']['header']
>;

// GET /v1/documents/{documentId}/download-url
/**
 * Paramètres de chemin de GET /v1/documents/{documentId}/download-url.
 *
 * Générer une URL temporaire de téléchargement
 *
 * Refuse les documents infectés et bloque tant que le scan antivirus n’est pas terminé.
 */
export type DocumentsControllerDownloadUrlPathParams = NonNullable<
  O['DocumentsController_downloadUrl']['parameters']['path']
>;

// POST /v1/documents/{documentId}/extract
/**
 * Paramètres de chemin de POST /v1/documents/{documentId}/extract.
 *
 * Extraire les champs d’un reçu ou d’une facture
 *
 * Les valeurs OCR sont des suggestions et ne créent aucune écriture comptable.
 */
export type DocumentsControllerExtractPathParams = NonNullable<
  O['DocumentsController_extract']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/documents/{documentId}/extract.
 *
 * Extraire les champs d’un reçu ou d’une facture
 *
 * Les valeurs OCR sont des suggestions et ne créent aucune écriture comptable.
 */
export type DocumentsControllerExtractHeader = NonNullable<
  O['DocumentsController_extract']['parameters']['header']
>;

// GET /v1/documents/{documentId}
/**
 * Paramètres de chemin de GET /v1/documents/{documentId}.
 *
 * Consulter les métadonnées d’un document
 */
export type DocumentsControllerFindByIdPathParams = NonNullable<
  O['DocumentsController_findById']['parameters']['path']
>;

// GET /v1/documents

// POST /v1/documents/upload
/**
 * En-têtes de requête de POST /v1/documents/upload.
 *
 * Importer une pièce justificative
 *
 * Accepte les formats supportés jusqu’à 10 Mio. Les métadonnées, la clé opaque et le SHA-256 sont établis côté serveur; le fichier reste privé en attente du scan.
 */
export type DocumentsControllerUploadHeader = NonNullable<
  O['DocumentsController_upload']['parameters']['header']
>;

// ─────────────────────────────────────────────────────────────
// DocumentSequencesController
// ─────────────────────────────────────────────────────────────
// GET /v1/accounting/document-sequences/peek
/**
 * Paramètres de requête de GET /v1/accounting/document-sequences/peek.
 *
 * Prévisualiser le prochain numéro d’une séquence
 *
 * Retourne le prochain numéro qui SERA alloué par `nextValue()` pour ce triplet `(org, key, year)`. `"1"` pour la première allocation, `"N+1"` sinon (BigInt préservé). **Prévisualisation** — pas d’engagement : entre deux appels, un autre utilisateur peut consommer le numéro. Ne pas persister.
 */
export type DocumentSequencesControllerPeekQuery = NonNullable<
  O['DocumentSequencesController_peek']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/accounting/document-sequences/peek.
 *
 * Prévisualiser le prochain numéro d’une séquence
 *
 * Retourne le prochain numéro qui SERA alloué par `nextValue()` pour ce triplet `(org, key, year)`. `"1"` pour la première allocation, `"N+1"` sinon (BigInt préservé). **Prévisualisation** — pas d’engagement : entre deux appels, un autre utilisateur peut consommer le numéro. Ne pas persister.
 */
export type DocumentSequencesControllerPeekResponse =
  O['DocumentSequencesController_peek']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// DocumentTimestampsController
// ─────────────────────────────────────────────────────────────
// POST /v1/documents/{documentId}/timestamps
/**
 * Paramètres de chemin de POST /v1/documents/{documentId}/timestamps.
 *
 * Demander un nouvel horodatage qualifié
 *
 * Le document doit être actif et marqué clean. Le fichier ne quitte pas le stockage; seul son SHA-256 est envoyé au service TSA.
 */
export type DocumentTimestampsControllerCreatePathParams = NonNullable<
  O['DocumentTimestampsController_create']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/documents/{documentId}/timestamps.
 *
 * Demander un nouvel horodatage qualifié
 *
 * Le document doit être actif et marqué clean. Le fichier ne quitte pas le stockage; seul son SHA-256 est envoyé au service TSA.
 */
export type DocumentTimestampsControllerCreateHeader = NonNullable<
  O['DocumentTimestampsController_create']['parameters']['header']
>;

// GET /v1/documents/{documentId}/timestamps
/**
 * Paramètres de chemin de GET /v1/documents/{documentId}/timestamps.
 *
 * Lister les preuves d’horodatage d’un document
 */
export type DocumentTimestampsControllerListPathParams = NonNullable<
  O['DocumentTimestampsController_list']['parameters']['path']
>;

// POST /v1/documents/{documentId}/timestamps/{timestampId}/verify
/**
 * Paramètres de chemin de POST /v1/documents/{documentId}/timestamps/{timestampId}/verify.
 *
 * Vérifier cryptographiquement une preuve TSA
 *
 * Enregistre `verified_at` uniquement lors de la première vérification réussie.
 */
export type DocumentTimestampsControllerVerifyPathParams = NonNullable<
  O['DocumentTimestampsController_verify']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/documents/{documentId}/timestamps/{timestampId}/verify.
 *
 * Vérifier cryptographiquement une preuve TSA
 *
 * Enregistre `verified_at` uniquement lors de la première vérification réussie.
 */
export type DocumentTimestampsControllerVerifyHeader = NonNullable<
  O['DocumentTimestampsController_verify']['parameters']['header']
>;

// ─────────────────────────────────────────────────────────────
// EmailWebhookController
// ─────────────────────────────────────────────────────────────
// POST /v1/webhooks/email/{provider}
/**
 * Paramètres de chemin de POST /v1/webhooks/email/{provider}.
 */
export type EmailWebhookControllerHandlePathParams = NonNullable<
  O['EmailWebhookController_handle']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// EmployeesController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/payroll/employees/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/payroll/employees/{id}.
 *
 * Détail
 */
export type EmployeesControllerGetPathParams = NonNullable<
  O['EmployeesController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/payroll/employees
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/payroll/employees.
 *
 * Liste
 */
export type EmployeesControllerListQuery = NonNullable<
  O['EmployeesController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// ExchangeRatesController
// ─────────────────────────────────────────────────────────────
// POST /v1/reference/exchange-rates/convert
/**
 * Corps JSON de la requête de POST /v1/reference/exchange-rates/convert.
 *
 * Convertir un montant (gate souscription sur taux non-fixes)
 *
 * Convertit `amount` de `from` vers `to`. **Les conversions à parité fixe (ex. EUR→XAF) sont gratuites.** Les taux provenant de banques centrales / providers / saisie manuelle nécessitent une souscription active à un plan dont les capacités incluent `fx.rates.fetch` — 403 sinon.
 */
export type ExchangeRatesControllerConvertBody = NonNullable<
  O['ExchangeRatesController_convert']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/reference/exchange-rates/convert.
 *
 * Convertir un montant (gate souscription sur taux non-fixes)
 *
 * Convertit `amount` de `from` vers `to`. **Les conversions à parité fixe (ex. EUR→XAF) sont gratuites.** Les taux provenant de banques centrales / providers / saisie manuelle nécessitent une souscription active à un plan dont les capacités incluent `fx.rates.fetch` — 403 sinon.
 */
export type ExchangeRatesControllerConvertResponse =
  O['ExchangeRatesController_convert']['responses']['200']['content']['application/json'];

// GET /v1/reference/exchange-rates/{id}
/**
 * Paramètres de chemin de GET /v1/reference/exchange-rates/{id}.
 *
 * Détail d’un taux de change immuable
 *
 * Retourne une ligne de taux par UUID. Les taux restent append-only; aucun endpoint de modification ou de suppression n’est exposé.
 */
export type ExchangeRatesControllerGetByIdPathParams = NonNullable<
  O['ExchangeRatesController_getById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/exchange-rates/{id}.
 *
 * Détail d’un taux de change immuable
 *
 * Retourne une ligne de taux par UUID. Les taux restent append-only; aucun endpoint de modification ou de suppression n’est exposé.
 */
export type ExchangeRatesControllerGetByIdResponse =
  O['ExchangeRatesController_getById']['responses']['200']['content']['application/json'];

// GET /v1/reference/exchange-rates/rate
/**
 * Paramètres de requête de GET /v1/reference/exchange-rates/rate.
 *
 * Taux de change spécifique (paire + date)
 *
 * Retourne le taux le plus récent ≤ `date` pour la paire `base → quote`. Utilise le fallback « dernier taux connu » — un taux publié il y a 3 jours reste valide tant qu’aucun nouveau n’est publié. 404 si aucun taux n’existe à cette date ou avant.
 */
export type ExchangeRatesControllerGetRateQuery = NonNullable<
  O['ExchangeRatesController_getRate']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/exchange-rates/rate.
 *
 * Taux de change spécifique (paire + date)
 *
 * Retourne le taux le plus récent ≤ `date` pour la paire `base → quote`. Utilise le fallback « dernier taux connu » — un taux publié il y a 3 jours reste valide tant qu’aucun nouveau n’est publié. 404 si aucun taux n’existe à cette date ou avant.
 *
 * Taux le plus récent ≤ date
 */
export type ExchangeRatesControllerGetRateResponse =
  O['ExchangeRatesController_getRate']['responses']['200']['content']['application/json'];

// GET /v1/reference/exchange-rates
/**
 * Paramètres de requête de GET /v1/reference/exchange-rates.
 *
 * Liste paginée des taux de change
 *
 * Retourne les taux avec filtres `baseCurrency`, `quoteCurrency`, `rateDateFrom`, `rateDateTo`, `source`. Pagination keyset opaque base64url, tri `rateDate DESC, id DESC`.
 */
export type ExchangeRatesControllerListQuery = NonNullable<
  O['ExchangeRatesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/exchange-rates.
 *
 * Liste paginée des taux de change
 *
 * Retourne les taux avec filtres `baseCurrency`, `quoteCurrency`, `rateDateFrom`, `rateDateTo`, `source`. Pagination keyset opaque base64url, tri `rateDate DESC, id DESC`.
 */
export type ExchangeRatesControllerListResponse =
  O['ExchangeRatesController_list']['responses']['200']['content']['application/json'];

// GET /v1/reference/exchange-rates/pairs
/**
 * Paramètres de requête de GET /v1/reference/exchange-rates/pairs.
 *
 * Paires de devises convertibles à une date donnée
 *
 * Retourne les paires directes et celles convertibles via EUR, en utilisant les taux les plus récents dont la date est ≤ à la date demandée.
 */
export type ExchangeRatesControllerListAvailablePairsQuery = NonNullable<
  O['ExchangeRatesController_listAvailablePairs']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/exchange-rates/pairs.
 *
 * Paires de devises convertibles à une date donnée
 *
 * Retourne les paires directes et celles convertibles via EUR, en utilisant les taux les plus récents dont la date est ≤ à la date demandée.
 */
export type ExchangeRatesControllerListAvailablePairsResponse =
  O['ExchangeRatesController_listAvailablePairs']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ExchangesController
// ─────────────────────────────────────────────────────────────
// GET /v1/integrations/exchanges/{exchangeId}
/**
 * Paramètres de chemin de GET /v1/integrations/exchanges/{exchangeId}.
 *
 * Consulter un échange
 *
 * Retourne les champs d’audit non sensibles; les métadonnées JSON et les données brutes échangées restent masquées.
 */
export type ExchangesControllerFindByIdPathParams = NonNullable<
  O['ExchangesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/exchanges/{exchangeId}.
 *
 * Consulter un échange
 *
 * Retourne les champs d’audit non sensibles; les métadonnées JSON et les données brutes échangées restent masquées.
 *
 * Détail expurgé de l’échange.
 */
export type ExchangesControllerFindByIdResponse =
  O['ExchangesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/connections/{connectionId}/exchanges/{exchangeId}
/**
 * Paramètres de chemin de GET /v1/integrations/connections/{connectionId}/exchanges/{exchangeId}.
 *
 * Consulter un échange d’une connexion
 *
 * Retourne un échange uniquement s’il est rattaché à la connexion parent indiquée dans le chemin.
 */
export type ExchangesControllerFindForConnectionPathParams = NonNullable<
  O['ExchangesController_findForConnection']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/connections/{connectionId}/exchanges/{exchangeId}.
 *
 * Consulter un échange d’une connexion
 *
 * Retourne un échange uniquement s’il est rattaché à la connexion parent indiquée dans le chemin.
 *
 * Détail expurgé de l’échange.
 */
export type ExchangesControllerFindForConnectionResponse =
  O['ExchangesController_findForConnection']['responses']['200']['content']['application/json'];

// GET /v1/integrations/exchanges
/**
 * Paramètres de requête de GET /v1/integrations/exchanges.
 *
 * Lister les échanges d’intégration
 *
 * Retourne une page bornée des échanges, filtrable par connexion, direction, capacité, corrélation, statut et période. Les métadonnées brutes et les raisons de repli ne sont pas exposées.
 */
export type ExchangesControllerListQuery = NonNullable<
  O['ExchangesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/exchanges.
 *
 * Lister les échanges d’intégration
 *
 * Retourne une page bornée des échanges, filtrable par connexion, direction, capacité, corrélation, statut et période. Les métadonnées brutes et les raisons de repli ne sont pas exposées.
 *
 * Page publique des échanges.
 */
export type ExchangesControllerListResponse =
  O['ExchangesController_list']['responses']['200']['content']['application/json'];

// GET /v1/integrations/connections/{connectionId}/exchanges
/**
 * Paramètres de requête de GET /v1/integrations/connections/{connectionId}/exchanges.
 *
 * Lister les échanges d’une connexion
 *
 * Conserve la connexion parente dans l’URL et applique une pagination bornée au journal de cette seule connexion.
 */
export type ExchangesControllerListForConnectionQuery = NonNullable<
  O['ExchangesController_listForConnection']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/integrations/connections/{connectionId}/exchanges.
 *
 * Lister les échanges d’une connexion
 *
 * Conserve la connexion parente dans l’URL et applique une pagination bornée au journal de cette seule connexion.
 */
export type ExchangesControllerListForConnectionPathParams = NonNullable<
  O['ExchangesController_listForConnection']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/connections/{connectionId}/exchanges.
 *
 * Lister les échanges d’une connexion
 *
 * Conserve la connexion parente dans l’URL et applique une pagination bornée au journal de cette seule connexion.
 *
 * Page des échanges de la connexion.
 */
export type ExchangesControllerListForConnectionResponse =
  O['ExchangesController_listForConnection']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// FinancialAccountsController
// ─────────────────────────────────────────────────────────────
// POST /v1/treasury/financial-accounts/{id}/close
/**
 * Paramètres de chemin de POST /v1/treasury/financial-accounts/{id}/close.
 *
 * Clôture un compte sans mouvements non rapprochés
 */
export type FinancialAccountsControllerClosePathParams = NonNullable<
  O['FinancialAccountsController_close']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/treasury/financial-accounts/{id}/close.
 *
 * Clôture un compte sans mouvements non rapprochés
 */
export type FinancialAccountsControllerCloseHeader = NonNullable<
  O['FinancialAccountsController_close']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/treasury/financial-accounts/{id}/close.
 *
 * Clôture un compte sans mouvements non rapprochés
 */
export type FinancialAccountsControllerCloseResponse =
  O['FinancialAccountsController_close']['responses']['200']['content']['application/json'];

// POST /v1/treasury/financial-accounts
/**
 * En-têtes de requête de POST /v1/treasury/financial-accounts.
 *
 * Crée un compte de trésorerie
 */
export type FinancialAccountsControllerCreateHeader = NonNullable<
  O['FinancialAccountsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/treasury/financial-accounts.
 *
 * Crée un compte de trésorerie
 */
export type FinancialAccountsControllerCreateBody = NonNullable<
  O['FinancialAccountsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/treasury/financial-accounts.
 *
 * Crée un compte de trésorerie
 */
export type FinancialAccountsControllerCreateResponse =
  O['FinancialAccountsController_create']['responses']['201']['content']['application/json'];

// GET /v1/treasury/financial-accounts/{id}
/**
 * Paramètres de chemin de GET /v1/treasury/financial-accounts/{id}.
 *
 * Détail et solde d’un compte de trésorerie
 */
export type FinancialAccountsControllerGetPathParams = NonNullable<
  O['FinancialAccountsController_get']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/financial-accounts/{id}.
 *
 * Détail et solde d’un compte de trésorerie
 */
export type FinancialAccountsControllerGetResponse =
  O['FinancialAccountsController_get']['responses']['200']['content']['application/json'];

// GET /v1/treasury/financial-accounts
/**
 * Paramètres de requête de GET /v1/treasury/financial-accounts.
 *
 * Liste les comptes de trésorerie et leurs soldes
 */
export type FinancialAccountsControllerListQuery = NonNullable<
  O['FinancialAccountsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/financial-accounts.
 *
 * Liste les comptes de trésorerie et leurs soldes
 */
export type FinancialAccountsControllerListResponse =
  O['FinancialAccountsController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/treasury/financial-accounts/{id}
/**
 * Paramètres de chemin de PATCH /v1/treasury/financial-accounts/{id}.
 *
 * Modifie les métadonnées d’un compte ouvert
 */
export type FinancialAccountsControllerUpdatePathParams = NonNullable<
  O['FinancialAccountsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/treasury/financial-accounts/{id}.
 *
 * Modifie les métadonnées d’un compte ouvert
 */
export type FinancialAccountsControllerUpdateHeader = NonNullable<
  O['FinancialAccountsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/treasury/financial-accounts/{id}.
 *
 * Modifie les métadonnées d’un compte ouvert
 */
export type FinancialAccountsControllerUpdateBody = NonNullable<
  O['FinancialAccountsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/treasury/financial-accounts/{id}.
 *
 * Modifie les métadonnées d’un compte ouvert
 */
export type FinancialAccountsControllerUpdateResponse =
  O['FinancialAccountsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// FiscalYearsController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/fiscal-years/{fiscalYearId}/close
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/fiscal-years/{fiscalYearId}/close.
 *
 * Clôturer un exercice fiscal
 *
 * Passe le statut `open → closed` de manière terminale. Pose `closed_at` + `closed_by` ensemble (trigger DB). Aucune réouverture n’est supportée. Le motif `note` est journalisé dans `audit_events` mais non persisté en base.
 */
export type FiscalYearsControllerClosePathParams = NonNullable<
  O['FiscalYearsController_close']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/fiscal-years/{fiscalYearId}/close.
 *
 * Clôturer un exercice fiscal
 *
 * Passe le statut `open → closed` de manière terminale. Pose `closed_at` + `closed_by` ensemble (trigger DB). Aucune réouverture n’est supportée. Le motif `note` est journalisé dans `audit_events` mais non persisté en base.
 */
export type FiscalYearsControllerCloseBody = NonNullable<
  O['FiscalYearsController_close']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/organizations/{organizationId}/fiscal-years/{fiscalYearId}/close.
 *
 * Clôturer un exercice fiscal
 *
 * Passe le statut `open → closed` de manière terminale. Pose `closed_at` + `closed_by` ensemble (trigger DB). Aucune réouverture n’est supportée. Le motif `note` est journalisé dans `audit_events` mais non persisté en base.
 *
 * Exercice clôturé (status=closed)
 */
export type FiscalYearsControllerCloseResponse =
  O['FiscalYearsController_close']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/fiscal-years/{fiscalYearId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/fiscal-years/{fiscalYearId}.
 *
 * Détail d’un exercice fiscal
 *
 * Retourne un exercice fiscal avec ses bornes [from, to) et son statut. Réservé à `organization.read`.
 */
export type FiscalYearsControllerFindByIdPathParams = NonNullable<
  O['FiscalYearsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/fiscal-years/{fiscalYearId}.
 *
 * Détail d’un exercice fiscal
 *
 * Retourne un exercice fiscal avec ses bornes [from, to) et son statut. Réservé à `organization.read`.
 */
export type FiscalYearsControllerFindByIdResponse =
  O['FiscalYearsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/fiscal-years
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/fiscal-years.
 *
 * Liste paginée des exercices fiscaux
 *
 * Retourne les exercices fiscaux de l’organisation avec filtres (`status`) et pagination par curseur. Les exercices les plus récents en tête.
 */
export type FiscalYearsControllerListQuery = NonNullable<
  O['FiscalYearsController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/fiscal-years.
 *
 * Liste paginée des exercices fiscaux
 *
 * Retourne les exercices fiscaux de l’organisation avec filtres (`status`) et pagination par curseur. Les exercices les plus récents en tête.
 */
export type FiscalYearsControllerListPathParams = NonNullable<
  O['FiscalYearsController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/fiscal-years.
 *
 * Liste paginée des exercices fiscaux
 *
 * Retourne les exercices fiscaux de l’organisation avec filtres (`status`) et pagination par curseur. Les exercices les plus récents en tête.
 */
export type FiscalYearsControllerListResponse =
  O['FiscalYearsController_list']['responses']['200']['content']['application/json'];

// POST /v1/organizations/{organizationId}/fiscal-years
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/fiscal-years.
 *
 * Ouvrir un exercice fiscal
 *
 * Crée un exercice fiscal en statut `open`. La période (`to` exclusif) ne doit chevaucher aucun exercice existant pour cette organisation — sinon 409 avec le label de l’exercice en conflit.
 */
export type FiscalYearsControllerOpenPathParams = NonNullable<
  O['FiscalYearsController_open']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/fiscal-years.
 *
 * Ouvrir un exercice fiscal
 *
 * Crée un exercice fiscal en statut `open`. La période (`to` exclusif) ne doit chevaucher aucun exercice existant pour cette organisation — sinon 409 avec le label de l’exercice en conflit.
 */
export type FiscalYearsControllerOpenBody = NonNullable<
  O['FiscalYearsController_open']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/{organizationId}/fiscal-years.
 *
 * Ouvrir un exercice fiscal
 *
 * Crée un exercice fiscal en statut `open`. La période (`to` exclusif) ne doit chevaucher aucun exercice existant pour cette organisation — sinon 409 avec le label de l’exercice en conflit.
 *
 * Exercice fiscal créé (status=open)
 */
export type FiscalYearsControllerOpenResponse =
  O['FiscalYearsController_open']['responses']['201']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// IdentifierSchemesController
// ─────────────────────────────────────────────────────────────
// POST /v1/reference/identifier-schemes
/**
 * Corps JSON de la requête de POST /v1/reference/identifier-schemes.
 *
 * Créer un schéma d’identifiant (admin plateforme)
 *
 * Crée un schéma. `formatRegex` nécessite `formatConfirmed = true` (invariant Zod + CHECK DB). `isEnabled = true` par défaut. Requiert un rôle plateforme actif.
 */
export type IdentifierSchemesControllerCreateBody = NonNullable<
  O['IdentifierSchemesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/reference/identifier-schemes.
 *
 * Créer un schéma d’identifiant (admin plateforme)
 *
 * Crée un schéma. `formatRegex` nécessite `formatConfirmed = true` (invariant Zod + CHECK DB). `isEnabled = true` par défaut. Requiert un rôle plateforme actif.
 */
export type IdentifierSchemesControllerCreateResponse =
  O['IdentifierSchemesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/reference/identifier-schemes/{code}
/**
 * Paramètres de chemin de DELETE /v1/reference/identifier-schemes/{code}.
 *
 * Supprimer un schéma d’identifiant (admin plateforme)
 *
 * Supprime définitivement un schéma. Échoue (409) si référencé par un identifiant d’organisation ou un tiers. Pour « retirer » un schéma d’usage, préférer `PATCH { isEnabled: false }`.
 */
export type IdentifierSchemesControllerDeletePathParams = NonNullable<
  O['IdentifierSchemesController_delete']['parameters']['path']
>;

// GET /v1/reference/identifier-schemes/{code}
/**
 * Paramètres de chemin de GET /v1/reference/identifier-schemes/{code}.
 *
 * Détail d’un schéma d’identifiant
 *
 * Retourne le schéma identifié par son code technique unique global (snake_case, ex. `cm_niu`).
 */
export type IdentifierSchemesControllerFindByCodePathParams = NonNullable<
  O['IdentifierSchemesController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/identifier-schemes/{code}.
 *
 * Détail d’un schéma d’identifiant
 *
 * Retourne le schéma identifié par son code technique unique global (snake_case, ex. `cm_niu`).
 */
export type IdentifierSchemesControllerFindByCodeResponse =
  O['IdentifierSchemesController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/reference/identifier-schemes
/**
 * Paramètres de requête de GET /v1/reference/identifier-schemes.
 *
 * Liste paginée des schémas d’identifiant
 *
 * Retourne les schémas avec filtres `countryCode`, `kind`, `isEnabled` et pagination keyset (tri `code ASC`, curseur brut).
 */
export type IdentifierSchemesControllerListQuery = NonNullable<
  O['IdentifierSchemesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/identifier-schemes.
 *
 * Liste paginée des schémas d’identifiant
 *
 * Retourne les schémas avec filtres `countryCode`, `kind`, `isEnabled` et pagination keyset (tri `code ASC`, curseur brut).
 */
export type IdentifierSchemesControllerListResponse =
  O['IdentifierSchemesController_list']['responses']['200']['content']['application/json'];

// GET /v1/reference/identifier-schemes/country/{countryCode}
/**
 * Paramètres de chemin de GET /v1/reference/identifier-schemes/country/{countryCode}.
 *
 * Schémas d’identifiant d’un pays
 *
 * Retourne les schémas **nationaux** d’un pays (`country_code = code`), triés par `code ASC`. Les schémas globaux (`country_code = NULL`) ne sont **pas** inclus. Pas de pagination (2–6 schémas par pays).
 */
export type IdentifierSchemesControllerListByCountryPathParams = NonNullable<
  O['IdentifierSchemesController_listByCountry']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/identifier-schemes/country/{countryCode}.
 *
 * Schémas d’identifiant d’un pays
 *
 * Retourne les schémas **nationaux** d’un pays (`country_code = code`), triés par `code ASC`. Les schémas globaux (`country_code = NULL`) ne sont **pas** inclus. Pas de pagination (2–6 schémas par pays).
 *
 * Schémas nationaux du pays
 */
export type IdentifierSchemesControllerListByCountryResponse =
  O['IdentifierSchemesController_listByCountry']['responses']['200']['content']['application/json'];

// PATCH /v1/reference/identifier-schemes/{code}
/**
 * Paramètres de chemin de PATCH /v1/reference/identifier-schemes/{code}.
 *
 * Mettre à jour un schéma d’identifiant (admin plateforme)
 *
 * Met à jour partiellement un schéma. `code` et `countryCode` sont immuables. Invariant `formatRegex ⇔ formatConfirmed` enforcé par Zod. Requiert un rôle plateforme actif.
 */
export type IdentifierSchemesControllerUpdatePathParams = NonNullable<
  O['IdentifierSchemesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/reference/identifier-schemes/{code}.
 *
 * Mettre à jour un schéma d’identifiant (admin plateforme)
 *
 * Met à jour partiellement un schéma. `code` et `countryCode` sont immuables. Invariant `formatRegex ⇔ formatConfirmed` enforcé par Zod. Requiert un rôle plateforme actif.
 */
export type IdentifierSchemesControllerUpdateBody = NonNullable<
  O['IdentifierSchemesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/reference/identifier-schemes/{code}.
 *
 * Mettre à jour un schéma d’identifiant (admin plateforme)
 *
 * Met à jour partiellement un schéma. `code` et `countryCode` sont immuables. Invariant `formatRegex ⇔ formatConfirmed` enforcé par Zod. Requiert un rôle plateforme actif.
 */
export type IdentifierSchemesControllerUpdateResponse =
  O['IdentifierSchemesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ImagesController
// ─────────────────────────────────────────────────────────────
// POST /v1/marketplace/catalog-items/{itemId}/images
/**
 * Paramètres de chemin de POST /v1/marketplace/catalog-items/{itemId}/images.
 *
 * Ajouter une image à un article
 *
 * Ajoute une image à la galerie de l’article. `position` (0..20) obligatoire et **unique** dans la galerie — 409 si occupée. Au plus une image `isPrimary=true` par article — 409 si déjà définie. Pour changer la primaire : `POST /:id/primary`.
 */
export type ImagesControllerCreatePathParams = NonNullable<
  O['ImagesController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/marketplace/catalog-items/{itemId}/images.
 *
 * Ajouter une image à un article
 *
 * Ajoute une image à la galerie de l’article. `position` (0..20) obligatoire et **unique** dans la galerie — 409 si occupée. Au plus une image `isPrimary=true` par article — 409 si déjà définie. Pour changer la primaire : `POST /:id/primary`.
 */
export type ImagesControllerCreateBody = NonNullable<
  O['ImagesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/marketplace/catalog-items/{itemId}/images.
 *
 * Ajouter une image à un article
 *
 * Ajoute une image à la galerie de l’article. `position` (0..20) obligatoire et **unique** dans la galerie — 409 si occupée. Au plus une image `isPrimary=true` par article — 409 si déjà définie. Pour changer la primaire : `POST /:id/primary`.
 *
 * Image créée
 */
export type ImagesControllerCreateResponse =
  O['ImagesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/marketplace/catalog-items/{itemId}/images/{id}
/**
 * Paramètres de chemin de DELETE /v1/marketplace/catalog-items/{itemId}/images/{id}.
 *
 * Supprimer une image (hard DELETE)
 *
 * Supprime physiquement l’image. Si elle était primaire, `catalog_items.image_url` est mis à NULL par le trigger `catalog_item_images_sync` (aucune auto-promotion). 204 sans body en cas de succès, 404 strict si absente.
 */
export type ImagesControllerDeletePathParams = NonNullable<
  O['ImagesController_delete']['parameters']['path']
>;

// GET /v1/marketplace/catalog-items/{itemId}/images/{id}
/**
 * Paramètres de chemin de GET /v1/marketplace/catalog-items/{itemId}/images/{id}.
 *
 * Détail d’une image
 *
 * Retourne l’image identifiée par `:id`. Le path `:itemId` est décoratif (l’UUID image est unique globalement, la RLS filtre par organisation).
 */
export type ImagesControllerFindByIdPathParams = NonNullable<
  O['ImagesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/catalog-items/{itemId}/images/{id}.
 *
 * Détail d’une image
 *
 * Retourne l’image identifiée par `:id`. Le path `:itemId` est décoratif (l’UUID image est unique globalement, la RLS filtre par organisation).
 *
 * Image retournée
 */
export type ImagesControllerFindByIdResponse =
  O['ImagesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/catalog-items/{itemId}/images
/**
 * Paramètres de chemin de GET /v1/marketplace/catalog-items/{itemId}/images.
 *
 * Lister la galerie d’images d’un article
 *
 * Retourne la galerie **complète** de l’article triée par `position ASC`. Pas de pagination — 21 images max par article. Liste vide si aucune image, PAS 404 (RLS filtre 0 row).
 */
export type ImagesControllerListForItemPathParams = NonNullable<
  O['ImagesController_listForItem']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/catalog-items/{itemId}/images.
 *
 * Lister la galerie d’images d’un article
 *
 * Retourne la galerie **complète** de l’article triée par `position ASC`. Pas de pagination — 21 images max par article. Liste vide si aucune image, PAS 404 (RLS filtre 0 row).
 *
 * Galerie complète (vide si aucune image)
 */
export type ImagesControllerListForItemResponse =
  O['ImagesController_listForItem']['responses']['200']['content']['application/json'];

// PUT /v1/marketplace/catalog-items/{itemId}/images/reorder
/**
 * Paramètres de chemin de PUT /v1/marketplace/catalog-items/{itemId}/images/reorder.
 *
 * Réordonner les images d’un article (atomique)
 *
 * Réaffecte les positions d’une partie ou de la totalité des images d’un article. `items` non vide, IDs uniques, positions uniques. Opération atomique via `SET CONSTRAINTS DEFERRED` (permet les swaps A:0 ↔ B:1). Retourne la galerie complète en état final.
 */
export type ImagesControllerReorderPathParams = NonNullable<
  O['ImagesController_reorder']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PUT /v1/marketplace/catalog-items/{itemId}/images/reorder.
 *
 * Réordonner les images d’un article (atomique)
 *
 * Réaffecte les positions d’une partie ou de la totalité des images d’un article. `items` non vide, IDs uniques, positions uniques. Opération atomique via `SET CONSTRAINTS DEFERRED` (permet les swaps A:0 ↔ B:1). Retourne la galerie complète en état final.
 */
export type ImagesControllerReorderBody = NonNullable<
  O['ImagesController_reorder']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PUT /v1/marketplace/catalog-items/{itemId}/images/reorder.
 *
 * Réordonner les images d’un article (atomique)
 *
 * Réaffecte les positions d’une partie ou de la totalité des images d’un article. `items` non vide, IDs uniques, positions uniques. Opération atomique via `SET CONSTRAINTS DEFERRED` (permet les swaps A:0 ↔ B:1). Retourne la galerie complète en état final.
 *
 * Galerie complète réordonnée
 */
export type ImagesControllerReorderResponse =
  O['ImagesController_reorder']['responses']['200']['content']['application/json'];

// POST /v1/marketplace/catalog-items/{itemId}/images/{id}/primary
/**
 * Paramètres de chemin de POST /v1/marketplace/catalog-items/{itemId}/images/{id}/primary.
 *
 * Définir une image comme primaire (action idempotente)
 *
 * Bascule l’image `:id` en primaire de l’article. Transactionnel : désactive l’ancienne primaire puis active la nouvelle. **POST retourne 200 OK** (action idempotente, pas de création). Retourne la galerie complète en état final.
 */
export type ImagesControllerSetPrimaryPathParams = NonNullable<
  O['ImagesController_setPrimary']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/marketplace/catalog-items/{itemId}/images/{id}/primary.
 *
 * Définir une image comme primaire (action idempotente)
 *
 * Bascule l’image `:id` en primaire de l’article. Transactionnel : désactive l’ancienne primaire puis active la nouvelle. **POST retourne 200 OK** (action idempotente, pas de création). Retourne la galerie complète en état final.
 *
 * Galerie complète avec `:id` en primaire
 */
export type ImagesControllerSetPrimaryResponse =
  O['ImagesController_setPrimary']['responses']['200']['content']['application/json'];

// PATCH /v1/marketplace/catalog-items/{itemId}/images/{id}
/**
 * Paramètres de chemin de PATCH /v1/marketplace/catalog-items/{itemId}/images/{id}.
 *
 * Mettre à jour une image
 *
 * Patch partiel : `url`, `altText`, `position`, `width`, `height`. `isPrimary` EXCLU — utiliser `POST /:id/primary`. La position peut échouer avec 409 si occupée — utiliser `/reorder` pour les swaps. Body vide accepté (idempotent).
 */
export type ImagesControllerUpdatePathParams = NonNullable<
  O['ImagesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/marketplace/catalog-items/{itemId}/images/{id}.
 *
 * Mettre à jour une image
 *
 * Patch partiel : `url`, `altText`, `position`, `width`, `height`. `isPrimary` EXCLU — utiliser `POST /:id/primary`. La position peut échouer avec 409 si occupée — utiliser `/reorder` pour les swaps. Body vide accepté (idempotent).
 */
export type ImagesControllerUpdateBody = NonNullable<
  O['ImagesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/marketplace/catalog-items/{itemId}/images/{id}.
 *
 * Mettre à jour une image
 *
 * Patch partiel : `url`, `altText`, `position`, `width`, `height`. `isPrimary` EXCLU — utiliser `POST /:id/primary`. La position peut échouer avec 409 si occupée — utiliser `/reorder` pour les swaps. Body vide accepté (idempotent).
 *
 * Image mise à jour
 */
export type ImagesControllerUpdateResponse =
  O['ImagesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ImportBatchesController
// ─────────────────────────────────────────────────────────────
// POST /v1/treasury/import-batches/{id}/apply
/**
 * Paramètres de chemin de POST /v1/treasury/import-batches/{id}/apply.
 *
 * Applique les lignes acceptées d’un relevé
 */
export type ImportBatchesControllerApplyPathParams = NonNullable<
  O['ImportBatchesController_apply']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/treasury/import-batches/{id}/apply.
 *
 * Applique les lignes acceptées d’un relevé
 */
export type ImportBatchesControllerApplyHeader = NonNullable<
  O['ImportBatchesController_apply']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/treasury/import-batches/{id}/apply.
 *
 * Applique les lignes acceptées d’un relevé
 */
export type ImportBatchesControllerApplyBody = NonNullable<
  O['ImportBatchesController_apply']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/treasury/import-batches/{id}/apply.
 *
 * Applique les lignes acceptées d’un relevé
 */
export type ImportBatchesControllerApplyResponse =
  O['ImportBatchesController_apply']['responses']['200']['content']['application/json'];

// POST /v1/treasury/import-batches/{id}/cancel
/**
 * Paramètres de chemin de POST /v1/treasury/import-batches/{id}/cancel.
 *
 * Annule un lot qui n’a pas encore été appliqué
 */
export type ImportBatchesControllerCancelPathParams = NonNullable<
  O['ImportBatchesController_cancel']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/treasury/import-batches/{id}/cancel.
 *
 * Annule un lot qui n’a pas encore été appliqué
 */
export type ImportBatchesControllerCancelHeader = NonNullable<
  O['ImportBatchesController_cancel']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/treasury/import-batches/{id}/cancel.
 *
 * Annule un lot qui n’a pas encore été appliqué
 */
export type ImportBatchesControllerCancelResponse =
  O['ImportBatchesController_cancel']['responses']['200']['content']['application/json'];

// GET /v1/treasury/import-batches/{id}
/**
 * Paramètres de chemin de GET /v1/treasury/import-batches/{id}.
 *
 * Détail d’un lot d’import
 */
export type ImportBatchesControllerGetPathParams = NonNullable<
  O['ImportBatchesController_get']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/import-batches/{id}.
 *
 * Détail d’un lot d’import
 */
export type ImportBatchesControllerGetResponse =
  O['ImportBatchesController_get']['responses']['200']['content']['application/json'];

// GET /v1/treasury/import-batches
/**
 * Paramètres de requête de GET /v1/treasury/import-batches.
 *
 * Liste les lots d’import
 */
export type ImportBatchesControllerListQuery = NonNullable<
  O['ImportBatchesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/import-batches.
 *
 * Liste les lots d’import
 */
export type ImportBatchesControllerListResponse =
  O['ImportBatchesController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ImportRowsController
// ─────────────────────────────────────────────────────────────
// GET /v1/treasury/import-rows/{id}
/**
 * Paramètres de chemin de GET /v1/treasury/import-rows/{id}.
 *
 * Détail d’une ligne de lot
 */
export type ImportRowsControllerGetPathParams = NonNullable<
  O['ImportRowsController_get']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/import-rows/{id}.
 *
 * Détail d’une ligne de lot
 */
export type ImportRowsControllerGetResponse =
  O['ImportRowsController_get']['responses']['200']['content']['application/json'];

// GET /v1/treasury/import-rows
/**
 * Paramètres de requête de GET /v1/treasury/import-rows.
 *
 * Liste les propositions et erreurs d’un lot
 */
export type ImportRowsControllerListQuery = NonNullable<
  O['ImportRowsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/import-rows.
 *
 * Liste les propositions et erreurs d’un lot
 */
export type ImportRowsControllerListResponse =
  O['ImportRowsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// InboundEventsController
// ─────────────────────────────────────────────────────────────
// GET /v1/integrations/inbound-events/{eventId}
/**
 * Paramètres de chemin de GET /v1/integrations/inbound-events/{eventId}.
 *
 * Consulter un événement entrant
 *
 * Retourne les métadonnées d’audit nécessaires à l’administration sans exposer le payload ni le texte libre d’erreur.
 */
export type InboundEventsControllerFindByIdPathParams = NonNullable<
  O['InboundEventsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/inbound-events/{eventId}.
 *
 * Consulter un événement entrant
 *
 * Retourne les métadonnées d’audit nécessaires à l’administration sans exposer le payload ni le texte libre d’erreur.
 *
 * Détail minimisé de l’événement.
 */
export type InboundEventsControllerFindByIdResponse =
  O['InboundEventsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/connections/{connectionId}/inbound-events/{eventId}
/**
 * Paramètres de chemin de GET /v1/integrations/connections/{connectionId}/inbound-events/{eventId}.
 *
 * Consulter un événement entrant d’une connexion
 *
 * Vérifie que l’événement appartient à la connexion indiquée dans le chemin avant de retourner sa projection minimisée.
 */
export type InboundEventsControllerFindForConnectionPathParams = NonNullable<
  O['InboundEventsController_findForConnection']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/connections/{connectionId}/inbound-events/{eventId}.
 *
 * Consulter un événement entrant d’une connexion
 *
 * Vérifie que l’événement appartient à la connexion indiquée dans le chemin avant de retourner sa projection minimisée.
 *
 * Détail minimisé de l’événement.
 */
export type InboundEventsControllerFindForConnectionResponse =
  O['InboundEventsController_findForConnection']['responses']['200']['content']['application/json'];

// GET /v1/integrations/inbound-events
/**
 * Paramètres de requête de GET /v1/integrations/inbound-events.
 *
 * Lister les événements entrants
 *
 * Retourne une page bornée filtrable par connexion, type, état de signature, résultat de traitement et période. Le payload et le texte des erreurs restent masqués.
 */
export type InboundEventsControllerListQuery = NonNullable<
  O['InboundEventsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/inbound-events.
 *
 * Lister les événements entrants
 *
 * Retourne une page bornée filtrable par connexion, type, état de signature, résultat de traitement et période. Le payload et le texte des erreurs restent masqués.
 *
 * Page publique des événements entrants.
 */
export type InboundEventsControllerListResponse =
  O['InboundEventsController_list']['responses']['200']['content']['application/json'];

// GET /v1/integrations/connections/{connectionId}/inbound-events
/**
 * Paramètres de requête de GET /v1/integrations/connections/{connectionId}/inbound-events.
 *
 * Lister les événements entrants d’une connexion
 *
 * Limite le journal à la connexion parent tout en conservant les filtres et la pagination bornée.
 */
export type InboundEventsControllerListForConnectionQuery = NonNullable<
  O['InboundEventsController_listForConnection']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/integrations/connections/{connectionId}/inbound-events.
 *
 * Lister les événements entrants d’une connexion
 *
 * Limite le journal à la connexion parent tout en conservant les filtres et la pagination bornée.
 */
export type InboundEventsControllerListForConnectionPathParams = NonNullable<
  O['InboundEventsController_listForConnection']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/connections/{connectionId}/inbound-events.
 *
 * Lister les événements entrants d’une connexion
 *
 * Limite le journal à la connexion parent tout en conservant les filtres et la pagination bornée.
 *
 * Page des événements de la connexion.
 */
export type InboundEventsControllerListForConnectionResponse =
  O['InboundEventsController_listForConnection']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// IntegrationHealthController
// ─────────────────────────────────────────────────────────────
// GET /v1/integrations/health/{capabilityId}
/**
 * Paramètres de chemin de GET /v1/integrations/health/{capabilityId}.
 *
 * Consulter l’état de santé d’une capacité
 *
 * Retourne le dernier état de disjoncteur persisté pour la capacité indiquée. Aucun état n’est créé à la lecture.
 */
export type IntegrationHealthControllerFindByCapabilityIdPathParams = NonNullable<
  O['IntegrationHealthController_findByCapabilityId']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/health/{capabilityId}.
 *
 * Consulter l’état de santé d’une capacité
 *
 * Retourne le dernier état de disjoncteur persisté pour la capacité indiquée. Aucun état n’est créé à la lecture.
 *
 * État de santé de la capacité.
 */
export type IntegrationHealthControllerFindByCapabilityIdResponse =
  O['IntegrationHealthController_findByCapabilityId']['responses']['200']['content']['application/json'];

// GET /v1/integrations/health
/**
 * Paramètres de requête de GET /v1/integrations/health.
 *
 * Lister les états de santé des intégrations
 *
 * Retourne les résultats de santé déjà persistés, avec filtres exacts et pagination keyset par UUID de capacité. Une capacité sans résultat persisté n’est pas synthétisée en état fermé.
 */
export type IntegrationHealthControllerListQuery = NonNullable<
  O['IntegrationHealthController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/health.
 *
 * Lister les états de santé des intégrations
 *
 * Retourne les résultats de santé déjà persistés, avec filtres exacts et pagination keyset par UUID de capacité. Une capacité sans résultat persisté n’est pas synthétisée en état fermé.
 *
 * Page des états du disjoncteur.
 */
export type IntegrationHealthControllerListResponse =
  O['IntegrationHealthController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// InternalDocumentsController
// ─────────────────────────────────────────────────────────────
// POST /v1/documents/{documentId}/scan-result
/**
 * Paramètres de chemin de POST /v1/documents/{documentId}/scan-result.
 *
 * Recevoir un résultat de scan antivirus signé
 *
 * Route interservice. Le corps brut est vérifié par HMAC-SHA256 avant d’appliquer le résultat.
 */
export type InternalDocumentsControllerReceiveScanResultPathParams = NonNullable<
  O['InternalDocumentsController_receiveScanResult']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/documents/{documentId}/scan-result.
 *
 * Recevoir un résultat de scan antivirus signé
 *
 * Route interservice. Le corps brut est vérifié par HMAC-SHA256 avant d’appliquer le résultat.
 */
export type InternalDocumentsControllerReceiveScanResultHeader = NonNullable<
  O['InternalDocumentsController_receiveScanResult']['parameters']['header']
>;

// ─────────────────────────────────────────────────────────────
// InvitationsController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/invitations
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/invitations.
 *
 * Créer une invitation
 *
 * Crée une invitation avec un jeton HMAC-SHA256 opaque. Le jeton brut est retourné EN CLAIR **une seule fois** (dans `response.token` + `response.previewUrl`) — après ce retour, aucune API ne permet de le récupérer. Refuse 409 si une invitation pending existe déjà pour ce contact.
 */
export type InvitationsControllerCreatePathParams = NonNullable<
  O['InvitationsController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/invitations.
 *
 * Créer une invitation
 *
 * Crée une invitation avec un jeton HMAC-SHA256 opaque. Le jeton brut est retourné EN CLAIR **une seule fois** (dans `response.token` + `response.previewUrl`) — après ce retour, aucune API ne permet de le récupérer. Refuse 409 si une invitation pending existe déjà pour ce contact.
 */
export type InvitationsControllerCreateBody = NonNullable<
  O['InvitationsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/{organizationId}/invitations.
 *
 * Créer une invitation
 *
 * Crée une invitation avec un jeton HMAC-SHA256 opaque. Le jeton brut est retourné EN CLAIR **une seule fois** (dans `response.token` + `response.previewUrl`) — après ce retour, aucune API ne permet de le récupérer. Refuse 409 si une invitation pending existe déjà pour ce contact.
 *
 * Invitation créée — jeton en clair retourné une seule fois
 */
export type InvitationsControllerCreateResponse =
  O['InvitationsController_create']['responses']['201']['content']['application/json'];

// GET /v1/organizations/{organizationId}/invitations/{invitationId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Détail d’une invitation
 *
 * Retourne l’invitation identifiée par `:invitationId` (RLS org-scoped). Le hash du jeton et le jeton brut ne sont jamais exposés.
 */
export type InvitationsControllerFindByIdPathParams = NonNullable<
  O['InvitationsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Détail d’une invitation
 *
 * Retourne l’invitation identifiée par `:invitationId` (RLS org-scoped). Le hash du jeton et le jeton brut ne sont jamais exposés.
 */
export type InvitationsControllerFindByIdResponse =
  O['InvitationsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/invitations
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invitations.
 *
 * Liste paginée des invitations
 *
 * Retourne les invitations de l’organisation avec filtres (`kind`, `status`) et pagination par curseur. Le `status` est calculé : `pending` (encore actionnable), `accepted`, `revoked`, `expired`.
 */
export type InvitationsControllerListQuery = NonNullable<
  O['InvitationsController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invitations.
 *
 * Liste paginée des invitations
 *
 * Retourne les invitations de l’organisation avec filtres (`kind`, `status`) et pagination par curseur. Le `status` est calculé : `pending` (encore actionnable), `accepted`, `revoked`, `expired`.
 */
export type InvitationsControllerListPathParams = NonNullable<
  O['InvitationsController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/invitations.
 *
 * Liste paginée des invitations
 *
 * Retourne les invitations de l’organisation avec filtres (`kind`, `status`) et pagination par curseur. Le `status` est calculé : `pending` (encore actionnable), `accepted`, `revoked`, `expired`.
 */
export type InvitationsControllerListResponse =
  O['InvitationsController_list']['responses']['200']['content']['application/json'];

// DELETE /v1/organizations/{organizationId}/invitations/{invitationId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Révoquer une invitation
 *
 * Révoque une invitation encore actionnable (`accepted_at IS NULL` ET `revoked_at IS NULL`). Idempotent — une seconde révocation retourne 404. Aucune suppression physique (audit trail).
 */
export type InvitationsControllerRevokePathParams = NonNullable<
  O['InvitationsController_revoke']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Révoquer une invitation
 *
 * Révoque une invitation encore actionnable (`accepted_at IS NULL` ET `revoked_at IS NULL`). Idempotent — une seconde révocation retourne 404. Aucune suppression physique (audit trail).
 *
 * Invitation révoquée (revokedAt non null)
 */
export type InvitationsControllerRevokeResponse =
  O['InvitationsController_revoke']['responses']['200']['content']['application/json'];

// PATCH /v1/organizations/{organizationId}/invitations/{invitationId}
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Mettre à jour une invitation
 *
 * Modifie la période et/ou le TTL d’une invitation encore actionnable. Les champs `kind`, contacts et `roleId` sont immuables — pour les changer, révoquer puis recréer. Une invitation consommée (acceptée, révoquée, expirée) déclenche 409.
 */
export type InvitationsControllerUpdatePathParams = NonNullable<
  O['InvitationsController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Mettre à jour une invitation
 *
 * Modifie la période et/ou le TTL d’une invitation encore actionnable. Les champs `kind`, contacts et `roleId` sont immuables — pour les changer, révoquer puis recréer. Une invitation consommée (acceptée, révoquée, expirée) déclenche 409.
 */
export type InvitationsControllerUpdateBody = NonNullable<
  O['InvitationsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Mettre à jour une invitation
 *
 * Modifie la période et/ou le TTL d’une invitation encore actionnable. Les champs `kind`, contacts et `roleId` sont immuables — pour les changer, révoquer puis recréer. Une invitation consommée (acceptée, révoquée, expirée) déclenche 409.
 */
export type InvitationsControllerUpdateResponse =
  O['InvitationsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// InvitationsPublicController
// ─────────────────────────────────────────────────────────────
// POST /v1/invitations/{token}/accept
/**
 * Paramètres de chemin de POST /v1/invitations/{token}/accept.
 *
 * Accepter une invitation
 *
 * Consomme l’invitation et crée la ressource correspondante : `membership` + `grant` (kind=staff) ou `business_party` (kind=customer/supplier). Requiert une session authentifiée (SessionGuard) ET que l’email/téléphone du compte corresponde à celui de l’invitation (anti-fuite).
 */
export type InvitationsPublicControllerAcceptPathParams = NonNullable<
  O['InvitationsPublicController_accept']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/invitations/{token}/accept.
 *
 * Accepter une invitation
 *
 * Consomme l’invitation et crée la ressource correspondante : `membership` + `grant` (kind=staff) ou `business_party` (kind=customer/supplier). Requiert une session authentifiée (SessionGuard) ET que l’email/téléphone du compte corresponde à celui de l’invitation (anti-fuite).
 *
 * Invitation consommée — ressource créée
 */
export type InvitationsPublicControllerAcceptResponse =
  O['InvitationsPublicController_accept']['responses']['200']['content']['application/json'];

// GET /v1/invitations/{token}/preview
/**
 * Paramètres de chemin de GET /v1/invitations/{token}/preview.
 *
 * Aperçu d’une invitation (anonyme)
 *
 * Retourne les métadonnées publiques de l’invitation (nom/logo org, kind, roleCode, contacts invitee, expiresAt) pour afficher la page d’accueil avant authentification. Ne consomme PAS l’invitation. Distingue token inconnu (404) de invitation expirée/consommée (410).
 */
export type InvitationsPublicControllerPreviewPathParams = NonNullable<
  O['InvitationsPublicController_preview']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/invitations/{token}/preview.
 *
 * Aperçu d’une invitation (anonyme)
 *
 * Retourne les métadonnées publiques de l’invitation (nom/logo org, kind, roleCode, contacts invitee, expiresAt) pour afficher la page d’accueil avant authentification. Ne consomme PAS l’invitation. Distingue token inconnu (404) de invitation expirée/consommée (410).
 *
 * Aperçu retourné
 */
export type InvitationsPublicControllerPreviewResponse =
  O['InvitationsPublicController_preview']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// InvoiceDeliveriesController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/invoicing/invoice-deliveries/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invoicing/invoice-deliveries/{id}.
 *
 * Détail
 */
export type InvoiceDeliveriesControllerGetPathParams = NonNullable<
  O['InvoiceDeliveriesController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/invoicing/invoice-deliveries
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invoicing/invoice-deliveries.
 *
 * Liste
 */
export type InvoiceDeliveriesControllerListQuery = NonNullable<
  O['InvoiceDeliveriesController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// InvoiceLinesController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/invoicing/invoice-lines/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invoicing/invoice-lines/{id}.
 *
 * Détail
 */
export type InvoiceLinesControllerGetPathParams = NonNullable<
  O['InvoiceLinesController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/invoicing/invoice-lines
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invoicing/invoice-lines.
 *
 * Liste
 */
export type InvoiceLinesControllerListQuery = NonNullable<
  O['InvoiceLinesController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// InvoicePaymentsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/invoicing/invoice-payments/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invoicing/invoice-payments/{id}.
 *
 * Détail
 */
export type InvoicePaymentsControllerGetPathParams = NonNullable<
  O['InvoicePaymentsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/invoicing/invoice-payments
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invoicing/invoice-payments.
 *
 * Liste
 */
export type InvoicePaymentsControllerListQuery = NonNullable<
  O['InvoicePaymentsController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// InvoicesController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/invoicing/invoices/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/invoicing/invoices/{id}.
 *
 * Détail
 */
export type InvoicesControllerGetPathParams = NonNullable<
  O['InvoicesController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/invoicing/invoices
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/invoicing/invoices.
 *
 * Liste
 */
export type InvoicesControllerListQuery = NonNullable<
  O['InvoicesController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// JournalEntriesController
// ─────────────────────────────────────────────────────────────
// POST /v1/ledger/journals/entries
/**
 * En-têtes de requête de POST /v1/ledger/journals/entries.
 *
 * Créer un brouillon d’écriture manuelle
 *
 * Crée l’écriture et ses lignes atomiquement au statut brouillon. Chaque ligne doit contenir un débit ou un crédit non nul, jamais les deux. Le posting ultérieur vérifie l’équilibre, la période ouverte et la disponibilité des comptes.
 */
export type JournalEntriesControllerCreateHeader = NonNullable<
  O['JournalEntriesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/ledger/journals/entries.
 *
 * Créer un brouillon d’écriture manuelle
 *
 * Crée l’écriture et ses lignes atomiquement au statut brouillon. Chaque ligne doit contenir un débit ou un crédit non nul, jamais les deux. Le posting ultérieur vérifie l’équilibre, la période ouverte et la disponibilité des comptes.
 */
export type JournalEntriesControllerCreateBody = NonNullable<
  O['JournalEntriesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/ledger/journals/entries.
 *
 * Créer un brouillon d’écriture manuelle
 *
 * Crée l’écriture et ses lignes atomiquement au statut brouillon. Chaque ligne doit contenir un débit ou un crédit non nul, jamais les deux. Le posting ultérieur vérifie l’équilibre, la période ouverte et la disponibilité des comptes.
 */
export type JournalEntriesControllerCreateResponse =
  O['JournalEntriesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/ledger/journals/entries/{id}
/**
 * Paramètres de chemin de DELETE /v1/ledger/journals/entries/{id}.
 *
 * Supprimer un brouillon manuel
 *
 * Supprime uniquement un brouillon saisi manuellement; les écritures postées ou reliées à une source métier restent protégées.
 */
export type JournalEntriesControllerDeleteDraftPathParams = NonNullable<
  O['JournalEntriesController_deleteDraft']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/ledger/journals/entries/{id}.
 *
 * Supprimer un brouillon manuel
 *
 * Supprime uniquement un brouillon saisi manuellement; les écritures postées ou reliées à une source métier restent protégées.
 */
export type JournalEntriesControllerDeleteDraftHeader = NonNullable<
  O['JournalEntriesController_deleteDraft']['parameters']['header']
>;

// GET /v1/ledger/journals/entries/{id}
/**
 * Paramètres de chemin de GET /v1/ledger/journals/entries/{id}.
 *
 * Consulter une écriture et ses lignes
 *
 * Retourne les métadonnées de l’écriture de journal et ses lignes classées par numéro. Une écriture appartenant à une autre organisation est présentée comme introuvable.
 */
export type JournalEntriesControllerFindByIdPathParams = NonNullable<
  O['JournalEntriesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/journals/entries/{id}.
 *
 * Consulter une écriture et ses lignes
 *
 * Retourne les métadonnées de l’écriture de journal et ses lignes classées par numéro. Une écriture appartenant à une autre organisation est présentée comme introuvable.
 */
export type JournalEntriesControllerFindByIdResponse =
  O['JournalEntriesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/ledger/trial-balance
/**
 * Paramètres de requête de GET /v1/ledger/trial-balance.
 *
 * Consulter la balance générale du plan comptable courant
 *
 * Agrège les écritures postées et extournées du plan sélectionné, en devise de base. Les dates sont inclusives.
 */
export type JournalEntriesControllerGetTrialBalanceQuery = NonNullable<
  O['JournalEntriesController_getTrialBalance']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/trial-balance.
 *
 * Consulter la balance générale du plan comptable courant
 *
 * Agrège les écritures postées et extournées du plan sélectionné, en devise de base. Les dates sont inclusives.
 */
export type JournalEntriesControllerGetTrialBalanceResponse =
  O['JournalEntriesController_getTrialBalance']['responses']['200']['content']['application/json'];

// GET /v1/ledger/journals/entries
/**
 * Paramètres de requête de GET /v1/ledger/journals/entries.
 *
 * Lister les écritures de journal
 *
 * Retourne les écritures de l’organisation courante, chacune accompagnée de ses lignes. Les filtres facultatifs couvrent le statut, le journal et les dates; la pagination utilise limit et un curseur opaque.
 */
export type JournalEntriesControllerListQuery = NonNullable<
  O['JournalEntriesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/journals/entries.
 *
 * Lister les écritures de journal
 *
 * Retourne les écritures de l’organisation courante, chacune accompagnée de ses lignes. Les filtres facultatifs couvrent le statut, le journal et les dates; la pagination utilise limit et un curseur opaque.
 */
export type JournalEntriesControllerListResponse =
  O['JournalEntriesController_list']['responses']['200']['content']['application/json'];

// POST /v1/ledger/journals/entries/{id}/post
/**
 * Paramètres de chemin de POST /v1/ledger/journals/entries/{id}/post.
 *
 * Comptabiliser un brouillon
 *
 * Poste atomiquement les écritures équilibrées dans une période ouverte; l’écriture devient immuable.
 */
export type JournalEntriesControllerPostPathParams = NonNullable<
  O['JournalEntriesController_post']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/ledger/journals/entries/{id}/post.
 *
 * Comptabiliser un brouillon
 *
 * Poste atomiquement les écritures équilibrées dans une période ouverte; l’écriture devient immuable.
 */
export type JournalEntriesControllerPostHeader = NonNullable<
  O['JournalEntriesController_post']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 201 de POST /v1/ledger/journals/entries/{id}/post.
 *
 * Comptabiliser un brouillon
 *
 * Poste atomiquement les écritures équilibrées dans une période ouverte; l’écriture devient immuable.
 */
export type JournalEntriesControllerPostResponse =
  O['JournalEntriesController_post']['responses']['201']['content']['application/json'];

// POST /v1/ledger/journals/entries/{id}/reverse
/**
 * Paramètres de chemin de POST /v1/ledger/journals/entries/{id}/reverse.
 *
 * Extourner une écriture postée
 *
 * Crée et poste la contrepassation, puis marque l’écriture originale comme extournée. Les écritures sources métier utilisent leur flux de correction.
 */
export type JournalEntriesControllerReversePathParams = NonNullable<
  O['JournalEntriesController_reverse']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/ledger/journals/entries/{id}/reverse.
 *
 * Extourner une écriture postée
 *
 * Crée et poste la contrepassation, puis marque l’écriture originale comme extournée. Les écritures sources métier utilisent leur flux de correction.
 */
export type JournalEntriesControllerReverseHeader = NonNullable<
  O['JournalEntriesController_reverse']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/ledger/journals/entries/{id}/reverse.
 *
 * Extourner une écriture postée
 *
 * Crée et poste la contrepassation, puis marque l’écriture originale comme extournée. Les écritures sources métier utilisent leur flux de correction.
 */
export type JournalEntriesControllerReverseBody = NonNullable<
  O['JournalEntriesController_reverse']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/ledger/journals/entries/{id}/reverse.
 *
 * Extourner une écriture postée
 *
 * Crée et poste la contrepassation, puis marque l’écriture originale comme extournée. Les écritures sources métier utilisent leur flux de correction.
 */
export type JournalEntriesControllerReverseResponse =
  O['JournalEntriesController_reverse']['responses']['201']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// JournalLinesController
// ─────────────────────────────────────────────────────────────
// GET /v1/ledger/journals/lines
/**
 * Paramètres de requête de GET /v1/ledger/journals/lines.
 *
 * Lister les lignes de journal de l’organisation
 *
 * Retourne les lignes comptables de l’organisation courante. Un filtre facultatif journalEntryId limite la liste à une écriture; la pagination est basée sur un curseur keyset.
 */
export type JournalLinesControllerListQuery = NonNullable<
  O['JournalLinesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/journals/lines.
 *
 * Lister les lignes de journal de l’organisation
 *
 * Retourne les lignes comptables de l’organisation courante. Un filtre facultatif journalEntryId limite la liste à une écriture; la pagination est basée sur un curseur keyset.
 */
export type JournalLinesControllerListResponse =
  O['JournalLinesController_list']['responses']['200']['content']['application/json'];

// GET /v1/ledger/journals/entries/{journalEntryId}/lines
/**
 * Paramètres de requête de GET /v1/ledger/journals/entries/{journalEntryId}/lines.
 *
 * Lister les lignes d’une écriture de journal
 *
 * Vérifie que l’écriture existe dans l’organisation courante puis retourne ses lignes par numéro. L’UUID de l’écriture est fourni dans le chemin.
 */
export type JournalLinesControllerListForEntryQuery = NonNullable<
  O['JournalLinesController_listForEntry']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/ledger/journals/entries/{journalEntryId}/lines.
 *
 * Lister les lignes d’une écriture de journal
 *
 * Vérifie que l’écriture existe dans l’organisation courante puis retourne ses lignes par numéro. L’UUID de l’écriture est fourni dans le chemin.
 */
export type JournalLinesControllerListForEntryPathParams = NonNullable<
  O['JournalLinesController_listForEntry']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/journals/entries/{journalEntryId}/lines.
 *
 * Lister les lignes d’une écriture de journal
 *
 * Vérifie que l’écriture existe dans l’organisation courante puis retourne ses lignes par numéro. L’UUID de l’écriture est fourni dans le chemin.
 */
export type JournalLinesControllerListForEntryResponse =
  O['JournalLinesController_listForEntry']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// JournalsController
// ─────────────────────────────────────────────────────────────
// POST /v1/ledger/journals
/**
 * En-têtes de requête de POST /v1/ledger/journals.
 *
 * Créer un journal comptable
 *
 * Crée un journal propre à l’organisation après vérification d’un plan comptable validé. Le code doit être unique dans cette organisation.
 */
export type JournalsControllerCreateHeader = NonNullable<
  O['JournalsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/ledger/journals.
 *
 * Créer un journal comptable
 *
 * Crée un journal propre à l’organisation après vérification d’un plan comptable validé. Le code doit être unique dans cette organisation.
 */
export type JournalsControllerCreateBody = NonNullable<
  O['JournalsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/ledger/journals.
 *
 * Créer un journal comptable
 *
 * Crée un journal propre à l’organisation après vérification d’un plan comptable validé. Le code doit être unique dans cette organisation.
 */
export type JournalsControllerCreateResponse =
  O['JournalsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/ledger/journals/{id}
/**
 * Paramètres de chemin de DELETE /v1/ledger/journals/{id}.
 *
 * Supprimer un journal vide
 */
export type JournalsControllerDeletePathParams = NonNullable<
  O['JournalsController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/ledger/journals/{id}.
 *
 * Supprimer un journal vide
 */
export type JournalsControllerDeleteHeader = NonNullable<
  O['JournalsController_delete']['parameters']['header']
>;

// GET /v1/ledger/journals/{id}
/**
 * Paramètres de chemin de GET /v1/ledger/journals/{id}.
 *
 * Consulter un journal
 *
 * Retourne le journal uniquement s’il appartient à l’organisation courante; un identifiant externe est traité comme introuvable.
 */
export type JournalsControllerFindByIdPathParams = NonNullable<
  O['JournalsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/journals/{id}.
 *
 * Consulter un journal
 *
 * Retourne le journal uniquement s’il appartient à l’organisation courante; un identifiant externe est traité comme introuvable.
 */
export type JournalsControllerFindByIdResponse =
  O['JournalsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/ledger/journals
/**
 * Paramètres de requête de GET /v1/ledger/journals.
 *
 * Lister les journaux comptables
 *
 * Liste les journaux de l’organisation courante, triés par code, avec filtres facultatifs par type et état actif ainsi qu’une pagination keyset.
 */
export type JournalsControllerListQuery = NonNullable<
  O['JournalsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/journals.
 *
 * Lister les journaux comptables
 *
 * Liste les journaux de l’organisation courante, triés par code, avec filtres facultatifs par type et état actif ainsi qu’une pagination keyset.
 */
export type JournalsControllerListResponse =
  O['JournalsController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/ledger/journals/{id}
/**
 * Paramètres de chemin de PATCH /v1/ledger/journals/{id}.
 *
 * Modifier un journal comptable
 *
 * Met à jour les champs fournis. Le type fonctionnel ne peut pas changer après la première écriture; l’activation peut toutefois être modifiée.
 */
export type JournalsControllerUpdatePathParams = NonNullable<
  O['JournalsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/ledger/journals/{id}.
 *
 * Modifier un journal comptable
 *
 * Met à jour les champs fournis. Le type fonctionnel ne peut pas changer après la première écriture; l’activation peut toutefois être modifiée.
 */
export type JournalsControllerUpdateHeader = NonNullable<
  O['JournalsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/ledger/journals/{id}.
 *
 * Modifier un journal comptable
 *
 * Met à jour les champs fournis. Le type fonctionnel ne peut pas changer après la première écriture; l’activation peut toutefois être modifiée.
 */
export type JournalsControllerUpdateBody = NonNullable<
  O['JournalsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/ledger/journals/{id}.
 *
 * Modifier un journal comptable
 *
 * Met à jour les champs fournis. Le type fonctionnel ne peut pas changer après la première écriture; l’activation peut toutefois être modifiée.
 */
export type JournalsControllerUpdateResponse =
  O['JournalsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// LedgerAccountsController
// ─────────────────────────────────────────────────────────────
// POST /v1/ledger/accounts
/**
 * En-têtes de requête de POST /v1/ledger/accounts.
 *
 * Créer un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerCreateHeader = NonNullable<
  O['LedgerAccountsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/ledger/accounts.
 *
 * Créer un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerCreateBody = NonNullable<
  O['LedgerAccountsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/ledger/accounts.
 *
 * Créer un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerCreateResponse =
  O['LedgerAccountsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/ledger/accounts/{id}
/**
 * Paramètres de chemin de DELETE /v1/ledger/accounts/{id}.
 *
 * Désactiver un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerDisablePathParams = NonNullable<
  O['LedgerAccountsController_disable']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/ledger/accounts/{id}.
 *
 * Désactiver un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerDisableHeader = NonNullable<
  O['LedgerAccountsController_disable']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/ledger/accounts/{id}.
 *
 * Désactiver un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerDisableResponse =
  O['LedgerAccountsController_disable']['responses']['200']['content']['application/json'];

// GET /v1/ledger/accounts/{id}
/**
 * Paramètres de chemin de GET /v1/ledger/accounts/{id}.
 *
 * Consulter un compte du plan organisationnel
 */
export type LedgerAccountsControllerFindByIdPathParams = NonNullable<
  O['LedgerAccountsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/accounts/{id}.
 *
 * Consulter un compte du plan organisationnel
 */
export type LedgerAccountsControllerFindByIdResponse =
  O['LedgerAccountsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/ledger/accounts
/**
 * Paramètres de requête de GET /v1/ledger/accounts.
 *
 * Lister les comptes du plan et les sous-comptes de l’organisation
 *
 * Fusionne les comptes globaux du plan validé et les comptes auxiliaires de cette organisation.
 */
export type LedgerAccountsControllerListQuery = NonNullable<
  O['LedgerAccountsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/ledger/accounts.
 *
 * Lister les comptes du plan et les sous-comptes de l’organisation
 *
 * Fusionne les comptes globaux du plan validé et les comptes auxiliaires de cette organisation.
 */
export type LedgerAccountsControllerListResponse =
  O['LedgerAccountsController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/ledger/accounts/{id}
/**
 * Paramètres de chemin de PATCH /v1/ledger/accounts/{id}.
 *
 * Modifier un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerUpdatePathParams = NonNullable<
  O['LedgerAccountsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/ledger/accounts/{id}.
 *
 * Modifier un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerUpdateHeader = NonNullable<
  O['LedgerAccountsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/ledger/accounts/{id}.
 *
 * Modifier un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerUpdateBody = NonNullable<
  O['LedgerAccountsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/ledger/accounts/{id}.
 *
 * Modifier un compte auxiliaire organisationnel
 */
export type LedgerAccountsControllerUpdateResponse =
  O['LedgerAccountsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// LocalesController
// ─────────────────────────────────────────────────────────────
// POST /v1/reference/locales
/**
 * Corps JSON de la requête de POST /v1/reference/locales.
 *
 * Créer une locale (admin plateforme)
 *
 * Crée une nouvelle locale. `isRtl = false` et `isEnabled = true` par défaut. Requiert un rôle plateforme actif.
 */
export type LocalesControllerCreateBody = NonNullable<
  O['LocalesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/reference/locales.
 *
 * Créer une locale (admin plateforme)
 *
 * Crée une nouvelle locale. `isRtl = false` et `isEnabled = true` par défaut. Requiert un rôle plateforme actif.
 */
export type LocalesControllerCreateResponse =
  O['LocalesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/reference/locales/{code}
/**
 * Paramètres de chemin de DELETE /v1/reference/locales/{code}.
 *
 * Supprimer une locale (admin plateforme)
 *
 * Supprime définitivement une locale. Échoue (409) si référencée par un utilisateur, un pays ou un modèle de message. Pour « retirer » une locale d’usage, préférer `PATCH { isEnabled: false }`.
 */
export type LocalesControllerDeletePathParams = NonNullable<
  O['LocalesController_delete']['parameters']['path']
>;

// GET /v1/reference/locales/{code}
/**
 * Paramètres de chemin de GET /v1/reference/locales/{code}.
 *
 * Détail d’une locale (public)
 *
 * Retourne la locale identifiée par `:code` (ISO 639, 2–3 lettres minuscules). Endpoint anonyme.
 */
export type LocalesControllerFindByCodePathParams = NonNullable<
  O['LocalesController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/locales/{code}.
 *
 * Détail d’une locale (public)
 *
 * Retourne la locale identifiée par `:code` (ISO 639, 2–3 lettres minuscules). Endpoint anonyme.
 */
export type LocalesControllerFindByCodeResponse =
  O['LocalesController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/reference/locales
/**
 * Paramètres de requête de GET /v1/reference/locales.
 *
 * Liste paginée des locales (public)
 *
 * Retourne les locales avec recherche `q` sur le code et le nom, filtres `isEnabled` et `isRtl`, et pagination keyset. Endpoint anonyme — utilisé par les pages de login/register.
 */
export type LocalesControllerListQuery = NonNullable<
  O['LocalesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/locales.
 *
 * Liste paginée des locales (public)
 *
 * Retourne les locales avec recherche `q` sur le code et le nom, filtres `isEnabled` et `isRtl`, et pagination keyset. Endpoint anonyme — utilisé par les pages de login/register.
 */
export type LocalesControllerListResponse =
  O['LocalesController_list']['responses']['200']['content']['application/json'];

// GET /v1/reference/locales/enabled
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/locales/enabled.
 *
 * Locales activées (public)
 *
 * Retourne les locales activées (`is_enabled = TRUE`) — endpoint anonyme critique pour le sélecteur de langue du login/register. Pas de pagination.
 *
 * Liste des locales activées
 */
export type LocalesControllerListEnabledResponse =
  O['LocalesController_listEnabled']['responses']['200']['content']['application/json'];

// PATCH /v1/reference/locales/{code}
/**
 * Paramètres de chemin de PATCH /v1/reference/locales/{code}.
 *
 * Mettre à jour une locale (admin plateforme)
 *
 * Met à jour partiellement une locale. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type LocalesControllerUpdatePathParams = NonNullable<
  O['LocalesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/reference/locales/{code}.
 *
 * Mettre à jour une locale (admin plateforme)
 *
 * Met à jour partiellement une locale. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type LocalesControllerUpdateBody = NonNullable<
  O['LocalesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/reference/locales/{code}.
 *
 * Mettre à jour une locale (admin plateforme)
 *
 * Met à jour partiellement une locale. Le `code` est immuable. Requiert un rôle plateforme actif.
 */
export type LocalesControllerUpdateResponse =
  O['LocalesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// MeController
// ─────────────────────────────────────────────────────────────
// PATCH /v1/me/password
/**
 * Corps JSON de la requête de PATCH /v1/me/password.
 *
 * Changer ou définir son mot de passe
 *
 * Change (ou définit) le mot de passe de l’utilisateur courant. Révoque toutes les AUTRES sessions actives. Utilisé notamment pour débloquer l’unlink du dernier provider OAuth (`oauth.last_auth_method`).
 */
export type MeControllerChangePasswordEndpointBody = NonNullable<
  O['MeController_changePasswordEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/me/password.
 *
 * Changer ou définir son mot de passe
 *
 * Change (ou définit) le mot de passe de l’utilisateur courant. Révoque toutes les AUTRES sessions actives. Utilisé notamment pour débloquer l’unlink du dernier provider OAuth (`oauth.last_auth_method`).
 *
 * Mot de passe changé (ou défini), autres sessions révoquées.
 */
export type MeControllerChangePasswordEndpointResponse =
  O['MeController_changePasswordEndpoint']['responses']['200']['content']['application/json'];

// POST /v1/me/business-parties/join
/**
 * Réponse JSON HTTP 200 de POST /v1/me/business-parties/join.
 *
 * Rejoindre le portail client de l’organisation courante
 *
 * Crée une fiche client pour le compte authentifié dans l’organisation portée par la session org-scoped. Répéter la demande est sans effet.
 */
export type MeControllerJoinOrganizationPortalResponse =
  O['MeController_joinOrganizationPortal']['responses']['200']['content']['application/json'];

// GET /v1/me/oauth/identities
/**
 * Paramètres de requête de GET /v1/me/oauth/identities.
 *
 * Lister les liens OAuth de l’utilisateur
 *
 * Retourne les liens OAuth actifs de l’utilisateur (3 max — un par provider whitelisté). Le champ `subject` n’est jamais exposé (anti-fingerprinting).
 */
export type MeControllerListOAuthIdentitiesQuery = NonNullable<
  O['MeController_listOAuthIdentities']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/me/oauth/identities.
 *
 * Lister les liens OAuth de l’utilisateur
 *
 * Retourne les liens OAuth actifs de l’utilisateur (3 max — un par provider whitelisté). Le champ `subject` n’est jamais exposé (anti-fingerprinting).
 */
export type MeControllerListOAuthIdentitiesResponse =
  O['MeController_listOAuthIdentities']['responses']['200']['content']['application/json'];

// GET /v1/me/sessions
/**
 * Paramètres de requête de GET /v1/me/sessions.
 *
 * Liste des sessions de l'utilisateur
 *
 * Retourne les sessions actives (ou toutes avec `includeRevoked=true`). La session courante porte `isCurrent=true`.
 */
export type MeControllerListSessionsQuery = NonNullable<
  O['MeController_listSessions']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/me/sessions.
 *
 * Liste des sessions de l'utilisateur
 *
 * Retourne les sessions actives (ou toutes avec `includeRevoked=true`). La session courante porte `isCurrent=true`.
 */
export type MeControllerListSessionsResponse =
  O['MeController_listSessions']['responses']['200']['content']['application/json'];

// GET /v1/me/permissions
/**
 * Paramètres de requête de GET /v1/me/permissions.
 *
 * Mes permissions effectives
 *
 * Retourne les codes de permission effectifs de l’utilisateur authentifié dans l’organisation ciblée (filtre par période optionnel). Source de vérité : vue `v_user_effective_permissions`. Renvoie `{ permissions: [] }` si aucune permission (membre suspendu, org inconnue, etc.) — fail-closed, pas de 404.
 */
export type MeControllerMyPermissionsQuery = NonNullable<
  O['MeController_myPermissions']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/me/permissions.
 *
 * Mes permissions effectives
 *
 * Retourne les codes de permission effectifs de l’utilisateur authentifié dans l’organisation ciblée (filtre par période optionnel). Source de vérité : vue `v_user_effective_permissions`. Renvoie `{ permissions: [] }` si aucune permission (membre suspendu, org inconnue, etc.) — fail-closed, pas de 404.
 *
 * Codes de permission effectifs (triés alphabétiquement)
 */
export type MeControllerMyPermissionsResponse =
  O['MeController_myPermissions']['responses']['200']['content']['application/json'];

// GET /v1/me/platform-permissions
/**
 * Réponse JSON HTTP 200 de GET /v1/me/platform-permissions.
 *
 * Mes permissions plateforme
 *
 * Retourne les permissions `platform.*` issues des assignations de rôle plateforme actives. Ces droits sont distincts des grants organisationnels et ne donnent aucun accès à une organisation.
 *
 * Codes de permission plateforme (triés alphabétiquement)
 */
export type MeControllerMyPlatformPermissionsResponse =
  O['MeController_myPlatformPermissions']['responses']['200']['content']['application/json'];

// POST /v1/me/oauth/{provider}/authorize
/**
 * Paramètres de chemin de POST /v1/me/oauth/{provider}/authorize.
 *
 * Obtenir l’URL d’autorisation OAuth (link popup)
 *
 * Génère `{ authorizationUrl, state }` pour lier un provider OAuth à un compte existant (flow popup). Consomme un nonce Redis ; state à renvoyer au `POST /v1/auth/oauth/:provider/link`.
 */
export type MeControllerOauthAuthorizeJsonPathParams = NonNullable<
  O['MeController_oauthAuthorizeJson']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/me/oauth/{provider}/authorize.
 *
 * Obtenir l’URL d’autorisation OAuth (link popup)
 *
 * Génère `{ authorizationUrl, state }` pour lier un provider OAuth à un compte existant (flow popup). Consomme un nonce Redis ; state à renvoyer au `POST /v1/auth/oauth/:provider/link`.
 *
 * URL d’autorisation + state générés
 */
export type MeControllerOauthAuthorizeJsonResponse =
  O['MeController_oauthAuthorizeJson']['responses']['200']['content']['application/json'];

// GET /v1/me
/**
 * Réponse JSON HTTP 200 de GET /v1/me.
 *
 * Profil de l'utilisateur courant
 *
 * Retourne la fiche complète (sans champ sensible) de l'utilisateur authentifié.
 */
export type MeControllerProfileResponse =
  O['MeController_profile']['responses']['200']['content']['application/json'];

// POST /v1/me/contact-change/request
/**
 * Corps JSON de la requête de POST /v1/me/contact-change/request.
 *
 * Demander un changement d’email ou de téléphone
 *
 * Étape 1 du flow de changement de contact sécurisé. Met en file un code de vérification au NOUVEAU contact (mail si email, SMS si téléphone) et envoie une notification à l’ANCIEN email avec un lien d’annulation valide 24 h. Le code expirera en 15 min. Le changement effectif n’a lieu qu’après `POST /me/contact-change/verify` (mode session) OU `POST /auth/contact-change/verify` (mode token).
 */
export type MeControllerRequestContactChangeEndpointBody = NonNullable<
  O['MeController_requestContactChangeEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/me/contact-change/request.
 *
 * Demander un changement d’email ou de téléphone
 *
 * Étape 1 du flow de changement de contact sécurisé. Met en file un code de vérification au NOUVEAU contact (mail si email, SMS si téléphone) et envoie une notification à l’ANCIEN email avec un lien d’annulation valide 24 h. Le code expirera en 15 min. Le changement effectif n’a lieu qu’après `POST /me/contact-change/verify` (mode session) OU `POST /auth/contact-change/verify` (mode token).
 *
 * Demande de livraison du code enregistrée pour le nouveau contact. Une notification de sécurité est envoyée à l’ancien contact (si applicable).
 */
export type MeControllerRequestContactChangeEndpointResponse =
  O['MeController_requestContactChangeEndpoint']['responses']['200']['content']['application/json'];

// DELETE /v1/me/sessions
/**
 * Corps JSON de la requête de DELETE /v1/me/sessions.
 *
 * Déconnecter tous les autres appareils
 *
 * Révoque toutes les sessions actives de l'utilisateur sauf la session courante. Utile après détection d’une compromission.
 */
export type MeControllerRevokeAllOtherSessionsBody = NonNullable<
  O['MeController_revokeAllOtherSessions']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/me/sessions.
 *
 * Déconnecter tous les autres appareils
 *
 * Révoque toutes les sessions actives de l'utilisateur sauf la session courante. Utile après détection d’une compromission.
 *
 * Nombre de sessions révoquées
 */
export type MeControllerRevokeAllOtherSessionsResponse =
  O['MeController_revokeAllOtherSessions']['responses']['200']['content']['application/json'];

// DELETE /v1/me/sessions/{id}
/**
 * Paramètres de chemin de DELETE /v1/me/sessions/{id}.
 *
 * Révoquer une session
 *
 * Révoque la session identifiée par `id`. Retourne 404 si la session n'existe pas ou n'appartient pas à l'utilisateur.
 */
export type MeControllerRevokeSessionPathParams = NonNullable<
  O['MeController_revokeSession']['parameters']['path']
>;
/**
 * Corps JSON de la requête de DELETE /v1/me/sessions/{id}.
 *
 * Révoquer une session
 *
 * Révoque la session identifiée par `id`. Retourne 404 si la session n'existe pas ou n'appartient pas à l'utilisateur.
 */
export type MeControllerRevokeSessionBody = NonNullable<
  O['MeController_revokeSession']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/me/sessions/{id}.
 *
 * Révoquer une session
 *
 * Révoque la session identifiée par `id`. Retourne 404 si la session n'existe pas ou n'appartient pas à l'utilisateur.
 */
export type MeControllerRevokeSessionResponse =
  O['MeController_revokeSession']['responses']['200']['content']['application/json'];

// PATCH /v1/me/sessions/current/organization
/**
 * Corps JSON de la requête de PATCH /v1/me/sessions/current/organization.
 *
 * Choisir l’organisation active sur cet appareil
 *
 * Associe une organisation accessible à la session courante ou passe organizationId à null pour la désassocier. La sélection est validée côté serveur et conservée avec cette session.
 */
export type MeControllerSetCurrentSessionOrganizationBody = NonNullable<
  O['MeController_setCurrentSessionOrganization']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/me/sessions/current/organization.
 *
 * Choisir l’organisation active sur cet appareil
 *
 * Associe une organisation accessible à la session courante ou passe organizationId à null pour la désassocier. La sélection est validée côté serveur et conservée avec cette session.
 */
export type MeControllerSetCurrentSessionOrganizationResponse =
  O['MeController_setCurrentSessionOrganization']['responses']['200']['content']['application/json'];

// PATCH /v1/me
/**
 * Corps JSON de la requête de PATCH /v1/me.
 *
 * Mise à jour du profil
 *
 * Met à jour `fullName` ou `locale`.
 */
export type MeControllerUpdateProfileBody = NonNullable<
  O['MeController_updateProfile']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/me.
 *
 * Mise à jour du profil
 *
 * Met à jour `fullName` ou `locale`.
 */
export type MeControllerUpdateProfileResponse =
  O['MeController_updateProfile']['responses']['200']['content']['application/json'];

// POST /v1/me/contact-change/verify
/**
 * Corps JSON de la requête de POST /v1/me/contact-change/verify.
 *
 * Vérifier le code de changement de contact (mode session)
 *
 * Étape 2 du flow de changement de contact — mode session. Vérifie le code à 6 chiffres reçu au NOUVEAU contact ET applique effectivement le changement. Révoque les AUTRES sessions (la session courante est préservée). Pour le mode « clic sur lien email », voir `POST /v1/auth/contact-change/verify`.
 */
export type MeControllerVerifyContactChangeEndpointBody = NonNullable<
  O['MeController_verifyContactChangeEndpoint']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/me/contact-change/verify.
 *
 * Vérifier le code de changement de contact (mode session)
 *
 * Étape 2 du flow de changement de contact — mode session. Vérifie le code à 6 chiffres reçu au NOUVEAU contact ET applique effectivement le changement. Révoque les AUTRES sessions (la session courante est préservée). Pour le mode « clic sur lien email », voir `POST /v1/auth/contact-change/verify`.
 *
 * Changement appliqué, sessions autres révoquées.
 */
export type MeControllerVerifyContactChangeEndpointResponse =
  O['MeController_verifyContactChangeEndpoint']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// MfaFactorsController
// ─────────────────────────────────────────────────────────────
// POST /v1/me/mfa/factors/{id}/confirm
/**
 * Paramètres de chemin de POST /v1/me/mfa/factors/{id}/confirm.
 *
 * Confirmer un facteur TOTP
 *
 * Vérifie le premier code TOTP généré par l’authenticator de l’utilisateur, puis marque le facteur comme actif.
 */
export type MfaFactorsControllerConfirmPathParams = NonNullable<
  O['MfaFactorsController_confirm']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/me/mfa/factors/{id}/confirm.
 *
 * Confirmer un facteur TOTP
 *
 * Vérifie le premier code TOTP généré par l’authenticator de l’utilisateur, puis marque le facteur comme actif.
 */
export type MfaFactorsControllerConfirmBody = NonNullable<
  O['MfaFactorsController_confirm']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/me/mfa/factors/{id}/confirm.
 *
 * Confirmer un facteur TOTP
 *
 * Vérifie le premier code TOTP généré par l’authenticator de l’utilisateur, puis marque le facteur comme actif.
 */
export type MfaFactorsControllerConfirmResponse =
  O['MfaFactorsController_confirm']['responses']['200']['content']['application/json'];

// POST /v1/me/mfa/factors
/**
 * Corps JSON de la requête de POST /v1/me/mfa/factors.
 *
 * Enrôler un facteur TOTP
 *
 * Génère un secret TOTP et 10 codes de secours, à afficher à l’utilisateur. Le facteur reste non confirmé jusqu’à `POST /:id/confirm` avec un premier code valide.
 */
export type MfaFactorsControllerEnrollBody = NonNullable<
  O['MfaFactorsController_enroll']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/me/mfa/factors.
 *
 * Enrôler un facteur TOTP
 *
 * Génère un secret TOTP et 10 codes de secours, à afficher à l’utilisateur. Le facteur reste non confirmé jusqu’à `POST /:id/confirm` avec un premier code valide.
 */
export type MfaFactorsControllerEnrollResponse =
  O['MfaFactorsController_enroll']['responses']['201']['content']['application/json'];

// GET /v1/me/mfa/factors
/**
 * Paramètres de requête de GET /v1/me/mfa/factors.
 *
 * Liste des facteurs MFA
 *
 * Retourne les facteurs MFA de l’utilisateur (actifs par défaut, ou tous avec `includeRevoked=true`).
 */
export type MfaFactorsControllerListQuery = NonNullable<
  O['MfaFactorsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/me/mfa/factors.
 *
 * Liste des facteurs MFA
 *
 * Retourne les facteurs MFA de l’utilisateur (actifs par défaut, ou tous avec `includeRevoked=true`).
 */
export type MfaFactorsControllerListResponse =
  O['MfaFactorsController_list']['responses']['200']['content']['application/json'];

// DELETE /v1/me/mfa/factors/{id}
/**
 * Paramètres de chemin de DELETE /v1/me/mfa/factors/{id}.
 *
 * Révoquer un facteur MFA
 *
 * Révoque le facteur. Si c’est un TOTP, ses codes de secours sont supprimés dans la foulée.
 */
export type MfaFactorsControllerRevokePathParams = NonNullable<
  O['MfaFactorsController_revoke']['parameters']['path']
>;
/**
 * Corps JSON de la requête de DELETE /v1/me/mfa/factors/{id}.
 *
 * Révoquer un facteur MFA
 *
 * Révoque le facteur. Si c’est un TOTP, ses codes de secours sont supprimés dans la foulée.
 */
export type MfaFactorsControllerRevokeBody = NonNullable<
  O['MfaFactorsController_revoke']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/me/mfa/factors/{id}.
 *
 * Révoquer un facteur MFA
 *
 * Révoque le facteur. Si c’est un TOTP, ses codes de secours sont supprimés dans la foulée.
 */
export type MfaFactorsControllerRevokeResponse =
  O['MfaFactorsController_revoke']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// MfaRecoveryCodesController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/mfa/recovery-codes
/**
 * Réponse JSON HTTP 200 de GET /v1/me/mfa/recovery-codes.
 *
 * Liste des codes de secours (métadonnées)
 *
 * Retourne le nombre de codes restants et les métadonnées de chaque code. Les codes en clair ne sont jamais renvoyés ici.
 */
export type MfaRecoveryCodesControllerListResponse =
  O['MfaRecoveryCodesController_list']['responses']['200']['content']['application/json'];

// POST /v1/me/mfa/recovery-codes
/**
 * Corps JSON de la requête de POST /v1/me/mfa/recovery-codes.
 *
 * Régénérer les codes de secours
 *
 * Supprime les anciens codes et génère 10 nouveaux codes en clair (retournés UNE SEULE FOIS).
 */
export type MfaRecoveryCodesControllerRegenerateBody = NonNullable<
  O['MfaRecoveryCodesController_regenerate']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/me/mfa/recovery-codes.
 *
 * Régénérer les codes de secours
 *
 * Supprime les anciens codes et génère 10 nouveaux codes en clair (retournés UNE SEULE FOIS).
 */
export type MfaRecoveryCodesControllerRegenerateResponse =
  O['MfaRecoveryCodesController_regenerate']['responses']['201']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// MyOrganizationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/organizations
/**
 * Réponse JSON HTTP 200 de GET /v1/me/organizations.
 *
 * Mes organisations
 *
 * Retourne toutes les organisations accessibles au compte authentifié : celles où il est membre staff (backoffice) ET celles où il est client ou fournisseur (portail). Un compte peut apparaître deux fois pour la même organisation (staff + client) — utiliser `(id, kind)` comme clé de liste. Les détails et exercices respectent `organization.read`, les compteurs de membres et invitations `members.read`; les entrées client/fournisseur n'exposent que leurs propres notifications non lues.
 *
 * Liste des organisations accessibles au compte
 */
export type MyOrganizationsControllerListResponse =
  O['MyOrganizationsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// NotificationPreferencesController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/notification-preferences
/**
 * Paramètres de requête de GET /v1/me/notification-preferences.
 *
 * List notification preferences for the authenticated user
 */
export type NotificationPreferencesControllerListQuery = NonNullable<
  O['NotificationPreferencesController_list']['parameters']['query']
>;

// PATCH /v1/me/notification-preferences/{eventType}/{channel}
/**
 * Paramètres de chemin de PATCH /v1/me/notification-preferences/{eventType}/{channel}.
 *
 * Set a notification channel preference for the authenticated user
 */
export type NotificationPreferencesControllerSetEnabledPathParams = NonNullable<
  O['NotificationPreferencesController_setEnabled']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// NotificationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/notifications/{id}
/**
 * Paramètres de chemin de GET /v1/me/notifications/{id}.
 *
 * Get one notification belonging to the authenticated user
 */
export type NotificationsControllerGetPathParams = NonNullable<
  O['NotificationsController_get']['parameters']['path']
>;

// GET /v1/me/notifications
/**
 * Paramètres de requête de GET /v1/me/notifications.
 *
 * List notifications for the authenticated user
 */
export type NotificationsControllerListQuery = NonNullable<
  O['NotificationsController_list']['parameters']['query']
>;

// PATCH /v1/me/notifications/{id}/read
/**
 * Paramètres de chemin de PATCH /v1/me/notifications/{id}/read.
 *
 * Mark one owned notification as read
 */
export type NotificationsControllerMarkReadPathParams = NonNullable<
  O['NotificationsController_markRead']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// OAuthController
// ─────────────────────────────────────────────────────────────
// GET /v1/auth/oauth/{provider}
/**
 * Paramètres de requête de GET /v1/auth/oauth/{provider}.
 *
 * Initie un flow OAuth (redirection provider)
 *
 * Redirige l’utilisateur vers le provider OAuth (Google, Facebook, Apple) avec un state CSRF signé HMAC + nonce Redis. Si le client envoie `Accept: application/json`, retourne `200` avec l’URL d’autorisation (SPA). Sinon, `302` vers le provider (browser). Query optionnelle `?org=<slug>` pour un login org-scoped.
 */
export type OAuthControllerAuthorizeQuery = NonNullable<
  O['OAuthController_authorize']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/auth/oauth/{provider}.
 *
 * Initie un flow OAuth (redirection provider)
 *
 * Redirige l’utilisateur vers le provider OAuth (Google, Facebook, Apple) avec un state CSRF signé HMAC + nonce Redis. Si le client envoie `Accept: application/json`, retourne `200` avec l’URL d’autorisation (SPA). Sinon, `302` vers le provider (browser). Query optionnelle `?org=<slug>` pour un login org-scoped.
 */
export type OAuthControllerAuthorizePathParams = NonNullable<
  O['OAuthController_authorize']['parameters']['path']
>;
/**
 * En-têtes de requête de GET /v1/auth/oauth/{provider}.
 *
 * Initie un flow OAuth (redirection provider)
 *
 * Redirige l’utilisateur vers le provider OAuth (Google, Facebook, Apple) avec un state CSRF signé HMAC + nonce Redis. Si le client envoie `Accept: application/json`, retourne `200` avec l’URL d’autorisation (SPA). Sinon, `302` vers le provider (browser). Query optionnelle `?org=<slug>` pour un login org-scoped.
 */
export type OAuthControllerAuthorizeHeader = NonNullable<
  O['OAuthController_authorize']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/auth/oauth/{provider}.
 *
 * Initie un flow OAuth (redirection provider)
 *
 * Redirige l’utilisateur vers le provider OAuth (Google, Facebook, Apple) avec un state CSRF signé HMAC + nonce Redis. Si le client envoie `Accept: application/json`, retourne `200` avec l’URL d’autorisation (SPA). Sinon, `302` vers le provider (browser). Query optionnelle `?org=<slug>` pour un login org-scoped.
 *
 * URL d’autorisation + state (mode JSON — SPA)
 */
export type OAuthControllerAuthorizeResponse =
  O['OAuthController_authorize']['responses']['200']['content']['application/json'];

// GET /v1/auth/oauth/{provider}/callback
/**
 * Paramètres de requête de GET /v1/auth/oauth/{provider}/callback.
 *
 * Callback OAuth (retour provider)
 *
 * Reçoit le code d’autorisation (ou `access_denied`) du provider. Pose le cookie `guc_session` et redirige vers `oauth.successRedirectUri` si succès. Sinon redirige vers `/login?oauth_link=...` (compte existant, anti-takeover) ou `/login?oauth_cancelled=...` (refus utilisateur).
 */
export type OAuthControllerCallbackQuery = NonNullable<
  O['OAuthController_callback']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/auth/oauth/{provider}/callback.
 *
 * Callback OAuth (retour provider)
 *
 * Reçoit le code d’autorisation (ou `access_denied`) du provider. Pose le cookie `guc_session` et redirige vers `oauth.successRedirectUri` si succès. Sinon redirige vers `/login?oauth_link=...` (compte existant, anti-takeover) ou `/login?oauth_cancelled=...` (refus utilisateur).
 */
export type OAuthControllerCallbackPathParams = NonNullable<
  O['OAuthController_callback']['parameters']['path']
>;

// POST /v1/auth/oauth/{provider}/link
/**
 * Paramètres de chemin de POST /v1/auth/oauth/{provider}/link.
 *
 * Lie un provider OAuth à un compte existant
 *
 * Finalise une liaison OAuth depuis les paramètres. Le frontend a fait sa propre OAuth dance (popup), POST `{ code, state }` pour rattacher le provider au compte authentifié. Anti-CSRF : `state.userId` doit matcher `ctx.userId`.
 */
export type OAuthControllerLinkPathParams = NonNullable<
  O['OAuthController_link']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/auth/oauth/{provider}/link.
 *
 * Lie un provider OAuth à un compte existant
 *
 * Finalise une liaison OAuth depuis les paramètres. Le frontend a fait sa propre OAuth dance (popup), POST `{ code, state }` pour rattacher le provider au compte authentifié. Anti-CSRF : `state.userId` doit matcher `ctx.userId`.
 */
export type OAuthControllerLinkBody = NonNullable<
  O['OAuthController_link']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/auth/oauth/{provider}/link.
 *
 * Lie un provider OAuth à un compte existant
 *
 * Finalise une liaison OAuth depuis les paramètres. Le frontend a fait sa propre OAuth dance (popup), POST `{ code, state }` pour rattacher le provider au compte authentifié. Anti-CSRF : `state.userId` doit matcher `ctx.userId`.
 *
 * Provider lié
 */
export type OAuthControllerLinkResponse =
  O['OAuthController_link']['responses']['200']['content']['application/json'];

// DELETE /v1/auth/oauth/{provider}/unlink
/**
 * Paramètres de chemin de DELETE /v1/auth/oauth/{provider}/unlink.
 *
 * Délie un provider OAuth du compte
 *
 * Retire le lien OAuth pour l’utilisateur courant. Refuse 422 si c’est le dernier moyen d’authentification (compte sans password). Retourne 404 si le lien n’existe pas.
 */
export type OAuthControllerUnlinkPathParams = NonNullable<
  O['OAuthController_unlink']['parameters']['path']
>;
/**
 * Corps JSON de la requête de DELETE /v1/auth/oauth/{provider}/unlink.
 *
 * Délie un provider OAuth du compte
 *
 * Retire le lien OAuth pour l’utilisateur courant. Refuse 422 si c’est le dernier moyen d’authentification (compte sans password). Retourne 404 si le lien n’existe pas.
 */
export type OAuthControllerUnlinkBody = NonNullable<
  O['OAuthController_unlink']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/auth/oauth/{provider}/unlink.
 *
 * Délie un provider OAuth du compte
 *
 * Retire le lien OAuth pour l’utilisateur courant. Refuse 422 si c’est le dernier moyen d’authentification (compte sans password). Retourne 404 si le lien n’existe pas.
 *
 * Provider délié
 */
export type OAuthControllerUnlinkResponse =
  O['OAuthController_unlink']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ObligationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/tax/organization-obligations/{id}
/**
 * Paramètres de chemin de GET /v1/tax/organization-obligations/{id}.
 *
 * Consulter une obligation fiscale
 *
 * Retourne le détail d’une obligation appartenant à l’organisation active. Un identifiant d’un autre tenant n’est pas divulgué.
 */
export type ObligationsControllerFindByIdPathParams = NonNullable<
  O['ObligationsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/organization-obligations/{id}.
 *
 * Consulter une obligation fiscale
 *
 * Retourne le détail d’une obligation appartenant à l’organisation active. Un identifiant d’un autre tenant n’est pas divulgué.
 *
 * Obligation trouvée dans le tenant actif.
 */
export type ObligationsControllerFindByIdResponse =
  O['ObligationsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/tax/organization-obligations
/**
 * Paramètres de requête de GET /v1/tax/organization-obligations.
 *
 * Lister les obligations fiscales de l’organisation
 *
 * Retourne les obligations du tenant actif, y compris les informations de déclaration et les indicateurs calculés d’échéance. Le tenant est dérivé de la session et aucun organizationId n’est accepté.
 */
export type ObligationsControllerListQuery = NonNullable<
  O['ObligationsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/organization-obligations.
 *
 * Lister les obligations fiscales de l’organisation
 *
 * Retourne les obligations du tenant actif, y compris les informations de déclaration et les indicateurs calculés d’échéance. Le tenant est dérivé de la session et aucun organizationId n’est accepté.
 *
 * Page des obligations de l’organisation active.
 */
export type ObligationsControllerListResponse =
  O['ObligationsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ObligationTypesController
// ─────────────────────────────────────────────────────────────
// GET /v1/tax/obligation-types/{id}
/**
 * Paramètres de chemin de GET /v1/tax/obligation-types/{id}.
 *
 * Consulter un type d’obligation applicable à l’organisation
 *
 * Retourne un type actif global ou défini pour le pays de l’organisation. Un type absent, inactif ou non applicable produit la même réponse 404.
 */
export type ObligationTypesControllerFindByIdPathParams = NonNullable<
  O['ObligationTypesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/obligation-types/{id}.
 *
 * Consulter un type d’obligation applicable à l’organisation
 *
 * Retourne un type actif global ou défini pour le pays de l’organisation. Un type absent, inactif ou non applicable produit la même réponse 404.
 *
 * Type actif applicable à l’organisation.
 */
export type ObligationTypesControllerFindByIdResponse =
  O['ObligationTypesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/tax/obligation-types
/**
 * Paramètres de requête de GET /v1/tax/obligation-types.
 *
 * Lister les types d’obligations disponibles pour l’organisation
 *
 * Retourne les types actifs globaux et ceux applicables au pays de l’organisation. Le pays est dérivé côté serveur et ne peut pas être fourni comme filtre par le client.
 */
export type ObligationTypesControllerListQuery = NonNullable<
  O['ObligationTypesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/obligation-types.
 *
 * Lister les types d’obligations disponibles pour l’organisation
 *
 * Retourne les types actifs globaux et ceux applicables au pays de l’organisation. Le pays est dérivé côté serveur et ne peut pas être fourni comme filtre par le client.
 *
 * Page des types actifs applicables à l’organisation.
 */
export type ObligationTypesControllerListResponse =
  O['ObligationTypesController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// OrganizationAuthoritiesController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/authorities
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/authorities.
 *
 * Rattacher une administration
 *
 * Crée un rattachement administratif et, si fournis, ses identifiants et périodes de régime atomiquement. Une seule administration peut être principale pour l’organisation.
 */
export type OrganizationAuthoritiesControllerCreatePathParams = NonNullable<
  O['OrganizationAuthoritiesController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/authorities.
 *
 * Rattacher une administration
 *
 * Crée un rattachement administratif et, si fournis, ses identifiants et périodes de régime atomiquement. Une seule administration peut être principale pour l’organisation.
 */
export type OrganizationAuthoritiesControllerCreateBody = NonNullable<
  O['OrganizationAuthoritiesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/{organizationId}/authorities.
 *
 * Rattacher une administration
 *
 * Crée un rattachement administratif et, si fournis, ses identifiants et périodes de régime atomiquement. Une seule administration peut être principale pour l’organisation.
 *
 * Rattachement créé.
 */
export type OrganizationAuthoritiesControllerCreateResponse =
  O['OrganizationAuthoritiesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Radier un rattachement administratif
 *
 * Désactive logiquement le rattachement et retire son statut principal. Aucune ligne liée d’identifiant ou de régime n’est supprimée.
 */
export type OrganizationAuthoritiesControllerDeregisterPathParams = NonNullable<
  O['OrganizationAuthoritiesController_deregister']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Radier un rattachement administratif
 *
 * Désactive logiquement le rattachement et retire son statut principal. Aucune ligne liée d’identifiant ou de régime n’est supprimée.
 */
export type OrganizationAuthoritiesControllerDeregisterResponse =
  O['OrganizationAuthoritiesController_deregister']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Consulter une administration rattachée
 *
 * Retourne le rattachement appartenant à l’organisation, avec son administration de référence, son centre, ses identifiants et son historique de régimes.
 */
export type OrganizationAuthoritiesControllerFindByIdPathParams = NonNullable<
  O['OrganizationAuthoritiesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Consulter une administration rattachée
 *
 * Retourne le rattachement appartenant à l’organisation, avec son administration de référence, son centre, ses identifiants et son historique de régimes.
 */
export type OrganizationAuthoritiesControllerFindByIdResponse =
  O['OrganizationAuthoritiesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/authorities
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/authorities.
 *
 * Lister les administrations d’une organisation
 *
 * Retourne les rattachements actifs et historiques, leurs centres, identifiants officiels et affectations de régime.
 */
export type OrganizationAuthoritiesControllerListQuery = NonNullable<
  O['OrganizationAuthoritiesController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/authorities.
 *
 * Lister les administrations d’une organisation
 *
 * Retourne les rattachements actifs et historiques, leurs centres, identifiants officiels et affectations de régime.
 */
export type OrganizationAuthoritiesControllerListPathParams = NonNullable<
  O['OrganizationAuthoritiesController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/authorities.
 *
 * Lister les administrations d’une organisation
 *
 * Retourne les rattachements actifs et historiques, leurs centres, identifiants officiels et affectations de régime.
 */
export type OrganizationAuthoritiesControllerListResponse =
  O['OrganizationAuthoritiesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Modifier un rattachement administratif
 *
 * Met à jour le centre, le statut, la date d’affiliation ou la priorité. Les identifiants et affectations déjà enregistrés restent conservés.
 */
export type OrganizationAuthoritiesControllerUpdatePathParams = NonNullable<
  O['OrganizationAuthoritiesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Modifier un rattachement administratif
 *
 * Met à jour le centre, le statut, la date d’affiliation ou la priorité. Les identifiants et affectations déjà enregistrés restent conservés.
 */
export type OrganizationAuthoritiesControllerUpdateBody = NonNullable<
  O['OrganizationAuthoritiesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Modifier un rattachement administratif
 *
 * Met à jour le centre, le statut, la date d’affiliation ou la priorité. Les identifiants et affectations déjà enregistrés restent conservés.
 */
export type OrganizationAuthoritiesControllerUpdateResponse =
  O['OrganizationAuthoritiesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// OrganizationIdentifiersController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/identifiers
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/identifiers.
 *
 * Créer un identifiant officiel
 *
 * Ajoute un identifiant (NIU, RCCM, etc.) à l’organisation. Un seul identifiant par schéma et par organisation. Un seul identifiant marqué `is_primary=true` par organisation.
 */
export type OrganizationIdentifiersControllerCreatePathParams = NonNullable<
  O['OrganizationIdentifiersController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/identifiers.
 *
 * Créer un identifiant officiel
 *
 * Ajoute un identifiant (NIU, RCCM, etc.) à l’organisation. Un seul identifiant par schéma et par organisation. Un seul identifiant marqué `is_primary=true` par organisation.
 */
export type OrganizationIdentifiersControllerCreateBody = NonNullable<
  O['OrganizationIdentifiersController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/{organizationId}/identifiers.
 *
 * Créer un identifiant officiel
 *
 * Ajoute un identifiant (NIU, RCCM, etc.) à l’organisation. Un seul identifiant par schéma et par organisation. Un seul identifiant marqué `is_primary=true` par organisation.
 */
export type OrganizationIdentifiersControllerCreateResponse =
  O['OrganizationIdentifiersController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/organizations/{organizationId}/identifiers/{identifierId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Désactiver un identifiant (soft-delete)
 *
 * Marque l’identifiant comme inactif (`active=FALSE`). La ligne reste en base pour l’audit. Aucune suppression physique.
 */
export type OrganizationIdentifiersControllerDeactivatePathParams = NonNullable<
  O['OrganizationIdentifiersController_deactivate']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Désactiver un identifiant (soft-delete)
 *
 * Marque l’identifiant comme inactif (`active=FALSE`). La ligne reste en base pour l’audit. Aucune suppression physique.
 *
 * Identifiant désactivé (active=false)
 */
export type OrganizationIdentifiersControllerDeactivateResponse =
  O['OrganizationIdentifiersController_deactivate']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/identifiers/{identifierId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Détail d’un identifiant officiel
 *
 * Retourne un identifiant (NIU, RCCM, CNPS, etc.) avec son état de vérification. Réservé à `organization.read`.
 */
export type OrganizationIdentifiersControllerFindByIdPathParams = NonNullable<
  O['OrganizationIdentifiersController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Détail d’un identifiant officiel
 *
 * Retourne un identifiant (NIU, RCCM, CNPS, etc.) avec son état de vérification. Réservé à `organization.read`.
 */
export type OrganizationIdentifiersControllerFindByIdResponse =
  O['OrganizationIdentifiersController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/identifiers
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/identifiers.
 *
 * Liste des identifiants officiels
 *
 * Retourne les identifiants de l’organisation (NIU, RCCM, etc.) avec filtres et pagination par curseur.
 */
export type OrganizationIdentifiersControllerListQuery = NonNullable<
  O['OrganizationIdentifiersController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/identifiers.
 *
 * Liste des identifiants officiels
 *
 * Retourne les identifiants de l’organisation (NIU, RCCM, etc.) avec filtres et pagination par curseur.
 */
export type OrganizationIdentifiersControllerListPathParams = NonNullable<
  O['OrganizationIdentifiersController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/identifiers.
 *
 * Liste des identifiants officiels
 *
 * Retourne les identifiants de l’organisation (NIU, RCCM, etc.) avec filtres et pagination par curseur.
 */
export type OrganizationIdentifiersControllerListResponse =
  O['OrganizationIdentifiersController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/organizations/{organizationId}/identifiers/{identifierId}
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Mise à jour partielle d’un identifiant
 *
 * Met à jour `value` ou `isPrimary`. Le `schemeCode` est immuable après création.
 */
export type OrganizationIdentifiersControllerUpdatePathParams = NonNullable<
  O['OrganizationIdentifiersController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Mise à jour partielle d’un identifiant
 *
 * Met à jour `value` ou `isPrimary`. Le `schemeCode` est immuable après création.
 */
export type OrganizationIdentifiersControllerUpdateBody = NonNullable<
  O['OrganizationIdentifiersController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Mise à jour partielle d’un identifiant
 *
 * Met à jour `value` ou `isPrimary`. Le `schemeCode` est immuable après création.
 */
export type OrganizationIdentifiersControllerUpdateResponse =
  O['OrganizationIdentifiersController_update']['responses']['200']['content']['application/json'];

// POST /v1/organizations/{organizationId}/identifiers/{identifierId}/verify
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/identifiers/{identifierId}/verify.
 *
 * Enregistrer une vérification sur un identifiant
 *
 * Met à jour `verification_result` (+ `source` + `verified_at`) et écrit une ligne d’audit append-only dans `organization_verifications`. `result=verified` exige `source`.
 */
export type OrganizationIdentifiersControllerVerifyPathParams = NonNullable<
  O['OrganizationIdentifiersController_verify']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/identifiers/{identifierId}/verify.
 *
 * Enregistrer une vérification sur un identifiant
 *
 * Met à jour `verification_result` (+ `source` + `verified_at`) et écrit une ligne d’audit append-only dans `organization_verifications`. `result=verified` exige `source`.
 */
export type OrganizationIdentifiersControllerVerifyBody = NonNullable<
  O['OrganizationIdentifiersController_verify']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/organizations/{organizationId}/identifiers/{identifierId}/verify.
 *
 * Enregistrer une vérification sur un identifiant
 *
 * Met à jour `verification_result` (+ `source` + `verified_at`) et écrit une ligne d’audit append-only dans `organization_verifications`. `result=verified` exige `source`.
 */
export type OrganizationIdentifiersControllerVerifyResponse =
  O['OrganizationIdentifiersController_verify']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// OrganizationIntegrationRoutesController
// ─────────────────────────────────────────────────────────────
// POST /v1/integrations/organization/routes
/**
 * En-têtes de requête de POST /v1/integrations/organization/routes.
 *
 * Créer une route pour l’organisation active
 *
 * Le serveur fixe `route_scope=organization` et l’organisation depuis le contexte authentifié; le client ne fournit ni l’un ni l’autre.
 */
export type OrganizationIntegrationRoutesControllerCreateHeader = NonNullable<
  O['OrganizationIntegrationRoutesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/organization/routes.
 *
 * Créer une route pour l’organisation active
 *
 * Le serveur fixe `route_scope=organization` et l’organisation depuis le contexte authentifié; le client ne fournit ni l’un ni l’autre.
 */
export type OrganizationIntegrationRoutesControllerCreateBody = NonNullable<
  O['OrganizationIntegrationRoutesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/organization/routes.
 *
 * Créer une route pour l’organisation active
 *
 * Le serveur fixe `route_scope=organization` et l’organisation depuis le contexte authentifié; le client ne fournit ni l’un ni l’autre.
 *
 * Route créée.
 */
export type OrganizationIntegrationRoutesControllerCreateResponse =
  O['OrganizationIntegrationRoutesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/integrations/organization/routes/{id}
/**
 * Paramètres de chemin de DELETE /v1/integrations/organization/routes/{id}.
 *
 * Supprimer une route de l’organisation active
 *
 * Supprime uniquement une route appartenant à l’organisation liée à la session, sans contourner les références étrangères.
 */
export type OrganizationIntegrationRoutesControllerDeletePathParams = NonNullable<
  O['OrganizationIntegrationRoutesController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/organization/routes/{id}.
 *
 * Supprimer une route de l’organisation active
 *
 * Supprime uniquement une route appartenant à l’organisation liée à la session, sans contourner les références étrangères.
 */
export type OrganizationIntegrationRoutesControllerDeleteHeader = NonNullable<
  O['OrganizationIntegrationRoutesController_delete']['parameters']['header']
>;

// GET /v1/integrations/organization/routes/{id}
/**
 * Paramètres de chemin de GET /v1/integrations/organization/routes/{id}.
 *
 * Consulter une route organisationnelle
 *
 * Retourne une route uniquement si elle appartient à l’organisation active; une route d’une autre organisation est introuvable.
 */
export type OrganizationIntegrationRoutesControllerFindByIdPathParams = NonNullable<
  O['OrganizationIntegrationRoutesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/organization/routes/{id}.
 *
 * Consulter une route organisationnelle
 *
 * Retourne une route uniquement si elle appartient à l’organisation active; une route d’une autre organisation est introuvable.
 *
 * Détail de la route.
 */
export type OrganizationIntegrationRoutesControllerFindByIdResponse =
  O['OrganizationIntegrationRoutesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/organization/routes
/**
 * Paramètres de requête de GET /v1/integrations/organization/routes.
 *
 * Lister les routes de l’organisation active
 *
 * La propriété est dérivée de la session authentifiée; aucun identifiant d’organisation n’est accepté dans le chemin ou les filtres.
 */
export type OrganizationIntegrationRoutesControllerListQuery = NonNullable<
  O['OrganizationIntegrationRoutesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/organization/routes.
 *
 * Lister les routes de l’organisation active
 *
 * La propriété est dérivée de la session authentifiée; aucun identifiant d’organisation n’est accepté dans le chemin ou les filtres.
 *
 * Page de routes organisationnelles.
 */
export type OrganizationIntegrationRoutesControllerListResponse =
  O['OrganizationIntegrationRoutesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/integrations/organization/routes/{id}
/**
 * Paramètres de chemin de PATCH /v1/integrations/organization/routes/{id}.
 *
 * Modifier une route de l’organisation active
 *
 * Applique un patch partiel non vide, sans autoriser de changement de propriété ni de portée.
 */
export type OrganizationIntegrationRoutesControllerUpdatePathParams = NonNullable<
  O['OrganizationIntegrationRoutesController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/integrations/organization/routes/{id}.
 *
 * Modifier une route de l’organisation active
 *
 * Applique un patch partiel non vide, sans autoriser de changement de propriété ni de portée.
 */
export type OrganizationIntegrationRoutesControllerUpdateHeader = NonNullable<
  O['OrganizationIntegrationRoutesController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/integrations/organization/routes/{id}.
 *
 * Modifier une route de l’organisation active
 *
 * Applique un patch partiel non vide, sans autoriser de changement de propriété ni de portée.
 */
export type OrganizationIntegrationRoutesControllerUpdateBody = NonNullable<
  O['OrganizationIntegrationRoutesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/integrations/organization/routes/{id}.
 *
 * Modifier une route de l’organisation active
 *
 * Applique un patch partiel non vide, sans autoriser de changement de propriété ni de portée.
 *
 * Route modifiée.
 */
export type OrganizationIntegrationRoutesControllerUpdateResponse =
  O['OrganizationIntegrationRoutesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// OrganizationMembershipsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/memberships/{membershipId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Détail d’un membership
 *
 * Retourne un membership avec l’utilisateur et son rôle. Réservé à `members.read`.
 */
export type OrganizationMembershipsControllerFindByIdPathParams = NonNullable<
  O['OrganizationMembershipsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Détail d’un membership
 *
 * Retourne un membership avec l’utilisateur et son rôle. Réservé à `members.read`.
 */
export type OrganizationMembershipsControllerFindByIdResponse =
  O['OrganizationMembershipsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/memberships
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/memberships.
 *
 * Liste paginée des memberships
 *
 * Retourne les memberships de l’organisation avec filtres (`status`) et pagination par curseur. Par défaut, tous les statuts (actifs, suspendus, révoqués).
 */
export type OrganizationMembershipsControllerListQuery = NonNullable<
  O['OrganizationMembershipsController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/memberships.
 *
 * Liste paginée des memberships
 *
 * Retourne les memberships de l’organisation avec filtres (`status`) et pagination par curseur. Par défaut, tous les statuts (actifs, suspendus, révoqués).
 */
export type OrganizationMembershipsControllerListPathParams = NonNullable<
  O['OrganizationMembershipsController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/memberships.
 *
 * Liste paginée des memberships
 *
 * Retourne les memberships de l’organisation avec filtres (`status`) et pagination par curseur. Par défaut, tous les statuts (actifs, suspendus, révoqués).
 */
export type OrganizationMembershipsControllerListResponse =
  O['OrganizationMembershipsController_list']['responses']['200']['content']['application/json'];

// DELETE /v1/organizations/{organizationId}/memberships/{membershipId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Révoquer un membership (terminal)
 *
 * Révoque définitivement le membership. Le dernier `org_owner` actif ne peut pas être révoqué (trigger DB → 409). Aucune réouverture possible après révocation.
 */
export type OrganizationMembershipsControllerRevokePathParams = NonNullable<
  O['OrganizationMembershipsController_revoke']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Révoquer un membership (terminal)
 *
 * Révoque définitivement le membership. Le dernier `org_owner` actif ne peut pas être révoqué (trigger DB → 409). Aucune réouverture possible après révocation.
 *
 * Membership révoqué (status=revoked)
 */
export type OrganizationMembershipsControllerRevokeResponse =
  O['OrganizationMembershipsController_revoke']['responses']['200']['content']['application/json'];

// PATCH /v1/organizations/{organizationId}/memberships/{membershipId}
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Changer le statut d’un membership
 *
 * Bascule `active ↔ suspended` (réversible). Une révocation doit passer par `DELETE /:membershipId` (sémantique distincte, motif journalisé). `revoked` est terminal.
 */
export type OrganizationMembershipsControllerUpdateStatusPathParams = NonNullable<
  O['OrganizationMembershipsController_updateStatus']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Changer le statut d’un membership
 *
 * Bascule `active ↔ suspended` (réversible). Une révocation doit passer par `DELETE /:membershipId` (sémantique distincte, motif journalisé). `revoked` est terminal.
 */
export type OrganizationMembershipsControllerUpdateStatusBody = NonNullable<
  O['OrganizationMembershipsController_updateStatus']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Changer le statut d’un membership
 *
 * Bascule `active ↔ suspended` (réversible). Une révocation doit passer par `DELETE /:membershipId` (sémantique distincte, motif journalisé). `revoked` est terminal.
 */
export type OrganizationMembershipsControllerUpdateStatusResponse =
  O['OrganizationMembershipsController_updateStatus']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// OrganizationRolesController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/roles
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/roles.
 *
 * Créer un rôle personnalisé dans l’organisation
 *
 * Crée un rôle personnalisé organisationnel. `organizationId`, `scopeKind` et `isSystem` sont imposés par la route.
 */
export type OrganizationRolesControllerCreatePathParams = NonNullable<
  O['OrganizationRolesController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/roles.
 *
 * Créer un rôle personnalisé dans l’organisation
 *
 * Crée un rôle personnalisé organisationnel. `organizationId`, `scopeKind` et `isSystem` sont imposés par la route.
 */
export type OrganizationRolesControllerCreateBody = NonNullable<
  O['OrganizationRolesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/{organizationId}/roles.
 *
 * Créer un rôle personnalisé dans l’organisation
 *
 * Crée un rôle personnalisé organisationnel. `organizationId`, `scopeKind` et `isSystem` sont imposés par la route.
 */
export type OrganizationRolesControllerCreateResponse =
  O['OrganizationRolesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/organizations/{organizationId}/roles/{roleId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/{organizationId}/roles/{roleId}.
 *
 * Supprimer un rôle personnalisé
 *
 * Supprime normalement le rôle. La suppression est refusée tant que des membres ou invitations le référencent.
 */
export type OrganizationRolesControllerDeletePathParams = NonNullable<
  O['OrganizationRolesController_delete']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/roles/{roleId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/roles/{roleId}.
 *
 * Lire un rôle personnalisé
 *
 * Retourne un rôle personnalisé de cette organisation. Lecture autorisée avec `members.manage` dans cette organisation ou `platform.manage_users`.
 */
export type OrganizationRolesControllerFindByIdPathParams = NonNullable<
  O['OrganizationRolesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/roles/{roleId}.
 *
 * Lire un rôle personnalisé
 *
 * Retourne un rôle personnalisé de cette organisation. Lecture autorisée avec `members.manage` dans cette organisation ou `platform.manage_users`.
 */
export type OrganizationRolesControllerFindByIdResponse =
  O['OrganizationRolesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/roles
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/roles.
 *
 * Liste les rôles personnalisés de l’organisation
 *
 * Liste paginée des rôles personnalisés appartenant à l’organisation du chemin. Lecture autorisée avec `members.manage` dans cette organisation ou `platform.manage_users`.
 */
export type OrganizationRolesControllerListQuery = NonNullable<
  O['OrganizationRolesController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/roles.
 *
 * Liste les rôles personnalisés de l’organisation
 *
 * Liste paginée des rôles personnalisés appartenant à l’organisation du chemin. Lecture autorisée avec `members.manage` dans cette organisation ou `platform.manage_users`.
 */
export type OrganizationRolesControllerListPathParams = NonNullable<
  O['OrganizationRolesController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/roles.
 *
 * Liste les rôles personnalisés de l’organisation
 *
 * Liste paginée des rôles personnalisés appartenant à l’organisation du chemin. Lecture autorisée avec `members.manage` dans cette organisation ou `platform.manage_users`.
 */
export type OrganizationRolesControllerListResponse =
  O['OrganizationRolesController_list']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/roles/{roleId}/permissions
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/roles/{roleId}/permissions.
 *
 * Lire les permissions d’un rôle personnalisé
 *
 * Retourne les codes de permission du rôle personnalisé de cette organisation. Lecture autorisée avec `members.manage` dans cette organisation ou `platform.manage_users`.
 */
export type OrganizationRolesControllerListPermissionsPathParams = NonNullable<
  O['OrganizationRolesController_listPermissions']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/roles/{roleId}/permissions.
 *
 * Lire les permissions d’un rôle personnalisé
 *
 * Retourne les codes de permission du rôle personnalisé de cette organisation. Lecture autorisée avec `members.manage` dans cette organisation ou `platform.manage_users`.
 */
export type OrganizationRolesControllerListPermissionsResponse =
  O['OrganizationRolesController_listPermissions']['responses']['200']['content']['application/json'];

// PUT /v1/organizations/{organizationId}/roles/{roleId}/permissions
/**
 * Paramètres de chemin de PUT /v1/organizations/{organizationId}/roles/{roleId}/permissions.
 *
 * Remplacer les permissions d’un rôle personnalisé
 *
 * Remplace atomiquement l’ensemble des permissions du rôle. Requiert `members.manage`.
 */
export type OrganizationRolesControllerSetPermissionsPathParams = NonNullable<
  O['OrganizationRolesController_setPermissions']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PUT /v1/organizations/{organizationId}/roles/{roleId}/permissions.
 *
 * Remplacer les permissions d’un rôle personnalisé
 *
 * Remplace atomiquement l’ensemble des permissions du rôle. Requiert `members.manage`.
 */
export type OrganizationRolesControllerSetPermissionsBody = NonNullable<
  O['OrganizationRolesController_setPermissions']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PUT /v1/organizations/{organizationId}/roles/{roleId}/permissions.
 *
 * Remplacer les permissions d’un rôle personnalisé
 *
 * Remplace atomiquement l’ensemble des permissions du rôle. Requiert `members.manage`.
 */
export type OrganizationRolesControllerSetPermissionsResponse =
  O['OrganizationRolesController_setPermissions']['responses']['200']['content']['application/json'];

// PATCH /v1/organizations/{organizationId}/roles/{roleId}
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}/roles/{roleId}.
 *
 * Modifier le libellé d’un rôle personnalisé
 *
 * Modifie uniquement le libellé. Requiert `members.manage`.
 */
export type OrganizationRolesControllerUpdatePathParams = NonNullable<
  O['OrganizationRolesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/organizations/{organizationId}/roles/{roleId}.
 *
 * Modifier le libellé d’un rôle personnalisé
 *
 * Modifie uniquement le libellé. Requiert `members.manage`.
 */
export type OrganizationRolesControllerUpdateBody = NonNullable<
  O['OrganizationRolesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/organizations/{organizationId}/roles/{roleId}.
 *
 * Modifier le libellé d’un rôle personnalisé
 *
 * Modifie uniquement le libellé. Requiert `members.manage`.
 */
export type OrganizationRolesControllerUpdateResponse =
  O['OrganizationRolesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// OrganizationsController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations
/**
 * Corps JSON de la requête de POST /v1/organizations.
 *
 * Créer une organisation
 *
 * Crée une organisation contribuable et optionnellement un exercice fiscal initial pour l’année courante. Aucune permission requise — tout utilisateur authentifié peut créer sa propre organisation (il en devient propriétaire).
 */
export type OrganizationsControllerCreateBody = NonNullable<
  O['OrganizationsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations.
 *
 * Créer une organisation
 *
 * Crée une organisation contribuable et optionnellement un exercice fiscal initial pour l’année courante. Aucune permission requise — tout utilisateur authentifié peut créer sa propre organisation (il en devient propriétaire).
 *
 * Organisation créée (et exercice fiscal si demandé)
 */
export type OrganizationsControllerCreateResponse =
  O['OrganizationsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/organizations/assets/{assetId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/assets/{assetId}.
 *
 * Supprimer une image d’organisation
 */
export type OrganizationsControllerDeleteAssetPathParams = NonNullable<
  O['OrganizationsController_deleteAsset']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}.
 *
 * Détail d’une organisation
 *
 * Retourne le profil complet de l’organisation identifiée par `:organizationId` (profil fiscal + branding + marketplace). Un user ne peut lire que les organisations dont il est membre.
 */
export type OrganizationsControllerFindByIdPathParams = NonNullable<
  O['OrganizationsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}.
 *
 * Détail d’une organisation
 *
 * Retourne le profil complet de l’organisation identifiée par `:organizationId` (profil fiscal + branding + marketplace). Un user ne peut lire que les organisations dont il est membre.
 *
 * Organisation retournée
 */
export type OrganizationsControllerFindByIdResponse =
  O['OrganizationsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/marketplace/{slug}
/**
 * Paramètres de requête de GET /v1/organizations/marketplace/{slug}.
 *
 * Fiche publique d’une organisation publiée (marketplace)
 *
 * Retourne la fiche publique d’une organisation (branding, contact, thème, hero de connexion, catalogue optionnel). Aucune donnée fiscale exposée (anti-leak). Aucune authentification requise.
 */
export type OrganizationsControllerFindPublicBySlugQuery = NonNullable<
  O['OrganizationsController_findPublicBySlug']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/marketplace/{slug}.
 *
 * Fiche publique d’une organisation publiée (marketplace)
 *
 * Retourne la fiche publique d’une organisation (branding, contact, thème, hero de connexion, catalogue optionnel). Aucune donnée fiscale exposée (anti-leak). Aucune authentification requise.
 */
export type OrganizationsControllerFindPublicBySlugPathParams = NonNullable<
  O['OrganizationsController_findPublicBySlug']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/marketplace/{slug}.
 *
 * Fiche publique d’une organisation publiée (marketplace)
 *
 * Retourne la fiche publique d’une organisation (branding, contact, thème, hero de connexion, catalogue optionnel). Aucune donnée fiscale exposée (anti-leak). Aucune authentification requise.
 *
 * Fiche publique complète
 */
export type OrganizationsControllerFindPublicBySlugResponse =
  O['OrganizationsController_findPublicBySlug']['responses']['200']['content']['application/json'];

// GET /v1/organizations/marketplace/{slug}/lookup
/**
 * Paramètres de chemin de GET /v1/organizations/marketplace/{slug}/lookup.
 *
 * Lookup ultra-léger d’une organisation publiée
 *
 * Retourne le branding et le profil public limité de l'organisation (noms, secteur et localisation) pour les pages d’authentification. Le nom légal des personnes physiques est masqué. Aucune authentification requise.
 */
export type OrganizationsControllerFindPublicBySlugForLookupPathParams = NonNullable<
  O['OrganizationsController_findPublicBySlugForLookup']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/marketplace/{slug}/lookup.
 *
 * Lookup ultra-léger d’une organisation publiée
 *
 * Retourne le branding et le profil public limité de l'organisation (noms, secteur et localisation) pour les pages d’authentification. Le nom légal des personnes physiques est masqué. Aucune authentification requise.
 *
 * Branding et contexte public de l'organisation
 */
export type OrganizationsControllerFindPublicBySlugForLookupResponse =
  O['OrganizationsController_findPublicBySlugForLookup']['responses']['200']['content']['application/json'];

// GET /v1/organizations/marketplace
/**
 * Paramètres de requête de GET /v1/organizations/marketplace.
 *
 * Liste publique des organisations publiées (marketplace)
 *
 * Liste paginée des organisations rendues publiques. Tri marketplace (is_featured DESC, sort_order ASC, id ASC). Aucune authentification requise — lecture via v_public_organizations (filtre déjà is_marketplace_public = TRUE AND closed_at IS NULL).
 */
export type OrganizationsControllerListPublicQuery = NonNullable<
  O['OrganizationsController_listPublic']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/marketplace.
 *
 * Liste publique des organisations publiées (marketplace)
 *
 * Liste paginée des organisations rendues publiques. Tri marketplace (is_featured DESC, sort_order ASC, id ASC). Aucune authentification requise — lecture via v_public_organizations (filtre déjà is_marketplace_public = TRUE AND closed_at IS NULL).
 *
 * Liste paginée des organisations publiées
 */
export type OrganizationsControllerListPublicResponse =
  O['OrganizationsController_listPublic']['responses']['200']['content']['application/json'];

// POST /v1/organizations/{organizationId}/publish
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/publish.
 *
 * Publie l’organisation dans la marketplace
 *
 * Publie l’organisation dans la marketplace publique avec un slug URL-safe. Le slug devient l’identifiant public de l’org (`<slug>.guc.cm`, `/marketplace/<slug>`, `/login/<slug>`). Idempotent — re-publier avec le même slug = no-op. Un slug déjà pris par une autre org active → 409.
 */
export type OrganizationsControllerPublishMarketplacePathParams = NonNullable<
  O['OrganizationsController_publishMarketplace']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/publish.
 *
 * Publie l’organisation dans la marketplace
 *
 * Publie l’organisation dans la marketplace publique avec un slug URL-safe. Le slug devient l’identifiant public de l’org (`<slug>.guc.cm`, `/marketplace/<slug>`, `/login/<slug>`). Idempotent — re-publier avec le même slug = no-op. Un slug déjà pris par une autre org active → 409.
 */
export type OrganizationsControllerPublishMarketplaceBody = NonNullable<
  O['OrganizationsController_publishMarketplace']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/organizations/{organizationId}/publish.
 *
 * Publie l’organisation dans la marketplace
 *
 * Publie l’organisation dans la marketplace publique avec un slug URL-safe. Le slug devient l’identifiant public de l’org (`<slug>.guc.cm`, `/marketplace/<slug>`, `/login/<slug>`). Idempotent — re-publier avec le même slug = no-op. Un slug déjà pris par une autre org active → 409.
 *
 * Organisation publiée (état final)
 */
export type OrganizationsControllerPublishMarketplaceResponse =
  O['OrganizationsController_publishMarketplace']['responses']['200']['content']['application/json'];

// PUT /v1/organizations/assets/{assetId}
/**
 * Paramètres de chemin de PUT /v1/organizations/assets/{assetId}.
 *
 * Remplacer une image d’organisation
 */
export type OrganizationsControllerReplaceAssetPathParams = NonNullable<
  O['OrganizationsController_replaceAsset']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de PUT /v1/organizations/assets/{assetId}.
 *
 * Remplacer une image d’organisation
 */
export type OrganizationsControllerReplaceAssetResponse =
  O['OrganizationsController_replaceAsset']['responses']['200']['content']['application/json'];

// DELETE /v1/organizations/{organizationId}
/**
 * Paramètres de chemin de DELETE /v1/organizations/{organizationId}.
 *
 * Fermeture logique (soft-close)
 *
 * Ferme définitivement l’organisation. Cascade sur les identifiants et les invitations pending. Aucune réouverture n’est supportée. Le motif (optionnel) est persisté dans `closed_reason` et journalisé dans `audit_events`.
 */
export type OrganizationsControllerSoftClosePathParams = NonNullable<
  O['OrganizationsController_softClose']['parameters']['path']
>;
/**
 * Corps JSON de la requête de DELETE /v1/organizations/{organizationId}.
 *
 * Fermeture logique (soft-close)
 *
 * Ferme définitivement l’organisation. Cascade sur les identifiants et les invitations pending. Aucune réouverture n’est supportée. Le motif (optionnel) est persisté dans `closed_reason` et journalisé dans `audit_events`.
 */
export type OrganizationsControllerSoftCloseBody = NonNullable<
  O['OrganizationsController_softClose']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/organizations/{organizationId}.
 *
 * Fermeture logique (soft-close)
 *
 * Ferme définitivement l’organisation. Cascade sur les identifiants et les invitations pending. Aucune réouverture n’est supportée. Le motif (optionnel) est persisté dans `closed_reason` et journalisé dans `audit_events`.
 *
 * Organisation fermée
 */
export type OrganizationsControllerSoftCloseResponse =
  O['OrganizationsController_softClose']['responses']['200']['content']['application/json'];

// POST /v1/organizations/{organizationId}/unpublish
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/unpublish.
 *
 * Dépublie l’organisation de la marketplace
 *
 * Retire l’organisation de la marketplace publique. Le slug est conservé (l’org peut re-publier avec le même slug). La curation (isFeatured, sortOrder) est préservée. Idempotent — no-op 200 sur org déjà dépubliée.
 */
export type OrganizationsControllerUnpublishMarketplacePathParams = NonNullable<
  O['OrganizationsController_unpublishMarketplace']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/unpublish.
 *
 * Dépublie l’organisation de la marketplace
 *
 * Retire l’organisation de la marketplace publique. Le slug est conservé (l’org peut re-publier avec le même slug). La curation (isFeatured, sortOrder) est préservée. Idempotent — no-op 200 sur org déjà dépubliée.
 */
export type OrganizationsControllerUnpublishMarketplaceBody = NonNullable<
  O['OrganizationsController_unpublishMarketplace']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/organizations/{organizationId}/unpublish.
 *
 * Dépublie l’organisation de la marketplace
 *
 * Retire l’organisation de la marketplace publique. Le slug est conservé (l’org peut re-publier avec le même slug). La curation (isFeatured, sortOrder) est préservée. Idempotent — no-op 200 sur org déjà dépubliée.
 *
 * Organisation dépubliée (état final)
 */
export type OrganizationsControllerUnpublishMarketplaceResponse =
  O['OrganizationsController_unpublishMarketplace']['responses']['200']['content']['application/json'];

// PATCH /v1/organizations/{organizationId}
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}.
 *
 * Mise à jour partielle du profil fiscal
 *
 * Met à jour les champs du profil fiscal modifiables. Les champs `kind`, `countryCode` et `baseCurrency` sont immuables après création et rejetés par le schéma Zod.
 */
export type OrganizationsControllerUpdatePathParams = NonNullable<
  O['OrganizationsController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/organizations/{organizationId}.
 *
 * Mise à jour partielle du profil fiscal
 *
 * Met à jour les champs du profil fiscal modifiables. Les champs `kind`, `countryCode` et `baseCurrency` sont immuables après création et rejetés par le schéma Zod.
 */
export type OrganizationsControllerUpdateBody = NonNullable<
  O['OrganizationsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/organizations/{organizationId}.
 *
 * Mise à jour partielle du profil fiscal
 *
 * Met à jour les champs du profil fiscal modifiables. Les champs `kind`, `countryCode` et `baseCurrency` sont immuables après création et rejetés par le schéma Zod.
 *
 * Organisation mise à jour
 */
export type OrganizationsControllerUpdateResponse =
  O['OrganizationsController_update']['responses']['200']['content']['application/json'];

// PATCH /v1/organizations/{organizationId}/branding
/**
 * Paramètres de chemin de PATCH /v1/organizations/{organizationId}/branding.
 *
 * Mise à jour du branding et de la marketplace
 *
 * Met à jour les champs de branding (logo, cover, thème, hero de connexion) et le slug URL-safe. Les images utilisent les URLs publiques Supabase Storage ; le site web doit être HTTPS. Retirer le slug d’une org publiée est interdit (400).
 */
export type OrganizationsControllerUpdateBrandingPathParams = NonNullable<
  O['OrganizationsController_updateBranding']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/organizations/{organizationId}/branding.
 *
 * Mise à jour du branding et de la marketplace
 *
 * Met à jour les champs de branding (logo, cover, thème, hero de connexion) et le slug URL-safe. Les images utilisent les URLs publiques Supabase Storage ; le site web doit être HTTPS. Retirer le slug d’une org publiée est interdit (400).
 */
export type OrganizationsControllerUpdateBrandingBody = NonNullable<
  O['OrganizationsController_updateBranding']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/organizations/{organizationId}/branding.
 *
 * Mise à jour du branding et de la marketplace
 *
 * Met à jour les champs de branding (logo, cover, thème, hero de connexion) et le slug URL-safe. Les images utilisent les URLs publiques Supabase Storage ; le site web doit être HTTPS. Retirer le slug d’une org publiée est interdit (400).
 *
 * Branding mis à jour
 */
export type OrganizationsControllerUpdateBrandingResponse =
  O['OrganizationsController_updateBranding']['responses']['200']['content']['application/json'];

// POST /v1/organizations/assets
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/assets.
 *
 * Téléverser une image d’organisation
 *
 * Accepte PNG, JPEG et WebP valides (5 Mo maximum). Le fichier est stocké dans le bucket public dédié aux images d’organisation. L’URL retournée est une URL directe de Supabase Storage.
 */
export type OrganizationsControllerUploadAssetResponse =
  O['OrganizationsController_uploadAsset']['responses']['201']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// OrganizationVerificationsController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/verifications
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/verifications.
 *
 * Enregistrer une vérification (append-only)
 *
 * Ajoute une ligne dans l’historique des vérifications. `checkedBy` est déduit de `source` par le service (`manual_review` → user authentifié, `integration` → null). Aucune mise à jour ni suppression possible (trigger append-only).
 */
export type OrganizationVerificationsControllerCreatePathParams = NonNullable<
  O['OrganizationVerificationsController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/organizations/{organizationId}/verifications.
 *
 * Enregistrer une vérification (append-only)
 *
 * Ajoute une ligne dans l’historique des vérifications. `checkedBy` est déduit de `source` par le service (`manual_review` → user authentifié, `integration` → null). Aucune mise à jour ni suppression possible (trigger append-only).
 */
export type OrganizationVerificationsControllerCreateBody = NonNullable<
  O['OrganizationVerificationsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/organizations/{organizationId}/verifications.
 *
 * Enregistrer une vérification (append-only)
 *
 * Ajoute une ligne dans l’historique des vérifications. `checkedBy` est déduit de `source` par le service (`manual_review` → user authentifié, `integration` → null). Aucune mise à jour ni suppression possible (trigger append-only).
 */
export type OrganizationVerificationsControllerCreateResponse =
  O['OrganizationVerificationsController_create']['responses']['201']['content']['application/json'];

// GET /v1/organizations/{organizationId}/verifications/{verificationId}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/verifications/{verificationId}.
 *
 * Détail d’une vérification
 *
 * Retourne une vérification individuelle de l’organisation courante. Réservé à `organization.read`.
 */
export type OrganizationVerificationsControllerFindByIdPathParams = NonNullable<
  O['OrganizationVerificationsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/verifications/{verificationId}.
 *
 * Détail d’une vérification
 *
 * Retourne une vérification individuelle de l’organisation courante. Réservé à `organization.read`.
 */
export type OrganizationVerificationsControllerFindByIdResponse =
  O['OrganizationVerificationsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/verifications/latest/{checkType}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/verifications/latest/{checkType}.
 *
 * Dernière vérification d’un type donné
 *
 * Retourne la vérification la plus récente pour le `checkType` spécifié. Utilisé par les widgets de statut du tableau de bord (« dernière vérification NIU », etc.). 404 si aucune vérification de ce type n’existe encore.
 */
export type OrganizationVerificationsControllerFindLatestByTypePathParams = NonNullable<
  O['OrganizationVerificationsController_findLatestByType']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/verifications/latest/{checkType}.
 *
 * Dernière vérification d’un type donné
 *
 * Retourne la vérification la plus récente pour le `checkType` spécifié. Utilisé par les widgets de statut du tableau de bord (« dernière vérification NIU », etc.). 404 si aucune vérification de ce type n’existe encore.
 */
export type OrganizationVerificationsControllerFindLatestByTypeResponse =
  O['OrganizationVerificationsController_findLatestByType']['responses']['200']['content']['application/json'];

// GET /v1/organizations/{organizationId}/verifications
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/verifications.
 *
 * Liste des vérifications (paginée)
 *
 * Retourne l’historique complet des vérifications de l’organisation avec filtres (`checkType`, `result`) et pagination par curseur. Les plus récentes en tête.
 */
export type OrganizationVerificationsControllerListQuery = NonNullable<
  O['OrganizationVerificationsController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/verifications.
 *
 * Liste des vérifications (paginée)
 *
 * Retourne l’historique complet des vérifications de l’organisation avec filtres (`checkType`, `result`) et pagination par curseur. Les plus récentes en tête.
 */
export type OrganizationVerificationsControllerListPathParams = NonNullable<
  O['OrganizationVerificationsController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/organizations/{organizationId}/verifications.
 *
 * Liste des vérifications (paginée)
 *
 * Retourne l’historique complet des vérifications de l’organisation avec filtres (`checkType`, `result`) et pagination par curseur. Les plus récentes en tête.
 */
export type OrganizationVerificationsControllerListResponse =
  O['OrganizationVerificationsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PaymentAttemptsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/payments/payment-attempts/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/payments/payment-attempts/{id}.
 *
 * Détail
 */
export type PaymentAttemptsControllerGetPathParams = NonNullable<
  O['PaymentAttemptsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/payments/payment-attempts
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/payments/payment-attempts.
 *
 * Liste
 */
export type PaymentAttemptsControllerListQuery = NonNullable<
  O['PaymentAttemptsController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// PaymentEventsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/payments/payment-events/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/payments/payment-events/{id}.
 *
 * Détail
 */
export type PaymentEventsControllerGetPathParams = NonNullable<
  O['PaymentEventsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/payments/payment-events
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/payments/payment-events.
 *
 * Liste
 */
export type PaymentEventsControllerListQuery = NonNullable<
  O['PaymentEventsController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/payments/payment-events.
 *
 * Liste
 */
export type PaymentEventsControllerListPathParams = NonNullable<
  O['PaymentEventsController_list']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// PaymentGatewayWebhookController
// ─────────────────────────────────────────────────────────────
// POST /v1/webhooks/payments/{providerCode}
/**
 * Paramètres de chemin de POST /v1/webhooks/payments/{providerCode}.
 *
 * Recevoir un webhook de paiement
 *
 * Normalise l’événement selon le fournisseur, vérifie sa signature et interroge le statut distant avant toute transition de souscription.
 */
export type PaymentGatewayWebhookControllerHandlePathParams = NonNullable<
  O['PaymentGatewayWebhookController_handle']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/webhooks/payments/{providerCode}.
 *
 * Recevoir un webhook de paiement
 *
 * Normalise l’événement selon le fournisseur, vérifie sa signature et interroge le statut distant avant toute transition de souscription.
 */
export type PaymentGatewayWebhookControllerHandleBody = NonNullable<
  O['PaymentGatewayWebhookController_handle']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 202 de POST /v1/webhooks/payments/{providerCode}.
 *
 * Recevoir un webhook de paiement
 *
 * Normalise l’événement selon le fournisseur, vérifie sa signature et interroge le statut distant avant toute transition de souscription.
 *
 * Webhook authentifié et traité ou déjà dédupliqué.
 */
export type PaymentGatewayWebhookControllerHandleResponse =
  O['PaymentGatewayWebhookController_handle']['responses']['202']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PaymentProvidersController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/payments/payment-providers/{id}
/**
 * Paramètres de chemin de GET /v1/platform/payments/payment-providers/{id}.
 *
 * Détail
 */
export type PaymentProvidersControllerGetPathParams = NonNullable<
  O['PaymentProvidersController_get']['parameters']['path']
>;

// GET /v1/platform/payments/payment-providers
/**
 * Paramètres de requête de GET /v1/platform/payments/payment-providers.
 *
 * Liste
 */
export type PaymentProvidersControllerListQuery = NonNullable<
  O['PaymentProvidersController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// PaymentReceiptsController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/payments/payment-receipts/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/payments/payment-receipts/{id}.
 *
 * Détail
 */
export type PaymentReceiptsControllerGetPathParams = NonNullable<
  O['PaymentReceiptsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/payments/payment-receipts
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/payments/payment-receipts.
 *
 * Liste
 */
export type PaymentReceiptsControllerListQuery = NonNullable<
  O['PaymentReceiptsController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// PayrollLinesController
// ─────────────────────────────────────────────────────────────
// GET /v1/organizations/{organizationId}/payroll/payroll-lines/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/payroll/payroll-lines/{id}.
 *
 * Détail
 */
export type PayrollLinesControllerGetPathParams = NonNullable<
  O['PayrollLinesController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/payroll/payroll-lines
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/payroll/payroll-lines.
 *
 * Liste
 */
export type PayrollLinesControllerListQuery = NonNullable<
  O['PayrollLinesController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// PayrollRunsController
// ─────────────────────────────────────────────────────────────
// POST /v1/organizations/{organizationId}/payroll/payroll-runs/{id}/finalize
/**
 * Paramètres de chemin de POST /v1/organizations/{organizationId}/payroll/payroll-runs/{id}/finalize.
 *
 * Finalize a calculated payroll run
 */
export type PayrollRunsControllerFinalizePathParams = NonNullable<
  O['PayrollRunsController_finalize']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/payroll/payroll-runs/{id}
/**
 * Paramètres de chemin de GET /v1/organizations/{organizationId}/payroll/payroll-runs/{id}.
 *
 * Détail
 */
export type PayrollRunsControllerGetPathParams = NonNullable<
  O['PayrollRunsController_get']['parameters']['path']
>;

// GET /v1/organizations/{organizationId}/payroll/payroll-runs
/**
 * Paramètres de requête de GET /v1/organizations/{organizationId}/payroll/payroll-runs.
 *
 * Liste
 */
export type PayrollRunsControllerListQuery = NonNullable<
  O['PayrollRunsController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// PermissionsController
// ─────────────────────────────────────────────────────────────
// GET /v1/access/permissions/catalog
/**
 * Réponse JSON HTTP 200 de GET /v1/access/permissions/catalog.
 *
 * Catalogue complet des permissions
 *
 * Retourne les 36 permissions actuelles (ou plus après ajout de features) sans pagination, triées par `code ASC`. Utilisé par le frontend pour construire l’UI de gestion des rôles.
 *
 * Catalogue complet
 */
export type PermissionsControllerCatalogResponse =
  O['PermissionsController_catalog']['responses']['200']['content']['application/json'];

// POST /v1/access/permissions
/**
 * Corps JSON de la requête de POST /v1/access/permissions.
 *
 * Créer une permission (admin plateforme)
 *
 * Ajoute une permission au catalogue. Convention : préfixe `platform.` → `scopeKind=platform`, sinon `scopeKind=organization`. Requiert un rôle plateforme actif (`PlatformRoleGuard`).
 */
export type PermissionsControllerCreateBody = NonNullable<
  O['PermissionsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/access/permissions.
 *
 * Créer une permission (admin plateforme)
 *
 * Ajoute une permission au catalogue. Convention : préfixe `platform.` → `scopeKind=platform`, sinon `scopeKind=organization`. Requiert un rôle plateforme actif (`PlatformRoleGuard`).
 */
export type PermissionsControllerCreateResponse =
  O['PermissionsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/access/permissions/{code}
/**
 * Paramètres de chemin de DELETE /v1/access/permissions/{code}.
 *
 * Supprimer une permission (admin plateforme)
 *
 * Supprime une permission du catalogue. Échoue (409) si elle est encore référencée par au moins un rôle. Requiert un rôle plateforme actif.
 */
export type PermissionsControllerDeletePathParams = NonNullable<
  O['PermissionsController_delete']['parameters']['path']
>;

// GET /v1/access/permissions/{code}
/**
 * Paramètres de chemin de GET /v1/access/permissions/{code}.
 *
 * Détail d’une permission
 *
 * Retourne la permission identifiée par `:code` (format `domaine.verbe`, ex. `organization.read`).
 */
export type PermissionsControllerFindByCodePathParams = NonNullable<
  O['PermissionsController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/access/permissions/{code}.
 *
 * Détail d’une permission
 *
 * Retourne la permission identifiée par `:code` (format `domaine.verbe`, ex. `organization.read`).
 */
export type PermissionsControllerFindByCodeResponse =
  O['PermissionsController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/access/permissions
/**
 * Paramètres de requête de GET /v1/access/permissions.
 *
 * Liste paginée des permissions
 *
 * Retourne le catalogue de permissions avec filtres (`scopeKind`, `q`) et pagination keyset. Tri : `code ASC`. Endpoint authentifié — toute session valide suffit.
 */
export type PermissionsControllerListQuery = NonNullable<
  O['PermissionsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/access/permissions.
 *
 * Liste paginée des permissions
 *
 * Retourne le catalogue de permissions avec filtres (`scopeKind`, `q`) et pagination keyset. Tri : `code ASC`. Endpoint authentifié — toute session valide suffit.
 */
export type PermissionsControllerListResponse =
  O['PermissionsController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/access/permissions/{code}
/**
 * Paramètres de chemin de PATCH /v1/access/permissions/{code}.
 *
 * Mettre à jour une permission (admin plateforme)
 *
 * Met à jour la description d’une permission. Le `code` et le `scopeKind` sont immuables. Requiert un rôle plateforme actif.
 */
export type PermissionsControllerUpdatePathParams = NonNullable<
  O['PermissionsController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/access/permissions/{code}.
 *
 * Mettre à jour une permission (admin plateforme)
 *
 * Met à jour la description d’une permission. Le `code` et le `scopeKind` sont immuables. Requiert un rôle plateforme actif.
 */
export type PermissionsControllerUpdateBody = NonNullable<
  O['PermissionsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/access/permissions/{code}.
 *
 * Mettre à jour une permission (admin plateforme)
 *
 * Met à jour la description d’une permission. Le `code` et le `scopeKind` sont immuables. Requiert un rôle plateforme actif.
 */
export type PermissionsControllerUpdateResponse =
  O['PermissionsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlansController
// ─────────────────────────────────────────────────────────────
// POST /v1/integrations/providers/{providerId}/plans
/**
 * Paramètres de chemin de POST /v1/integrations/providers/{providerId}/plans.
 *
 * Créer un plan de fournisseur
 *
 * Ajoute un plan au catalogue du fournisseur. Les codes sont uniques dans ce fournisseur et la devise doit exister dans le référentiel.
 */
export type PlansControllerCreatePathParams = NonNullable<
  O['PlansController_create']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/integrations/providers/{providerId}/plans.
 *
 * Créer un plan de fournisseur
 *
 * Ajoute un plan au catalogue du fournisseur. Les codes sont uniques dans ce fournisseur et la devise doit exister dans le référentiel.
 */
export type PlansControllerCreateHeader = NonNullable<
  O['PlansController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/providers/{providerId}/plans.
 *
 * Créer un plan de fournisseur
 *
 * Ajoute un plan au catalogue du fournisseur. Les codes sont uniques dans ce fournisseur et la devise doit exister dans le référentiel.
 *
 * Données tarifaires et capacités incluses.
 */
export type PlansControllerCreateBody = NonNullable<
  O['PlansController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/providers/{providerId}/plans.
 *
 * Créer un plan de fournisseur
 *
 * Ajoute un plan au catalogue du fournisseur. Les codes sont uniques dans ce fournisseur et la devise doit exister dans le référentiel.
 *
 * Plan créé.
 */
export type PlansControllerCreateResponse =
  O['PlansController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/integrations/providers/{providerId}/plans/{planId}
/**
 * Paramètres de chemin de DELETE /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Supprimer un plan inutilisé
 *
 * Supprime seulement la ligne du plan. Toute souscription qui la référence empêche l’opération et produit un conflit explicite sans supprimer d’enfant.
 */
export type PlansControllerDeletePathParams = NonNullable<
  O['PlansController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Supprimer un plan inutilisé
 *
 * Supprime seulement la ligne du plan. Toute souscription qui la référence empêche l’opération et produit un conflit explicite sans supprimer d’enfant.
 */
export type PlansControllerDeleteHeader = NonNullable<
  O['PlansController_delete']['parameters']['header']
>;

// GET /v1/integrations/providers/{providerId}/plans/{planId}
/**
 * Paramètres de chemin de GET /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Consulter un plan de fournisseur
 *
 * Retourne le détail d’un plan uniquement s’il appartient au fournisseur du chemin; les plans inactifs sont accessibles aux administrateurs.
 */
export type PlansControllerFindForProviderPathParams = NonNullable<
  O['PlansController_findForProvider']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Consulter un plan de fournisseur
 *
 * Retourne le détail d’un plan uniquement s’il appartient au fournisseur du chemin; les plans inactifs sont accessibles aux administrateurs.
 *
 * Détail du plan.
 */
export type PlansControllerFindForProviderResponse =
  O['PlansController_findForProvider']['responses']['200']['content']['application/json'];

// GET /v1/integrations/plans
/**
 * Paramètres de requête de GET /v1/integrations/plans.
 *
 * Lister les plans d’intégration
 *
 * Retourne les plans actifs et inactifs visibles par la plateforme, avec filtre facultatif par fournisseur et pagination keyset.
 */
export type PlansControllerListQuery = NonNullable<
  O['PlansController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/plans.
 *
 * Lister les plans d’intégration
 *
 * Retourne les plans actifs et inactifs visibles par la plateforme, avec filtre facultatif par fournisseur et pagination keyset.
 *
 * Page des plans.
 */
export type PlansControllerListResponse =
  O['PlansController_list']['responses']['200']['content']['application/json'];

// GET /v1/integrations/providers/{providerId}/plans
/**
 * Paramètres de requête de GET /v1/integrations/providers/{providerId}/plans.
 *
 * Lister les plans d’un fournisseur
 *
 * Retourne les plans du fournisseur indiqué, avec pagination keyset; le filtre du chemin prévaut sur tout autre filtre.
 */
export type PlansControllerListForProviderQuery = NonNullable<
  O['PlansController_listForProvider']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/integrations/providers/{providerId}/plans.
 *
 * Lister les plans d’un fournisseur
 *
 * Retourne les plans du fournisseur indiqué, avec pagination keyset; le filtre du chemin prévaut sur tout autre filtre.
 */
export type PlansControllerListForProviderPathParams = NonNullable<
  O['PlansController_listForProvider']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers/{providerId}/plans.
 *
 * Lister les plans d’un fournisseur
 *
 * Retourne les plans du fournisseur indiqué, avec pagination keyset; le filtre du chemin prévaut sur tout autre filtre.
 *
 * Page des plans du fournisseur.
 */
export type PlansControllerListForProviderResponse =
  O['PlansController_listForProvider']['responses']['200']['content']['application/json'];

// PATCH /v1/integrations/providers/{providerId}/plans/{planId}
/**
 * Paramètres de chemin de PATCH /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Modifier un plan de fournisseur
 *
 * Applique un patch partiel non vide; le fournisseur parent, l’identifiant et l’horodatage de création restent gérés par le serveur.
 */
export type PlansControllerUpdatePathParams = NonNullable<
  O['PlansController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Modifier un plan de fournisseur
 *
 * Applique un patch partiel non vide; le fournisseur parent, l’identifiant et l’horodatage de création restent gérés par le serveur.
 */
export type PlansControllerUpdateHeader = NonNullable<
  O['PlansController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Modifier un plan de fournisseur
 *
 * Applique un patch partiel non vide; le fournisseur parent, l’identifiant et l’horodatage de création restent gérés par le serveur.
 *
 * Un ou plusieurs champs modifiables du plan.
 */
export type PlansControllerUpdateBody = NonNullable<
  O['PlansController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/integrations/providers/{providerId}/plans/{planId}.
 *
 * Modifier un plan de fournisseur
 *
 * Applique un patch partiel non vide; le fournisseur parent, l’identifiant et l’horodatage de création restent gérés par le serveur.
 *
 * Plan mis à jour.
 */
export type PlansControllerUpdateResponse =
  O['PlansController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformAccountingCategoriesController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/accounting/categories
/**
 * Corps JSON de la requête de POST /v1/platform/accounting/categories.
 *
 * Créer une catégorie système
 *
 * La catégorie créée est partagée avec toutes les organisations. Les catégories organisationnelles se créent depuis leur espace comptable.
 */
export type PlatformAccountingCategoriesControllerCreateBody = NonNullable<
  O['PlatformAccountingCategoriesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/accounting/categories.
 *
 * Créer une catégorie système
 *
 * La catégorie créée est partagée avec toutes les organisations. Les catégories organisationnelles se créent depuis leur espace comptable.
 */
export type PlatformAccountingCategoriesControllerCreateResponse =
  O['PlatformAccountingCategoriesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/accounting/categories/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/accounting/categories/{id}.
 *
 * Supprimer une catégorie organisationnelle
 */
export type PlatformAccountingCategoriesControllerDeletePathParams = NonNullable<
  O['PlatformAccountingCategoriesController_delete']['parameters']['path']
>;

// GET /v1/platform/accounting/categories/{id}
/**
 * Paramètres de chemin de GET /v1/platform/accounting/categories/{id}.
 *
 * Détail d’une catégorie comptable plateforme
 */
export type PlatformAccountingCategoriesControllerFindByIdPathParams = NonNullable<
  O['PlatformAccountingCategoriesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/accounting/categories/{id}.
 *
 * Détail d’une catégorie comptable plateforme
 */
export type PlatformAccountingCategoriesControllerFindByIdResponse =
  O['PlatformAccountingCategoriesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/accounting/categories
/**
 * Paramètres de requête de GET /v1/platform/accounting/categories.
 *
 * Lister les catégories comptables toutes portées
 *
 * Liste les catégories système et organisationnelles. La portée organisation peut être filtrée par organizationId.
 */
export type PlatformAccountingCategoriesControllerListQuery = NonNullable<
  O['PlatformAccountingCategoriesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/accounting/categories.
 *
 * Lister les catégories comptables toutes portées
 *
 * Liste les catégories système et organisationnelles. La portée organisation peut être filtrée par organizationId.
 */
export type PlatformAccountingCategoriesControllerListResponse =
  O['PlatformAccountingCategoriesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/accounting/categories/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/accounting/categories/{id}.
 *
 * Mettre à jour une catégorie comptable
 *
 * Le libellé, l’activation et les paramètres comptables sont modifiables. Le code, la nature et la portée restent immuables.
 */
export type PlatformAccountingCategoriesControllerUpdatePathParams = NonNullable<
  O['PlatformAccountingCategoriesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/accounting/categories/{id}.
 *
 * Mettre à jour une catégorie comptable
 *
 * Le libellé, l’activation et les paramètres comptables sont modifiables. Le code, la nature et la portée restent immuables.
 */
export type PlatformAccountingCategoriesControllerUpdateBody = NonNullable<
  O['PlatformAccountingCategoriesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/accounting/categories/{id}.
 *
 * Mettre à jour une catégorie comptable
 *
 * Le libellé, l’activation et les paramètres comptables sont modifiables. Le code, la nature et la portée restent immuables.
 */
export type PlatformAccountingCategoriesControllerUpdateResponse =
  O['PlatformAccountingCategoriesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformAccountPlansController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/ledger/accounts/plans
/**
 * En-têtes de requête de POST /v1/platform/ledger/accounts/plans.
 *
 * Créer un brouillon de plan comptable
 *
 * Crée un plan global au statut draft. Le couple code/version doit être unique; sourceReference et sourceUrl pourront être complétés avant validation.
 */
export type PlatformAccountPlansControllerCreateHeader = NonNullable<
  O['PlatformAccountPlansController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/ledger/accounts/plans.
 *
 * Créer un brouillon de plan comptable
 *
 * Crée un plan global au statut draft. Le couple code/version doit être unique; sourceReference et sourceUrl pourront être complétés avant validation.
 *
 * Identité stable du plan et métadonnées initiales. Le plan est créé au statut draft.
 */
export type PlatformAccountPlansControllerCreateBody = NonNullable<
  O['PlatformAccountPlansController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/ledger/accounts/plans.
 *
 * Créer un brouillon de plan comptable
 *
 * Crée un plan global au statut draft. Le couple code/version doit être unique; sourceReference et sourceUrl pourront être complétés avant validation.
 */
export type PlatformAccountPlansControllerCreateResponse =
  O['PlatformAccountPlansController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/ledger/accounts/plans/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/ledger/accounts/plans/{id}.
 *
 * Supprimer un brouillon de plan comptable
 *
 * Supprime uniquement un plan au statut draft. La base refuse la suppression si le plan est déjà référencé.
 */
export type PlatformAccountPlansControllerDeletePathParams = NonNullable<
  O['PlatformAccountPlansController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/platform/ledger/accounts/plans/{id}.
 *
 * Supprimer un brouillon de plan comptable
 *
 * Supprime uniquement un plan au statut draft. La base refuse la suppression si le plan est déjà référencé.
 */
export type PlatformAccountPlansControllerDeleteHeader = NonNullable<
  O['PlatformAccountPlansController_delete']['parameters']['header']
>;

// GET /v1/platform/ledger/accounts/plans/{id}
/**
 * Paramètres de chemin de GET /v1/platform/ledger/accounts/plans/{id}.
 *
 * Consulter un plan comptable
 *
 * Retourne les métadonnées du plan, son statut et les informations de validation, si elles existent.
 */
export type PlatformAccountPlansControllerFindByIdPathParams = NonNullable<
  O['PlatformAccountPlansController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/ledger/accounts/plans/{id}.
 *
 * Consulter un plan comptable
 *
 * Retourne les métadonnées du plan, son statut et les informations de validation, si elles existent.
 */
export type PlatformAccountPlansControllerFindByIdResponse =
  O['PlatformAccountPlansController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/ledger/accounts/plans
/**
 * Paramètres de requête de GET /v1/platform/ledger/accounts/plans.
 *
 * Lister les plans comptables de la plateforme
 *
 * Recherche paginée des plans globaux. Les filtres status, countryCode et q sont facultatifs; limit et cursor contrôlent la pagination keyset.
 */
export type PlatformAccountPlansControllerListQuery = NonNullable<
  O['PlatformAccountPlansController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/ledger/accounts/plans.
 *
 * Lister les plans comptables de la plateforme
 *
 * Recherche paginée des plans globaux. Les filtres status, countryCode et q sont facultatifs; limit et cursor contrôlent la pagination keyset.
 */
export type PlatformAccountPlansControllerListResponse =
  O['PlatformAccountPlansController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/ledger/accounts/plans/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/ledger/accounts/plans/{id}.
 *
 * Modifier un brouillon de plan comptable
 *
 * Le code et la version sont immuables. Au moins un des champs nom, pays ou source doit être fourni; les champs pays et source peuvent être explicitement effacés avec null. Seuls les brouillons sont modifiables.
 */
export type PlatformAccountPlansControllerUpdatePathParams = NonNullable<
  O['PlatformAccountPlansController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/ledger/accounts/plans/{id}.
 *
 * Modifier un brouillon de plan comptable
 *
 * Le code et la version sont immuables. Au moins un des champs nom, pays ou source doit être fourni; les champs pays et source peuvent être explicitement effacés avec null. Seuls les brouillons sont modifiables.
 */
export type PlatformAccountPlansControllerUpdateHeader = NonNullable<
  O['PlatformAccountPlansController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/ledger/accounts/plans/{id}.
 *
 * Modifier un brouillon de plan comptable
 *
 * Le code et la version sont immuables. Au moins un des champs nom, pays ou source doit être fourni; les champs pays et source peuvent être explicitement effacés avec null. Seuls les brouillons sont modifiables.
 *
 * Au moins un champ modifiable du brouillon; code et version ne peuvent pas être changés.
 */
export type PlatformAccountPlansControllerUpdateBody = NonNullable<
  O['PlatformAccountPlansController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/ledger/accounts/plans/{id}.
 *
 * Modifier un brouillon de plan comptable
 *
 * Le code et la version sont immuables. Au moins un des champs nom, pays ou source doit être fourni; les champs pays et source peuvent être explicitement effacés avec null. Seuls les brouillons sont modifiables.
 */
export type PlatformAccountPlansControllerUpdateResponse =
  O['PlatformAccountPlansController_update']['responses']['200']['content']['application/json'];

// POST /v1/platform/ledger/accounts/plans/{id}/validate
/**
 * Paramètres de chemin de POST /v1/platform/ledger/accounts/plans/{id}/validate.
 *
 * Valider un plan comptable
 *
 * Valide un brouillon si la source est documentée par une référence non vide et une URL HTTPS. Le validateur doit être différent du créateur; une validation réussie rend le plan immuable.
 */
export type PlatformAccountPlansControllerValidatePathParams = NonNullable<
  O['PlatformAccountPlansController_validate']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/platform/ledger/accounts/plans/{id}/validate.
 *
 * Valider un plan comptable
 *
 * Valide un brouillon si la source est documentée par une référence non vide et une URL HTTPS. Le validateur doit être différent du créateur; une validation réussie rend le plan immuable.
 */
export type PlatformAccountPlansControllerValidateHeader = NonNullable<
  O['PlatformAccountPlansController_validate']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/ledger/accounts/plans/{id}/validate.
 *
 * Valider un plan comptable
 *
 * Valide un brouillon si la source est documentée par une référence non vide et une URL HTTPS. Le validateur doit être différent du créateur; une validation réussie rend le plan immuable.
 */
export type PlatformAccountPlansControllerValidateResponse =
  O['PlatformAccountPlansController_validate']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformCnpsSectorRiskGroupsController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/tax/cnps-sector-risk-groups
/**
 * En-têtes de requête de POST /v1/platform/tax/cnps-sector-risk-groups.
 *
 * Créer un secteur CNPS
 *
 * Ajoute un secteur au Cameroun actif. Le code secteur est stable après création.
 */
export type PlatformCnpsSectorRiskGroupsControllerCreateHeader = NonNullable<
  O['PlatformCnpsSectorRiskGroupsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/tax/cnps-sector-risk-groups.
 *
 * Créer un secteur CNPS
 *
 * Ajoute un secteur au Cameroun actif. Le code secteur est stable après création.
 */
export type PlatformCnpsSectorRiskGroupsControllerCreateBody = NonNullable<
  O['PlatformCnpsSectorRiskGroupsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/tax/cnps-sector-risk-groups.
 *
 * Créer un secteur CNPS
 *
 * Ajoute un secteur au Cameroun actif. Le code secteur est stable après création.
 */
export type PlatformCnpsSectorRiskGroupsControllerCreateResponse =
  O['PlatformCnpsSectorRiskGroupsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/tax/cnps-sector-risk-groups/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/tax/cnps-sector-risk-groups/{id}.
 *
 * Supprimer un secteur CNPS
 */
export type PlatformCnpsSectorRiskGroupsControllerDeletePathParams = NonNullable<
  O['PlatformCnpsSectorRiskGroupsController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/platform/tax/cnps-sector-risk-groups/{id}.
 *
 * Supprimer un secteur CNPS
 */
export type PlatformCnpsSectorRiskGroupsControllerDeleteHeader = NonNullable<
  O['PlatformCnpsSectorRiskGroupsController_delete']['parameters']['header']
>;

// GET /v1/platform/tax/cnps-sector-risk-groups
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/cnps-sector-risk-groups.
 *
 * Lister les secteurs et groupes de risque CNPS
 *
 * Retourne les secteurs CNPS du Cameroun uniquement lorsque le scope fiscal actif est CM.
 */
export type PlatformCnpsSectorRiskGroupsControllerListResponse =
  O['PlatformCnpsSectorRiskGroupsController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/tax/cnps-sector-risk-groups/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/tax/cnps-sector-risk-groups/{id}.
 *
 * Modifier un secteur CNPS
 *
 * Met à jour le libellé, le groupe de risque et/ou le taux AT dans le scope CM actif.
 */
export type PlatformCnpsSectorRiskGroupsControllerUpdatePathParams = NonNullable<
  O['PlatformCnpsSectorRiskGroupsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/tax/cnps-sector-risk-groups/{id}.
 *
 * Modifier un secteur CNPS
 *
 * Met à jour le libellé, le groupe de risque et/ou le taux AT dans le scope CM actif.
 */
export type PlatformCnpsSectorRiskGroupsControllerUpdateHeader = NonNullable<
  O['PlatformCnpsSectorRiskGroupsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/tax/cnps-sector-risk-groups/{id}.
 *
 * Modifier un secteur CNPS
 *
 * Met à jour le libellé, le groupe de risque et/ou le taux AT dans le scope CM actif.
 */
export type PlatformCnpsSectorRiskGroupsControllerUpdateBody = NonNullable<
  O['PlatformCnpsSectorRiskGroupsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/tax/cnps-sector-risk-groups/{id}.
 *
 * Modifier un secteur CNPS
 *
 * Met à jour le libellé, le groupe de risque et/ou le taux AT dans le scope CM actif.
 */
export type PlatformCnpsSectorRiskGroupsControllerUpdateResponse =
  O['PlatformCnpsSectorRiskGroupsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformIntegrationRoutesController
// ─────────────────────────────────────────────────────────────
// POST /v1/integrations/routes
/**
 * En-têtes de requête de POST /v1/integrations/routes.
 *
 * Créer une route de plateforme
 *
 * Crée une route globale ou pays. La portée organisation est exclue; le pays est obligatoire uniquement pour une portée pays.
 */
export type PlatformIntegrationRoutesControllerCreateHeader = NonNullable<
  O['PlatformIntegrationRoutesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/routes.
 *
 * Créer une route de plateforme
 *
 * Crée une route globale ou pays. La portée organisation est exclue; le pays est obligatoire uniquement pour une portée pays.
 */
export type PlatformIntegrationRoutesControllerCreateBody = NonNullable<
  O['PlatformIntegrationRoutesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/routes.
 *
 * Créer une route de plateforme
 *
 * Crée une route globale ou pays. La portée organisation est exclue; le pays est obligatoire uniquement pour une portée pays.
 *
 * Route créée.
 */
export type PlatformIntegrationRoutesControllerCreateResponse =
  O['PlatformIntegrationRoutesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/integrations/routes/{id}
/**
 * Paramètres de chemin de DELETE /v1/integrations/routes/{id}.
 *
 * Supprimer une route de plateforme
 *
 * Supprime uniquement une route globale ou pays et ne contourne aucune référence étrangère existante.
 */
export type PlatformIntegrationRoutesControllerDeletePathParams = NonNullable<
  O['PlatformIntegrationRoutesController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/routes/{id}.
 *
 * Supprimer une route de plateforme
 *
 * Supprime uniquement une route globale ou pays et ne contourne aucune référence étrangère existante.
 */
export type PlatformIntegrationRoutesControllerDeleteHeader = NonNullable<
  O['PlatformIntegrationRoutesController_delete']['parameters']['header']
>;

// GET /v1/integrations/routes/{id}
/**
 * Paramètres de chemin de GET /v1/integrations/routes/{id}.
 *
 * Consulter une route de plateforme
 *
 * Retourne une route globale ou par pays. Une route d’organisation est traitée comme introuvable.
 */
export type PlatformIntegrationRoutesControllerFindByIdPathParams = NonNullable<
  O['PlatformIntegrationRoutesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/routes/{id}.
 *
 * Consulter une route de plateforme
 *
 * Retourne une route globale ou par pays. Une route d’organisation est traitée comme introuvable.
 *
 * Détail de la route.
 */
export type PlatformIntegrationRoutesControllerFindByIdResponse =
  O['PlatformIntegrationRoutesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/routes
/**
 * Paramètres de requête de GET /v1/integrations/routes.
 *
 * Lister les routes d’intégration de la plateforme
 *
 * Retourne exclusivement les routes globales et par pays; les routes appartenant à une organisation ne sont pas incluses.
 */
export type PlatformIntegrationRoutesControllerListQuery = NonNullable<
  O['PlatformIntegrationRoutesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/routes.
 *
 * Lister les routes d’intégration de la plateforme
 *
 * Retourne exclusivement les routes globales et par pays; les routes appartenant à une organisation ne sont pas incluses.
 *
 * Page de routes de plateforme.
 */
export type PlatformIntegrationRoutesControllerListResponse =
  O['PlatformIntegrationRoutesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/integrations/routes/{id}
/**
 * Paramètres de chemin de PATCH /v1/integrations/routes/{id}.
 *
 * Modifier une route de plateforme
 *
 * Applique un patch non vide. La portée ne peut pas devenir une route organisationnelle; les références restent soumises aux contraintes DB.
 */
export type PlatformIntegrationRoutesControllerUpdatePathParams = NonNullable<
  O['PlatformIntegrationRoutesController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/integrations/routes/{id}.
 *
 * Modifier une route de plateforme
 *
 * Applique un patch non vide. La portée ne peut pas devenir une route organisationnelle; les références restent soumises aux contraintes DB.
 */
export type PlatformIntegrationRoutesControllerUpdateHeader = NonNullable<
  O['PlatformIntegrationRoutesController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/integrations/routes/{id}.
 *
 * Modifier une route de plateforme
 *
 * Applique un patch non vide. La portée ne peut pas devenir une route organisationnelle; les références restent soumises aux contraintes DB.
 */
export type PlatformIntegrationRoutesControllerUpdateBody = NonNullable<
  O['PlatformIntegrationRoutesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/integrations/routes/{id}.
 *
 * Modifier une route de plateforme
 *
 * Applique un patch non vide. La portée ne peut pas devenir une route organisationnelle; les références restent soumises aux contraintes DB.
 *
 * Route modifiée.
 */
export type PlatformIntegrationRoutesControllerUpdateResponse =
  O['PlatformIntegrationRoutesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformIntegrationSubscriptionsController
// ─────────────────────────────────────────────────────────────
// GET /v1/integrations/subscriptions/{id}
/**
 * Paramètres de chemin de GET /v1/integrations/subscriptions/{id}.
 *
 * Consulter une souscription d’intégration
 *
 * Retourne la souscription et son plan sans exposer de référence de facturation.
 */
export type PlatformIntegrationSubscriptionsControllerFindByIdPathParams = NonNullable<
  O['PlatformIntegrationSubscriptionsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/subscriptions/{id}.
 *
 * Consulter une souscription d’intégration
 *
 * Retourne la souscription et son plan sans exposer de référence de facturation.
 *
 * Détail plateforme de la souscription.
 */
export type PlatformIntegrationSubscriptionsControllerFindByIdResponse =
  O['PlatformIntegrationSubscriptionsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/subscriptions
/**
 * Paramètres de requête de GET /v1/integrations/subscriptions.
 *
 * Lister les souscriptions d’intégration
 *
 * Retourne les souscriptions visibles par la plateforme; un filtre par organisation peut limiter la liste à un tenant précis.
 */
export type PlatformIntegrationSubscriptionsControllerListQuery = NonNullable<
  O['PlatformIntegrationSubscriptionsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/subscriptions.
 *
 * Lister les souscriptions d’intégration
 *
 * Retourne les souscriptions visibles par la plateforme; un filtre par organisation peut limiter la liste à un tenant précis.
 *
 * Page plateforme des souscriptions.
 */
export type PlatformIntegrationSubscriptionsControllerListResponse =
  O['PlatformIntegrationSubscriptionsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformLedgerAccountsController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/ledger/accounts
/**
 * En-têtes de requête de POST /v1/platform/ledger/accounts.
 *
 * Créer un compte global dans un plan en brouillon
 *
 * Le numéro doit être un sous-compte du compte parent du même plan. Le plan validé est immuable.
 */
export type PlatformLedgerAccountsControllerCreateHeader = NonNullable<
  O['PlatformLedgerAccountsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/ledger/accounts.
 *
 * Créer un compte global dans un plan en brouillon
 *
 * Le numéro doit être un sous-compte du compte parent du même plan. Le plan validé est immuable.
 */
export type PlatformLedgerAccountsControllerCreateBody = NonNullable<
  O['PlatformLedgerAccountsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/ledger/accounts.
 *
 * Créer un compte global dans un plan en brouillon
 *
 * Le numéro doit être un sous-compte du compte parent du même plan. Le plan validé est immuable.
 */
export type PlatformLedgerAccountsControllerCreateResponse =
  O['PlatformLedgerAccountsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/ledger/accounts/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/ledger/accounts/{id}.
 *
 * Supprimer un compte global de son plan en brouillon
 *
 * La suppression est refusée par les clés étrangères si le compte est déjà référencé.
 */
export type PlatformLedgerAccountsControllerDeletePathParams = NonNullable<
  O['PlatformLedgerAccountsController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/platform/ledger/accounts/{id}.
 *
 * Supprimer un compte global de son plan en brouillon
 *
 * La suppression est refusée par les clés étrangères si le compte est déjà référencé.
 */
export type PlatformLedgerAccountsControllerDeleteHeader = NonNullable<
  O['PlatformLedgerAccountsController_delete']['parameters']['header']
>;

// GET /v1/platform/ledger/accounts/{id}
/**
 * Paramètres de chemin de GET /v1/platform/ledger/accounts/{id}.
 *
 * Consulter un compte global et son plan parent
 */
export type PlatformLedgerAccountsControllerFindByIdPathParams = NonNullable<
  O['PlatformLedgerAccountsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/ledger/accounts/{id}.
 *
 * Consulter un compte global et son plan parent
 */
export type PlatformLedgerAccountsControllerFindByIdResponse =
  O['PlatformLedgerAccountsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/ledger/accounts
/**
 * Paramètres de requête de GET /v1/platform/ledger/accounts.
 *
 * Lister les comptes globaux de tous les plans
 *
 * Retourne tous les comptes globaux avec leur plan parent; le filtre planId est facultatif.
 */
export type PlatformLedgerAccountsControllerListQuery = NonNullable<
  O['PlatformLedgerAccountsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/ledger/accounts.
 *
 * Lister les comptes globaux de tous les plans
 *
 * Retourne tous les comptes globaux avec leur plan parent; le filtre planId est facultatif.
 */
export type PlatformLedgerAccountsControllerListResponse =
  O['PlatformLedgerAccountsController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/ledger/accounts/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/ledger/accounts/{id}.
 *
 * Modifier un compte global de son plan en brouillon
 *
 * Le numéro, la classe et le parent sont validés ensemble. Les comptes d’un plan validé sont immuables.
 */
export type PlatformLedgerAccountsControllerUpdatePathParams = NonNullable<
  O['PlatformLedgerAccountsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/ledger/accounts/{id}.
 *
 * Modifier un compte global de son plan en brouillon
 *
 * Le numéro, la classe et le parent sont validés ensemble. Les comptes d’un plan validé sont immuables.
 */
export type PlatformLedgerAccountsControllerUpdateHeader = NonNullable<
  O['PlatformLedgerAccountsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/ledger/accounts/{id}.
 *
 * Modifier un compte global de son plan en brouillon
 *
 * Le numéro, la classe et le parent sont validés ensemble. Les comptes d’un plan validé sont immuables.
 */
export type PlatformLedgerAccountsControllerUpdateBody = NonNullable<
  O['PlatformLedgerAccountsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/ledger/accounts/{id}.
 *
 * Modifier un compte global de son plan en brouillon
 *
 * Le numéro, la classe et le parent sont validés ensemble. Les comptes d’un plan validé sont immuables.
 */
export type PlatformLedgerAccountsControllerUpdateResponse =
  O['PlatformLedgerAccountsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformObligationTypesController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/tax/obligation-types
/**
 * En-têtes de requête de POST /v1/platform/tax/obligation-types.
 *
 * Créer un type d’obligation fiscale
 *
 * Crée une entrée globale du catalogue. Le code est stable après création; la référence documentaire ne vaut ni validation juridique ni publication d’un jeu de règles.
 */
export type PlatformObligationTypesControllerCreateHeader = NonNullable<
  O['PlatformObligationTypesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/tax/obligation-types.
 *
 * Créer un type d’obligation fiscale
 *
 * Crée une entrée globale du catalogue. Le code est stable après création; la référence documentaire ne vaut ni validation juridique ni publication d’un jeu de règles.
 *
 * Le pays doit correspondre à l’administration sélectionnée, le cas échéant.
 */
export type PlatformObligationTypesControllerCreateBody = NonNullable<
  O['PlatformObligationTypesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/tax/obligation-types.
 *
 * Créer un type d’obligation fiscale
 *
 * Crée une entrée globale du catalogue. Le code est stable après création; la référence documentaire ne vaut ni validation juridique ni publication d’un jeu de règles.
 *
 * Type ajouté au catalogue.
 */
export type PlatformObligationTypesControllerCreateResponse =
  O['PlatformObligationTypesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/tax/obligation-types/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/tax/obligation-types/{id}.
 *
 * Supprimer un type d’obligation non référencé
 *
 * Supprime uniquement une entrée sans référence historique. Une entrée utilisée doit être désactivée avec PATCH pour conserver son historique.
 */
export type PlatformObligationTypesControllerDeletePathParams = NonNullable<
  O['PlatformObligationTypesController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/platform/tax/obligation-types/{id}.
 *
 * Supprimer un type d’obligation non référencé
 *
 * Supprime uniquement une entrée sans référence historique. Une entrée utilisée doit être désactivée avec PATCH pour conserver son historique.
 */
export type PlatformObligationTypesControllerDeleteHeader = NonNullable<
  O['PlatformObligationTypesController_delete']['parameters']['header']
>;

// GET /v1/platform/tax/obligation-types/{id}
/**
 * Paramètres de chemin de GET /v1/platform/tax/obligation-types/{id}.
 *
 * Consulter un type d’obligation fiscale du catalogue
 *
 * Retourne une entrée par UUID. Cette route d’administration permet également de consulter une entrée inactive.
 */
export type PlatformObligationTypesControllerFindByIdPathParams = NonNullable<
  O['PlatformObligationTypesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/obligation-types/{id}.
 *
 * Consulter un type d’obligation fiscale du catalogue
 *
 * Retourne une entrée par UUID. Cette route d’administration permet également de consulter une entrée inactive.
 *
 * Entrée trouvée dans le catalogue.
 */
export type PlatformObligationTypesControllerFindByIdResponse =
  O['PlatformObligationTypesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/tax/obligation-types
/**
 * Paramètres de requête de GET /v1/platform/tax/obligation-types.
 *
 * Lister les types d’obligations fiscales du catalogue
 *
 * Recherche paginée de toutes les entrées globales, y compris les entrées inactives. Les filtres facultatifs portent sur le pays, la fréquence, l’état actif et le texte; la pagination utilise un curseur.
 */
export type PlatformObligationTypesControllerListQuery = NonNullable<
  O['PlatformObligationTypesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/obligation-types.
 *
 * Lister les types d’obligations fiscales du catalogue
 *
 * Recherche paginée de toutes les entrées globales, y compris les entrées inactives. Les filtres facultatifs portent sur le pays, la fréquence, l’état actif et le texte; la pagination utilise un curseur.
 *
 * Page du catalogue correspondant aux filtres.
 */
export type PlatformObligationTypesControllerListResponse =
  O['PlatformObligationTypesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/tax/obligation-types/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/tax/obligation-types/{id}.
 *
 * Modifier les métadonnées d’un type d’obligation
 *
 * Met à jour les champs modifiables sans changer le code stable. Une désactivation conserve les références historiques et masque l’entrée des lectures organisationnelles.
 */
export type PlatformObligationTypesControllerUpdatePathParams = NonNullable<
  O['PlatformObligationTypesController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/tax/obligation-types/{id}.
 *
 * Modifier les métadonnées d’un type d’obligation
 *
 * Met à jour les champs modifiables sans changer le code stable. Une désactivation conserve les références historiques et masque l’entrée des lectures organisationnelles.
 */
export type PlatformObligationTypesControllerUpdateHeader = NonNullable<
  O['PlatformObligationTypesController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/tax/obligation-types/{id}.
 *
 * Modifier les métadonnées d’un type d’obligation
 *
 * Met à jour les champs modifiables sans changer le code stable. Une désactivation conserve les références historiques et masque l’entrée des lectures organisationnelles.
 *
 * Au moins un champ modifiable est requis. Le code ne peut pas être changé; null efface les métadonnées facultatives concernées.
 */
export type PlatformObligationTypesControllerUpdateBody = NonNullable<
  O['PlatformObligationTypesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/tax/obligation-types/{id}.
 *
 * Modifier les métadonnées d’un type d’obligation
 *
 * Met à jour les champs modifiables sans changer le code stable. Une désactivation conserve les références historiques et masque l’entrée des lectures organisationnelles.
 *
 * Type modifié.
 */
export type PlatformObligationTypesControllerUpdateResponse =
  O['PlatformObligationTypesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformOrganizationAuthoritiesController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/organizations/{organizationId}/authorities/{organizationAuthorityId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Consulter une administration rattachée
 *
 * Lecture plateforme de la fiche du rattachement, de son centre, de ses identifiants et de son historique de régimes.
 */
export type PlatformOrganizationAuthoritiesControllerFindAuthorityPathParams = NonNullable<
  O['PlatformOrganizationAuthoritiesController_findAuthority']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/authorities/{organizationAuthorityId}.
 *
 * Consulter une administration rattachée
 *
 * Lecture plateforme de la fiche du rattachement, de son centre, de ses identifiants et de son historique de régimes.
 */
export type PlatformOrganizationAuthoritiesControllerFindAuthorityResponse =
  O['PlatformOrganizationAuthoritiesController_findAuthority']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/authorities
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/authorities.
 *
 * Lister les administrations rattachées d’une organisation
 *
 * Lecture plateforme des rattachements administratifs et de leurs centres, identifiants officiels et affectations de régime.
 */
export type PlatformOrganizationAuthoritiesControllerListAuthoritiesQuery = NonNullable<
  O['PlatformOrganizationAuthoritiesController_listAuthorities']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/authorities.
 *
 * Lister les administrations rattachées d’une organisation
 *
 * Lecture plateforme des rattachements administratifs et de leurs centres, identifiants officiels et affectations de régime.
 */
export type PlatformOrganizationAuthoritiesControllerListAuthoritiesPathParams = NonNullable<
  O['PlatformOrganizationAuthoritiesController_listAuthorities']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/authorities.
 *
 * Lister les administrations rattachées d’une organisation
 *
 * Lecture plateforme des rattachements administratifs et de leurs centres, identifiants officiels et affectations de régime.
 */
export type PlatformOrganizationAuthoritiesControllerListAuthoritiesResponse =
  O['PlatformOrganizationAuthoritiesController_listAuthorities']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformOrganizationObligationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/tax/organization-obligations/{id}
/**
 * Paramètres de requête de GET /v1/platform/tax/organization-obligations/{id}.
 *
 * Consulter une obligation fiscale depuis la plateforme
 *
 * Le filtre organisationnel est un paramètre query, jamais un segment de route. Sans ce filtre, la recherche porte sur la vue plateforme.
 */
export type PlatformOrganizationObligationsControllerFindByIdQuery = NonNullable<
  O['PlatformOrganizationObligationsController_findById']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/tax/organization-obligations/{id}.
 *
 * Consulter une obligation fiscale depuis la plateforme
 *
 * Le filtre organisationnel est un paramètre query, jamais un segment de route. Sans ce filtre, la recherche porte sur la vue plateforme.
 */
export type PlatformOrganizationObligationsControllerFindByIdPathParams = NonNullable<
  O['PlatformOrganizationObligationsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/organization-obligations/{id}.
 *
 * Consulter une obligation fiscale depuis la plateforme
 *
 * Le filtre organisationnel est un paramètre query, jamais un segment de route. Sans ce filtre, la recherche porte sur la vue plateforme.
 *
 * Obligation trouvée dans la vue plateforme.
 */
export type PlatformOrganizationObligationsControllerFindByIdResponse =
  O['PlatformOrganizationObligationsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/tax/organization-obligations
/**
 * Paramètres de requête de GET /v1/platform/tax/organization-obligations.
 *
 * Lister les obligations fiscales des organisations
 *
 * Recherche globale réservée aux validateurs plateforme. `organizationId` est un filtre facultatif de query-string; absent, la vue couvre toutes les organisations.
 */
export type PlatformOrganizationObligationsControllerListQuery = NonNullable<
  O['PlatformOrganizationObligationsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/organization-obligations.
 *
 * Lister les obligations fiscales des organisations
 *
 * Recherche globale réservée aux validateurs plateforme. `organizationId` est un filtre facultatif de query-string; absent, la vue couvre toutes les organisations.
 *
 * Page globale des obligations correspondant aux filtres.
 */
export type PlatformOrganizationObligationsControllerListResponse =
  O['PlatformOrganizationObligationsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformOrganizationsController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/organizations/{organizationId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}.
 *
 * Détail d’une organisation (admin plateforme)
 *
 * Retourne la fiche complète d’une organisation depuis l’annuaire plateforme. Réservé aux permissions `platform.manage_users` et `platform.manage_marketplace`.
 */
export type PlatformOrganizationsControllerFindByIdPathParams = NonNullable<
  O['PlatformOrganizationsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}.
 *
 * Détail d’une organisation (admin plateforme)
 *
 * Retourne la fiche complète d’une organisation depuis l’annuaire plateforme. Réservé aux permissions `platform.manage_users` et `platform.manage_marketplace`.
 *
 * Profil complet de l’organisation
 */
export type PlatformOrganizationsControllerFindByIdResponse =
  O['PlatformOrganizationsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/fiscal-years/{fiscalYearId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/fiscal-years/{fiscalYearId}.
 *
 * Détail d’un exercice fiscal (admin plateforme)
 *
 * Retourne un exercice fiscal avec ses bornes [from, to), son statut et ses métadonnées de clôture. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindFiscalYearPathParams = NonNullable<
  O['PlatformOrganizationsController_findFiscalYear']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/fiscal-years/{fiscalYearId}.
 *
 * Détail d’un exercice fiscal (admin plateforme)
 *
 * Retourne un exercice fiscal avec ses bornes [from, to), son statut et ses métadonnées de clôture. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindFiscalYearResponse =
  O['PlatformOrganizationsController_findFiscalYear']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/grants/{grantId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/grants/{grantId}.
 *
 * Détail d’un grant d’accès (admin plateforme)
 *
 * Retourne un grant d’accès avec son membership, son rôle, sa période et son statut. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindGrantPathParams = NonNullable<
  O['PlatformOrganizationsController_findGrant']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/grants/{grantId}.
 *
 * Détail d’un grant d’accès (admin plateforme)
 *
 * Retourne un grant d’accès avec son membership, son rôle, sa période et son statut. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindGrantResponse =
  O['PlatformOrganizationsController_findGrant']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/identifiers/{identifierId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Détail d’un identifiant officiel (admin plateforme)
 *
 * Retourne un identifiant (NIU, RCCM, CNPS, etc.) avec son état de vérification. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindIdentifierPathParams = NonNullable<
  O['PlatformOrganizationsController_findIdentifier']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/identifiers/{identifierId}.
 *
 * Détail d’un identifiant officiel (admin plateforme)
 *
 * Retourne un identifiant (NIU, RCCM, CNPS, etc.) avec son état de vérification. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindIdentifierResponse =
  O['PlatformOrganizationsController_findIdentifier']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/invitations/{invitationId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Détail d’une invitation (admin plateforme)
 *
 * Retourne une invitation avec son statut calculé (pending, accepted, revoked, expired). Aucun hash de jeton retourné. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindInvitationPathParams = NonNullable<
  O['PlatformOrganizationsController_findInvitation']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/invitations/{invitationId}.
 *
 * Détail d’une invitation (admin plateforme)
 *
 * Retourne une invitation avec son statut calculé (pending, accepted, revoked, expired). Aucun hash de jeton retourné. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindInvitationResponse =
  O['PlatformOrganizationsController_findInvitation']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/memberships/{membershipId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Détail d’un membership (admin plateforme)
 *
 * Retourne un membership avec l’utilisateur, son rôle et son statut. Réservé à `platform.manage_users`. Lecture seule — les mutations restent org-scoped.
 */
export type PlatformOrganizationsControllerFindMembershipPathParams = NonNullable<
  O['PlatformOrganizationsController_findMembership']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/memberships/{membershipId}.
 *
 * Détail d’un membership (admin plateforme)
 *
 * Retourne un membership avec l’utilisateur, son rôle et son statut. Réservé à `platform.manage_users`. Lecture seule — les mutations restent org-scoped.
 */
export type PlatformOrganizationsControllerFindMembershipResponse =
  O['PlatformOrganizationsController_findMembership']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/verifications/{verificationId}
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/verifications/{verificationId}.
 *
 * Détail d’une vérification (admin plateforme)
 *
 * Retourne une vérification individuelle (résultat, source, horodatage, checkedBy). Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindVerificationPathParams = NonNullable<
  O['PlatformOrganizationsController_findVerification']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/verifications/{verificationId}.
 *
 * Détail d’une vérification (admin plateforme)
 *
 * Retourne une vérification individuelle (résultat, source, horodatage, checkedBy). Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerFindVerificationResponse =
  O['PlatformOrganizationsController_findVerification']['responses']['200']['content']['application/json'];

// POST /v1/platform/organizations/{id}/marketplace/unpublish
/**
 * Paramètres de chemin de POST /v1/platform/organizations/{id}/marketplace/unpublish.
 *
 * Retire une organisation de la marketplace (force unpublish, motif obligatoire)
 *
 * Retire une organisation de la marketplace publique avec un motif obligatoire tracé dans l'audit. Action RÉVERSIBLE (slug conservé, l'org peut re-publier). Idempotent — no-op 200 sur org déjà dépubliée, audit écrit quand même. Réservé aux rôles plateforme disposant de `platform.manage_marketplace`.
 */
export type PlatformOrganizationsControllerForceUnpublishPathParams = NonNullable<
  O['PlatformOrganizationsController_forceUnpublish']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/organizations/{id}/marketplace/unpublish.
 *
 * Retire une organisation de la marketplace (force unpublish, motif obligatoire)
 *
 * Retire une organisation de la marketplace publique avec un motif obligatoire tracé dans l'audit. Action RÉVERSIBLE (slug conservé, l'org peut re-publier). Idempotent — no-op 200 sur org déjà dépubliée, audit écrit quand même. Réservé aux rôles plateforme disposant de `platform.manage_marketplace`.
 */
export type PlatformOrganizationsControllerForceUnpublishBody = NonNullable<
  O['PlatformOrganizationsController_forceUnpublish']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/organizations/{id}/marketplace/unpublish.
 *
 * Retire une organisation de la marketplace (force unpublish, motif obligatoire)
 *
 * Retire une organisation de la marketplace publique avec un motif obligatoire tracé dans l'audit. Action RÉVERSIBLE (slug conservé, l'org peut re-publier). Idempotent — no-op 200 sur org déjà dépubliée, audit écrit quand même. Réservé aux rôles plateforme disposant de `platform.manage_marketplace`.
 *
 * Organisation retirée (DTO admin complet, `isMarketplacePublic: false`)
 */
export type PlatformOrganizationsControllerForceUnpublishResponse =
  O['PlatformOrganizationsController_forceUnpublish']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations
/**
 * Paramètres de requête de GET /v1/platform/organizations.
 *
 * Liste globale des organisations (admin plateforme)
 *
 * Retourne toutes les organisations de la plateforme avec filtres fiscaux (kind, verificationStatus, countryCode) ET filtres de curation (isPublished, isFeatured) + pagination keyset. Réservé aux rôles plateforme actifs disposant de `platform.manage_users` ET `platform.manage_marketplace`.
 */
export type PlatformOrganizationsControllerListQuery = NonNullable<
  O['PlatformOrganizationsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations.
 *
 * Liste globale des organisations (admin plateforme)
 *
 * Retourne toutes les organisations de la plateforme avec filtres fiscaux (kind, verificationStatus, countryCode) ET filtres de curation (isPublished, isFeatured) + pagination keyset. Réservé aux rôles plateforme actifs disposant de `platform.manage_users` ET `platform.manage_marketplace`.
 *
 * Liste paginée
 */
export type PlatformOrganizationsControllerListResponse =
  O['PlatformOrganizationsController_list']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/fiscal-years
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/fiscal-years.
 *
 * Lister les exercices fiscaux d’une organisation
 *
 * Lecture seule des périodes fiscales de cette organisation. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListFiscalYearsQuery = NonNullable<
  O['PlatformOrganizationsController_listFiscalYears']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/fiscal-years.
 *
 * Lister les exercices fiscaux d’une organisation
 *
 * Lecture seule des périodes fiscales de cette organisation. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListFiscalYearsPathParams = NonNullable<
  O['PlatformOrganizationsController_listFiscalYears']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/fiscal-years.
 *
 * Lister les exercices fiscaux d’une organisation
 *
 * Lecture seule des périodes fiscales de cette organisation. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListFiscalYearsResponse =
  O['PlatformOrganizationsController_listFiscalYears']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/grants
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/grants.
 *
 * Liste paginée des grants d’accès d’une organisation (admin plateforme)
 *
 * Retourne les grants (`access_grants`) d’une organisation avec filtres optionnels (`membershipId`, `roleId`, `status`, `memberSearch`) et pagination keyset. Réservé aux rôles plateforme disposant de `platform.manage_users`. Utilisé pour l’audit de conformité OHADA et la détection d’escalade de privilèges.
 */
export type PlatformOrganizationsControllerListGrantsQuery = NonNullable<
  O['PlatformOrganizationsController_listGrants']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/grants.
 *
 * Liste paginée des grants d’accès d’une organisation (admin plateforme)
 *
 * Retourne les grants (`access_grants`) d’une organisation avec filtres optionnels (`membershipId`, `roleId`, `status`, `memberSearch`) et pagination keyset. Réservé aux rôles plateforme disposant de `platform.manage_users`. Utilisé pour l’audit de conformité OHADA et la détection d’escalade de privilèges.
 */
export type PlatformOrganizationsControllerListGrantsPathParams = NonNullable<
  O['PlatformOrganizationsController_listGrants']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/grants.
 *
 * Liste paginée des grants d’accès d’une organisation (admin plateforme)
 *
 * Retourne les grants (`access_grants`) d’une organisation avec filtres optionnels (`membershipId`, `roleId`, `status`, `memberSearch`) et pagination keyset. Réservé aux rôles plateforme disposant de `platform.manage_users`. Utilisé pour l’audit de conformité OHADA et la détection d’escalade de privilèges.
 */
export type PlatformOrganizationsControllerListGrantsResponse =
  O['PlatformOrganizationsController_listGrants']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/identifiers
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/identifiers.
 *
 * Lister les identifiants d’une organisation
 *
 * Lecture seule des identifiants officiels, y compris les entrées inactives pour préserver l’historique. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListIdentifiersQuery = NonNullable<
  O['PlatformOrganizationsController_listIdentifiers']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/identifiers.
 *
 * Lister les identifiants d’une organisation
 *
 * Lecture seule des identifiants officiels, y compris les entrées inactives pour préserver l’historique. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListIdentifiersPathParams = NonNullable<
  O['PlatformOrganizationsController_listIdentifiers']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/identifiers.
 *
 * Lister les identifiants d’une organisation
 *
 * Lecture seule des identifiants officiels, y compris les entrées inactives pour préserver l’historique. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListIdentifiersResponse =
  O['PlatformOrganizationsController_listIdentifiers']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/invitations
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/invitations.
 *
 * Lister les invitations d’une organisation
 *
 * Lecture seule des invitations de cette organisation. Aucun jeton ni hash de jeton n’est renvoyé. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListInvitationsQuery = NonNullable<
  O['PlatformOrganizationsController_listInvitations']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/invitations.
 *
 * Lister les invitations d’une organisation
 *
 * Lecture seule des invitations de cette organisation. Aucun jeton ni hash de jeton n’est renvoyé. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListInvitationsPathParams = NonNullable<
  O['PlatformOrganizationsController_listInvitations']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/invitations.
 *
 * Lister les invitations d’une organisation
 *
 * Lecture seule des invitations de cette organisation. Aucun jeton ni hash de jeton n’est renvoyé. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListInvitationsResponse =
  O['PlatformOrganizationsController_listInvitations']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/memberships
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/memberships.
 *
 * Lister les memberships d’une organisation
 *
 * Lecture seule des appartenances et de leur état. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListMembershipsQuery = NonNullable<
  O['PlatformOrganizationsController_listMemberships']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/memberships.
 *
 * Lister les memberships d’une organisation
 *
 * Lecture seule des appartenances et de leur état. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListMembershipsPathParams = NonNullable<
  O['PlatformOrganizationsController_listMemberships']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/memberships.
 *
 * Lister les memberships d’une organisation
 *
 * Lecture seule des appartenances et de leur état. Réservée à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListMembershipsResponse =
  O['PlatformOrganizationsController_listMemberships']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/options
/**
 * Paramètres de requête de GET /v1/platform/organizations/options.
 *
 * Lister les options d’organisations plateforme
 *
 * Retourne les organisations actives sous forme légère pour les sélecteurs administratifs. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListOptionsQuery = NonNullable<
  O['PlatformOrganizationsController_listOptions']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/options.
 *
 * Lister les options d’organisations plateforme
 *
 * Retourne les organisations actives sous forme légère pour les sélecteurs administratifs. Réservé à `platform.manage_users`.
 */
export type PlatformOrganizationsControllerListOptionsResponse =
  O['PlatformOrganizationsController_listOptions']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/roles
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/roles.
 *
 * Lister les rôles d’une organisation (admin plateforme)
 *
 * Retourne les rôles personnalisés de l’organisation demandée avec pagination keyset. Réservé à `platform.manage_users` et accessible sans adhésion active à cette organisation.
 */
export type PlatformOrganizationsControllerListRolesQuery = NonNullable<
  O['PlatformOrganizationsController_listRoles']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/roles.
 *
 * Lister les rôles d’une organisation (admin plateforme)
 *
 * Retourne les rôles personnalisés de l’organisation demandée avec pagination keyset. Réservé à `platform.manage_users` et accessible sans adhésion active à cette organisation.
 */
export type PlatformOrganizationsControllerListRolesPathParams = NonNullable<
  O['PlatformOrganizationsController_listRoles']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/roles.
 *
 * Lister les rôles d’une organisation (admin plateforme)
 *
 * Retourne les rôles personnalisés de l’organisation demandée avec pagination keyset. Réservé à `platform.manage_users` et accessible sans adhésion active à cette organisation.
 *
 * Page des rôles personnalisés de cette organisation
 */
export type PlatformOrganizationsControllerListRolesResponse =
  O['PlatformOrganizationsController_listRoles']['responses']['200']['content']['application/json'];

// GET /v1/platform/organizations/{organizationId}/verifications
/**
 * Paramètres de requête de GET /v1/platform/organizations/{organizationId}/verifications.
 *
 * Lister les vérifications d’une organisation
 *
 * Lecture seule de l’historique des vérifications plateforme. Réservée à `platform.manage_users`; les résultats sont paginés par curseur keyset.
 */
export type PlatformOrganizationsControllerListVerificationsQuery = NonNullable<
  O['PlatformOrganizationsController_listVerifications']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/organizations/{organizationId}/verifications.
 *
 * Lister les vérifications d’une organisation
 *
 * Lecture seule de l’historique des vérifications plateforme. Réservée à `platform.manage_users`; les résultats sont paginés par curseur keyset.
 */
export type PlatformOrganizationsControllerListVerificationsPathParams = NonNullable<
  O['PlatformOrganizationsController_listVerifications']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/organizations/{organizationId}/verifications.
 *
 * Lister les vérifications d’une organisation
 *
 * Lecture seule de l’historique des vérifications plateforme. Réservée à `platform.manage_users`; les résultats sont paginés par curseur keyset.
 */
export type PlatformOrganizationsControllerListVerificationsResponse =
  O['PlatformOrganizationsController_listVerifications']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/organizations/{id}/marketplace/feature
/**
 * Paramètres de chemin de PATCH /v1/platform/organizations/{id}/marketplace/feature.
 *
 * Met à jour la curation éditoriale d'une organisation
 *
 * Met à jour `isFeatured` et/ou `sortOrder` d'une organisation. Réservé aux rôles plateforme disposant de `platform.manage_marketplace`. Fonctionne sur org non publiée / fermée (flags stockés, effet à la prochaine publication). Idempotent — no-op 200 sur état identique, audit écrit quand même.
 */
export type PlatformOrganizationsControllerUpdateFeaturePathParams = NonNullable<
  O['PlatformOrganizationsController_updateFeature']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/organizations/{id}/marketplace/feature.
 *
 * Met à jour la curation éditoriale d'une organisation
 *
 * Met à jour `isFeatured` et/ou `sortOrder` d'une organisation. Réservé aux rôles plateforme disposant de `platform.manage_marketplace`. Fonctionne sur org non publiée / fermée (flags stockés, effet à la prochaine publication). Idempotent — no-op 200 sur état identique, audit écrit quand même.
 */
export type PlatformOrganizationsControllerUpdateFeatureBody = NonNullable<
  O['PlatformOrganizationsController_updateFeature']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/organizations/{id}/marketplace/feature.
 *
 * Met à jour la curation éditoriale d'une organisation
 *
 * Met à jour `isFeatured` et/ou `sortOrder` d'une organisation. Réservé aux rôles plateforme disposant de `platform.manage_marketplace`. Fonctionne sur org non publiée / fermée (flags stockés, effet à la prochaine publication). Idempotent — no-op 200 sur état identique, audit écrit quand même.
 *
 * Organisation mise à jour (DTO admin complet)
 */
export type PlatformOrganizationsControllerUpdateFeatureResponse =
  O['PlatformOrganizationsController_updateFeature']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformProductTypeAttributeDefinitionsController
// ─────────────────────────────────────────────────────────────
// POST /v1/marketplace/product-type-scopes/{scope}/attribute-definitions
/**
 * Paramètres de chemin de POST /v1/marketplace/product-type-scopes/{scope}/attribute-definitions.
 *
 * Créer une définition globale pour un scope produit
 *
 * Crée une définition partagée par tous les types du scope. Les associations entre cette définition et chaque type sont configurées séparément. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerCreatePathParams = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_create']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/marketplace/product-type-scopes/{scope}/attribute-definitions.
 *
 * Créer une définition globale pour un scope produit
 *
 * Crée une définition partagée par tous les types du scope. Les associations entre cette définition et chaque type sont configurées séparément. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerCreateBody = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/marketplace/product-type-scopes/{scope}/attribute-definitions.
 *
 * Créer une définition globale pour un scope produit
 *
 * Crée une définition partagée par tous les types du scope. Les associations entre cette définition et chaque type sont configurées séparément. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerCreateResponse =
  O['PlatformProductTypeAttributeDefinitionsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}
/**
 * Paramètres de chemin de DELETE /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}.
 *
 * Désactiver une définition globale
 *
 * Désactive la définition sans supprimer les valeurs historiques des articles. Une seconde désactivation renvoie 409. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerDisablePathParams = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_disable']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}.
 *
 * Désactiver une définition globale
 *
 * Désactive la définition sans supprimer les valeurs historiques des articles. Une seconde désactivation renvoie 409. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerDisableResponse =
  O['PlatformProductTypeAttributeDefinitionsController_disable']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}
/**
 * Paramètres de chemin de GET /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}.
 *
 * Détail d’une définition globale
 *
 * Charge une définition appartenant au scope indiqué. Une définition d’un autre scope est considérée introuvable. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerFindByIdPathParams = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}.
 *
 * Détail d’une définition globale
 *
 * Charge une définition appartenant au scope indiqué. Une définition d’un autre scope est considérée introuvable. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerFindByIdResponse =
  O['PlatformProductTypeAttributeDefinitionsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/product-type-scopes/{scope}/attribute-definitions
/**
 * Paramètres de requête de GET /v1/marketplace/product-type-scopes/{scope}/attribute-definitions.
 *
 * Lister les définitions d’attributs d’un scope produit
 *
 * Liste les définitions globales du scope demandé, avec pagination par curseur. Les résultats ne sont pas filtrés par organisation. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerListQuery = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/marketplace/product-type-scopes/{scope}/attribute-definitions.
 *
 * Lister les définitions d’attributs d’un scope produit
 *
 * Liste les définitions globales du scope demandé, avec pagination par curseur. Les résultats ne sont pas filtrés par organisation. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerListPathParams = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/product-type-scopes/{scope}/attribute-definitions.
 *
 * Lister les définitions d’attributs d’un scope produit
 *
 * Liste les définitions globales du scope demandé, avec pagination par curseur. Les résultats ne sont pas filtrés par organisation. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerListResponse =
  O['PlatformProductTypeAttributeDefinitionsController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}
/**
 * Paramètres de chemin de PATCH /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}.
 *
 * Modifier une définition globale
 *
 * Modifie les propriétés configurables sans changer le code ni le type de valeur. Les valeurs possibles doivent rester compatibles avec le type de valeur. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerUpdatePathParams = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}.
 *
 * Modifier une définition globale
 *
 * Modifie les propriétés configurables sans changer le code ni le type de valeur. Les valeurs possibles doivent rester compatibles avec le type de valeur. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerUpdateBody = NonNullable<
  O['PlatformProductTypeAttributeDefinitionsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/marketplace/product-type-scopes/{scope}/attribute-definitions/{definitionId}.
 *
 * Modifier une définition globale
 *
 * Modifie les propriétés configurables sans changer le code ni le type de valeur. Les valeurs possibles doivent rester compatibles avec le type de valeur. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeDefinitionsControllerUpdateResponse =
  O['PlatformProductTypeAttributeDefinitionsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformProductTypeAttributeLinksController
// ─────────────────────────────────────────────────────────────
// GET /v1/marketplace/product-types/{code}/attribute-links
/**
 * Paramètres de chemin de GET /v1/marketplace/product-types/{code}/attribute-links.
 *
 * Lister les définitions associées à un type de produit
 *
 * Liste uniquement les définitions explicitement associées au type et leurs règles propres à ce type; ce n’est pas le catalogue complet du scope. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeLinksControllerListPathParams = NonNullable<
  O['PlatformProductTypeAttributeLinksController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/product-types/{code}/attribute-links.
 *
 * Lister les définitions associées à un type de produit
 *
 * Liste uniquement les définitions explicitement associées au type et leurs règles propres à ce type; ce n’est pas le catalogue complet du scope. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeLinksControllerListResponse =
  O['PlatformProductTypeAttributeLinksController_list']['responses']['200']['content']['application/json'];

// DELETE /v1/marketplace/product-types/{code}/attribute-links/{definitionId}
/**
 * Paramètres de chemin de DELETE /v1/marketplace/product-types/{code}/attribute-links/{definitionId}.
 *
 * Détacher une définition d’un type de produit
 *
 * Supprime uniquement l’association. Les valeurs déjà enregistrées sur les articles sont conservées. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeLinksControllerRemovePathParams = NonNullable<
  O['PlatformProductTypeAttributeLinksController_remove']['parameters']['path']
>;

// PUT /v1/marketplace/product-types/{code}/attribute-links/{definitionId}
/**
 * Paramètres de chemin de PUT /v1/marketplace/product-types/{code}/attribute-links/{definitionId}.
 *
 * Associer ou configurer une définition pour un type produit
 *
 * Crée ou met à jour l’association. La définition doit être active et appartenir au même scope produit que le type. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeLinksControllerSetPathParams = NonNullable<
  O['PlatformProductTypeAttributeLinksController_set']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PUT /v1/marketplace/product-types/{code}/attribute-links/{definitionId}.
 *
 * Associer ou configurer une définition pour un type produit
 *
 * Crée ou met à jour l’association. La définition doit être active et appartenir au même scope produit que le type. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeLinksControllerSetBody = NonNullable<
  O['PlatformProductTypeAttributeLinksController_set']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PUT /v1/marketplace/product-types/{code}/attribute-links/{definitionId}.
 *
 * Associer ou configurer une définition pour un type produit
 *
 * Crée ou met à jour l’association. La définition doit être active et appartenir au même scope produit que le type. Session, rôle plateforme et permission `platform.manage_marketplace` requis.
 */
export type PlatformProductTypeAttributeLinksControllerSetResponse =
  O['PlatformProductTypeAttributeLinksController_set']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformRegimesController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/tax/regimes
/**
 * En-têtes de requête de POST /v1/platform/tax/regimes.
 *
 * Créer un régime fiscal dans le référentiel
 *
 * Crée une référence descriptive globale ou liée à un pays. Le code doit être unique; aucun taux ou règle fiscale n’est déduit. La création est auditée et requiert une clé d’idempotence.
 */
export type PlatformRegimesControllerCreateHeader = NonNullable<
  O['PlatformRegimesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/tax/regimes.
 *
 * Créer un régime fiscal dans le référentiel
 *
 * Crée une référence descriptive globale ou liée à un pays. Le code doit être unique; aucun taux ou règle fiscale n’est déduit. La création est auditée et requiert une clé d’idempotence.
 */
export type PlatformRegimesControllerCreateBody = NonNullable<
  O['PlatformRegimesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/tax/regimes.
 *
 * Créer un régime fiscal dans le référentiel
 *
 * Crée une référence descriptive globale ou liée à un pays. Le code doit être unique; aucun taux ou règle fiscale n’est déduit. La création est auditée et requiert une clé d’idempotence.
 *
 * Référence créée.
 */
export type PlatformRegimesControllerCreateResponse =
  O['PlatformRegimesController_create']['responses']['201']['content']['application/json'];

// GET /v1/platform/tax/regimes/{id}
/**
 * Paramètres de chemin de GET /v1/platform/tax/regimes/{id}.
 *
 * Consulter un régime fiscal
 *
 * Retourne une entrée par UUID, qu’elle soit active ou inactive. Cette route consulte la référence; elle ne valide pas ses règles.
 */
export type PlatformRegimesControllerFindByIdPathParams = NonNullable<
  O['PlatformRegimesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/regimes/{id}.
 *
 * Consulter un régime fiscal
 *
 * Retourne une entrée par UUID, qu’elle soit active ou inactive. Cette route consulte la référence; elle ne valide pas ses règles.
 */
export type PlatformRegimesControllerFindByIdResponse =
  O['PlatformRegimesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/tax/regimes
/**
 * Paramètres de requête de GET /v1/platform/tax/regimes.
 *
 * Lister les régimes fiscaux du catalogue
 *
 * Recherche paginée du référentiel global, y compris les régimes inactifs. Les filtres `countryCode`, `isGlobal`, `isActive` et `q` sont optionnels. La pagination utilise un curseur keyset.
 */
export type PlatformRegimesControllerListQuery = NonNullable<
  O['PlatformRegimesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/regimes.
 *
 * Lister les régimes fiscaux du catalogue
 *
 * Recherche paginée du référentiel global, y compris les régimes inactifs. Les filtres `countryCode`, `isGlobal`, `isActive` et `q` sont optionnels. La pagination utilise un curseur keyset.
 *
 * Page du catalogue correspondant aux filtres.
 */
export type PlatformRegimesControllerListResponse =
  O['PlatformRegimesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/tax/regimes/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/tax/regimes/{id}.
 *
 * Modifier ou désactiver un régime fiscal
 *
 * Modifie le libellé, la description ou l’activation. Les identifiants code et pays restent immuables. La désactivation conserve les affectations historiques.
 */
export type PlatformRegimesControllerUpdatePathParams = NonNullable<
  O['PlatformRegimesController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/tax/regimes/{id}.
 *
 * Modifier ou désactiver un régime fiscal
 *
 * Modifie le libellé, la description ou l’activation. Les identifiants code et pays restent immuables. La désactivation conserve les affectations historiques.
 */
export type PlatformRegimesControllerUpdateHeader = NonNullable<
  O['PlatformRegimesController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/tax/regimes/{id}.
 *
 * Modifier ou désactiver un régime fiscal
 *
 * Modifie le libellé, la description ou l’activation. Les identifiants code et pays restent immuables. La désactivation conserve les affectations historiques.
 */
export type PlatformRegimesControllerUpdateBody = NonNullable<
  O['PlatformRegimesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/tax/regimes/{id}.
 *
 * Modifier ou désactiver un régime fiscal
 *
 * Modifie le libellé, la description ou l’activation. Les identifiants code et pays restent immuables. La désactivation conserve les affectations historiques.
 */
export type PlatformRegimesControllerUpdateResponse =
  O['PlatformRegimesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformRoleAssignmentsController
// ─────────────────────────────────────────────────────────────
// POST /v1/access/platform-roles
/**
 * Corps JSON de la requête de POST /v1/access/platform-roles.
 *
 * Attribuer un rôle plateforme (admin plateforme)
 *
 * Attribue un rôle plateforme uniquement à un utilisateur sans rôle actif plateforme ou organisationnel. Aucune attribution existante n’est révoquée ni remplacée implicitement. Orchestré par `AssignPlatformRoleUseCase`. `PlatformRoleGuard`-only.
 */
export type PlatformRoleAssignmentsControllerCreateBody = NonNullable<
  O['PlatformRoleAssignmentsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/access/platform-roles.
 *
 * Attribuer un rôle plateforme (admin plateforme)
 *
 * Attribue un rôle plateforme uniquement à un utilisateur sans rôle actif plateforme ou organisationnel. Aucune attribution existante n’est révoquée ni remplacée implicitement. Orchestré par `AssignPlatformRoleUseCase`. `PlatformRoleGuard`-only.
 */
export type PlatformRoleAssignmentsControllerCreateResponse =
  O['PlatformRoleAssignmentsController_create']['responses']['201']['content']['application/json'];

// GET /v1/access/platform-roles/{id}
/**
 * Paramètres de chemin de GET /v1/access/platform-roles/{id}.
 *
 * Détail d’une assignation plateforme
 *
 * Retourne l’assignation identifiée par `:id` (active ou révoquée — l’historique est lisible). `PlatformRoleGuard`-only.
 */
export type PlatformRoleAssignmentsControllerFindByIdPathParams = NonNullable<
  O['PlatformRoleAssignmentsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/access/platform-roles/{id}.
 *
 * Détail d’une assignation plateforme
 *
 * Retourne l’assignation identifiée par `:id` (active ou révoquée — l’historique est lisible). `PlatformRoleGuard`-only.
 */
export type PlatformRoleAssignmentsControllerFindByIdResponse =
  O['PlatformRoleAssignmentsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/access/platform-roles
/**
 * Paramètres de requête de GET /v1/access/platform-roles.
 *
 * Liste paginée des assignations plateforme
 *
 * Retourne les assignations de rôle plateforme avec filtres (`userId`, `roleId`, `isActive`, `q`) et pagination keyset (curseur opaque base64url). Tri : `grantedAt DESC, id DESC`. `PlatformRoleGuard`-only — pas de lecture publique.
 */
export type PlatformRoleAssignmentsControllerListQuery = NonNullable<
  O['PlatformRoleAssignmentsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/access/platform-roles.
 *
 * Liste paginée des assignations plateforme
 *
 * Retourne les assignations de rôle plateforme avec filtres (`userId`, `roleId`, `isActive`, `q`) et pagination keyset (curseur opaque base64url). Tri : `grantedAt DESC, id DESC`. `PlatformRoleGuard`-only — pas de lecture publique.
 */
export type PlatformRoleAssignmentsControllerListResponse =
  O['PlatformRoleAssignmentsController_list']['responses']['200']['content']['application/json'];

// DELETE /v1/access/platform-roles/{id}
/**
 * Paramètres de chemin de DELETE /v1/access/platform-roles/{id}.
 *
 * Révoquer une assignation plateforme (admin plateforme)
 *
 * Révoque l’assignation (révocation sémantique — la ligne reste en base pour l’audit, `revoked_at` + `revoked_by` renseignés). Terminale : un second appel → 409 already_revoked. Requiert un rôle plateforme actif.
 */
export type PlatformRoleAssignmentsControllerRevokePathParams = NonNullable<
  O['PlatformRoleAssignmentsController_revoke']['parameters']['path']
>;
/**
 * Corps JSON de la requête de DELETE /v1/access/platform-roles/{id}.
 *
 * Révoquer une assignation plateforme (admin plateforme)
 *
 * Révoque l’assignation (révocation sémantique — la ligne reste en base pour l’audit, `revoked_at` + `revoked_by` renseignés). Terminale : un second appel → 409 already_revoked. Requiert un rôle plateforme actif.
 */
export type PlatformRoleAssignmentsControllerRevokeBody = NonNullable<
  O['PlatformRoleAssignmentsController_revoke']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de DELETE /v1/access/platform-roles/{id}.
 *
 * Révoquer une assignation plateforme (admin plateforme)
 *
 * Révoque l’assignation (révocation sémantique — la ligne reste en base pour l’audit, `revoked_at` + `revoked_by` renseignés). Terminale : un second appel → 409 already_revoked. Requiert un rôle plateforme actif.
 *
 * Assignation révoquée (row avec revokedAt renseigné)
 */
export type PlatformRoleAssignmentsControllerRevokeResponse =
  O['PlatformRoleAssignmentsController_revoke']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformRuleSetsController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/tax/rule-sets
/**
 * En-têtes de requête de POST /v1/platform/tax/rule-sets.
 *
 * Créer un brouillon de règles fiscales
 *
 * Un brouillon identifie un couple code/version et un pays. Son statut initial et son créateur sont imposés côté serveur.
 */
export type PlatformRuleSetsControllerCreateHeader = NonNullable<
  O['PlatformRuleSetsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/tax/rule-sets.
 *
 * Créer un brouillon de règles fiscales
 *
 * Un brouillon identifie un couple code/version et un pays. Son statut initial et son créateur sont imposés côté serveur.
 */
export type PlatformRuleSetsControllerCreateBody = NonNullable<
  O['PlatformRuleSetsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/tax/rule-sets.
 *
 * Créer un brouillon de règles fiscales
 *
 * Un brouillon identifie un couple code/version et un pays. Son statut initial et son créateur sont imposés côté serveur.
 */
export type PlatformRuleSetsControllerCreateResponse =
  O['PlatformRuleSetsController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/tax/rule-sets/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/tax/rule-sets/{id}.
 *
 * Supprimer un brouillon vide
 *
 * La suppression physique est limitée aux brouillons sans règles ni références historiques. Un jeu soumis ou publié est conservé.
 */
export type PlatformRuleSetsControllerDeletePathParams = NonNullable<
  O['PlatformRuleSetsController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/platform/tax/rule-sets/{id}.
 *
 * Supprimer un brouillon vide
 *
 * La suppression physique est limitée aux brouillons sans règles ni références historiques. Un jeu soumis ou publié est conservé.
 */
export type PlatformRuleSetsControllerDeleteHeader = NonNullable<
  O['PlatformRuleSetsController_delete']['parameters']['header']
>;

// GET /v1/platform/tax/rule-sets/{id}
/**
 * Paramètres de chemin de GET /v1/platform/tax/rule-sets/{id}.
 *
 * Consulter une version de règles fiscales
 */
export type PlatformRuleSetsControllerFindByIdPathParams = NonNullable<
  O['PlatformRuleSetsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/rule-sets/{id}.
 *
 * Consulter une version de règles fiscales
 */
export type PlatformRuleSetsControllerFindByIdResponse =
  O['PlatformRuleSetsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/tax/rule-sets
/**
 * Paramètres de requête de GET /v1/platform/tax/rule-sets.
 *
 * Lister les jeux de règles fiscales
 *
 * Recherche paginée de toutes les versions, filtrable par pays, code, statut et caractère de démonstration.
 */
export type PlatformRuleSetsControllerListQuery = NonNullable<
  O['PlatformRuleSetsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/rule-sets.
 *
 * Lister les jeux de règles fiscales
 *
 * Recherche paginée de toutes les versions, filtrable par pays, code, statut et caractère de démonstration.
 */
export type PlatformRuleSetsControllerListResponse =
  O['PlatformRuleSetsController_list']['responses']['200']['content']['application/json'];

// POST /v1/platform/tax/rule-sets/{id}/publish
/**
 * Paramètres de chemin de POST /v1/platform/tax/rule-sets/{id}/publish.
 *
 * Tester et publier une version de règles
 *
 * Exécute chaque scénario persistant via le moteur tax-engine. Toute erreur, échec de test ou modification concurrente empêche la transition `in_validation → validated`. Le créateur ne peut pas valider son propre jeu.
 */
export type PlatformRuleSetsControllerPublishPathParams = NonNullable<
  O['PlatformRuleSetsController_publish']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/platform/tax/rule-sets/{id}/publish.
 *
 * Tester et publier une version de règles
 *
 * Exécute chaque scénario persistant via le moteur tax-engine. Toute erreur, échec de test ou modification concurrente empêche la transition `in_validation → validated`. Le créateur ne peut pas valider son propre jeu.
 */
export type PlatformRuleSetsControllerPublishHeader = NonNullable<
  O['PlatformRuleSetsController_publish']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/tax/rule-sets/{id}/publish.
 *
 * Tester et publier une version de règles
 *
 * Exécute chaque scénario persistant via le moteur tax-engine. Toute erreur, échec de test ou modification concurrente empêche la transition `in_validation → validated`. Le créateur ne peut pas valider son propre jeu.
 */
export type PlatformRuleSetsControllerPublishResponse =
  O['PlatformRuleSetsController_publish']['responses']['200']['content']['application/json'];

// POST /v1/platform/tax/rule-sets/{id}/retire
/**
 * Paramètres de chemin de POST /v1/platform/tax/rule-sets/{id}/retire.
 *
 * Retirer une version publiée
 *
 * Transition terminale `validated → retired`; la version et les règles demeurent consultables par les obligations et calculs historiques.
 */
export type PlatformRuleSetsControllerRetirePathParams = NonNullable<
  O['PlatformRuleSetsController_retire']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/platform/tax/rule-sets/{id}/retire.
 *
 * Retirer une version publiée
 *
 * Transition terminale `validated → retired`; la version et les règles demeurent consultables par les obligations et calculs historiques.
 */
export type PlatformRuleSetsControllerRetireHeader = NonNullable<
  O['PlatformRuleSetsController_retire']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/tax/rule-sets/{id}/retire.
 *
 * Retirer une version publiée
 *
 * Transition terminale `validated → retired`; la version et les règles demeurent consultables par les obligations et calculs historiques.
 */
export type PlatformRuleSetsControllerRetireResponse =
  O['PlatformRuleSetsController_retire']['responses']['200']['content']['application/json'];

// POST /v1/platform/tax/rule-sets/{id}/return-to-draft
/**
 * Paramètres de chemin de POST /v1/platform/tax/rule-sets/{id}/return-to-draft.
 *
 * Renvoyer un jeu en brouillon
 *
 * Transition contrôlée `in_validation → draft`.
 */
export type PlatformRuleSetsControllerReturnToDraftPathParams = NonNullable<
  O['PlatformRuleSetsController_returnToDraft']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/platform/tax/rule-sets/{id}/return-to-draft.
 *
 * Renvoyer un jeu en brouillon
 *
 * Transition contrôlée `in_validation → draft`.
 */
export type PlatformRuleSetsControllerReturnToDraftHeader = NonNullable<
  O['PlatformRuleSetsController_returnToDraft']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/tax/rule-sets/{id}/return-to-draft.
 *
 * Renvoyer un jeu en brouillon
 *
 * Transition contrôlée `in_validation → draft`.
 */
export type PlatformRuleSetsControllerReturnToDraftResponse =
  O['PlatformRuleSetsController_returnToDraft']['responses']['200']['content']['application/json'];

// POST /v1/platform/tax/rule-sets/{id}/submit-for-validation
/**
 * Paramètres de chemin de POST /v1/platform/tax/rule-sets/{id}/submit-for-validation.
 *
 * Soumettre un jeu à validation
 *
 * Transition contrôlée `draft → in_validation`. Les règles et scénarios restent modifiables uniquement après un retour explicite en brouillon.
 */
export type PlatformRuleSetsControllerSubmitForValidationPathParams = NonNullable<
  O['PlatformRuleSetsController_submitForValidation']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/platform/tax/rule-sets/{id}/submit-for-validation.
 *
 * Soumettre un jeu à validation
 *
 * Transition contrôlée `draft → in_validation`. Les règles et scénarios restent modifiables uniquement après un retour explicite en brouillon.
 */
export type PlatformRuleSetsControllerSubmitForValidationHeader = NonNullable<
  O['PlatformRuleSetsController_submitForValidation']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/tax/rule-sets/{id}/submit-for-validation.
 *
 * Soumettre un jeu à validation
 *
 * Transition contrôlée `draft → in_validation`. Les règles et scénarios restent modifiables uniquement après un retour explicite en brouillon.
 */
export type PlatformRuleSetsControllerSubmitForValidationResponse =
  O['PlatformRuleSetsController_submitForValidation']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/tax/rule-sets/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/tax/rule-sets/{id}.
 *
 * Modifier les métadonnées d’un brouillon
 *
 * Le code, la version, le pays, le statut et les identités de contrôle ne sont jamais modifiables par ce PATCH.
 */
export type PlatformRuleSetsControllerUpdatePathParams = NonNullable<
  O['PlatformRuleSetsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/tax/rule-sets/{id}.
 *
 * Modifier les métadonnées d’un brouillon
 *
 * Le code, la version, le pays, le statut et les identités de contrôle ne sont jamais modifiables par ce PATCH.
 */
export type PlatformRuleSetsControllerUpdateHeader = NonNullable<
  O['PlatformRuleSetsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/tax/rule-sets/{id}.
 *
 * Modifier les métadonnées d’un brouillon
 *
 * Le code, la version, le pays, le statut et les identités de contrôle ne sont jamais modifiables par ce PATCH.
 */
export type PlatformRuleSetsControllerUpdateBody = NonNullable<
  O['PlatformRuleSetsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/tax/rule-sets/{id}.
 *
 * Modifier les métadonnées d’un brouillon
 *
 * Le code, la version, le pays, le statut et les identités de contrôle ne sont jamais modifiables par ce PATCH.
 */
export type PlatformRuleSetsControllerUpdateResponse =
  O['PlatformRuleSetsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformRuleTestCasesController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/tax/rule-test-cases
/**
 * En-têtes de requête de POST /v1/platform/tax/rule-test-cases.
 *
 * Ajouter un scénario de test
 *
 * Le nom est unique parmi les scénarios de sa règle. Un jeu doit posséder au moins un scénario par règle avant publication.
 */
export type PlatformRuleTestCasesControllerCreateHeader = NonNullable<
  O['PlatformRuleTestCasesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/tax/rule-test-cases.
 *
 * Ajouter un scénario de test
 *
 * Le nom est unique parmi les scénarios de sa règle. Un jeu doit posséder au moins un scénario par règle avant publication.
 */
export type PlatformRuleTestCasesControllerCreateBody = NonNullable<
  O['PlatformRuleTestCasesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/tax/rule-test-cases.
 *
 * Ajouter un scénario de test
 *
 * Le nom est unique parmi les scénarios de sa règle. Un jeu doit posséder au moins un scénario par règle avant publication.
 */
export type PlatformRuleTestCasesControllerCreateResponse =
  O['PlatformRuleTestCasesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/tax/rule-test-cases/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/tax/rule-test-cases/{id}.
 *
 * Supprimer un scénario de brouillon
 */
export type PlatformRuleTestCasesControllerDeletePathParams = NonNullable<
  O['PlatformRuleTestCasesController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/platform/tax/rule-test-cases/{id}.
 *
 * Supprimer un scénario de brouillon
 */
export type PlatformRuleTestCasesControllerDeleteHeader = NonNullable<
  O['PlatformRuleTestCasesController_delete']['parameters']['header']
>;

// GET /v1/platform/tax/rule-test-cases/{id}
/**
 * Paramètres de chemin de GET /v1/platform/tax/rule-test-cases/{id}.
 *
 * Consulter un scénario de test
 */
export type PlatformRuleTestCasesControllerFindByIdPathParams = NonNullable<
  O['PlatformRuleTestCasesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/rule-test-cases/{id}.
 *
 * Consulter un scénario de test
 */
export type PlatformRuleTestCasesControllerFindByIdResponse =
  O['PlatformRuleTestCasesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/tax/rule-test-cases
/**
 * Paramètres de requête de GET /v1/platform/tax/rule-test-cases.
 *
 * Lister les scénarios des règles fiscales
 *
 * Recherche paginée des cas de test avec filtres facultatifs `ruleId`, `ruleSetId` et `q`.
 */
export type PlatformRuleTestCasesControllerListQuery = NonNullable<
  O['PlatformRuleTestCasesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/rule-test-cases.
 *
 * Lister les scénarios des règles fiscales
 *
 * Recherche paginée des cas de test avec filtres facultatifs `ruleId`, `ruleSetId` et `q`.
 */
export type PlatformRuleTestCasesControllerListResponse =
  O['PlatformRuleTestCasesController_list']['responses']['200']['content']['application/json'];

// POST /v1/platform/tax/rule-test-cases/preview
/**
 * Corps JSON de la requête de POST /v1/platform/tax/rule-test-cases/preview.
 *
 * Prévisualiser les résultats attendus d’un scénario
 *
 * Le corps fournit uniquement une règle et ses entrées. Le serveur relit la formule et la version canoniques puis retourne les montants et métriques calculés par tax-engine. Aucune donnée n’est persistée.
 */
export type PlatformRuleTestCasesControllerPreviewBody = NonNullable<
  O['PlatformRuleTestCasesController_preview']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/tax/rule-test-cases/preview.
 *
 * Prévisualiser les résultats attendus d’un scénario
 *
 * Le corps fournit uniquement une règle et ses entrées. Le serveur relit la formule et la version canoniques puis retourne les montants et métriques calculés par tax-engine. Aucune donnée n’est persistée.
 */
export type PlatformRuleTestCasesControllerPreviewResponse =
  O['PlatformRuleTestCasesController_preview']['responses']['200']['content']['application/json'];

// POST /v1/platform/tax/rule-test-cases/run-all
/**
 * Corps JSON de la requête de POST /v1/platform/tax/rule-test-cases/run-all.
 *
 * Exécuter tous les scénarios d’une règle fiscale
 *
 * Charge la règle, son jeu de règles et tous ses scénarios, puis les évalue ensemble dans tax-engine. Cette opération est en lecture seule et retourne chaque résultat ainsi que le nombre de scénarios réussis.
 */
export type PlatformRuleTestCasesControllerRunAllBody = NonNullable<
  O['PlatformRuleTestCasesController_runAll']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/tax/rule-test-cases/run-all.
 *
 * Exécuter tous les scénarios d’une règle fiscale
 *
 * Charge la règle, son jeu de règles et tous ses scénarios, puis les évalue ensemble dans tax-engine. Cette opération est en lecture seule et retourne chaque résultat ainsi que le nombre de scénarios réussis.
 */
export type PlatformRuleTestCasesControllerRunAllResponse =
  O['PlatformRuleTestCasesController_runAll']['responses']['200']['content']['application/json'];

// POST /v1/platform/tax/rule-test-cases/{id}/run
/**
 * Paramètres de chemin de POST /v1/platform/tax/rule-test-cases/{id}/run.
 *
 * Tester un scénario de règle fiscale
 *
 * Charge le scénario, la formule courante et la version du jeu, puis exécute uniquement ce scénario dans tax-engine. Le test ne modifie ni le scénario ni le statut du jeu. `passed` indique une égalité des montants après arrondi monétaire; le détail du calcul est retourné.
 */
export type PlatformRuleTestCasesControllerRunTestPathParams = NonNullable<
  O['PlatformRuleTestCasesController_runTest']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/tax/rule-test-cases/{id}/run.
 *
 * Tester un scénario de règle fiscale
 *
 * Charge le scénario, la formule courante et la version du jeu, puis exécute uniquement ce scénario dans tax-engine. Le test ne modifie ni le scénario ni le statut du jeu. `passed` indique une égalité des montants après arrondi monétaire; le détail du calcul est retourné.
 */
export type PlatformRuleTestCasesControllerRunTestResponse =
  O['PlatformRuleTestCasesController_runTest']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/tax/rule-test-cases/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/tax/rule-test-cases/{id}.
 *
 * Modifier un scénario de test
 *
 * Le jeu parent doit être en brouillon. Le patch ne peut pas déplacer le scénario vers une autre règle.
 */
export type PlatformRuleTestCasesControllerUpdatePathParams = NonNullable<
  O['PlatformRuleTestCasesController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/tax/rule-test-cases/{id}.
 *
 * Modifier un scénario de test
 *
 * Le jeu parent doit être en brouillon. Le patch ne peut pas déplacer le scénario vers une autre règle.
 */
export type PlatformRuleTestCasesControllerUpdateHeader = NonNullable<
  O['PlatformRuleTestCasesController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/tax/rule-test-cases/{id}.
 *
 * Modifier un scénario de test
 *
 * Le jeu parent doit être en brouillon. Le patch ne peut pas déplacer le scénario vers une autre règle.
 */
export type PlatformRuleTestCasesControllerUpdateBody = NonNullable<
  O['PlatformRuleTestCasesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/tax/rule-test-cases/{id}.
 *
 * Modifier un scénario de test
 *
 * Le jeu parent doit être en brouillon. Le patch ne peut pas déplacer le scénario vers une autre règle.
 */
export type PlatformRuleTestCasesControllerUpdateResponse =
  O['PlatformRuleTestCasesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformTaxCalculatorsController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/tax/calculators/{code}
/**
 * Paramètres de chemin de GET /v1/platform/tax/calculators/{code}.
 *
 * Consulter un calculateur fiscal
 */
export type PlatformTaxCalculatorsControllerFindByCodePathParams = NonNullable<
  O['PlatformTaxCalculatorsController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/calculators/{code}.
 *
 * Consulter un calculateur fiscal
 */
export type PlatformTaxCalculatorsControllerFindByCodeResponse =
  O['PlatformTaxCalculatorsController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/platform/tax/calculators
/**
 * Paramètres de requête de GET /v1/platform/tax/calculators.
 *
 * Lister les calculateurs fiscaux
 *
 * Consulte le registre technique non modifiable avec recherche, filtres et pagination par curseur.
 */
export type PlatformTaxCalculatorsControllerListQuery = NonNullable<
  O['PlatformTaxCalculatorsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/calculators.
 *
 * Lister les calculateurs fiscaux
 *
 * Consulte le registre technique non modifiable avec recherche, filtres et pagination par curseur.
 */
export type PlatformTaxCalculatorsControllerListResponse =
  O['PlatformTaxCalculatorsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformTaxScopeController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/tax-scope
/**
 * Réponse JSON HTTP 200 de GET /v1/me/tax-scope.
 *
 * Lire le périmètre fiscal de la session
 *
 * Retourne le pays fiscal actif de la session et la portée fixe de l’affectation de rôle plateforme.
 */
export type PlatformTaxScopeControllerGetResponse =
  O['PlatformTaxScopeController_get']['responses']['200']['content']['application/json'];

// PATCH /v1/me/tax-scope
/**
 * Corps JSON de la requête de PATCH /v1/me/tax-scope.
 *
 * Changer le périmètre fiscal de la session
 *
 * Les validateurs supranationaux peuvent choisir un pays ou le périmètre global. Une affectation limitée à un pays ne peut pas être élargie.
 */
export type PlatformTaxScopeControllerSetBody = NonNullable<
  O['PlatformTaxScopeController_set']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/me/tax-scope.
 *
 * Changer le périmètre fiscal de la session
 *
 * Les validateurs supranationaux peuvent choisir un pays ou le périmètre global. Une affectation limitée à un pays ne peut pas être élargie.
 */
export type PlatformTaxScopeControllerSetResponse =
  O['PlatformTaxScopeController_set']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PlatformUsersController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/users/{id}/anonymize
/**
 * Paramètres de chemin de POST /v1/platform/users/{id}/anonymize.
 *
 * Anonymisation RGPD (irréversible)
 *
 * Efface toutes les données personnelles et passe le statut à `anonymized`. Opération idempotente si déjà anonymisé.
 */
export type PlatformUsersControllerAnonymizePathParams = NonNullable<
  O['PlatformUsersController_anonymize']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/users/{id}/anonymize.
 *
 * Anonymisation RGPD (irréversible)
 *
 * Efface toutes les données personnelles et passe le statut à `anonymized`. Opération idempotente si déjà anonymisé.
 */
export type PlatformUsersControllerAnonymizeBody = NonNullable<
  O['PlatformUsersController_anonymize']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/users/{id}/anonymize.
 *
 * Anonymisation RGPD (irréversible)
 *
 * Efface toutes les données personnelles et passe le statut à `anonymized`. Opération idempotente si déjà anonymisé.
 */
export type PlatformUsersControllerAnonymizeResponse =
  O['PlatformUsersController_anonymize']['responses']['200']['content']['application/json'];

// POST /v1/platform/users/{id}/status
/**
 * Paramètres de chemin de POST /v1/platform/users/{id}/status.
 *
 * Changement de statut d'un utilisateur
 *
 * Transitions autorisées : pending_verification→active/locked/disabled, active→locked/disabled, locked→active/disabled, disabled→active, anonymized→(aucune). Motif journalisé dans `audit_events`.
 */
export type PlatformUsersControllerChangeStatusPathParams = NonNullable<
  O['PlatformUsersController_changeStatus']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/users/{id}/status.
 *
 * Changement de statut d'un utilisateur
 *
 * Transitions autorisées : pending_verification→active/locked/disabled, active→locked/disabled, locked→active/disabled, disabled→active, anonymized→(aucune). Motif journalisé dans `audit_events`.
 */
export type PlatformUsersControllerChangeStatusBody = NonNullable<
  O['PlatformUsersController_changeStatus']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/platform/users/{id}/status.
 *
 * Changement de statut d'un utilisateur
 *
 * Transitions autorisées : pending_verification→active/locked/disabled, active→locked/disabled, locked→active/disabled, disabled→active, anonymized→(aucune). Motif journalisé dans `audit_events`.
 */
export type PlatformUsersControllerChangeStatusResponse =
  O['PlatformUsersController_changeStatus']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}.
 *
 * Détail d'un utilisateur
 *
 * Retourne la fiche complète d'un utilisateur (sans champ sensible).
 */
export type PlatformUsersControllerGetPathParams = NonNullable<
  O['PlatformUsersController_get']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}.
 *
 * Détail d'un utilisateur
 *
 * Retourne la fiche complète d'un utilisateur (sans champ sensible).
 */
export type PlatformUsersControllerGetResponse =
  O['PlatformUsersController_get']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}/sessions/{sessionId}
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}/sessions/{sessionId}.
 *
 * Détail d'une session utilisateur
 *
 * Retourne une session uniquement si elle appartient à l'utilisateur du chemin.
 */
export type PlatformUsersControllerGetUserSessionPathParams = NonNullable<
  O['PlatformUsersController_getUserSession']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}/sessions/{sessionId}.
 *
 * Détail d'une session utilisateur
 *
 * Retourne une session uniquement si elle appartient à l'utilisateur du chemin.
 */
export type PlatformUsersControllerGetUserSessionResponse =
  O['PlatformUsersController_getUserSession']['responses']['200']['content']['application/json'];

// GET /v1/platform/users
/**
 * Paramètres de requête de GET /v1/platform/users.
 *
 * Liste paginée des utilisateurs
 *
 * Retourne les utilisateurs de la plateforme avec filtres et pagination par curseur. Les utilisateurs ne sont pas scopés par organisation : `users` est une table plateforme.
 */
export type PlatformUsersControllerListQuery = NonNullable<
  O['PlatformUsersController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users.
 *
 * Liste paginée des utilisateurs
 *
 * Retourne les utilisateurs de la plateforme avec filtres et pagination par curseur. Les utilisateurs ne sont pas scopés par organisation : `users` est une table plateforme.
 *
 * Liste paginée
 */
export type PlatformUsersControllerListResponse =
  O['PlatformUsersController_list']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}/consents
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}/consents.
 *
 * Consentements d'un utilisateur
 *
 * Retourne l'état et l'historique append-only des consentements du compte indiqué.
 */
export type PlatformUsersControllerListUserConsentsPathParams = NonNullable<
  O['PlatformUsersController_listUserConsents']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}/consents.
 *
 * Consentements d'un utilisateur
 *
 * Retourne l'état et l'historique append-only des consentements du compte indiqué.
 */
export type PlatformUsersControllerListUserConsentsResponse =
  O['PlatformUsersController_listUserConsents']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}/devices
/**
 * Paramètres de requête de GET /v1/platform/users/{id}/devices.
 *
 * Liste des appareils d'un utilisateur
 *
 * Lecture administrative en lecture seule des appareils du compte indiqué. La réponse inclut le User-Agent de la session associée la plus récente à titre indicatif. `pushTokenReference` n’est jamais exposé (masqué par `pushEnabled`). Les appareils révoqués ne sont retournés que si `includeRevoked=true`.
 */
export type PlatformUsersControllerListUserDevicesQuery = NonNullable<
  O['PlatformUsersController_listUserDevices']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}/devices.
 *
 * Liste des appareils d'un utilisateur
 *
 * Lecture administrative en lecture seule des appareils du compte indiqué. La réponse inclut le User-Agent de la session associée la plus récente à titre indicatif. `pushTokenReference` n’est jamais exposé (masqué par `pushEnabled`). Les appareils révoqués ne sont retournés que si `includeRevoked=true`.
 */
export type PlatformUsersControllerListUserDevicesPathParams = NonNullable<
  O['PlatformUsersController_listUserDevices']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}/devices.
 *
 * Liste des appareils d'un utilisateur
 *
 * Lecture administrative en lecture seule des appareils du compte indiqué. La réponse inclut le User-Agent de la session associée la plus récente à titre indicatif. `pushTokenReference` n’est jamais exposé (masqué par `pushEnabled`). Les appareils révoqués ne sont retournés que si `includeRevoked=true`.
 */
export type PlatformUsersControllerListUserDevicesResponse =
  O['PlatformUsersController_listUserDevices']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}/mfa-factors
/**
 * Paramètres de requête de GET /v1/platform/users/{id}/mfa-factors.
 *
 * Liste des facteurs MFA d'un utilisateur
 *
 * Lecture administrative en lecture seule des facteurs d'authentification renforcée du compte. Aucun secret n'est retourné. Les facteurs révoqués ne sont exposés que si `includeRevoked=true`.
 */
export type PlatformUsersControllerListUserMfaFactorsQuery = NonNullable<
  O['PlatformUsersController_listUserMfaFactors']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}/mfa-factors.
 *
 * Liste des facteurs MFA d'un utilisateur
 *
 * Lecture administrative en lecture seule des facteurs d'authentification renforcée du compte. Aucun secret n'est retourné. Les facteurs révoqués ne sont exposés que si `includeRevoked=true`.
 */
export type PlatformUsersControllerListUserMfaFactorsPathParams = NonNullable<
  O['PlatformUsersController_listUserMfaFactors']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}/mfa-factors.
 *
 * Liste des facteurs MFA d'un utilisateur
 *
 * Lecture administrative en lecture seule des facteurs d'authentification renforcée du compte. Aucun secret n'est retourné. Les facteurs révoqués ne sont exposés que si `includeRevoked=true`.
 */
export type PlatformUsersControllerListUserMfaFactorsResponse =
  O['PlatformUsersController_listUserMfaFactors']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}/oauth-identities
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}/oauth-identities.
 *
 * Liste des identités OAuth d'un utilisateur
 *
 * Lecture administrative en lecture seule des providers OAuth liés au compte. Aucun token n'est exposé. L'admin ne peut pas lier ou délier un provider (opération self-service exclusive).
 */
export type PlatformUsersControllerListUserOAuthIdentitiesPathParams = NonNullable<
  O['PlatformUsersController_listUserOAuthIdentities']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}/oauth-identities.
 *
 * Liste des identités OAuth d'un utilisateur
 *
 * Lecture administrative en lecture seule des providers OAuth liés au compte. Aucun token n'est exposé. L'admin ne peut pas lier ou délier un provider (opération self-service exclusive).
 */
export type PlatformUsersControllerListUserOAuthIdentitiesResponse =
  O['PlatformUsersController_listUserOAuthIdentities']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}/permissions
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}/permissions.
 *
 * Permissions effectives d'un utilisateur
 *
 * Retourne les attributions de rôles plateforme et organisation actuellement effectives, les métadonnées de leur attribution et les descriptions des permissions accordées.
 */
export type PlatformUsersControllerListUserPermissionsPathParams = NonNullable<
  O['PlatformUsersController_listUserPermissions']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}/permissions.
 *
 * Permissions effectives d'un utilisateur
 *
 * Retourne les attributions de rôles plateforme et organisation actuellement effectives, les métadonnées de leur attribution et les descriptions des permissions accordées.
 */
export type PlatformUsersControllerListUserPermissionsResponse =
  O['PlatformUsersController_listUserPermissions']['responses']['200']['content']['application/json'];

// GET /v1/platform/users/{id}/sessions
/**
 * Paramètres de requête de GET /v1/platform/users/{id}/sessions.
 *
 * Liste des sessions d'un utilisateur
 *
 * Lecture administrative en lecture seule des sessions du compte indiqué. Les sessions actives sont retournées par défaut.
 */
export type PlatformUsersControllerListUserSessionsQuery = NonNullable<
  O['PlatformUsersController_listUserSessions']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/platform/users/{id}/sessions.
 *
 * Liste des sessions d'un utilisateur
 *
 * Lecture administrative en lecture seule des sessions du compte indiqué. Les sessions actives sont retournées par défaut.
 */
export type PlatformUsersControllerListUserSessionsPathParams = NonNullable<
  O['PlatformUsersController_listUserSessions']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/users/{id}/sessions.
 *
 * Liste des sessions d'un utilisateur
 *
 * Lecture administrative en lecture seule des sessions du compte indiqué. Les sessions actives sont retournées par défaut.
 */
export type PlatformUsersControllerListUserSessionsResponse =
  O['PlatformUsersController_listUserSessions']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/users/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/users/{id}.
 *
 * Mise à jour d'un utilisateur
 *
 * Met à jour `fullName`, `email`, `phoneE164` ou `locale`. Modifier l'email ou le téléphone efface leur vérification.
 */
export type PlatformUsersControllerUpdatePathParams = NonNullable<
  O['PlatformUsersController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/users/{id}.
 *
 * Mise à jour d'un utilisateur
 *
 * Met à jour `fullName`, `email`, `phoneE164` ou `locale`. Modifier l'email ou le téléphone efface leur vérification.
 */
export type PlatformUsersControllerUpdateBody = NonNullable<
  O['PlatformUsersController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/users/{id}.
 *
 * Mise à jour d'un utilisateur
 *
 * Met à jour `fullName`, `email`, `phoneE164` ou `locale`. Modifier l'email ou le téléphone efface leur vérification.
 */
export type PlatformUsersControllerUpdateResponse =
  O['PlatformUsersController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ProductTypesController
// ─────────────────────────────────────────────────────────────
// POST /v1/marketplace/product-types
/**
 * Corps JSON de la requête de POST /v1/marketplace/product-types.
 *
 * Créer un type de produit global
 *
 * Crée un type dans le référentiel partagé. Réservé aux administrateurs plateforme avec la permission `platform.manage_marketplace`.
 */
export type ProductTypesControllerCreateBody = NonNullable<
  O['ProductTypesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/marketplace/product-types.
 *
 * Créer un type de produit global
 *
 * Crée un type dans le référentiel partagé. Réservé aux administrateurs plateforme avec la permission `platform.manage_marketplace`.
 */
export type ProductTypesControllerCreateResponse =
  O['ProductTypesController_create']['responses']['201']['content']['application/json'];

// GET /v1/marketplace/product-types/{code}
/**
 * Paramètres de chemin de GET /v1/marketplace/product-types/{code}.
 *
 * Détail d’un type de produit (par code)
 *
 * Retourne le type identifié par `:code`. Inclut les types désactivés (articles historiques). Le code est une string snake_case, PAS un UUID. Aucune authentification requise.
 */
export type ProductTypesControllerFindByCodePathParams = NonNullable<
  O['ProductTypesController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/product-types/{code}.
 *
 * Détail d’un type de produit (par code)
 *
 * Retourne le type identifié par `:code`. Inclut les types désactivés (articles historiques). Le code est une string snake_case, PAS un UUID. Aucune authentification requise.
 *
 * Type de produit retourné
 */
export type ProductTypesControllerFindByCodeResponse =
  O['ProductTypesController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/product-types
/**
 * Paramètres de requête de GET /v1/marketplace/product-types.
 *
 * Lister les types de produits (référentiel global)
 *
 * Retourne les types de produits disponibles du référentiel global. Pagination simple `limit` + `offset`. Tri déterministe `(sort_order ASC, code ASC)`. `isActive` absent → actifs seulement (default applicatif). Aucune authentification requise.
 */
export type ProductTypesControllerListQuery = NonNullable<
  O['ProductTypesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/product-types.
 *
 * Lister les types de produits (référentiel global)
 *
 * Retourne les types de produits disponibles du référentiel global. Pagination simple `limit` + `offset`. Tri déterministe `(sort_order ASC, code ASC)`. `isActive` absent → actifs seulement (default applicatif). Aucune authentification requise.
 *
 * Liste paginée des types de produits
 */
export type ProductTypesControllerListResponse =
  O['ProductTypesController_list']['responses']['200']['content']['application/json'];

// DELETE /v1/marketplace/product-types/{code}
/**
 * Paramètres de chemin de DELETE /v1/marketplace/product-types/{code}.
 *
 * Désactiver un type de produit global
 *
 * Désactivation logique pour préserver les références existantes. Un PATCH avec `isActive: true` réactive le type.
 */
export type ProductTypesControllerSoftDisablePathParams = NonNullable<
  O['ProductTypesController_softDisable']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/marketplace/product-types/{code}.
 *
 * Désactiver un type de produit global
 *
 * Désactivation logique pour préserver les références existantes. Un PATCH avec `isActive: true` réactive le type.
 */
export type ProductTypesControllerSoftDisableResponse =
  O['ProductTypesController_softDisable']['responses']['200']['content']['application/json'];

// PATCH /v1/marketplace/product-types/{code}
/**
 * Paramètres de chemin de PATCH /v1/marketplace/product-types/{code}.
 *
 * Modifier un type de produit global
 *
 * Met à jour les champs fournis. Le code est immuable; un changement de scope retire les associations d’attributs de l’ancien scope.
 */
export type ProductTypesControllerUpdatePathParams = NonNullable<
  O['ProductTypesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/marketplace/product-types/{code}.
 *
 * Modifier un type de produit global
 *
 * Met à jour les champs fournis. Le code est immuable; un changement de scope retire les associations d’attributs de l’ancien scope.
 */
export type ProductTypesControllerUpdateBody = NonNullable<
  O['ProductTypesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/marketplace/product-types/{code}.
 *
 * Modifier un type de produit global
 *
 * Met à jour les champs fournis. Le code est immuable; un changement de scope retire les associations d’attributs de l’ancien scope.
 */
export type ProductTypesControllerUpdateResponse =
  O['ProductTypesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// ProvidersController
// ─────────────────────────────────────────────────────────────
// POST /v1/integrations/providers
/**
 * En-têtes de requête de POST /v1/integrations/providers.
 *
 * Créer un fournisseur d’intégration
 *
 * Ajoute une entrée globale au catalogue. Une disponibilité API connue doit être appuyée par au moins une URL de preuve HTTPS.
 */
export type ProvidersControllerCreateHeader = NonNullable<
  O['ProvidersController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/providers.
 *
 * Créer un fournisseur d’intégration
 *
 * Ajoute une entrée globale au catalogue. Une disponibilité API connue doit être appuyée par au moins une URL de preuve HTTPS.
 *
 * Champs du fournisseur à créer.
 */
export type ProvidersControllerCreateBody = NonNullable<
  O['ProvidersController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/providers.
 *
 * Créer un fournisseur d’intégration
 *
 * Ajoute une entrée globale au catalogue. Une disponibilité API connue doit être appuyée par au moins une URL de preuve HTTPS.
 *
 * Fournisseur créé.
 */
export type ProvidersControllerCreateResponse =
  O['ProvidersController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/integrations/providers/{providerId}
/**
 * Paramètres de chemin de DELETE /v1/integrations/providers/{providerId}.
 *
 * Supprimer un fournisseur inutilisé
 *
 * Supprime uniquement la ligne fournisseur. Les clés étrangères empêchent la suppression si une connexion, un plan ou une autre ressource la référence; les enfants ne sont jamais supprimés en cascade.
 */
export type ProvidersControllerDeletePathParams = NonNullable<
  O['ProvidersController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/providers/{providerId}.
 *
 * Supprimer un fournisseur inutilisé
 *
 * Supprime uniquement la ligne fournisseur. Les clés étrangères empêchent la suppression si une connexion, un plan ou une autre ressource la référence; les enfants ne sont jamais supprimés en cascade.
 */
export type ProvidersControllerDeleteHeader = NonNullable<
  O['ProvidersController_delete']['parameters']['header']
>;

// GET /v1/integrations/providers/{providerId}
/**
 * Paramètres de chemin de GET /v1/integrations/providers/{providerId}.
 *
 * Consulter un fournisseur d’intégration
 *
 * Retourne les métadonnées du fournisseur, son état de preuve API et les informations de catalogue. Aucun secret de connexion n’est exposé.
 */
export type ProvidersControllerFindByIdPathParams = NonNullable<
  O['ProvidersController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers/{providerId}.
 *
 * Consulter un fournisseur d’intégration
 *
 * Retourne les métadonnées du fournisseur, son état de preuve API et les informations de catalogue. Aucun secret de connexion n’est exposé.
 *
 * Fiche du fournisseur.
 */
export type ProvidersControllerFindByIdResponse =
  O['ProvidersController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/providers
/**
 * Paramètres de requête de GET /v1/integrations/providers.
 *
 * Lister les fournisseurs d’intégration
 *
 * Recherche le catalogue plateforme par code ou nom, avec filtres et pagination keyset. Les résultats incluent les fournisseurs publics et privés visibles par l’administration.
 */
export type ProvidersControllerListQuery = NonNullable<
  O['ProvidersController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/providers.
 *
 * Lister les fournisseurs d’intégration
 *
 * Recherche le catalogue plateforme par code ou nom, avec filtres et pagination keyset. Les résultats incluent les fournisseurs publics et privés visibles par l’administration.
 *
 * Page du catalogue fournisseur.
 */
export type ProvidersControllerListResponse =
  O['ProvidersController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/integrations/providers/{providerId}
/**
 * Paramètres de chemin de PATCH /v1/integrations/providers/{providerId}.
 *
 * Modifier un fournisseur d’intégration
 *
 * Applique un patch partiel non vide. Les champs nullables peuvent être effacés en transmettant explicitement null.
 */
export type ProvidersControllerUpdatePathParams = NonNullable<
  O['ProvidersController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/integrations/providers/{providerId}.
 *
 * Modifier un fournisseur d’intégration
 *
 * Applique un patch partiel non vide. Les champs nullables peuvent être effacés en transmettant explicitement null.
 */
export type ProvidersControllerUpdateHeader = NonNullable<
  O['ProvidersController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/integrations/providers/{providerId}.
 *
 * Modifier un fournisseur d’intégration
 *
 * Applique un patch partiel non vide. Les champs nullables peuvent être effacés en transmettant explicitement null.
 *
 * Champs fournisseur à remplacer.
 */
export type ProvidersControllerUpdateBody = NonNullable<
  O['ProvidersController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/integrations/providers/{providerId}.
 *
 * Modifier un fournisseur d’intégration
 *
 * Applique un patch partiel non vide. Les champs nullables peuvent être effacés en transmettant explicitement null.
 *
 * Fournisseur mis à jour.
 */
export type ProvidersControllerUpdateResponse =
  O['ProvidersController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// PublicAppMarketplaceController
// ─────────────────────────────────────────────────────────────
// GET /v1/app-platform/marketplace/apps
/**
 * Paramètres de requête de GET /v1/app-platform/marketplace/apps.
 *
 * Lister les applications SaaS partenaires approuvées et publiées
 */
export type PublicAppMarketplaceControllerListQuery = NonNullable<
  O['PublicAppMarketplaceController_list']['parameters']['query']
>;

// ─────────────────────────────────────────────────────────────
// ReferenceAssetsController
// ─────────────────────────────────────────────────────────────
// DELETE /v1/reference/assets/{resource}/{assetId}
/**
 * Paramètres de chemin de DELETE /v1/reference/assets/{resource}/{assetId}.
 *
 * Supprimer un logo de référentiel temporaire
 */
export type ReferenceAssetsControllerDeletePathParams = NonNullable<
  O['ReferenceAssetsController_delete']['parameters']['path']
>;

// POST /v1/reference/assets/{resource}
/**
 * Paramètres de chemin de POST /v1/reference/assets/{resource}.
 *
 * Téléverser un logo de référentiel
 *
 * Stocke une image PNG, JPEG ou WebP dans le bucket public dédié au type de ressource. L’URL stable retournée peut être enregistrée dans le champ imageUrl ou logoUrl de l’entité.
 */
export type ReferenceAssetsControllerUploadPathParams = NonNullable<
  O['ReferenceAssetsController_upload']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 201 de POST /v1/reference/assets/{resource}.
 *
 * Téléverser un logo de référentiel
 *
 * Stocke une image PNG, JPEG ou WebP dans le bucket public dédié au type de ressource. L’URL stable retournée peut être enregistrée dans le champ imageUrl ou logoUrl de l’entité.
 */
export type ReferenceAssetsControllerUploadResponse =
  O['ReferenceAssetsController_upload']['responses']['201']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// RegimeAssignmentsController
// ─────────────────────────────────────────────────────────────
// POST /v1/tax/regime-assignments
/**
 * En-têtes de requête de POST /v1/tax/regime-assignments.
 *
 * Déclarer un régime fiscal pour une période
 *
 * Enregistre une déclaration utilisateur. La période suit la sémantique `[from, to)`; une date de fin nulle signifie sans borne supérieure. Les périodes ne peuvent se chevaucher pour une même organisation. La source est imposée à `declared_by_user`; les déclarations de confirmation officielle ou de détermination par règle ne sont pas créables par ce endpoint.
 */
export type RegimeAssignmentsControllerCreateHeader = NonNullable<
  O['RegimeAssignmentsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/tax/regime-assignments.
 *
 * Déclarer un régime fiscal pour une période
 *
 * Enregistre une déclaration utilisateur. La période suit la sémantique `[from, to)`; une date de fin nulle signifie sans borne supérieure. Les périodes ne peuvent se chevaucher pour une même organisation. La source est imposée à `declared_by_user`; les déclarations de confirmation officielle ou de détermination par règle ne sont pas créables par ce endpoint.
 */
export type RegimeAssignmentsControllerCreateBody = NonNullable<
  O['RegimeAssignmentsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/tax/regime-assignments.
 *
 * Déclarer un régime fiscal pour une période
 *
 * Enregistre une déclaration utilisateur. La période suit la sémantique `[from, to)`; une date de fin nulle signifie sans borne supérieure. Les périodes ne peuvent se chevaucher pour une même organisation. La source est imposée à `declared_by_user`; les déclarations de confirmation officielle ou de détermination par règle ne sont pas créables par ce endpoint.
 *
 * Déclaration enregistrée.
 */
export type RegimeAssignmentsControllerCreateResponse =
  O['RegimeAssignmentsController_create']['responses']['201']['content']['application/json'];

// GET /v1/tax/regime-assignments/{id}
/**
 * Paramètres de chemin de GET /v1/tax/regime-assignments/{id}.
 *
 * Consulter une affectation de régime
 *
 * Retourne une affectation de l’organisation, y compris les bornes de validité, sa source de déclaration et le résumé du régime.
 */
export type RegimeAssignmentsControllerFindByIdPathParams = NonNullable<
  O['RegimeAssignmentsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/regime-assignments/{id}.
 *
 * Consulter une affectation de régime
 *
 * Retourne une affectation de l’organisation, y compris les bornes de validité, sa source de déclaration et le résumé du régime.
 */
export type RegimeAssignmentsControllerFindByIdResponse =
  O['RegimeAssignmentsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/tax/regime-assignments
/**
 * Paramètres de requête de GET /v1/tax/regime-assignments.
 *
 * Lister l’historique des régimes de l’organisation
 *
 * Retourne les affectations historiques du tenant, triées par date de création décroissante. `effectiveOn` filtre sur la période de validité `[from, to)`; `q` recherche le code et le libellé du régime.
 */
export type RegimeAssignmentsControllerListQuery = NonNullable<
  O['RegimeAssignmentsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/regime-assignments.
 *
 * Lister l’historique des régimes de l’organisation
 *
 * Retourne les affectations historiques du tenant, triées par date de création décroissante. `effectiveOn` filtre sur la période de validité `[from, to)`; `q` recherche le code et le libellé du régime.
 */
export type RegimeAssignmentsControllerListResponse =
  O['RegimeAssignmentsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// RegimesController
// ─────────────────────────────────────────────────────────────
// GET /v1/tax/regimes/{id}
/**
 * Paramètres de chemin de GET /v1/tax/regimes/{id}.
 *
 * Consulter un régime fiscal applicable
 *
 * Retourne les métadonnées du régime uniquement s’il est actif et global ou associé au pays de cette organisation. Une entrée non applicable est traitée comme introuvable.
 */
export type RegimesControllerFindByIdPathParams = NonNullable<
  O['RegimesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/regimes/{id}.
 *
 * Consulter un régime fiscal applicable
 *
 * Retourne les métadonnées du régime uniquement s’il est actif et global ou associé au pays de cette organisation. Une entrée non applicable est traitée comme introuvable.
 */
export type RegimesControllerFindByIdResponse =
  O['RegimesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/tax/regimes
/**
 * Paramètres de requête de GET /v1/tax/regimes.
 *
 * Lister les régimes fiscaux applicables à l’organisation
 *
 * Retourne les régimes actifs globaux ou associés au pays enregistré de l’organisation. Le client ne choisit pas le pays; une recherche textuelle et la pagination keyset sont disponibles.
 */
export type RegimesControllerListQuery = NonNullable<
  O['RegimesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/regimes.
 *
 * Lister les régimes fiscaux applicables à l’organisation
 *
 * Retourne les régimes actifs globaux ou associés au pays enregistré de l’organisation. Le client ne choisit pas le pays; une recherche textuelle et la pagination keyset sont disponibles.
 *
 * Page des régimes applicables à l’organisation.
 */
export type RegimesControllerListResponse =
  O['RegimesController_list']['responses']['200']['content']['application/json'];

// GET /v1/tax/regimes/options
/**
 * Paramètres de requête de GET /v1/tax/regimes/options.
 *
 * Lister les régimes compatibles avec une administration
 *
 * Route authentifiée sans tenant requis, conçue pour la création d’organisation. Retourne les régimes actifs globaux ou du pays demandé, filtrés par type d’administration.
 */
export type RegimesControllerListOptionsQuery = NonNullable<
  O['RegimesController_listOptions']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/regimes/options.
 *
 * Lister les régimes compatibles avec une administration
 *
 * Route authentifiée sans tenant requis, conçue pour la création d’organisation. Retourne les régimes actifs globaux ou du pays demandé, filtrés par type d’administration.
 */
export type RegimesControllerListOptionsResponse =
  O['RegimesController_listOptions']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// RolesController
// ─────────────────────────────────────────────────────────────
// POST /v1/access/roles
/**
 * Corps JSON de la requête de POST /v1/access/roles.
 *
 * Créer un rôle système (admin plateforme)
 *
 * Crée un modèle système global (`isSystem=true`, `organizationId=null`) de portée plateforme uniquement. Les rôles organisationnels sont créés exclusivement dans leur périmètre. Requiert `platform.manage_users` et un rôle plateforme actif.
 */
export type RolesControllerCreateBody = NonNullable<
  O['RolesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/access/roles.
 *
 * Créer un rôle système (admin plateforme)
 *
 * Crée un modèle système global (`isSystem=true`, `organizationId=null`) de portée plateforme uniquement. Les rôles organisationnels sont créés exclusivement dans leur périmètre. Requiert `platform.manage_users` et un rôle plateforme actif.
 */
export type RolesControllerCreateResponse =
  O['RolesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/access/roles/{id}
/**
 * Paramètres de chemin de DELETE /v1/access/roles/{id}.
 *
 * Refuser la suppression d’un rôle hors organisation
 *
 * Les rôles système sont immuables et ne peuvent pas être supprimés. Les rôles personnalisés sont supprimés dans organizations/:organizationId/roles/:roleId; aucune suppression forcée n’est disponible.
 */
export type RolesControllerDeletePathParams = NonNullable<
  O['RolesController_delete']['parameters']['path']
>;

// GET /v1/access/roles/{id}
/**
 * Paramètres de chemin de GET /v1/access/roles/{id}.
 *
 * Détail d’un rôle
 *
 * Retourne un rôle système global par son UUID.
 */
export type RolesControllerFindByIdPathParams = NonNullable<
  O['RolesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/access/roles/{id}.
 *
 * Détail d’un rôle
 *
 * Retourne un rôle système global par son UUID.
 */
export type RolesControllerFindByIdResponse =
  O['RolesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/access/roles
/**
 * Paramètres de requête de GET /v1/access/roles.
 *
 * Liste paginée des rôles système
 *
 * Retourne uniquement les rôles système globaux avec filtres (`scopeKind`, `q`) et pagination keyset. Tri : `createdAt DESC, id DESC`.
 */
export type RolesControllerListQuery = NonNullable<
  O['RolesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/access/roles.
 *
 * Liste paginée des rôles système
 *
 * Retourne uniquement les rôles système globaux avec filtres (`scopeKind`, `q`) et pagination keyset. Tri : `createdAt DESC, id DESC`.
 */
export type RolesControllerListResponse =
  O['RolesController_list']['responses']['200']['content']['application/json'];

// GET /v1/access/roles/{roleId}/permissions
/**
 * Paramètres de chemin de GET /v1/access/roles/{roleId}/permissions.
 *
 * Permissions d’un rôle
 *
 * Retourne la liste des codes de permission assignés au rôle identifié par `:roleId`, triés alphabétiquement. Renvoie un tableau vide si le rôle existe sans permission. Les modifications de rôles système utilisent PUT /v1/access/roles/:id/permissions; les rôles personnalisés sont gérés sous /v1/organizations/:organizationId/roles.
 */
export type RolesControllerListByRolePathParams = NonNullable<
  O['RolesController_listByRole']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/access/roles/{roleId}/permissions.
 *
 * Permissions d’un rôle
 *
 * Retourne la liste des codes de permission assignés au rôle identifié par `:roleId`, triés alphabétiquement. Renvoie un tableau vide si le rôle existe sans permission. Les modifications de rôles système utilisent PUT /v1/access/roles/:id/permissions; les rôles personnalisés sont gérés sous /v1/organizations/:organizationId/roles.
 *
 * Codes de permission du rôle (triés alphabétiquement)
 */
export type RolesControllerListByRoleResponse =
  O['RolesController_listByRole']['responses']['200']['content']['application/json'];

// GET /v1/access/roles/system
/**
 * Réponse JSON HTTP 200 de GET /v1/access/roles/system.
 *
 * Rôles système (modèles GUC)
 *
 * Retourne les 9 rôles système seedés (org_owner, org_admin, accountant, preparer, approver, viewer, platform_admin, rules_validator, support_agent) triés par `code ASC`. Pas de pagination.
 */
export type RolesControllerListSystemResponse =
  O['RolesController_listSystem']['responses']['200']['content']['application/json'];

// PUT /v1/access/roles/{id}/permissions
/**
 * Paramètres de chemin de PUT /v1/access/roles/{id}/permissions.
 *
 * Remplacer les permissions d’un rôle système (admin plateforme)
 *
 * Remplace ATOMIQUEMENT la liste complète des permissions du rôle (DELETE + INSERT transactionnel). Cette route ne gère que les rôles système; les rôles personnalisés passent par /v1/organizations/:organizationId/roles/:roleId/permissions. Les permissions doivent avoir le même scope que le rôle. Tableau vide = dépouiller le rôle. Requiert un rôle plateforme actif et `platform.manage_users`.
 */
export type RolesControllerSetPermissionsPathParams = NonNullable<
  O['RolesController_setPermissions']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PUT /v1/access/roles/{id}/permissions.
 *
 * Remplacer les permissions d’un rôle système (admin plateforme)
 *
 * Remplace ATOMIQUEMENT la liste complète des permissions du rôle (DELETE + INSERT transactionnel). Cette route ne gère que les rôles système; les rôles personnalisés passent par /v1/organizations/:organizationId/roles/:roleId/permissions. Les permissions doivent avoir le même scope que le rôle. Tableau vide = dépouiller le rôle. Requiert un rôle plateforme actif et `platform.manage_users`.
 */
export type RolesControllerSetPermissionsBody = NonNullable<
  O['RolesController_setPermissions']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PUT /v1/access/roles/{id}/permissions.
 *
 * Remplacer les permissions d’un rôle système (admin plateforme)
 *
 * Remplace ATOMIQUEMENT la liste complète des permissions du rôle (DELETE + INSERT transactionnel). Cette route ne gère que les rôles système; les rôles personnalisés passent par /v1/organizations/:organizationId/roles/:roleId/permissions. Les permissions doivent avoir le même scope que le rôle. Tableau vide = dépouiller le rôle. Requiert un rôle plateforme actif et `platform.manage_users`.
 */
export type RolesControllerSetPermissionsResponse =
  O['RolesController_setPermissions']['responses']['200']['content']['application/json'];

// PATCH /v1/access/roles/{id}
/**
 * Paramètres de chemin de PATCH /v1/access/roles/{id}.
 *
 * Mettre à jour le libellé d’un rôle (admin plateforme)
 *
 * Met à jour le libellé d’un rôle système uniquement. Les rôles personnalisés sont gérés dans organizations/:organizationId/roles. Le code, la portée, l’organisation et le statut système restent inchangés.
 */
export type RolesControllerUpdatePathParams = NonNullable<
  O['RolesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/access/roles/{id}.
 *
 * Mettre à jour le libellé d’un rôle (admin plateforme)
 *
 * Met à jour le libellé d’un rôle système uniquement. Les rôles personnalisés sont gérés dans organizations/:organizationId/roles. Le code, la portée, l’organisation et le statut système restent inchangés.
 */
export type RolesControllerUpdateBody = NonNullable<
  O['RolesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/access/roles/{id}.
 *
 * Mettre à jour le libellé d’un rôle (admin plateforme)
 *
 * Met à jour le libellé d’un rôle système uniquement. Les rôles personnalisés sont gérés dans organizations/:organizationId/roles. Le code, la portée, l’organisation et le statut système restent inchangés.
 */
export type RolesControllerUpdateResponse =
  O['RolesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// RulesController
// ─────────────────────────────────────────────────────────────
// POST /v1/platform/tax/rules
/**
 * En-têtes de requête de POST /v1/platform/tax/rules.
 *
 * Créer une règle fiscale
 *
 * Ajoute une règle à un jeu encore en brouillon. Une seule règle par type d’obligation et par version est autorisée.
 */
export type RulesControllerCreateHeader = NonNullable<
  O['RulesController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/platform/tax/rules.
 *
 * Créer une règle fiscale
 *
 * Ajoute une règle à un jeu encore en brouillon. Une seule règle par type d’obligation et par version est autorisée.
 */
export type RulesControllerCreateBody = NonNullable<
  O['RulesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/platform/tax/rules.
 *
 * Créer une règle fiscale
 *
 * Ajoute une règle à un jeu encore en brouillon. Une seule règle par type d’obligation et par version est autorisée.
 */
export type RulesControllerCreateResponse =
  O['RulesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/platform/tax/rules/{id}
/**
 * Paramètres de chemin de DELETE /v1/platform/tax/rules/{id}.
 *
 * Supprimer une règle de brouillon
 *
 * La suppression est refusée pour un jeu soumis ou une règle déjà référencée par des obligations ou calculs historiques.
 */
export type RulesControllerDeletePathParams = NonNullable<
  O['RulesController_delete']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/platform/tax/rules/{id}.
 *
 * Supprimer une règle de brouillon
 *
 * La suppression est refusée pour un jeu soumis ou une règle déjà référencée par des obligations ou calculs historiques.
 */
export type RulesControllerDeleteHeader = NonNullable<
  O['RulesController_delete']['parameters']['header']
>;

// GET /v1/platform/tax/rules/{id}
/**
 * Paramètres de chemin de GET /v1/platform/tax/rules/{id}.
 *
 * Consulter une règle fiscale
 */
export type RulesControllerFindByIdPathParams = NonNullable<
  O['RulesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/rules/{id}.
 *
 * Consulter une règle fiscale
 */
export type RulesControllerFindByIdResponse =
  O['RulesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/platform/tax/rules
/**
 * Paramètres de requête de GET /v1/platform/tax/rules.
 *
 * Lister les règles fiscales
 *
 * Recherche paginée des règles de toutes les versions. Les filtres `countryCode`, `ruleSetId`, `obligationTypeId`, `calculatorCode`, `ruleSetStatus` et `q` sont facultatifs.
 */
export type RulesControllerListQuery = NonNullable<
  O['RulesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/platform/tax/rules.
 *
 * Lister les règles fiscales
 *
 * Recherche paginée des règles de toutes les versions. Les filtres `countryCode`, `ruleSetId`, `obligationTypeId`, `calculatorCode`, `ruleSetStatus` et `q` sont facultatifs.
 */
export type RulesControllerListResponse =
  O['RulesController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/platform/tax/rules/{id}
/**
 * Paramètres de chemin de PATCH /v1/platform/tax/rules/{id}.
 *
 * Modifier une règle en brouillon
 *
 * Les identifiants de règle, de jeu et de type d’obligation sont immuables. Toute modification est refusée dès que le jeu est soumis.
 */
export type RulesControllerUpdatePathParams = NonNullable<
  O['RulesController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/platform/tax/rules/{id}.
 *
 * Modifier une règle en brouillon
 *
 * Les identifiants de règle, de jeu et de type d’obligation sont immuables. Toute modification est refusée dès que le jeu est soumis.
 */
export type RulesControllerUpdateHeader = NonNullable<
  O['RulesController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/platform/tax/rules/{id}.
 *
 * Modifier une règle en brouillon
 *
 * Les identifiants de règle, de jeu et de type d’obligation sont immuables. Toute modification est refusée dès que le jeu est soumis.
 */
export type RulesControllerUpdateBody = NonNullable<
  O['RulesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/platform/tax/rules/{id}.
 *
 * Modifier une règle en brouillon
 *
 * Les identifiants de règle, de jeu et de type d’obligation sont immuables. Toute modification est refusée dès que le jeu est soumis.
 */
export type RulesControllerUpdateResponse =
  O['RulesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// SmsWebhookController
// ─────────────────────────────────────────────────────────────
// POST /v1/webhooks/sms/{provider}
/**
 * Paramètres de chemin de POST /v1/webhooks/sms/{provider}.
 */
export type SmsWebhookControllerHandlePathParams = NonNullable<
  O['SmsWebhookController_handle']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// StatementImportController
// ─────────────────────────────────────────────────────────────
// POST /v1/treasury/imports/bank-statements
/**
 * En-têtes de requête de POST /v1/treasury/imports/bank-statements.
 *
 * Analyse un relevé bancaire et crée des propositions à vérifier
 *
 * Transmet le fichier au parseur, puis crée un lot de propositions à examiner. Aucun mouvement n’est comptabilisé avant l’application explicite du lot.
 */
export type StatementImportControllerExecuteHeader = NonNullable<
  O['StatementImportController_execute']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/treasury/imports/bank-statements.
 *
 * Analyse un relevé bancaire et crée des propositions à vérifier
 *
 * Transmet le fichier au parseur, puis crée un lot de propositions à examiner. Aucun mouvement n’est comptabilisé avant l’application explicite du lot.
 */
export type StatementImportControllerExecuteBody = NonNullable<
  O['StatementImportController_execute']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/treasury/imports/bank-statements.
 *
 * Analyse un relevé bancaire et crée des propositions à vérifier
 *
 * Transmet le fichier au parseur, puis crée un lot de propositions à examiner. Aucun mouvement n’est comptabilisé avant l’application explicite du lot.
 *
 * Lot uploadé et propositions prêtes à être vérifiées.
 */
export type StatementImportControllerExecuteResponse =
  O['StatementImportController_execute']['responses']['201']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// SubscriptionsController
// ─────────────────────────────────────────────────────────────
// DELETE /v1/integrations/organization/subscriptions/{id}
/**
 * Paramètres de chemin de DELETE /v1/integrations/organization/subscriptions/{id}.
 *
 * Annuler une souscription
 *
 * Annule la souscription et neutralise les charges encore ouvertes; un paiement confirmé tardivement n’active pas l’accès.
 */
export type SubscriptionsControllerCancelPathParams = NonNullable<
  O['SubscriptionsController_cancel']['parameters']['path']
>;
/**
 * En-têtes de requête de DELETE /v1/integrations/organization/subscriptions/{id}.
 *
 * Annuler une souscription
 *
 * Annule la souscription et neutralise les charges encore ouvertes; un paiement confirmé tardivement n’active pas l’accès.
 */
export type SubscriptionsControllerCancelHeader = NonNullable<
  O['SubscriptionsController_cancel']['parameters']['header']
>;
/**
 * Réponse JSON HTTP 200 de DELETE /v1/integrations/organization/subscriptions/{id}.
 *
 * Annuler une souscription
 *
 * Annule la souscription et neutralise les charges encore ouvertes; un paiement confirmé tardivement n’active pas l’accès.
 *
 * Souscription annulée.
 */
export type SubscriptionsControllerCancelResponse =
  O['SubscriptionsController_cancel']['responses']['200']['content']['application/json'];

// POST /v1/integrations/organization/subscriptions
/**
 * En-têtes de requête de POST /v1/integrations/organization/subscriptions.
 *
 * Souscrire à un plan d’intégration
 *
 * Crée une demande en attente; le fournisseur, le tarif et la devise sont résolus côté serveur.
 */
export type SubscriptionsControllerCreateHeader = NonNullable<
  O['SubscriptionsController_create']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/organization/subscriptions.
 *
 * Souscrire à un plan d’intégration
 *
 * Crée une demande en attente; le fournisseur, le tarif et la devise sont résolus côté serveur.
 */
export type SubscriptionsControllerCreateBody = NonNullable<
  O['SubscriptionsController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/organization/subscriptions.
 *
 * Souscrire à un plan d’intégration
 *
 * Crée une demande en attente; le fournisseur, le tarif et la devise sont résolus côté serveur.
 *
 * Demande de souscription créée.
 */
export type SubscriptionsControllerCreateResponse =
  O['SubscriptionsController_create']['responses']['201']['content']['application/json'];

// GET /v1/integrations/organization/subscriptions/{id}
/**
 * Paramètres de chemin de GET /v1/integrations/organization/subscriptions/{id}.
 *
 * Consulter une souscription de l’organisation active
 *
 * Une souscription appartenant à un autre tenant est traitée comme introuvable.
 */
export type SubscriptionsControllerFindByIdPathParams = NonNullable<
  O['SubscriptionsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/organization/subscriptions/{id}.
 *
 * Consulter une souscription de l’organisation active
 *
 * Une souscription appartenant à un autre tenant est traitée comme introuvable.
 *
 * Détail de la souscription.
 */
export type SubscriptionsControllerFindByIdResponse =
  O['SubscriptionsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/integrations/organization/subscriptions
/**
 * Paramètres de requête de GET /v1/integrations/organization/subscriptions.
 *
 * Lister les souscriptions de l’organisation active
 *
 * Retourne les souscriptions associées à l’organisation définie par la session. Aucun identifiant d’organisation n’est accepté par cette route.
 */
export type SubscriptionsControllerListQuery = NonNullable<
  O['SubscriptionsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/integrations/organization/subscriptions.
 *
 * Lister les souscriptions de l’organisation active
 *
 * Retourne les souscriptions associées à l’organisation définie par la session. Aucun identifiant d’organisation n’est accepté par cette route.
 *
 * Page des souscriptions de l’organisation.
 */
export type SubscriptionsControllerListResponse =
  O['SubscriptionsController_list']['responses']['200']['content']['application/json'];

// POST /v1/integrations/organization/subscriptions/{id}/checkout
/**
 * Paramètres de chemin de POST /v1/integrations/organization/subscriptions/{id}/checkout.
 *
 * Démarrer le paiement d’une souscription
 *
 * Crée une charge au tarif figé côté serveur; la souscription reste pending jusqu’à la vérification d’un webhook signé et du statut distant.
 */
export type SubscriptionsControllerStartCheckoutPathParams = NonNullable<
  O['SubscriptionsController_startCheckout']['parameters']['path']
>;
/**
 * En-têtes de requête de POST /v1/integrations/organization/subscriptions/{id}/checkout.
 *
 * Démarrer le paiement d’une souscription
 *
 * Crée une charge au tarif figé côté serveur; la souscription reste pending jusqu’à la vérification d’un webhook signé et du statut distant.
 */
export type SubscriptionsControllerStartCheckoutHeader = NonNullable<
  O['SubscriptionsController_startCheckout']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/integrations/organization/subscriptions/{id}/checkout.
 *
 * Démarrer le paiement d’une souscription
 *
 * Crée une charge au tarif figé côté serveur; la souscription reste pending jusqu’à la vérification d’un webhook signé et du statut distant.
 */
export type SubscriptionsControllerStartCheckoutBody = NonNullable<
  O['SubscriptionsController_startCheckout']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/integrations/organization/subscriptions/{id}/checkout.
 *
 * Démarrer le paiement d’une souscription
 *
 * Crée une charge au tarif figé côté serveur; la souscription reste pending jusqu’à la vérification d’un webhook signé et du statut distant.
 *
 * URL de paiement créée ou plan gratuit sans charge.
 */
export type SubscriptionsControllerStartCheckoutResponse =
  O['SubscriptionsController_startCheckout']['responses']['201']['content']['application/json'];

// PATCH /v1/integrations/organization/subscriptions/{id}
/**
 * Paramètres de chemin de PATCH /v1/integrations/organization/subscriptions/{id}.
 *
 * Modifier le plan d’une souscription en attente
 *
 * Le changement est refusé après le début du premier checkout; le nouveau plan doit appartenir au même fournisseur.
 */
export type SubscriptionsControllerUpdatePathParams = NonNullable<
  O['SubscriptionsController_update']['parameters']['path']
>;
/**
 * En-têtes de requête de PATCH /v1/integrations/organization/subscriptions/{id}.
 *
 * Modifier le plan d’une souscription en attente
 *
 * Le changement est refusé après le début du premier checkout; le nouveau plan doit appartenir au même fournisseur.
 */
export type SubscriptionsControllerUpdateHeader = NonNullable<
  O['SubscriptionsController_update']['parameters']['header']
>;
/**
 * Corps JSON de la requête de PATCH /v1/integrations/organization/subscriptions/{id}.
 *
 * Modifier le plan d’une souscription en attente
 *
 * Le changement est refusé après le début du premier checkout; le nouveau plan doit appartenir au même fournisseur.
 */
export type SubscriptionsControllerUpdateBody = NonNullable<
  O['SubscriptionsController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/integrations/organization/subscriptions/{id}.
 *
 * Modifier le plan d’une souscription en attente
 *
 * Le changement est refusé après le début du premier checkout; le nouveau plan doit appartenir au même fournisseur.
 *
 * Souscription après changement de plan.
 */
export type SubscriptionsControllerUpdateResponse =
  O['SubscriptionsController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// SuggestionsController
// ─────────────────────────────────────────────────────────────
// POST /v1/marketplace/suggestions/{id}/accept
/**
 * Paramètres de chemin de POST /v1/marketplace/suggestions/{id}/accept.
 *
 * Accepter une suggestion (décision terminale)
 *
 * Marque la suggestion `accepted=true, accepted_at=now()`. **POST retourne 200 OK** (action terminale, pas de création). Une suggestion déjà décidée → 409 `suggestions.already_resolved`.
 */
export type SuggestionsControllerAcceptPathParams = NonNullable<
  O['SuggestionsController_accept']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/marketplace/suggestions/{id}/accept.
 *
 * Accepter une suggestion (décision terminale)
 *
 * Marque la suggestion `accepted=true, accepted_at=now()`. **POST retourne 200 OK** (action terminale, pas de création). Une suggestion déjà décidée → 409 `suggestions.already_resolved`.
 */
export type SuggestionsControllerAcceptBody = NonNullable<
  O['SuggestionsController_accept']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/marketplace/suggestions/{id}/accept.
 *
 * Accepter une suggestion (décision terminale)
 *
 * Marque la suggestion `accepted=true, accepted_at=now()`. **POST retourne 200 OK** (action terminale, pas de création). Une suggestion déjà décidée → 409 `suggestions.already_resolved`.
 *
 * Suggestion acceptée (état final, `accepted=true`)
 */
export type SuggestionsControllerAcceptResponse =
  O['SuggestionsController_accept']['responses']['200']['content']['application/json'];

// GET /v1/marketplace/suggestions
/**
 * Paramètres de requête de GET /v1/marketplace/suggestions.
 *
 * Lister les suggestions IA de l’organisation
 *
 * Retourne l’historique paginé des suggestions (tri `created_at DESC`). Filtres : `accepted` (tri-state : `true`/`false`/`pending`), `hasSuggestion`, `suggestedTypeCode`, `search`. Pagination keyset opaque (`nextCursor`).
 */
export type SuggestionsControllerListQuery = NonNullable<
  O['SuggestionsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/marketplace/suggestions.
 *
 * Lister les suggestions IA de l’organisation
 *
 * Retourne l’historique paginé des suggestions (tri `created_at DESC`). Filtres : `accepted` (tri-state : `true`/`false`/`pending`), `hasSuggestion`, `suggestedTypeCode`, `search`. Pagination keyset opaque (`nextCursor`).
 *
 * Liste paginée des suggestions
 */
export type SuggestionsControllerListResponse =
  O['SuggestionsController_list']['responses']['200']['content']['application/json'];

// POST /v1/marketplace/suggestions/{id}/reject
/**
 * Paramètres de chemin de POST /v1/marketplace/suggestions/{id}/reject.
 *
 * Refuser une suggestion (décision terminale)
 *
 * Marque la suggestion `accepted=false, accepted_at=now()`. **POST retourne 200 OK** (action terminale, pas de création). Une suggestion déjà décidée → 409 `suggestions.already_resolved`.
 */
export type SuggestionsControllerRejectPathParams = NonNullable<
  O['SuggestionsController_reject']['parameters']['path']
>;
/**
 * Corps JSON de la requête de POST /v1/marketplace/suggestions/{id}/reject.
 *
 * Refuser une suggestion (décision terminale)
 *
 * Marque la suggestion `accepted=false, accepted_at=now()`. **POST retourne 200 OK** (action terminale, pas de création). Une suggestion déjà décidée → 409 `suggestions.already_resolved`.
 */
export type SuggestionsControllerRejectBody = NonNullable<
  O['SuggestionsController_reject']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/marketplace/suggestions/{id}/reject.
 *
 * Refuser une suggestion (décision terminale)
 *
 * Marque la suggestion `accepted=false, accepted_at=now()`. **POST retourne 200 OK** (action terminale, pas de création). Une suggestion déjà décidée → 409 `suggestions.already_resolved`.
 *
 * Suggestion refusée (état final, `accepted=false`)
 */
export type SuggestionsControllerRejectResponse =
  O['SuggestionsController_reject']['responses']['200']['content']['application/json'];

// POST /v1/marketplace/suggestions/suggest
/**
 * Corps JSON de la requête de POST /v1/marketplace/suggestions/suggest.
 *
 * Demander une suggestion IA de classification produit
 *
 * Envoie la description + les images à l'IA (OpenAI structuré ou mock si `MARKETPLACE_AI_ENABLED=false`) et persiste la suggestion (accepted=NULL → pending). Fallback silencieux vers suggestion vide en cas d'échec LLM — le 201 Created est toujours retourné. Consomme des tokens IA (rate limiting V2 à venir).
 */
export type SuggestionsControllerSuggestBody = NonNullable<
  O['SuggestionsController_suggest']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/marketplace/suggestions/suggest.
 *
 * Demander une suggestion IA de classification produit
 *
 * Envoie la description + les images à l'IA (OpenAI structuré ou mock si `MARKETPLACE_AI_ENABLED=false`) et persiste la suggestion (accepted=NULL → pending). Fallback silencieux vers suggestion vide en cas d'échec LLM — le 201 Created est toujours retourné. Consomme des tokens IA (rate limiting V2 à venir).
 *
 * Suggestion créée (peut avoir `suggestedTypeCode: null` si l'IA n'a pas pu classifier)
 */
export type SuggestionsControllerSuggestResponse =
  O['SuggestionsController_suggest']['responses']['201']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// SupportTicketsController
// ─────────────────────────────────────────────────────────────
// GET /v1/platform/support/tickets/{id}
/**
 * Paramètres de chemin de GET /v1/platform/support/tickets/{id}.
 *
 * Détail
 */
export type SupportTicketsControllerGetPathParams = NonNullable<
  O['SupportTicketsController_get']['parameters']['path']
>;

// GET /v1/platform/support/tickets
/**
 * Paramètres de requête de GET /v1/platform/support/tickets.
 *
 * Liste
 */
export type SupportTicketsControllerListQuery = NonNullable<
  O['SupportTicketsController_list']['parameters']['query']
>;

// POST /v1/platform/support/tickets/{id}/messages
/**
 * Paramètres de chemin de POST /v1/platform/support/tickets/{id}/messages.
 *
 * Reply to a support ticket or add an internal note
 */
export type SupportTicketsControllerReplyPathParams = NonNullable<
  O['SupportTicketsController_reply']['parameters']['path']
>;

// ─────────────────────────────────────────────────────────────
// TaxAuthoritiesController
// ─────────────────────────────────────────────────────────────
// POST /v1/reference/tax-authorities
/**
 * Corps JSON de la requête de POST /v1/reference/tax-authorities.
 *
 * Créer une administration fiscale (admin plateforme)
 *
 * Crée une administration. Le `code` (snake_case) est unique globalement. Le `countryCode` doit exister dans `countries`. Requiert un rôle plateforme actif.
 */
export type TaxAuthoritiesControllerCreateBody = NonNullable<
  O['TaxAuthoritiesController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/reference/tax-authorities.
 *
 * Créer une administration fiscale (admin plateforme)
 *
 * Crée une administration. Le `code` (snake_case) est unique globalement. Le `countryCode` doit exister dans `countries`. Requiert un rôle plateforme actif.
 */
export type TaxAuthoritiesControllerCreateResponse =
  O['TaxAuthoritiesController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/reference/tax-authorities/{id}
/**
 * Paramètres de chemin de DELETE /v1/reference/tax-authorities/{id}.
 *
 * Supprimer une administration fiscale (admin plateforme)
 *
 * Supprime définitivement une administration. Échoue (409) si référencée par une organisation, un centre fiscal, un jeu de règles ou un dossier de déclaration. Pas de soft-disable (pas de colonne `is_enabled`).
 */
export type TaxAuthoritiesControllerDeletePathParams = NonNullable<
  O['TaxAuthoritiesController_delete']['parameters']['path']
>;

// GET /v1/reference/tax-authorities/code/{code}
/**
 * Paramètres de chemin de GET /v1/reference/tax-authorities/code/{code}.
 *
 * Détail d’une administration par code technique
 *
 * Retourne l’administration identifiée par son code technique unique global (snake_case, ex. `cm_dgi`). Utilisé par les seed scripts et les lookups cross-feature.
 */
export type TaxAuthoritiesControllerFindByCodePathParams = NonNullable<
  O['TaxAuthoritiesController_findByCode']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/tax-authorities/code/{code}.
 *
 * Détail d’une administration par code technique
 *
 * Retourne l’administration identifiée par son code technique unique global (snake_case, ex. `cm_dgi`). Utilisé par les seed scripts et les lookups cross-feature.
 */
export type TaxAuthoritiesControllerFindByCodeResponse =
  O['TaxAuthoritiesController_findByCode']['responses']['200']['content']['application/json'];

// GET /v1/reference/tax-authorities/{id}
/**
 * Paramètres de chemin de GET /v1/reference/tax-authorities/{id}.
 *
 * Détail d’une administration par UUID
 *
 * Retourne l’administration identifiée par son UUID (PK).
 */
export type TaxAuthoritiesControllerFindByIdPathParams = NonNullable<
  O['TaxAuthoritiesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/tax-authorities/{id}.
 *
 * Détail d’une administration par UUID
 *
 * Retourne l’administration identifiée par son UUID (PK).
 */
export type TaxAuthoritiesControllerFindByIdResponse =
  O['TaxAuthoritiesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/reference/tax-authorities
/**
 * Paramètres de requête de GET /v1/reference/tax-authorities.
 *
 * Liste paginée des administrations fiscales
 *
 * Retourne les administrations avec filtres `countryCode` et `kind`, recherche insensible à la casse `q` sur le nom et le code, et pagination keyset (curseur opaque base64url, tri `createdAt DESC, id DESC`).
 */
export type TaxAuthoritiesControllerListQuery = NonNullable<
  O['TaxAuthoritiesController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/tax-authorities.
 *
 * Liste paginée des administrations fiscales
 *
 * Retourne les administrations avec filtres `countryCode` et `kind`, recherche insensible à la casse `q` sur le nom et le code, et pagination keyset (curseur opaque base64url, tri `createdAt DESC, id DESC`).
 */
export type TaxAuthoritiesControllerListResponse =
  O['TaxAuthoritiesController_list']['responses']['200']['content']['application/json'];

// GET /v1/reference/tax-authorities/country/{countryCode}
/**
 * Paramètres de chemin de GET /v1/reference/tax-authorities/country/{countryCode}.
 *
 * Administrations fiscales d’un pays
 *
 * Retourne toutes les administrations d’un pays (DGI, douanes, CNPS, trésor) — utilisé par le formulaire de rattachement fiscal. Pas de pagination (1–5 administrations par pays).
 */
export type TaxAuthoritiesControllerListByCountryPathParams = NonNullable<
  O['TaxAuthoritiesController_listByCountry']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/tax-authorities/country/{countryCode}.
 *
 * Administrations fiscales d’un pays
 *
 * Retourne toutes les administrations d’un pays (DGI, douanes, CNPS, trésor) — utilisé par le formulaire de rattachement fiscal. Pas de pagination (1–5 administrations par pays).
 *
 * Administrations du pays
 */
export type TaxAuthoritiesControllerListByCountryResponse =
  O['TaxAuthoritiesController_listByCountry']['responses']['200']['content']['application/json'];

// PATCH /v1/reference/tax-authorities/{id}
/**
 * Paramètres de chemin de PATCH /v1/reference/tax-authorities/{id}.
 *
 * Mettre à jour une administration fiscale (admin plateforme)
 *
 * Met à jour partiellement une administration. Le `code` doit rester unique et le `countryCode` doit correspondre à un pays existant. Requiert un rôle plateforme actif.
 */
export type TaxAuthoritiesControllerUpdatePathParams = NonNullable<
  O['TaxAuthoritiesController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/reference/tax-authorities/{id}.
 *
 * Mettre à jour une administration fiscale (admin plateforme)
 *
 * Met à jour partiellement une administration. Le `code` doit rester unique et le `countryCode` doit correspondre à un pays existant. Requiert un rôle plateforme actif.
 */
export type TaxAuthoritiesControllerUpdateBody = NonNullable<
  O['TaxAuthoritiesController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/reference/tax-authorities/{id}.
 *
 * Mettre à jour une administration fiscale (admin plateforme)
 *
 * Met à jour partiellement une administration. Le `code` doit rester unique et le `countryCode` doit correspondre à un pays existant. Requiert un rôle plateforme actif.
 */
export type TaxAuthoritiesControllerUpdateResponse =
  O['TaxAuthoritiesController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// TaxCalculationEntriesController
// ─────────────────────────────────────────────────────────────
// GET /v1/tax/calculations/{calculationId}/entries/{accountingEntryId}
/**
 * Paramètres de chemin de GET /v1/tax/calculations/{calculationId}/entries/{accountingEntryId}.
 *
 * Consulter une pièce justificative de calcul
 *
 * La pièce n’est visible que si le calcul et la source appartiennent au tenant courant. Les deux identifiants forment la clé de lecture.
 */
export type TaxCalculationEntriesControllerFindByIdPathParams = NonNullable<
  O['TaxCalculationEntriesController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/calculations/{calculationId}/entries/{accountingEntryId}.
 *
 * Consulter une pièce justificative de calcul
 *
 * La pièce n’est visible que si le calcul et la source appartiennent au tenant courant. Les deux identifiants forment la clé de lecture.
 *
 * Pièce justificative du calcul.
 */
export type TaxCalculationEntriesControllerFindByIdResponse =
  O['TaxCalculationEntriesController_findById']['responses']['200']['content']['application/json'];

// GET /v1/tax/calculations/{calculationId}/entries
/**
 * Paramètres de requête de GET /v1/tax/calculations/{calculationId}/entries.
 *
 * Lister les pièces justificatives d’un calcul fiscal
 *
 * Le calcul parent doit exister dans l’organisation active. La liste est ordonnée par UUID d’écriture et paginée par curseur.
 */
export type TaxCalculationEntriesControllerListQuery = NonNullable<
  O['TaxCalculationEntriesController_list']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/tax/calculations/{calculationId}/entries.
 *
 * Lister les pièces justificatives d’un calcul fiscal
 *
 * Le calcul parent doit exister dans l’organisation active. La liste est ordonnée par UUID d’écriture et paginée par curseur.
 */
export type TaxCalculationEntriesControllerListPathParams = NonNullable<
  O['TaxCalculationEntriesController_list']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/calculations/{calculationId}/entries.
 *
 * Lister les pièces justificatives d’un calcul fiscal
 *
 * Le calcul parent doit exister dans l’organisation active. La liste est ordonnée par UUID d’écriture et paginée par curseur.
 *
 * Page des sources attachées au calcul.
 */
export type TaxCalculationEntriesControllerListResponse =
  O['TaxCalculationEntriesController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// TaxCalculationsController
// ─────────────────────────────────────────────────────────────
// POST /v1/tax/calculations
/**
 * En-têtes de requête de POST /v1/tax/calculations.
 *
 * Calculer une obligation fiscale
 *
 * Le serveur résout l’obligation, la période, la formule versionnée et la devise. Il vérifie les écritures comptables, appelle tax-engine, puis enregistre le calcul et ses pièces dans une transaction. Les calculs existants ne sont jamais modifiés; utiliser supersedesId pour lier une nouvelle photographie à celle qu’elle remplace.
 */
export type TaxCalculationsControllerCalculateHeader = NonNullable<
  O['TaxCalculationsController_calculate']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/tax/calculations.
 *
 * Calculer une obligation fiscale
 *
 * Le serveur résout l’obligation, la période, la formule versionnée et la devise. Il vérifie les écritures comptables, appelle tax-engine, puis enregistre le calcul et ses pièces dans une transaction. Les calculs existants ne sont jamais modifiés; utiliser supersedesId pour lier une nouvelle photographie à celle qu’elle remplace.
 */
export type TaxCalculationsControllerCalculateBody = NonNullable<
  O['TaxCalculationsController_calculate']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/tax/calculations.
 *
 * Calculer une obligation fiscale
 *
 * Le serveur résout l’obligation, la période, la formule versionnée et la devise. Il vérifie les écritures comptables, appelle tax-engine, puis enregistre le calcul et ses pièces dans une transaction. Les calculs existants ne sont jamais modifiés; utiliser supersedesId pour lier une nouvelle photographie à celle qu’elle remplace.
 *
 * Calcul et justificatifs persistés atomiquement.
 */
export type TaxCalculationsControllerCalculateResponse =
  O['TaxCalculationsController_calculate']['responses']['201']['content']['application/json'];

// GET /v1/tax/calculations/{id}
/**
 * Paramètres de chemin de GET /v1/tax/calculations/{id}.
 *
 * Consulter un calcul fiscal
 *
 * Un identifiant absent ou appartenant à une autre organisation produit la même réponse 404.
 */
export type TaxCalculationsControllerFindByIdPathParams = NonNullable<
  O['TaxCalculationsController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/calculations/{id}.
 *
 * Consulter un calcul fiscal
 *
 * Un identifiant absent ou appartenant à une autre organisation produit la même réponse 404.
 *
 * Instantané immuable du calcul.
 */
export type TaxCalculationsControllerFindByIdResponse =
  O['TaxCalculationsController_findById']['responses']['200']['content']['application/json'];

// GET /v1/tax/calculations
/**
 * Paramètres de requête de GET /v1/tax/calculations.
 *
 * Lister les calculs fiscaux de l’organisation active
 *
 * Le tenant est dérivé de la session. Le curseur est opaque; le filtre obligationId, s’il est fourni, ne peut sélectionner qu’une obligation visible dans cette organisation.
 */
export type TaxCalculationsControllerListQuery = NonNullable<
  O['TaxCalculationsController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/tax/calculations.
 *
 * Lister les calculs fiscaux de l’organisation active
 *
 * Le tenant est dérivé de la session. Le curseur est opaque; le filtre obligationId, s’il est fourni, ne peut sélectionner qu’une obligation visible dans cette organisation.
 *
 * Page des calculs fiscaux.
 */
export type TaxCalculationsControllerListResponse =
  O['TaxCalculationsController_list']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// TaxCentresController
// ─────────────────────────────────────────────────────────────
// POST /v1/reference/tax-centres
/**
 * Corps JSON de la requête de POST /v1/reference/tax-centres.
 *
 * Créer un centre fiscal (admin plateforme)
 *
 * Crée un centre. L’unicité métier est le couple `(authorityId, code)` — deux administrations peuvent avoir un centre de même code. `isActive = true` par défaut. Requiert un rôle plateforme actif.
 */
export type TaxCentresControllerCreateBody = NonNullable<
  O['TaxCentresController_create']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 201 de POST /v1/reference/tax-centres.
 *
 * Créer un centre fiscal (admin plateforme)
 *
 * Crée un centre. L’unicité métier est le couple `(authorityId, code)` — deux administrations peuvent avoir un centre de même code. `isActive = true` par défaut. Requiert un rôle plateforme actif.
 */
export type TaxCentresControllerCreateResponse =
  O['TaxCentresController_create']['responses']['201']['content']['application/json'];

// DELETE /v1/reference/tax-centres/{id}
/**
 * Paramètres de chemin de DELETE /v1/reference/tax-centres/{id}.
 *
 * Supprimer un centre fiscal (admin plateforme)
 *
 * Supprime définitivement un centre. Échoue (409) si référencé par une organisation. Pour « retirer » un centre d’usage, préférer `PATCH { isActive: false }`.
 */
export type TaxCentresControllerDeletePathParams = NonNullable<
  O['TaxCentresController_delete']['parameters']['path']
>;

// GET /v1/reference/tax-centres/authority/{authorityId}
/**
 * Paramètres de requête de GET /v1/reference/tax-centres/authority/{authorityId}.
 *
 * Centres d’une administration fiscale
 *
 * Retourne une page de centres (triés par `code ASC`) pour une administration. `cursor` est le code du dernier élément reçu. La recherche `q` est insensible à la casse.
 */
export type TaxCentresControllerFindByAuthorityQuery = NonNullable<
  O['TaxCentresController_findByAuthority']['parameters']['query']
>;
/**
 * Paramètres de chemin de GET /v1/reference/tax-centres/authority/{authorityId}.
 *
 * Centres d’une administration fiscale
 *
 * Retourne une page de centres (triés par `code ASC`) pour une administration. `cursor` est le code du dernier élément reçu. La recherche `q` est insensible à la casse.
 */
export type TaxCentresControllerFindByAuthorityPathParams = NonNullable<
  O['TaxCentresController_findByAuthority']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/tax-centres/authority/{authorityId}.
 *
 * Centres d’une administration fiscale
 *
 * Retourne une page de centres (triés par `code ASC`) pour une administration. `cursor` est le code du dernier élément reçu. La recherche `q` est insensible à la casse.
 *
 * Page de centres de l’administration
 */
export type TaxCentresControllerFindByAuthorityResponse =
  O['TaxCentresController_findByAuthority']['responses']['200']['content']['application/json'];

// GET /v1/reference/tax-centres/{id}
/**
 * Paramètres de chemin de GET /v1/reference/tax-centres/{id}.
 *
 * Détail d’un centre fiscal
 *
 * Retourne le centre identifié par son UUID (PK).
 */
export type TaxCentresControllerFindByIdPathParams = NonNullable<
  O['TaxCentresController_findById']['parameters']['path']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/tax-centres/{id}.
 *
 * Détail d’un centre fiscal
 *
 * Retourne le centre identifié par son UUID (PK).
 */
export type TaxCentresControllerFindByIdResponse =
  O['TaxCentresController_findById']['responses']['200']['content']['application/json'];

// GET /v1/reference/tax-centres
/**
 * Paramètres de requête de GET /v1/reference/tax-centres.
 *
 * Liste plafonnée des centres fiscaux
 *
 * Retourne les centres avec filtres `authorityId` et `isActive`. ⚠️ Pas de pagination keyset (pas de `created_at` sur cette table) — `limit` plafonné à 500. La réponse expose `{ items, count }` (pas de `nextCursor`). Pour un volume important, filtrer par `authorityId`.
 */
export type TaxCentresControllerListQuery = NonNullable<
  O['TaxCentresController_list']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/reference/tax-centres.
 *
 * Liste plafonnée des centres fiscaux
 *
 * Retourne les centres avec filtres `authorityId` et `isActive`. ⚠️ Pas de pagination keyset (pas de `created_at` sur cette table) — `limit` plafonné à 500. La réponse expose `{ items, count }` (pas de `nextCursor`). Pour un volume important, filtrer par `authorityId`.
 */
export type TaxCentresControllerListResponse =
  O['TaxCentresController_list']['responses']['200']['content']['application/json'];

// PATCH /v1/reference/tax-centres/{id}
/**
 * Paramètres de chemin de PATCH /v1/reference/tax-centres/{id}.
 *
 * Mettre à jour un centre fiscal (admin plateforme)
 *
 * Met à jour partiellement un centre. `authorityId` et `code` sont immuables. `isActive: false` = soft-disable. Requiert un rôle plateforme actif.
 */
export type TaxCentresControllerUpdatePathParams = NonNullable<
  O['TaxCentresController_update']['parameters']['path']
>;
/**
 * Corps JSON de la requête de PATCH /v1/reference/tax-centres/{id}.
 *
 * Mettre à jour un centre fiscal (admin plateforme)
 *
 * Met à jour partiellement un centre. `authorityId` et `code` sont immuables. `isActive: false` = soft-disable. Requiert un rôle plateforme actif.
 */
export type TaxCentresControllerUpdateBody = NonNullable<
  O['TaxCentresController_update']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de PATCH /v1/reference/tax-centres/{id}.
 *
 * Mettre à jour un centre fiscal (admin plateforme)
 *
 * Met à jour partiellement un centre. `authorityId` et `code` sont immuables. `isActive: false` = soft-disable. Requiert un rôle plateforme actif.
 */
export type TaxCentresControllerUpdateResponse =
  O['TaxCentresController_update']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// TreasuryBalanceController
// ─────────────────────────────────────────────────────────────
// GET /v1/treasury/balances
/**
 * Paramètres de requête de GET /v1/treasury/balances.
 *
 * Résumé des soldes et mouvements non rapprochés
 *
 * Retourne une page de comptes financiers avec leurs soldes et compteurs de mouvements non rapprochés pour l’organisation sélectionnée dans la session. Les filtres et le curseur sont validés par Zod; la réponse publique utilise items et nextCursor. Aucun identifiant d’organisation n’est fourni par le client.
 */
export type TreasuryBalanceControllerGetBalancesQuery = NonNullable<
  O['TreasuryBalanceController_getBalances']['parameters']['query']
>;
/**
 * Réponse JSON HTTP 200 de GET /v1/treasury/balances.
 *
 * Résumé des soldes et mouvements non rapprochés
 *
 * Retourne une page de comptes financiers avec leurs soldes et compteurs de mouvements non rapprochés pour l’organisation sélectionnée dans la session. Les filtres et le curseur sont validés par Zod; la réponse publique utilise items et nextCursor. Aucun identifiant d’organisation n’est fourni par le client.
 *
 * Page des comptes financiers et soldes courants.
 */
export type TreasuryBalanceControllerGetBalancesResponse =
  O['TreasuryBalanceController_getBalances']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// UserConsentsController
// ─────────────────────────────────────────────────────────────
// GET /v1/me/consents
/**
 * Réponse JSON HTTP 200 de GET /v1/me/consents.
 *
 * Liste des consentements (CGU, RGPD)
 *
 * Retourne un item par type de consentement avec la version attendue, la dernière version acceptée, le statut calculé et l’historique complet des acceptations.
 */
export type UserConsentsControllerListResponse =
  O['UserConsentsController_list']['responses']['200']['content']['application/json'];

// POST /v1/me/consents
/**
 * Corps JSON de la requête de POST /v1/me/consents.
 *
 * Enregistrer une acceptation
 *
 * Enregistre l’acceptation d’une version précise d’un document contractuel. Idempotent : re-poster la même paire retourne l’acceptation existante (`200 OK` avec `idempotent: true`).
 */
export type UserConsentsControllerRecordBody = NonNullable<
  O['UserConsentsController_record']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/me/consents.
 *
 * Enregistrer une acceptation
 *
 * Enregistre l’acceptation d’une version précise d’un document contractuel. Idempotent : re-poster la même paire retourne l’acceptation existante (`200 OK` avec `idempotent: true`).
 *
 * Acceptation déjà enregistrée (`idempotent: true`).
 */
export type UserConsentsControllerRecordResponse =
  O['UserConsentsController_record']['responses']['200']['content']['application/json'];

// ─────────────────────────────────────────────────────────────
// UssdSessionsController
// ─────────────────────────────────────────────────────────────
// POST /v1/ussd/webhook
/**
 * En-têtes de requête de POST /v1/ussd/webhook.
 *
 * Webhook USSD
 *
 * Point d’entrée unique pour les agrégateurs télécom. Signé en HMAC-SHA256 (`X-USSD-Signature`). Retourne un texte à afficher et un drapeau `endSession`.
 */
export type UssdSessionsControllerWebhookHeader = NonNullable<
  O['UssdSessionsController_webhook']['parameters']['header']
>;
/**
 * Corps JSON de la requête de POST /v1/ussd/webhook.
 *
 * Webhook USSD
 *
 * Point d’entrée unique pour les agrégateurs télécom. Signé en HMAC-SHA256 (`X-USSD-Signature`). Retourne un texte à afficher et un drapeau `endSession`.
 */
export type UssdSessionsControllerWebhookBody = NonNullable<
  O['UssdSessionsController_webhook']['requestBody']
>['content']['application/json'];
/**
 * Réponse JSON HTTP 200 de POST /v1/ussd/webhook.
 *
 * Webhook USSD
 *
 * Point d’entrée unique pour les agrégateurs télécom. Signé en HMAC-SHA256 (`X-USSD-Signature`). Retourne un texte à afficher et un drapeau `endSession`.
 */
export type UssdSessionsControllerWebhookResponse =
  O['UssdSessionsController_webhook']['responses']['200']['content']['application/json'];
