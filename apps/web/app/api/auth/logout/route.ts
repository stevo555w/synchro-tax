/**
 * Rôle : **BFF de logout** — proxy `POST /api/auth/logout` vers
 * `POST /v1/auth/logout` (backend NestJS).
 *
 * Traite 2 cas terminaux :
 *   1. **Succès (200)** (`LogoutResponse`) — le backend a révoqué la
 *      session côté serveur (`UPDATE user_sessions SET revoked_at = now()`).
 *      Le BFF **efface** le cookie `guc_session` côté client
 *      (`clearSessionCookie`).
 *   2. **Erreur (401)** — le backend n'a pas trouvé de session active
 *      (`auth.session_required`). Le BFF **efface quand même** le
 *      cookie côté client (idempotence UX : un logout sur session
 *      déjà expirée doit "réussir" du point de vue utilisateur).
 *
 * ⚠️ **Cookie auto-forwardé** — `serverFetchRaw` lit le cookie
 *    httpOnly `guc_session` via `cookies()` et le pose dans le header
 *    `Cookie:` de la requête backend. Sans ça, `SessionGuard` rejette
 *    en 401 AVANT le handler backend → la révocation ne se fait pas.
 *
 * ⚠️ **Idempotence stricte côté UX, pas côté backend** :
 *      - Backend : renvoie `{ revoked: false }` (200) si la session
 *        était déjà révoquée/introuvable — l'idempotence SQL est
 *        garantie (`UPDATE ... WHERE revoked_at IS NULL` → 0 ligne).
 *      - BFF : efface le cookie dans TOUS les cas (succès, 401, ou
 *        même réseau KO — voir note ci-dessous). Un utilisateur qui
 *        double-clique "Déconnexion" obtient 200 les 2 fois, sans
 *        erreur visible.
 *
 * ⚠️ **Body optionnel** — `{ reason?: string }` pour l'audit trail.
 *    Le body peut être :
 *      - **absent** (`Content-Length: 0`, pas de body) → `body === undefined` ;
 *      - **`{}`** (objet vide) → `body === {}` ;
 *      - **`{"reason": "..."}`** → transmis au backend pour
 *        `user_sessions.revocation_reason`.
 *    Le parse JSON est silencieux sur body vide (via `request.text()`
 *    puis `JSON.parse` conditionnel), pour éviter un 400 sur un POST
 *    sans body — pattern standard pour les "DELETE-like" POST.
 *
 * ⚠️ **Effacer le cookie sur erreur réseau** — DÉCISION VOLONTAIRE DE
 *    NE PAS LE FAIRE ICI. Si le backend est injoignable (502
 *    `bff.backend_unreachable`), on ne peut PAS révoquer la session
 *    côté serveur. Effacer le cookie côté client donnerait une fausse
 *    impression de sécurité (session toujours active côté backend,
 *    réutilisable si le token a fuité). L'utilisateur doit réessayer
 *    le logout, ou attendre l'expiration naturelle (TTL 24h).
 *
 *    Alternative (à considérer en V2) : effacer quand même le cookie
 *    pour le confort UX, en acceptant le risque que la session reste
 *    active côté serveur jusqu'à expiration.
 *
 * ⚠️ **`Content-Type` header** — `serverFetchRaw` pose
 *    `Content-Type: application/json` UNIQUEMENT si `body !== undefined`.
 *    Pour un logout sans body, aucun `Content-Type` n'est posé — le
 *    backend `LogoutSchema` accepte `undefined` ou `{}`.
 *
 * ⚠️ **Pas de validation Zod côté BFF** — le backend valide déjà avec
 *    `LogoutSchema` (`ZodValidationPipe`). Dupliquer créerait un drift
 *    silencieux. Le BFF ne fait QUE forward.
 *
 * Dépend de :
 *   - `next/server` (`NextResponse`, `NextRequest`)
 *   - `@workspace/contracts` (`AuthControllerLogoutEndpointBody`,
 *     `LogoutResponse`)
 *   - `@/lib/api/bff` (3 helpers : `problemResponse`,
 *     `clearSessionCookie`, `relayBackendResponse`)
 *   - `@/lib/api/server` (`serverFetchRaw`)
 *   - `@/lib/constants/config` (`APP`, `COOKIE`)
 *
 * Backend consommé :
 *   - `POST /v1/auth/logout` → `LogoutResponse` (200) OU problem-details :
 *       - **400** — body invalide (`{ reason: "ab" }` trop court).
 *       - **401** — `auth.session_required` (cookie absent/expiré/révoqué).
 *       - **500** — erreur interne backend (rare, retry possible).
 *
 * Migration d'origine : `0002_identity`.
 */

import { NextResponse, type NextRequest } from 'next/server';

import type { AuthControllerLogoutEndpointBody, LogoutResponse } from '@workspace/contracts';

import { clearSessionCookie, problemResponse, relayBackendResponse } from '@/lib/api/bff';
import { serverFetchRaw } from '@/lib/api/server';
import { APP, COOKIE } from '@/lib/constants/config';

// ════════════════════════════════════════════════════════════════════════════
// HANDLER
// ════════════════════════════════════════════════════════════════════════════

/**
 * Traite une demande de logout.
 *
 * @param request - Requête Next.js entrante. Body JSON OPTIONNEL
 *                  (`{ reason?: string }` — audit trail). Peut être
 *                  absent (`Content-Length: 0`) ou `{}`.
 * @returns `NextResponse` :
 *   - **200 + `LogoutResponse` + `Set-Cookie` (maxAge=0)** si succès
 *     (cookie effacé côté client).
 *   - **401 + problem-details + `Set-Cookie` (maxAge=0)** si session
 *     déjà expirée/révoquée (cookie effacé quand même, idempotence UX).
 *   - **400 `bff.invalid_json`** si body non-JSON.
 *   - **502 `bff.backend_unreachable`** si backend injoignable
 *     (PAS d'effacement de cookie — voir JSDoc d'en-tête).
 *   - **502 `bff.invalid_backend_response`** si backend retourne une
 *     réponse illisible.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  // ── 1. Parser le body (optionnel) ────────────────────────────────────
  //
  // ⚠️ **Parse silencieux** — on lit `request.text()` (jamais `.json()`,
  //    qui throw sur body vide). Si le texte est vide, `body` reste
  //    `undefined` (pas d'erreur). Sinon, on tente `JSON.parse` — un
  //    JSON malformé (ex. `"not json"`) throw → 400. Ce pattern est
  //    standard pour les POST "DELETE-like" où le body est optionnel.
  let body: AuthControllerLogoutEndpointBody | undefined;
  try {
    const text = await request.text();
    body = text.length > 0 ? (JSON.parse(text) as AuthControllerLogoutEndpointBody) : undefined;
  } catch {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-request',
      title: 'Corps de requête invalide',
      status: 400,
      detail: 'Le body n’est pas un JSON valide.',
      code: 'bff.invalid_json',
    });
  }

  // ── 2. Forward au backend via serverFetchRaw ─────────────────────────
  //
  // ⚠️ **Cookie httpOnly auto-forwardé** — `serverFetchRaw` lit
  //    `guc_session` via `cookies()` et l'envoie en header `Cookie:`.
  //    Le backend `SessionGuard` l'utilise pour valider la session et
  //    la révoquer (`UPDATE user_sessions SET revoked_at = now()`).
  let backendRes: Response;
  try {
    backendRes = await serverFetchRaw('/v1/auth/logout', {
      method: 'POST',
      ...(body !== undefined ? { body } : {}),
    });
  } catch {
    // ⚠️ **PAS d'effacement de cookie ici** — voir JSDoc d'en-tête.
    //    La session n'a pas été révoquée côté backend. Effacer le
    //    cookie côté client donnerait une fausse impression de
    //    sécurité (session toujours active, réutilisable si le token
    //    a fuité). L'utilisateur doit réessayer.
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

  // ── 3. Parser la réponse backend ─────────────────────────────────────
  let data: LogoutResponse | Record<string, unknown>;
  try {
    data = (await backendRes.json()) as LogoutResponse | Record<string, unknown>;
  } catch {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Réponse backend invalide',
      status: 502,
      detail: 'Le service d’authentification a renvoyé une réponse illisible.',
      code: 'bff.invalid_backend_response',
    });
  }

  // ── 4. Erreur backend — relayer AS-IS + effacer le cookie ──────────
  //
  // ⚠️ **Effacer le cookie dans TOUS les cas** — un 401
  //    `auth.session_required` signifie que la session est déjà
  //    expirée/révoquée côté backend. Effacer le cookie client évite
  //    une boucle "cookie présent mais invalide" (401 sur chaque
  //    requête suivante → redirection /login → l'utilisateur peut se
  //    reconnecter proprement). L'idempotence UX impose que le
  //    logout "réussisse" même sur session déjà expirée.
  if (!backendRes.ok) {
    const errResponse = relayBackendResponse(backendRes, data);
    clearSessionCookie(errResponse, COOKIE.sessionName, APP.isProduction);
    return errResponse;
  }

  // ── 5. Succès — effacer le cookie côté client ──────────────────────
  //
  // ⚠️ **La session a été révoquée côté backend** (200
  //    `LogoutResponse` avec `revoked: true` ou `revoked: false` si
  //    déjà révoquée). On efface le cookie côté client pour finaliser
  //    le logout (le navigateur ne l'enverra plus sur les requêtes
  //    suivantes → `SessionGuard` renverra 401 → redirection /login
  //    automatique par le middleware/layout).
  const response = NextResponse.json(data, { status: 200 });
  clearSessionCookie(response, COOKIE.sessionName, APP.isProduction);
  return response;
}
