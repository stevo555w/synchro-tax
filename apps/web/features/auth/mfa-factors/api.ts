/**
 * Rôle : façade par ressource des facteurs MFA TOTP et codes de secours.
 *
 * Routes self-service :
 *   - GET /v1/me/mfa/factors ;
 *   - POST /v1/me/mfa/factors (enrôlement TOTP en attente) ;
 *   - POST /v1/me/mfa/factors/:id/confirm (activation après validation
 *     d'un premier code) ;
 *   - DELETE /v1/me/mfa/factors/:id ;
 *   - GET|POST /v1/me/mfa/recovery-codes.
 *
 * Le secret TOTP et les codes de secours renvoyés à la création ne doivent
 * être affichés qu'à l'utilisateur et ne jamais être journalisés. Les
 * corps/réponses sont les types générés depuis OpenAPI.
 */

import { authApi } from '../api/api';

/**
 * Endpoints MFA. La validation du premier code et l'affichage sécurisé des
 * codes de secours restent à la charge de l'interface appelante.
 */
export const mfaFactorsApi = {
  /**
   * `GET /v1/me/mfa/factors` — liste les facteurs actifs (TOTP en V1).
   *
   * @param query Filtres OpenAPI; `includeRevoked` ajoute l'historique révoqué.
   * @returns Facteurs MFA, y compris les enrôlements en attente.
   * @throws `ApiError` — 401 si la session est absente ou expirée.
   */
  list: authApi.mfaFactors,
  /**
   * `POST /v1/me/mfa/factors` — crée un enrôlement TOTP en attente.
   * Le secret, l'URI otpauth et les codes de secours doivent être affichés
   * uniquement à l'utilisateur et ne sont retournés qu'à cette création.
   *
   * @param body Nom convivial facultatif du facteur.
   * @returns Facteur en attente, secret TOTP, URI otpauth et codes de secours.
   * @throws `ApiError` — 401 sans session; 409 si un TOTP actif existe déjà.
   */
  enroll: authApi.mfaEnroll,
  /**
   * `POST /v1/me/mfa/factors/:id/confirm` — valide le premier code TOTP.
   *
   * @param id UUID du facteur en attente.
   * @param body Premier code TOTP de l'application d'authentification.
   * @returns Facteur confirmé.
   * @throws `ApiError` — 400 si le code est invalide; 401 sans session;
   *   404 si le facteur n'existe pas ou n'appartient pas au compte.
   */
  confirm: authApi.mfaConfirm,
  /**
   * `DELETE /v1/me/mfa/factors/:id` — révoque le facteur et ses codes de secours.
   *
   * @param id UUID du facteur.
   * @param body Motif facultatif d'audit.
   * @returns État de révocation du facteur.
   * @throws `ApiError` — 401 sans session; 404 si le facteur est absent;
   *   422 si la révocation supprimerait le dernier moyen d'authentification.
   */
  revoke: authApi.revokeMfaFactor,
  /**
   * `GET /v1/me/mfa/recovery-codes` — lit les métadonnées des codes de secours.
   * Les codes en clair ne sont jamais renvoyés par cette lecture.
   *
   * @returns Nombre de codes restants et date de régénération.
   * @throws `ApiError` — 401 sans session; 404 si aucun code n'est disponible.
   */
  listRecoveryCodes: authApi.listRecoveryCodes,
  /**
   * `POST /v1/me/mfa/recovery-codes` — invalide les codes précédents et en génère.
   * Les nouveaux codes en clair sont renvoyés une seule fois.
   *
   * @param body Motif facultatif d'audit.
   * @returns Nouveaux codes à présenter immédiatement à l'utilisateur.
   * @throws `ApiError` — 401 sans session; 422 si aucun facteur TOTP confirmé.
   */
  regenerateRecoveryCodes: authApi.regenerateRecoveryCodes,
} as const;

export type MfaFactorsApi = typeof mfaFactorsApi;
