/**
 * Rôle : Hooks `useMutation` pour la vérification signup par OTP
 * (`POST /v1/auth/verify`) et par lien public
 * (`POST /v1/auth/verify/link`). Activent le compte backend
 * (`pending_verification` → `active`).
 *
 * **Flow complet (3 étapes)** :
 *
 *   1. `POST /v1/auth/register` (`use-register`) → user en
 *      `pending_verification`, OTP envoyé, redirect
 *      `/verify?email=...&org=...`.
 *   2. **`POST /v1/auth/verify`** (CE HOOK) → code validé,
 *      compte activé, redirect `/login?email=...&org=...`, sauf
 *      si `returnToPasswordReset` reprend le parcours de reset.
 *   3. `POST /api/auth/login` (`use-login`) → cookie + session.
 *
 * **2 branches gérées** :
 *
 *   1. **Succès (200)** :
 *        - compte passé de `pending_verification` à `active`
 *          (`alreadyActive: true` si déjà actif — idempotent) ;
 *        - **PAS de session créée**, **PAS de cookie posé** — le user
 *          doit se LOGGUER après (contrairement à MFA challenge qui
 *          crée la session) ;
 *        - redirect vers `/login?email=...&org=...` (ou
 *          `?phone=...`) — la page login pré-remplit l'email/téléphone
 *          et l'utilisateur tape son mot de passe.
 *
 *   2. **Erreur (400 `auth.challenge_*`)** :
 *        - `options.onError?.(err)` — le composant appelant affiche
 *          un toast / erreur inline ;
 *        - **PAS de redirect** — l'utilisateur reste sur
 *          `/verify` pour réessayer (le code est peut-être
 *          une simple faute de frappe).
 *
 * ⚠️ **AUCUNE session, AUCUN cookie, AUCUN state client** —
 *    contrairement à `use-login` / `use-mfa-challenge`, cette mutation
 *    ne touche PAS à `setSession`, `setQueryData` ni au cache TanStack
 *    Query :
 *      - pas de session créée (l'endpoint backend ne fait que passer
 *        `status: active`) ;
 *      - pas de cookie posé (le user n'est PAS authentifié tant qu'il
 *        n'a pas tapé son mot de passe sur `/login`) ;
 *      - pas d'invalidation cache (rien de caché à invalider).
 *    Le user EST authentifié seulement après `login` (étape 3).
 *
 * ⚠️ **Anti-énumération backend** — le backend renvoie la MÊME erreur
 *    `auth.challenge_invalid` qu'un email/téléphone inconnu soit
 *    fourni OU qu'un code soit faux. Ne PAS suggérer au frontend de
 *    différencier ces cas — le message générique est volontaire.
 *
 * ⚠️ **Compteurs backend** :
 *      - `max_attempts = 5` par challenge (colonne `verification_challenges`)
 *        → 400 `auth.challenge_attempts_exceeded` ;
 *      - TTL 15 min par challenge → 400 `auth.challenge_expired` ;
 *      - `purpose` mismatch → 400 `auth.challenge_wrong_purpose`
 *        (ex. essayer un code `password_reset` sur `signup`).
 *    Ces erreurs sont DEFINITIVES — l'utilisateur doit redemander un
 *    nouveau code (`/register` pour `signup`, ou attendre).
 *
 * ⚠️ **`orgSlug` préservé pour la redirection finale** — si
 *    l'inscription était org-scoped (`/register/<slug>`), le slug est
 *    passé à `/verify?org=<slug>` puis à
 *    `/login?org=<slug>`. La page login l'utilisera pour rediriger
 *    vers `/login/<slug>` (login org-scoped) — préservant le contexte
 *    jusqu'à la session finale.
 *
 * ⚠️ **`alreadyActive: true` — idempotence** — si l'utilisateur clique
 *    2× sur "Vérifier" (double-submit, retry réseau), le 2ᵉ appel
 *    revalide le code (qui est déjà consommé !) → en pratique, le
 *    backend répondra `alreadyActive: true` si le compte était déjà
 *    actif. Cas normal, pas une erreur. `useMutation` de TanStack Query
 *    désactive automatiquement `mutate()` pendant `isPending` — la
 *    double-soumission est déjà évitée par le bouton `disabled`.
 *
 * ⚠️ **Email ET téléphone peuvent coexister** — l'utilisateur a pu
 *    fournir les 2 à l'inscription. Le formulaire `/verify`
 *    affiche les 2 options (vérifier l'un OU l'autre active le compte).
 *    Le hook passe le contact que l'utilisateur a choisi de vérifier
 *    (XOR, un seul champ dans `variables`).
 *
 * ⚠️ **Pas de catch sur `NEXT_REDIRECT`** — hook client-side
 *    (`'use client'`), `useRouter().push()`, pas `redirect()`.
 *
 * ⚠️ **Redirect vers `/login`, PAS `/`** — l'utilisateur n'est PAS
 *    authentifié après verify (aucun cookie posé par le backend).
 *    Rediriger vers `/` afficherait un dashboard vide/401 → l'UX
 *    serait "l'utilisateur se croit connecté mais ne l'est pas".
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`)
 *   - `next/navigation` (`useRouter`)
 *   - `@workspace/contracts` (`VerifyRequest`,
 *     `VerifyResponse`)
 *   - `@/features/auth/api/api`
 * (`authApi.Verify`, `authApi.verifyLink`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/verify/page.tsx` (page verify —
 *     lit `?email` / `?phone` / `?org` via `useSearchParams()`)
 *   - `features/auth/flows/verify-flow.tsx` (OTP)
 *   - `features/auth/flows/verify-link-flow.tsx` (lien signup)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges, contact_channel)
 *   - `0024_organization_marketplace` (org context via `orgSlug`)
 */

'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import type {
  VerifyRequest,
  VerifyResponse,
  VerifyResendResponse,
  AuthVerificationLinkRequest,
} from '@workspace/contracts';

import { authApi, type VerifyLinkResponse } from '@/features/auth/api/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { clearChallengeSession, storeChallengeSession } from '@/lib/auth/challenge';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variables de la mutation — body verify + `orgSlug` optionnel.
 *
 * ⚠️ **XOR `email` / `phoneE164`** — le backend (`VerifySchema`,
 *    Zod `refine`) rejette 400 si les DEUX ou AUCUN ne sont fournis.
 *    Le caller doit passer exactement un des deux, correspondant au
 *    contact que l'utilisateur a choisi de vérifier.
 *
 * ⚠️ **`orgSlug` optionnel** — préservé pour la redirection finale
 *    `/login?org=<slug>` si l'inscription était org-scoped. Sans lui,
 *    l'utilisateur serait redirigé vers `/login` générique (perte du
 *    contexte org entre register et login).
 */
export interface VerifyVariables extends VerifyRequest {
  /** Slug d'organisation — préservé pour `/login?org=<slug>`. */
  orgSlug?: string;
}

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseVerifyOptions {
  /** Appelé sur succès, AVANT la redirection vers `/login`. */
  onSuccess?: (data: VerifyResponse) => void;
  /** Appelé sur erreur, AVANT que le composant n'affiche un toast. */
  onError?: (error: unknown) => void;
  /** Reprend un reset de mot de passe au lieu de rediriger vers le login. */
  returnToPasswordReset?: boolean;
}

/**
 * Callbacks optionnels du hook.
 */
export interface UseVerifyLinkOptions {
  /**
   * Appelé sur succès avec le résultat de vérification, éventuellement
   * accompagné de `passwordSetup` pour définir le premier mot de passe.
   *
   * ⚠️ **`alreadyActive: true`** si le compte était déjà actif
   *    (re-clic sur le lien après un premier succès — impossible
   *    en pratique car le challenge est consommé, mais défensif).
   */
  onSuccess?: (data: VerifyLinkResponse) => void;

  /**
   * Appelé sur erreur — 400 `auth.challenge_invalid` (token
   * invalide/expiré/déjà consommé/mismatch purpose), 5xx.
   */
  onError?: (error: unknown) => void;
  /** Reprend un reset de mot de passe après validation du lien. */
  returnToPasswordReset?: boolean;
  /** Slug à conserver après validation du lien de vérification. */
  organizationSlug?: string;
  /** Contact vérifié, à restaurer dans le parcours mot de passe oublié. */
  contact?: { email?: string; phoneE164?: string };
}

/**
 * Variables de la mutation `useVerifyResend`.
 *
 * ⚠️ **XOR `email` / `phoneE164`** — le backend rejette 400 si les
 *    DEUX ou AUCUN ne sont fournis (Zod `refine`). Le caller doit
 *    passer exactement un des deux.
 *
 * ⚠️ **Même shape que `VerifyVariables` sans `code`** — la
 *    différence est sémantique : `VerifyVariables` valide un
 *    code OTP ; `VerifyResendVariables` redemande un nouveau
 *    code. On garde un type distinct pour ne PAS confondre les deux
 *    dans les call-sites.
 */
export interface VerifyResendVariables {
  /** Email ciblé (exactement un de email/phoneE164). */
  email?: string;
  /** Téléphone E.164 ciblé (exactement un de email/phoneE164). */
  phoneE164?: string;
  /** Reprend le parcours mot de passe oublié après le renvoi. */
  next?: 'password-reset';
}

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseVerifyResendOptions {
  /**
   * Appelé sur succès — `{ ok: true, challengeExpiresAt, resendAvailableAt }`.
   * Le caller met à jour les deux échéances du nouveau challenge.
   *
   * ⚠️ **Aucun redirect** — le hook ne navigue PAS. L'utilisateur
   *    reste sur `/verify` avec le form pré-rempli, le
   *    nouveau code arrive par email/SMS.
   */
  onSuccess?: (data: VerifyResendResponse) => void;
  /**
   * Appelé sur erreur (400 `auth.resend_too_early`, 404
   * `auth.no_active_challenge`, 5xx).
   */
  onError?: (error: unknown) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de vérification de contact (email ou téléphone) — active le
 * compte puis redirige vers `/login`.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<VerifyResponse, Error, VerifyVariables>`.
 *
 * @example Vérification par email (pré-rempli depuis `?email=`)
 *   ```tsx
 *   'use client';
 *   function VerifyForm() {
 *     const searchParams = useSearchParams();
 *     const email = searchParams.get('email') ?? '';
 *     const org = searchParams.get('org') ?? undefined;
 *
 *     const [code, setCode] = useState('');
 *     const [error, setError] = useState<string | null>(null);
 *     const verify = useVerify({
 *       onError: (err) => setError(toApiError(err).problem.detail ?? 'Code invalide'),
 *     });
 *
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         setError(null);
 *         verify.mutate({ email, code, orgSlug: org });
 *       }}>
 *         <p>Code envoyé à {email}</p>
 *         <input
 *           value={code}
 *           onChange={(e) => setCode(e.target.value)}
 *           inputMode="numeric"
 *           maxLength={6}
 *           placeholder="123456"
 *         />
 *         {error && <p className="text-red-500">{error}</p>}
 *         <button disabled={verify.isPending}>
 *           {verify.isPending ? 'Vérification…' : 'Vérifier'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 *
 * @example Vérification par téléphone (org-scoped)
 *   ```tsx
 *   verify.mutate({
 *     phoneE164: '+237655000000',
 *     code: '482913',
 *     orgSlug: 'acme-cm',
 *   });
 *   // → POST /v1/auth/verify
 *   // → redirect: /login?phone=%2B237655000000&org=acme-cm
 *   ```
 *
 * @example Feedback contextuel sur succès
 *   ```tsx
 *   const verify = useVerify({
 *     onSuccess: (data) => {
 *       if (data.alreadyActive) {
 *         toast.info('Ce compte était déjà vérifié. Connectez-vous.');
 *       } else {
 *         toast.success('Compte activé ! Connectez-vous.');
 *       }
 *     },
 *   });
 *   ```
 */
export function useVerify(options: UseVerifyOptions = {}) {
  const router = useRouter();

  return useMutation<VerifyResponse, Error, VerifyVariables>({
    // ══════════════════════════════════════════════════════════════════════
    // MUTATION FN — appel direct backend via la façade API
    // ══════════════════════════════════════════════════════════════════════

    mutationFn: async ({ orgSlug: _orgSlug, ...body }) => {
      // ⚠️ **`_orgSlug` destructuring** — on isole `orgSlug` pour ne PAS
      //    le transmettre au backend (il n'est PAS dans le schéma
      //    `VerifySchema` — Zod `.strict()` → 400 si champ
      //    inconnu). Le underscore préfixe indique volontairement
      //    "extrait mais pas utilisé dans cette fonction" (règle
      //    ESLint `no-unused-vars` avec `argsIgnorePattern: '^_'`).
      //
      // ⚠️ **`authApi.Verify` au lieu de `http.post` direct** —
      //    centralise le path dans `api.ts`. Un renommage de route
      //    ne touche QUE `routes.ts` + `api.ts`.
      return authApi.Verify(body);
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON SUCCESS — redirect `/login?email=...&org=...` (PAS `/`)
    // ══════════════════════════════════════════════════════════════════════

    onSuccess: (data, variables) => {
      options.onSuccess?.(data);

      // ── 1. Construire les query params pour `/login` ────────────────
      //
      // ⚠️ **`URLSearchParams`** — encode automatiquement `@`, `.`,
      //    `+` (téléphone), `=`... Un email `a+b@example.cm` casse
      //    une concaténation naïve. `URLSearchParams` est safe.
      //
      // ⚠️ **`data.channel` — source de vérité du canal vérifié** —
      //    le backend renvoie `channel: 'email' | 'phone'` (`VerifyResponse`).
      //    On l'utilise pour savoir QUEL contact pré-remplir sur
      //    `/login`. Une seule des 2 clés sera posée (XOR), cohérent
      //    avec le formulaire login qui accepte `email` XOR `phoneE164`.
      const params = new URLSearchParams();
      if (data.channel === 'email' && variables.email) {
        params.set('email', variables.email);
      } else if (data.channel === 'phone' && variables.phoneE164) {
        params.set('phone', variables.phoneE164);
      }

      // ⚠️ **`orgSlug` préservé** — si l'inscription était org-scoped,
      //    on garde le slug pour que la page login redirige vers
      //    `/login/<slug>` (login org-scoped) après soumission. Sans
      //    ça, l'utilisateur perdrait le contexte org entre register
      //    et login → mauvaise session (`organization_id = null`).
      if (variables.orgSlug) {
        params.set('org', variables.orgSlug);
      }

      // ── 2. Redirect vers `/login` (PAS `/`) ─────────────────────────
      //
      // ⚠️ **`/login` — destination unique** — le compte est ACTIVÉ
      //    mais l'utilisateur n'est PAS authentifié (aucun cookie
      //    posé par le backend). Rediriger vers `/` afficherait un
      //    dashboard vide/401 → l'utilisateur se croirait connecté.
      //
      // ⚠️ **Query params** — la page login lira `?email=` /
      //    `?phone=` / `?org=` via `useSearchParams()` pour pré-remplir
      //    et router vers `/login/<slug>` si org-scoped.
      //
      // ⚠️ **Fallback sans query** — si le backend a renvoyé un
      //    `channel` sans contact correspondant (bug — impossible
      //    par Zod `refine`), on navigue vers `/login` sans params
      //    (formulaire vide). Défense en profondeur.
      if (options.returnToPasswordReset) {
        params.set('verified', '1');
        params.set('resume', '1');
        const query = params.toString();
        router.replace(`/password/forgot?${query}`);
      } else {
        const qs = params.toString();
        router.push(qs ? `/login?${qs}` : '/login');
      }

      // ⚠️ **PAS de `router.refresh()`** — la page login est un
      //    NOUVEAU render RSC (pas un refresh d'une page existante).
      //    Aucun cache serveur à invalider (pas de session posée).
      //
      // ⚠️ **PAS de `queryClient.invalidateQueries()`** — rien de
      //    caché côté client (pas de `useQuery` sur le user avant
      //    d'être authentifié). Le cache est vide pour ce user.
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON ERROR — toast (pas de redirect, retry possible)
    // ══════════════════════════════════════════════════════════════════════

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect** — l'utilisateur reste sur
      //    `/verify` avec le formulaire pré-rempli. Une simple
      //    faute de frappe sur le code ne doit PAS forcer un retour
      //    à `/register`.
      //
      // ⚠️ **Cas notables** (tous relayés tel quel par le composant) :
      //    - 400 `auth.challenge_invalid` → « Code invalide » (retry
      //      possible tant que < 5 essais) ;
      //    - 400 `auth.challenge_expired` → « Code expiré, demandez-en
      //      un nouveau » (redirect `/register` géré par le composant
      //      via un bouton "Renvoyer un code") ;
      //    - 400 `auth.challenge_attempts_exceeded` → « Trop d'essais,
      //      demandez un nouveau code » (idem) ;
      //    - 400 `auth.challenge_wrong_purpose` → bug backend (mauvais
      //      purpose) — log + toast générique ;
      //    - 404 / 5xx → « Service indisponible, réessayez ».
      //
      //    Le composant peut narrow sur `err.problem.code` pour
      //    afficher un bouton "Renvoyer un code" conditionnel.
      options.onError?.(err);
      console.warn('[use-verify] erreur:', getErrorMessage(err));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// VERIFY LINK — validation publique depuis le mail signup
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de vérification par lien — consomme `?token=…` cliqué depuis
 * le mail `verify-code`.
 *
 * **Différence avec `useVerify` (code)** :
 *   - `useVerify` — le user TAPE un code 6 chiffres sur `/verify`,
 *     POST `/v1/auth/verify` avec `{ email|phoneE164, code }`.
 *   - `useVerifyLink` (ce hook) — le user CLIQUE un lien du
 *     mail, POST `/v1/auth/verify/link` avec `{ token }`. **Aucune
 *     saisie.**
 *
 * **Comportement identique à `useVerify`** :
 *   - **PAS de session créée**, **PAS de cookie posé** — le compte
 *     est activé (`pending_verification` → `active`), l'utilisateur
 *     DOIT se reconnecter (`/login`).
 *   - **Redirect automatique** géré par le hook
 *     (`router.push('/login?verified=1')`). Le flow appelant NE DOIT
 *     PAS rediriger — il affiche juste l'état pending/error pendant
 *     la mutation.
 *   - **Aucun state client propagé** — pas de `setSession`, pas de
 *     `setQueryData`, pas d'invalidation TanStack Query.
 *
 * ⚠️ **Redirect `?verified=1`** — flag lu par la page `/login`
 *    pour afficher un toast « Votre compte a été activé.
 *    Connectez-vous. ».
 *
 * ⚠️ **`retry: 0` explicite** — le token est à usage unique
 *    (consommé au premier essai réussi). Un retry échouerait avec
 *    `auth.challenge_invalid`.
 *
 * ⚠️ **Anti-énumération backend** — token invalide, expiré, déjà
 *    consommé, purpose incorrect → tous `400 auth.challenge_invalid`
 *    (message uniforme, pas de narrowing possible côté front).
 *
 * ⚠️ **Pas de `router.refresh()`** — la page `/login` est un
 *    NOUVEAU render RSC. Aucun cache serveur à invalider (pas de
 *    session posée).
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<VerifyLinkResponse, Error, AuthVerificationLinkRequest>`.
 *
 * @example
 *   ```tsx
 *   // Dans un flow — le hook gère le redirect, le flow ne fait que
 *   // l'affichage.
 *   function VerifyContactLinkFlow() {
 *     const searchParams = useSearchParams();
 *     const token = searchParams.get('token') ?? '';
 *     const hasSubmittedRef = useRef(false);
 *     const [error, setError] = useState<FormAlertValue>(null);
 *
 *     const verify = useVerifyLink({
 *       onError: (err) => setError(toApiError(err)),
 *     });
 *
 *     useEffect(() => {
 *       if (!token || hasSubmittedRef.current) return;
 *       hasSubmittedRef.current = true;
 *       verify.mutate({ token });
 *     }, [token]);
 *
 *     if (error) return <FormAlert alert={error} />;
 *     return <Loading />;
 *   }
 *   ```
 */
export function useVerifyLink(options: UseVerifyLinkOptions = {}) {
  const router = useRouter();

  return useMutation<VerifyLinkResponse, Error, AuthVerificationLinkRequest>({
    mutationFn: (body) => authApi.VerifyLink(body),

    // ⚠️ `retry: 0` — le token est single-use, un retry échouerait.
    retry: 0,

    onSuccess: (data) => {
      options.onSuccess?.(data);

      // ── Redirect vers la suite du parcours ─────────────────────────
      //
      // ⚠️ **Responsabilité du hook** — le flow appelant ne redirige
      //    PAS (contrairement à l'ancien pattern où les 2 faisaient
      //    `router.push`, causant une navigation en double).
      //
      // ⚠️ **`?verified=1`** — flag lu par la page `/login` pour
      //    afficher un toast « Compte vérifié. Connectez-vous. ».
      //
      // ⚠️ **`router.replace`** (pas `push`) — l'utilisateur ne doit
      //    PAS pouvoir revenir en arrière sur `/verify?token=…` (le
      //    token est consommé, `back()` échouerait en boucle avec
      //    `challenge_invalid`).
      if (data.passwordSetup) {
        clearChallengeSession('password-reset-code');
        storeChallengeSession({
          kind: 'password-reset-token',
          resetToken: data.passwordSetup.resetToken,
          contact: { kind: 'email', value: data.passwordSetup.email },
          expiresAt: data.passwordSetup.expiresAt,
        });
        const params = new URLSearchParams({ from: 'link' });
        if (options.organizationSlug) params.set('org', options.organizationSlug);
        router.replace(`/password/new?${params.toString()}`);
        return;
      }

      if (options.returnToPasswordReset && options.contact) {
        const params = new URLSearchParams({ verified: '1', resume: '1' });
        if (options.contact.email) params.set('email', options.contact.email);
        if (options.contact.phoneE164) {
          params.set('phone', options.contact.phoneE164);
        }
        if (options.organizationSlug) params.set('org', options.organizationSlug);
        router.replace(`/password/forgot?${params.toString()}`);
      } else {
        const params = new URLSearchParams({ verified: '1' });
        if (options.organizationSlug) params.set('org', options.organizationSlug);
        router.replace(`/login?${params.toString()}`);
      }
    },

    onError: (raw) => {
      const err = toApiError(raw);
      options.onError?.(err);
      console.warn('[use-verify-link] erreur:', getErrorMessage(err));
    },
  });
}

// ════════════════════════════════════════════════════════════════════════════
// RESEND — renvoie un nouveau code `signup` (rate-limited)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de renvoi de code OTP `signup` — redemande un nouveau code
 * après inscription, sans refaire tout le flow `/register`.
 *
 * **Différence avec `useVerify`** :
 *   - `useVerify` → valide un CODE, active le compte, redirect `/login`.
 *   - `useVerifyResend` → redemande un CODE, reste sur la page,
 *     met à jour le cooldown UI.
 *
 * Le backend implémente `POST /v1/auth/verify/resend`; le bouton
 * Renvoyer reçoit ses deux nouvelles échéances.
 *
 * ⚠️ **Aucun challenge actif** — l'endpoint retourne
 *    `auth.no_active_challenge`. Le composant doit afficher cette
 *    erreur et laisser l'utilisateur relancer la demande depuis le
 *    parcours approprié.
 *
 * ⚠️ **Cooldown 60 s** — le backend applique un cooldown entre 2
 *    renvois. Le hook NE gère PAS le timer (c'est le rôle du form via
 *    `useCountdown({ targetIso: resendAvailableAt })`). Le hook met
 *    juste à jour `resendAvailableAt` côté caller.
 *
 * Le champ `next=password-reset` optionnel préserve l'intention de
 * réinitialisation dans le lien renvoyé par email/SMS.
 *
 * ⚠️ **Aucun state client à propager** — pas de `setSession`, pas de
 *    `setQueryData`, pas d'invalidation cache. L'utilisateur n'est
 *    PAS authentifié à ce stade.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<VerifyResendResponse, Error, VerifyResendVariables>`.
 *
 * @example
 *   ```tsx
 *   'use client';
 *   function VerifyForm() {
 *     const [error, setError] = useState<string | null>(null);
 *     const [challenge, setChallenge] = useState(() =>
 *       readChallengeSession('verify')
 *     );
 *
 *     const resend = useVerifyResend({
 *       onSuccess: (data) => {
 *         if (challenge) {
 *           const next = {
 *             ...challenge,
 *             expiresAt: data.challengeExpiresAt,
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
 *         onClick={() => resend.mutate({ email: challenge.contacts.email })}
 *         disabled={resend.isPending}
 *       >
 *         {resend.isPending ? 'Envoi…' : 'Renvoyer le code'}
 *       </button>
 *     );
 *   }
 *   ```
 */
export function useVerifyResend(options: UseVerifyResendOptions = {}) {
  return useMutation<VerifyResendResponse, Error, VerifyResendVariables>({
    // ⚠️ **`authApi.VerifyResend` au lieu de `http.post` direct**
    //    — centralise le path dans `api.ts`.
    mutationFn: (body) => authApi.VerifyResend(body),

    onSuccess: (data) => {
      // ⚠️ **Pas de redirect** — l'utilisateur reste sur
      //    `/verify` avec le form pré-rempli. Le nouveau code
      //    arrive par email/SMS.
      options.onSuccess?.(data);
    },

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect** — l'utilisateur reste sur la page de
      //    vérification. Cas notables (relayés au composant) :
      //      - 400 `auth.resend_too_early` → « Patientez avant de
      //        renvoyer » (le cooldown backend n'est pas encore
      //        écoulé — normalement impossible côté UI puisque le
      //        bouton est disabled jusqu'à `resendAvailableAt`) ;
      //      - 404 `auth.no_active_challenge` → « Aucun challenge
      //        actif, recommencez l'inscription » (le form propose
      //        déjà un lien vers `/register`) ;
      //      - 5xx → « Service indisponible ».
      options.onError?.(err);
      console.warn('[use-verify/resend] erreur:', getErrorMessage(err));
    },
  });
}
