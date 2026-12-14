/**
 * Rôle : façade des sessions de l'utilisateur courant.
 *
 * Routes exposées par `MeController` :
 *   - GET /v1/me/sessions — sessions actives ou toutes avec
 *     `includeRevoked=true` ;
 *   - DELETE /v1/me/sessions/:id — révoquer une session ;
 *   - DELETE /v1/me/sessions — révoquer toutes les autres sessions ;
 *   - PATCH /v1/me/sessions/current/organization — sélectionner ou
 *     désassocier l'organisation de la session courante.
 *
 * Les chemins, les erreurs et les types OpenAPI sont gérés par `authApi`.
 */

import { authApi } from '../api/api';

/**
 * Endpoints de gestion des sessions self-service.
 *
 * `currentOrganization` modifie le contexte de la session courante; ce n'est
 * pas une mutation des appartenances de l'utilisateur.
 */
export const userSessionsApi = {
  /**
   * `GET /v1/me/sessions` — liste les sessions du compte.
   *
   * @param query Filtres OpenAPI, notamment `includeRevoked`.
   * @returns Sessions avec métadonnées et indicateur `isCurrent`.
   * @throws `ApiError` — 401 si la session est absente ou expirée.
   */
  list: authApi.mySessions,
  /**
   * `DELETE /v1/me/sessions/:id` — révoque une session appartenant au compte.
   *
   * @param id UUID de la session cible.
   * @param body Motif facultatif, journalisé par le backend.
   * @returns Résultat de la révocation.
   * @throws `ApiError` — 401 sans session; 404 si la session n'existe pas
   *   ou n'appartient pas au compte.
   */
  revoke: authApi.revokeMySession,
  /**
   * `DELETE /v1/me/sessions` — révoque toutes les sessions sauf la courante.
   *
   * @param body Motif facultatif d'audit.
   * @returns Nombre de sessions révoquées.
   * @throws `ApiError` — 401 si la session est absente ou expirée.
   */
  revokeOthers: authApi.revokeAllOtherSessions,
  /**
   * `PATCH /v1/me/sessions/current/organization` — définit ou désassocie
   * l'organisation active de la session courante. La clé d'idempotence est
   * générée automatiquement par le client HTTP.
   *
   * @param body Identifiant d'une organisation accessible, ou `null`.
   * @returns Session courante mise à jour par le backend.
   * @throws `ApiError` — 400 si l'organisation est invalide; 401 sans session.
   */
  setCurrentOrganization: authApi.setCurrentSessionOrganization,
} as const;

export type UserSessionsApi = typeof userSessionsApi;
