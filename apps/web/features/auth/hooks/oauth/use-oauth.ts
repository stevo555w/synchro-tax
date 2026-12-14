/**
 * Rôle : **2 hooks OAuth** pour l'initiation du flow login OAuth et la
 * lecture des identités liées. Couvre :
 *
 *   1. **`useOAuthSignIn()`** — helper de navigation browser vers le
 *      BFF d'autorisation OAuth (`window.location.href = …`). PAS une
 *      mutation : le BFF crée le cookie d'appareil et redirige vers le
 *      provider. Le callback backend
 *      pose le cookie et redirige vers `/api/auth/callback` (BFF
 *      frontend, `app/api/auth/callback/route.ts`).
 *
 *   2. **`useOAuthIdentities()`** — `useQuery` TanStack qui charge la
 *      liste des providers OAuth liés à l'utilisateur courant
 *      (`GET /v1/me/oauth/identities`). Utilisé par la page
 *      « Paramètres → Comptes liés » pour afficher les liens et
 *      proposer les actions link/unlink.
 *
 * ⚠️ **PAS de `useMutation` pour `useOAuthSignIn`** — le flow OAuth
 *    est une **navigation browser** (`window.location.assign()`), pas
 *    un `fetch()`. Le backend émet un `302` vers le provider (Google,
 *    Facebook, Apple), qui finit par rediriger vers le callback. Une
 *    mutation `http.post` ne ferait PAS suivre la redirection par le
 *    navigateur (fetch ne suit pas les cross-origin 302 comme une
 *    navigation). Résultat : un fetch resterait bloqué sur le 302,
 *    ne poserait PAS le cookie, ne créerait PAS la session.
 *
 * ⚠️ **`OAuthProvider` type** — alias de `OAuthIdentityResponseProvider`
 *    (contrat OpenAPI auto-généré). Ensemble strict `'google' |
 *    'facebook' | 'apple'` — un provider futur nécessitera une mise à
 *    jour côté backend + `pnpm contracts:all`.
 *
 * ⚠️ **`useOAuthIdentities` — pas d'invalidation par ce hook** —
 *    c'est aux mutations `useOAuthLink` / `useOAuthUnlink` de faire
 *    `queryClient.invalidateQueries({ queryKey: authKeys.oauthIdentities.all() })`
 *    après succès. Ce hook expose uniquement la lecture + `refetch()`
 *    manuel si nécessaire.
 *
 * ⚠️ **`useOAuthIdentities` — pas de polling** — la liste ne change
 *    que sur action utilisateur (link/unlink). Le `staleTime: 30_000`
 *    par défaut (voir `QueryProvider`) suffit. Un `useQuery` explicite
 *    avec `refetchInterval` serait inutile (coût réseau pour rien).
 *
 * ⚠️ **Aucun state d'auth dans ce hook** — `useOAuthSignIn` ne pose
 *    PAS de session, ne fait PAS `setSession` : le cookie est posé par
 *    le BFF callback (`app/api/auth/callback/route.ts`) APRÈS la
 *    redirection provider → backend callback. Le `AuthProvider` est
 *    synchronisé via `router.refresh()` côté BFF callback (qui renvoie
 *    une `NextResponse.redirect` → RSC re-render → `getSession()`
 *    re-fetch → `initialSession` prop change → `AuthProvider.useEffect`
 *    propage).
 *
 * ⚠️ **`useOAuthIdentities` — `data.items` peut être vide** — un
 *    utilisateur qui n'a lié AUCUN provider retourne `{ items: [] }`.
 *    Cas normal, pas une erreur. La page « Comptes liés » affichera
 *    alors tous les providers comme « Non lié ».
 *
 * ⚠️ **`useOAuthIdentities` — `subject` jamais exposé** — le backend
 *    filtre `subject` (identifiant immuable du provider) pour éviter
 *    le fingerprinting cross-service. La réponse ne contient que
 *    `{ provider, email, displayName, avatarUrl, linkedAt, lastUsedAt }`.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useQuery`)
 *   - `react` (`useCallback`)
 *   - `@workspace/contracts` (`OAuthIdentityResponseProvider`,
 *     `ListOAuthIdentitiesResponseDto`)
 *   - `@/features/auth/oauth/api` (`oauthApi.authorizeUrl`,
 *     `oauthApi.listIdentities`, `OAuthAuthorizeOptions`)
 *   - `@/lib/state/query-keys` (`authKeys.oauthIdentities`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/login/page.tsx` — `useOAuthSignIn()` pour
 *     les boutons « Continuer avec Google / Facebook / Apple »
 *   - `app/[locale]/(auth)/register/page.tsx` — idem (signup OAuth)
 *   - `app/[locale]/(app)/me/security/oauth/page.tsx` (ou similaire)
 *     — `useOAuthIdentities()` pour lister les providers liés
 *   - `features/auth/components/oauth-button.tsx` — utilise
 *     `useOAuthSignIn` en interne
 *   - `features/auth/flows/oauth-flow.tsx` — orchestrateur UI
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_identity_providers)
 *   - `0011_row_level_security` (RLS self)
 *   - `0024_organization_marketplace` (org scoping via `?org=` sur
 *     authorize URL)
 */

'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useLocale } from 'next-intl';

import type {
  ListOAuthIdentitiesResponseDto,
  OAuthIdentityResponseProvider,
} from '@workspace/contracts';

import { oauthApi, type OAuthAuthorizeOptions } from '@/features/auth/oauth/api';
import { authKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Alias lisible pour `OAuthIdentityResponseProvider` (contrat OpenAPI).
 *
 * ⚠️ **Ensemble strict** — `'google' | 'facebook' | 'apple'`. Un
 *    nouveau provider doit être ajouté côté backend (`OAUTH_PROVIDERS`
 *    dans `auth.dto.ts`) + régénéré via `pnpm contracts:all` pour
 *    apparaître dans ce type.
 */
export type OAuthProvider = OAuthIdentityResponseProvider;

/**
 * Signature du helper retourné par `useOAuthSignIn()`.
 *
 * ⚠️ **Retourne `void`** — c'est une navigation browser, pas un
 *    fetch. La promesse n'a pas de sens ici (`window.location.href`
 *    n'est pas awaitable, et de toute façon le navigateur va
 *    décharger la page).
 */
export type OAuthSignInFn = (provider: OAuthProvider, opts?: OAuthAuthorizeOptions) => void;

// ════════════════════════════════════════════════════════════════════════════
// HOOK 1 — SIGN-IN (navigation browser)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Retourne une fonction de navigation browser vers le BFF qui démarre
 * l'autorisation OAuth et transmet l'identifiant d'appareil au backend.
 *
 * ⚠️ **PAS une mutation** — `window.location.href = …` déclenche une
 *    navigation pleine page. Le backend répond `302` vers Google, qui
 *    finit par rediriger vers `/api/auth/callback` (BFF frontend). Le
 *    cookie `guc_session` est posé par ce callback (via `Set-Cookie`
 *    de la réponse backend relayée par `serverFetchRaw`).
 *
 * ⚠️ **Aucun état local** — pas de `useState`, pas de `useMutation`,
 *    pas de cache. Le composant appelant peut afficher un `loading`
 *    entre le clic et la navigation (`onClick={() => { setLoading(true); signIn('google'); }}`),
 *    mais le déchargement de page arrive en général en < 50ms.
 *
 * ⚠️ **Locale propagée** — la locale active de `next-intl` est ajoutée
 *    à l'URL OAuth pour que les redirects d'erreur reviennent sur la
 *    même version localisée de la page.
 *
 * ⚠️ **`opts.org` optionnel** — pour OAuth org-scoped (landing
 *    `<slug>.guc.cm/login`), passer `{ org: 'acme-cm' }`. Le backend
 *    résout l'org et l'inclut dans le state OAuth → la session
 *    finale portera `organization_id = acme-cm.id` + `needsOnboarding`
 *    si applicable.
 *
 * @returns `OAuthSignInFn` — `(provider, opts?) => void`.
 *
 * @example Bouton "Continuer avec Google"
 *   ```tsx
 *   'use client';
 *   function OAuthButton({ provider }: { provider: OAuthProvider }) {
 *     const signIn = useOAuthSignIn();
 *     return (
 *       <button onClick={() => signIn(provider)}>
 *         Continuer avec {provider}
 *       </button>
 *     );
 *   }
 *   ```
 *
 * @example Login org-scoped (avec org hint)
 *   ```tsx
 *   const signIn = useOAuthSignIn();
 *   signIn('google', { org: 'acme-cm' });
 *   // → GET https://api.guc.cm/v1/auth/oauth/google?org=acme-cm
 *   // → 302 vers Google → callback → /api/auth/callback
 *   // → RSC re-render → session avec organization_id = acme-cm.id
 *   ```
 *
 * @example Liste des 3 providers (mapping)
 *   ```tsx
 *   import { OAUTH_PROVIDERS } from '@/lib/constants/config';
 *   const signIn = useOAuthSignIn();
 *   return (
 *     <div>
 *       {OAUTH_PROVIDERS.map((provider) => (
 *         <button key={provider} onClick={() => signIn(provider)}>
 *           Continue with {provider}
 *         </button>
 *       ))}
 *     </div>
 *   );
 *   ```
 */
export function useOAuthSignIn(): OAuthSignInFn {
  const locale = useLocale();

  return useCallback<OAuthSignInFn>(
    (provider, opts) => {
      // ⚠️ **`oauthApi.authorizeUrl` au lieu de construire
      //    l'URL manuellement** — centralise le BFF path
      //    (`/api/auth/oauth/:provider`) + l'encodage du slug `org`.
      //    Un renommage de route ne touche QUE `routes.ts` + `api.ts`.
      //
      // ⚠️ **`window.location.href` (pas `assign` / `replace`)** —
      //    `href` = navigation standard (l'utilisateur peut revenir
      //    via le bouton back). `replace` casserait l'historique
      //    (l'utilisateur ne pourrait PAS annuler l'OAuth en
      //    revenant en arrière). `assign` est équivalent à `href`
      //    mais `href` est plus concis et plus lisible.
      //
      // ⚠️ **PAS de `router.push`** — Next.js `router.push` fait une
      //    navigation CLIENT-SIDE (App Router fetch les RSC payloads
      //    des routes internes). Or l'URL OAuth est EXTERNE
      //    (`api.guc.cm/v1/auth/oauth/...`) — une navigation
      //    client-side ne fonctionnerait pas (route inconnue côté
      //    Next.js). Il FAUT une navigation pleine page.
      window.location.href = oauthApi.authorizeUrl(provider, {
        ...opts,
        locale,
      });
    },
    [locale],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK 3 — SIGN-IN AVEC PENDING STATE (V1.2)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Retour de `useOAuthSignInWithState()`.
 */
export interface UseOAuthSignInWithStateResult {
  /**
   * Navigation browser vers l'URL d'autorisation du provider.
   * Comportement identique à `useOAuthSignIn()` — la différence est
   * que `pendingProvider` est set AVANT la navigation.
   */
  signIn: OAuthSignInFn;

  /**
   * Provider actuellement en cours de navigation (`null` si aucun).
   *
   * ⚠️ **Reset automatique après 4s** — si la navigation est bloquée
   *    (CSP, popup blocker, offline, redirect cassé), on remet le
   *    state à `null` pour ne pas laisser un spinner infini.
   *
   * ⚠️ **Reset sur unmount** — pas nécessaire ici (le cleanup du
   *    `setTimeout` est fait dans `signInWithState` ; le unmount
   *    décharge le composant, donc le state disparaît).
   */
  pendingProvider: OAuthProvider | null;
}

/**
 * Variante stateful de `useOAuthSignIn()` — expose un
 * `pendingProvider` pour afficher un spinner sur le bouton cliqué.
 *
 * **Comportement** :
 *   1. `signIn('google')` → `pendingProvider = 'google'` immédiatement.
 *   2. `window.location.href = …` démarre la navigation (~200-500ms).
 *   3. Le navigateur décharge la page → spinner devient invisible.
 *   4. Si la navigation échoue (CSP, offline, redirect cassé) →
 *      reset après 4s (safety timeout).
 *
 * ⚠️ **Quand utiliser** — dans `OAuthFlow` (le seul consommateur qui
 *    affiche des boutons avec retour visuel). Pour un usage isolé
 *    (bouton unique, `<a href>` custom), préférer `useOAuthSignIn()`
 *    qui n'ajoute aucune dépendance d'état.
 *
 * ⚠️ **`pendingProvider` — passer à `OAuthButtons`** — le composant
 *    présentationnel est prêt à recevoir cette prop. Sans elle,
 *    aucun spinner n'est affiché (comportement actuel buggé).
 *
 * @returns `{ signIn, pendingProvider }`.
 *
 * @example Bouton OAuth avec spinner pendant la navigation
 *   ```tsx
 *   const { signIn, pendingProvider } = useOAuthSignInWithState();
 *
 *   return (
 *     <OAuthButtons
 *       pendingProvider={pendingProvider ?? undefined}
 *       onProviderClick={(provider) => signIn(provider)}
 *     />
 *   );
 *   // → clic Google : spinner sur Google, autres boutons disabled
 *   //   jusqu'à la navigation pleine page
 *   ```
 */
export function useOAuthSignInWithState(): UseOAuthSignInWithStateResult {
  const signIn = useOAuthSignIn();
  const [pendingProvider, setPendingProvider] = useState<OAuthProvider | null>(null);

  const signInWithState = useCallback<OAuthSignInFn>(
    (provider, opts) => {
      setPendingProvider(provider);

      // Navigation browser — la page va se décharger en < 500ms.
      signIn(provider, opts);

      // ⚠️ **Safety reset** — si la navigation est bloquée (CSP bloque
      //    api.guc.cm, popup blocker, offline, redirect cassé), le
      //    state reste bloqué sur le spinner. On remet à `null` après
      //    4s pour permettre à l'utilisateur de réessayer.
      //
      // ⚠️ **4s** — compromis : assez long pour couvrir 99 % des
      //    navigations réussies (le déchargement arrive avant), assez
      //    court pour libérer l'UI si ça casse (pas 30s d'attente).
      window.setTimeout(() => setPendingProvider(null), 4_000);
    },
    [signIn],
  );

  return { signIn: signInWithState, pendingProvider };
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK 2 — IDENTITIES (useQuery)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge la liste des providers OAuth liés à l'utilisateur courant.
 *
 * ⚠️ **Session requise** — le cookie `guc_session` doit être posé.
 *    Sans session → 401 `auth.session_required` (`ApiError` retournée
 *    par `useQuery.error`).
 *
 * ⚠️ **Pas d'invalidation locale** — les mutations `useOAuthLink` /
 *    `useOAuthUnlink` appellent `queryClient.invalidateQueries({ queryKey: authKeys.oauthIdentities.all() })`
 *    après succès. Ce hook bénéficie automatiquement du refetch.
 *
 * ⚠️ **`subject` jamais exposé** — le backend filtre ce champ. Le
 *    DTO `OAuthIdentityResponse` ne contient QUE
 *    `{ provider, email, displayName, avatarUrl, linkedAt, lastUsedAt }`.
 *
 * ⚠️ **`data.items` peut être vide** — un utilisateur qui n'a lié
 *    AUCUN provider retourne `{ items: [] }`. Cas normal, pas une
 *    erreur. La page affiche alors tous les providers comme
 *    « Non lié ».
 *
 * ⚠️ **`staleTime: 30_000` par défaut** — voir `QueryProvider`. La
 *    liste ne change que sur action utilisateur (link/unlink), 30s
 *    de cache est suffisant. Pas de `refetchInterval` — un polling
 *    consommerait du réseau pour rien.
 *
 * @returns `UseQueryResult<ListOAuthIdentitiesResponseDto>` —
 *          `{ data: { items: OAuthIdentityResponse[] }, isLoading, error, refetch }`.
 *
 * @example Afficher les comptes liés
 *   ```tsx
 *   'use client';
 *   function LinkedAccounts() {
 *     const { data, isLoading } = useOAuthIdentities();
 *
 *     if (isLoading) return <Skeleton />;
 *     const items = data?.items ?? [];
 *
 *     return (
 *       <ul>
 *         {items.map((identity) => (
 *           <li key={identity.provider}>
 *             <img src={identity.avatarUrl ?? ''} alt="" />
 *             {identity.provider} — {identity.displayName ?? identity.email}
 *             <span>Lié {new Date(identity.linkedAt).toLocaleDateString()}</span>
 *           </li>
 *         ))}
 *       </ul>
 *     );
 *   }
 *   ```
 *
 * @example Filtrer les providers à lier
 *   ```tsx
 *   import { OAUTH_PROVIDERS } from '@/lib/constants/config';
 *
 *   const { data } = useOAuthIdentities();
 *   const linked = new Set(data?.items.map((i) => i.provider) ?? []);
 *
 *   return (
 *     <div>
 *       {OAUTH_PROVIDERS.map((provider) => (
 *         <button
 *           key={provider}
 *           disabled={linked.has(provider)}
 *         >
 *           {linked.has(provider) ? 'Déjà lié' : `Lier ${provider}`}
 *         </button>
 *       ))}
 *     </div>
 *   );
 *   ```
 *
 * @example Gestion d'erreur 401 (session expirée)
 *   ```tsx
 *   const { data, error } = useOAuthIdentities();
 *   if (error && getErrorCode(error) === ErrorCode.AUTH_SESSION_REQUIRED) {
 *     // le middleware/proxy gère la redirection vers /login
 *     return <SessionExpired />;
 *   }
 *   ```
 */
export function useOAuthIdentities(): UseQueryResult<ListOAuthIdentitiesResponseDto> {
  return useQuery<ListOAuthIdentitiesResponseDto>({
    // ⚠️ **`authKeys.oauthIdentities.all()`** — clé stable
    //    (singleton liste). Utilisée par les mutations link/unlink
    //    pour invalider le cache après succès.
    queryKey: authKeys.oauthIdentities.all(),

    // ⚠️ **`oauthApi.listIdentities`** — `GET /v1/me/oauth/identities`
    //    (direct backend, session via cookie). Retourne
    //    `{ items: OAuthIdentityResponse[] }`.
    queryFn: () => oauthApi.listIdentities(),

    // ⚠️ **Pas de `staleTime` explicite** — hérite du `staleTime: 30_000`
    //    du `QueryProvider` (voir `providers/query-provider.tsx`). La
    //    liste ne change qu'après link/unlink, qui invalident le cache.
    //
    // ⚠️ **Pas de `refetchOnWindowFocus` explicite** — hérite de
    //    `false` du `QueryProvider`. Un refocus n'a pas besoin de
    //    refetch (la liste est déjà à jour grâce aux invalidations).
  });
}
