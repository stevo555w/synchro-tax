/**
 * Rôle : Hook `useMutation` pour **`DELETE /v1/auth/oauth/:provider/unlink`**
 * — délie un compte OAuth externe (Google, Facebook, Apple) du compte
 * GUC authentifié. Action déclenchée depuis la page « Paramètres →
 * Comptes liés ».
 *
 * **Flow** :
 *
 *   1. L'utilisateur clique « Délier mon compte Google ».
 *   2. Le composant appelant affiche un dialog de confirmation
 *      (« Délier définitivement ? »).
 *   3. L'utilisateur confirme → `unlink.mutate({ provider })`.
 *   4. Le hook POST `DELETE /v1/auth/oauth/:provider/unlink` (body
 *      `{ reason? }` optionnel).
 *   5. Le backend vérifie la session, trouve le lien, vérifie que ce
 *      n'est PAS le dernier moyen d'authentification, puis hard-delete
 *      la row `user_identity_providers`.
 *   6. Le hook **invalide automatiquement** `authKeys.oauthIdentities.all()`
 *      → `useOAuthIdentities()` re-fetch → la liste se met à jour
 *      (le provider disparaît).
 *
 * ⚠️ **PAS d'appel au provider externe** — contrairement au link, le
 *    unlink est purement local (lookup + delete). Le backend ne
 *    contacte PAS Google/Facebook/Apple. L'utilisateur peut délier
 *    même si le provider est temporairement indisponible ou mal
 *    configuré — c'est un acte de **souveraineté de l'utilisateur
 *    sur ses propres données** (RGPD).
 *
 * ⚠️ **`oauth.last_auth_method` (422) — erreur SPÉCIALE** — si
 *    l'utilisateur n'a NI password NI autre lien OAuth, délier ce
 *    dernier lien le rendrait **définitivement inaccessible**.
 *    Le backend refuse avec `code: 'oauth.last_auth_method'`. Le
 *    caller DOIT proposer une action de remédiation :
 *      - afficher un dialog « Définissez un mot de passe d'abord »
 *      - avec un bouton vers `/me/security/password` (endpoint existant
 *        via `useChangePassword` — `PATCH /v1/me/password`)
 *      - désactiver le bouton unlink tant que c'est le dernier moyen
 *        (via `useOAuthIdentities()` + check `isOnlyAuthMethod`)
 *
 * ⚠️ **Idempotence NON garantie** — 404 `oauth.not_linked` si le
 *    lien n'existe pas (déjà délié par un autre onglet, race
 *    condition). Le hook peut être rejoué sans risque d'erreur
 *    fatale (le caller doit traiter 404 comme un succès relatif :
 *    « Ce lien n'existait déjà plus, la liste est à jour »).
 *
 * ⚠️ **`reason` optionnel (audit)** — journalisé dans `audit_events`
 *    via l'`AuditInterceptor` global. Valeurs typiques :
 *      - `'user_revocation'` (défaut — l'utilisateur a cliqué "délier")
 *      - `'security_cleanup'` (compromission suspectée)
 *      - `'account_merge'` (l'utilisateur va utiliser un autre provider)
 *    Le hook laisse `reason` optionnel — la plupart des UIs ne
 *    fournissent PAS de raison (préférer la simplicité UX).
 *
 * ⚠️ **Aucune session révoquée, aucune autre invalidité** — le user
 *    reste connecté (il a d'autres moyens d'auth, sinon le backend
 *    aurait refusé). Le cookie `guc_session` reste valide. Seule
 *    `authKeys.oauthIdentities()` est invalidée.
 *
 * ⚠️ **Pas de `router.push` / `router.refresh`** — l'utilisateur
 *    reste sur la page. Un toast « Compte Google délié » via
 *    `options.onSuccess` suffit.
 *
 * ⚠️ **Cas d'erreur à gérer côté UI** (via `options.onError` +
 *    `getErrorCode(err)`) :
 *      - 404 `oauth.not_linked` → « Ce provider n'était déjà plus
 *        lié. La liste est à jour. » (succès relatif, ne pas traiter
 *        comme une erreur bloquante)
 *      - 422 `oauth.last_auth_method` → « Définissez un mot de passe
 *        d'abord. » (bouton vers `/me/security/password` —
 *        `useChangePassword`)
 *      - 401 `auth.session_required` → session expirée (middleware
 *        redirige vers `/login`)
 *      - 403 `auth.user_disabled` → « Compte désactivé »
 *      - 503 `oauth.disabled` → « La gestion OAuth est désactivée
 *        globalement » (feature flag — contacter le support)
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`, `useQueryClient`)
 *   - `@workspace/contracts` (`OAuthUnlinkRequest`,
 *     `OAuthUnlinkResponse`, `OAuthIdentityResponseProvider`)
 *   - `@/features/auth/oauth/api` (`oauthApi.unlink`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *   - `@/lib/state/query-keys` (`authKeys.oauthIdentities`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/oauth/page.tsx` — page « Comptes
 *     liés » (bouton « Délier » par provider)
 *   - `features/auth/components/unlink-oauth-button.tsx` — bouton avec
 *     dialog de confirmation + gestion erreur `last_auth_method`
 *   - `features/auth/flows/oauth-identities-flow.tsx` — orchestrateur
 *     UI de la page
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_identity_providers — hard delete)
 *   - `0011_row_level_security` (RLS self — DELETE policy)
 */

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { OAuthIdentityResponseProvider, OAuthUnlinkResponse } from '@workspace/contracts';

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
 * Variables de la mutation — provider + `reason` optionnel.
 *
 * ⚠️ **`provider` en variable** — permet de délier plusieurs providers
 *    avec UNE SEULE instance de hook (page « Comptes liés » liste les
 *    3 providers avec un bouton « Délier » chacun).
 *
 * ⚠️ **`reason` optionnel** — journalisé dans `audit_events` via
 *    l'`AuditInterceptor`. Valeurs typiques : `'user_revocation'`
 *    (défaut), `'security_cleanup'`, `'account_merge'`. La plupart
 *    des UIs ne fournissent PAS de raison.
 */
export interface OAuthUnlinkVariables {
  /** Provider cible (`'google' | 'facebook' | 'apple'`). */
  provider: OAuthProvider;
  /** Motif d'audit (optionnel — `'user_revocation'` par défaut côté backend). */
  reason?: string;
}

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseOAuthUnlinkOptions {
  /**
   * Appelé sur succès — afficher un toast « Compte {provider} délié ».
   *
   * ⚠️ **Cas 404 `oauth.not_linked` — succès relatif** — si le lien
   *    avait déjà été retiré (autre onglet, action concurrente), le
   *    backend renvoie 404. Le caller peut traiter ce cas comme un
   *    succès (la liste sera à jour via l'invalidation cache).
   */
  onSuccess?: (data: OAuthUnlinkResponse) => void;
  /**
   * Appelé sur erreur — narrow sur `getErrorCode(err)` pour un message
   * spécifique (voir cas listés dans le JSDoc en-tête, notamment
   * `oauth.last_auth_method`).
   */
  onError?: (error: unknown) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de déliaison OAuth — DELETE direct, invalidation automatique.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<OAuthUnlinkResponse, Error, OAuthUnlinkVariables>` —
 *          mutation + helpers (`isPending`, `error`, `reset`, …).
 *
 * @example Bouton « Délier » avec dialog de confirmation
 *   ```tsx
 *   'use client';
 *   import { useOAuthUnlink } from '@/features/auth/hooks/oauth/use-oauth-unlink';
 *
 *   function UnlinkOAuthButton({ provider }: { provider: OAuthProvider }) {
 *     const [confirming, setConfirming] = useState(false);
 *     const unlink = useOAuthUnlink({
 *       onSuccess: () => {
 *         toast.success(`Compte ${provider} délié.`);
 *         setConfirming(false);
 *       },
 *       onError: (err) => {
 *         const code = getErrorCode(toApiError(err));
 *         if (code === 'oauth.last_auth_method') {
 *           toast.error(
 *             'Impossible de délier : c’est votre dernier moyen de connexion. ' +
 *             'Définissez un mot de passe d’abord.',
 *             { action: { label: 'Définir un mot de passe', onClick: () => router.push('/me/security/password') } }
 *           );
 *         } else if (code === 'oauth.not_linked') {
 *           // Déjà délié — succès relatif
 *           toast.info('Ce provider n’était déjà plus lié.');
 *         } else {
 *           toast.error('Déconnexion du provider impossible. Réessayez.');
 *         }
 *         setConfirming(false);
 *       },
 *     });
 *
 *     if (confirming) {
 *       return (
 *         <div>
 *           <p>Délier définitivement {provider} ?</p>
 *           <button onClick={() => setConfirming(false)}>Annuler</button>
 *           <button
 *             onClick={() => unlink.mutate({ provider })}
 *             disabled={unlink.isPending}
 *           >
 *             {unlink.isPending ? 'Suppression…' : 'Confirmer'}
 *           </button>
 *         </div>
 *       );
 *     }
 *
 *     return <button onClick={() => setConfirming(true)}>Délier {provider}</button>;
 *   }
 *   ```
 *
 * @example Avec raison d'audit
 *   ```tsx
 *   unlink.mutate({
 *     provider: 'google',
 *     reason: 'security_cleanup',
 *   });
 *   ```
 *
 * @example Délier plusieurs providers (boucle)
 *   ```tsx
 *   const unlink = useOAuthUnlink();
 *   const toUnlink: OAuthProvider[] = ['google', 'facebook'];
 *   for (const provider of toUnlink) {
 *     unlink.mutate({ provider });
 *   }
 *   // ⚠️ Les POST sont séquentiels (TanStack Query serialise les mutations
 *   //    par défaut). Pour paralléliser, utiliser `Promise.all` +
 *   //    `unlink.mutateAsync` — mais attention au rate limit backend.
 *   ```
 */
export function useOAuthUnlink(options: UseOAuthUnlinkOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation<OAuthUnlinkResponse, Error, OAuthUnlinkVariables>({
    // ══════════════════════════════════════════════════════════════════════
    // MUTATION FN — appel direct backend via la façade API
    // ══════════════════════════════════════════════════════════════════════

    mutationFn: ({ provider, reason }) =>
      // ⚠️ **`oauthApi.unlink(provider, { reason })`** — DELETE
      //    `/v1/auth/oauth/:provider/unlink` (direct backend). Le
      //    `provider` est un path param, `{ reason? }` un body JSON
      //    OPTIONNEL. La façade `api.ts` centralise l'URL + la
      //    méthode `DELETE` (via `http.delete`).
      //
      // ⚠️ **Body `{ reason? }` optionnel** — si `reason` est
      //    `undefined`, le body effectif envoyé est `{}` (aucun
      //    champ). Backend `OAuthUnlinkSchema` accepte `undefined`
      //    ou `{ reason?: string }`.
      oauthApi.unlink(provider, { reason }),

    // ══════════════════════════════════════════════════════════════════════
    // ON SUCCESS — invalidate identities (refetch automatique)
    // ══════════════════════════════════════════════════════════════════════

    onSuccess: (data) => {
      options.onSuccess?.(data);

      // ⚠️ **`invalidateQueries(authKeys.oauthIdentities.all())`** — la
      //    liste `useOAuthIdentities()` re-fetch automatiquement,
      //    le provider disparaît sans intervention.
      //
      // ⚠️ **`void`** — pas d'attente (fire-and-forget). L'invalidation
      //    déclenche un refetch en arrière-plan ; le caller n'a pas
      //    besoin du résultat (il affiche déjà `unlink.isPending`).
      //
      // ⚠️ **PAS `authKeys.me()`** — le profil user n'est PAS modifié
      //    par un unlink OAuth. Seule la liste des identités change.
      void queryClient.invalidateQueries({
        queryKey: authKeys.oauthIdentities.all(),
      });

      // ⚠️ **PAS `router.push()` / `router.refresh()`** — l'utilisateur
      //    reste sur la page. Aucun changement d'état `AuthProvider`
      //    (user, organizations inchangés). Un `refresh()` RSC serait
      //    du travail serveur inutile.
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON ERROR — relais du message (caller décide du toast)
    // ══════════════════════════════════════════════════════════════════════

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect** — l'utilisateur reste sur la page
      //    « Comptes liés ». Le caller affiche un toast adapté au
      //    `code` (voir liste dans le JSDoc en-tête).
      //
      //     ⚠️ **Cas `oauth.last_auth_method` (422)** — le caller DOIT
      //    proposer une action de remédiation (bouton « Définir un
      //    mot de passe » vers `/me/security/password` — endpoint
      //    `PATCH /v1/me/password` via `useChangePassword`). Ne PAS
      //    se contenter d'un toast « erreur générique » — l'utilisateur
      //    serait bloqué sans comprendre comment se débloquer.
      // ⚠️ **Cas `oauth.not_linked` (404)** — race condition (lien
      //    déjà retiré par un autre onglet). Le caller peut traiter
      //    comme un succès relatif : « Ce provider n'était déjà plus
      //    lié, la liste est à jour. »
      options.onError?.(err);
      console.warn('[use-oauth-unlink] erreur:', getErrorMessage(err));
    },
  });
}
