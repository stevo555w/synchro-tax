/**
 * Rôle : façade serveur des lectures auth nécessitant le cookie httpOnly.
 *
 * `serverRequest` transmet le cookie de la requête entrante et désactive
 * le cache persistant Next.js. React `cache()` ne déduplique ici que les
 * appels identiques pendant le rendu d'une même requête utilisateur.
 */

import 'server-only';

import { cache } from 'react';

import type { MyOrganizationsControllerListResponse } from '@workspace/contracts';

import type { Locale } from '@/i18n/routing';
import { serverRequest } from '@/lib/api/server';

/**
 * `GET /v1/me/organizations` côté serveur.
 *
 * Retourne les organisations staff, client et fournisseur, ainsi que
 * l'activité récente autorisée. Une organisation peut apparaître
 * plusieurs fois si plusieurs accès (`kind`) sont disponibles.
 *
 * @param locale Langue à transmettre au backend.
 * @returns Organisations accessibles et activité récente.
 * @throws `ApiError` si la session ou la requête est invalide.
 */
export const listMyOrganizations = cache(
  async (locale?: Locale): Promise<MyOrganizationsControllerListResponse> =>
    serverRequest<MyOrganizationsControllerListResponse>('/v1/me/organizations', {
      locale,
      redirectOn401: false,
    }),
);
