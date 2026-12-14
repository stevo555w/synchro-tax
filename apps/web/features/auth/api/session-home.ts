/**
 * Rôle : Résout la destination authentifiée via le BFF afin que les flows
 * client ne renvoient pas silencieusement l'utilisateur vers la landing.
 */

/**
 * Charge la destination de la session courante.
 *
 * @param locale Locale utilisée par le BFF pour calculer la destination.
 * @returns La route authentifiée, ou `null` si le BFF ne voit pas de session.
 * @throws Si le BFF échoue ou renvoie une destination invalide.
 */
export async function fetchAuthenticatedHomePath(locale: string): Promise<string | null> {
  const response = await fetch(`/api/auth/session/home?locale=${encodeURIComponent(locale)}`, {
    cache: 'no-store',
  });
  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    throw new Error('Session home endpoint returned an invalid response.');
  }

  if (
    !response.ok ||
    typeof payload !== 'object' ||
    payload === null ||
    !('homePath' in payload) ||
    (typeof payload.homePath !== 'string' && payload.homePath !== null)
  ) {
    throw new Error('Unable to resolve the authenticated home route.');
  }

  if (payload.homePath === null) return null;

  const isSafeHomePath =
    payload.homePath.startsWith('/') &&
    !payload.homePath.startsWith('//') &&
    !payload.homePath.includes('\\');
  if (!isSafeHomePath) {
    throw new Error('Session home endpoint returned an invalid route.');
  }

  return payload.homePath;
}
