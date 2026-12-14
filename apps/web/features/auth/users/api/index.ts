/**
 * Rôle : **Façade API des opérations plateforme sur les comptes** —
 * endpoints `/v1/platform/users/*`. Couvre :
 *
 *   - **CRUD** — liste filtrée, détail, mise à jour partielle.
 *   - **Transitions d'état** — `POST /:id/status` (active / locked /
 *     disabled avec motif audité).
 *   - **Anonymisation RGPD** — `POST /:id/anonymize` (irréversible).
 *   - **Sessions** — liste + détail par compte (`GET /:id/sessions`).
 *   - **Consentements** — état + historique (`GET /:id/consents`).
 *   - **Rôles effectifs** — plateforme + org avec métadonnées
 *     (`GET /:id/permissions`).
 *   - **Appareils** — liste des devices (`GET /:id/devices`).
 *   - **Facteurs MFA** — liste des facteurs (`GET /:id/mfa-factors`).
 *   - **Identités OAuth** — providers liés (`GET /:id/oauth-identities`).
 *
 * ⚠️ **Toutes les routes exigent `PlatformRoleGuard`** — rôle
 *    plateforme actif (`platform_admin` / `rules_validator` /
 *    `support_agent`). Le client HTTP partagé transmet la session
 *    courante ; le backend refuse 403 si le rôle est absent.
 *
 * ⚠️ **Aucune logique métier ici** — la façade construit les chemins
 *    et appelle `http`. Les transitions d'état, l'anonymisation et les
 *    règles RGPD sont validées côté backend. Masquer une action dans
 *    l'UI ne remplace jamais les guards serveur.
 *
 * ⚠️ **Contrats `@workspace/contracts`** — toutes les paires
 *    Body/Query/Response viennent d'OpenAPI. Ne JAMAIS redéfinir un
 *    DTO ici (source de dérive silencieuse).
 *
 * ⚠️ **`platformUsersApi` = façade ressource** — les hooks et
 *    composants consomment `platformUsersApi.list()`,
 *    `platformUsersApi.listDevices()`, etc. Ne PAS exposer les
 *    fonctions individuelles — la façade regroupe permet le
 *    mock/stub en test (`vi.mock('platformUsersApi')`).
 *
 * ⚠️ **`id` UUID non validé côté client** — un UUID malformé
 *    produira un 404 côté API (validation PostgreSQL `$1::uuid`). La
 *    façade ne duplique pas la validation Zod — pattern uniforme
 *    avec les autres ressources plateforme.
 *
 * Dépend de :
 *   - `@/lib/api/client` (`http` — client HTTP partagé, injecte le
 *     cookie de session et normalise les erreurs en `ApiError`)
 *   - `@workspace/contracts` (types OpenAPI : `PlatformUsersController*`)
 *
 * Utilisé par :
 *   - `apps/web/features/auth/users/table/table.tsx`
 *   - `apps/web/features/auth/users/users-action-panel.tsx`
 *   - `apps/web/features/auth/hooks/platform/use-users.ts`
 *   - `apps/web/app/[locale]/(app)/admin/users/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/users/[id]/permissions/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/users/[id]/sessions/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/users/[id]/consents/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/users/[id]/devices/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/users/[id]/mfa-factors/page.tsx`
 *   - `apps/web/app/[locale]/(app)/admin/users/[id]/oauth-identities/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions, user_consents, devices,
 *     mfa_factors, user_identity_providers)
 *   - `0003_organizations_access` (platform_role_assignments)
 *   - `0011_row_level_security` (RLS)
 *   - `0021_rls_supabase_hardening` (RLS Supabase)
 */

import type {
  PlatformUsersControllerAnonymizeBody,
  PlatformUsersControllerAnonymizeResponse,
  PlatformUsersControllerChangeStatusBody,
  PlatformUsersControllerChangeStatusResponse,
  PlatformUsersControllerGetResponse,
  PlatformUsersControllerListQuery,
  PlatformUsersControllerListResponse,
  PlatformUsersControllerListUserConsentsResponse,
  PlatformUsersControllerListUserDevicesQuery,
  PlatformUsersControllerListUserDevicesResponse,
  PlatformUsersControllerListUserMfaFactorsQuery,
  PlatformUsersControllerListUserMfaFactorsResponse,
  PlatformUsersControllerListUserOAuthIdentitiesResponse,
  PlatformUsersControllerListUserPermissionsResponse,
  PlatformUsersControllerListUserSessionsQuery,
  PlatformUsersControllerListUserSessionsResponse,
  PlatformUsersControllerGetUserSessionResponse,
  PlatformUsersControllerUpdateBody,
  PlatformUsersControllerUpdateResponse,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND (constants privées)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Segments d'URL des endpoints `/v1/platform/users/*` — centralisés
 * pour éviter les fautes de frappe et faciliter les tests (un seul
 * point à mocker).
 *
 * ⚠️ **`encodeURIComponent` systématique** — un UUID ne contient pas
 *    de caractère URL-spécial, mais la défense en profondeur coûte
 *    zéro (pas d'impact perf notable).
 */
const PLATFORM_USERS_BACKEND = {
  /** Racine de la ressource. */
  collection: '/v1/platform/users',
  /** Fiche par UUID. */
  byId: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}`,
  /** Transition d'état (active / locked / disabled). */
  status: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/status`,
  /** Anonymisation RGPD (terminal). */
  anonymize: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/anonymize`,
  /** Liste des sessions du compte. */
  sessions: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/sessions`,
  /** Détail d'une session spécifique. */
  session: (id: string, sessionId: string) =>
    `/v1/platform/users/${encodeURIComponent(id)}/sessions/${encodeURIComponent(sessionId)}`,
  /** Consentements du compte. */
  consents: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/consents`,
  /** Rôles effectifs + permissions détaillées. */
  permissions: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/permissions`,
  /** Appareils du compte. */
  devices: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/devices`,
  /** Facteurs MFA du compte. */
  mfaFactors: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/mfa-factors`,
  /** Identités OAuth liées au compte. */
  oauthIdentities: (id: string) => `/v1/platform/users/${encodeURIComponent(id)}/oauth-identities`,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FAÇADE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Façade API des endpoints plateforme de gestion des comptes.
 *
 * ⚠️ **Façade ressource unique** — les consumers importent
 *    `platformUsersApi` (objet global), pas les méthodes
 *    individuelles. Permet le mock en test :
 *    `vi.mock('@/features/auth/users/api', () => ({ platformUsersApi: { list: vi.fn() } }))`.
 *
 * ⚠️ **Fonction flèche comme méthode** — chaque méthode est une
 *    fonction flèche qui appelle `http.*`. Pas de `this` — l'objet est
 *    `as const` et immuable.
 */
export const platformUsersApi = {
  // ══════════════════════════════════════════════════════════════════════════
  // CRUD
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/users` — recherche paginée des utilisateurs
   * globaux.
   *
   * Les utilisateurs ne sont PAS scopés par organisation (table
   * plateforme). Les filtres et la pagination par curseur correspondent
   * au contrat OpenAPI.
   *
   * @param query Filtres (`search`, `status`, `roleCode`,
   *   `roleScopeKind`, `hasEmail`, `hasPhone`, `emailVerified`,
   *   `phoneVerified`, `locale`, `createdAfter`, `createdBefore`) +
   *   pagination (`cursor`, `limit`).
   * @returns Page d'utilisateurs et curseur suivant éventuel
   *   (`nextCursor === null` sur la dernière page).
   * @throws `ApiError` — 400 si les filtres ou le curseur sont
   *   invalides ; 401 sans session ; 403 sans permission plateforme.
   *
   * @example
   *   ```ts
   *   const page = await platformUsersApi.list({ search: 'amina', limit: 20 });
   *   // → { items: [...], nextCursor: 'eyJ...' }
   *   ```
   */
  list: (
    query: PlatformUsersControllerListQuery = {},
  ): Promise<PlatformUsersControllerListResponse> =>
    http.get<PlatformUsersControllerListResponse>(PLATFORM_USERS_BACKEND.collection, { query }),

  /**
   * `GET /v1/platform/users/:id` — fiche complète d'un utilisateur.
   *
   * Les champs sensibles (`password_hash`, `failed_login_count`,
   * `identity_subject`) ne sont PAS exposés par le backend.
   *
   * @param id UUID de l'utilisateur.
   * @returns Fiche utilisateur plateforme.
   * @throws `ApiError` — 401 sans session ; 403 sans permission
   *   plateforme ; 404 si l'utilisateur n'existe pas.
   */
  get: (id: string): Promise<PlatformUsersControllerGetResponse> =>
    http.get<PlatformUsersControllerGetResponse>(PLATFORM_USERS_BACKEND.byId(id)),

  /**
   * `PATCH /v1/platform/users/:id` — modification partielle du profil.
   *
   * Champs modifiables : `fullName`, `email`, `phoneE164`, `locale`.
   * Modifier `email` ou `phoneE164` **invalide la vérification** associée
   * (`*_verified_at → NULL`) — la nouvelle valeur doit être re-vérifiée.
   *
   * @param id UUID de l'utilisateur.
   * @param body Champs modifiables (validés par Zod côté backend).
   * @returns Fiche utilisateur mise à jour.
   * @throws `ApiError` — 400 DTO invalide ; 401 sans session ; 403
   *   sans permission plateforme ; 404 absent ; 409 contact déjà
   *   utilisé par un autre compte.
   */
  update: (
    id: string,
    body: PlatformUsersControllerUpdateBody,
  ): Promise<PlatformUsersControllerUpdateResponse> =>
    http.patch<PlatformUsersControllerUpdateResponse>(PLATFORM_USERS_BACKEND.byId(id), body),

  // ══════════════════════════════════════════════════════════════════════════
  // TRANSITIONS D'ÉTAT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /v1/platform/users/:id/status` — transition d'état.
   *
   * Transitions autorisées :
   *   - `pending_verification` → `active` | `locked` | `disabled` ;
   *   - `active` → `locked` | `disabled` ;
   *   - `locked` → `active` | `disabled` ;
   *   - `disabled` → `active` ;
   *   - `anonymized` → (terminal, aucune transition).
   *
   * Le motif est journalisé dans `audit_events`. La clé
   * d'idempotence est ajoutée automatiquement par le client HTTP
   * (`Idempotency-Key` header).
   *
   * @param id UUID de l'utilisateur.
   * @param body Nouveau statut + motif d'audit (3–500 chars).
   * @returns Utilisateur avec son nouveau statut.
   * @throws `ApiError` — 400 transition invalide ; 401 sans session ;
   *   403 sans permission plateforme ; 404 absent.
   */
  changeStatus: (
    id: string,
    body: PlatformUsersControllerChangeStatusBody,
  ): Promise<PlatformUsersControllerChangeStatusResponse> =>
    http.post<PlatformUsersControllerChangeStatusResponse>(PLATFORM_USERS_BACKEND.status(id), body),

  // ══════════════════════════════════════════════════════════════════════════
  // ANONYMISATION RGPD
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `POST /v1/platform/users/:id/anonymize` — anonymisation RGPD
   * irréversible.
   *
   * Efface `email`, `phone_e164`, `password_hash`, `identity_provider`,
   * `identity_subject` et passe le statut à `anonymized`. La clé
   * d'idempotence est ajoutée automatiquement par le client HTTP —
   * une seconde tentative sur un compte déjà anonymisé est un no-op
   * 200 côté backend.
   *
   * @param id UUID de l'utilisateur.
   * @param body Motif d'anonymisation (audit trail).
   * @returns Résultat de l'anonymisation.
   * @throws `ApiError` — 400 demande invalide ; 401 sans session ;
   *   403 sans permission plateforme ; 404 absent.
   */
  anonymize: (
    id: string,
    body: PlatformUsersControllerAnonymizeBody,
  ): Promise<PlatformUsersControllerAnonymizeResponse> =>
    http.post<PlatformUsersControllerAnonymizeResponse>(PLATFORM_USERS_BACKEND.anonymize(id), body),

  // ══════════════════════════════════════════════════════════════════════════
  // SESSIONS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/users/:id/sessions` — liste les sessions d'un
   * compte.
   *
   * Vue admin en lecture seule. `includeRevoked` permet d'inclure
   * l'historique (audit sécurité). Aucun token ni empreinte de jeton
   * n'est retourné.
   *
   * @param id UUID du compte utilisateur.
   * @param query Filtres OpenAPI (`includeRevoked`).
   * @returns Sessions publiques sans empreinte.
   * @throws `ApiError` — 401 sans session ; 403 sans permission ; 404
   *   si le compte n'existe pas.
   */
  listSessions: (
    id: string,
    query: PlatformUsersControllerListUserSessionsQuery = {},
  ): Promise<PlatformUsersControllerListUserSessionsResponse> =>
    http.get<PlatformUsersControllerListUserSessionsResponse>(PLATFORM_USERS_BACKEND.sessions(id), {
      query,
    }),

  /**
   * `GET /v1/platform/users/:id/sessions/:sessionId` — détail d'une
   * session.
   *
   * Retourne 404 si la session n'appartient pas au compte (défense en
   * profondeur côté backend).
   *
   * @param id UUID du compte propriétaire.
   * @param sessionId UUID de la session.
   * @returns Métadonnées publiques de la session.
   * @throws `ApiError` — 401 sans session ; 403 sans permission ; 404
   *   si la session n'appartient pas au compte.
   */
  getSession: (
    id: string,
    sessionId: string,
  ): Promise<PlatformUsersControllerGetUserSessionResponse> =>
    http.get<PlatformUsersControllerGetUserSessionResponse>(
      PLATFORM_USERS_BACKEND.session(id, sessionId),
    ),

  // ══════════════════════════════════════════════════════════════════════════
  // CONSENTEMENTS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/users/:id/consents` — état et historique des
   * consentements.
   *
   * Table `user_consents` append-only (trigger `reject_mutation`). Vue
   * admin en lecture seule — l'admin ne peut PAS créer ou retirer un
   * consentement à la place de l'utilisateur.
   *
   * @param id UUID du compte utilisateur.
   * @returns État courant calculé + historique complet des événements.
   * @throws `ApiError` — 401 sans session ; 403 sans permission ; 404
   *   si le compte n'existe pas.
   */
  listConsents: (id: string): Promise<PlatformUsersControllerListUserConsentsResponse> =>
    http.get<PlatformUsersControllerListUserConsentsResponse>(PLATFORM_USERS_BACKEND.consents(id)),

  // ══════════════════════════════════════════════════════════════════════════
  // RÔLES EFFECTIFS + PERMISSIONS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/users/:id/permissions` — rôles effectifs
   * (plateforme + organisation) avec permissions détaillées.
   *
   * La réponse inclut :
   *   - les attributions plateforme (`platform_role_assignments`) ;
   *   - les grants organisationnels (`access_grants` via
   *     `organization_memberships`) ;
   *   - les métadonnées d'attribution (auteur, date, motif) ;
   *   - les descriptions des permissions (via `permissions` catalogue).
   *
   * @param id UUID du compte utilisateur.
   * @returns Rôles effectifs et permissions avec traçabilité.
   * @throws `ApiError` — 401 sans session ; 403 sans permission
   *   plateforme ; 404 si le compte n'existe pas.
   */
  listPermissions: (id: string): Promise<PlatformUsersControllerListUserPermissionsResponse> =>
    http.get<PlatformUsersControllerListUserPermissionsResponse>(
      PLATFORM_USERS_BACKEND.permissions(id),
    ),

  // ══════════════════════════════════════════════════════════════════════════
  // APPAREILS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/users/:id/devices` — liste des appareils
   * enregistrés pour un compte.
   *
   * Vue admin en **lecture seule**. `pushTokenReference` n'est jamais
   * exposé — masqué par `pushEnabled: boolean`. `isCurrent` toujours
   * `false` (l'admin consulte un AUTRE compte).
   *
   * ⚠️ **Pas de pagination** — `devices` plafonné à
   *    `DEVICE_LIMIT_PER_USER` (≤ 10 par user).
   *
   * @param id UUID du compte propriétaire.
   * @param query Filtres (`includeRevoked`, `platform`).
   * @returns Appareils enrichis (`isCurrent`, `activeSessionsCount`,
   *   `ageInDays`) sans `pushTokenReference`.
   * @throws `ApiError` — 401 sans session ; 403 sans permission
   *   plateforme ; 404 si l'utilisateur n'existe pas.
   */
  listDevices: (
    id: string,
    query: PlatformUsersControllerListUserDevicesQuery = {},
  ): Promise<PlatformUsersControllerListUserDevicesResponse> =>
    http.get<PlatformUsersControllerListUserDevicesResponse>(PLATFORM_USERS_BACKEND.devices(id), {
      query,
    }),

  // ══════════════════════════════════════════════════════════════════════════
  // MFA FACTORS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/users/:id/mfa-factors` — liste des facteurs MFA.
   *
   * Vue admin en **lecture seule**. `secret_reference` et
   * `credential_id` ne sont jamais exposés. L'admin peut consulter
   * l'état des facteurs mais NE PEUT PAS les créer, confirmer ou
   * révoquer — ces opérations exigent le secret/challenge que seul
   * l'utilisateur possède.
   *
   * ⚠️ **Pas de pagination** — un utilisateur a 1-2 facteurs (TOTP +
   *    éventuellement WebAuthn).
   *
   * @param id UUID du compte propriétaire.
   * @param query Filtre `includeRevoked` (défaut `false`).
   * @returns Facteurs MFA (`kind`, `label`, `confirmedAt`,
   *   `lastUsedAt`, `createdAt`, `revokedAt`) sans secret.
   * @throws `ApiError` — 401 sans session ; 403 sans permission
   *   plateforme ; 404 si l'utilisateur n'existe pas.
   */
  listMfaFactors: (
    id: string,
    query: PlatformUsersControllerListUserMfaFactorsQuery = {},
  ): Promise<PlatformUsersControllerListUserMfaFactorsResponse> =>
    http.get<PlatformUsersControllerListUserMfaFactorsResponse>(
      PLATFORM_USERS_BACKEND.mfaFactors(id),
      { query },
    ),

  // ══════════════════════════════════════════════════════════════════════════
  // OAUTH IDENTITIES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * `GET /v1/platform/users/:id/oauth-identities` — liste des
   * identités OAuth 2.0 liées au compte.
   *
   * Vue admin en **lecture seule**. Retourne `provider` (google /
   * facebook / apple), `subject` (identifiant immuable, non-secret),
   * `email`, `displayName`, `avatarUrl`, `linkedAt`, `lastUsedAt`.
   * Aucun token OAuth n'est stocké en DB.
   *
   * ⚠️ **Pas de pagination** — un utilisateur a 1-3 providers liés.
   *
   * @param id UUID du compte propriétaire.
   * @returns Identités OAuth liées, triées par `linkedAt DESC`.
   * @throws `ApiError` — 401 sans session ; 403 sans permission
   *   plateforme ; 404 si l'utilisateur n'existe pas.
   */
  listOAuthIdentities: (
    id: string,
  ): Promise<PlatformUsersControllerListUserOAuthIdentitiesResponse> =>
    http.get<PlatformUsersControllerListUserOAuthIdentitiesResponse>(
      PLATFORM_USERS_BACKEND.oauthIdentities(id),
    ),
} as const;

/**
 * Type de la façade `platformUsersApi` — utile pour les mocks en test
 * (`const mockApi: PlatformUsersApi = { … }`).
 */
export type PlatformUsersApi = typeof platformUsersApi;
