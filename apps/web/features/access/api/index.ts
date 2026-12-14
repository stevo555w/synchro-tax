/**
 * Rôle : **Façade HTTP centrale du contrôle d’accès**. Elle regroupe les
 * opérations réellement exposées par les contrôleurs NestJS
 * `PermissionsController`, `RolesController` et
 * `PlatformRoleAssignmentsController`.
 *
 * Les rôles système et le catalogue de permissions sont globaux. Les rôles
 * personnalisés sont gérés exclusivement par la feature Organizations via
 * `/v1/organizations/:organizationId/roles`; la plateforme y est en lecture
 * seule. Cette façade ne contient que les routes des rôles système globaux.
 *
 * ⚠️ **Source des contrats** — les types de requête, de paramètres et de
 *    réponse proviennent de `@workspace/contracts`, générés depuis le
 *    schéma OpenAPI du backend. Ne pas redéfinir localement les DTO.
 *
 * ⚠️ **Pas de logique métier** — cette façade assemble les chemins et
 *    délègue à `http`. La gestion du cache, des erreurs d’interface, des
 *    notifications et de la navigation appartient aux hooks et aux vues.
 *
 * ⚠️ **Pas d’endpoint inventé pour les cas d’usage** — la résolution
 *    effective des permissions et l’attribution des rôles sont orchestrées
 *    côté backend par des cas d’usage; seul le cas d’attribution est
 *    déclenché par `POST /platform-roles`. Aucun endpoint autonome de
 *    « résolution des permissions » n’est exposé par ce module.
 *
 * Dépend de :
 *   - `@/lib/api/client` (`http`), client navigateur avec cookie de session,
 *     sérialisation des paramètres, délai maximal et normalisation des erreurs.
 *   - `@workspace/contracts` (contrats issus d’OpenAPI).
 *
 * Utilisé par :
 *   - Les hooks et composants qui consomment ces exports.
 *
 * Migrations d’origine : `0003_organizations_access`,
 *   `0011_row_level_security`.
 */

import type {
  PermissionsControllerCatalogResponse,
  PermissionsControllerCreateBody,
  PermissionsControllerCreateResponse,
  PermissionsControllerFindByCodeResponse,
  PermissionsControllerListQuery,
  PermissionsControllerListResponse,
  PermissionsControllerUpdateBody,
  PermissionsControllerUpdateResponse,
  PlatformRoleAssignmentsControllerCreateBody,
  PlatformRoleAssignmentsControllerCreateResponse,
  PlatformRoleAssignmentsControllerFindByIdResponse,
  PlatformRoleAssignmentsControllerListQuery,
  PlatformRoleAssignmentsControllerListResponse,
  PlatformRoleAssignmentsControllerRevokeBody,
  PlatformRoleAssignmentsControllerRevokeResponse,
  RolesControllerListByRoleResponse,
  RolesControllerCreateBody,
  RolesControllerCreateResponse,
  RolesControllerFindByIdResponse,
  RolesControllerListQuery,
  RolesControllerListResponse,
  RolesControllerListSystemResponse,
  RolesControllerSetPermissionsBody,
  RolesControllerSetPermissionsResponse,
  RolesControllerUpdateBody,
  RolesControllerUpdateResponse,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND
// ════════════════════════════════════════════════════════════════════════════

/**
 * Chemins des contrôleurs NestJS du module d’accès.
 *
 * Les chemins sont relatifs à l’origine API configurée dans `http`.
 * Tous les paramètres dynamiques sont encodés avant leur insertion dans
 * l’URL. Les routes statiques (`catalog`, `system`, `org/:organizationId`)
 * ont leur propre constructeur et ne sont jamais confondues avec `:code`
 * ou `:id`.
 */
const ACCESS_CONTROL_BACKEND = {
  permissions: {
    /** Racine : liste paginée authentifiée et création réservée plateforme. */
    collection: '/v1/access/permissions',
    /** Catalogue complet, sans pagination, lisible avec une session. */
    catalog: '/v1/access/permissions/catalog',
    /**
     * Chemin d’une permission identifiée par son code `domaine.verbe`.
     *
     * @param code Code stable de la permission (ex. `organization.read`).
     * @returns Chemin dont le segment dynamique est encodé.
     */
    byCode: (code: string) => `/v1/access/permissions/${encodeURIComponent(code)}`,
  },
  roles: {
    /** Racine : liste paginée authentifiée et création plateforme. */
    collection: '/v1/access/roles',
    /** Modèles système globaux, sans pagination. */
    system: '/v1/access/roles/system',
    /**
     * Chemin d’un rôle identifié par UUID.
     *
     * @param id UUID du rôle.
     * @returns Chemin dont le segment dynamique est encodé.
     */
    byId: (id: string) => `/v1/access/roles/${encodeURIComponent(id)}`,
    /**
     * Chemin du remplacement complet des permissions d’un rôle.
     *
     * @param id UUID du rôle custom.
     * @returns Chemin partagé par `GET` et `PUT /:id/permissions`.
     */
    permissions: (id: string) => `/v1/access/roles/${encodeURIComponent(id)}/permissions`,
  },
  grants: {
    /** Racine de la collection, intégralement protégée par PlatformRoleGuard. */
    collection: '/v1/access/platform-roles',
    /**
     * Chemin d’une assignation plateforme.
     *
     * @param id UUID de l’assignation.
     * @returns Chemin dont le segment dynamique est encodé.
     */
    byId: (id: string) => `/v1/access/platform-roles/${encodeURIComponent(id)}`,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FAÇADE API
// ════════════════════════════════════════════════════════════════════════════

/**
 * API du contrôle d’accès — couverture des opérations HTTP définies par
 * les contrôleurs du module backend.
 *
 * Les méthodes lèvent les `ApiError` normalisées par le client HTTP; elles
 * ne convertissent pas les erreurs en réponses de succès ou valeurs vides.
 *
 * @example Charger le catalogue utilisé dans un éditeur de rôles
 *   ```ts
 *   const catalog = await accessControlApi.permissions.listCatalog();
 *   ```
 *
 * @example Remplacer la sélection d’un rôle personnalisé
 *   ```ts
 *   await accessControlApi.roles.permissions.replace(roleId, {
 *     permissionCodes: ['accounting.read'],
 *   });
 *   ```
 */
export const accessControlApi = {
  // ════════════════════════════════════════════════════════════════════════
  // PERMISSIONS
  // ════════════════════════════════════════════════════════════════════════

  permissions: {
    /**
     * `GET /v1/access/permissions` — liste filtrée et paginée du catalogue.
     *
     * La route est accessible à toute session valide; aucun rôle plateforme
     * n’est nécessaire pour la lecture. Le backend trie par `code ASC` et
     * utilise une pagination keyset avec curseur basé sur le code.
     *
     * @param query Filtres `scopeKind`/`q` et options de pagination OpenAPI.
     *   `{}` demande la première page avec les valeurs par défaut du backend.
     * @returns `PermissionsControllerListResponse` : page `{ items, nextCursor }`.
     * @throws `ApiError` — 400 si les filtres, la taille de page ou le curseur
     *   sont invalides; 401 si la session est absente ou expirée.
     */
    list: (
      query: PermissionsControllerListQuery = {},
    ): Promise<PermissionsControllerListResponse> =>
      http.get<PermissionsControllerListResponse>(ACCESS_CONTROL_BACKEND.permissions.collection, {
        query,
      }),

    /**
     * `GET /v1/access/permissions/catalog` — charge tout le catalogue.
     *
     * Route authentifiée non paginée, triée par `code ASC`; conçue pour
     * hydrater en un appel l’interface de sélection des permissions.
     *
     * @returns `PermissionsControllerCatalogResponse`, tableau complet de
     *   permissions actuellement connues.
     * @throws `ApiError` — 401 si la session est absente ou expirée.
     */
    listCatalog: (): Promise<PermissionsControllerCatalogResponse> =>
      http.get<PermissionsControllerCatalogResponse>(ACCESS_CONTROL_BACKEND.permissions.catalog),

    /**
     * `GET /v1/access/permissions/:code` — détail d’une permission.
     *
     * Le paramètre est un code métier, pas un UUID; il est encodé dans
     * l’URL afin que les caractères réservés ne modifient pas le chemin.
     *
     * @param code Code de permission `domaine.verbe` (ex. `platform.manage_users`).
     * @returns `PermissionsControllerFindByCodeResponse`.
     * @throws `ApiError` — 401 sans session; 404 si le code n’existe pas.
     */
    getByCode: (code: string): Promise<PermissionsControllerFindByCodeResponse> =>
      http.get<PermissionsControllerFindByCodeResponse>(
        ACCESS_CONTROL_BACKEND.permissions.byCode(code),
      ),

    /**
     * `POST /v1/access/permissions` — ajoute une permission au catalogue.
     *
     * Réservé à un détenteur d’un rôle plateforme actif. Le backend valide
     * la cohérence entre le préfixe du code (`platform.` ou autre) et
     * `scopeKind`, puis applique les contraintes d’unicité.
     *
     * @param body Corps OpenAPI de création (`code`, `scopeKind`,
     *   `description`).
     * @returns `PermissionsControllerCreateResponse` (HTTP 201).
     * @throws `ApiError` — 400 si le DTO ou la convention de portée est
     *   invalide; 401 sans session; 403 sans rôle plateforme; 409 si le code
     *   existe déjà.
     */
    create: (body: PermissionsControllerCreateBody): Promise<PermissionsControllerCreateResponse> =>
      http.post<PermissionsControllerCreateResponse>(
        ACCESS_CONTROL_BACKEND.permissions.collection,
        body,
      ),

    /**
     * `PATCH /v1/access/permissions/:code` — modifie la description.
     *
     * Le code et la portée sont immuables après création. Réservé à un
     * rôle plateforme actif.
     *
     * @param code Code stable de la permission à modifier.
     * @param body Champs modifiables selon `PermissionsControllerUpdateBody`.
     * @returns `PermissionsControllerUpdateResponse` après mise à jour.
     * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
     *   403 sans rôle plateforme; 404 si la permission est inconnue.
     */
    update: (
      code: string,
      body: PermissionsControllerUpdateBody,
    ): Promise<PermissionsControllerUpdateResponse> =>
      http.patch<PermissionsControllerUpdateResponse>(
        ACCESS_CONTROL_BACKEND.permissions.byCode(code),
        body,
      ),

    /**
     * `DELETE /v1/access/permissions/:code` — retire une permission.
     *
     * Réservé à un rôle plateforme actif. La réponse est HTTP 204 sans corps;
     * la suppression est refusée si un rôle référence encore cette permission.
     *
     * @param code Code de la permission à supprimer.
     * @returns `void` après réception de la réponse 204.
     * @throws `ApiError` — 401 sans session; 403 sans rôle plateforme;
     *   404 si le code n’existe pas; 409 si la permission est encore assignée.
     */
    delete: (code: string): Promise<void> =>
      http.delete<void>(ACCESS_CONTROL_BACKEND.permissions.byCode(code)),
  },

  // ════════════════════════════════════════════════════════════════════════
  // RÔLES
  // ════════════════════════════════════════════════════════════════════════

  roles: {
    /**
     * `GET /v1/access/roles` — liste paginée des rôles.
     *
     * La réponse ne contient que les rôles système globaux. Le backend
     * impose ce filtre même si la query inclut une organisation ou
     * `isSystem=false`.
     *
     * @param query Filtres et paramètres de pagination keyset.
     *   `{}` demande la première page.
     * @returns `RolesControllerListResponse` (`items`, `nextCursor`).
     * @throws `ApiError` — 400 si la query est invalide; 401 sans session.
     */
    list: (query: RolesControllerListQuery = {}): Promise<RolesControllerListResponse> =>
      http.get<RolesControllerListResponse>(ACCESS_CONTROL_BACKEND.roles.collection, { query }),

    /**
     * `GET /v1/access/roles/system` — liste des rôles système GUC.
     *
     * Cette route statique n’est pas paginée; elle fournit les modèles
     * de rôles partagés, triés par code.
     *
     * @returns `RolesControllerListSystemResponse`.
     * @throws `ApiError` — 401 si la session est absente ou expirée.
     */
    listSystem: (): Promise<RolesControllerListSystemResponse> =>
      http.get<RolesControllerListSystemResponse>(ACCESS_CONTROL_BACKEND.roles.system),

    /**
     * `GET /v1/access/roles/:id` — lit un rôle système par UUID.
     *
     * @param id UUID du rôle système global.
     * @returns `RolesControllerFindByIdResponse`.
     * @throws `ApiError` — 401 sans session; 404 si le rôle est introuvable
     *   ou inaccessible selon les règles du backend.
     */
    getById: (id: string): Promise<RolesControllerFindByIdResponse> =>
      http.get<RolesControllerFindByIdResponse>(ACCESS_CONTROL_BACKEND.roles.byId(id)),

    /**
     * `POST /v1/access/roles` — crée un rôle système global.
     *
     * Opération réservée à un rôle plateforme actif. Le backend n'accepte
     * que des rôles système globaux; les rôles personnalisés sont créés
     * sous `/v1/organizations/:organizationId/roles`.
     *
     * @param body Corps OpenAPI de création du rôle.
     * @returns `RolesControllerCreateResponse` (HTTP 201).
     * @throws `ApiError` — 400 si les champs ou la portée sont incohérents;
     *   401 sans session; 403 sans rôle plateforme; 409 si le code est déjà pris.
     */
    create: (body: RolesControllerCreateBody): Promise<RolesControllerCreateResponse> =>
      http.post<RolesControllerCreateResponse>(ACCESS_CONTROL_BACKEND.roles.collection, body),

    /**
     * `PATCH /v1/access/roles/:id` — met à jour un rôle système.
     *
     * Réservé à un rôle plateforme actif; le backend ne modifie que le
     * libellé et laisse les champs d'identité immuables.
     *
     * @param id UUID du rôle.
     * @param body Champs modifiables selon `RolesControllerUpdateBody`.
     * @returns `RolesControllerUpdateResponse` après mise à jour.
     * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
     *   403 sans rôle plateforme; 404 si le rôle est absent; 409 si le rôle
     *   système ne peut pas être modifié.
     */
    update: (id: string, body: RolesControllerUpdateBody): Promise<RolesControllerUpdateResponse> =>
      http.patch<RolesControllerUpdateResponse>(ACCESS_CONTROL_BACKEND.roles.byId(id), body),

    permissions: {
      /**
       * `GET /v1/access/roles/:roleId/permissions` — lit les codes assignés.
       *
       * La réponse est non paginée et triée alphabétiquement. Un tableau vide
       * est valide pour un rôle sans permissions.
       *
       * @param roleId UUID du rôle à consulter.
       * @returns `RolesControllerListByRoleResponse`, codes du rôle.
       * @throws `ApiError` — 400 si l’UUID est invalide; 401 sans session;
       *   404 si le rôle n’existe pas ou n’est pas accessible.
       */
      listByRole: (roleId: string): Promise<RolesControllerListByRoleResponse> =>
        http.get<RolesControllerListByRoleResponse>(
          ACCESS_CONTROL_BACKEND.roles.permissions(roleId),
        ),

      /**
       * `PUT /v1/access/roles/:id/permissions` — remplace toutes les permissions.
       *
       * L’opération remplace atomiquement la liste existante. Un tableau vide
       * retire toutes les permissions du rôle. Les rôles système sont
       * immuables; la route est réservée à un rôle plateforme actif.
       *
       * @param id UUID du rôle custom.
       * @param body Corps OpenAPI contenant la liste complète de codes.
       * @returns `RolesControllerSetPermissionsResponse`.
       * @throws `ApiError` — 400 si un code est invalide ou inconnu; 401 sans
       *   session; 403 sans rôle plateforme; 404 si le rôle est absent;
       *   409 si le rôle est système.
       */
      replace: (
        id: string,
        body: RolesControllerSetPermissionsBody,
      ): Promise<RolesControllerSetPermissionsResponse> =>
        http.put<RolesControllerSetPermissionsResponse>(
          ACCESS_CONTROL_BACKEND.roles.permissions(id),
          body,
        ),
    },

    /**
     * `DELETE /v1/access/roles/:id` — refuse la suppression système.
     *
     * Réservée à un rôle plateforme actif. Le backend refuse la suppression
     * des rôles système; les rôles personnalisés se suppriment depuis leur
     * organisation.
     *
     * @param id UUID du rôle système à supprimer.
     * @returns `void` après réception de la réponse HTTP 204.
     * @throws `ApiError` — 401 sans session; 403 sans rôle plateforme;
     *   404 si le rôle est absent; 409 si le rôle est système ou encore référencé.
     */
    delete: (id: string): Promise<void> => http.delete<void>(ACCESS_CONTROL_BACKEND.roles.byId(id)),
  },

  // ════════════════════════════════════════════════════════════════════════
  // GRANTS DE RÔLES PLATEFORME
  // ════════════════════════════════════════════════════════════════════════

  grants: {
    /**
     * `GET /v1/access/platform-roles` — liste paginée des assignations.
     *
     * La route et toutes les autres opérations de cette ressource sont
     * protégées par `PlatformRoleGuard`. Elle expose l’historique actif et
     * révoqué; le backend trie par date d’attribution décroissante puis UUID.
     *
     * @param query Filtres OpenAPI `userId`, `roleId`, `isActive` et curseur.
     *   `{}` demande la première page.
     * @returns `PlatformRoleAssignmentsControllerListResponse`
     *   (`items`, `nextCursor`).
     * @throws `ApiError` — 400 si la query/curseur est invalide; 401 sans
     *   session; 403 si aucun rôle plateforme actif n’est détenu.
     */
    list: (
      query: PlatformRoleAssignmentsControllerListQuery = {},
    ): Promise<PlatformRoleAssignmentsControllerListResponse> =>
      http.get<PlatformRoleAssignmentsControllerListResponse>(
        ACCESS_CONTROL_BACKEND.grants.collection,
        { query },
      ),

    /**
     * `GET /v1/access/platform-roles/:id` — détail d’une assignation.
     *
     * L’historique reste lisible après révocation. Réservé à un rôle
     * plateforme actif.
     *
     * @param id UUID de l’assignation.
     * @returns `PlatformRoleAssignmentsControllerFindByIdResponse`.
     * @throws `ApiError` — 400 si l’UUID est invalide; 401 sans session;
     *   403 sans rôle plateforme; 404 si l’assignation est introuvable.
     */
    getById: (id: string): Promise<PlatformRoleAssignmentsControllerFindByIdResponse> =>
      http.get<PlatformRoleAssignmentsControllerFindByIdResponse>(
        ACCESS_CONTROL_BACKEND.grants.byId(id),
      ),

    /**
     * `POST /v1/access/platform-roles` — attribue un rôle plateforme.
     *
     * Réservé à `PlatformRoleGuard`. Le backend orchestre la vérification
     * de l’utilisateur et du rôle, la révocation d’une attribution active
     * antérieure si nécessaire, la création et l’événement d’audit.
     *
     * @param body Corps OpenAPI contenant `userId`, `roleId` et le motif
     *   obligatoire d’attribution.
     * @returns `PlatformRoleAssignmentsControllerCreateResponse` (HTTP 201).
     * @throws `ApiError` — 400 si l’utilisateur est inactif, le rôle n’est
     *   pas plateforme ou le DTO est invalide; 401 sans session; 403 sans
     *   rôle plateforme; 404 si l’utilisateur ou le rôle est inconnu;
     *   409 en cas de conflit concurrent.
     */
    create: (
      body: PlatformRoleAssignmentsControllerCreateBody,
    ): Promise<PlatformRoleAssignmentsControllerCreateResponse> =>
      http.post<PlatformRoleAssignmentsControllerCreateResponse>(
        ACCESS_CONTROL_BACKEND.grants.collection,
        body,
      ),

    /**
     * `DELETE /v1/access/platform-roles/:id` — révoque une assignation.
     *
     * La révocation est sémantique : la ligne historique est conservée et
     * reçoit les dates et l’acteur de révocation. Le motif du corps est
     * journalisé dans l’audit; il n’est pas persisté dans la ligne.
     * L’opération requiert un rôle plateforme actif et n’est pas répétable
     * après révocation.
     *
     * @param id UUID de l’assignation à révoquer.
     * @param body Corps OpenAPI avec le motif obligatoire de révocation.
     * @returns `PlatformRoleAssignmentsControllerRevokeResponse`
     *   (assignation révoquée, HTTP 200).
     * @throws `ApiError` — 400 si le motif ou l’UUID est invalide; 401 sans
     *   session; 403 sans rôle plateforme; 404 si l’assignation est absente;
     *   409 si elle est déjà révoquée.
     */
    revoke: (
      id: string,
      body: PlatformRoleAssignmentsControllerRevokeBody,
    ): Promise<PlatformRoleAssignmentsControllerRevokeResponse> =>
      http.delete<PlatformRoleAssignmentsControllerRevokeResponse>(
        ACCESS_CONTROL_BACKEND.grants.byId(id),
        { body },
      ),
  },
} as const;

/** Type inféré de la façade centrale, utile aux consommateurs et aux tests. */
export type AccessControlApi = typeof accessControlApi;
