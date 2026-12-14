/**
 * Rôle : Hook `useMutation` pour **`POST /api/auth/mfa/challenge`** —
 * finalise le login après un 401 `auth.mfa_required` (émis par
 * `use-login`). Orchestre l'appel BFF puis délègue le chargement de
 * session au layout protégé. Gère 3 branches :
 *
 *   1. **Succès (200)** :
 *        a. Cookie `guc_session` posé par le BFF (`Set-Cookie`).
 *        b. La réponse `MfaChallengeResponse` ne contient que
 *           `{ session }`; elle pose le cookie de session via le BFF.
 *        c. Suppression des caches d'identité éventuellement laissés
 *           par un autre compte, sans requête réseau.
 *        d. Navigation directe vers le dashboard. Son layout protégé
 *           charge la session complète (profil, organisations,
 *           expiration et permissions) côté serveur, après la courte
 *           timeline de confirmation.
 *
 *   2. **Code invalide (401 `auth.mfa_invalid`)** :
 *        - **PAS de redirect** — l'utilisateur reste sur la page
 *          `/mfa` avec son challenge token intact (TTL 5 min).
 *        - `options.onInvalidCode?.(message)` — le composant appelant
 *          affiche un toast / erreur inline.
 *        - **Retry possible** — le backend a un compteur par token
 *          (max 5 essais, `MfaChallengeRateLimiter`) mais tant que
 *          < 5, un nouveau code est accepté.
 *
 *   3. **Erreur définitive (401/403 autres)** :
 *        - **Redirect `/login`** — le challenge token est mort ou le
 *          compte est verrouillé.
 *        - Cas couverts :
 *          - `auth.mfa_challenge_invalid` (token forgé/malformé) ;
 *          - `auth.mfa_challenge_expired` (TTL 5 min écoulé) ;
 *          - `auth.mfa_challenge_too_many_attempts` (5 essais épuisés) ;
 *          - `auth.mfa_challenge_fingerprint_mismatch` (UA changé) ;
 *          - `auth.user_locked` (10 échecs consécutifs sur 15 min) ;
 *          - `auth.user_disabled` (compte désactivé).
 *
 * ⚠️ **Pas de fetch de session dans le hook** — le layout de la route
 *    protégée la charge une seule fois après la navigation. Les
 *    permissions ne sont donc pas omises : elles sont récupérées par
 *    `getSession()` côté serveur avant le rendu de l'espace authentifié.
 *
 * ⚠️ **Pas de stockage du mot de passe** — le `challengeToken` (HMAC
 *    signé, TTL 5 min) prouve que l'étape 1 (password) a réussi.
 *
 * ⚠️ **Pas de catch sur `NEXT_REDIRECT`** — hook client-side.
 *
 * ⚠️ **`challengeToken` — source du token** — la PAGE
 *    (`app/[locale]/(auth)/mfa/page.tsx`) l'extrait via
 *    `useSearchParams().get('token')` et le passe à
 *    `mutate({ challengeToken, totpCode })`. Le hook ne lit PAS
 *    l'URL lui-même.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`, `useQueryClient`)
 *   - `next/navigation` (`useRouter`)
 *   - `@workspace/contracts` (`MfaChallengeRequest`, `MfaChallengeResponse`)
 *   - `@/features/auth/api/api` (`authApi.mfaChallenge`)
 *   - `@/lib/api/errors` (`ErrorCode`, `getErrorCode`, `getErrorMessage`,
 *     `toApiError`)
 *   - `@/lib/state/query-keys` (`authKeys.me`, `meKeys.organizations`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/mfa/page.tsx` (page MFA — lit `?token=`)
 *   - `features/auth/flows/mfa-challenge-flow.tsx` (orchestrateur UI)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0019_channels_security` (mfa_factors, rate limiting Redis)
 *   - `0024_organization_marketplace` (myOrganizations)
 */

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/i18n/navigation';

import type { MfaChallengeRequest, MfaChallengeResponse } from '@workspace/contracts';

import { authApi } from '@/features/auth/api/api';
import { waitForAuthSuccessRedirect } from '@/lib/auth/auth-success-transition';
import {
  ErrorCode,
  getErrorCode,
  getErrorMessage,
  toApiError,
  type ApiError,
} from '@/lib/api/errors';
import { clearPendingLoginMethod, confirmPendingLoginMethod } from '@/lib/auth/last-login-method';
import { publicPaths } from '@/lib/constants/routes';
import { authKeys, meKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variables de la mutation — challenge token + un seul code (TOTP XOR
 * recovery).
 *
 * ⚠️ **`totpCode` ET `recoveryCode` mutuellement exclusifs** — le
 *    backend (`MfaChallengeSchema`, Zod `refine`) rejette 400 si les
 *    DEUX sont fournis ou si AUCUN ne l'est. Le hook laisse le caller
 *    choisir (l'UI peut proposer un toggle "utiliser un code de
 *    secours").
 *
 * ⚠️ **`challengeToken` — jamais lu depuis l'URL dans le hook** — la
 *    page `/mfa` extrait `?token=` via `useSearchParams()` et le
 *    passe à `mutate()`. Séparation claire : hook = orchestration,
 *    page = lecture URL.
 */
export interface MfaChallengeVariables {
  /** Token HMAC signé (TTL 5 min) émis par `/v1/auth/login`. */
  challengeToken: string;
  /** Code TOTP à 6 chiffres (Google Authenticator, Authy, 1Password). */
  totpCode?: string;
  /** Code de secours à usage unique (`XXXXX-XXXXX`). */
  recoveryCode?: string;
}

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseMfaChallengeOptions {
  /**
   * Slug du portail initiateur du challenge, préservé en cas d'échec MFA
   * définitif pour renvoyer l'utilisateur au bon écran de connexion.
   */
  organizationSlug?: string;

  /**
   * Appelé quand le code TOTP/recovery est faux (401
   * `auth.mfa_invalid`) — l'utilisateur PEUT réessayer avec le même
   * challenge token tant que < 5 essais.
   *
   * ⚠️ **Ne PAS confondre** avec les erreurs définitives
   *    (`mfa_challenge_expired`, `mfa_challenge_too_many_attempts`,
   *    `user_locked`, etc.) — celles-ci redirigent automatiquement
   *    vers `/login` sans passer par ce callback.
   */
  onInvalidCode?: (error: ApiError) => void;
  /** Appelé sur succès, AVANT la redirection (utile pour instrumentation). */
  onSuccess?: (data: MfaChallengeResponse) => void;
  /** Appelé avant une redirection vers `/login` après une erreur définitive. */
  onRedirecting?: () => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook MFA challenge — finalise le login après le 401 `auth.mfa_required`.
 *
 * @param options - Callbacks et contexte de portail facultatifs.
 * @returns `useMutation<MfaChallengeResponse, Error, MfaChallengeVariables>`.
 *
 * @example Page MFA minimale
 *   ```tsx
 *   'use client';
 *   import { useSearchParams } from 'next/navigation';
 *
 *   function MfaPage() {
 *     const searchParams = useSearchParams();
 *     const token = searchParams.get('token') ?? '';
 *     const [code, setCode] = useState('');
 *     const [error, setError] = useState<string | null>(null);
 *     const mfa = useMfaChallenge({ onInvalidCode: setError });
 *
 *     if (!token) {
 *       // pas de token → redirect géré par la page (afficher message)
 *       return <p>Session expirée. <a href="/login">Reconnectez-vous</a></p>;
 *     }
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         setError(null);
 *         mfa.mutate({ challengeToken: token, totpCode: code });
 *       }}>
 *         <input
 *           value={code}
 *           onChange={(e) => setCode(e.target.value)}
 *           inputMode="numeric"
 *           maxLength={6}
 *           placeholder="123456"
 *         />
 *         {error && <p className="text-red-500">{error}</p>}
 *         <button disabled={mfa.isPending}>
 *           {mfa.isPending ? 'Vérification…' : 'Valider'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 *
 * @example Avec toggle recovery code
 *   ```tsx
 *   const [mode, setMode] = useState<'totp' | 'recovery'>('totp');
 *
 *   mfa.mutate({
 *     challengeToken: token,
 *     ...(mode === 'totp' ? { totpCode: code } : { recoveryCode: code }),
 *   });
 *   ```
 *
 * @example Feedback contextuel sur succès (analytics)
 *   ```tsx
 *   const mfa = useMfaChallenge({
 *     onSuccess: () => track('login_mfa_success'),
 *     onInvalidCode: () => track('login_mfa_invalid_code'),
 *   });
 *   ```
 */
export function useMfaChallenge(options: UseMfaChallengeOptions = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation<MfaChallengeResponse, Error, MfaChallengeVariables>({
    // ══════════════════════════════════════════════════════════════════════
    // MUTATION FN — appel BFF via la façade API
    // ══════════════════════════════════════════════════════════════════════

    mutationFn: async (vars) => {
      // ⚠️ **Construction explicite du body** — au lieu de passer
      //    `vars` tel quel (qui pourrait avoir `totpCode: undefined`
      //    ET `recoveryCode: undefined` si le caller oublie — backend
      //    rejetterait 400), on n'inclut QUE le champ fourni. Le
      //    backend `refine` garantit ensuite qu'exactement UN des
      //    deux est présent.
      //
      // ⚠️ **`authApi.mfaChallenge` au lieu de `http.post` direct** —
      //    centralise le path (`BFF.auth.mfaChallenge`) dans `api.ts`.
      //    Un renommage de route ne touche QUE `routes.ts` + `api.ts`.
      const body: MfaChallengeRequest = {
        challengeToken: vars.challengeToken,
        ...(vars.totpCode ? { totpCode: vars.totpCode } : {}),
        ...(vars.recoveryCode ? { recoveryCode: vars.recoveryCode } : {}),
      };
      return authApi.mfaChallenge(body);
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON SUCCESS — clear stale identity cache + navigate
    // ══════════════════════════════════════════════════════════════════════

    onSuccess: async (data) => {
      confirmPendingLoginMethod();
      options.onSuccess?.(data);

      // Le layout protégé rechargera la session complète avec le cookie
      // posé par le BFF. Les caches précédents ne doivent pas survivre à
      // un changement de compte.
      queryClient.removeQueries({ queryKey: authKeys.me() });
      queryClient.removeQueries({ queryKey: meKeys.organizations() });

      await waitForAuthSuccessRedirect();

      router.push(publicPaths.home);
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON ERROR — retry (mfa_invalid) OU redirect /login (définitif)
    // ══════════════════════════════════════════════════════════════════════

    onError: (raw) => {
      const err = toApiError(raw);
      const code = getErrorCode(err);

      // ── Cas 1 — code invalide (RETRY possible) ────────────────────
      //
      // ⚠️ **`mfa_invalid` — pas de redirect** — l'utilisateur reste
      //    sur `/mfa` avec son challengeToken intact (TTL 5 min, < 5
      //    essais). Un nouveau code peut être soumis immédiatement.
      //    Le `MfaChallengeRateLimiter` backend incrémente le compteur
      //    par token, mais n'invalide PAS le token tant que < 5.
      if (code === ErrorCode.AUTH_MFA_INVALID) {
        options.onInvalidCode?.(err);
        return;
      }

      // ── Cas 2 — erreur définitive (redirect /login) ───────────────
      //
      // ⚠️ **Toutes ces erreurs rendent le challenge token inutilisable**
      //    ou le compte inaccessible — re-taper un code ne servira à
      //    rien. Redirect immédiat vers `/login` avec un toast (le
      //    composant appelant peut afficher via `options` ou la page
      //    via une redirection visible).
      //
      // ⚠️ **Ordre de check important** — `AUTH_USER_LOCKED` et
      //    `AUTH_USER_DISABLED` sont prioritaires (compte verrouillé
      //    = pas de retry du tout), mais l'ordre entre les MFA-specific
      //    errors n'a pas d'importance (elles sont toutes définitives).
      const isDefinitive =
        code === ErrorCode.AUTH_MFA_CHALLENGE_INVALID ||
        code === ErrorCode.AUTH_MFA_CHALLENGE_EXPIRED ||
        code === ErrorCode.AUTH_MFA_CHALLENGE_TOO_MANY_ATTEMPTS ||
        code === ErrorCode.AUTH_MFA_CHALLENGE_FINGERPRINT_MISMATCH ||
        code === ErrorCode.AUTH_USER_LOCKED ||
        code === ErrorCode.AUTH_USER_DISABLED;

      if (isDefinitive) {
        clearPendingLoginMethod();
        options.onRedirecting?.();
        // Log côté client (le composant appelant peut aussi faire un
        // toast s'il le souhaite — l'UX de redirection est volontairement
        // silencieuse pour ne pas bloquer).
        console.warn(
          '[use-mfa-challenge] erreur définitive, redirection /login:',
          code,
          getErrorMessage(err),
        );
        router.push(
          options.organizationSlug
            ? `/login/${encodeURIComponent(options.organizationSlug)}`
            : '/login',
        );
        return;
      }

      // ── Cas 3 — erreur inattendue (network, 500, 502, BFF…) ───────
      //
      // ⚠️ **PAS de redirect** — l'erreur peut être transitoire
      //    (backend temporairement down, réseau blip). On affiche
      //    `onInvalidCode` en fallback (le message générique du
      //    `ApiError` est raisonnable pour un toast : "Service
      //    indisponible" ou "Une erreur est survenue"). L'utilisateur
      //    peut réessayer.
      //
      // ⚠️ **Exception : `auth.mfa_required`** — si le backend a
      //    renvoyé 401 `auth.mfa_required` sur `/mfa/challenge`
      //    (impossible côté implémentation actuelle — c'est l'endpoint
      //    de validation), c'est un bug backend. On traite comme une
      //    erreur générique.
      options.onInvalidCode?.(err);
    },
  });
}
