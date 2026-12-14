/**
 * Rôle : Surface API dédiée aux rôles. L’implémentation HTTP centralisée
 * se trouve dans `features/access/api/api.ts`; ce module expose
 * les opérations par ressource sans dupliquer les chemins ni les types.
 *
 * Dépend de :
 *   - `@/features/access/api/api` (`accessControlApi`)
 *   - `@workspace/contracts` (contrats générés depuis OpenAPI)
 *
 * Endpoints :
 *   - `GET /v1/access/roles` (liste paginée des rôles système)
 *   - `GET /v1/access/roles/system` (modèles GUC authentifiés)
 *   - `GET /v1/access/roles/:id` (détail d’un rôle système)
 *   - `POST /v1/access/roles` (création de rôles système, plateforme)
 *   - `PATCH /v1/access/roles/:id` (modification de rôles système, plateforme)
 *   - `GET /v1/access/roles/:roleId/permissions` (lecture de la relation)
 *   - `PUT /v1/access/roles/:id/permissions` (remplacement atomique des
 *     permissions des rôles système)
 *   - `DELETE /v1/access/roles/:id` (suppression des rôles système refusée)
 *
 * ⚠️ Les rôles système sont administrés dans Access par les admins plateforme.
 *    Les rôles personnalisés appartiennent à Organizations et sont exposés
 *    via `/v1/organizations/:organizationId/roles`.
 *
 * Utilisé par :
 *   - `features/access/hooks/index.ts` pour les queries et mutations rôles;
 *   - `roles/table/table.tsx` pour l’administration du catalogue;
 *   - `permissions/table/table.tsx` pour la table relationnelle du rôle.
 *
 * Migrations d’origine : `0003_organizations_access`,
 *   `0011_row_level_security`.
 */

import { accessControlApi } from '@/features/access/api';

/**
 * Liste une page de rôles système globaux.
 *
 * @param query Filtres de portée et recherche,
 *   ainsi que les paramètres de pagination; `{}` charge la première page.
 * @returns Page `{ items, nextCursor }` typée par
 *   `RolesControllerListResponse`.
 * @throws `ApiError` — 400 si les filtres ou le curseur sont invalides;
 *   401 sans session.
 */
export const listRoles = accessControlApi.roles.list;

/**
 * Liste les modèles de rôles système GUC sans pagination.
 *
 * @returns Tableau `RolesControllerListSystemResponse`, trié par code.
 * @throws `ApiError` — 401 si la session est absente ou expirée.
 */
export const listSystemRoles = accessControlApi.roles.listSystem;

/**
/**
 * Lit un rôle système global par son UUID.
 *
 * @param id UUID du rôle système.
 * @returns Détail typé par `RolesControllerFindByIdResponse`.
 * @throws `ApiError` — 401 sans session; 404 si le rôle est absent ou inaccessible.
 */
export const getRole = accessControlApi.roles.getById;

/**
 * Crée un rôle système global (`platform.manage_users` requis).
 *
 * @param body DTO de création OpenAPI; les invariants de portée, code et
 *   organisation sont validés par le backend.
 * @returns Rôle créé, HTTP 201.
 * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
 *   403 sans autorisation plateforme; 409 si le code existe déjà.
 */
export const createRole = accessControlApi.roles.create;

/**
 * Modifie le libellé d’un rôle système (`platform.manage_users` requis).
 *
 * @param id UUID du rôle à mettre à jour.
 * @param body Champs modifiables selon le contrat OpenAPI.
 * @returns Rôle mis à jour.
 * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
 *   403 sans autorisation plateforme; 404 si le rôle est absent.
 */
export const updateRole = accessControlApi.roles.update;

/**
 * Appelle la route de suppression plateforme, qui interdit la suppression
 * des rôles système; les rôles personnalisés utilisent la façade org-scoped.
 *
 * @param id UUID du rôle à supprimer.
 * @returns `void` après réponse HTTP 204 sans corps.
 * @throws `ApiError` — 401 sans session; 403 sans rôle plateforme;
 *   404 si le rôle est absent ou personnalisé; 409 si le rôle est système.
 */
export const deleteRole = accessControlApi.roles.delete;

/**
 * Charge l’ensemble des codes de permission associés au rôle indiqué.
 *
 * Un tableau vide représente un rôle existant sans permission. Les codes
 * restent visibles même si leur entrée a disparu du catalogue, afin de ne
 * jamais les supprimer implicitement pendant un remplacement complet.
 *
 * @param roleId Identifiant unique du rôle parent.
 * @returns Réponse `{ roleId, permissionCodes }`, triée alphabétiquement.
 * @throws `ApiError` si la session est absente, l’UUID invalide ou le rôle
 *   inexistant/inaccessible.
 */
export const listRolePermissions = accessControlApi.roles.permissions.listByRole;

/**
 * Remplace atomiquement les codes associés à un rôle système.
 *
 * @param id Identifiant unique du rôle à modifier.
 * @param body Liste complète des codes attendus.
 * @returns Réponse `{ roleId, permissionCodes }` commune au GET et au PUT.
 * @throws `ApiError` si le rôle est inaccessible ou si un code est invalide/inconnu.
 */
export const setRolePermissions = accessControlApi.roles.permissions.replace;
