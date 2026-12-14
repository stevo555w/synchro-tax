/**
 * Rôle : Hook `useMutation` pour **login générique** ET **login
 * org-scoped** — orchestre l'appel BFF, le state client, le MFA
 *    handoff et le `pending_verification` handoff. Gère 5 branches de
 * sortie distinctes.
 *
 * **5 branches** :
 *
 *   1. **Succès — pas de MFA, pas de pending (200)** :
 *        a. Cookie `guc_session` posé par le BFF (`Set-Cookie`
 *           dans la réponse HTTP — invisible au JS).
 *        b. `setQueryData(authKeys.me(), data.user)` — cache profil
 *           chaud (aucun refetch).
 *        c. Navigation vers `/dashboard`; le layout authentifié charge la
 *           session et le route gate choisit ensuite l'espace plateforme,
 *           fiscal ou organisationnel approprié.
 *        d. La timeline de succès reste visible 1,2 s avant cette navigation.
 *
 *   2. **Compte sans accès au portail org-scoped** (`needsOnboarding`) :
 *        - le login a posé la session contextualisée par l'organisation ;
 *        - `onNeedsOnboarding` reçoit la réponse et le caller présente
 *          une confirmation ;
 *        - seule la confirmation déclenche le rattachement client ;
 *        - sans callback, le comportement historique redirige vers l'accueil.
 *
 *   3. **MFA requise (401 `auth.mfa_required`)** :
 *        - le backend a émis un `challengeToken` (HMAC signé, TTL
 *          5 min) SANS poser de cookie (pas de session créée) ;
 *        - PAS de `setSession` (pas encore authentifié) ;
 *        - redirect vers `/mfa?token=<challengeToken>` ;
 *        - le hook `use-mfa-challenge` prend le relais pour
 *          l'étape 2 (validation TOTP/recovery).
 *
 *   4. **Pending verification (403 `auth.pending_verification`)** :
 *        - le compte existe, le mot de passe est correct, MAIS
 *          l'email/téléphone n'est pas encore vérifié (utilisateur
 *          n'a pas validé le code reçu à `register`) ;
 *        - PAS de `setSession` (compte pas encore activé) ;
 *        - le backend a soit réutilisé le challenge `signup` actif
 *          (code envoyé à register), soit créé + envoyé un nouveau
 *          code ;
 *        - redirect vers
 *          `/verify?email=...&phone=...&org=...&resend_at=...&from=login` ;
 *        - la page `verify` pré-remplit le formulaire, le
 *          countdown « Renvoyer » est initialisé depuis
 *          `resend_at`, et le flag `from=login` adapte le message
 *          (« Activez votre compte avant de vous connecter »).
 *
 *   5. **Erreur backend (401 invalid_credentials, 403 locked/
 *      disabled, 400…)** :
 *        - `options.onError?.(err)` — le composant appelant
 *          affiche un toast ;
 *        - pas de redirect (l'utilisateur reste sur le formulaire
 *          avec son email préservé, son mot de passe effacé).
 *
 * ⚠️ **Navigation sans hydratation client bloquante** — le profil est
 *    déjà dans la réponse login. Le layout authentifié charge la session
 *    faisant autorité, et le dashboard initialise sa query depuis cette
 *    session. `router.push()` déclenche ce rendu serveur ; un
 *    `router.refresh()` juste après redemanderait les mêmes données.
 *
 * ⚠️ **Agrégation `permissions` = UNION sur toutes les orgs** —
 *    identique à `_loadSession` côté serveur (`session.ts`). Dédup
 *    par `organizationId` (un user peut avoir 2 entrées staff +
 *    customer pour la même org → 1 seul appel permissions).
 *
 * ⚠️ **`Session.permissions` n'est PAS un gate org-scoped** —
 *    c'est l'UNION de toutes les orgs. Pour gater DANS une org
 *    (`/o/:orgId/…`), utiliser `getOrgPermissions(orgId)` côté
 *    serveur (cached, org-scoped). Côté client, la prop `session`
 *    du `AuthProvider` transporte l'union (utile pour les menus
 *    globaux et le routing post-login, PAS pour les boutons
 *    org-scoped).
 *
 * ⚠️ **Pas de seconde vérification avant navigation** — le BFF de login
 *    confirme déjà le succès et pose le cookie httpOnly. Interroger
 *    `/api/auth/session/home` avant d'entrer dans l'application relance des
 *    lectures de profil et de permissions, retarde la navigation et peut
 *    afficher une fausse erreur après une connexion réussie.
 *
 * ⚠️ **Pas de stockage du mot de passe en mémoire** — une fois le
 *    401 MFA ou 403 pending reçu, le mot de passe n'est PLUS
 *    nécessaire : le `challengeToken` (MFA) ou le contact vérifié
 *    (pending) prouvent que l'étape 1 a réussi. Le hook ne
 *    conserve RIEN du body de la mutation en dehors du passage à
 *    `authApi`.
 *
 * ⚠️ **`onError` reçoit `variables`** — TanStack Query v5 passe
 *    `(error, variables, context)` à `onError`. On utilise
 *    `variables.orgSlug` pour préserver le contexte org dans le
 *    redirect `/verify` (sans avoir à parser la réponse
 *    d'erreur côté serveur).
 *
 * ⚠️ **Lecture `problem.email` / `problem.phoneE164`** —
 *    `ProblemDetail` (type frontend) ne connaît PAS ces champs — ils
 *    sont propres au backend `auth.pending_verification`. On les lit
 *    via cast runtime avec `typeof === 'string'` (safe). Aucune
 *    dépendance sur un type de contrat qui pourrait dériver si le
 *    backend enrichit la réponse.
 *
 * ⚠️ **`setQueryData` vs `invalidateQueries`** — la réponse `login`
 *    contient DÉJÀ `data.user`. `setQueryData` peuple le cache profil
 *    sans réseau. Les organisations et permissions de session
 *    restent chargées par le layout serveur.
 *
 * ⚠️ **`needsOnboarding` — narrow runtime** — champ présent
 *    UNIQUEMENT sur `LoginWithOrganizationResponse`. Sur
 *    `LoginResponse` (générique), il est `undefined`. Guard `in`
 *    narrow correctement les 2 types sans `?.` ni cast. Avec
 *    `onNeedsOnboarding`, l'appelant confirme le rattachement explicite
 *    avant d'appeler `authApi.joinOrganization()`.
 *
 * ⚠️ **Pas de catch sur `NEXT_REDIRECT`** — hook client-side
 *    (`'use client'`), `useRouter().push()`, pas `redirect()`. Le
 *    `push()` suffit pour démarrer le rendu serveur de destination ;
 *    ne pas lui ajouter un `refresh()` redondant.
 *
 * ⚠️ **`orgSlug` optionnel — 3 impacts** :
 *      1. Le path BFF : `/api/auth/login` vs `/api/auth/login/{slug}`.
 *      2. Le shape du body de réponse : `LoginResponse` vs
 *         `LoginWithOrganizationResponse` (superset).
 *      3. Le redirect `/verify?org=<slug>` en cas de
 *         pending_verification (préserve le contexte org).
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`, `useQueryClient`)
 *   - `next/navigation` (`useRouter`)
 *   - `@workspace/contracts` (`LoginRequest`, `LoginResponse`,
 *     `LoginWithOrganizationResponse`)
 *   - `@/features/auth/api/api` (`authApi.login`, `authApi.loginByOrg`)
 *   - `@/features/auth/mfa-factors/api` (`mfaFactorsApi.list`)
 *   - `@/lib/api/errors` (`ErrorCode`, `getErrorCode`,
 *     `getErrorMessage`, `isApiError`, `toApiError`)
 *   - `@/lib/state/query-keys` (`authKeys.me`, `meKeys.organizations`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/login/page.tsx` (login générique)
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx` (login org-scoped)
 *   - `features/auth/flows/login-flow.tsx` (orchestrateur UI)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions, verification_challenges)
 *   - `0024_organization_marketplace` (needsOnboarding,
 *     `/v1/me/organizations`, `/v1/me/permissions`)
 */

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/i18n/navigation';

import type {
  LoginRequest,
  LoginResponse,
  LoginWithOrganizationResponse,
} from '@workspace/contracts';

import { authApi } from '@/features/auth/api/api';
import { mfaFactorsApi } from '@/features/auth/mfa-factors/api';
import { waitForAuthSuccessRedirect } from '@/lib/auth/auth-success-transition';
import { ErrorCode, getErrorCode, getErrorMessage, isApiError, toApiError } from '@/lib/api/errors';
import { clearPendingLoginMethod, rememberLastLoginMethod } from '@/lib/auth/last-login-method';
import { authKeys, meKeys } from '@/lib/state/query-keys';
import { dashboardPaths } from '@/lib/constants/routes';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variables de la mutation — body login (`LoginRequest`) + `orgSlug`
 * optionnel.
 *
 * ⚠️ **`orgSlug` influe sur 3 choses** (voir JSDoc d'en-tête) :
 *      1. Le path BFF (`/api/auth/login` vs `/api/auth/login/{slug}`).
 *      2. Le shape du body de réponse (`LoginResponse` vs
 *         `LoginWithOrganizationResponse` — superset).
 *      3. Le redirect `/verify?org=<slug>` en cas de
 *         `pending_verification`.
 *
 * ⚠️ **`orgSlug` n'est PAS une credential** — c'est juste un
 *    contexte de routage. Le backend vérifie l'appartenance à l'org
 *    (ou retourne `needsOnboarding: true` si l'utilisateur n'y a
 *    pas accès).
 */
export interface LoginVariables extends LoginRequest {
  /**
   * Slug d'organisation — active le login **org-scoped**.
   *
   * ⚠️ **Fourni** → POST `/api/auth/login/{slug}`, retourne
   *    `LoginWithOrganizationResponse` (superset avec
   *    `organization`, `isStaff`, `isCustomer`, `needsOnboarding`).
   *
   * ⚠️ **Absent** → POST `/api/auth/login`, retourne `LoginResponse`
   *    (générique).
   *
   * ⚠️ **Slug invalide** → 404 `marketplace.organization_not_found`
   *    (remonté via `options.onError`, pas de redirect pending).
   *
   * ⚠️ **Préservé en cas de pending** — voir
   *    `onError`/`AUTH_PENDING_VERIFICATION` : le slug est
   *    réinjecté dans le redirect `/verify?org=<slug>` pour
   *    que la page `verify` sache rediriger vers
   *    `/login/<slug>` après activation (contexte org maintenu
   *    jusqu'au login).
   */
  orgSlug?: string;
}

/**
 * Callbacks optionnels passés par le composant appelant.
 *
 * ⚠️ **Tous optionnels** — le hook fonctionne sans callbacks (les
 *    redirects internes MFA/pending/succès couvrent le flow standard).
 *    Les callbacks servent pour des side-effects custom (analytics,
 *    toast contextuel, fermeture d'un Sheet parent).
 */
export interface UseLoginOptions {
  /**
   * Autorise l'offre d'enrôlement TOTP après une connexion réussie
   * depuis la vérification d'inscription. Le hook vérifie d'abord le
   * statut des facteurs côté backend; une MFA déjà active n'est jamais
   * remplacée par cette offre.
   */
  offerMfaEnrollmentAfterLogin?: boolean;

  /**
   * Appelé sur succès, **AVANT** la redirection (`router.push`).
   *
   * ⚠️ **Narrow au call site** — `data` est l'union
   *    `LoginResponse | LoginWithOrganizationResponse`. Le caller
   *    fait `'needsOnboarding' in data` pour narrow vers le type
   *    org-scoped (qui contient `organization`, `isStaff`,
   *    `isCustomer`, `needsOnboarding`).
   *
   * @example Afficher le nom de l'org dans un toast
   *   ```tsx
   *   onSuccess: (data) => {
   *     if ('needsOnboarding' in data && data.needsOnboarding) {
   *       toast.info(`Bienvenue ! Rejoignez ${data.organization.displayName}`);
   *     }
   *   }
   *   ```
   */
  onSuccess?: (data: LoginResponse | LoginWithOrganizationResponse) => void;

  /**
   * Appelé lorsque la session et la destination sont confirmées, juste
   * avant le court délai visuel précédant la navigation.
   */
  onRedirectDelayStarted?: () => void;

  /**
   * Appelé lorsque le login org-scoped réussit mais que le compte n'est
   * ni collaborateur ni client. Si fourni, le hook laisse le portail
   * afficher sa confirmation avant d'appeler `joinOrganization`.
   */
  onNeedsOnboarding?: (data: LoginWithOrganizationResponse) => void;

  /**
   * Appelé sur erreur, **AVANT** que le hook ne gère MFA / pending /
   * toast fallback.
   *
   * ⚠️ **Reçoit `ApiError`** — la forme normalisée produite par
   *    `toApiError`. Le caller peut faire `getErrorCode(err)` pour
   *    brancher sur `ErrorCode.AUTH_MFA_REQUIRED` /
   *    `ErrorCode.AUTH_PENDING_VERIFICATION` / autre.
   *
   * ⚠️ **Appelé pour MFA et pending AUSSI** — même si le hook
   *    redirige automatiquement dans ces deux cas, `onError` est
   *    invoqué en premier. Le caller peut donc logger l'événement
   *    (analytics) sans avoir à dupliquer la logique de redirect.
   *
   * ⚠️ **Ordre** — `onError` → puis redirect MFA/pending OU pas de
   *    redirect (autres erreurs). Le caller ne peut PAS annuler le
   *    redirect (il est déclenché après le retour de `onError`).
   */
  onError?: (error: unknown) => void;
}

/**
 * Union du body de succès.
 *
 * ⚠️ **Narrow runtime par `'needsOnboarding' in data`** — champ
 *    présent UNIQUEMENT sur `LoginWithOrganizationResponse`.
 */
type LoginSuccessResponse = LoginResponse | LoginWithOrganizationResponse;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Extrait les champs `pending_verification` d'un `problem` inconnu.
 *
 * ⚠️ **Safe par construction** — pas de dépendance sur un type de
 *    contrat qui pourrait dériver. Chaque champ est vérifié via
 *    `typeof === 'string'` avant usage. Un champ manquant ou mal
 *    typé est simplement `null` (pas de crash).
 *
 * ⚠️ **Retourne `null` si AUCUN canal** — si le problem details ne
 *    contient ni `email` ni `phoneE164` (incohérence backend, bug à
 *    investiguer), on retourne `null` et le hook fallback sur
 *    `options.onError` (le message brut backend est affiché au lieu
 *    d'un redirect cassé vers `/verify` sans params).
 *
 * ⚠️ **`resendAvailableAt` — ISO 8601 ou `null`** — le format attendu
 *    par `<VerifyForm>` est ISO 8601 (UTC). Si le backend
 *    retourne un format différent (bug), on l'ignore (null) et le
 *    formulaire initialise son countdown depuis `Date.now()` (plus
 *    permissif).
 *
 * @internal
 *
 * @param problem - Le `problem` brut de l'`ApiError` (peut être
 *        `unknown`, `null`, `undefined`, ou n'importe quel objet).
 *
 * @returns `{ email, phoneE164, resendAvailableAt }` ou `null` si
 *          pas de canal utilisable.
 */
function readPendingFields(problem: unknown): {
  /**
   * Email du compte pending — `null` si l'utilisateur s'est inscrit
   * uniquement par téléphone (ou si le backend ne l'a pas transmis).
   */
  email: string | null;
  /**
   * Téléphone E.164 du compte pending — `null` si l'utilisateur s'est
   * inscrit uniquement par email.
   */
  phoneE164: string | null;
  /**
   * Timestamp ISO 8601 à partir duquel un nouveau code peut être
   * demandé. `null` si le backend n'a pas fourni la valeur (le
   * formulaire initialisera son countdown depuis maintenant).
   */
  resendAvailableAt: string | null;
  /** UUID opaque associé au challenge signup actif. */
  linkWatchId: string | null;
  /** `true` si la livraison du code est encore en attente. */
  deliveryQueued: boolean;
  /** `true` si la livraison du code a échoué après les tentatives prévues. */
  deliveryFailed: boolean;
} | null {
  if (!problem || typeof problem !== 'object') return null;

  const p = problem as {
    email?: unknown;
    phoneE164?: unknown;
    resendAvailableAt?: unknown;
    linkWatchId?: unknown;
    deliveryQueued?: unknown;
    deliveryFailed?: unknown;
  };

  const email = typeof p.email === 'string' ? p.email : null;
  const phoneE164 = typeof p.phoneE164 === 'string' ? p.phoneE164 : null;
  const resendAvailableAt = typeof p.resendAvailableAt === 'string' ? p.resendAvailableAt : null;
  const linkWatchId = typeof p.linkWatchId === 'string' ? p.linkWatchId : null;
  const deliveryQueued = p.deliveryQueued === true;
  const deliveryFailed = p.deliveryFailed === true;

  // Aucun canal → incohérence backend, fallback sur onError.
  if (!email && !phoneE164) return null;

  return {
    email,
    phoneE164,
    resendAvailableAt,
    linkWatchId,
    deliveryQueued,
    deliveryFailed,
  };
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de login — orchestre le flow BFF, le cache profil et les handoffs
 * MFA/vérification. Le layout authentifié charge les données de session.
 *
 * ⚠️ **`useMutation<LoginSuccessResponse, Error, LoginVariables>`** —
 *    la mutation expose `mutate`, `mutateAsync`, `isPending`, `error`,
 *    `data`, `reset`. Le caller (form) utilise typiquement `mutate`
 *    sur `onSubmit` et `isPending` sur le bouton submit.
 *
 * ⚠️ **Aucun état interne** — pas de `useState`, pas de
 *    `useEffect`. Les valeurs du formulaire et les erreurs inline
 *    vivent dans le flow appelant (`login-flow.tsx`).
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel, défaut
 *        `{}`. Les callbacks sont invoqués AVANT les redirects
 *        internes (MFA / pending / succès).
 *
 * @returns L'instance `useMutation` de TanStack Query.
 *
 * @example Login générique
 *   ```tsx
 *   'use client';
 *   function LoginForm() {
 *     const login = useLogin();
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         login.mutate({ email, password });
 *       }}>
 *         <input value={email} onChange={(e) => setEmail(e.target.value)} />
 *         <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
 *         <button disabled={login.isPending}>
 *           {login.isPending ? 'Connexion…' : 'Se connecter'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 *
 * @example Login org-scoped
 *   ```tsx
 *   login.mutate({ email, password, orgSlug: 'acme-cm' });
 *   // → POST /api/auth/login/acme-cm
 *   // → 200 → redirect /dashboard
 *   // → 401 mfa_required → redirect /mfa?token=...
 *   // → 403 pending_verification → redirect /verify?email=...&org=acme-cm&from=login
 *   ```
 *
 * @example Feedback contextuel sur succès org-scoped
 *   ```tsx
 *   const login = useLogin({
 *     onSuccess: (data) => {
 *       if ('needsOnboarding' in data && data.needsOnboarding) {
 *         toast.info(`Bienvenue ! Rejoignez ${data.organization.displayName}`);
 *       }
 *     },
 *   });
 *   ```
 *
 * @example Logger toutes les erreurs (analytics)
 *   ```tsx
 *   const login = useLogin({
 *     onError: (err) => {
 *       const apiErr = toApiError(err);
 *       analytics.track('login_error', {
 *         code: getErrorCode(apiErr),
 *         status: apiErr.status,
 *       });
 *     },
 *   });
 *   ```
 */
export function useLogin(options: UseLoginOptions = {}) {
  // ── Routeur Next.js (client-side) ──────────────────────────────────
  //
  // `push()` déclenche le rendu RSC de destination, qui lit le cookie
  // posé par le BFF et hydrate le provider avec la session serveur.
  const router = useRouter();

  // ── QueryClient TanStack (accès au cache) ──────────────────────────
  //
  // `setQueryData` place le profil déjà retourné par le login sans
  // requête réseau ; les lecteurs du cache le reçoivent immédiatement.
  const queryClient = useQueryClient();

  return useMutation<LoginSuccessResponse, Error, LoginVariables>({
    // ══════════════════════════════════════════════════════════════════════
    // MUTATION FN — appel BFF via la façade API
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Appelle le BFF avec le body approprié selon `orgSlug`.
     *
     * ⚠️ **`authApi` au lieu de `http.post` direct** — centralise les
     *    chemins. Un renommage de route ne touche QUE `routes.ts` +
     *    `api.ts`.
     *
     * ⚠️ **Shapes différents** :
     *      - `authApi.login(body)` → `LoginResponse` ;
     *      - `authApi.loginByOrg(orgSlug, body)` → `LoginWithOrganizationResponse`.
     *    Le hook expose l'union `LoginSuccessResponse` ; le caller
     *    narrow au call site.
     *
     * ⚠️ **Spread `{ orgSlug, ...body }`** — `orgSlug` est extrait
     *    AVANT le spread pour ne PAS être envoyé au backend (le slug
     *    est porté par l'URL, pas le body). Le body contient
     *    strictement `{ email?, phoneE164?, password }`.
     *
     * ⚠️ **Erreurs propagées telles quelles** — `authApi` throw des
     *    `ApiError` (problème RFC 9457). TanStack les stocke dans
     *    `mutation.error` et les passe à `onError`. Pas de try/catch
     *    ici (le catch se fait dans `onError`).
     */
    mutationFn: async ({ orgSlug, ...body }) => {
      return orgSlug ? authApi.loginByOrg(orgSlug, body) : authApi.login(body);
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON SUCCESS — cache profile + navigate
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Le profil vient de la réponse login. La navigation RSC charge la
     * session complète côté serveur. La lecture MFA n'est attendue que
     * pour l'offre facultative déclenchée après la vérification du compte.
     */
    onSuccess: async (data, variables) => {
      clearPendingLoginMethod();
      rememberLastLoginMethod(variables.email ? 'email' : 'phone');
      options.onSuccess?.(data);

      // La réponse login contient déjà le profil public de l'utilisateur.
      queryClient.setQueryData(authKeys.me(), data.user);
      // Évite de conserver les organisations du compte précédent.
      queryClient.removeQueries({ queryKey: meKeys.organizations() });

      if ('needsOnboarding' in data && data.needsOnboarding && options.onNeedsOnboarding) {
        options.onNeedsOnboarding(data);
        return;
      }

      // L'offre MFA est optionnelle; le dashboard authentifié est une entrée
      // commune dont le route gate résout ensuite la destination précise.
      const mfaEnrollmentPromise = options.offerMfaEnrollmentAfterLogin
        ? mfaFactorsApi
            .list()
            .then(
              (factors) =>
                !factors.some(
                  (factor) =>
                    factor.kind === 'totp' &&
                    factor.confirmedAt !== null &&
                    factor.revokedAt === null,
                ),
            )
            .catch((err: unknown) => {
              console.warn('[use-login] MFA status unavailable; skipping enrollment offer', err);
              return false;
            })
        : Promise.resolve(false);

      const canOfferMfaEnrollment = await mfaEnrollmentPromise;
      const nextRoute = canOfferMfaEnrollment
        ? '/me/security/mfa?optional=1&returnTo=' + encodeURIComponent(dashboardPaths.home)
        : dashboardPaths.home;

      options.onRedirectDelayStarted?.();
      await waitForAuthSuccessRedirect();

      // La navigation RSC démarre le chargement de session du layout.
      router.push(nextRoute);
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON ERROR — MFA handoff, pending handoff, ou toast
    // ══════════════════════════════════════════════════════════════════════

    /**
     * Erreur — branchement sur le code applicatif.
     *
     * ⚠️ **TanStack Query v5** — signature `(error, variables,
     *    context)`. On utilise `variables.orgSlug` pour préserver le
     *    contexte org dans le redirect `/verify`.
     */
    onError: (raw, variables) => {
      // ⚠️ **`toApiError` normalise tout** — `ApiError`, `Error`
      //    natif, string, unknown. Garantit une forme
      //    `{ status, problem }` stable pour le branchement.
      const err = toApiError(raw);
      const code = getErrorCode(err);

      // ── Cas 1 — MFA requise (401 `auth.mfa_required`) ─────────────
      //
      // ⚠️ **PAS de `setSession`** — aucune session créée. Le
      //    `challengeToken` (HMAC signé) prouve que l'étape 1 a
      //    réussi (password OK), mais l'utilisateur n'est PAS
      //    authentifié tant que le 2ᵉ facteur n'est pas validé.
      if (code === ErrorCode.AUTH_MFA_REQUIRED) {
        const token = isApiError(err) ? err.problem.challengeToken : undefined;

        // Fail-safe : si le backend a oublié le token (bug), on
        // affiche une erreur générique au lieu de rediriger vers
        // une page MFA inutilisable (sans token = pas de challenge).
        if (!token) {
          clearPendingLoginMethod();
          options.onError?.(err);
          console.error('[use-login] 401 auth.mfa_required sans challengeToken', err);
          return;
        }

        // ⚠️ **Redirect `/mfa?token=...`** — token en query string
        //    (visible URL mais signé HMAC → non-forgeable, TTL
        //    5 min). Le hook `use-mfa-challenge` consomme ce token
        //    à l'étape 2.
        //
        // ⚠️ **Ordre** — `options.onError` AVANT le push, pour que
        //    le caller puisse logger/tracker avant navigation.
        options.onError?.(err);
        const params = new URLSearchParams({ token });
        if (variables.orgSlug) params.set('org', variables.orgSlug);
        router.push(`/mfa?${params.toString()}`);
        return;
      }

      // ── Cas 1bis — Pending verification (403) ─────────────────────
      //
      // ⚠️ **Redirection vers `/verify`** — la page
      //    affichera le formulaire avec les canaux pré-remplis
      //    (`email` / `phone`), le countdown « Renvoyer dans Xs »
      //    (depuis `resend_at`), et le flag `from=login` pour
      //    adapter le message (« Activez votre compte avant de vous
      //    connecter » au lieu de « Vérifiez votre compte »).
      if (code === ErrorCode.AUTH_PENDING_VERIFICATION) {
        clearPendingLoginMethod();
        // ⚠️ **`readPendingFields` retourne `null`** si le problem
        //    details manque `email` ET `phoneE164` — backend
        //    incohérent (bug à investiguer). Fallback sur le
        //    message d'erreur brut plutôt qu'un redirect cassé vers
        //    `/verify` sans params (formulaire vide).
        const fields = isApiError(err) ? readPendingFields(err.problem) : null;

        if (!fields) {
          options.onError?.(err);
          console.warn('[use-login] 403 auth.pending_verification sans canaux', err);
          return;
        }

        // ⚠️ **URLSearchParams** — encode automatiquement `@`, `.`,
        //    `+` (téléphone), etc. Un email `a+b@example.cm` casse
        //    une concaténation naïve.
        const params = new URLSearchParams();
        if (fields.email) params.set('email', fields.email);
        if (fields.phoneE164) params.set('phone', fields.phoneE164);
        if (variables.orgSlug) params.set('org', variables.orgSlug);
        if (fields.resendAvailableAt) {
          params.set('resend_at', fields.resendAvailableAt);
        }
        if (fields.linkWatchId) params.set('watch_id', fields.linkWatchId);
        if (fields.deliveryQueued) params.set('delivery', 'queued');
        if (fields.deliveryFailed) params.set('delivery', 'failed');
        params.set('from', 'login');

        options.onError?.(err);
        router.push(`/verify?${params.toString()}`);
        return;
      }

      // ── Cas 2 — autre erreur (401 invalid_credentials, 403 locked, 400…) ──
      //
      // ⚠️ **Pas de redirect** — l'utilisateur reste sur le
      //    formulaire avec son email préservé (mais pas son mot de
      //    passe, pour la sécurité). Le composant appelant affiche
      //    un toast via `options.onError`.
      //
      // ⚠️ **Cas notables** (relayés au composant via l'ApiError) :
      //    - 401 `auth.invalid_credentials` → « Identifiants invalides » ;
      //    - 403 `auth.user_locked` → « Compte verrouillé, réessayez dans X min » ;
      //    - 403 `auth.user_disabled` → « Compte désactivé, contactez le support » ;
      //    - 404 `marketplace.organization_not_found` (org-scoped) →
      //      « Cette organisation n'existe pas ou n'est plus publiée » ;
      //    - 400 `bff.invalid_json` (BFF) → erreur BFF interne ;
      //    - 500/502/503/504 → « Service indisponible ».
      clearPendingLoginMethod();
      options.onError?.(err);
      console.warn('[use-login] erreur:', getErrorMessage(err));
    },
  });
}
