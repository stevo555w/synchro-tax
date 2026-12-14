/**
 * Rôle : **Façade API auth** — point d'entrée unique pour tous les
 * appels HTTP de la feature `auth/`. Chaque fonction encapsule :
 *
 *   1. **Le bon chemin** (BFF ou direct backend) selon que le cookie
 *      httpOnly `guc_session` doit être posé/effacé ou non.
 *   2. **La bonne méthode HTTP** (`http.post`, `http.get`, `http.patch`,
 *      `http.delete`).
 *   3. **Le bon type de retour** (schémas `@workspace/contracts`).
 *
 * ⚠️ **Stratégie de routage** (minimisation du BFF) :
 *
 *    **BFF** — endpoints qui posent/effacent le cookie httpOnly :
 *      - `login` / `loginByOrg` (pose `guc_session`) ;
 *      - `mfaChallenge` (pose `guc_session` après 2ᵉ facteur) ;
 *      - `logout` (efface `guc_session`) ;
 *      - `refresh` (rotation silencieuse du token).
 *
 *    **Direct backend** (`API.url` + `/v1/...`) — endpoints sans
 *    cookie à manipuler :
 *      - `me` / `myOrganizations` / `mySessions` (session déjà posée
 *        par login, lecture pure — hydratation post-login) ;
 *      - `changePassword` (session requise, no cookie modifié) ;
 *      - `register` / `registerByOrg` (aucun cookie) ;
 *      - `Verify` (valide OTP) / `verifyLink` (lien signup),
 *        tous deux publics et sans session ;
 *      - `passwordResetRequest` / `passwordResetConfirm` ;
 *      - `oauthAuthorizeUrl` (URL du BFF — browser redirect avec device cookie) ;
 *      - `oauthAuthorizeJson` (session requise, popup link) ;
 *      - `oauthLink` / `oauthUnlink` / `listOAuthIdentities`.
 *
 * ⚠️ **Pas de logique métier** — ce fichier ne fait QUE wrapper les
 *    appels HTTP. Les décisions (redirect MFA, invalidation cache,
 *    toast d'erreur) vivent dans les hooks (`use-login.ts`, etc.).
 *
 * ⚠️ **Idempotency-Key automatique** — le client génère une clé UUID v4
 *    sur chaque mutation (POST/PUT/PATCH/DELETE), comme l'exige
 *    l'intercepteur backend. Une clé explicite peut être fournie pour
 *    conserver la même identité lors de tentatives répétées.
 *
 * ⚠️ **Credential cookies automatique** — `http` pose
 *    `credentials: 'include'` sur chaque requête.
 *
 * ⚠️ **2 méthodes OAuth authorize distinctes** :
 *      - `oauthAuthorizeUrl(provider, opts?)` — **URL relative du BFF**
 *        pour `window.location.href` (flow login, device cookie puis
 *        redirection vers le endpoint public backend) ;
 *      - `oauthAuthorizeJson(provider)` — **objet `{ authorizationUrl,
 *        state }`** pour la popup link (session requise, POST endpoint
 *        `/v1/me/oauth/:provider/authorize`).
 *
 * Dépend de :
 *   - `@/lib/api/client` (`http`)
 *   - `@/lib/constants/config` (`API.url`)
 *   - `@/lib/constants/routes` (`BFF.auth.*`)
 *   - `@workspace/contracts` (types bodies + responses)
 *
 * Utilisé par (organisation par sous-dossier — voir `hooks/index.ts`) :
 *
 *   **Auth flow** (`hooks/auth/`) :
 *   - `hooks/auth/use-login.ts`, `use-register.ts`, `use-mfa-challenge.ts`,
 *     `use-verify.ts` (OTP + lien signup), `use-password-reset.ts`, `use-logout.ts`,
 *     `use-refresh.ts`, `use-change-password.ts`
 *
 *   **OAuth** (`hooks/oauth/` — 4 hooks) :
 *   - `hooks/oauth/use-oauth.ts`, `use-oauth-link.ts`,
 *     `use-oauth-unlink.ts`, `use-apple-sign-in.ts`
 *
 *   **Me** (`hooks/me/` — 6 hooks) :
 *   - `hooks/me/use-profile.ts`, `use-sessions.ts`, `use-devices.ts`,
 *     `use-mfa-factors.ts`, `use-consents.ts`, `use-join-organization.ts`
 *
 *   **Façades par ressource** :
 *   - `devices/api.ts`, `sessions/api.ts`, `consents/api.ts`,
 *     `mfa-factors/api.ts`, `oauth/api.ts`
 *
 * Migration d'origine : aucune (façade HTTP pure).
 */

import type {
  ChangePasswordRequest,
  LoginRequest,
  LoginResponse,
  LoginWithOrganizationResponse,
  JoinOrganizationResponse,
  LogoutRequest,
  LogoutResponse,
  MeControllerProfileResponse,
  MeControllerMyPermissionsResponse,
  MfaChallengeRequest,
  MfaChallengeResponse,
  MeControllerListSessionsQuery,
  MeControllerListSessionsResponse,
  MeControllerMyPlatformPermissionsResponse,
  MeControllerRevokeAllOtherSessionsBody,
  MeControllerRevokeAllOtherSessionsResponse,
  MeControllerRevokeSessionBody,
  MeControllerRevokeSessionResponse,
  MeControllerSetCurrentSessionOrganizationBody,
  MeControllerSetCurrentSessionOrganizationResponse,
  MeControllerUpdateProfileBody,
  MeControllerUpdateProfileResponse,
  MyOrganizationsControllerListResponse,
  DevicesControllerHeartbeatBody,
  DevicesControllerHeartbeatResponse,
  DevicesControllerListQuery,
  DevicesControllerListResponse,
  DevicesControllerRegisterBody,
  DevicesControllerRegisterResponse,
  DevicesControllerRevokeBody,
  DevicesControllerRevokeResponse,
  DevicesControllerRevokeAllExceptCurrentBody,
  DevicesControllerRevokeAllExceptCurrentResponse,
  DevicesControllerUpdateBody,
  DevicesControllerUpdateResponse,
  MfaFactorsControllerListQuery,
  MfaFactorsControllerListResponse,
  MeControllerListOAuthIdentitiesQuery,
  MeControllerListOAuthIdentitiesResponse,
  UserConsentsControllerListResponse,
  UserConsentsControllerRecordBody,
  UserConsentsControllerRecordResponse,
  MyOrganizationItemDto,
  OAuthIdentityResponseProvider,
  OAuthLinkRequest,
  OAuthLinkResponse,
  OAuthUnlinkRequest,
  OAuthUnlinkResponse,
  PasswordResetConfirmRequest,
  PasswordResetVerifyCodeRequest,
  AuthVerificationLinkRequest,
  PasswordResetVerifyCodeResponse,
  PasswordResetConfirmResponse,
  PasswordResetRequest,
  PasswordResetRequestResponse,
  PasswordResetResendResponse,
  RefreshSessionResponse,
  RegisterForOrgResponse,
  RegisterRequest,
  RegisterResponse,
  VerifyRequest,
  VerifyResendRequest,
  VerifyResendResponse,
  VerifyResponse,
  ConfirmTotpRequest,
  EnrollTotpRequest,
  EnrollTotpResponseDto,
  MfaFactorResponseDto,
  RecoveryCodesListResponseDto,
  RegenerateRecoveryCodesRequest,
  RegenerateRecoveryCodesResponseDto,
  RevokeMfaFactorRequest,
  ChangePasswordResponse,
  OAuthAuthorizationResponse,
  RequestContactChangeRequest,
  RequestContactChangeResponse,
  VerifyContactChangeRequest,
  VerifyContactChangeResponse,
  CancelContactChangeRequest,
  CancelContactChangeResponse,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';
import { BFF } from '@/lib/constants/routes';

/** Organisation accessible au compte authentifié. */
export type MyOrganization = MyOrganizationItemDto;

export interface VerifyLinkResponse extends VerifyResponse {
  passwordSetup?: {
    resetToken: string;
    expiresAt: string;
    email: string;
  };
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options de `oauthAuthorizeUrl()`.
 *
 * `locale` est ajoutée au query param de l'endpoint OAuth afin que
 * l'API conserve la langue de la page si elle doit rediriger en erreur.
 */
export interface OAuthAuthorizeOptions {
  /** Slug d'organisation (login org-scoped via `<slug>.guc.cm`). */
  org?: string;
  /** Locale active du frontend, conservée dans les redirects d'erreur. */
  locale?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND (appelés DIRECTEMENT — pas via BFF)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Chemins des endpoints backend appelés **directement** depuis le client
 * (pas via BFF). Le `http` client préfixe automatiquement avec
 * `API.url`.
 *
 * ⚠️ **Périmètre** — uniquement les endpoints qui :
 *      - ne posent PAS de cookie httpOnly `guc_session` ;
 *      - ne nécessitent PAS d'être rejoués sur le domaine frontend.
 *
 * ⚠️ **Ne JAMAIS ajouter** un endpoint qui pose/efface `guc_session`
 *    ici — utiliser `BFF.auth.*` (voir `@/lib/constants/routes.ts`).
 *
 * ⚠️ **`me` / `myOrganizations` / `mySessions` — exceptions** — ces
 *    endpoints sont protégés par le cookie `guc_session` (SessionGuard
 *    backend) MAIS ne posent/effacent PAS le cookie. Direct OK.
 *
 * ⚠️ **2 clés `oauthAuthorize*` distinctes** :
 *      - `oauthAuthorize` — flow LOGIN (URL redirect, backend
 *        `@Public()`) ;
 *      - `oauthAuthorizeJson` — flow LINK (popup JSON, session requise).
 */
const AUTH_BACKEND = {
  /** `GET /v1/me` — profil de l'utilisateur courant (session requise). */
  me: '/v1/me',

  /** `GET /v1/me/organizations` — organisations accessibles (session requise). */
  myOrganizations: '/v1/me/organizations',

  /** `GET /v1/me/sessions` — sessions de l'utilisateur courant. */
  mySessions: '/v1/me/sessions',

  /** `PATCH /v1/me` — met à jour le profil de l'utilisateur courant. */
  updateProfile: '/v1/me',

  /** `GET /v1/me/platform-permissions` — droits plateforme du compte courant. */
  myPlatformPermissions: '/v1/me/platform-permissions',

  /** `PATCH /v1/me/sessions/current/organization` — sélectionne l'organisation active. */
  setCurrentSessionOrganization: '/v1/me/sessions/current/organization',

  /** `DELETE /v1/me/sessions` — révoque toutes les autres sessions. */
  revokeAllOtherSessions: '/v1/me/sessions',

  /** `DELETE /v1/me/sessions/:id` — révoque une session du compte courant. */
  revokeSession: (id: string) => `/v1/me/sessions/${encodeURIComponent(id)}`,

  /** Racine des appareils de l'utilisateur courant. */
  myDevices: '/v1/me/devices',

  /** `PATCH /v1/me/devices/:id` — modifie la configuration d'un appareil. */
  updateDevice: (id: string) => `/v1/me/devices/${encodeURIComponent(id)}`,

  /** `DELETE /v1/me/devices/:id` — révoque un appareil et ses sessions. */
  revokeDevice: (id: string) => `/v1/me/devices/${encodeURIComponent(id)}`,

  /** `POST /v1/me/devices/:id/heartbeat` — met à jour la dernière activité. */
  heartbeatDevice: (id: string) => `/v1/me/devices/${encodeURIComponent(id)}/heartbeat`,

  /** `GET|POST|DELETE /v1/me/consents` — consentements de l'utilisateur courant. */
  myConsents: '/v1/me/consents',

  /** `PATCH /v1/me/password` — change/définit le mot de passe. */
  changePassword: '/v1/me/password',

  /** `POST /v1/me/business-parties/join` — rattache le compte au portail de sa session. */
  joinOrganization: '/v1/me/business-parties/join',

  /**
   * `GET /v1/me/permissions?organizationId=X` — permissions effectives
   * dans UNE organisation (`v_user_effective_permissions`, fallback
   * plateforme).
   *
   * ⚠️ **`?organizationId=` REQUIS** — la résolution est org-scoped.
   *    Sans query → `400 Zod`. C'est pour cette raison que `use-login`
   *    et `use-mfa-challenge` itèrent par org (un user peut appartenir
   *    à N orgs) — voir leurs `onSuccess`.
   *
   * ⚠️ **Fail-closed sur org inconnue** — `200 { permissions: [] }`,
   *    pas de 404 (ne pas révéler l'existence d'une org tierce).
   *
   * ⚠️ **Réponse = `{ permissions: string[] }`** — PAS `{ items }`.
   *    Filtrage `isPermission()` côté appelant.
   */
  myPermissions: '/v1/me/permissions',

  // ── MFA factors (user-scoped, session requise) ─────────────────────
  /**
   * `GET /v1/me/mfa/factors` — liste les facteurs MFA du user
   * (confirmed + pending). Self-service, session requise.
   */
  mfaFactors: '/v1/me/mfa/factors',

  /**
   * `POST /v1/me/mfa/factors` — enrôle un nouveau facteur TOTP en
   * statut `pending`. Retourne `{ id, secret, otpauthUrl, qrCodeUrl? }`.
   *
   * ⚠️ **Le facteur est PENDING jusqu'à `mfaConfirm`** — pas utilisable
   *    pour login tant que non confirmé. Un facteur pending orphelin
   *    (jamais confirmé) peut être nettoyé via un cron backend.
   */
  mfaEnroll: '/v1/me/mfa/factors',

  /** `POST /v1/me/mfa/factors/:id/confirm` — valide le TOTP + active le facteur + émet les recovery codes. */
  mfaConfirm: (id: string) => `/v1/me/mfa/factors/${encodeURIComponent(id)}/confirm`,

  /** `DELETE /v1/me/mfa/factors/:id` — révoque un facteur (confirmé ou pending). */
  revokeMfaFactor: (id: string) => `/v1/me/mfa/factors/${encodeURIComponent(id)}`,

  /**
   * `GET /v1/me/mfa/recovery-codes` — métadonnées des codes de secours
   * (count, lastRegeneratedAt — PAS les codes eux-mêmes, hashed en DB).
   */
  recoveryCodes: '/v1/me/mfa/recovery-codes',

  /**
   * `POST /v1/me/mfa/recovery-codes` — régénère les codes de secours.
   * ⚠️ **Invalide les anciens codes** — l'utilisateur doit re-sauvegarder.
   */
  regenerateRecoveryCodes: '/v1/me/mfa/recovery-codes',

  /** `POST /v1/auth/register` — crée un compte `pending_verification`. */
  register: '/v1/auth/register',

  /** `POST /v1/auth/register/:slug` — inscription org-scoped. */
  registerByOrg: (slug: string) => `/v1/auth/register/${encodeURIComponent(slug)}`,

  /** `POST /v1/auth/verify` — valide un code OTP. */
  Verify: '/v1/auth/verify',

  /**
   * `POST /v1/auth/verify/resend` — renvoie un code OTP
   * `signup` pour un contact déjà en attente de vérification.
   *
   * ⚠️ **Anti-énumération partielle** — 404 si le contact est inconnu
   *    ou sans challenge actif. Le cooldown de 60 s renvoie 429
   *    `auth.resend_too_early`. Un nouveau code est envoyé via le
   *    gateway du canal concerné.
   */
  VerifyResend: '/v1/auth/verify/resend',

  /**
   * `POST /v1/auth/verify/link` — valide le compte via le
   * token HMAC cliqué dans le mail de vérification (`/verify?token=…`).
   *
   * ⚠️ **`@Public`** — aucune session requise.
   * ⚠️ **Le token est la preuve** — `challengeId` et `userId` sont
   *    signés HMAC ; TTL 10 min, aligné sur le challenge `signup`.
   * ⚠️ **Consommation atomique** — un second clic échoue avec
   *    `auth.challenge_invalid`.
   */
  VerifyLink: '/v1/auth/verify/link',

  /** `POST /v1/auth/password-reset/request` — demande reset (anti-énum). */
  passwordResetRequest: '/v1/auth/password-reset/request',
  /** `POST /v1/auth/verification-link/status` — vérifie un lien sur autre appareil. */
  verificationLinkStatus: '/v1/auth/verification-link/status',

  // ══════════════════════════════════════════════════════════════════════
  // CONTACT CHANGE (email / phone) — direct backend
  // ══════════════════════════════════════════════════════════════════════

  /**
   * `POST /v1/me/contact-change/request` — **étape 1** (session requise).
   *
   * Demande de changement d'email OU de téléphone. Envoie un code
   * 6 chiffres au **nouveau** contact ET une notification à l'**ancien**
   * email (avec lien `{{cancelUrl}}` — 24 h de validité).
   *
   * ⚠️ **Session requise** — 401 `auth.session_required` sinon.
   *
   * ⚠️ **`currentPassword`** — requis si `user.passwordHash !== null`
   *    (mode CHANGE), interdit sinon (compte OAuth-only).
   *
   * ⚠️ **XOR email/phone** — `newEmail` requis si `channel='email'`,
   *    `newPhoneE164` requis si `channel='phone'`. Le body est une
   *    discriminated union côté Zod.
   */
  requestContactChange: '/v1/me/contact-change/request',

  /**
   * `POST /v1/me/contact-change/verify` — **étape 2, Mode A**
   * (session requise).
   *
   * Vérifie le code 6 chiffres reçu au nouveau contact, applique
   * EFFECTIVEMENT le changement, révoque les autres sessions
   * (la session courante est préservée).
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un rejeu du même code échoue
   *    avec `auth.challenge_invalid`.
   *
   * ⚠️ **Mode A vs Mode B** — cet endpoint (session) préserve la
   *    session courante. Le Mode B (`verifyContactChangeToken`) révoque
   *    TOUTES les sessions (device non authentifié).
   */
  verifyContactChange: '/v1/me/contact-change/verify',

  /**
   * `POST /v1/auth/contact-change/verify` — **étape 2, Mode B**
   * (`@Public` — pas de session).
   *
   * Vérifie le `changeToken` HMAC cliqué depuis le mail
   * `email-change-verify` (ou SMS). Révoque **TOUTES** les sessions
   * (device non authentifié = sessions suspectes).
   *
   * ⚠️ **Aucun cookie** — pas de BFF nécessaire, appel direct.
   *
   * ⚠️ **`@Public`** — l'utilisateur peut cliquer depuis un device où
   *    il n'est pas connecté (lecteur mail mobile, ordinateur partagé).
   */
  verifyContactChangeToken: '/v1/auth/contact-change/verify',

  /**
   * `POST /v1/auth/contact-change/cancel` — **annulation**
   * (`@Public` — pas de session).
   *
   * Annule un changement en attente via le `cancelToken` cliqué depuis
   * le mail de notification (`email-change-notify`).
   *
   * ⚠️ **Idempotent** — un rejeu du même token OU un clic après
   *    expiration renvoie `{ cancelled: false }` (200 OK, pas d'erreur).
   *
   * ⚠️ **`@Public`** — même raison que Mode B.
   */
  cancelContactChange: '/v1/auth/contact-change/cancel',

  /**
   * `POST /v1/auth/password-reset/resend-code` — renvoie un code
   * `password_reset` si le compte et le contact existent.
   *
   * ⚠️ **Anti-énumération stricte** — retourne toujours 200 avec la
   *    même forme, y compris pour un contact inconnu ou pendant le
   *    cooldown silencieux de 60 s.
   */
  passwordResetResend: '/v1/auth/password-reset/resend-code',

  /**
   * `POST /v1/auth/password-reset/verify-code` — **étape 2** du flow
   * reset (3 étapes). Vérifie le code à 6 chiffres et retourne un
   * `resetToken` HMAC (TTL 10 min) à utiliser à l'étape 3.
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un 2ᵉ appel avec le même code
   *    échoue (`auth.challenge_invalid`).
   *
   * ⚠️ **Aucun cookie, aucune session** — `@Public`.
   */
  passwordResetVerifyCode: '/v1/auth/password-reset/verify-code',

  /**
   * `POST /v1/auth/password-reset/verify-link` (direct) — **étape 2
   * du flow password-reset, mode lien email**.
   *
   * **Cas d'usage** — l'utilisateur reçoit le mail
   * `password-reset-link` sur son adresse email. Il clique
   * « Réinitialiser mon mot de passe » → atterrit sur
   * `/{locale}/password/reset/link?token=…`. La page consomme le
   * token HMAC et récupère un `resetToken` (même mécanisme que
   * `passwordResetVerifyCode`).
   *
   * ⚠️ **Alternative à `passwordResetVerifyCode`** — le flow par
   *    code (saisie manuelle 6 chiffres) reste actif. Ce mode lien
   *    est plus rapide (1 clic, pas de saisie) et couvre le cas
   *    « lecteur mail mobile, device non connecté ».
   *
   * ⚠️ **Retourne le MÊME shape que `passwordResetVerifyCode`** —
   *    `{ ok: true, resetToken, expiresAt }`. Le frontend peut
   *    traiter les deux modes de façon transparente après l'appel
   *    (store session + redirect `/password/new`).
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un 2ᵉ appel avec le même
   *    token échoue avec `auth.challenge_invalid`. Le `resetToken`
   *    retourné est le SEUL billet pour l'étape 3
   *    (`passwordResetConfirm`).
   *
   * ⚠️ **Aucun cookie, aucune session** — `@Public`. Le token HMAC
   *    signé (TTL 10 min, `purpose='password_reset'`) est la preuve
   *    d'identité.
   *
   * ⚠️ **Token dans l'URL** — visible dans l'historique navigateur
   *    et le Referer. **Compromis accepté** : TTL 10 min, single-use,
   *    lié à `userId` + `challengeId` (impossible de réutiliser pour
   *    autre chose). Standard OAuth / magic-link.
   */
  passwordResetVerifyLink: '/v1/auth/password-reset/verify-link',

  /** `POST /v1/auth/password-reset/confirm` — applique nouveau mdp. */
  passwordResetConfirm: '/v1/auth/password-reset/confirm',

  /**
   * `POST /v1/me/oauth/:provider/authorize` — génère
   * `{ authorizationUrl, state }` pour **flow link** (popup SPA).
   * Session requise.
   *
   * ⚠️ **POST** (pas GET) — la génération de state crée un nonce Redis
   *    (side effect), donc non-idempotent.
   */
  oauthAuthorizeJson: (provider: OAuthIdentityResponseProvider) =>
    `/v1/me/oauth/${provider}/authorize`,

  /** `POST /v1/auth/oauth/:provider/link` — lie un compte existant. */
  oauthLink: (provider: OAuthIdentityResponseProvider) => `/v1/auth/oauth/${provider}/link`,

  /** `DELETE /v1/auth/oauth/:provider/unlink` — délie un provider. */
  oauthUnlink: (provider: OAuthIdentityResponseProvider) => `/v1/auth/oauth/${provider}/unlink`,

  /** `GET /v1/me/oauth/identities` — liste les liens actifs. */
  oauthIdentities: '/v1/me/oauth/identities',
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FAÇADE API
// ════════════════════════════════════════════════════════════════════════════

/**
 * Façade API auth — toutes les fonctions d'accès HTTP pour la feature
 * `auth/`.
 *
 * ⚠️ **Import unique** — les hooks doivent importer `authApi` (pas
 *    `http` + chemins en dur) :
 *    ```ts
 *    import { authApi } from '@/features/auth/api/api';
 *    await authApi.login({ email, password });
 *    ```
 *
 * ⚠️ **Pas de try/catch ici** — les erreurs `ApiError` remontent
 *    naturellement aux hooks (React Query `onError`).
 */
export const authApi = {
  // ══════════════════════════════════════════════════════════════════════════
  // LOGIN (BFF — pose cookie)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /api/auth/login` (BFF) — login générique.
   *
   * **Succès (200)** : cookie `guc_session` posé + `{ user, session }`.
   * **MFA requise (401)** : `ApiError` code `auth.mfa_required` +
   * `challengeToken` dans `err.problem` → hook `use-login` redirige
   * vers `/mfa?token=<challengeToken>`.
   *
   * ⚠️ **Pas d'organisations dans la réponse** — appeler `authApi.me()`
   *    + `authApi.myOrganizations()` après (hydratation post-login).
   *
   * @param body `{ email, password }` ou `{ phoneE164, password }`.
   * @returns `LoginResponse` (`{ user, session }`).
   * @throws `ApiError` — 401 (`auth.mfa_required` /
   *         `auth.invalid_credentials`), 403 (`auth.user_locked`,
   *         `auth.user_disabled`), 400, 500.
   */
  login: (body: LoginRequest): Promise<LoginResponse> =>
    http.post<LoginResponse>(BFF.auth.login, body, { timeoutMs: 60_000 }),

  /**
   * `POST /api/auth/login/:slug` (BFF) — login org-scoped.
   *
   * **Succès (200)** : cookie `guc_session` posé avec
   * `organization_id = <org.id>` + `LoginWithOrganizationResponse`
   * (inclut `organization`, `isStaff`, `isCustomer`, `needsOnboarding`).
   *
   * ⚠️ **`needsOnboarding`** — `true` si ni staff ni client de l'org.
   *    Le portail présente une confirmation explicite, puis appelle
   *    `POST /v1/me/business-parties/join` avec le scope de session.
   *
   * @param slug Slug d'organisation (URL-safe).
   * @param body `{ email, password }` ou `{ phoneE164, password }`.
   * @returns `LoginWithOrganizationResponse`.
   * @throws `ApiError` — 404 (`marketplace.organization_not_found`),
   *         401 (`auth.mfa_required`), 403.
   */
  loginByOrg: (slug: string, body: LoginRequest): Promise<LoginWithOrganizationResponse> =>
    http.post<LoginWithOrganizationResponse>(BFF.auth.loginByOrg(slug), body, {
      timeoutMs: 60_000,
    }),

  /**
   * Rattache explicitement le compte courant comme client du portail
   * org-scoped de sa session. Aucun identifiant d'organisation n'est
   * envoyé par le navigateur.
   */
  joinOrganization: (): Promise<JoinOrganizationResponse> =>
    http.post<JoinOrganizationResponse>(AUTH_BACKEND.joinOrganization, {}),

  // ══════════════════════════════════════════════════════════════════════════
  // ME / PROFILE (direct backend — session déjà posée par login)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/me` (direct) — profil de l'utilisateur courant.
   *
   * ⚠️ **Session requise** — 401 `auth.session_required` sinon.
   *
   * ⚠️ **Usage** — appelé juste après `login()` pour hydrater
   *    `useAuth().user` côté client (évite le flash `organizations: []`).
   *
   * @returns `MeControllerProfileResponse` (= `UserResponse`).
   * @throws `ApiError` — 401 (`auth.session_required`), 500.
   */
  me: (): Promise<MeControllerProfileResponse> =>
    http.get<MeControllerProfileResponse>(AUTH_BACKEND.me),

  /**
   * `GET /v1/me/organizations` (direct) — organisations accessibles.
   *
   * ⚠️ **Un user peut avoir 2 entrées pour la même org** (`kind=staff`
   *    + `kind=customer`). Clé de liste = `(id, kind)`.
   *
   * ⚠️ **`items` peut être vide** — cas normal (compte orphelin, compte
   *    fraîchement créé). Pas une erreur.
   *
   * @returns `MyOrganizationsControllerListResponse` (`{ items }`).
   * @throws `ApiError` — 401 (`auth.session_required`), 500.
   */
  myOrganizations: (): Promise<MyOrganizationsControllerListResponse> =>
    http.get<MyOrganizationsControllerListResponse>(AUTH_BACKEND.myOrganizations),

  /**
   * `GET /v1/me/sessions` (direct) — sessions actives ou toutes les sessions
   * lorsque `includeRevoked=true`.
   *
   * ⚠️ **La session courante est marquée `isCurrent: true`** — porte
   *    l'`expiresAt` à utiliser pour `use-refresh.scheduleRefresh()`.
   *
   * @param query Filtres OpenAPI de la liste des sessions.
   * @returns Sessions avec leurs métadonnées et indicateur `isCurrent`.
   * @throws `ApiError` — 401 (`auth.session_required`), 500.
   */
  mySessions: (
    query: MeControllerListSessionsQuery = {},
  ): Promise<MeControllerListSessionsResponse> =>
    http.get<MeControllerListSessionsResponse>(AUTH_BACKEND.mySessions, { query }),

  /**
   * `DELETE /v1/me/sessions/:id` — révoque une session appartenant au compte.
   *
   * @param id UUID de la session cible.
   * @param body Motif de révocation facultatif, journalisé par le backend.
   * @returns Résultat de la révocation.
   * @throws `ApiError` — 401 si non authentifié; 404 si la session
   *   n'existe pas ou n'appartient pas à l'utilisateur.
   */
  revokeMySession: (
    id: string,
    body: MeControllerRevokeSessionBody = {},
  ): Promise<MeControllerRevokeSessionResponse> =>
    http.delete<MeControllerRevokeSessionResponse>(AUTH_BACKEND.revokeSession(id), { body }),

  /**
   * `DELETE /v1/me/sessions` — déconnecte les autres appareils en révoquant
   * toutes les sessions sauf la session courante.
   *
   * @param body Motif facultatif d'audit.
   * @returns Nombre de sessions révoquées.
   * @throws `ApiError` — 401 si non authentifié.
   */
  revokeAllOtherSessions: (
    body: MeControllerRevokeAllOtherSessionsBody = {},
  ): Promise<MeControllerRevokeAllOtherSessionsResponse> =>
    http.delete<MeControllerRevokeAllOtherSessionsResponse>(AUTH_BACKEND.revokeAllOtherSessions, {
      body,
    }),

  /**
   * `PATCH /v1/me/sessions/current/organization` — choisit l'organisation
   * associée à la session courante; `organizationId: null` la désassocie.
   *
   * @param body Sélection validée par le backend selon les appartenances actives.
   *   Le client HTTP ajoute automatiquement la clé d'idempotence requise.
   * @returns La session courante mise à jour.
   * @throws `ApiError` — 400 si l'organisation est invalide; 401 si non authentifié.
   */
  setCurrentSessionOrganization: (
    body: MeControllerSetCurrentSessionOrganizationBody,
  ): Promise<MeControllerSetCurrentSessionOrganizationResponse> =>
    http.patch<MeControllerSetCurrentSessionOrganizationResponse>(
      AUTH_BACKEND.setCurrentSessionOrganization,
      body,
    ),

  /**
   * `PATCH /v1/me` — met à jour les champs modifiables du profil courant.
   *
   * @param body Champs de profil autorisés par le contrat OpenAPI (`fullName`,
   *   `locale`).
   * @returns Profil utilisateur actualisé.
   * @throws `ApiError` — 400 si le DTO est invalide; 401 si non authentifié.
   */
  updateProfile: (
    body: MeControllerUpdateProfileBody,
  ): Promise<MeControllerUpdateProfileResponse> =>
    http.patch<MeControllerUpdateProfileResponse>(AUTH_BACKEND.updateProfile, body),

  /**
   * `GET /v1/me/platform-permissions` — retourne les permissions provenant
   * exclusivement des rôles plateforme actifs.
   *
   * @returns Permissions plateforme effectives, distinctes des permissions d'organisation.
   * @throws `ApiError` — 401 si la session est absente ou expirée.
   */
  myPlatformPermissions: (): Promise<MeControllerMyPlatformPermissionsResponse> =>
    http.get<MeControllerMyPlatformPermissionsResponse>(AUTH_BACKEND.myPlatformPermissions),

  /**
   * `GET /v1/me/devices` — liste les appareils du compte.
   *
   * @param query Filtres OpenAPI, notamment `includeRevoked` et `platform`.
   * @returns Appareils enrichis avec `isCurrent`, les sessions actives et l'ancienneté.
   * @throws `ApiError` — 401 si non authentifié; 400 si le filtre est invalide.
   */
  listDevices: (query: DevicesControllerListQuery = {}): Promise<DevicesControllerListResponse> =>
    http.get<DevicesControllerListResponse>(AUTH_BACKEND.myDevices, { query }),

  /**
   * `POST /v1/me/devices` — enregistre un nouvel appareil.
   *
   * La plateforme est immuable après création. Le jeton push, si fourni,
   * doit être une référence opaque et jamais le jeton en clair.
   *
   * @param body Identité et configuration initiale de l'appareil.
   * @returns Appareil créé (HTTP 201).
   * @throws `ApiError` — 400 si le DTO est invalide; 401 si non authentifié;
   *   409/422 si la limite d'appareils est atteinte ou l'enregistrement refusé.
   */
  registerDevice: (
    body: DevicesControllerRegisterBody,
  ): Promise<DevicesControllerRegisterResponse> =>
    http.post<DevicesControllerRegisterResponse>(AUTH_BACKEND.myDevices, body),

  /**
   * `PATCH /v1/me/devices/:id` — modifie le libellé, la version ou la
   * référence push d'un appareil appartenant au compte.
   *
   * @param id UUID de l'appareil.
   * @param body Champs de configuration partiels.
   * @returns Appareil actualisé.
   * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
   *   404 si l'appareil n'appartient pas au compte.
   */
  updateDevice: (
    id: string,
    body: DevicesControllerUpdateBody,
  ): Promise<DevicesControllerUpdateResponse> =>
    http.patch<DevicesControllerUpdateResponse>(AUTH_BACKEND.updateDevice(id), body),

  /**
   * `POST /v1/me/devices/:id/heartbeat` — enregistre l'activité d'un appareil.
   *
   * Le backend limite la mise à jour de `lastSeenAt` à une fois par minute.
   *
   * @param id UUID de l'appareil.
   * @param body Version applicative facultative.
   * @returns État actualisé de l'appareil.
   * @throws `ApiError` — 401 sans session; 404 si l'appareil n'appartient pas au compte.
   */
  heartbeatDevice: (
    id: string,
    body: DevicesControllerHeartbeatBody = {},
  ): Promise<DevicesControllerHeartbeatResponse> =>
    http.post<DevicesControllerHeartbeatResponse>(AUTH_BACKEND.heartbeatDevice(id), body),

  /**
   * `DELETE /v1/me/devices/:id` — révoque un appareil ainsi que ses sessions
   * actives dans une opération atomique.
   *
   * @param id UUID de l'appareil.
   * @param body Motif facultatif de révocation.
   * @returns Résultat et compte des ressources révoquées.
   * @throws `ApiError` — 401 sans session; 404 si l'appareil n'appartient pas au compte.
   */
  revokeDevice: (
    id: string,
    body: DevicesControllerRevokeBody = {},
  ): Promise<DevicesControllerRevokeResponse> =>
    http.delete<DevicesControllerRevokeResponse>(AUTH_BACKEND.revokeDevice(id), { body }),

  /**
   * `DELETE /v1/me/devices` — révoque tous les autres appareils et leurs
   * sessions, en conservant l'appareil de la session courante.
   *
   * Le backend exige que la session courante soit associée à un appareil.
   *
   * @param body Motif facultatif de révocation.
   * @returns Nombre d'appareils et de sessions révoqués.
   * @throws `ApiError` — 401 sans session; erreur métier si aucun appareil courant.
   */
  revokeAllOtherDevices: (
    body: DevicesControllerRevokeAllExceptCurrentBody = {},
  ): Promise<DevicesControllerRevokeAllExceptCurrentResponse> =>
    http.delete<DevicesControllerRevokeAllExceptCurrentResponse>(AUTH_BACKEND.myDevices, {
      body,
    }),

  /**
   * `GET /v1/me/consents` — charge le statut et l'historique des consentements.
   *
   * @returns Un élément par type de consentement avec version courante,
   *   dernière version acceptée et historique.
   * @throws `ApiError` — 401 si non authentifié.
   */
  myConsents: (): Promise<UserConsentsControllerListResponse> =>
    http.get<UserConsentsControllerListResponse>(AUTH_BACKEND.myConsents),

  /**
   * `POST /v1/me/consents` — enregistre l'acceptation d'une version de document.
   *
   * La requête est idempotente pour une même paire consentement/version.
   *
   * @param body Type de consentement et version présentée à l'utilisateur.
   * @returns Enregistrement et indicateur `idempotent`.
   * @throws `ApiError` — 400 si le type ou le DTO est invalide; 401 sans session;
   *   422 si la version ne correspond pas à celle attendue par le backend.
   */
  recordConsent: (
    body: UserConsentsControllerRecordBody,
  ): Promise<UserConsentsControllerRecordResponse> =>
    http.post<UserConsentsControllerRecordResponse>(AUTH_BACKEND.myConsents, body),

  // ══════════════════════════════════════════════════════════════════════════
  // ME / PROFILE (direct backend — session déjà posée par login)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/me/permissions?organizationId=X` (direct) — permissions
   * effectives dans une organisation ciblée.
   *
   * **Session requise** — 401 `auth.session_required` sinon.
   *
   * ⚠️ **`organizationId` OBLIGATOIRE** — sans lui, 400 Zod. Un
   *    utilisateur peut appartenir à N orgs → N appels (voir
   *    `use-login` / `use-mfa-challenge` qui agrègent l'union).
   *
   * ⚠️ **Fail-closed** — org inconnue / fermée / hors périmètre RLS →
   *    `200 { permissions: [] }` (PAS 404). Ne pas révéler l'existence
   *    d'une org tierce.
   *
   * ⚠️ **Réponse = `{ permissions: string[] }`** — filtrer via
   *    `isPermission()` avant d'alimenter un `Set<PermissionCode>`.
   *
   * @param organizationId - UUID de l'organisation cible.
   * @returns `{ permissions: string[] }` — `[]` si aucune perm.
   * @throws `ApiError` — 400 (query invalide), 401
   *         (`auth.session_required`), 500.
   */
  myPermissions: (organizationId: string): Promise<MeControllerMyPermissionsResponse> =>
    http.get<MeControllerMyPermissionsResponse>(
      `${AUTH_BACKEND.myPermissions}?organizationId=${encodeURIComponent(organizationId)}`,
    ),

  // ══════════════════════════════════════════════════════════════════════════
  // PASSWORD (direct backend — session requise)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `PATCH /v1/me/password` (direct) — change ou définit le mot de passe.
   *
   * **2 modes automatiques** :
   *   - **SET** — compte OAuth-only (`password_hash IS NULL`) :
   *     `currentPassword` OMIS ;
   *   - **CHANGE** — compte avec password : `currentPassword` REQUIS.
   *
   * ⚠️ **Révoque les autres sessions** — la session courante est
   *    préservée. Sécurité après compromission suspectée.
   *
   * ⚠️ **Débloque l'unlink** — un utilisateur OAuth-only qui reçoit
   *    422 `oauth.last_auth_method` doit d'abord définir un mot de
   *    passe via cet endpoint.
   *
   * @param body `{ currentPassword?, newPassword }`.
   * @returns `ChangePasswordResponse` — `{ ok, wasFirstPassword,
   *          sessionsRevoked }`.
   * @throws `ApiError` — 400 (`auth.password_weak`,
   *         `auth.password_change_invalid`, `auth.password_change_required`),
   *         401 (`auth.invalid_credentials`).
   */
  changePassword: (body: ChangePasswordRequest): Promise<ChangePasswordResponse> =>
    http.patch<ChangePasswordResponse>(AUTH_BACKEND.changePassword, body),

  // ══════════════════════════════════════════════════════════════════════════
  // REGISTER (direct backend — pas de cookie)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /v1/auth/register` (direct) — inscription générique.
   *
   * ⚠️ **Pas de cookie** — compte en `pending_verification`. Le client
   *    doit `Verify` puis `login`.
   *
   * @param body `{ fullName, email?, phoneE164?, password, locale, acceptedConsents }`.
   * @returns `RegisterResponse` (`{ user, challenges? }`).
   * @throws `ApiError` — 409 (`auth.email_taken`, `auth.phone_taken`),
   *         422 (`auth.consent_required`, `auth.password_weak`).
   */
  register: (body: RegisterRequest): Promise<RegisterResponse> =>
    http.post<RegisterResponse>(AUTH_BACKEND.register, body, {
      timeoutMs: 60_000,
      suppressBackendUnavailableNotification: true,
    }),

  /**
   * `POST /v1/auth/register/:slug` (direct) — inscription org-scoped.
   *
   * Crée le compte + une `business_party` liée à l'org
   * (`is_customer: true`, `signup_source: 'landing'`).
   *
   * ⚠️ **Pas de cookie** — compte reste `pending_verification`.
   *
   * @param slug Slug d'organisation.
   * @param body Même forme que `register()`.
   * @returns `RegisterForOrgResponse` — `RegisterResponse` étendu avec
   *          `organization` + `businessPartyId`.
   * @throws `ApiError` — 404 (`marketplace.organization_not_found`),
   *         409, 422.
   */
  registerByOrg: (slug: string, body: RegisterRequest): Promise<RegisterForOrgResponse> =>
    http.post<RegisterForOrgResponse>(AUTH_BACKEND.registerByOrg(slug), body, {
      timeoutMs: 60_000,
      suppressBackendUnavailableNotification: true,
    }),

  // ══════════════════════════════════════════════════════════════════════════
  // MFA FACTORS (direct backend — session requise)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/me/mfa/factors` (direct) — liste les facteurs MFA.
   *
   * ⚠️ **`kind: 'totp'` uniquement aujourd'hui** — les champs `sms`,
   *    `email`, `webauthn` sont réservés au contrat mais pas encore
   *    implémentés côté backend. Filtrer si besoin.
   *
   * @param query Filtres OpenAPI; `includeRevoked` inclut les facteurs révoqués.
   * @returns `MfaFactorResponseDto[]` — `[]` si aucun facteur.
   * @throws `ApiError` — 401 (`auth.session_required`).
   */
  mfaFactors: (
    query: MfaFactorsControllerListQuery = {},
  ): Promise<MfaFactorsControllerListResponse> =>
    http.get<MfaFactorsControllerListResponse>(AUTH_BACKEND.mfaFactors, { query }),

  /**
   * `POST /v1/me/mfa/factors` (direct) — enrôle un facteur TOTP en
   * statut `pending`. Retourne le facteur, le secret, l'URI otpauth et
   * les codes de secours en clair (une seule fois).
   *
   * ⚠️ **Facteur PENDING** — pas encore actif pour login. Confirmer
   *    via `mfaConfirm(id, { code })` avec un code TOTP généré par
   *    l'authenticator. Les codes de secours sont générés dès
   *    l'enrôlement, mais ne sont présentés au flow qu'après confirmation.
   *
   * @param body `{ friendlyName? }` (optionnel — label user-facing).
   * @returns `EnrollTotpResponseDto`.
   * @throws `ApiError` — 401, 409 (`mfa.already_enrolled` si 1 TOTP
   *         actif max), 500.
   */
  mfaEnroll: (body: EnrollTotpRequest = {}): Promise<EnrollTotpResponseDto> =>
    http.post<EnrollTotpResponseDto>(AUTH_BACKEND.mfaEnroll, body),

  /**
   * `POST /v1/me/mfa/factors/:id/confirm` (direct) — valide le premier
   * code TOTP et active le facteur.
   *
   * @param id UUID du facteur à confirmer.
   * @param body `{ code }` (code TOTP à 6 chiffres).
   * @returns `MfaFactorResponseDto`.
   * @throws `ApiError` — 400 (`mfa.invalid_code`), 401, 404
   *         (`mfa.factor_not_found`), 409 (`mfa.already_confirmed`).
   */
  mfaConfirm: (
    id: string,
    body: ConfirmTotpRequest,
  ): Promise<MfaFactorResponseDto & { recoveryCodes: string[] }> =>
    http.post<MfaFactorResponseDto & { recoveryCodes: string[] }>(
      AUTH_BACKEND.mfaConfirm(id),
      body,
    ),

  /**
   * `DELETE /v1/me/mfa/factors/:id` (direct) — révoque un facteur
   * MFA. **Idempotent** — 200 si déjà révoqué (`revoked: false`).
   *
   * ⚠️ **Anti-lockout** — refuse 422 `mfa.last_factor` si c'est le
   *    SEUL facteur et que le compte n'a pas de mot de passe (OAuth-only).
   *
   * @param id UUID du facteur à révoquer.
   * @param body `{ reason? }` (optionnel — audit).
   * @returns `{ ok: true, revoked: boolean }`.
   * @throws `ApiError` — 401, 404 (`mfa.factor_not_found`), 422
   *         (`mfa.last_factor`).
   */
  revokeMfaFactor: (id: string, body: RevokeMfaFactorRequest = {}): Promise<MfaFactorResponseDto> =>
    http.delete<MfaFactorResponseDto>(AUTH_BACKEND.revokeMfaFactor(id), {
      body,
    }),

  /**
   * `GET /v1/me/mfa/recovery-codes` (direct) — métadonnées des codes
   * de secours (count, lastRegeneratedAt) — **PAS les codes eux-mêmes**
   * (hashed en DB).
   *
   * @returns `RecoveryCodesListResponseDto`.
   * @throws `ApiError` — 401, 404 (`mfa.no_recovery_codes`).
   */
  listRecoveryCodes: (): Promise<RecoveryCodesListResponseDto> =>
    http.get<RecoveryCodesListResponseDto>(AUTH_BACKEND.recoveryCodes),

  /**
   * `POST /v1/me/mfa/recovery-codes` (direct) — régénère les codes
   * de secours (10 codes par défaut, TTL configurable).
   *
   * ⚠️ **Invalide les ANCIENS codes** — l'utilisateur DOIT re-sauvegarder
   *    les nouveaux. Le backend ne renvoie les codes EN CLAIR qu'UNE
   *    SEULE FOIS (cette réponse).
   *
   * @param body `{ reason? }` (optionnel — audit).
   * @returns `RegenerateRecoveryCodesResponseDto` — `{ codes: string[] }`.
   * @throws `ApiError` — 401, 422 (`mfa.not_enrolled` si aucun TOTP
   *         confirmé).
   */
  regenerateRecoveryCodes: (
    body: RegenerateRecoveryCodesRequest = {},
  ): Promise<RegenerateRecoveryCodesResponseDto> =>
    http.post<RegenerateRecoveryCodesResponseDto>(AUTH_BACKEND.regenerateRecoveryCodes, body),

  // ══════════════════════════════════════════════════════════════════════════
  // MFA CHALLENGE (BFF — pose cookie)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /api/auth/mfa/challenge` (BFF) — finalise le login MFA.
   *
   * Consomme le `challengeToken` (reçu dans le 401 `auth.mfa_required`)
   * + un code TOTP OU recovery. **Aucune re-validation du mot de passe**.
   *
   * **Succès (200)** : cookie `guc_session` posé + `{ session }`.
   *
   * ⚠️ **Pas d'organisations dans la réponse** — appeler `authApi.me()`
   *    + `authApi.myOrganizations()` après (voir
   *    `use-mfa-challenge.ts`).
   *
   * @param body `{ challengeToken, totpCode }` OU
   *             `{ challengeToken, recoveryCode }`.
   * @returns `MfaChallengeResponse` (`{ session }`).
   * @throws `ApiError` — 401 (`auth.mfa_challenge_expired`,
   *         `auth.mfa_challenge_invalid`, `auth.mfa_challenge_too_many_attempts`,
   *         `auth.mfa_invalid`, `auth.mfa_challenge_fingerprint_mismatch`),
   *         403 (`auth.user_locked`, `auth.user_disabled`).
   */
  mfaChallenge: (body: MfaChallengeRequest): Promise<MfaChallengeResponse> =>
    http.post<MfaChallengeResponse>(BFF.auth.mfaChallenge, body),

  // ══════════════════════════════════════════════════════════════════════════
  // REFRESH (BFF — rotation du cookie `guc_session`)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /api/auth/refresh` (BFF) — rotation silencieuse de la session.
   *
   * **Succès (200)** : cookie `guc_session` ROTÉ + `RefreshSessionResponse`.
   *
   * ⚠️ **Session requise** — 401 `auth.session_required` sinon. Le
   *    hook `use-refresh` redirige vers `/login` dans ce cas.
   *
   * ⚠️ **Impact multi-onglets** — la rotation invalide l'ancien token.
   *    Orchestrer via leader-election (voir `use-refresh.ts`).
   *
   * @returns `RefreshSessionResponse` (`{ session }`).
   * @throws `ApiError` — 401 (`auth.session_required`), 502, 500.
   */
  refresh: (): Promise<RefreshSessionResponse> =>
    http.post<RefreshSessionResponse>(BFF.auth.refresh),

  // ══════════════════════════════════════════════════════════════════════════
  // LOGOUT (BFF — efface cookie)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /api/auth/logout` (BFF) — déconnexion.
   *
   * Révoque la session côté backend ET efface le cookie `guc_session`.
   * **Idempotent** — 200 même si déjà révoquée (`revoked: false`).
   *
   * @param body `{ reason? }` (optionnel — audit).
   * @returns `LogoutResponse` (`{ revoked }`).
   * @throws `ApiError` — 401 (`auth.session_required`).
   */
  logout: (body?: LogoutRequest): Promise<LogoutResponse> =>
    http.post<LogoutResponse>(BFF.auth.logout, body),

  // ══════════════════════════════════════════════════════════════════════════
  // VERIFY CONTACT (direct backend — pas de cookie)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /v1/auth/verify` (direct) — valide un code OTP.
   *
   * Consomme le challenge `signup` / `contact_change`. **Ne crée PAS de
   * session** — le client doit `login` après.
   *
   * ⚠️ **Anti-énumération** — email/téléphone inconnu → même erreur
   *    `auth.challenge_invalid` qu'un code faux.
   *
   * @param body `{ email?, phoneE164?, code }` (XOR email/phone).
   * @returns `VerifyResponse`.
   * @throws `ApiError` — 400 (`auth.challenge_invalid`,
   *         `auth.challenge_expired`, `auth.challenge_attempts_exceeded`,
   *         `auth.challenge_wrong_purpose`).
   */
  Verify: (body: VerifyRequest): Promise<VerifyResponse> =>
    http.post<VerifyResponse>(AUTH_BACKEND.Verify, body),

  /**
   * `POST /v1/auth/verify/link` (direct) — valide le compte
   * via le token HMAC à usage unique du lien `/verify?token=…`.
   *
   * Diffère de `Verify()` : aucun code OTP ni session n'est
   * nécessaire. Le token prouve la possession du lien ; le challenge
   * signup est consommé atomiquement.
   *
   * ⚠️ Le token est visible dans l'historique et le referer ; il est
   *    toutefois lié au challenge signup, à usage unique et valide
   *    pendant 10 minutes.
   *
   * @param body — `{ token: string }` extrait de `?token=…`.
   * @returns `VerifyLinkResponse` — le résultat de vérification, avec
   *   `passwordSetup` si le lien sert à définir le premier mot de passe.
   * @throws `ApiError` — 400 (`auth.challenge_invalid`).
   */
  VerifyLink: (body: AuthVerificationLinkRequest): Promise<VerifyLinkResponse> =>
    http.post<VerifyLinkResponse>(AUTH_BACKEND.VerifyLink, body),

  /**
   * `POST /v1/auth/verify/resend` — renvoie un nouveau code
   * `signup` pour un contact en attente.
   *
   * Endpoint backend implémenté; le flow de vérification utilise ce
   * hook pour obtenir un nouveau code.
   *
   * @param body `{ email? , phoneE164? }` (XOR).
   * @returns `{ ok: true, resendAvailableAt: string }` — nouvelle
   *          valeur du cooldown.
   * @throws `ApiError` — 400 (XOR), 404 (`auth.no_active_challenge`),
   *         429 (`auth.resend_too_early`), 5xx.
   */
  VerifyResend: (body: VerifyResendRequest): Promise<VerifyResendResponse> =>
    http.post<VerifyResendResponse>(AUTH_BACKEND.VerifyResend, body),

  // ══════════════════════════════════════════════════════════════════════════
  // PASSWORD RESET (direct backend — pas de cookie)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /v1/auth/password-reset/request` (direct) — demande reset.
   *
   * **Anti-énumération stricte** — toujours 200 avec la même forme et
   * les échéances du code et du cooldown. Un compte en attente reçoit
   * d’abord un code de vérification de contact.
   *
   * @param body `{ email?, phoneE164? }` (XOR email/phone).
   * @returns `PasswordResetRequestResponse` avec `challengeExpiresAt`
   *   et `resendAvailableAt`.
   */
  passwordResetRequest: (body: PasswordResetRequest): Promise<PasswordResetRequestResponse> =>
    http.post<PasswordResetRequestResponse>(AUTH_BACKEND.passwordResetRequest, body),

  /**
   * Consulte l'événement de validation associé au watchId opaque retourné
   * par la demande de code. La réponse ne contient que `{ verified }`.
   */
  verificationLinkStatus: (body: { watchId: string }): Promise<{ verified: boolean }> =>
    http.post<{ verified: boolean }>(AUTH_BACKEND.verificationLinkStatus, body),

  /**
   * `POST /v1/auth/password-reset/resend-code` — renvoie un nouveau
   * code de vérification si le compte est en attente, ou un code
   * `password_reset` si le compte actif et le contact sont vérifiés.
   *
   * Anti-énumération : 200 `{ ok: true }` même si aucun challenge
   * actif n'existe ou pendant le cooldown silencieux.
   *
   * @param body `{ email? , phoneE164? }` (XOR).
   * @returns `{ ok: true, challengeExpiresAt, resendAvailableAt }`.
   * @throws `ApiError` — 400 (XOR), 5xx.
   */
  passwordResetResend: (body: PasswordResetRequest): Promise<PasswordResetResendResponse> =>
    http.post<PasswordResetResendResponse>(AUTH_BACKEND.passwordResetResend, body),

  /**
   * `POST /v1/auth/password-reset/verify-code` (direct) — **étape 2**
   * du flow reset.
   *
   * Vérifie le code à 6 chiffres reçu à l'étape 1 et retourne un
   * `resetToken` (HMAC signé, TTL 10 min). **Ne modifie PAS le mot
   * de passe** — la modification est l'affaire de `passwordResetConfirm`
   * (étape 3).
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un 2ᵉ appel avec le même code
   *    échoue. Le client DOIT conserver le `resetToken` retourné.
   *
   * ⚠️ **Anti-énumération stricte** — compte inconnu, code faux,
   *    challenge expiré/composé renvoient tous
   *    `400 auth.challenge_invalid` (même forme).
   *
   * @param body `{ email?, phoneE164?, code }` (XOR email/phone).
   * @returns `{ ok: true, resetToken, expiresAt }`.
   * @throws `ApiError` — 400 (`auth.challenge_invalid`,
   *         `auth.challenge_attempts_exceeded`,
   *         `auth.challenge_wrong_purpose`), 5xx.
   */
  passwordResetVerifyCode: (
    body: PasswordResetVerifyCodeRequest,
  ): Promise<PasswordResetVerifyCodeResponse> =>
    http.post<PasswordResetVerifyCodeResponse>(AUTH_BACKEND.passwordResetVerifyCode, body),

  /**
   * `POST /v1/auth/password-reset/verify-link` (direct) — vérifie le
   * token HMAC cliqué depuis le mail `password-reset-link` et
   * retourne un `resetToken` à utiliser à l'étape 3.
   *
   * **Séquence complète** :
   *   1. Étape 1bis (backend) — mail `password-reset-link` envoyé au
   *      user avec `{{resetUrl}}` = `/{locale}/password/reset/link?token=…`.
   *   2. **Ce endpoint** — consomme le token, émet le `resetToken`.
   *   3. Étape 3 — `passwordResetConfirm({ resetToken, newPassword })`.
   *
   * ⚠️ **Différence avec `passwordResetVerifyCode`** :
   *      - `passwordResetVerifyCode` — le user TAPE le code 6 chiffres
   *        (form `/password/reset`).
   *      - `passwordResetVerifyLink` — le user CLIQUE le lien du mail
   *        (page `/password/reset/link?token=…`). Le token est déjà
   *        dans l'URL, pas de form.
   *
   * ⚠️ **Consomme le challenge** — un rejeu du même token échoue
   *    (`auth.challenge_invalid`). Le frontend doit immédiatement
   *    utiliser le `resetToken` retourné (store session + redirect).
   *
   * ⚠️ **Anti-énumération** — token invalide, expiré, déjà consommé,
   *    ou purpose incorrect → tous `400 auth.challenge_invalid`.
   *    Aucun message ne doit distinguer les cas (défense contre le
   *    timing / l'oracle).
   *
   * ⚠️ **`retry: 0`** côté React Query (configuré dans le hook) — le
   *    token est single-use. Un retry après succès échouerait à
   *    cause de la consommation.
   *
   * @param body — `{ token: string }` (extrait du query `?token=…`).
   * @returns `{ ok: true, resetToken, expiresAt }` — même shape que
   *          `passwordResetVerifyCode`, prêt à transmettre à
   *          `passwordResetConfirm`.
   * @throws `ApiError` — 400 (`auth.challenge_invalid`,
   *   `auth.challenge_attempts_exceeded`, `auth.challenge_wrong_purpose`),
   *   5xx.
   */
  passwordResetVerifyLink: (
    body: AuthVerificationLinkRequest,
  ): Promise<PasswordResetVerifyCodeResponse> =>
    http.post<PasswordResetVerifyCodeResponse>(AUTH_BACKEND.passwordResetVerifyLink, body),

  /**
   * `POST /v1/auth/password-reset/confirm` (direct) — applique reset.
   *
   * Vérifie le code + politique sur `newPassword`.
   * **Révoque TOUTES les sessions** côté backend.
   *
   * @param body `{ email?, phoneE164?, code, newPassword }`.
   * @returns `PasswordResetConfirmResponse` (`{ ok: true }`).
   * @throws `ApiError` — 400 (`auth.challenge_invalid`,
   *         `auth.password_weak`).
   */
  passwordResetConfirm: (
    body: PasswordResetConfirmRequest,
  ): Promise<PasswordResetConfirmResponse> =>
    http.post<PasswordResetConfirmResponse>(AUTH_BACKEND.passwordResetConfirm, body),

  // ══════════════════════════════════════════════════════════════════════════
  // CONTACT CHANGE (email / phone) — 3 étapes + cancel
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /v1/me/contact-change/request` (direct) — **étape 1**.
   *
   * Demande de changement d'email ou de téléphone. Envoie un code
   * 6 chiffres au nouveau contact + une notification à l'ancien email
   * (lien `cancelUrl` 24 h). Le changement n'est PAS encore effectif —
   * il faut passer par `VerifyContactChange` (Mode A) ou
   * `verifyContactChangeByToken` (Mode B).
   *
   * ⚠️ **Session requise** — 401 `auth.session_required` sinon.
   *
   * ⚠️ **`currentPassword`** — requis si le compte a un password
   *    (mode CHANGE), interdit sur compte OAuth-only (mode SET).
   *    Un password incorrect renvoie 401 `auth.invalid_credentials`.
   *
   * ⚠️ **Unicité re-vérifiée** — 409 `auth.email_taken` /
   *    `auth.phone_taken` si la valeur est déjà utilisée par un autre
   *    compte (même course résolue par contrainte UNIQUE backend).
   *
   * @param body — discriminated union sur `channel` :
   *   - `{ channel: 'email', newEmail: string, currentPassword?: string }`
   *   - `{ channel: 'phone', newPhoneE164: string, currentPassword?: string }`
   * @returns `{ ok: true, channel, expiresAt, resendAvailableAt }`.
   * @throws `ApiError` — 400 (`auth.password_required`,
   *         `auth.password_unexpected`, `auth.contact_unchanged`,
   *         `auth.contact_value_missing`), 401 (`auth.invalid_credentials`),
   *         409 (`auth.email_taken`, `auth.phone_taken`), 500.
   */
  requestContactChange: (
    body: RequestContactChangeRequest,
  ): Promise<RequestContactChangeResponse> =>
    http.post<RequestContactChangeResponse>(AUTH_BACKEND.requestContactChange, body),

  /**
   * `POST /v1/me/contact-change/verify` (direct) — **étape 2, Mode A**.
   *
   * Vérifie le code 6 chiffres reçu au nouveau contact ET applique
   * EFFECTIVEMENT le changement. Révoque les AUTRES sessions — la
   * session courante est préservée (le user est déjà authentifié sur
   * ce device de confiance).
   *
   * ⚠️ **Session requise** — 401 `auth.session_required` sinon.
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un rejeu du même code échoue
   *    avec `auth.challenge_invalid`. Le user doit refaire une demande
   *    (`requestContactChange`).
   *
   * ⚠️ **Anti-énumération** — `challenge_invalid`, `challenge_expired`,
   *    `challenge_wrong_purpose` renvoient tous `auth.challenge_invalid`.
   *
   * ⚠️ **Ne PAS envoyer `changeToken`** — cet endpoint (Mode A) exige
   *    `code`. Le Mode B est `verifyContactChangeByToken`.
   *
   * @param body — `{ code: string }` (6 chiffres). Le champ `changeToken`
   *   doit être OMIS.
   * @returns `{ ok: true, channel, newValue, changedAt }`.
   * @throws `ApiError` — 400 (`auth.challenge_invalid`,
   *         `auth.challenge_attempts_exceeded`), 401
   *         (`auth.session_required`), 500.
   */
  verifyContactChange: (body: VerifyContactChangeRequest): Promise<VerifyContactChangeResponse> =>
    http.post<VerifyContactChangeResponse>(AUTH_BACKEND.verifyContactChange, body),

  /**
   * `POST /v1/auth/contact-change/verify` (direct) — **étape 2, Mode B**
   * (token, `@Public`).
   *
   * Vérifie le `changeToken` HMAC cliqué depuis le mail
   * `email-change-verify` (ou SMS). Révoque **TOUTES** les sessions —
   * le device qui clique n'est pas authentifié, toutes les sessions
   * sont suspectes (compromission potentielle). Re-login requis.
   *
   * ⚠️ **Aucune session requise** — endpoint `@Public`. Le token HMAC
   *    (TTL 15 min, signé) est la preuve d'identité.
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un rejeu du même token échoue
   *    avec `auth.challenge_invalid`.
   *
   * ⚠️ **Anti-énumération** — token invalide/expiré/purpose incorrect
   *    → `auth.change_token_invalid`. Challenge consommé/expiré/mismatch
   *    → `auth.challenge_invalid`.
   *
   * ⚠️ **Ne PAS envoyer `code`** — cet endpoint (Mode B) exige
   *    `changeToken`. Le Mode A est `verifyContactChange`.
   *
   * @param body — `{ changeToken: string }`. Le champ `code` doit être OMIS.
   * @returns `{ ok: true, channel, newValue, changedAt }`.
   * @throws `ApiError` — 400 (`auth.change_token_invalid`,
   *         `auth.challenge_invalid`), 500.
   */
  verifyContactChangeByToken: (
    body: VerifyContactChangeRequest,
  ): Promise<VerifyContactChangeResponse> =>
    http.post<VerifyContactChangeResponse>(AUTH_BACKEND.verifyContactChangeToken, body),

  /**
   * `POST /v1/auth/contact-change/cancel` (direct) — **annulation**
   * (`@Public`).
   *
   * Annule un changement en attente via le `cancelToken` cliqué depuis
   * le mail de notification envoyé à l'ANCIEN contact
   * (`email-change-notify` / `phone-change-notify`).
   *
   * ⚠️ **Idempotent** — un rejeu du même token OU un clic après
   *    expiration renvoie `{ ok: true, cancelled: false }` (200 OK,
   *    pas d'erreur). L'utilisateur ne doit PAS voir un message
   *    d'erreur pour une annulation déjà effective ou expirée.
   *
   * ⚠️ **Seul cas d'erreur** — `auth.cancel_token_invalid` (token
   *    corrompu / expiré / purpose incorrect) → 400.
   *
   * ⚠️ **Pas de notification post-annulation** — le user qui vient
   *    d'annuler SAIT qu'il a annulé (page de confirmation).
   *
   * @param body — `{ cancelToken: string }`.
   * @returns `{ ok: true, cancelled: boolean }` — `cancelled: true`
   *   si un changement a été annulé, `false` sinon.
   * @throws `ApiError` — 400 (`auth.cancel_token_invalid`).
   */
  cancelContactChange: (body: CancelContactChangeRequest): Promise<CancelContactChangeResponse> =>
    http.post<CancelContactChangeResponse>(AUTH_BACKEND.cancelContactChange, body),

  // ══════════════════════════════════════════════════════════════════════════
  // OAUTH (mixte — URL redirect / JSON popup / direct link-unlink-list)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Construit l'URL BFF d'autorisation OAuth LOGIN — à passer à
   * `window.location.href` (browser redirect, PAS un fetch).
   *
   * ⚠️ **Ne PAS utiliser `http`** — le flow login est une navigation
   *    browser (le navigateur suit les 302 du provider et du backend).
   *    Utiliser `http.get` ne suivrait PAS la redirection comme une
   *    navigation réelle.
   *
   * ⚠️ **Différent de `oauthAuthorizeJson()`** :
   *      - `oauthAuthorizeUrl()` — URL BFF, redirect plein écran,
   *        crée/persiste le device cookie puis initie le flow login ;
   *      - `oauthAuthorizeJson()` — objet JSON, popup, session
   *        requise, flow link.
   *
   * @param provider Nom du provider (`'google' | 'facebook' | 'apple'`).
   * @param opts Optionnel — `{ org?: string }` pour login org-scoped.
   * @returns URL BFF relative (`/api/auth/oauth/google`).
   *
   * @example
   *   <button onClick={() => {
   *     window.location.href = authApi.oauthAuthorizeUrl('google');
   *   }}>
   *     Se connecter avec Google
   *   </button>
   */
  oauthAuthorizeUrl: (
    provider: OAuthIdentityResponseProvider,
    opts: OAuthAuthorizeOptions = {},
  ): string => {
    const path = BFF.auth.oauthAuthorize(provider);
    const query = new URLSearchParams();
    if (opts.org) query.set('org', opts.org);
    if (opts.locale) query.set('locale', opts.locale);
    const search = query.toString();
    return search ? `${path}?${search}` : path;
  },

  /**
   * `POST /v1/me/oauth/:provider/authorize` (direct) — génère
   * `{ authorizationUrl, state }` pour le flow **link popup**.
   *
   * ⚠️ **Différent de `oauthAuthorizeUrl()`** — celui-ci retourne une
   *    paire `{ url, state }` que le frontend gère lui-même dans une
   *    popup (`window.open(url)`) avec postMessage au callback.
   *
   * ⚠️ **POST, pas GET** — la génération de state crée un nonce Redis
   *    (side effect), donc non-idempotent.
   *
   * ⚠️ **Session requise** — endpoint `SessionGuard`.
   *
   * @param provider Nom du provider cible.
   * @returns `OAuthAuthorizeJsonResponse` — `{ authorizationUrl, state }`.
   * @throws `ApiError` — 401 (`auth.session_required`), 404
   *         (`oauth.provider_unknown`, `oauth.provider_disabled`).
   */
  oauthAuthorizeJson: (
    provider: OAuthIdentityResponseProvider,
  ): Promise<OAuthAuthorizationResponse> =>
    http.post<OAuthAuthorizationResponse>(AUTH_BACKEND.oauthAuthorizeJson(provider)),

  /**
   * `POST /v1/auth/oauth/:provider/link` (direct) — lie un provider.
   *
   * **Session requise** — le client doit être authentifié. Utilise le
   * flow SPA popup (voir `use-oauth-link.ts`).
   *
   * ⚠️ **Anti-CSRF strict** — `state.userId` doit matcher `ctx.userId`.
   *    Refus 403 `oauth.state_user_mismatch` sinon.
   *
   * @param provider Nom du provider.
   * @param body `{ code, state }`.
   * @returns `OAuthLinkResponse` (`{ linked: true, identity }`).
   * @throws `ApiError` — 401, 403, 409 (`oauth.already_linked`,
   *         `oauth.identity_linked_elsewhere`), 502, 503.
   */
  oauthLink: (
    provider: OAuthIdentityResponseProvider,
    body: OAuthLinkRequest,
  ): Promise<OAuthLinkResponse> =>
    http.post<OAuthLinkResponse>(AUTH_BACKEND.oauthLink(provider), body),

  /**
   * `DELETE /v1/auth/oauth/:provider/unlink` (direct) — délie un provider.
   *
   * **Session requise**.
   *
   * ⚠️ **Anti-lockout** — refuse 422 `oauth.last_auth_method` si c'est
   *    le dernier moyen d'authentification (OAuth-only + 1 lien).
   *
   * ⚠️ **Idempotence NON garantie** — 404 `oauth.not_linked` si le
   *    lien n'existe pas.
   *
   * @param provider Nom du provider.
   * @param body `{ reason? }` (optionnel).
   * @returns `OAuthUnlinkResponse` (`{ unlinked: true, provider }`).
   * @throws `ApiError` — 401, 404 (`oauth.not_linked`), 422
   *         (`oauth.last_auth_method`).
   */
  oauthUnlink: (
    provider: OAuthIdentityResponseProvider,
    body: OAuthUnlinkRequest,
  ): Promise<OAuthUnlinkResponse> =>
    http.delete<OAuthUnlinkResponse>(AUTH_BACKEND.oauthUnlink(provider), {
      body,
    }),

  /**
   * `GET /v1/me/oauth/identities` (direct) — liste les liens OAuth.
   *
   * **Session requise** — self-service (user-scoped).
   *
   * ⚠️ **`subject` JAMAIS exposé** — anti-fingerprinting cross-service.
   * ⚠️ `includeRevoked` est accepté par le contrat mais ignoré en V1.
   *
   * @param query Filtres OpenAPI des identités liées.
   * @returns Réponse OpenAPI `{ items }` — 0 à 3 identités OAuth.
   * @throws `ApiError` — 401 (`auth.session_required`).
   */
  listOAuthIdentities: (
    query: MeControllerListOAuthIdentitiesQuery = {},
  ): Promise<MeControllerListOAuthIdentitiesResponse> =>
    http.get<MeControllerListOAuthIdentitiesResponse>(AUTH_BACKEND.oauthIdentities, { query }),
} as const;

/** Type union des valeurs de retour (utile pour tests). */
export type AuthApi = typeof authApi;
