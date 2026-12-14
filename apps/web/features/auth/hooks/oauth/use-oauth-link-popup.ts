/**
 * Rôle : Hook `useMutation` **haut niveau** pour le flow **link OAuth
 * popup** — encapsule TOUTE l'orchestration browser (autorisation JSON
 * → popup → `postMessage` → POST final) en une seule mutation. C'est
 * le hook RECOMMANDÉ pour l'UI standard (page « Comptes liés »).
 *
 * **Flow complet (une seule mutation `linkPopup.mutate('google')`)** :
 *
 *   1. `POST /v1/me/oauth/:provider/authorize` (via `oauthApi`) →
 *      `{ authorizationUrl, state }` (session requise, flow `'link'`
 *      + `userId` signés HMAC, nonce Redis one-shot).
 *   2. `window.open(authorizationUrl, …)` — ouvre la popup provider.
 *   3. Écoute `postMessage({ type: 'oauth-link-callback', code,
 *      state })` de la popup (route handler Next.js
 *      `<webPublicUrl>/api/auth/oauth/link/callback`).
 *   4. `POST /v1/auth/oauth/:provider/link` avec `{ code, state }` →
 *      `{ linked: true, identity }`.
 *   5. `queryClient.invalidateQueries({ queryKey: authKeys.oauthIdentities.all() })`
 *      → `useOAuthIdentities()` re-fetch automatiquement.
 *
 * ⚠️ **Différence avec `useOAuthLink`** — `useOAuthLink` est la
 *    **mutation bas niveau** (POST final uniquement, attend un
 *    `{ code, state }` déjà obtenu). Ce hook-ci orchestre TOUTE la
 *    partie browser (popup lifecycle) ET fait la mutation finale.
 *    Pour l'UI standard, utiliser CE hook. Pour des tests ou des
 *    flows custom (popup cachée, code hardcodé), utiliser
 *    `useOAuthLink` directement.
 *
 * ⚠️ **`isPending` couvre les 3 phases** — autorisation JSON, attente
 *    consentement popup, POST final. L'utilisateur voit le bouton
 *    désactivé de bout en bout (bon UX).
 *
 * ⚠️ **Popup cleanup** — 3 cas gérés :
 *      - **popup bloquée** (`window.open` retourne `null`) →
 *        `OAuthLinkPopupError('popup_blocked')` — l'utilisateur doit
 *        autoriser les popups pour le site ;
 *      - **popup fermée manuellement** (polling 500ms) →
 *        `OAuthLinkPopupError('popup_closed')` — l'utilisateur a
 *        annulé ;
 *      - **timeout 5 min** (consentement trop long) →
 *        `OAuthLinkPopupError('popup_timeout')` — la fenêtre se ferme
 *        automatiquement.
 *
 * ⚠️ **Component unmount** — un `useEffect` cleanup ferme la popup
 *    si le composant se démonte pendant l'attente (navigation
 *    utilisateur). Le message listener est retiré, la popup est
 *    fermée. La mutation continue en background mais l'erreur est
 *    silencieuse (composant démonté). Pas de fuite de listener ni de
 *    fenêtre fantôme.
 *
 * ⚠️ **`e.origin` strict** — l'écouteur de `message` ne traite QUE
 *    les messages dont `origin === window.location.origin`. Empêche
 *    un site tiers de forger un `{ type: 'oauth-link-callback' }` et
 *    d'injecter un faux `code` (défense en profondeur CSRF).
 *
 * ⚠️ **Pas de `setSession` / `setQueryData(authKeys.me())`** — comme
 *    `useOAuthLink`. Un link n'affecte NI le profil NI la session.
 *    Seul `authKeys.oauthIdentities.all()` est invalidé.
 *
 * ⚠️ **Pas de `router.push` / `router.refresh`** — l'utilisateur reste
 *    sur la page « Comptes liés ». Un toast via `options.onSuccess`
 *    suffit.
 *
 * ⚠️ **Erreurs différenciées côté caller** :
 *      - `err instanceof OAuthLinkPopupError` → `err.code` ∈
 *        `'popup_blocked' | 'popup_closed' | 'popup_timeout'` (erreurs
 *        locales, pas de requête backend) ;
 *      - `err instanceof ApiError` (via `toApiError`) → `getErrorCode(err)`
 *        ∈ `'oauth.already_linked'`, `'oauth.identity_linked_elsewhere'`,
 *        `'oauth.state_invalid'`, `'oauth.state_user_mismatch'`,
 *        `'auth.session_required'`, etc. (erreurs backend).
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`, `useQueryClient`)
 *   - `react` (`useEffect`, `useRef`)
 *   - `@workspace/contracts` (`OAuthIdentityResponseProvider`,
 *     `OAuthLinkResponse`)
 *   - `@/features/auth/oauth/api` (`oauthApi.authorizeLink`,
 *     `oauthApi.link`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *   - `@/lib/state/query-keys` (`authKeys.oauthIdentities`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/oauth/page.tsx` — page « Comptes
 *     liés » (bouton « Lier Google / Facebook / Apple »).
 *   - `features/auth/components/link-oauth-button.tsx` — bouton
 *     recommandé (wrapper minimal autour de ce hook).
 *   - `features/auth/flows/oauth-identities-flow.tsx` — orchestrateur
 *     UI de la page.
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_identity_providers)
 *   - `0011_row_level_security` (RLS self)
 */

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import type { OAuthIdentityResponseProvider, OAuthLinkResponse } from '@workspace/contracts';

import { oauthApi } from '@/features/auth/oauth/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { authKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Timeout total du consentement provider (5 minutes) — au-delà, on
 * ferme la popup et on émet `popup_timeout`. Délai généreux : un
 * utilisateur qui doit se reconnecter à Google + passer sa 2FA peut
 * prendre 1-2 minutes.
 */
const CALLBACK_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Intervalle de polling pour détecter la fermeture manuelle de la
 * popup par l'utilisateur. 500ms = compromis réactivité / coût CPU
 * (le polling fait juste `popup.closed`, très léger).
 */
const POPUP_POLL_INTERVAL_MS = 500;

/**
 * Features `window.open` — popup centré, taille OAuth standard. PAS de
 * `noopener` : la popup DOIT pouvoir accéder à `window.opener` pour
 * poster le `postMessage` de retour.
 */
const POPUP_FEATURES = 'width=520,height=640,popup=1';

/**
 * Nom de la fenêtre popup — préfixé par provider pour éviter les
 * collisions si 2 providers sont lancés en parallèle (cas rare mais
 * possible si l'utilisateur clique très vite sur 2 boutons).
 */
const POPUP_NAME = (provider: string): string => `oauth-link-${provider}`;

/**
 * Type discriminant du `postMessage` émis par la popup callback
 * (`/api/auth/oauth/link/callback`).
 */
const CALLBACK_MESSAGE_TYPE = 'oauth-link-callback';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Alias pour `OAuthIdentityResponseProvider` (contrat OpenAPI).
 */
type OAuthProvider = OAuthIdentityResponseProvider;

/**
 * Codes d'erreur spécifiques au flow popup (indépendants du backend).
 *
 * ⚠️ **Distingue** les erreurs **locales** (popup bloquée, fermée,
 *    timeout) des erreurs **backend** (`ApiError` — `oauth.already_linked`,
 *    etc.). Le caller peut brancher :
 *    ```ts
 *    if (err instanceof OAuthLinkPopupError) {
 *      // message spécifique au code err.code
 *    } else {
 *      // err est un ApiError → getErrorCode(err)
 *    }
 *    ```
 */
export type OAuthLinkPopupErrorCode = 'popup_blocked' | 'popup_closed' | 'popup_timeout';

/**
 * Erreur levée par le flow popup pour les cas non-backend.
 *
 * ⚠️ **Le message est déjà user-friendly** — utilisable tel quel dans
 *    un toast.
 */
export class OAuthLinkPopupError extends Error {
  constructor(
    public readonly code: OAuthLinkPopupErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OAuthLinkPopupError';
  }
}

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseOAuthLinkPopupOptions {
  /** Appelé sur succès — afficher un toast « Compte {provider} lié ». */
  onSuccess?: (data: OAuthLinkResponse) => void;
  /**
   * Appelé sur erreur — narrow sur `OAuthLinkPopupError` OU
   * `getErrorCode(toApiError(err))` (voir `OAuthLinkPopupErrorCode` +
   * liste backend dans le JSDoc d'en-tête).
   */
  onError?: (error: unknown) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPER PRIVÉ — attente du postMessage du callback
// ════════════════════════════════════════════════════════════════════════════

/**
 * Attend le `postMessage` émis par la popup callback.
 *
 * **3 issues terminales** :
 *   - **`message` valide** → resolve `{ code, state }` ;
 *   - **popup fermée manuellement** (polling) → reject
 *     `OAuthLinkPopupError('popup_closed')` ;
 *   - **timeout global** → reject `OAuthLinkPopupError('popup_timeout')`.
 *
 * ⚠️ **Cleanup obligatoire** — `cleanup()` retire le listener ET
 *    clear les 2 timers. Appelé sur CHAQUE branche terminale (resolve
 *    et reject) pour éviter les fuites (listener zombie sur
 *    `window.message`, timers actifs).
 *
 * ⚠️ **`e.origin` strict** — un message d'un autre origin est ignoré
 *    silencieusement (défense CSRF — un site malveillant ne peut pas
 *    injecter un faux `code`).
 *
 * ⚠️ **Validation `e.data.code`/`state`** — un message correctement
 *    typé mais avec des champs invalides (undefined, non-string) est
 *    ignoré. Le backend validera de toute façon, mais on évite une
 *    requête inutile.
 *
 * @param popup     Référence `window` retournée par `window.open`.
 * @param timeoutMs Timeout total (défaut `CALLBACK_TIMEOUT_MS`).
 * @returns `{ code, state }` — payload validé.
 */
function waitForLinkCallback(
  popup: Window,
  timeoutMs: number,
): Promise<{ code: string; state: string }> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new OAuthLinkPopupError('popup_timeout', 'Délai de consentement dépassé. Réessayez.'));
    }, timeoutMs);

    const poller = setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(
          new OAuthLinkPopupError('popup_closed', 'Fenêtre de consentement fermée. Réessayez.'),
        );
      }
    }, POPUP_POLL_INTERVAL_MS);

    function onMessage(e: MessageEvent): void {
      // ── 1. Origin strict ─────────────────────────────────────────
      if (e.origin !== window.location.origin) return;

      // ── 2. Shape du message ──────────────────────────────────────
      const data = e.data as { type?: unknown; code?: unknown; state?: unknown } | null;
      if (!data || data.type !== CALLBACK_MESSAGE_TYPE) return;
      if (typeof data.code !== 'string' || typeof data.state !== 'string') {
        return;
      }

      // ── 3. Résolution ────────────────────────────────────────────
      cleanup();
      resolve({ code: data.code, state: data.state });
    }

    window.addEventListener('message', onMessage);

    function cleanup(): void {
      clearTimeout(timeout);
      clearInterval(poller);
      window.removeEventListener('message', onMessage);
    }
  });
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook haut niveau — orchestre TOUT le flow link OAuth popup en une
 * seule mutation.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<OAuthLinkResponse, Error, OAuthProvider>` —
 *          `mutate(provider)` déclenche le flow complet ;
 *          `isPending` couvre les 3 phases (autorisation JSON,
 *          attente popup, POST final) ; `error` peut être
 *          `OAuthLinkPopupError` OU `ApiError`.
 *
 * @example Bouton standard « Lier Google »
 *   ```tsx
 *   'use client';
 *   import { useOAuthLinkPopup, OAuthLinkPopupError } from
 *     '@/features/auth/hooks/oauth/use-oauth-link-popup';
 *
 *   function LinkOAuthButton({ provider }: { provider: OAuthProvider }) {
 *     const linkPopup = useOAuthLinkPopup({
 *       onSuccess: () => toast.success(`Compte ${provider} lié !`),
 *       onError: (err) => {
 *         if (err instanceof OAuthLinkPopupError) {
 *           // Erreurs locales (popup bloquée / fermée / timeout)
 *           toast.error(err.message);
 *           return;
 *         }
 *         // Erreurs backend (ApiError)
 *         const code = getErrorCode(toApiError(err));
 *         if (code === 'oauth.already_linked') {
 *           toast.warning('Vous avez déjà lié un compte de ce provider.');
 *         } else if (code === 'oauth.identity_linked_elsewhere') {
 *           toast.error('Ce compte est déjà lié à un autre compte GUC.');
 *         } else {
 *           toast.error('Liaison impossible. Réessayez.');
 *         }
 *       },
 *     });
 *
 *     return (
 *       <button
 *         onClick={() => linkPopup.mutate(provider)}
 *         disabled={linkPopup.isPending}
 *       >
 *         {linkPopup.isPending ? 'Liaison…' : `Lier ${provider}`}
 *       </button>
 *     );
 *   }
 *   ```
 *
 * @example Page « Comptes liés » complète (3 providers)
 *   ```tsx
 *   import { OAUTH_PROVIDERS } from '@/lib/constants/config';
 *
 *   function LinkedAccountsPage() {
 *     const identities = useOAuthIdentities();
 *     const linkPopup = useOAuthLinkPopup();
 *     const linked = new Set(identities.data?.items.map((i) => i.provider) ?? []);
 *
 *     return (
 *       <div>
 *         {OAUTH_PROVIDERS.map((provider) => (
 *           <button
 *             key={provider}
 *             onClick={() => linkPopup.mutate(provider)}
 *             disabled={linkPopup.isPending || linked.has(provider)}
 *           >
 *             {linked.has(provider) ? `Déjà lié à ${provider}` : `Lier ${provider}`}
 *           </button>
 *         ))}
 *       </div>
 *     );
 *   }
 *   ```
 *
 * @example Gestion d'erreur granulaire (les 3 codes popup)
 *   ```tsx
 *   const linkPopup = useOAuthLinkPopup({
 *     onError: (err) => {
 *       if (err instanceof OAuthLinkPopupError) {
 *         switch (err.code) {
 *           case 'popup_blocked':
 *             toast.error('Autorisez les popups pour ce site et réessayez.');
 *             break;
 *           case 'popup_closed':
 *             toast.info('Liaison annulée.');
 *             break;
 *           case 'popup_timeout':
 *             toast.error('La connexion a expiré. Réessayez.');
 *             break;
 *         }
 *       }
 *     },
 *   });
 *   ```
 */
export function useOAuthLinkPopup(options: UseOAuthLinkPopupOptions = {}) {
  const queryClient = useQueryClient();

  /**
   * Référence à la popup courante — permet le cleanup au démontage du
   * composant (navigation utilisateur pendant l'attente).
   */
  const popupRef = useRef<Window | null>(null);

  // ── Cleanup au démontage : fermer la popup si encore ouverte ─────────
  useEffect(() => {
    return () => {
      if (popupRef.current && !popupRef.current.closed) {
        popupRef.current.close();
      }
      popupRef.current = null;
    };
  }, []);

  return useMutation<OAuthLinkResponse, Error, OAuthProvider>({
    // ══════════════════════════════════════════════════════════════════════
    // MUTATION FN — flow complet (authorize → popup → wait → link)
    // ══════════════════════════════════════════════════════════════════════

    mutationFn: async (provider) => {
      // ── 1. Récupérer l'URL d'autorisation + state (backend) ────────
      //
      // ⚠️ **`oauthApi.authorizeLink(provider)`** — POST
      //    `/v1/me/oauth/:provider/authorize` (session requise,
      //    flow `'link'` + `userId` signés HMAC, nonce Redis one-shot).
      //    En cas d'échec (network, 401, 404), l'`ApiError` est
      //    propagée et la popup n'est PAS ouverte.
      const { authorizationUrl, state } = await oauthApi.authorizeLink(provider);

      // ── 2. Ouvrir la popup ────────────────────────────────────────
      //
      // ⚠️ **Pas de `noopener`** dans `POPUP_FEATURES` — la popup a
      //    besoin de `window.opener` pour `postMessage`. `noopener`
      //    casserait le retour.
      const popup = window.open(authorizationUrl, POPUP_NAME(provider), POPUP_FEATURES);
      if (!popup) {
        throw new OAuthLinkPopupError(
          'popup_blocked',
          'La fenêtre de connexion a été bloquée par le navigateur. ' +
            'Autorisez les popups pour ce site et réessayez.',
        );
      }
      popupRef.current = popup;

      try {
        // ── 3. Attendre le postMessage du callback popup ───────────
        //
        // ⚠️ **`waitForLinkCallback` gère** : polling fermeture
        //    manuelle, timeout 5 min, validation origin strict.
        const { code } = await waitForLinkCallback(popup, CALLBACK_TIMEOUT_MS);

        // ── 4. POST final → lier le provider ───────────────────────
        //
        // ⚠️ **`oauthApi.link(provider, { code, state })`** —
        //    POST `/v1/auth/oauth/:provider/link` (session requise,
        //    anti-CSRF strict `state.userId === ctx.userId`).
        return await oauthApi.link(provider, { code, state });
      } finally {
        // ── 5. Cleanup final : fermer la popup si encore ouverte ───
        //
        // ⚠️ **`try/finally`** — garantit que la popup est fermée
        //    quelle que soit l'issue (succès, timeout, popup closed).
        //    Évite les fenêtres fantômes après un timeout ou une
        //    erreur backend.
        popupRef.current = null;
        if (!popup.closed) {
          popup.close();
        }
      }
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON SUCCESS — invalidate identities (refetch automatique)
    // ══════════════════════════════════════════════════════════════════════

    onSuccess: (data) => {
      options.onSuccess?.(data);

      // ⚠️ **`invalidateQueries(authKeys.oauthIdentities.all())`** — la
      //    liste `useOAuthIdentities()` re-fetch automatiquement, le
      //    nouveau provider apparaît sans intervention.
      //
      // ⚠️ **`void`** — fire-and-forget (le caller affiche déjà
      //    `linkPopup.isPending`).
      void queryClient.invalidateQueries({
        queryKey: authKeys.oauthIdentities.all(),
      });

      // ⚠️ **PAS `authKeys.me()`** — le profil user n'est PAS modifié.
      // ⚠️ **PAS `router.push()` / `router.refresh()`** — l'utilisateur
      //    reste sur la page.
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON ERROR — relais au caller (distingue popup vs backend)
    // ══════════════════════════════════════════════════════════════════════

    onError: (err) => {
      // ⚠️ **Pas de redirect** — l'utilisateur reste sur la page. Le
      //    caller affiche un toast adapté au type d'erreur
      //    (`OAuthLinkPopupError` vs `ApiError`).
      //
      // ⚠️ **Log différencié** — pour les erreurs backend, on utilise
      //    `getErrorMessage` (extrait `problem.detail`). Pour les
      //    erreurs popup, `err.message` suffit (déjà user-friendly).
      options.onError?.(err);

      if (err instanceof OAuthLinkPopupError) {
        console.warn(`[use-oauth-link-popup] ${err.code}:`, err.message);
      } else {
        console.warn('[use-oauth-link-popup] backend error:', getErrorMessage(toApiError(err)));
      }
    },
  });
}
