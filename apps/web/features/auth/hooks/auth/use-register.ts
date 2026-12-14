/**
 * Rôle : Hook `useMutation` pour **register générique** ET **register
 * org-scoped** — orchestre l'appel direct backend + la redirection vers
 * la page de vérification de contact (OTP). Gère 2 branches :
 *
 *   1. **Succès (201)** :
 *        - le backend a créé un compte en `pending_verification`
 *          (aucune session, aucun cookie) ;
 *        - il a envoyé un code OTP (email ou SMS) ;
 *        - la réponse contient `{ user, challenges? }` (`challenges`
 *          est dev-only, absent en production) ;
 *        - redirect vers `/verify?email=<email>&org=<slug>`
 *          (ou `phone=<phone>` si l'utilisateur s'est inscrit par
 *          téléphone) — la page `verify` pré-remplit le
 *          formulaire et l'utilisateur tape le code reçu.
 *
 *   2. **Erreur backend (409 email_taken, 422 password_weak, 400…)** :
 *        - `options.onError?.(err)` — le composant appelant affiche
 *          un toast ;
 *        - pas de redirect (l'utilisateur reste sur le formulaire).
 *
 * ⚠️ **AUCUNE session, AUCUN cookie, AUCUN state client** —
 *    contrairement à `use-login`, cette mutation ne touche PAS à
 *    `setSession`, `setQueryData` ni au cache TanStack Query :
 *      - pas de session créée (compte en `pending_verification`) ;
 *      - pas de cookie posé (l'utilisateur doit se LOGGUER après verify) ;
 *      - pas d'invalidation cache (rien de caché à invalider).
 *    Le user EST authentifié seulement après `login` (étape 3).
 *
 * ⚠️ **Flow complet (3 étapes post-register)** :
 *      1. `POST /v1/auth/register` → user en `pending_verification`
 *         (cette mutation).
 *      2. `POST /v1/auth/verify` (`use-verify`) →
 *         active le compte (`status: 'active'`).
 *      3. `POST /api/auth/login` (`use-login`) → cookie + session.
 *    La destination après register est donc `/verify`, PAS
 *    `/` (l'utilisateur n'est pas encore authentifié).
 *
 * ⚠️ **`needsOnboarding` N'EXISTE PAS** sur la réponse register — ce
 *    champ n'apparaît QUE sur `LoginWithOrganizationResponse` (voir
 *    `use-login.ts`). Sur `RegisterForOrgResponse`, le backend a bien
 *    créé une `business_party` (`is_customer: true`,
 *    `signup_source: 'landing'`), mais la réponse expose
 *    `organization` + `businessPartyId` — PAS de `needsOnboarding`.
 *    Après verify + login org-scoped, l'utilisateur est déjà client
 *    → `needsOnboarding: false` (pas de re-prompt d'onboarding).
 *
 * ⚠️ **`challenges?` — dev-only** — la réponse backend peut inclure
 *    un tableau de codes OTP en CLAIR pour le debug local. Le
 *    controller NestJS commente ce champ en production
 *    (`// challenges: result.challenges`). Le hook l'IGNORE
 *    complètement : ne JAMAIS l'afficher en UI (même en dev,
 *    préférer le log dans la console backend — pas dans le
 *    navigateur d'un tiers).
 *
 * ⚠️ **Contact dans l'URL — sécurité/UX** — `email` ou `phone` passé
 *    en query string à `/verify` est le SEUL moyen simple de
 *    pré-remplir le formulaire sans state global. L'email/téléphone
 *    n'est PAS un secret (l'utilisateur vient de le taper), mais il
 *    reste dans l'historique du navigateur et les logs serveur.
 *    Alternative plus privacy-safe : `sessionStorage` + navigation
 *    programmatique (plus de code, `use-verify` lit le
 *    storage). On garde l'URL pour la simplicité — c'est du
 *    self-service, pas de PII tierce.
 *
 * ⚠️ **`orgSlug` préservé jusqu'à verify** — si l'utilisateur s'est
 *    inscrit via `/register/<slug>`, le slug est passé à
 *    `/verify?org=<slug>`. La page verify le relit et
 *    redirige vers `/login/<slug>` après activation. Sans ça, le
 *    contexte org serait perdu entre register et login.
 *
 * ⚠️ **Anti-énumération** — le backend fait déjà le boulot
 *    (`auth.email_taken`, `auth.phone_taken` en 409). Ne PAS
 *    suggérer au frontend de tester l'existence d'un compte AVANT
 *    le register — l'endpoint est public et 409 est la seule
 *    réponse fiable.
 *
 * ⚠️ **Pas de catch sur `NEXT_REDIRECT`** — hook client-side
 *    (`'use client'`), `useRouter().push()`, pas `redirect()`.
 *
 * ⚠️ **`orgSlug` optionnel** — si présent, l'appel va vers
 *    `/v1/auth/register/<slug>` (direct backend). Retourne
 *    `RegisterForOrgResponse` (superset de `RegisterResponse`).
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useMutation`)
 *   - `next/navigation` (`useRouter`)
 *   - `@workspace/contracts` (`RegisterRequest`, `RegisterResponse`,
 *     `RegisterForOrgResponse`)
 *   - `@/features/auth/api/api` (`authApi.register`,
 *     `authApi.registerByOrg`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/register/page.tsx` (inscription générique)
 *   - `app/[locale]/(auth)/register/[slug]/page.tsx` (inscription
 *     org-scoped)
 *   - `features/auth/flows/register-flow.tsx` (orchestrateur UI)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges, user_consents)
 *   - `0024_organization_marketplace` (registerForOrg → business_party,
 *     `signup_source = 'landing'`)
 */

'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import type {
  RegisterForOrgResponse,
  RegisterRequest,
  RegisterResponse,
} from '@workspace/contracts';

import { authApi } from '@/features/auth/api/api';
import { getErrorMessage, toApiError } from '@/lib/api/errors';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variables de la mutation — body register + `orgSlug` optionnel.
 *
 * ⚠️ **`orgSlug` influe sur 2 choses** :
 *   1. Le path backend (`/v1/auth/register` vs `/v1/auth/register/{slug}`).
 *   2. Le shape du body de réponse (`RegisterResponse` vs
 *      `RegisterForOrgResponse` — superset).
 *
 *    Le hook expose l'union des 2 shapes ; le caller narrow au
 *    call site si besoin (`'organization' in data`).
 */
export interface RegisterVariables extends RegisterRequest {
  /** Slug d'organisation — active le register org-scoped. */
  orgSlug?: string;
}

/**
 * Callbacks optionnels passés par le composant appelant.
 */
export interface UseRegisterOptions {
  /** Appelé sur succès, AVANT la redirection vers `/verify`. */
  onSuccess?: (data: RegisterResponse | RegisterForOrgResponse) => void;
  /** Appelé sur erreur, AVANT que le composant n'affiche un toast. */
  onError?: (error: unknown) => void;
}

/**
 * Union du body de succès — narrow runtime par `'organization' in data`.
 */
type RegisterSuccessResponse = RegisterResponse | RegisterForOrgResponse;

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook d'inscription — orchestre l'appel backend + la redirection vers
 * la page de vérification OTP.
 *
 * ⚠️ **PAS de session set, PAS de cache, PAS de refresh RSC** — le
 *    compte est en `pending_verification`, le user n'est pas
 *    authentifié. Le `router.push('/verify?...')` suffit : la
 *    page de verify est un nouveau render RSC, elle verra `getSession()`
 *    renvoyer `null` (pas de cookie posé) et affichera le formulaire.
 *
 * @param options - `{ onSuccess?, onError? }`. Optionnel.
 * @returns `useMutation<RegisterSuccessResponse, Error, RegisterVariables>`.
 *
 * @example Register générique
 *   ```tsx
 *   'use client';
 *   function RegisterForm() {
 *     const register = useRegister();
 *     return (
 *       <form onSubmit={(e) => {
 *         e.preventDefault();
 *         register.mutate({
 *           fullName: 'Amina Fotso',
 *           email: 'amina@example.cm',
 *           password: 'CorrectHorse&123',
 *           locale: 'fr',
 *           acceptedConsents: [
 *             { consent: 'terms_of_use', documentVersion: '1.0' },
 *             { consent: 'personal_data_processing', documentVersion: '1.0' },
 *           ],
 *         });
 *       }}>
 *         {/* … form fields … *\/}
 *         <button disabled={register.isPending}>
 *           {register.isPending ? 'Création…' : 'Créer mon compte'}
 *         </button>
 *       </form>
 *     );
 *   }
 *   ```
 *
 * @example Register org-scoped (depuis `/register/acme-cm`)
 *   ```tsx
 *   register.mutate({
 *     fullName: 'Amina Fotso',
 *     email: 'amina@example.cm',
 *     password: 'CorrectHorse&123',
 *     locale: 'fr',
 *     acceptedConsents: [/* … *\/],
 *     orgSlug: 'acme-cm',
 *   });
 *   // → POST /v1/auth/register/acme-cm
 *   // → response: RegisterForOrgResponse (avec organization + businessPartyId)
 *   // → redirect: /verify?email=...&org=acme-cm
 *   ```
 *
 * @example Feedback contextuel (org-scoped)
 *   ```tsx
 *   const register = useRegister({
 *     onSuccess: (data) => {
 *       if ('organization' in data) {
 *         toast.info(
 *           `Bienvenue chez ${data.organization.displayName} ! ` +
 *           'Vérifiez votre contact pour activer votre compte.'
 *         );
 *       }
 *     },
 *   });
 *   ```
 */
export function useRegister(options: UseRegisterOptions = {}) {
  const router = useRouter();

  return useMutation<RegisterSuccessResponse, Error, RegisterVariables>({
    // ══════════════════════════════════════════════════════════════════════
    // MUTATION FN — appel direct backend via la façade API
    // ══════════════════════════════════════════════════════════════════════

    mutationFn: async ({ orgSlug, ...body }) => {
      // ⚠️ **`authApi` au lieu de `http.post` direct** — centralise les
      //    chemins. Un renommage de route ne touche QUE `routes.ts` + `api.ts`.
      //
      // ⚠️ **Shapes différents** :
      //    - `register(body)` → `RegisterResponse` ;
      //    - `registerByOrg(slug, body)` → `RegisterForOrgResponse`.
      //    TypeScript unifie vers `RegisterResponse | RegisterForOrgResponse`
      //    (le hook expose l'union).
      return orgSlug ? authApi.registerByOrg(orgSlug, body) : authApi.register(body);
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON SUCCESS — redirect vers `/verify` avec contact + org
    // ══════════════════════════════════════════════════════════════════════

    onSuccess: (data, variables) => {
      options.onSuccess?.(data);

      // ── 1. Construire les query params pour `/verify` ───────
      //
      // ⚠️ **`URLSearchParams` plutôt que string manuelle** — encode
      //    automatiquement `@`, `.`, `+` (téléphone), etc. Un email
      //    `a+b@example.cm` casse une concaténation naïve.
      //
      // ⚠️ **`email` ET `phone` peuvent coexister** — l'utilisateur a
      //    pu fournir les 2 à l'inscription. La page verify affichera
      //    alors les 2 options (vérifier l'un OU l'autre active le compte).
      //
      // ⚠️ **`orgSlug` préservé** — si l'inscription était org-scoped,
      //    on passe `org=<slug>` pour que la page verify redirige vers
      //    `/login/<slug>` après activation (contexte org maintenu
      //    jusqu'au login).
      const params = new URLSearchParams();
      if (data.user.email) {
        params.set('email', data.user.email);
      }
      if (data.user.phoneE164) {
        params.set('phone', data.user.phoneE164);
      }
      if (variables.orgSlug) {
        params.set('org', variables.orgSlug);
      }
      params.set('delivery', 'queued');
      if (data.linkWatchIds?.email) {
        params.append('watch_id', data.linkWatchIds.email);
      }
      if (data.linkWatchIds?.phone) {
        params.append('watch_id', data.linkWatchIds.phone);
      }

      // ── 2. Redirect vers la page de vérification OTP ───────────────
      //
      // ⚠️ **`/verify` — destination unique** (pas `/` : user
      //    pas authentifié, pas `/login` direct : OTP pas encore saisi).
      //
      // ⚠️ **Fallback sans query** — si les 2 contact fields sont null
      //    (impossible côté backend — Zod `refine` l'interdit), on
      //    navigue sans params ; la page verify affichera un formulaire
      //    vide à remplir manuellement. Défense en profondeur.
      const qs = params.toString();
      router.push(qs ? `/verify?${qs}` : '/verify');

      // ⚠️ **PAS de `router.refresh()`** — le verify page est un
      //    nouveau render RSC (pas un refresh d'une page existante).
      //    Aucun cache serveur à invalider (pas de session posée).
      //
      // ⚠️ **PAS de `queryClient.invalidateQueries()`** — rien de
      //    caché côté client (pas de `useQuery` sur le user avant
      //    d'être authentifié). Le cache est vide pour ce user.
    },

    // ══════════════════════════════════════════════════════════════════════
    // ON ERROR — toast (pas de redirect)
    // ══════════════════════════════════════════════════════════════════════

    onError: (raw) => {
      const err = toApiError(raw);

      // ⚠️ **Pas de redirect** — l'utilisateur reste sur le formulaire
      //    d'inscription avec ses données préservées (sauf le mot de
      //    passe, à re-saisir si besoin — meilleure pratique UX).
      //    Le composant appelant affiche un toast via `options.onError`.
      //
      // ⚠️ **Cas notables** (tous relayés tel quel par le composant) :
      //    - 409 `auth.email_taken` → « Cet email est déjà utilisé » ;
      //    - 409 `auth.phone_taken` → « Ce téléphone est déjà utilisé » ;
      //    - 422 `auth.password_weak` → « Mot de passe trop faible » ;
      //    - 422 `auth.consent_outdated` → « Conditions mises à jour,
      //      relisez-les » ;
      //    - 422 `auth.consent_required` → « Acceptez les 2
      //      consentements » ;
      //    - 400 `auth.contact_required` → « Fournissez un email ou un
      //      téléphone » ;
      //    - 404 `marketplace.organization_not_found` (org-scoped) →
      //      « Cette organisation n'existe pas ou n'est plus publiée ».
      options.onError?.(err);
      console.warn('[use-register] erreur:', getErrorMessage(err));
    },
  });
}
