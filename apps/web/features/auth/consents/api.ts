/**
 * Rôle : façade des consentements RGPD et contractuels du compte courant.
 *
 * Routes backend documentées par `UserConsentsController` :
 *   - GET /v1/me/consents — statut et historique de chaque consentement ;
 *   - POST /v1/me/consents — enregistrer l'acceptation d'une version.
 *
 * Le backend détermine la version attendue et rend la création idempotente.
 * La version envoyée doit être celle qui a effectivement été présentée à
 * l'utilisateur. DTO et réponses sont issus de `@workspace/contracts`.
 */

import { authApi } from '../api/api';

/** Endpoints self-service de consultation et d'enregistrement des consentements. */
export const userConsentsApi = {
  /**
   * `GET /v1/me/consents` — charge l'état et l'historique des consentements.
   *
   * @returns Une entrée par type de consentement, avec version attendue,
   *   statut et historique.
   * @throws `ApiError` — 401 si la session est absente ou expirée.
   */
  list: authApi.myConsents,
  /**
   * `POST /v1/me/consents` — enregistre l'acceptation d'une version présentée.
   * La répétition du même consentement/version est sans effet.
   *
   * @param body Consentement et version issus du contrat OpenAPI.
   * @returns Enregistrement et indicateur `idempotent`.
   * @throws `ApiError` — 400 si le DTO est invalide; 401 sans session;
   *   422 si la version ne correspond pas à celle exigée par le backend.
   */
  record: authApi.recordConsent,
} as const;

export type UserConsentsApi = typeof userConsentsApi;
