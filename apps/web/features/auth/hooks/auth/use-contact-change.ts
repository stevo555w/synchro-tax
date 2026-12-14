/**
 * Rôle : **4 hooks** `useMutation` pour le flow **contact-change**
 * (changement d'email OU de téléphone sécurisé) — 2 modes × 2 étapes
 * + annulation.
 *
 * **Le flow complet (3 étapes + 1 annulation)** :
 *
 *   1. **Étape 1 — demande** (`useRequestContactChange`) :
 *      `POST /v1/me/contact-change/request` (session requise).
 *      Le user saisit `currentPassword` (si compte avec password)
 *      + la nouvelle valeur. Le backend :
 *        - vérifie l'unicité (409 si pris par un autre compte) ;
 *        - invalide tout challenge `contact_change` actif du même canal ;
 *        - crée un challenge 6 chiffres (TTL 15 min) ;
 *        - envoie le code au NOUVEAU contact (mail `email-change-verify`
 *          ou SMS) ;
 *        - envoie une notification à l'ANCIEN email (mail
 *          `email-change-notify` avec lien `cancelUrl` — 24 h).
 *      Retourne `{ ok, channel, expiresAt, resendAvailableAt }`.
 *      L'utilisateur reste sur la page pour saisir le code reçu.
 *
 *   2. **Étape 2 — vérification** — 2 MODES, 2 endpoints distincts :
 *
 *      a) **Mode A — session + code** (`useVerifyContactChange`) :
 *         `POST /v1/me/contact-change/verify` `{ code }`.
 *         Le user est connecté sur son device de confiance, tape le
 *         code reçu. Le backend :
 *           - consomme le challenge (race-safe, atomique) ;
 *           - UPDATE `users.email` / `users.phone_e164` + SET
 *             `*_verified_at = now()` ;
 *           - révoque les AUTRES sessions (préserve la courante) ;
 *           - envoie un mail de confirmation à l'ancien email (best-effort).
 *         Retourne `{ ok, channel, newValue, changedAt }`.
 *         **Redirect** `/me/security?contact_changed=<channel>` +
 *         `router.refresh()` (RSC actualisé → email header à jour).
 *
 *      b) **Mode B — token public** (`useVerifyContactChangeByToken`) :
 *         `POST /v1/auth/contact-change/verify` `{ changeToken }`
 *         (`@Public` — pas de session).
 *         Le user clique le lien `{{verifyUrl}}` du mail reçu au
 *         NOUVEAU contact, potentiellement depuis un device où il
 *         n'est PAS connecté. Le backend :
 *           - vérifie le token HMAC (TTL 15 min) ;
 *           - consomme le challenge (atomique, race-safe) ;
 *           - UPDATE `users.email` / `users.phone_e164` ;
 *           - **révoque TOUTES les sessions** (device non authentifié
 *             = sessions suspectes) ;
 *           - envoie un mail de confirmation à l'ancien email.
 *         Retourne `{ ok, channel, newValue, changedAt }`.
 *         **Redirect** `/login?contact_changed=<channel>` — re-login
 *         requis, toutes les sessions sont mortes.
 *
 *   3. **Annulation** (`useCancelContactChange`) :
 *      `POST /v1/auth/contact-change/cancel` `{ cancelToken }`
 *      (`@Public` — pas de session).
 *      L'utilisateur légitime reçoit le mail `email-change-notify` sur
 *      son ANCIEN email (« un changement est en cours »). S'il n'est
 *      PAS à l'origine de la demande, il clique « Annuler » pour
 *      bloquer l'attaque. **Idempotent** — `cancelled: false` si déjà
 *      annulé/expiré (200 OK, pas d'erreur). Le seul cas d'erreur
 *      est `auth.cancel_token_invalid` (400 — token corrompu).
 *      Pas de redirect (la page de cancel affiche l'état final).
 *
 * ⚠️ **4 hooks séparés (1 fichier)** — comme `use-password-reset.ts`
 *    (4 hooks) et `use-change-password.ts` (1 hook). Les 4 mutations
 *    ont des shapes différentes (body, response, effet) et des modes
 *    distincts (session vs public). Les regrouper dans 1 seul hook
 *    créerait un objet confus (`{ request, verifyByCode,
 *    verifyByToken, cancel, isPendingX, errorX }`). 4 exports nommés
 *    = API claire, composition React Query naturelle.
 *
 * ⚠️ **`useRequestContactChange` — PAS de redirect** — l'utilisateur
 *    reste sur la page pour saisir le code reçu. Le composant doit :
 *      - stocker `expiresAt` (timer du code) ;
 *      - stocker `resendAvailableAt` (timer du bouton « Renvoyer »).
 *    **Ne PAS afficher** « Code envoyé » — afficher « Si X est
 *    disponible, un code y a été envoyé ».
 *
 * ⚠️ **`useVerifyContactChange` (Mode A) — préserve la session
 *    courante** — l'utilisateur est connecté sur ce device. Le backend
 *    révoque les AUTRES sessions, la courante reste valide.
 *    `router.refresh()` après `router.push()` re-fetch les RSC (le
 *    layout re-appelle `getSession()` → `/v1/me` actualisé → l'email
 *    du header est à jour).
 *
 * ⚠️ **`useVerifyContactChangeByToken` (Mode B) — TOUTES les sessions
 *    révoquées** — le device qui clique n'est PAS authentifié, toutes
 *    les sessions sont suspectes. Redirect `/login?contact_changed=…`
 *    — le user DOIT re-login partout. Pas de `router.refresh()` (le
 *    push vers `/login` déclenche déjà un fresh RSC render — le
 *    layout appelle `getSession()` qui retourne `null` → session
 *    client réinitialisée).
 *
 * ⚠️ **`useCancelContactChange` — idempotent** — un rejeu du même
 *    token OU un clic après expiration renvoie `cancelled: false`
 *    (200 OK, pas d'erreur). Le composant affiche « Aucun changement
 *    en attente » (pas une erreur). Le seul cas d'erreur est
 *    `auth.cancel_token_invalid` (400 — token corrompu/expiré/purpose
 *    incorrect).
 *
 * ⚠️ **`currentPassword` — REQUIS en mode CHANGE, OMIS en mode SET**
 *    — le backend détecte automatiquement (`user.passwordHash !== null`).
 *    Un mismatch → 400 `auth.password_change_invalid` /
 *    `auth.password_change_required`. Le hook relaie tel quel.
 *
 * ⚠️ **`XOR email/phone` côté request** — le body est une
 *    discriminated union sur `channel: 'email' | 'phone'`. Fournir
 *    les 2 ou aucun → 400 Zod. Le hook accepte le type union tel
 *    quel — le caller choisit son canal.
 *
 * ⚠️ **`auth.email_taken` / `auth.phone_taken` (409)** — la nouvelle
 *    valeur est utilisée par un AUTRE compte. Race entre 2 changements
 *    simultanés vers le même email → l'un échoue 409 (contrainte
 *    UNIQUE backend). Le composant affiche « Cette valeur est déjà
 *    utilisée ».
 *
 * ⚠️ **Pas de `setSession` / `setQueryData(authKeys.me())`** — la
 *    réponse `{ ok, channel, newValue, changedAt }` ne contient PAS
 *    l'user complet. On invalide `authKeys.me()` (refetch à la
 *    prochaine montée du query) + `router.refresh()` (RSC actualisé
 *    → `initialSession` prop → AuthProvider `useEffect` → setSession).
 *    Les deux canaux se synchronisent.
 *
 * ⚠️ **PAS de catch Next control flow** — hooks client-side
 *    (`'use client'`), pas de `redirect()` / `notFound()`. Tous les
 *    cas d'erreur remontent au caller via `onError(err)`.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`, `useQueryClient`)
 *   - `next/navigation` (`useRouter`)
 *   - `@workspace/contracts` (`RequestContactChangeRequest`,
 *     `RequestContactChangeResponse`, `VerifyContactChangeRequest`,
 *     `VerifyContactChangeResponse`, `CancelContactChangeRequest`,
 *     `CancelContactChangeResponse`)
 *   - `@/features/auth/api/api` (`authApi.requestContactChange`,
 *     `authApi.verifyContactChange`, `authApi.verifyContactChangeByToken`,
 *     `authApi.cancelContactChange`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *   - `@/lib/state/query-keys` (`authKeys.me`)
 *
 * Utilisé par :
 *   - `components/auth/change-contact-form.tsx` — étape 1 (form)
 *   - `components/auth/verify-contact-change-form.tsx` — étape 2A (form)
 *   - `features/auth/flows/change-contact-flow.tsx` — étapes 1+2A
 *   - `features/auth/flows/verify-contact-change-flow.tsx` — étape 2B
 *   - `features/auth/flows/cancel-contact-change-flow.tsx` — annulation
 *   - `app/[locale]/(app)/me/security/email/page.tsx` — Mode A email
 *   - `app/[locale]/(app)/me/security/phone/page.tsx` — Mode A phone
 *   - `app/[locale]/(auth)/contact-change/verify/page.tsx` — Mode B
 *   - `app/[locale]/(auth)/contact-change/cancel/page.tsx` — cancel
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges, user_sessions)
 *   - `0019_channels_security` (contact_change purpose, TTL challenge)
 */

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import type {
  CancelContactChangeRequest,
  CancelContactChangeResponse,
  RequestContactChangeRequest,
  RequestContactChangeResponse,
  VerifyContactChangeRequest,
  VerifyContactChangeResponse,
} from '@workspace/contracts';

import { authApi } from '@/features/auth/api/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { authKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks optionnels pour `useRequestContactChange` (étape 1).
 */
export interface UseRequestContactChangeOptions {
  /**
   * Appelé sur succès — `{ ok, channel, expiresAt, resendAvailableAt }`.
   * Le composant DOIT :
   *   - stocker `expiresAt` (countdown du code) ;
   *   - stocker `resendAvailableAt` (countdown du bouton « Renvoyer ») ;
   *   - basculer l'UI vers « saisie du code ».
   */
  onSuccess?: (data: RequestContactChangeResponse) => void;
  /**
   * Appelé sur erreur. Cas notables à gérer côté UI :
   *   - `auth.password_required` → « Saisissez votre mot de passe actuel. » ;
   *   - `auth.password_unexpected` → « Ce compte n'a pas de mot de passe — ne le fournissez pas. » ;
   *   - `auth.contact_unchanged` → « La nouvelle valeur est identique à l'actuelle. » ;
   *   - `auth.invalid_credentials` (401) → « Mot de passe actuel incorrect. » ;
   *   - `auth.email_taken` / `auth.phone_taken` (409) → « Cette valeur est déjà utilisée par un autre compte. ».
   */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels pour `useVerifyContactChange` (Mode A — session).
 */
export interface UseVerifyContactChangeOptions {
  /**
   * Appelé sur succès, AVANT le redirect vers
   * `/me/security?contact_changed=<channel>`.
   */
  onSuccess?: (data: VerifyContactChangeResponse) => void;
  /**
   * Appelé sur erreur. Cas notables à gérer côté UI :
   *   - `auth.challenge_invalid` (400) → « Code invalide ou expiré. »
   *     (retry possible tant que < 5 essais) ;
   *   - `auth.challenge_attempts_exceeded` (400) → « Trop de
   *     tentatives, refaites une demande. » ;
   *   - `auth.contact_value_missing` (400) → bug de câblage (body
   *     envoyé avec `changeToken` au lieu de `code`) ;
   *   - `auth.session_required` (400) → bug de câblage SessionGuard.
   */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels pour `useVerifyContactChangeByToken` (Mode B).
 */
export interface UseVerifyContactChangeByTokenOptions {
  /**
   * Appelé sur succès, AVANT le redirect vers
   * `/login?contact_changed=<channel>`.
   */
  onSuccess?: (data: VerifyContactChangeResponse) => void;
  /**
   * Appelé sur erreur. Cas notables à gérer côté UI :
   *   - `auth.change_token_invalid` (400) → token corrompu/expiré.
   *     Le composant DOIT afficher « Lien invalide ou expiré.
   *     Refaites une demande. » avec un bouton « Recommencer »
   *     (→ `/me/security`). **Pas de retry** — le token est mort.
   *   - `auth.challenge_invalid` (400) → challenge consommé/expiré
   *     (race après token verify — rare mais possible si le user a
   *     cliqué 2 fois le même lien) ;
   *   - `auth.contact_value_missing` (400) → bug de câblage (body
   *     envoyé avec `code` au lieu de `changeToken`).
   */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels pour `useCancelContactChange`.
 */
export interface UseCancelContactChangeOptions {
  /**
   * Appelé sur succès — `{ ok: true, cancelled: boolean }`.
   * Le composant DOIT afficher :
   *   - `cancelled: true` → « Changement annulé. Votre compte est
   *     sécurisé. » (badge vert, CTA « Retour à GUC ») ;
   *   - `cancelled: false` → « Aucun changement en attente. Il a
   *     peut-être déjà été confirmé ou annulé. » (badge info, pas
   *     d'erreur).
   */
  onSuccess?: (data: CancelContactChangeResponse) => void;
  /**
   * Appelé sur erreur. **Seul cas** — `auth.cancel_token_invalid`
   *   (400) → « Lien invalide ou expiré. Contactez le support si
   *   vous pensez qu'un changement a été tenté. ». Toutes les autres
   *   erreurs (déjà annulé, expiré) sont absorbées en
   *   `cancelled: false` (200 OK).
   */
  onError?: (error: unknown) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 1 — DEMANDE DE CHANGEMENT (session requise)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook étape 1 — demande de changement d'email OU de téléphone.
 *
 * Envoie un code 6 chiffres au NOUVEAU contact ET une notification à
 * l'ANCIEN email (lien `cancelUrl` 24 h). Le changement n'est PAS
 * effectif — il faut passer par `useVerifyContactChange` (Mode A) ou
 * `useVerifyContactChangeByToken` (Mode B).
 *
 * ⚠️ **Session requise** — 401 `auth.session_required` sinon. Le
 *    middleware `proxy.ts` redirige vers `/login` avant d'arriver ici.
 *
 * ⚠️ **`currentPassword`** — requis si le compte a un password (mode
 *    CHANGE), interdit sur compte OAuth-only (mode SET). Le backend
 *    détecte automatiquement (`user.passwordHash !== null`).
 *
 * ⚠️ **PAS de redirect** — l'utilisateur reste sur la page pour
 *    saisir le code. Le composant pilote l'UI :
 *      - avant l'appel : formulaire de saisie (email ou phone) ;
 *      - après succès : formulaire de saisie du code + timers.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<RequestContactChangeResponse, Error, RequestContactChangeRequest>`.
 *
 * @example Changer l'email (Mode CHANGE — compte avec password)
 *   ```tsx
 *   'use client';
 *   function ChangeEmailForm() {
 *     const [currentPassword, setCurrentPassword] = useState('');
 *     const [newEmail, setNewEmail] = useState('');
 *     const [sent, setSent] = useState<RequestContactChangeResponse | null>(null);
 *
 *     const request = useRequestContactChange({
 *       onSuccess: (data) => setSent(data),
 *       onError: (err) => toast.error(getErrorMessage(toApiError(err))),
 *     });
 *
 *     if (sent) {
 *       return <VerifyCodeForm channel="email" expiresAt={sent.expiresAt} />;
 *     }
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         request.mutate({ channel: 'email', newEmail, currentPassword });
 *       }}>
 *         <input
 *           type="email"
 *           value={newEmail}
 *           onChange={(e) => setNewEmail(e.target.value)}
 *           placeholder="nouvelle@adresse.cm"
 *         />
 *         <input
 *           type="password"
 *           value={currentPassword}
 *           onChange={(e) => setCurrentPassword(e.target.value)}
 *           placeholder="Mot de passe actuel"
 *         />
 *         <button disabled={request.isPending}>
 *           {request.isPending ? 'Envoi…' : 'Envoyer le code'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 *
 * @example Définir un email sur un compte OAuth-only (Mode SET)
 *   ```tsx
 *   // ⚠️ currentPassword OMIS — mode SET automatique côté backend
 *   request.mutate({ channel: 'email', newEmail });
 *   ```
 */
export function useRequestContactChange(options: UseRequestContactChangeOptions = {}) {
  return useMutation<RequestContactChangeResponse, Error, RequestContactChangeRequest>({
    mutationFn: (body) => authApi.requestContactChange(body),

    onSuccess: (data) => {
      // ⚠️ **Aucun state global à propager** — la demande n'ouvre pas
      //    de session, ne modifie pas l'utilisateur (l'email/phone
      //    change SEULEMENT après l'étape 2). Rien à invalider.
      //
      // ⚠️ **Pas de `router.push`** — l'utilisateur reste sur la page
      //    pour saisir le code (voir JSDoc en-tête).
      options.onSuccess?.(data);
    },

    onError: (raw) => {
      options.onError?.(toApiError(raw));
      console.warn('[use-contact-change/request] erreur:', getErrorMessage(toApiError(raw)));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 2A — VÉRIFICATION PAR CODE (session requise)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook étape 2, **Mode A** — vérifie le code à 6 chiffres reçu au
 * nouveau contact ET applique EFFECTIVEMENT le changement.
 *
 * **Session préservée** — le backend révoque les AUTRES sessions,
 * pas la courante (le user est sur son device de confiance).
 * Redirect `/me/security?contact_changed=<channel>` + `router.refresh()`
 * (RSC actualisé → header à jour avec le nouvel email/téléphone).
 *
 * ⚠️ **Session requise** — le user est authentifié. Utiliser le
 *    Mode B (`useVerifyContactChangeByToken`) si le device n'est
 *    pas connecté (clic mail depuis un mobile).
 *
 * ⚠️ **Le challenge est CONSOMMÉ** — un rejeu du même code échoue
 *    avec `auth.challenge_invalid`. Le user doit refaire une demande
 *    (`useRequestContactChange`).
 *
 * ⚠️ **Anti-énumération** — `challenge_invalid`, `challenge_expired`,
 *    `challenge_wrong_purpose` renvoient tous `auth.challenge_invalid`
 *    (même forme) — le composant ne peut pas distinguer.
 *
 * ⚠️ **`authKeys.me()` invalidé** — le profil a changé (nouvel
 *    email/téléphone). Les `useQuery(authKeys.me())` re-fetcheront
 *    à la prochaine montée. Combiné avec `router.refresh()` (RSC →
 *    `initialSession` → AuthProvider), la double synchronisation est
 *    garantie.
 *
 * ⚠️ **`router.push` + `router.refresh`** — le push navigue vers
 *    `/me/security?contact_changed=<channel>`, le refresh force un
 *    re-render des RSC (le layout re-appelle `getSession()` → `/v1/me`
 *    fresh → nouveau `initialSession` prop → useEffect → setSession).
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<VerifyContactChangeResponse, Error, VerifyContactChangeCodeVariables>`.
 *
 * @example Vérifier le code (Mode A)
 *   ```tsx
 *   'use client';
 *   function VerifyEmailCodeForm() {
 *     const [code, setCode] = useState('');
 *     const verify = useVerifyContactChange({
 *       onError: (err) => {
 *         const apiErr = toApiError(err);
 *         if (apiErr.problem.code === 'auth.challenge_attempts_exceeded') {
 *           toast.error('Trop de tentatives. Refaites une demande.');
 *         } else {
 *           toast.error('Code invalide ou expiré.');
 *         }
 *       },
 *     });
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         verify.mutate({ code });
 *       }}>
 *         <input
 *           value={code}
 *           onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
 *           inputMode="numeric"
 *           maxLength={6}
 *           placeholder="123456"
 *         />
 *         <button disabled={verify.isPending}>
 *           {verify.isPending ? 'Vérification…' : 'Confirmer'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 */
export function useVerifyContactChange(options: UseVerifyContactChangeOptions = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation<VerifyContactChangeResponse, Error, VerifyContactChangeRequest>({
    mutationFn: (vars) => authApi.verifyContactChange({ code: vars.code }),

    onSuccess: (data) => {
      options.onSuccess?.(data);

      // ── Invalidation du profil ─────────────────────────────────────
      //
      // ⚠️ **`authKeys.me()`** — le user a un NOUVEL email/téléphone.
      //    Les composants qui ont `useQuery(authKeys.me())` monté
      //    re-fetcheront à la prochaine montée. Combiné avec
      //    `router.refresh()` ci-dessous, la double sync (TanStack +
      //    RSC) est garantie.
      queryClient.invalidateQueries({ queryKey: authKeys.me() });

      // ── Redirect `/me/security?contact_changed=<channel>` ──────────
      //
      // ⚠️ **`?contact_changed=<channel>`** — la page `/me/security`
      //    lit ce flag pour afficher un toast adapté (« Votre adresse
      //    email a été modifiée » vs « Votre numéro de téléphone… »).
      router.push(`/me/security?contact_changed=${data.channel}`);

      // ── `router.refresh()` — RSC fresh ─────────────────────────────
      //
      // ⚠️ **Impératif** — force le re-render des Server Components
      //    (le layout re-appelle `getSession()` → `/v1/me` fresh →
      //    l'email du header est actualisé, l'AuthProvider est
      //    synchronisé via `initialSession` prop).
      router.refresh();
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-contact-change/verify] erreur:', getErrorMessage(err));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 2B — VÉRIFICATION PAR TOKEN (public — clic mail)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook étape 2, **Mode B** — vérifie le `changeToken` cliqué depuis
 * le mail reçu au nouveau contact.
 *
 * **Endpoint `@Public`** — pas de session requise. Le user peut
 * cliquer depuis un device où il n'est PAS connecté (lecteur mail
 * mobile, ordinateur partagé).
 *
 * **TOUTES les sessions révoquées** — le device qui clique n'est pas
 * authentifié, toutes les sessions sont suspectes. Redirect
 * `/login?contact_changed=<channel>` — le user DOIT re-login partout.
 *
 * ⚠️ **Aucune session requise** — le token HMAC (TTL 15 min, signé)
 *    est la preuve d'identité. Ne PAS essayer de lire
 *    `useAuth().session` — il peut être `null` (device non connecté).
 *
 * ⚠️ **Le challenge est CONSOMMÉ** — un rejeu du même token échoue
 *    avec `auth.challenge_invalid`.
 *
 * ⚠️ **Pas d'invalidation cache** — l'utilisateur est déconnecté
 *    (toutes les sessions tuées), le cache TanStack n'a aucune
 *    importance. `router.push('/login')` déclenche un fresh RSC
 *    render qui réinitialise l'AuthProvider (`getSession()` retourne
 *    `null`).
 *
 * ⚠️ **Cas d'erreur bloquant** — `auth.change_token_invalid` (400)
 *    signifie que le lien est mort. Le composant DOIT afficher une
 *    erreur et proposer « Recommencer » (→ `/me/security`). **Pas
 *    de retry** — le token HMAC est à usage unique.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<VerifyContactChangeResponse, Error, VerifyContactChangeTokenVariables>`.
 *
 * @example Page `/contact-change/verify?token=...`
 *   ```tsx
 *   'use client';
 *   function VerifyContactChangeFlow() {
 *     const searchParams = useSearchParams();
 *     const token = searchParams.get('token') ?? '';
 *     const [error, setError] = useState<string | null>(null);
 *     const verify = useVerifyContactChangeByToken({
 *       onError: (err) => {
 *         const apiErr = toApiError(err);
 *         if (apiErr.problem.code === 'auth.change_token_invalid') {
 *           setError('Ce lien a expiré. Contactez le support.');
 *         } else {
 *           setError(getErrorMessage(apiErr));
 *         }
 *       },
 *     });
 *
 *     useEffect(() => {
 *       if (token) verify.mutate({ changeToken: token });
 *     }, [token]);
 *
 *     if (!token) return <p>Lien incomplet.</p>;
 *     if (error) return <ErrorView message={error} />;
 *     return <p>Vérification en cours…</p>;
 *   }
 *   ```
 */
export function useVerifyContactChangeByToken(options: UseVerifyContactChangeByTokenOptions = {}) {
  const router = useRouter();

  return useMutation<VerifyContactChangeResponse, Error, VerifyContactChangeRequest>({
    mutationFn: (vars) => authApi.verifyContactChangeByToken({ changeToken: vars.changeToken }),

    onSuccess: (data) => {
      options.onSuccess?.(data);

      // ⚠️ **Pas de `queryClient.invalidateQueries`** — le user est
      //    déconnecté (toutes les sessions tuées). Aucun cache TanStack
      //    n'a d'importance sur ce device (il n'est pas authentifié).
      //
      // ⚠️ **Pas de `router.refresh()`** — `router.push('/login')`
      //    déclenche un fresh RSC render. Le layout racine appelle
      //    `getSession()` qui retourne `null` (cookie révoqué) →
      //    `initialSession` devient `null` → useEffect → setSession(null).
      router.push(`/login?contact_changed=${data.channel}`);
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-contact-change/verify-token] erreur:', getErrorMessage(err));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ANNULATION (public — clic mail)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook d'annulation — annule un changement de contact en attente via
 * le `cancelToken` cliqué depuis le mail de notification envoyé à
 * l'ANCIEN contact (`email-change-notify` / `phone-change-notify`).
 *
 * **Endpoint `@Public`** — pas de session requise. Le user peut
 * cliquer depuis n'importe quel device.
 *
 * **Idempotent** — un rejeu du même token OU un clic après expiration
 * renvoie `{ ok: true, cancelled: false }` (200 OK, pas d'erreur).
 * L'utilisateur ne doit PAS voir un message d'erreur pour une
 * annulation déjà effective ou expirée.
 *
 * ⚠️ **Pas de redirect** — la page `/contact-change/cancel` affiche
 *    un état final (« Changement annulé » si `cancelled: true`,
 *    « Aucun changement en attente » si `cancelled: false`). Le
 *    composant gère l'UI avec `data.cancelled`.
 *
 * ⚠️ **Pas de notification post-annulation** — le user qui vient
 *    d'annuler SAIT qu'il a annulé (page de confirmation). Un mail
 *    supplémentaire serait du bruit.
 *
 * ⚠️ **Seul cas d'erreur** — `auth.cancel_token_invalid` (400,
 *    token corrompu/expiré/purpose incorrect). Le composant affiche
 *    « Lien invalide ou expiré. Contactez le support si vous pensez
 *    qu'un changement a été tenté. ».
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<CancelContactChangeResponse, Error, CancelContactChangeRequest>`.
 *
 * @example Page `/contact-change/cancel?token=...`
 *   ```tsx
 *   'use client';
 *   function CancelContactChangeFlow() {
 *     const searchParams = useSearchParams();
 *     const token = searchParams.get('token') ?? '';
 *     const [state, setState] = useState<'idle' | 'cancelled' | 'noop'>('idle');
 *     const [error, setError] = useState<string | null>(null);
 *
 *     const cancel = useCancelContactChange({
 *       onSuccess: (data) => setState(data.cancelled ? 'cancelled' : 'noop'),
 *       onError: (err) => setError(getErrorMessage(toApiError(err))),
 *     });
 *
 *     if (error) return <ErrorView message={error} />;
 *     if (state === 'cancelled') {
 *       return <SuccessState title="Changement annulé" message="Votre compte est sécurisé." />;
 *     }
 *     if (state === 'noop') {
 *       return <InfoState title="Aucun changement en attente" />;
 *     }
 *     return (
 *       <ConfirmCancelButton
 *         onConfirm={() => cancel.mutate({ cancelToken: token })}
 *         isPending={cancel.isPending}
 *       />
 *     );
 *   }
 *   ```
 */
export function useCancelContactChange(options: UseCancelContactChangeOptions = {}) {
  return useMutation<CancelContactChangeResponse, Error, CancelContactChangeRequest>({
    mutationFn: (body) => authApi.cancelContactChange(body),

    onSuccess: (data) => {
      // ⚠️ **Pas de redirect** — la page cancel affiche l'état final
      //    (`cancelled: true` ou `false`). Le composant pilote l'UI.
      //
      // ⚠️ **Pas d'invalidation cache** — rien n'a changé pour
      //    l'utilisateur côté serveur (le challenge est consommé, pas
      //    la valeur email/phone). Aucun profil à re-fetcher.
      options.onSuccess?.(data);
    },

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Seul cas** — `auth.cancel_token_invalid` (400). Tous les
      //    autres cas (déjà annulé, expiré, consommé) sont absorbés en
      //    `cancelled: false` (200 OK par le backend).
      options.onError?.(err);
      console.warn('[use-contact-change/cancel] erreur:', getErrorMessage(err));
    },
  });
}
