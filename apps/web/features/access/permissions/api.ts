/**
 * Rôle : **Surface API de la ressource Permissions**. Ce module regroupe
 * les opérations du catalogue. Les chemins HTTP et les appels typés restent
 * implémentés une seule fois dans la façade centrale
 * `features/access/api/api.ts`; ce fichier fournit les imports
 * ergonomiques propres à la ressource.
 *
 * Dépend de :
 *   - `@/features/access/api/api` (`accessControlApi`)
 *   - `@workspace/contracts` (contrats générés depuis OpenAPI)
 *
 * Endpoints :
 *   - `GET /v1/access/permissions` (liste paginée authentifiée)
 *   - `GET /v1/access/permissions/catalog` (catalogue complet authentifié)
 *   - `GET /v1/access/permissions/:code` (détail authentifié)
 *   - `POST /v1/access/permissions` (création plateforme)
 *   - `PATCH /v1/access/permissions/:code` (mise à jour plateforme)
 *   - `DELETE /v1/access/permissions/:code` (suppression plateforme, 204)
 *
 * ⚠️ Les codes sont des identifiants `domaine.verbe`, pas des UUID.
 *    Les mutations requièrent un rôle plateforme actif; le code et
 *    `scopeKind` sont immuables après création.
 *
 * Utilisé par :
 *   - `features/access/hooks/index.ts` pour les queries et mutations du
 *     catalogue;
 *   - `permissions/table/table.tsx` pour le catalogue paginé;
 *
 * Migrations d’origine : `0003_organizations_access`,
 *   `0011_row_level_security`.
 */

import { accessControlApi } from '@/features/access/api';

/**
 * Liste une page de permissions avec les filtres et le curseur OpenAPI.
 *
 * @param query Filtres `scopeKind`/`q` et pagination keyset; `{}` charge
 *   la première page avec les valeurs par défaut backend.
 * @returns Page `{ items, nextCursor }` typée par
 *   `PermissionsControllerListResponse`.
 * @throws `ApiError` — 400 si la query est invalide; 401 sans session.
 */
export const listPermissions = accessControlApi.permissions.list;

/**
 * Charge le catalogue complet, sans pagination, pour les sélecteurs de rôles.
 *
 * @returns Tableau `PermissionsControllerCatalogResponse`, trié par code.
 * @throws `ApiError` — 401 si la session est absente ou expirée.
 */
export const listPermissionCatalog = accessControlApi.permissions.listCatalog;

/**
 * Lit une permission à partir de son code métier.
 *
 * @param code Code `domaine.verbe` (ex. `organization.read`).
 * @returns Détail typé par `PermissionsControllerFindByCodeResponse`.
 * @throws `ApiError` — 401 sans session; 404 si le code est inconnu.
 */
export const getPermission = accessControlApi.permissions.getByCode;

/**
 * Ajoute une permission au catalogue (rôle plateforme requis).
 *
 * @param body DTO de création OpenAPI, notamment le code, la portée et
 *   la description.
 * @returns Permission créée, HTTP 201.
 * @throws `ApiError` — 400 si le DTO ou la convention de portée est
 *   invalide; 401 sans session; 403 sans rôle plateforme; 409 si le code
 *   existe déjà.
 */
export const createPermission = accessControlApi.permissions.create;

/**
 * Modifie la description d’une permission (rôle plateforme requis).
 *
 * @param code Code immuable de la permission.
 * @param body Champs modifiables conformément au contrat OpenAPI.
 * @returns Permission mise à jour.
 * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
 *   403 sans rôle plateforme; 404 si la permission est absente.
 */
export const updatePermission = accessControlApi.permissions.update;

/**
 * Supprime une permission non référencée (rôle plateforme requis).
 *
 * @param code Code de la permission à supprimer.
 * @returns `void` après réponse HTTP 204 sans corps.
 * @throws `ApiError` — 401 sans session; 403 sans rôle plateforme;
 *   404 si la permission est absente; 409 si un rôle la référence.
 */
export const deletePermission = accessControlApi.permissions.delete;
