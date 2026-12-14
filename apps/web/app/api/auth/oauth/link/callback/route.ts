/**
 * Rôle : Route handler Next.js — **cible de la popup callback pour
 * lier un compte OAuth** (`/api/auth/oauth/link/callback`). Appelée
 * par le provider OAuth après consentement, dans une **popup dédiée**
 * ouverte par `useOAuthLinkPopup`. Retourne une page HTML minimale
 * qui `postMessage({ type: 'oauth-link-callback', code, state })` au
 * parent (`window.opener`) puis ferme la popup.
 *
 * **Flow complet** :
 *   1. User clique « Lier Google » sur `/me/security/oauth`.
 *   2. `useOAuthLinkPopup` appelle `oauthApi.authorizeLink('google')`
 *      → `{ authorizationUrl, state }`.
 *   3. `window.open(authorizationUrl, ...)` ouvre une popup.
 *   4. User consent chez Google → Google 302 vers
 *      `<WEB_PUBLIC_URL>/api/auth/oauth/link/callback?code=...&state=...`.
 *   5. **Ce handler** retourne HTML qui `postMessage` la payload au
 *      parent (`window.opener`) puis `window.close()`.
 *   6. Le parent (`useOAuthLinkPopup`) reçoit la payload via `message`
 *      event, appelle `POST /v1/auth/oauth/google/link` avec
 *      `{ code, state }` → backend valide le state, échange le code,
 *      crée l'identité → `{ linked: true, identity }`.
 *   7. `useOAuthLinkPopup.onSuccess` invalide
 *      `authKeys.oauthIdentities()` → liste re-fetch.
 *
 * ⚠️ **Différence avec `/api/auth/callback`** — le login callback
 *    (`app/api/auth/callback/route.ts`) fait une **redirection HTTP**
 *    (`NextResponse.redirect`) parce que c'est une navigation pleine
 *    page dans l'onglet principal. Ce handler-ci retourne du **HTML
 *    avec `postMessage`** parce que c'est une popup qui communique
 *    avec son opener via `window.postMessage` (pas de navigation).
 *
 * ⚠️ **`window.opener` — validation côté browser** — le script
 *    vérifie `window.opener` non-null avant `postMessage`. Si null
 *    (URL ouverte directement, pas par notre app), affiche un
 *    message d'erreur et NE poste PAS — le parent time-out après
 *    5 min (`CALLBACK_TIMEOUT_MS`).
 *
 * ⚠️ **`targetOrigin` — `request.nextUrl.origin`** — la payload est
 *    postée vers l'origin exact du parent (`request.nextUrl.origin`).
 *    Empêche un opener d'un autre origin de recevoir la payload
 *    (défense en profondeur — le parent valide de toute façon
 *    `e.origin === window.location.origin`).
 *
 *    ⚠️ **Caveat proxy** — si l'app est derrière un proxy qui
 *       réécrit le `Host` header, `request.nextUrl.origin` peut
 *       différer de `window.location.origin` côté browser. Dans ce
 *       cas, remplacer par `'*'` (le parent valide `e.origin` de
 *       toute façon, donc safe).
 *
 * ⚠️ **XSS-safe payload injection** — `JSON.stringify(payload)`
 *    échappe `<` → `\u003c` pour éviter une injection `</script>`
 *    via un `code` ou `state` malveillant. Le `code` et le `state`
 *    viennent du provider OAuth (trusted) MAIS défense en
 *    profondeur obligatoire (standard OWASP pour JSON → HTML).
 *
 * ⚠️ **Cache NO-STORE obligatoire** — le `code` OAuth est mono-usage
 *    mais reste un secret. `Cache-Control: no-store` +
 *    `Pragma: no-cache` + `Expires: 0` empêchent le cache
 *    navigateur/proxy de stocker la réponse.
 *
 * ⚠️ **`Referrer-Policy: no-referrer`** — si un asset (favicon…)
 *    est chargé depuis cette page, le `code` ne fuitera PAS dans
 *    le header `Referer` vers un tiers.
 *
 * ⚠️ **`X-Frame-Options: DENY`** — défense en profondeur (cette
 *    page ne doit JAMAIS être iframée, elle contient un code).
 *
 * ⚠️ **`X-Content-Type-Options: nosniff`** — empêche le browser
 *    d'inférer un autre content-type (défense MIME-sniffing).
 *
 * ⚠️ **`Content-Security-Policy`** — autorise uniquement le script
 *    inline (obligatoire pour `postMessage` + `close`) + interdit
 *    TOUT autre chargement (`default-src 'none'`). Le code OAuth
 *    reste sur la page, aucun exfiltration possible via CSP
 *    violation reports (pas de `report-uri`).
 *
 * ⚠️ **Timeout 300ms avant `window.close()`** — laisse le temps au
 *    `postMessage` d'être délivré (synchrone en pratique, mais
 *    300ms est une marge sûre) ET au parent de traiter le message.
 *    Un `window.close()` immédiat peut couper le message en transit
 *    sur certains browsers (Safari, Firefox).
 *
 * ⚠️ **3 cas terminaux gérés** :
 *      - **Succès** (`code` + `state` présents) → `postMessage`
 *        `{ code, state }` → close.
 *      - **Erreur provider** (`?error=access_denied…`) → `postMessage`
 *        `{ code: '', state }` → close. Le parent appelle
 *        `oauthApi.link(provider, { code: '', state })` → backend
 *        rejette 400 `oauth.code_invalid` → toast erreur.
 *      - **Params invalides** (ni code ni state) → `postMessage`
 *        `{ code: '', state: '' }` → close. Backend rejette →
 *        toast erreur.
 *    Tous les cas **ferment la popup** — pas de fenêtre fantôme.
 *
 * ⚠️ **Logs** — un code OAuth dans les logs serveur est un risque
 *    sécurité (le code permet d'obtenir les tokens provider). Ce
 *    handler NE LOGGE PAS `code` ni `state`. En cas de bug, logger
 *    uniquement la présence (`code: present|missing`) pour le debug.
 *
 * Dépend de :
 *   - `next/server` (`NextResponse`, `NextRequest`)
 *
 * Utilisé par :
 *   - `features/auth/hooks/oauth/use-oauth-link-popup.ts` — le hook
 *     qui ouvre la popup attend le `postMessage` émis par ce handler.
 *   - `features/auth/components/link-oauth-button.tsx` — le bouton
 *     qui déclenche le flow.
 *   - `app/[locale]/(app)/me/security/oauth/page.tsx` — page
 *     « Comptes liés ».
 *
 * Migrations d'origine :
 *   - `0002_identity` (`user_identity_providers`)
 *   - `0011_row_level_security` (RLS self + WITH CHECK user_id)
 */

import { NextResponse, type NextRequest } from 'next/server';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Type discriminant du `postMessage` — DOIT matcher la constante
 * `CALLBACK_MESSAGE_TYPE` de `use-oauth-link-popup.ts`. Un mismatch
 * ferait ignorer le message par le parent (timeout 5 min).
 */
const CALLBACK_MESSAGE_TYPE = 'oauth-link-callback';

/**
 * Délai avant `window.close()` — laisse le temps au `postMessage`
 * d'être délivré. 300ms = marge sûre sur Safari/Firefox
 * (généralement synchrone, mais une marge évite les race
 * conditions).
 */
const CLOSE_DELAY_MS = 300;

/**
 * Taille maximale des paramètres `code` / `state` — défense en
 * profondeur (le backend a ses propres Zod limits, mais on évite
 * de générer un HTML géant si un attaquant spam l'endpoint avec
 * un `code` de 10 MB).
 */
const MAX_PARAM_LENGTH = 4096;

/**
 * Headers HTTP de la réponse HTML — sécurité maximale pour une
 * page qui contient un code OAuth.
 *
 * ⚠️ **`'unsafe-inline'` pour script/style** — obligatoire car le
 *    script est inline (postMessage + close) et le style est
 *    inline (spinner). Aucun chargement externe autorisé.
 *    `default-src 'none'` bloque tout le reste.
 */
const HTML_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store, no-cache, must-revalidate, private',
  pragma: 'no-cache',
  expires: '0',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'content-security-policy':
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
} as const;

// ════════════════════════════════════════════════════════════════════════════
// HANDLER
// ════════════════════════════════════════════════════════════════════════════

/**
 * GET — reçoit la redirection du provider OAuth et `postMessage` la
 * payload au parent.
 *
 * @param request - Requête Next.js (contient `nextUrl.searchParams`
 *                  + `nextUrl.origin`).
 * @returns `NextResponse` 200 HTML (jamais de redirect — le browser
 *          ferme la popup via `window.close()`).
 *
 * **Ne throw jamais** — toutes les erreurs (params manquants,
 * configuration invalide) sont traduites en HTML qui `postMessage`
 * quand même (code vide) pour éviter un timeout du parent.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const searchParams = request.nextUrl.searchParams;

  // ── 1. Lecture + validation des params ────────────────────────────
  //
  // ⚠️ **Defense in depth** — `code` et `state` sont trusted
  //    (émis par Google/Facebook/Apple + notre backend), mais on
  //    cape à `MAX_PARAM_LENGTH` pour éviter un HTML géant si
  //    l'endpoint est spammé.
  const rawCode = searchParams.get('code');
  const rawState = searchParams.get('state');
  const providerError = searchParams.get('error');
  const providerErrorDescription = searchParams.get('error_description');

  const code = rawCode && rawCode.length <= MAX_PARAM_LENGTH ? rawCode : '';
  const state = rawState && rawState.length <= MAX_PARAM_LENGTH ? rawState : '';

  // ── 2. Déterminer l'état (succès / erreur provider / invalide) ─────
  //
  // 3 cas :
  //   a. `providerError` présent → le provider a refusé
  //      (`access_denied`, etc.) → on poste `{ code: '', state }`
  //      (state peut être présent).
  //   b. `code` ET `state` présents → succès → on poste
  //      `{ code, state }`.
  //   c. Sinon (params manquants, pas d'error) → état invalide → on
  //      poste `{ code: '', state: state ?? '' }` (backend rejettera).
  const isProviderError = providerError !== null;
  const isSuccess = !isProviderError && code !== '' && state !== '';

  // ── 3. Construire la payload à postMessage ────────────────────────
  //
  // ⚠️ **`code` et `state` TOUJOURS strings** — le parent valide
  //    `typeof data.code === 'string' && typeof data.state === 'string'`.
  //    Un `undefined` ferait ignorer le message (parent timeout 5 min).
  const payload: {
    type: typeof CALLBACK_MESSAGE_TYPE;
    code: string;
    state: string;
    error?: string;
    errorDescription?: string;
  } = {
    type: CALLBACK_MESSAGE_TYPE,
    code: isSuccess ? code : '',
    state: state ?? '',
  };

  // Optionnel : ajouter les infos d'erreur pour debug côté client
  if (isProviderError) {
    payload.error = providerError;
    if (providerErrorDescription) {
      payload.errorDescription = providerErrorDescription;
    }
  }

  // ── 4. Construire le HTML ─────────────────────────────────────────
  const origin = request.nextUrl.origin;
  const html = renderPopupHtml({
    payload,
    targetOrigin: origin,
    isSuccess,
    providerError,
  });

  return new NextResponse(html, {
    status: 200,
    headers: HTML_HEADERS,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS PRIVÉS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sérialise un objet en JSON sûr pour injection dans un `<script>`.
 *
 * ⚠️ **Échappe `<` → `\u003c`** — empêche une injection
 *    `</script>` via un `code` ou `state` contenant cette séquence.
 *    Standard OWASP pour l'injection JSON dans HTML.
 */
function safeJson(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

/**
 * Échappe les caractères HTML basiques pour les valeurs injectées
 * dans le `<title>` et les paragraphes.
 *
 * ⚠️ **Seulement pour les valeurs affichées dans le HTML** — les
 *    valeurs injectées dans le `<script>` passent par `safeJson()`
 *    (échappement JSON).
 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Props internes de `renderPopupHtml`.
 */
interface RenderPopupHtmlProps {
  /** Payload à postMessage (déjà validée + normalisée). */
  payload: {
    type: string;
    code: string;
    state: string;
    error?: string;
    errorDescription?: string;
  };
  /** Origin cible du `postMessage` (doit matcher le parent). */
  targetOrigin: string;
  /** `true` si succès (code + state présents). */
  isSuccess: boolean;
  /** Message d'erreur du provider (si présent). */
  providerError: string | null;
}

/**
 * Génère le HTML de la popup.
 *
 * ⚠️ **Minimal + auto-close** — l'utilisateur voit une page
 *    « Fermeture… » pendant 300ms, puis la fenêtre se ferme. Pas
 *    de branding, pas de liens, pas de distraction.
 *
 * ⚠️ **Fallback `window.opener` null** — affiche un message
 *    d'erreur permanent (pas de `close`) — l'utilisateur ferme
 *    manuellement.
 *
 * ⚠️ **`targetOrigin` — JSON-escaped** — le browser accepte
 *    uniquement un literal JSON string. Un `targetOrigin` avec des
 *    caractères spéciaux casserait la syntaxe sans `safeJson()`.
 *
 * ⚠️ **String escaping dans le `<script>`** — les messages
 *    d'erreur (`Fenêtre non autorisée`, etc.) utilisent des
 *    guillemets doubles en JS pour éviter d'avoir à échapper les
 *    apostrophes françaises (`n'a`, `l'`).
 */
function renderPopupHtml({
  payload,
  targetOrigin,
  isSuccess,
  providerError,
}: RenderPopupHtmlProps): string {
  const payloadJson = safeJson(payload);
  const originJson = safeJson(targetOrigin);

  // Message affiché selon l'état
  const title = isSuccess
    ? 'Fermeture de la fenêtre…'
    : providerError
      ? 'Connexion annulée.'
      : 'Fermeture de la fenêtre…';

  const subtitle = isSuccess
    ? 'Closing window…'
    : providerError
      ? 'Vous pouvez fermer cette fenêtre.'
      : 'Closing window…';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${escapeHtml(title)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      background: #f8f9ff;
      color: #0b1c30;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
    }
    .container {
      text-align: center;
      max-width: 22rem;
    }
    .spinner {
      width: 28px;
      height: 28px;
      border: 3px solid #e2e8f0;
      border-top-color: #2878b8;
      border-radius: 50%;
      margin: 0 auto 1rem;
      animation: spin 800ms linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    .title {
      font-size: 0.9375rem;
      font-weight: 600;
      margin: 0 0 0.25rem;
    }
    .subtitle {
      font-size: 0.8125rem;
      color: #64748b;
      margin: 0;
    }
    .error .spinner {
      display: none;
    }
    .error .title {
      color: #dc2626;
    }
  </style>
</head>
<body>
  <main class="container${providerError ? ' error' : ''}" id="root">
    <div class="spinner" aria-hidden="true"></div>
    <p class="title">${escapeHtml(title)}</p>
    <p class="subtitle">${escapeHtml(subtitle)}</p>
  </main>
  <script>
    (function () {
      var payload = ${payloadJson};
      var targetOrigin = ${originJson};
      var root = document.getElementById('root');

      function showError(titleText, subtitleText) {
        root.classList.add('error');
        root.innerHTML = '<p class="title"></p><p class="subtitle"></p>';
        var titleEl = root.querySelector('.title');
        var subtitleEl = root.querySelector('.subtitle');
        if (titleEl) titleEl.textContent = titleText;
        if (subtitleEl) subtitleEl.textContent = subtitleText;
      }

      try {
        var opener = window.opener;
        if (!opener || opener.closed) {
          showError(
            "Fenêtre non autorisée.",
            "Cette fenêtre n'a pas été ouverte par GUC. Vous pouvez la fermer."
          );
          return;
        }

        opener.postMessage(payload, targetOrigin);

        setTimeout(function () {
          try { window.close(); } catch (_e) {}
        }, ${CLOSE_DELAY_MS});
      } catch (e) {
        showError(
          "Erreur de communication.",
          "Vous pouvez fermer cette fenêtre manuellement."
        );
      }
    })();
  </script>
</body>
</html>`;
}
