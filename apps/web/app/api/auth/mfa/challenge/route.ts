/**
 * Rôle : **BFF de MFA challenge** — proxy `POST /api/auth/mfa/challenge`
 * vers `POST /v1/auth/mfa/challenge` (backend NestJS).
 *
 * Traite les 2 cas terminaux :
 *   1. **Succès (200)** (`MfaChallengeResponse`) — cookie `guc_session`
 *      posé par le backend (`Set-Cookie`), extrait et re-posé sur le
 *      domaine frontend. Le body `{ session }` est renvoyé tel quel
 *      (métadonnées uniquement — pas de token).
 *   2. **Erreur (400/401/403)** — relai AS-IS du problem-details.
 *      Le client lit `err.problem.code` pour décider de la suite (retry,
 *      redirect /login, etc.).
 *
 * ⚠️ **Aucune re-validation du mot de passe** — le `challengeToken`
 *    (HMAC signé, émis par `/v1/auth/login` dans le 401
 *    `auth.mfa_required`) prouve que l'étape 1 (password) a réussi.
 *    Le client n'a pas besoin de re-soumettre le mot de passe.
 *
 * ⚠️ **Flow complet (2 étapes)** :
 *      1. `POST /api/auth/login` → 401 `auth.mfa_required` +
 *         `challengeToken` → hook `use-login` redirige vers
 *         `/mfa?token=<challengeToken>`.
 *      2. Utilisateur tape un code TOTP → formulaire POST
 *         `POST /api/auth/mfa/challenge` avec
 *         `{ challengeToken, totpCode }` (OU `recoveryCode`) →
 *         ce BFF → backend → cookie `guc_session` posé → hook
 *         `use-mfa-challenge` redirige vers `/`.
 *
 * ⚠️ **Retry-safe dans la fenêtre du challenge** — un code TOTP faux
 *    (401 `auth.mfa_invalid`) n'invalide PAS le challenge token. Le
 *    client peut réessayer avec le même `challengeToken` et un nouveau
 *    code. Compteurs :
 *      - **5 essais max par token** (`MfaChallengeRateLimiter`,
 *        Redis) → 401 `auth.mfa_challenge_too_many_attempts` ;
 *      - **10 échecs max par user sur 15 min** → 403 `auth.user_locked` ;
 *      - **TTL 5 min** du challenge token → 401
 *        `auth.mfa_challenge_expired`.
 *    Le hook `use-mfa-challenge` gère ces cas (retry silencieux sur
 *    `mfa_invalid`, redirect `/login` sur les 3 autres).
 *
 * ⚠️ **Réutilise `serverFetchRaw`** (`@/lib/api/server`) — cookie
 *    httpOnly auto-forwardé (lu via `cookies()` et posé dans le header
 *    `Cookie:` de la requête backend — utile car `SessionGuard` n'est
 *    PAS nécessaire ici, mais le cookie reste dans la requête pour
 *    d'éventuels logs côté backend).
 *
 * ⚠️ **Réutilise `bff.ts`** — `problemResponse`, `extractSessionToken`,
 *    `computeMaxAgeSeconds`, `setSessionCookie`, `relayBackendResponse`.
 *    Pas d'inline helpers (DRY).
 *
 * ⚠️ **Order of checks** — `!backendRes.ok` AVANT le parse succès.
 *    Contrairement au login BFF (qui teste `isMfaRequired` en premier
 *    pour gérer le cas défensif 200+requiresMfa), le MFA challenge
 *    n'a PAS de shape ambiguë : soit 200 (`MfaChallengeResponse`), soit
 *    4xx/5xx (problem-details). On peut donc brancher sur le status
 *    HTTP directement, sans type guard.
 *
 * ⚠️ **Pas de validation Zod côté BFF** — le backend valide déjà avec
 *    `MfaChallengeSchema` (`ZodValidationPipe`). Dupliquer créerait un
 *    drift silencieux. Le BFF ne fait QUE forward.
 *
 * ⚠️ **`Content-Length: 0` / body absent** — non applicable ici : le
 *    body est REQUIS (`{ challengeToken, totpCode | recoveryCode }`).
 *    Un body vide sera rejeté par le backend (Zod `refine` → 400
 *    `VALIDATION_ERROR`), relayé AS-IS par ce BFF.
 *
 * Dépend de :
 *   - `next/server` (`NextResponse`, `NextRequest`)
 *   - `@workspace/contracts` (`AuthControllerMfaChallengeEndpointBody`,
 *     `MfaChallengeResponse`)
 *   - `@/lib/api/bff` (5 helpers : `problemResponse`,
 *     `extractSessionToken`, `computeMaxAgeSeconds`, `setSessionCookie`,
 *     `relayBackendResponse`)
 *   - `@/lib/api/server` (`serverFetchRaw`)
 *   - `@/lib/constants/config` (`APP`, `COOKIE`)
 *
 * Backend consommé :
 *   - `POST /v1/auth/mfa/challenge` → `MfaChallengeResponse` (200) OU
 *     problem-details :
 *       - **400** — body invalide (ni totpCode ni recoveryCode, ou les 2).
 *       - **401** — `auth.mfa_challenge_invalid` (token forgé/malformé),
 *         `auth.mfa_challenge_expired` (TTL 5 min), `auth.mfa_invalid`
 *         (code TOTP/recovery faux), `auth.mfa_challenge_too_many_attempts`
 *         (5 essais), `auth.mfa_challenge_fingerprint_mismatch` (mode
 *         strict UA).
 *       - **403** — `auth.user_locked` (10 échecs consécutifs sur 15 min),
 *         `auth.user_disabled` (compte désactivé).
 *       - **502** — `oauth.exchange_failed` (jamais ici — c'est MFA, pas
 *         OAuth). Inclure par exhaustivité des erreurs 5xx possibles.
 *
 * Migration d'origine : `0002_identity`, `0019_channels_security`.
 */

import { NextResponse, type NextRequest } from 'next/server';

import type {
  AuthControllerMfaChallengeEndpointBody,
  MfaChallengeResponse,
} from '@workspace/contracts';

import {
  computeMaxAgeSeconds,
  extractSessionToken,
  problemResponse,
  relayBackendResponse,
  resolveDeviceId,
  setDeviceIdCookie,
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
 * Traite une demande de validation MFA (étape 2 du flow login).
 *
 * @param request - Requête Next.js entrante (body JSON
 *                  `MfaChallengeRequest` — `{ challengeToken, totpCode }`
 *                  OU `{ challengeToken, recoveryCode }`).
 * @returns `NextResponse` :
 *   - **200 + `MfaChallengeResponse` + `Set-Cookie`** si succès
 *     (cookie `guc_session` re-posé sur le domaine frontend).
 *   - **400 / 401 / 403 + problem-details** si erreur backend
 *     (relayé AS-IS — voir liste dans le JSDoc d'en-tête).
 *   - **502 `bff.backend_unreachable`** si backend injoignable.
 *   - **400 `bff.invalid_json`** si body non-JSON.
 *   - **502 `bff.invalid_backend_response`** si backend retourne une
 *     réponse illisible.
 *   - **502 `bff.missing_session_cookie`** si backend 200 sans
 *     `Set-Cookie` (bug backend — ne devrait jamais arriver).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  // ── 1. Parser le body (rejet local si malformé) ──────────────────────
  let body: AuthControllerMfaChallengeEndpointBody;
  try {
    body = (await request.json()) as AuthControllerMfaChallengeEndpointBody;
  } catch {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-request',
      title: 'Corps de requête invalide',
      status: 400,
      detail: 'Le body n’est pas un JSON valide.',
      code: 'bff.invalid_json',
    });
  }

  const deviceId = resolveDeviceId(request.cookies.get(COOKIE.deviceIdName)?.value);
  const acceptLanguage = request.headers.get('accept-language');
  const userAgent = request.headers.get('user-agent');

  // ── 2. Forward au backend via serverFetchRaw ─────────────────────────
  let backendRes: Response;
  try {
    backendRes = await serverFetchRaw('/v1/auth/mfa/challenge', {
      method: 'POST',
      body,
      headers: {
        'X-Device-Id': deviceId,
        ...(acceptLanguage ? { 'Accept-Language': acceptLanguage } : {}),
        ...(userAgent ? { 'User-Agent': userAgent.slice(0, 512) } : {}),
      },
    });
  } catch {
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

  // ── 3. Erreur backend — relayer AS-IS, AUCUN cookie ──────────────────
  //
  // ⚠️ **Ne pas toucher au cookie** — si le backend renvoie 401
  //    (mauvais code TOTP, challenge expiré, etc.), la session
  //    existante (ou son absence) doit rester inchangée côté frontend.
  //    Le client (`use-mfa-challenge`) décide de la suite (retry
  //    silencieux sur `mfa_invalid`, redirect /login sur les erreurs
  //    définitives).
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
    return relayBackendResponse(backendRes, data);
  }

  // ── 4. Succès — parser, extraire le cookie, re-poser ────────────────
  let data: MfaChallengeResponse;
  try {
    data = (await backendRes.json()) as MfaChallengeResponse;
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
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Cookie de session manquant',
      status: 502,
      detail: 'Le backend n’a pas émis de cookie de session. Contactez le support.',
      code: 'bff.missing_session_cookie',
    });
  }

  const maxAge = computeMaxAgeSeconds(data.session.expiresAt, SESSION_FALLBACK_MAX_AGE_S);
  const response = NextResponse.json(data, { status: 200 });
  setSessionCookie(response, COOKIE.sessionName, token, maxAge, APP.isProduction);
  setDeviceIdCookie(response, COOKIE.deviceIdName, deviceId, APP.isProduction);
  return response;
}
