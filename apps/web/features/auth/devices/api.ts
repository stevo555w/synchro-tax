/**
 * Rôle : façade par ressource pour les appareils de l'utilisateur courant.
 *
 * Les opérations sont implémentées dans `authApi`, façade HTTP centrale
 * maintenue à partir des routes réelles de `DevicesController`.
 *
 * Opérations disponibles :
 *   - `list` — GET /v1/me/devices (filtres `includeRevoked`, `platform`) ;
 *   - `register` — POST /v1/me/devices ;
 *   - `update` — PATCH /v1/me/devices/:id ;
 *   - `heartbeat` — POST /v1/me/devices/:id/heartbeat ;
 *   - `revoke` — DELETE /v1/me/devices/:id, avec révocation en cascade
 *     des sessions de cet appareil ;
 *   - `revokeAllOther` — DELETE /v1/me/devices, conserve l'appareil courant.
 *
 * Toutes les entrées/sorties sont typées avec les contrats OpenAPI de
 * `@workspace/contracts`. Aucun endpoint de lecture par identifiant
 * n'existe dans le contrôleur backend.
 */

import { authApi } from '../api/api';

/**
 * Endpoints self-service pour gérer les appareils connectés.
 *
 * Les motifs de révocation sont transmis au backend pour audit. Cette
 * façade ne contient ni cache, ni autorisation UI, ni logique métier.
 */
export const devicesApi = {
  /**
   * `GET /v1/me/devices` — liste les appareils du compte.
   *
   * @param query Filtres OpenAPI : inclure les appareils révoqués et filtrer par plateforme.
   * @returns Appareils enrichis avec l'état courant, le nombre de sessions actives et l'ancienneté.
   * @throws `ApiError` — 400 si les filtres sont invalides; 401 sans session.
   */
  list: authApi.listDevices,
  /**
   * `POST /v1/me/devices` — enregistre un appareil, avec une plateforme immuable.
   * Le client HTTP ajoute automatiquement la clé d'idempotence requise.
   *
   * @param body Identité et configuration initiale issues du contrat OpenAPI.
   * @returns Appareil créé (HTTP 201), sans exposer la référence du jeton push.
   * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
   *   409 si la limite d'appareils est atteinte.
   */
  register: authApi.registerDevice,
  /**
   * `PATCH /v1/me/devices/:id` — met à jour le libellé, la version ou la référence push.
   *
   * @param id UUID de l'appareil.
   * @param body Champs modifiables selon le DTO OpenAPI.
   * @returns Appareil actualisé.
   * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
   *   404 si l'appareil n'appartient pas au compte.
   */
  update: authApi.updateDevice,
  /**
   * `POST /v1/me/devices/:id/heartbeat` — met à jour l'activité (throttling backend : 1/minute).
   * Le client HTTP ajoute automatiquement la clé d'idempotence requise.
   *
   * @param id UUID de l'appareil.
   * @param body Version applicative facultative.
   * @returns État actualisé de l'appareil.
   * @throws `ApiError` — 401 sans session; 404 si l'appareil n'appartient pas au compte.
   */
  heartbeat: authApi.heartbeatDevice,
  /**
   * `DELETE /v1/me/devices/:id` — révoque un appareil et toutes ses sessions actives,
   * de manière atomique.
   *
   * @param id UUID de l'appareil à révoquer.
   * @param body Motif facultatif de révocation, conservé pour l'audit.
   * @returns Résultat et compte des ressources révoquées.
   * @throws `ApiError` — 401 sans session; 404 si l'appareil n'appartient pas au compte.
   */
  revoke: authApi.revokeDevice,
  /**
   * `DELETE /v1/me/devices` — révoque tous les autres appareils et leurs sessions.
   * Le backend exige que la session courante soit associée à un appareil.
   *
   * @param body Motif facultatif de révocation, conservé pour l'audit.
   * @returns Nombre d'appareils et de sessions révoqués.
   * @throws `ApiError` — 401 sans session; erreur métier si aucun appareil courant n'est associé.
   */
  revokeAllOther: authApi.revokeAllOtherDevices,
} as const;

export type DevicesApi = typeof devicesApi;
