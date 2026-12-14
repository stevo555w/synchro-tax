/**
 * Rôle : façade par ressource des identités OAuth de l'utilisateur.
 *
 * Opérations :
 *   - `authorizeUrl` — URL du BFF pour démarrer un login OAuth par redirection ;
 *   - `authorizeLink` — POST /v1/me/oauth/:provider/authorize pour préparer
 *     l'ajout d'un provider dans une popup de compte déjà connecté ;
 *   - `link` / `unlink` — POST|DELETE /v1/auth/oauth/:provider/{link,unlink} ;
 *   - `listIdentities` — GET /v1/me/oauth/identities.
 *
 * Le backend ne retourne jamais le `subject` OAuth. Le `state` issu de
 * `authorizeLink` doit être conservé et renvoyé tel quel à `link`.
 */

import { authApi } from '../api/api';

export type { OAuthAuthorizeOptions } from '../api/api';

/** Endpoints d'authentification et de liaison OAuth. */
export const oauthApi = {
  /**
   * Construit l'URL BFF de redirection OAuth pour le flow de connexion.
   *
   * @param provider Fournisseur OAuth pris en charge.
   * @param options Slug d'organisation et locale facultatifs.
   * @returns URL relative à utiliser pour une navigation browser.
   */
  authorizeUrl: authApi.oauthAuthorizeUrl,
  /**
   * `POST /v1/me/oauth/:provider/authorize` — prépare le flow de liaison popup.
   *
   * @param provider Fournisseur OAuth.
   * @returns URL d'autorisation et `state` à renvoyer sans modification à `link`.
   * @throws `ApiError` — 401 sans session; 400 si le fournisseur est invalide.
   */
  authorizeLink: authApi.oauthAuthorizeJson,
  /**
   * `POST /v1/auth/oauth/:provider/link` — lie le compte OAuth au compte courant.
   *
   * @param provider Fournisseur OAuth.
   * @param body Résultat OAuth avec le `state` reçu à l'autorisation.
   * @returns Identité liée sans exposer le `subject` fournisseur.
   * @throws `ApiError` — 401 sans session; 400 si le state ou le résultat est invalide;
   *   409 si l'identité est déjà liée à un autre compte.
   */
  link: authApi.oauthLink,
  /**
   * `DELETE /v1/auth/oauth/:provider/unlink` — supprime la liaison OAuth.
   *
   * @param provider Fournisseur OAuth.
   * @param body Confirmation/état requis par le contrat OpenAPI.
   * @returns Résultat de la déliaison.
   * @throws `ApiError` — 401 sans session; 404 si la liaison est absente;
   *   422 si ce serait le dernier moyen d'authentification.
   */
  unlink: authApi.oauthUnlink,
  /**
   * `GET /v1/me/oauth/identities` — liste les fournisseurs liés.
   *
   * @param query Filtres OpenAPI (dont `includeRevoked`, ignoré en V1).
   * @returns Réponse `{ items }` sans identifiant fournisseur sensible.
   * @throws `ApiError` — 401 si la session est absente ou expirée.
   */
  listIdentities: authApi.listOAuthIdentities,
} as const;

export type OAuthApi = typeof oauthApi;
