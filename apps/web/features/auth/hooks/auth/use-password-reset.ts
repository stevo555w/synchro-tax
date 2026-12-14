/**
 * Rôle : **3 hooks** `useMutation` pour le flow **password-reset** —
 * **3 étapes** :
 *
 *   1. **Étape 1 — demande** (`usePasswordResetRequest`) :
 *      `POST /v1/auth/password-reset/request` avec `{ email }` (ou
 *      `{ phoneE164 }`). Retourne toujours la même forme avec les
 *      échéances du challenge et du renvoi. Un compte en attente reçoit
 *      un code pour vérifier son contact avant le reset. Reste sur la page.
 *
 *   2. **Étape 2 — vérification du code** (`usePasswordResetVerifyCode`) :
 *      `POST /v1/auth/password-reset/verify-code` avec
 *      `{ email | phoneE164, code }`. Le backend vérifie le code
 *      (et le consomme), puis retourne `{ ok: true, resetToken,
 *      expiresAt }`. Le `resetToken` (HMAC signé, TTL 10 min)
 *      est le **seul billet** pour l'étape 3. **Ne modifie PAS le
 *      mot de passe.**
 *
 *   3. **Étape 3 — application du nouveau mot de passe**
 *      (`usePasswordResetConfirm`) :
 *      `POST /v1/auth/password-reset/confirm` avec
 *      `{ resetToken, newPassword }`. Le backend vérifie le token,
 *      applique la politique, hashe, **révoque TOUTES les sessions**.
 *      Redirect `/login?reset=1` avec le contact prérempli quand il est
 *      disponible; le reset token reste uniquement en session.
 *
 * ⚠️ **Pourquoi 3 hooks séparés (pas 1 hook à 3 fonctions)** — les
 *    3 mutations ont des shapes différentes (body, response, effet)
 *    et des callbacks différents. Les regrouper créerait un objet de
 *    retour confus (`{ request, verifyCode, confirm, isPendingX,
 *    errorX }`). 3 exports nommés = API claire, composition React
 *    Query naturelle (`useMutation` crée sa propre instance d'état).
 *
 * ⚠️ **`request` — anti-énumération stricte** — le backend retourne
 *    TOUJOURS 200 avec les dates du challenge, que le compte existe ou non. Ne PAS
 *    afficher « Email envoyé » (sous-entendrait que le compte existe)
 *    → afficher « Si un compte existe pour cet email, vous recevrez
 *    un code sous peu ».
 *
 * ⚠️ **`verifyCode` — le resetToken est SENSIBLE** — le hook NE
 *    navigue PAS et NE stocke RIEN (le composant décide). Recommandé :
 *    stocker le token en `sessionStorage` (PAS `localStorage` — TTL
 *    10 min, portée onglet, PAS en URL — leak Referer/historique).
 *    Le composant passe ensuite ce token à `confirm.mutate()`.
 *
 * ⚠️ **`confirm` — révoque TOUTES les sessions** — l'utilisateur
 *    n'est pas authentifié sur cette page, mais d'autres appareils
 *    peuvent l'être. Le user DOIT re-login partout.
 *
 * ⚠️ **`confirm` — redirect `/login?reset=1`** — flag `?reset=1` lu
 *    par la page login pour afficher un toast « Mot de passe mis à
 *    jour. Reconnectez-vous. ». Sans le flag, l'utilisateur ne
 *    comprendrait pas la redirection subite.
 *
 * ⚠️ **Aucune session, aucun cookie, aucun state client** —
 *    contrairement à `use-login` / `use-mfa-challenge` :
 *      - `request` — pas de session créée (juste un code envoyé) ;
 *      - `verifyCode` — pas de session (juste un token émis) ;
 *      - `confirm` — toutes les sessions révoquées MAIS pas de
 *        nouvelle session (le user doit re-login).
 *    Ni `setSession`, ni `setQueryData`, ni `invalidateQueries` — rien
 *    à propager côté client (état `AuthProvider` reste `null`).
 *
 * ⚠️ **XOR email/phone** — comme `use-verify`, le backend
 *    rejette 400 si les 2 ou aucun ne sont fournis (Zod `refine`).
 *    Le caller doit choisir UN canal de reset (par défaut : email,
 *    puisque c'est le canal le plus courant pour ce flow).
 *
 * ⚠️ **`password_weak` → composant affiche la politique** — le
 *    backend `PasswordService.validate` fait respecter la politique
 *    (longueur, complexité, dictionnaire). Le hook relaie tel quel —
 *    le composant appelant peut afficher `err.problem.detail` (message
 *    du backend) ou sa propre traduction selon `err.problem.code`.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`)
 *   - `next/navigation` (`useRouter`, `usePasswordResetConfirm` uniquement)
 *   - `@workspace/contracts` (`PasswordResetRequest`,
 *     `PasswordResetRequestResponse`, `PasswordResetVerifyCodeRequest`,
 *     `PasswordResetVerifyCodeResponse`, `PasswordResetConfirmRequest`,
 *     `PasswordResetConfirmResponse`)
 *   - `@/features/auth/api/api` (`authApi.passwordResetRequest`,
 *     `authApi.passwordResetVerifyCode`, `authApi.passwordResetConfirm`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/forgot-password/page.tsx` (étape 1)
 *   - `app/[locale]/(auth)/password/reset/page.tsx` (étape 2 — lit
 *     `?email=` via `useSearchParams()`, stocke `resetToken` en
 *     `sessionStorage`, redirect vers étape 3)
 *   - `app/[locale]/(auth)/password/new/page.tsx`
 *     (étape 3 — lit `resetToken` depuis `sessionStorage`)
 *   - `features/auth/flows/password-reset-flow.tsx` (orchestrateur UI
 *     — peut tout faire dans un seul composant stateful)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges, user_sessions)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import type {
  PasswordResetConfirmRequest,
  PasswordResetConfirmResponse,
  PasswordResetRequest,
  PasswordResetRequestResponse,
  PasswordResetVerifyCodeRequest,
  PasswordResetVerifyCodeResponse,
  PasswordResetResendResponse,
  AuthVerificationLinkRequest,
} from '@workspace/contracts';

import { authApi } from '@/features/auth/api/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { clearChallengeSession, readChallengeSession } from '@/lib/auth/challenge';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks optionnels pour `usePasswordResetRequest` (étape 1).
 */
export interface UsePasswordResetRequestOptions {
  /**
   * Appelé sur succès — TOUJOURS 200 (anti-énumération). Ne PAS
   * afficher « Email envoyé » (sous-entendrait que le compte existe)
   * → « Si un compte existe pour cet email, vous recevrez un code ».
   */
  onSuccess?: (data: PasswordResetRequestResponse, variables: PasswordResetRequest) => void;
  /** Appelé sur erreur (400, 5xx). */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels pour `usePasswordResetVerifyCode` (étape 2).
 */
export interface UsePasswordResetVerifyCodeOptions {
  /**
   * Appelé sur succès — le composant DOIT stocker `data.resetToken`
   * (en `sessionStorage` recommandé) et naviguer vers l'étape 3.
   *
   * ⚠️ **Ne PAS mettre `resetToken` en URL** (Referer leak,
   *    historique navigateur). `sessionStorage` est le bon endroit.
   */
  onSuccess?: (data: PasswordResetVerifyCodeResponse) => void;
  /** Appelé sur erreur (400 `auth.challenge_invalid`, etc.). */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels du hook.
 */
export interface UsePasswordResetVerifyLinkOptions {
  /**
   * Appelé sur succès — `{ ok: true, resetToken, expiresAt }`.
   *
   * ⚠️ **Le composant DOIT** :
   *      1. `clearChallengeSession('password-reset-code')` — nettoie
   *         l'éventuel challenge code existant (empêche un `back()`
   *         de rejouer l'étape 2 avec un ancien state).
   *      2. `storeChallengeSession({ kind: 'password-reset-token',
   *         resetToken, expiresAt })` — stocke pour l'étape 3.
   *      3. `router.push('/password/new')` — redirige.
   *
   * ⚠️ **`resetToken` — usage unique** — stocké en `sessionStorage`
   *    (portée onglet, PAS persisté sur refresh, PAS en URL). Le
   *    composant étape 3 le lit et le passe à `confirm.mutate()`.
   */
  onSuccess?: (data: PasswordResetVerifyCodeResponse) => void;

  /**
   * Appelé sur erreur — 400 `auth.challenge_invalid` (token
   * invalide/expiré/déjà consommé/purpose incorrect), 5xx.
   *
   * ⚠️ **Le composant appelant doit** :
   *      - afficher un message clair (« Lien invalide ou expiré ») ;
   *      - proposer un CTA « Refaire une demande »
   *        (`/password/forgot`) — le user ne peut pas réutiliser le
   *        même lien.
   */
  onError?: (error: unknown) => void;
}

/**
 * Callbacks optionnels pour `usePasswordResetConfirm` (étape 3).
 */
export interface UsePasswordResetConfirmOptions {
  /** Appelé sur succès, AVANT la redirection `/login?reset=1`. */
  onSuccess?: (data: PasswordResetConfirmResponse) => void;
  /** Appelé sur erreur (400 `auth.reset_token_invalid`, `auth.password_weak`). */
  onError?: (error: unknown) => void;
  /** Slug facultatif à conserver sur l'écran de connexion après réinitialisation. */
  organizationSlug?: string;
}

/**
 * Callbacks optionnels pour `usePasswordResetResend`.
 */
export interface UsePasswordResetResendOptions {
  /**
   * Appelé sur succès — `{ ok: true, resendAvailableAt }`. Le caller
   * DOIT mettre à jour son state local (`resendAvailableAt` +
   * `expiresAt` si fourni) pour piloter le cooldown du bouton
   * Renvoyer et le timer.
   *
   * ⚠️ **Anti-énumération** — le backend retourne 200 même si aucun
   *    challenge actif n'existe. Ne PAS afficher « Code envoyé » mais
   *    « Si un compte existe… ».
   */
  onSuccess?: (data: PasswordResetResendResponse) => void;
  /**
   * Appelé sur erreur (400 XOR, limitation globale de débit, 5xx).
   */
  onError?: (error: unknown) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 1 — DEMANDE DE RESET (anti-énumération)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook étape 1 — demande de reset. Un compte en attente reçoit un code
 * de vérification; un compte actif éligible reçoit un code de reset.
 * Anti-énumération backend : toujours 200 avec une réponse uniforme.
 *
 * ⚠️ **PAS de redirect** — l'utilisateur reste sur `/forgot-password`
 *    pour voir le message « Si un compte existe… ». Le composant peut
 *    afficher un timer « Renvoyer dans 60s » (rate limiting UX).
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<PasswordResetRequestResponse, Error, PasswordResetRequest>`.
 *
 * @example
 *   ```tsx
 *   function ForgotPasswordForm() {
 *     const [email, setEmail] = useState('');
 *     const [sent, setSent] = useState(false);
 *     const request = usePasswordResetRequest({ onSuccess: () => setSent(true) });
 *
 *     if (sent) {
 *       return <p>Si un compte existe pour {email}, vous recevrez un code.</p>;
 *     }
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         request.mutate({ email });
 *       }}>
 *         <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
 *         <button disabled={request.isPending}>Envoyer le code</button>
 *       </form>
 *     );
 *   }
 *   ```
 */
export function usePasswordResetRequest(options: UsePasswordResetRequestOptions = {}) {
  return useMutation<PasswordResetRequestResponse, Error, PasswordResetRequest>({
    mutationFn: (body) => authApi.passwordResetRequest(body),

    onSuccess: (data, variables) => {
      options.onSuccess?.(data, variables);
    },

    onError: (raw) => {
      // Erreurs rares — le backend retourne 200 même pour un email
      // inconnu (anti-énum). Seules erreurs possibles : 400 BFF
      // (`bff.invalid_json`), 500/502/503, 400 `auth.contact_required`
      // (si caller a oublié de fournir un canal — impossible avec les
      // types TS).
      options.onError?.(toApiError(raw));
      console.warn('[use-password-reset/request] erreur:', getErrorMessage(toApiError(raw)));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 2 — VÉRIFICATION DU CODE (NOUVEAU)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook étape 2 — vérifie le code à 6 chiffres reçu à l'étape 1.
 *
 * ⚠️ **Le `resetToken` est SENSIBLE** — le composant DOIT le stocker
 *    (recommandé : `sessionStorage.setItem('pwd_reset_token', …)`) et
 *    naviguer vers l'étape 3. **Ne PAS** mettre le token en URL.
 *
 * ⚠️ **PAS de redirect automatique** — le hook retourne
 *    `{ resetToken, expiresAt }`, le composant décide où stocker et
 *    où naviguer. Ceci permet à différents flows UI (modal, page,
 *    wizard) de consommer le même hook.
 *
 * ⚠️ **PAS de session, PAS de cookie** — juste un token émis.
 *
 * ⚠️ **Anti-énumération stricte** — compte inconnu et code faux
 *    renvoient le même `400 auth.challenge_invalid`. Le composant
 *    NE DOIT PAS différencier les deux messages.
 *
 * ⚠️ **Challenge CONSOMMÉ** — un 2ᵉ appel avec le même code échoue.
 *    Si l'utilisateur perd le token (refresh, fermeture d'onglet), il
 *    DOIT refaire l'étape 1 (nouvelle demande de code).
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<PasswordResetVerifyCodeResponse, Error, PasswordResetVerifyCodeRequest>`.
 *
 * @example
 *   ```tsx
 *   function VerifyCodeForm() {
 *     const router = useRouter();
 *     const searchParams = useSearchParams();
 *     const email = searchParams.get('email') ?? '';
 *     const [code, setCode] = useState('');
 *     const [error, setError] = useState<string | null>(null);
 *
 *     const verify = usePasswordResetVerifyCode({
 *       onSuccess: (data) => {
 *         sessionStorage.setItem('pwd_reset_token', data.resetToken);
 *         sessionStorage.setItem('pwd_reset_expires_at', data.expiresAt);
 *         router.push('/password/new');
 *       },
 *       onError: (err) => setError(toApiError(err).problem.detail ?? 'Erreur'),
 *     });
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         setError(null);
 *         verify.mutate({ email, code });
 *       }}>
 *         <p>Code envoyé à {email}</p>
 *         <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} />
 *         {error && <p>{error}</p>}
 *         <button disabled={verify.isPending}>
 *           {verify.isPending ? 'Vérification…' : 'Vérifier le code'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 */
export function usePasswordResetVerifyCode(options: UsePasswordResetVerifyCodeOptions = {}) {
  return useMutation<PasswordResetVerifyCodeResponse, Error, PasswordResetVerifyCodeRequest>({
    mutationFn: (body) => authApi.passwordResetVerifyCode(body),

    onSuccess: (data) => {
      options.onSuccess?.(data);
    },

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect** — l'utilisateur reste sur la page de
      //    vérification. Cas notables (relayés au composant) :
      //      - 400 `auth.challenge_invalid` → « Code invalide » (retry
      //        possible tant que < 5 essais sur le même challenge) ;
      //      - 400 `auth.challenge_attempts_exceeded` → « Trop
      //        d'essais, demandez un nouveau code » (composant doit
      //        proposer un bouton « Renvoyer un code » → étape 1) ;
      //      - 400 `auth.challenge_expired` (généralement absorbé en
      //        `challenge_invalid` par le backend — anti-énum) ;
      //      - 5xx → « Service indisponible ».
      options.onError?.(err);
      console.warn('[use-password-reset/verify-code] erreur:', getErrorMessage(err));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 3 — CONFIRMATION DU RESET (révoque toutes les sessions)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook étape 3 — applique le nouveau mot de passe avec le `resetToken`
 * de l'étape 2. Révoque toutes les sessions backend, redirige vers
 * `/login?reset=1`.
 *
 * ⚠️ **`resetToken` OBLIGATOIRE dans `mutate()`** — le composant le
 *    lit depuis `sessionStorage` (clé recommandée :
 *    `'pwd_reset_token'`) et le passe explicitement. Le hook ne lit
 *    PAS le storage (séparation des concerns : le composant sait où
 *    il a stocké).
 *
 * ⚠️ **Redirect `/login?reset=1`** — le flag `?reset=1` indique à la
 *    page login d'afficher un toast « Mot de passe mis à jour.
 *    Reconnectez-vous. ».
 *
 * ⚠️ **PAS de `router.refresh()`** — la page login est un NOUVEAU
 *    render RSC. Aucun cache serveur à invalider (user pas
 *    authentifié — pas de session à reset).
 *
 * ⚠️ **`auth.reset_token_invalid`** — token HMAC invalide/expiré.
 *    Le composant DOIT rediriger vers `/forgot-password` (refaire
 *    l'étape 1) — inutile de laisser l'utilisateur réessayer avec
 *    le même token.
 *
 * ⚠️ **`auth.password_weak`** — `err.problem.detail` contient la
 *    politique exacte (longueur min, complexité). Le composant
 *    l'affiche tel quel.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<PasswordResetConfirmResponse, Error, PasswordResetConfirmRequest>`.
 *
 * @example
 *   ```tsx
 *   function NewPasswordForm() {
 *     const router = useRouter();
 *     const [password, setPassword] = useState('');
 *     const [error, setError] = useState<string | null>(null);
 *
 *     const token = typeof window !== 'undefined'
 *       ? sessionStorage.getItem('pwd_reset_token')
 *       : null;
 *
 *     const confirm = usePasswordResetConfirm({
 *       onError: (err) => {
 *         const apiErr = toApiError(err);
 *         if (apiErr.problem.code === 'auth.reset_token_invalid') {
 *           // Token expiré → refaire l'étape 1
 *           sessionStorage.removeItem('pwd_reset_token');
 *           router.push('/password/forgot');
 *           return;
 *         }
 *         setError(apiErr.problem.detail ?? 'Erreur');
 *       },
 *     });
 *
 *     if (!token) {
 *       return <p>Session expirée. <a href="/forgot-password">Recommencer</a></p>;
 *     }
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         setError(null);
 *         confirm.mutate({ resetToken: token, newPassword: password });
 *       }}>
 *         <input
 *           type="password"
 *           value={password}
 *           onChange={(e) => setPassword(e.target.value)}
 *         />
 *         {error && <p>{error}</p>}
 *         <button disabled={confirm.isPending}>
 *           {confirm.isPending ? 'Mise à jour…' : 'Changer le mot de passe'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 */
export function usePasswordResetConfirm(options: UsePasswordResetConfirmOptions = {}) {
  const router = useRouter();

  return useMutation<PasswordResetConfirmResponse, Error, PasswordResetConfirmRequest>({
    mutationFn: (body) => authApi.passwordResetConfirm(body),

    onSuccess: (data) => {
      options.onSuccess?.(data);

      const resetSession = readChallengeSession('password-reset-token');

      // ⚠️ **Clear la session `password-reset-token`** — le token est
      //    à usage unique (challenge consommé, mot de passe changé,
      //    sessions révoquées). Nettoyer évite qu'il traîne dans le
      //    navigateur.
      clearChallengeSession('password-reset-token');

      // ── Redirect `/login?reset=1&email=…` ────────────────────────────
      //
      // ⚠️ **Flag `?reset=1`** — la page login lit ce flag pour
      //    afficher un toast « Mot de passe mis à jour.
      //    Reconnectez-vous. ». Le contact est non secret et permet
      //    de préremplir le formulaire sans transmettre le resetToken.
      const params = new URLSearchParams({ reset: '1' });
      if (resetSession?.contact?.kind === 'email') {
        params.set('email', resetSession.contact.value);
      } else if (resetSession?.contact?.kind === 'phone') {
        params.set('phone', resetSession.contact.value);
      }
      if (options.organizationSlug) params.set('org', options.organizationSlug);
      router.push(`/login?${params.toString()}`);
    },

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect automatique** — le composant peut vouloir
      //    rediriger spécifiquement selon `auth.reset_token_invalid`
      //    (retour étape 1) vs `auth.password_weak` (reste sur place).
      //    Le hook ne fait que relayer — le composant décide.
      //
      // ⚠️ **Cas notables** (relayés au composant) :
      //    - 400 `auth.reset_token_invalid` → token expiré, le
      //      composant DOIT rediriger vers `/forgot-password` ;
      //    - 400 `auth.password_weak` → `err.problem.detail` contient
      //      la politique exacte (le composant affiche tel quel) ;
      //    - 400 `auth.challenge_*` → impossible à cette étape (le
      //      code est déjà consommé), bug backend ;
      //    - 5xx → « Service indisponible ».
      options.onError?.(err);
      console.warn('[use-password-reset/confirm] erreur:', getErrorMessage(err));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 2bis — RENVOI DU CODE (rate-limited, anti-énumération)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de renvoi de code `password_reset` — demande un nouveau code
 * sans refaire l'étape 1 complète (`/password/forgot`).
 *
 * **Différence avec `usePasswordResetVerifyCode`** :
 *   - `usePasswordResetVerifyCode` → valide un CODE, retourne un
 *     `resetToken`, redirect `/password/new`.
 *   - `usePasswordResetResend` → redemande un CODE, reste sur la page,
 *     met à jour le cooldown UI.
 *
 * L'endpoint est implémenté par le backend.
 *
 * ⚠️ **Anti-énumération stricte** — le backend retourne 200
 *    `{ ok: true }` TOUJOURS (même si aucun challenge actif n'existe,
 *    même si le compte est inconnu). C'est cohérent avec
 *    `usePasswordResetRequest` (étape 1) qui retourne déjà 200
 *    systématiquement. Le client ne peut PAS distinguer « compte
 *    existe + code envoyé » de « compte inconnu, rien envoyé ».
 *
 * ⚠️ **Cooldown 60 s silencieux** — le backend n'envoie pas de nouvel
 *    OTP avant la fin du délai et garde la réponse uniforme. Le hook
 *    NE gère PAS le timer (c'est le rôle du form via
 *    `useCountdown({ targetIso: resendAvailableAt })`). Le hook met
 *    juste à jour `resendAvailableAt` côté caller.
 *
 * ⚠️ **`expiresAt` optionnel** — si le backend crée un NOUVEAU
 *    challenge avec une nouvelle TTL, il peut renvoyer `expiresAt`.
 *    Sinon, le caller recalcule localement (10 min from now).
 *
 * ⚠️ **Aucun state client à propager** — pas de `setSession`, pas de
 *    `setQueryData`, pas d'invalidation cache. L'utilisateur n'est
 *    PAS authentifié à ce stade (le reset n'a pas encore été
 *    confirmé à l'étape 3).
 *
 * ⚠️ **`PasswordResetRequest` réutilisé pour le body** — le body
 *    `{ email? | phoneE164? }` est identique à celui de l'étape 1
 *    (`passwordResetRequest`). On ne duplique pas le type. Le backend
 *    applique la même validation XOR (Zod `refine`).
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<PasswordResetResendResponse, Error, PasswordResetRequest>`.
 *
 * @example
 *   ```tsx
 *   'use client';
 *   function VerifyResetCodeForm() {
 *     const [error, setError] = useState<string | null>(null);
 *     const [challenge, setChallenge] = useState(() =>
 *       readChallengeSession('password-reset-code')
 *     );
 *
 *     const resend = usePasswordResetResend({
 *       onSuccess: (data) => {
 *         if (challenge) {
 *           const next = {
 *             ...challenge,
 *             expiresAt: 'expiresAt' in data ? data.expiresAt : new Date(Date.now() + 600_000).toISOString(),
 *             resendAvailableAt: data.resendAvailableAt,
 *           };
 *           setChallenge(next);
 *           storeChallengeSession(next);
 *         }
 *         setError(null);
 *       },
 *       onError: (err) => setError(getErrorMessage(toApiError(err))),
 *     });
 *
 *     return (
 *       <button
 *         onClick={() => {
 *           if (challenge.contact.kind === 'email') {
 *             resend.mutate({ email: challenge.contact.value });
 *           } else {
 *             resend.mutate({ phoneE164: challenge.contact.value });
 *           }
 *         }}
 *         disabled={resend.isPending}
 *       >
 *         {resend.isPending ? 'Envoi…' : 'Renvoyer le code'}
 *       </button>
 *     );
 *   }
 *   ```
 */
export function usePasswordResetResend(options: UsePasswordResetResendOptions = {}) {
  return useMutation<PasswordResetResendResponse, Error, PasswordResetRequest>({
    // ⚠️ **`authApi.passwordResetResend` au lieu de `http.post` direct**
    //    — centralise le path dans `api.ts`.
    mutationFn: (body) => authApi.passwordResetResend(body),

    onSuccess: (data) => {
      // ⚠️ **Pas de redirect** — l'utilisateur reste sur
      //    `/password/reset` avec le form pré-rempli. Le nouveau code
      //    arrive par email/SMS.
      //
      // ⚠️ **Anti-énumération** — le backend retourne 200 même si
      //    aucun challenge n'existe. Le composant appelant doit
      //    afficher « Si un compte existe… » (PAS « Code envoyé »).
      options.onSuccess?.(data);
    },

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect** — l'utilisateur reste sur la page de
      //    vérification. Cas notables (relayés au composant) :
      //      - 400 XOR invalide ;
      //      - 5xx → « Service indisponible ».
      options.onError?.(err);
      console.warn('[use-password-reset/resend] erreur:', getErrorMessage(err));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ÉTAPE 2bis —
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook password-reset — vérifie le token HMAC cliqué depuis le mail
 * et retourne un `resetToken` à utiliser à l'étape 3.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<PasswordResetVerifyCodeResponse, Error,
 *          AuthVerificationLinkRequest>`.
 *
 * @example Cas nominal (page dédiée)
 *   ```tsx
 *   function PasswordResetLinkFlow({ token }: { token: string }) {
 *     const router = useRouter();
 *     const [error, setError] = useState<FormAlertValue>(null);
 *     const hasSubmittedRef = useRef(false);
 *
 *     const verify = usePasswordResetVerifyLink({
 *       onSuccess: (data) => {
 *         clearChallengeSession('password-reset-code');
 *         storeChallengeSession({
 *           kind: 'password-reset-token',
 *           resetToken: data.resetToken,
 *           expiresAt: data.expiresAt,
 *         });
 *         router.push('/password/new');
 *       },
 *       onError: (err) => setError(toApiError(err)),
 *     });
 *
 *     useEffect(() => {
 *       if (!token) { setError('Lien invalide'); return; }
 *       if (hasSubmittedRef.current) return;
 *       hasSubmittedRef.current = true;
 *       verify.mutate({ token });
 *     }, [token]);
 *
 *     // render...
 *   }
 *   ```
 */
export function usePasswordResetVerifyLink(options: UsePasswordResetVerifyLinkOptions = {}) {
  return useMutation<PasswordResetVerifyCodeResponse, Error, AuthVerificationLinkRequest>({
    mutationFn: (body) => authApi.passwordResetVerifyLink(body),

    // ⚠️ **`retry: 0` explicite** — pas de retry automatique. Le
    //    token est single-use. React Query ne distingue pas les
    //    erreurs réseau transitoires des erreurs métier (400) — un
    //    retry silencieux sur un `challenge_invalid` serait du bruit.
    //    Le composant appelant gère l'UX d'erreur (message + CTA
    //    « Refaire une demande »).
    retry: 0,

    onSuccess: (data) => {
      options.onSuccess?.(data);
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-password-reset-verify-link] erreur:', getErrorMessage(err));
    },
  });
}
