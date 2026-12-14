/**
 * Rôle : Hook `useMutation` pour **`POST /v1/auth/oauth/:provider/link`**
 * — lie un compte OAuth externe (Google, Facebook, Apple) à
 * l'utilisateur authentifié courant. Action déclenchée depuis la page
 * « Paramètres → Comptes liés ».
 *
 * **Flow SPA popup (orchestration côté composant appelant)** :
 *
 *   1. L'utilisateur clique « Lier mon compte Google ».
 *   2. Le composant appelant appelle `oauthApi.authorizeLink(provider)`
 *      → `{ authorizationUrl, state }` (endpoint backend
 *      `POST /v1/me/oauth/:provider/authorize`, session requise,
 *      flow `'link'` + `userId` signés HMAC).
 *   3. Le composant ouvre une **popup** vers `authorizationUrl`.
 *   4. L'utilisateur consent chez le provider.
 *   5. Le provider redirige la popup vers
 *      `<WEB_PUBLIC_URL>/api/auth/oauth/link/callback?code=...&state=...`
 *      (route handler Next.js).
 *   6. La route handler retourne du HTML qui `postMessage({ code,
 *      state })` à `window.opener`, puis `window.close()`.
 *   7. La fenêtre parente (cette mutation) POST `{ code, state }` à
 *      cet endpoint via `mutate({ provider, code, state })`.
 *   8. Le backend valide `state.userId === ctx.userId`
 *      (**anti-CSRF strict**), échange `code`, fetch le profil,
 *      INSERT `user_identity_providers`, retourne
 *      `{ linked: true, identity }`.
 *   9. Le hook **invalide automatiquement**
 *      `authKeys.oauthIdentities.all()` → `useOAuthIdentities()` re-fetch
 *      → la liste se met à jour.
 *
 * ⚠️ **La popup est la responsabilité du CALLER** — ce hook ne fait
 *    QUE la mutation (le POST final). L'orchestration de la popup
 *    (`window.open`, `oauthApi.authorizeLink`, écoute
 *    `postMessage`, timeout, fermeture) est gérée par le composant
 *    appelant (`features/auth/components/link-oauth-button.tsx` ou
 *    équivalent). Séparation des concerns : mutation = réseau,
 *    popup = UI.
 *
 * ⚠️ **`state` — source de vérité backend** — le state est émis par
 *    `oauthApi.authorizeLink(provider)`. Il contient
 *    `{ flow: 'link', userId, exp }` signé HMAC + nonce Redis
 *    one-shot. Le hook ne le génère PAS — il le transporte tel quel.
 *    Le backend rejette 403 `oauth.state_user_mismatch` si
 *    `state.userId !== ctx.userId` (**anti-CSRF** : empêche un
 *    attaquant de piéger une victime authentifiée pour lier le
 *    compte Google de l'attaquant au compte GUC de la victime).
 *
 * ⚠️ **Pas de redirection après succès** — l'utilisateur reste sur la
 *    page « Comptes liés ». Un toast « Compte Google lié » via
 *    `options.onSuccess` suffit. Pas de `router.push`, pas de
 *    `router.refresh` (l'état `AuthProvider` est inchangé — le profil
 *    n'est PAS modifié, seule la liste `oauthIdentities` change).
 *
 * ⚠️ **Pas de `setSession` / `setQueryData(authKeys.me())`** — la
 *    liaison d'un provider n'affecte NI le profil NI la session.
 *    Seul `authKeys.oauthIdentities.all()` doit être invalidé.
 *
 * ⚠️ **Cas d'erreur à gérer côté UI** (via `options.onError` +
 *    `getErrorCode(err)`) :
 *      - 409 `oauth.already_linked` → « Vous avez déjà lié un compte
 *        {provider}. Déliez-le d'abord. »
 *      - 409 `oauth.identity_linked_elsewhere` → « Ce compte
 *        {provider} est déjà lié à un autre compte GUC. »
 *      - 400 `oauth.state_invalid` / `state_expired` /
 *        `state_already_used` → « Lien expiré, recommencez. » (TTL
 *        ~5-10 min)
 *      - 403 `oauth.state_user_mismatch` → « Sécurité — relancez
 *        depuis vos paramètres. »
 *      - 401 `auth.session_required` → middleware redirige `/login`.
 *      - 403 `auth.user_disabled` → « Compte désactivé ».
 *
 * ⚠️ **Dépendance API** — `oauthApi.authorizeLink(provider)` est
 *    disponible (`POST /v1/me/oauth/:provider/authorize`). Le caller
 *    DOIT l'utiliser pour obtenir `{ authorizationUrl, state }`.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`, `useQueryClient`)
 *   - `@workspace/contracts` (`OAuthIdentityResponseProvider`,
 *     `OAuthLinkResponse`)
 *   - `@/features/auth/oauth/api` (`oauthApi.link`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *   - `@/lib/state/query-keys` (`authKeys.oauthIdentities`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/oauth/page.tsx` — page « Comptes
 *     liés » (bouton « Lier Google / Facebook / Apple »).
 *   - `features/auth/components/link-oauth-button.tsx` — bouton avec
 *     orchestration popup complète.
 *   - `features/auth/flows/oauth-identities-flow.tsx` — orchestrateur
 *     UI de la page.
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_identity_providers + 2 contraintes UNIQUE)
 *   - `0011_row_level_security` (RLS self + WITH CHECK user_id)
 */

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { OAuthIdentityResponseProvider, OAuthLinkResponse } from '@workspace/contracts';

import { oauthApi } from '@/features/auth/oauth/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { authKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Alias pour `OAuthIdentityResponseProvider` (contrat OpenAPI).
 */
type OAuthProvider = OAuthIdentityResponseProvider;

/**
 * Variables de la mutation — provider + `{ code, state }` obtenus depuis
 * le callback popup.
 *
 * ⚠️ **`provider` en variable (PAS en argument de hook)** — permet de
 *    lier plusieurs providers avec UNE SEULE instance de hook.
 *
 * ⚠️ **`state` — validé côté backend** — le hook transporte le state
 *    tel quel (obtenu via `oauthApi.authorizeLink`). Le backend
 *    vérifie `state.userId === ctx.userId` + signature HMAC +
 *    `flow === 'link'` + TTL. Un state forgé ou appartenant à un
 *    autre user → 400/403.
 */
export interface OAuthLinkVariables {
  /** Provider cible (`'google' | 'facebook' | 'apple'`). */
  provider: OAuthProvider;
  /** Code d'autorisation OAuth (opaque, usage unique côté provider). */
  code: string;
  /** State opaque signé HMAC (flow='link', userId=ctx.userId, TTL). */
  state: string;
}

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseOAuthLinkOptions {
  /** Appelé sur succès — afficher un toast « Compte {provider} lié ». */
  onSuccess?: (data: OAuthLinkResponse) => void;
  /**
   * Appelé sur erreur — narrow sur `getErrorCode(err)` pour un message
   * spécifique (voir cas listés dans le JSDoc d'en-tête).
   */
  onError?: (error: unknown) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de liaison OAuth — POST final après le consentement provider.
 *
 * ⚠️ **Ne gère PAS la popup** — orchestration côté caller. Voir
 *    l'exemple complet ci-dessous.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<OAuthLinkResponse, Error, OAuthLinkVariables>` —
 *          mutation + helpers (`isPending`, `error`, `reset`, …).
 *
 * @example Orchestration popup complète (côté composant bouton)
 *   ```tsx
 *   'use client';
 *   import { useOAuthLink } from '@/features/auth/hooks/oauth/use-oauth-link';
 *   import { oauthApi } from '@/features/auth/oauth/api';
 *
 *   function LinkOAuthButton({ provider }: { provider: OAuthProvider }) {
 *     const link = useOAuthLink({
 *       onSuccess: () => toast.success(`Compte ${provider} lié !`),
 *       onError: (err) => {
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
 *     async function handleClick() {
 *      // 1. Récupérer authorizationUrl + state (JSON authorize — session requise)
 *       const { authorizationUrl, state } =
 *         await oauthApi.authorizeLink(provider);
 *
 *       // 2. Ouvrir la popup
 *       const popup = window.open(
 *         authorizationUrl,
 *         `oauth-link-${provider}`,
 *         'width=520,height=640,popup=1',
 *       );
 *       if (!popup) {
 *         toast.error('Popup bloquée par le navigateur.');
 *         return;
 *       }
 *
 *       // 3. Attendre le postMessage du callback popup
 *       const { code } = await new Promise<{ code: string; state: string }>(
 *         (resolve, reject) => {
 *           const onMessage = (e: MessageEvent) => {
 *             if (e.origin !== window.location.origin) return;
 *             if (e.data?.type !== 'oauth-link-callback') return;
 *             window.removeEventListener('message', onMessage);
 *             resolve({ code: e.data.code, state: e.data.state });
 *           };
 *           window.addEventListener('message', onMessage);
 *           setTimeout(() => {
 *             window.removeEventListener('message', onMessage);
 *             reject(new Error('Timeout'));
 *           }, 5 * 60 * 1000);
 *         },
 *       );
 *
 *       // 4. POST final
 *       link.mutate({ provider, code, state });
 *     }
 *
 *     return (
 *       <button onClick={handleClick} disabled={link.isPending}>
 *         {link.isPending ? 'Liaison…' : `Lier ${provider}`}
 *       </button>
 *     );
 *   }
 *   ```
 *
 * @example Test rapide (sans popup — code+state hardcodés)
 *   ```tsx
 *   const link = useOAuthLink();
 *   link.mutate({
 *     provider: 'google',
 *     code: '4/0AX4XfWi...',
 *     state: 'eyJ...',
 *   });
 *   ```
 */
export function useOAuthLink(options: UseOAuthLinkOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation<OAuthLinkResponse, Error, OAuthLinkVariables>({
    // ══════════════════════════════════════════════════════════════════════
    // MUTATION FN — appel direct backend via la façade API
    // ══════════════════════════════════════════════════════════════════════

    mutationFn: ({ provider, code, state }) =>
      // ⚠️ **`oauthApi.link(provider, { code, state })`** — POST
      //    `/v1/auth/oauth/:provider/link` (direct backend).
      oauthApi.link(provider, { code, state }),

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
      //    `link.isPending`).
      //
      // ⚠️ **PAS `authKeys.me()`** — le profil user n'est PAS modifié
      //    par un link OAuth. Seule la liste des identités change.
      void queryClient.invalidateQueries({
        queryKey: authKeys.oauthIdentities.all(),
      });

      // ⚠️ **PAS `router.push()` / `router.refresh()`** — l'utilisateur
      //    reste sur la page. Aucun changement d'état `AuthProvider`.
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON ERROR — relais du message (caller décide du toast)
    // ══════════════════════════════════════════════════════════════════════

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect** — l'utilisateur reste sur la page
      //    « Comptes liés ». Le caller affiche un toast adapté au
      //    `code` (voir liste dans le JSDoc d'en-tête).
      //
      // ⚠️ **Cas 401 `auth.session_required`** — le middleware/proxy
      //    redirigera naturellement vers `/login` au prochain render.
      options.onError?.(err);
      console.warn('[use-oauth-link] erreur:', getErrorMessage(err));
    },
  });
}
