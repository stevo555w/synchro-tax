/**
 * Rôle : Surface API des grants de rôles plateforme. Les chemins
 * et appels HTTP typés sont centralisés dans
 * `features/access/api/api.ts`; ce module fournit les exports
 * lisibles par ressource.
 *
 * Dépend de :
 *   - `@/features/access/api/api` (`accessControlApi`)
 *   - `@workspace/contracts` (contrats générés depuis OpenAPI)
 *
 * Endpoints :
 *   - `GET /v1/access/platform-roles` (liste paginée)
 *   - `GET /v1/access/platform-roles/:id` (détail, actif ou révoqué)
 *   - `POST /v1/access/platform-roles` (attribution)
 *   - `DELETE /v1/access/platform-roles/:id` (révocation sémantique)
 *
 * ⚠️ Toutes les routes sont protégées par `PlatformRoleGuard`. L’historique
 *    des assignations est conservé après révocation. Une attribution est
 *    orchestrée par `AssignPlatformRoleUseCase`; ne pas reproduire cette
 *    orchestration dans le client.
 *
 * Utilisé par :
 *   - `features/access/hooks/index.ts` pour les queries et mutations;
 *   - `grants/table/table.tsx` pour l’historique des attributions;
 *   - `flows/assign-platform-role-flow.tsx` pour l’attribution d’un rôle.
 *
 * Migrations d’origine : `0003_organizations_access`,
 *   `0011_row_level_security`.
 */

import { accessControlApi } from '@/features/access/api';

/**
 * Liste une page d’attributions de rôles plateforme.
 *
 * La réponse peut inclure les attributions actives et révoquées. Les filtres
 * permettent de cibler l’utilisateur, le rôle et l’état; la pagination
 * keyset utilise un curseur opaque.
 *
 * @param query Filtres `userId`, `roleId`, `isActive` et pagination OpenAPI;
 *   `{}` charge la première page.
 * @returns Page `{ items, nextCursor }` typée par
 *   `PlatformRoleAssignmentsControllerListResponse`.
 * @throws `ApiError` — 400 si les filtres/le curseur sont invalides;
 *   401 sans session; 403 sans rôle plateforme actif.
 */
export const listGrants = accessControlApi.grants.list;

/**
 * Lit le détail d’une attribution, qu’elle soit active ou révoquée.
 *
 * @param id UUID de l’attribution.
 * @returns `PlatformRoleAssignmentsControllerFindByIdResponse`.
 * @throws `ApiError` — 400 si l’UUID est invalide; 401 sans session;
 *   403 sans rôle plateforme; 404 si l’attribution est introuvable.
 */
export const getGrant = accessControlApi.grants.getById;

/**
 * Attribue un rôle plateforme à un utilisateur.
 *
 * Le backend valide l’utilisateur et le rôle puis gère toute attribution
 * active antérieure, l’écriture et l’audit dans son cas d’usage dédié.
 *
 * @param body DTO OpenAPI contenant `userId`, `roleId` et le motif
 *   obligatoire de l’attribution.
 * @returns Attribution créée, HTTP 201.
 * @throws `ApiError` — 400 si le DTO est invalide, si l’utilisateur est
 *   inactif ou si le rôle n’est pas plateforme; 401 sans session;
 *   403 sans rôle plateforme; 404 si l’utilisateur/le rôle est absent;
 *   409 en cas de conflit concurrent.
 */
export const createGrant = accessControlApi.grants.create;

/**
 * Révoque une attribution sans supprimer sa ligne d’historique.
 *
 * @param id UUID de l’attribution à révoquer.
 * @param body DTO OpenAPI contenant le motif obligatoire, conservé dans
 *   l’événement d’audit.
 * @returns Attribution révoquée, HTTP 200.
 * @throws `ApiError` — 400 si l’UUID ou le motif est invalide; 401 sans
 *   session; 403 sans rôle plateforme; 404 si l’attribution est absente;
 *   409 si elle est déjà révoquée.
 */
export const revokeGrant = accessControlApi.grants.revoke;
