/**
 * Rôle : **BFF de refresh** — gère `POST /api/auth/refresh`, proxy vers
 * `POST /v1/auth/refresh` uniquement si le cookie de session existe.
 *
 * Traite 3 cas terminaux :
 *   1. **Cookie absent** — retourne un 401 local et n'appelle pas le
 *      backend avec une requête qui ne peut pas être authentifiée.
 *   2. **Succès (200)** (`RefreshSessionResponse`) — le backend a roté
 *      le token + prolongé le TTL. Le BFF extrait le nouveau
 *      `Set-Cookie` et le re-pose sur le domaine frontend (rotation
 *      transparente pour le navigateur).
 *   3. **Erreur backend (401)** — session expirée/révoquée. Le BFF relaie
 *      401 `auth.session_required` ET **efface** le cookie côté client
 *      (`clearSessionCookie`). Le hook `use-refresh` détecte et redirige
 *      vers `/login`.
 *
 * ⚠️ **Rotation du token = anti-fixation de session** — l'ancien
 *    `guc_session` devient invalide immédiatement
 *    (`UPDATE user_sessions SET token_hash = <new>`). Sans rotation,
 *    un token volé resterait valide jusqu'à `expires_at` (24h). Le
 *    navigateur remplace l'ancien cookie par le nouveau
 *    automatiquement (`Set-Cookie` sur la réponse).
 *
 * ⚠️ **Idempotence NON garantie** — 2 refresh consécutifs avec le même
 *    cookie : le 2ᵉ échoue (token déjà tourné). Le hook `use-refresh`
 *    doit orchestrer via leader-election multi-onglets
 *    (`localStorage` mutex + `BroadcastChannel`) pour éviter que
 *    plusieurs onglets tentent de refresh en parallèle.
 *
 * ⚠️ **Aucun body** — le refresh se base uniquement sur le cookie
 *    httpOnly (SessionGuard backend valide). Body JSON inutile.
 *    `serverFetchRaw('/v1/auth/refresh', { method: 'POST' })` produit
 *    un POST avec `Content-Length: 0` et pas de `Content-Type`.
 *
 * ⚠️ **Cookie auto-forwardé** — si le cookie `guc_session` existe,
 *    `serverFetchRaw` le pose dans le header `Cookie:` backend.
 *    Sans cookie, le BFF retourne localement un 401 et n'envoie pas de
 *    requête au backend.
 *
 * ⚠️ **`clearSessionCookie` sur 401** — DÉCISION VOLONTAIRE. Le token
 *    est mort (expiré ou révoqué) côté backend. Effacer le cookie
 *    côté client évite une boucle "cookie présent mais invalide"
 *    (401 sur chaque requête suivante → redirect /login → l'utilisateur
 *    peut se reconnecter proprement). Sans ça, le prochain appel
 *    ferait un refresh avec un cookie mort → 401 → boucle infinie si
 *    un composant retry automatiquement.
 *
 * ⚠️ **Pas d'effacement sur 502 / 5xx** — si le backend est en panne
 *    (502 `bff.backend_unreachable` ou 5xx), la session est peut-être
 *    toujours valide côté serveur. Effacer le cookie donnerait une
 *    fausse impression de sécurité. Le client doit retry, ou attendre
 *    que le backend revienne.
 *
 * ⚠️ **Réutilise `bff.ts`** — `problemResponse`, `extractSessionToken`,
 *    `computeMaxAgeSeconds`, `setSessionCookie`,
 *    `clearSessionCookie`, `relayBackendResponse`.
 *
 * ⚠️ **Pas de validation Zod côté BFF** — pas de body à valider. Le
 *    backend fait tout (SessionGuard + rotation + extension TTL).
 *
 * Dépend de :
 *   - `next/server` (`NextResponse`)
 *   - `@workspace/contracts` (`RefreshSessionResponse`)
 *   - `@/lib/api/bff` (6 helpers : `problemResponse`,
 *     `extractSessionToken`, `computeMaxAgeSeconds`, `setSessionCookie`,
 *     `clearSessionCookie`, `relayBackendResponse`)
 *   - `@/lib/api/server` (`serverFetchRaw`)
 *   - `@/lib/constants/config` (`APP`, `COOKIE`)
 *
 * Backend consommé :
 *   - `POST /v1/auth/refresh` → `RefreshSessionResponse` (200) OU
 *     problem-details :
 *       - **401** — `auth.session_required` (cookie absent/expiré/révoqué).
 *       - **403** — `auth.user_locked` (rare, si l'user a été verrouillé
 *         entre-temps).
 *       - **500** — erreur interne backend (rare, retry possible).
 *
 * Migration d'origine : `0002_identity`.
 */

import { NextResponse, type NextRequest } from 'next/server';

import type { RefreshSessionResponse } from '@workspace/contracts';

import {
  clearSessionCookie,
  computeMaxAgeSeconds,
  extractSessionToken,
  problemResponse,
  relayBackendResponse,
  setSessionCookie,
} from '@/lib/api/bff';
import { serverFetchRaw } from '@/lib/api/server';
import { APP, COOKIE } from '@/lib/constants/config';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Durée de repli du cookie (30 j + grâce de récupération) — utilisée
 * UNIQUEMENT si `session.expiresAt` est absent/malformé.
 */
const SESSION_FALLBACK_MAX_AGE_S = 60 * 60 * 24 * 30;

// ════════════════════════════════════════════════════════════════════════════
// HANDLER
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rafraîchit la session courante.
 *
 * @returns `NextResponse` :
 *   - **200 + `RefreshSessionResponse` + `Set-Cookie`** si succès
 *     (nouveau token, TTL prolongé).
 *   - **401 local + problem-details + `Set-Cookie` (maxAge=0)** si
 *     cookie absent; **401 backend** si session expirée/révoquée. Dans
 *     les deux cas, le cookie est effacé.
 *   - **4xx / 5xx + problem-details** si autre erreur backend
 *     (relayé AS-IS, cookie NON effacé — voir JSDoc d'en-tête).
 *   - **502 `bff.backend_unreachable`** si backend injoignable.
 *   - **502 `bff.invalid_backend_response`** si backend retourne une
 *     réponse illisible.
 *   - **502 `bff.missing_session_cookie`** si backend 200 sans
 *     `Set-Cookie` (bug backend — ne devrait jamais arriver).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!request.cookies.has(COOKIE.sessionName)) {
    const response = problemResponse({
      type: 'https://guc.cm/errors/unauthorized',
      title: 'Non autorisé',
      status: 401,
      detail: 'Aucune session active à rafraîchir.',
      code: 'auth.session_required',
    });
    clearSessionCookie(response, COOKIE.sessionName, APP.isProduction);
    return response;
  }

  // ── 1. Forward au backend via serverFetchRaw ─────────────────────────
  //
  // ⚠️ **Cookie httpOnly auto-forwardé** — `serverFetchRaw` lit
  //    `guc_session` via `cookies()` et l'envoie en header `Cookie:`.
  //    Le backend `SessionGuard` valide la session, `RefreshSessionUseCase`
  //    fait la rotation (`UPDATE user_sessions SET token_hash = <new>`,
  //    `expires_at = now() + ttl`), et renvoie un nouveau `Set-Cookie`.
  let backendRes: Response;
  try {
    backendRes = await serverFetchRaw('/v1/auth/refresh', { method: 'POST' });
  } catch {
    // ⚠️ **PAS d'effacement de cookie ici** — voir JSDoc d'en-tête.
    //    La session est peut-être toujours valide côté serveur. Un
    //    retry suffit.
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Backend injoignable',
      status: 502,
      detail:
        'Le service d’authentification est temporairement indisponible. ' +
        'Réessayez dans quelques instants.',
      code: 'bff.backend_unreachable',
    });
  }

  // ── 2. Erreur backend — parser, relayer, effacer sur 401 ────────────
  if (!backendRes.ok) {
    let data: unknown;
    try {
      data = await backendRes.json();
    } catch {
      return problemResponse({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse backend invalide',
        status: 502,
        detail: 'Le service d’authentification a renvoyé une réponse illisible.',
        code: 'bff.invalid_backend_response',
      });
    }

    const errResponse = relayBackendResponse(backendRes, data);

    // ⚠️ **Effacer le cookie UNIQUEMENT sur 401** — token mort côté
    //    serveur, pas de raison de le garder côté client. Évite la
    //    boucle "cookie présent mais invalide".
    //
    // ⚠️ **Ne PAS effacer sur 403 / 5xx** — session peut-être encore
    //    valide (locked temporaire, backend en panne). Un effacement
    //    forcerait un re-login alors que la session est récupérable.
    if (backendRes.status === 401) {
      clearSessionCookie(errResponse, COOKIE.sessionName, APP.isProduction);
    }

    return errResponse;
  }

  // ── 3. Succès — extraire le nouveau token, re-poser le cookie ──────
  let data: RefreshSessionResponse;
  try {
    data = (await backendRes.json()) as RefreshSessionResponse;
  } catch {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Réponse backend invalide',
      status: 502,
      detail: 'Le service d’authentification a renvoyé une réponse illisible.',
      code: 'bff.invalid_backend_response',
    });
  }

  const token = extractSessionToken(backendRes.headers.get('set-cookie'), COOKIE.sessionName);
  if (!token) {
    // Backend a renvoyé 200 sans Set-Cookie — bug backend. On ne peut
    // pas re-poser le cookie, donc le client n'a pas de nouvelle
    // session. Erreur propre plutôt que crash.
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Cookie de session manquant',
      status: 502,
      detail: 'Le backend n’a pas émis de cookie après rotation. Contactez le support.',
      code: 'bff.missing_session_cookie',
    });
  }

  const maxAge = computeMaxAgeSeconds(data.session.expiresAt, SESSION_FALLBACK_MAX_AGE_S);
  const response = NextResponse.json(data, { status: 200 });
  setSessionCookie(response, COOKIE.sessionName, token, maxAge, APP.isProduction);
  return response;
}
