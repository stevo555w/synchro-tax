/**
 * Rôle : Hook `useMutation` pour **`PATCH /v1/me/password`** — change
 * ou définit le mot de passe de l'utilisateur courant. Utilisé par :
 *
 *   - La page « Sécurité » (`/me/security`) pour changer le mot de passe ;
 *   - La page « Comptes liés » (`/me/security/oauth`) comme **action
 *     de remédiation** quand `unlink` échoue avec 422
 *     `oauth.last_auth_method` (compte OAuth-only qui tenterait de
 *     délier son dernier lien).
 *
 * ⚠️ **2 modes automatiques côté backend** — le hook envoie le body
 *    tel quel, le backend distingue :
 *      - **SET** (compte OAuth-only) : `currentPassword` OMIS ;
 *      - **CHANGE** (compte avec password) : `currentPassword` REQUIS.
 *    Un mismatch (currentPassword fourni en SET, ou omis en CHANGE)
 *    → 400 explicite (`auth.password_change_invalid` /
 *    `auth.password_change_required`).
 *
 * ⚠️ **Révoque les autres sessions** — le backend préserve la session
 *    courante (`ctx.sessionId` côté RSC) et tue les autres. Le user
 *    reste connecté, les autres devices sont déconnectés. C'est
 *    volontaire (sécurité après compromission suspectée).
 *
 * ⚠️ **Impact sur `AuthProvider`** — le profil user n'est PAS modifié
 *    (le hash de password n'est pas exposé dans `UserResponse`). Ni
 *    `setSession` ni `setQueryData(authKeys.me())` ne sont nécessaires.
 *    Un simple toast « Mot de passe mis à jour » suffit.
 *
 * ⚠️ **PAS de `router.push` / `router.refresh`** — le user reste sur
 *    la page. `router.refresh()` serait du travail serveur inutile
 *    (le RSC du layout lit `/v1/me` qui ne change pas).
 *
 * ⚠️ **Cas d'usage critique — débloquer unlink** — après un
 *    `useOAuthUnlink` qui retourne 422 `oauth.last_auth_method`, le
 *    caller DOIT proposer un bouton « Définir un mot de passe » qui
 *    ouvre un formulaire avec `useChangePassword` (mode SET —
 *    `currentPassword` omis). Une fois le password défini, l'unlink
 *    réussira (le backend ne verra plus `passwordHash === null`).
 *
 * ⚠️ **Cas d'erreur à gérer côté UI** :
 *      - 400 `auth.password_weak` → afficher la politique + la liste
 *        `errors[]` du problem (champ `errors` contient les règles
 *        violées : `too_short`, `missing_uppercase`, etc.)
 *      - 400 `auth.password_change_invalid` → « Ce compte n'a pas
 *        encore de mot de passe. Ne fournissez pas `currentPassword`. »
 *      - 400 `auth.password_change_required` → « Fournissez votre mot
 *        de passe actuel pour le changer. »
 *      - 401 `auth.invalid_credentials` → « Mot de passe actuel
 *        incorrect. » (pas de différence avec email inconnu — 401
 *        générique volontaire)
 *      - 401 `auth.session_required` → middleware redirige vers `/login`
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`)
 *   - `@workspace/contracts` (`ChangePasswordRequest`)
 *   - `@/features/auth/api/api` (`authApi.changePassword`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/password/page.tsx` — page
 *     « Changer le mot de passe »
 *   - `features/auth/components/change-password-form.tsx` — formulaire
 *     partagé (change ET set)
 *   - `features/auth/components/unlink-oauth-button.tsx` — bouton
 *     « Définir un mot de passe » quand `oauth.last_auth_method`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users.password_hash)
 *   - `0019_channels_security` (sessions revocation)
 */

'use client';

import { useMutation } from '@tanstack/react-query';

import type { ChangePasswordRequest } from '@workspace/contracts';

import { authApi } from '@/features/auth/api/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseChangePasswordOptions {
  /**
   * Appelé sur succès — afficher un toast « Mot de passe mis à jour.
   * Vos autres sessions ont été déconnectées. ». Le caller peut aussi
   * fermer un dialog/formulaire.
   */
  onSuccess?: (data: { ok: true; wasFirstPassword: boolean; sessionsRevoked: number }) => void;
  /**
   * Appelé sur erreur — narrow sur `getErrorCode(err)` pour un message
   * adapté (voir liste dans le JSDoc en-tête).
   */
  onError?: (error: unknown) => void;
}

/**
 * Résultat de la mutation — réponse backend.
 */
export interface ChangePasswordResult {
  ok: true;
  /** `true` si c'était le PREMIER mot de passe (compte OAuth-only). */
  wasFirstPassword: boolean;
  /** Nombre de sessions AUTRES que la courante révoquées. */
  sessionsRevoked: number;
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de changement / définition de mot de passe.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<ChangePasswordResult, Error, ChangePasswordRequest>`.
 *
 * @example Changer le mot de passe (compte avec password)
 *   ```tsx
 *   'use client';
 *   function ChangePasswordForm() {
 *     const [currentPassword, setCurrent] = useState('');
 *     const [newPassword, setNew] = useState('');
 *     const change = useChangePassword({
 *       onSuccess: (data) => {
 *         toast.success(
 *           `Mot de passe mis à jour. ${data.sessionsRevoked} autre(s) session(s) déconnectée(s).`
 *         );
 *         setCurrent(''); setNew('');
 *       },
 *       onError: (err) => {
 *         const code = getErrorCode(toApiError(err));
 *         if (code === 'auth.password_weak') toast.error('Mot de passe trop faible.');
 *         else if (code === 'auth.invalid_credentials') toast.error('Mot de passe actuel incorrect.');
 *         else toast.error('Une erreur est survenue.');
 *       },
 *     });
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         change.mutate({ currentPassword, newPassword });
 *       }}>
 *         <input
 *           type="password"
 *           value={currentPassword}
 *           onChange={(e) => setCurrent(e.target.value)}
 *           placeholder="Mot de passe actuel"
 *         />
 *         <input
 *           type="password"
 *           value={newPassword}
 *           onChange={(e) => setNew(e.target.value)}
 *           placeholder="Nouveau mot de passe"
 *         />
 *         <button disabled={change.isPending}>
 *           {change.isPending ? 'Enregistrement…' : 'Changer le mot de passe'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 *
 * @example Définir un mot de passe (compte OAuth-only) — débloque unlink
 *   ```tsx
 *   'use client';
 *   function SetPasswordForUnlinkDialog({ onDone }: { onDone: () => void }) {
 *     const [newPassword, setNew] = useState('');
 *     const change = useChangePassword({
 *       onSuccess: () => {
 *         toast.success('Mot de passe défini. Vous pouvez maintenant délier votre compte.');
 *         onDone();
 *       },
 *     });
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         // ⚠️ currentPassword OMIS — mode SET automatique côté backend
 *         change.mutate({ newPassword });
 *       }}>
 *         <p>Définissez un mot de passe pour pouvoir délier votre dernier compte externe.</p>
 *         <input
 *           type="password"
 *           value={newPassword}
 *           onChange={(e) => setNew(e.target.value)}
 *           placeholder="Nouveau mot de passe"
 *         />
 *         <button disabled={change.isPending}>
 *           {change.isPending ? 'Définition…' : 'Définir le mot de passe'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 *
 * @example Feedback fin sur password_weak (liste des règles violées)
 *   ```tsx
 *   const change = useChangePassword({
 *     onError: (err) => {
 *       const e = toApiError(err);
 *       if (e.problem.code === 'auth.password_weak' && e.problem.errors) {
 *         e.problem.errors.forEach((rule) => {
 *           // rule.code = 'too_short' | 'missing_uppercase' | …
 *           console.log(rule.code, rule.message);
 *         });
 *       }
 *     },
 *   });
 *   ```
 */
export function useChangePassword(options: UseChangePasswordOptions = {}) {
  return useMutation<ChangePasswordResult, Error, ChangePasswordRequest>({
    // ⚠️ **`authApi.changePassword`** — PATCH `/v1/me/password` (direct
    //    backend). Le body est directement `ChangePasswordRequest`.
    mutationFn: (body) => authApi.changePassword(body),

    onSuccess: (data) => {
      options.onSuccess?.(data);
      // ⚠️ **PAS de `setSession` / `setQueryData(authKeys.me())`** — le
      //    hash de password n'est PAS exposé dans `UserResponse`. Le
      //    profil est inchangé côté client.
      //
      // ⚠️ **PAS de `invalidateQueries(authKeys.sessions.all())`** —
      //    les sessions révoquées sont côté backend, le cache client
      //    des `useSessions()` n'est pas monté sur cette page
      //    typiquement. Si un caller veut rafraîchir la liste, il
      //    peut appeler `queryClient.invalidateQueries({ queryKey:
      //    authKeys.sessions.all() })` lui-même.
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-change-password] erreur:', getErrorMessage(err));
    },
  });
}
