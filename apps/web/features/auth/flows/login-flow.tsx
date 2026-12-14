/**
 * Rôle : **Flow de login** — orchestre le formulaire (`LoginForm`), le
 * flow OAuth (`OAuthFlow`) et le hook réseau (`useLogin`). Les boutons
 * OAuth sont masqués avec le formulaire pendant les transitions post-login.
 * Gère :
 *
 *   - **Erreur initiale depuis l'URL** — si la page arrive avec
 *     `?error=<message>`, le flow affiche ce message immédiatement
 *     dans la bannière `<FormAlert variant="error">` du form (via la
 *     prop `initialError`). Cas typiques : session expirée
 *     (`?error=Session+expirée`), compte verrouillé, redirection
 *     depuis un BFF en échec, `?oauth_error=` remappé par la page, etc.
 *   - **Notice initiale depuis l'URL** — si la page arrive avec
 *     `?reset=1` (retour de password-reset) OU `?verified=1` (retour
 *     de verify-contact), le flow affiche une bannière succès DANS
 *     le form (`<FormAlert variant="success">`, via la prop `notice`
 *     du `LoginForm`). Le texte est DÉJÀ traduit par la page
 *     (`getTranslations()` server-side). Le flow ne connaît PAS les
 *     namespaces i18n.
 *   - **Pré-remplissage du contact** — `?email=<adresse>` et
 *     `?phone=<E.164>` initialisent le formulaire (canal détecté +
 *     champ pré-rempli) via les props `defaultEmail` /
 *     `defaultPhoneE164` transmises au `LoginForm`. Évite à
 *     l'utilisateur de retaper son contact après activation de
 *     compte.
 *   - **Appel de la mutation** — `login.mutate({ ...formValues, orgSlug? })`.
 *     `orgSlug` n'est passé QUE si `organization` est fourni (login
 *     org-scoped). Sinon, login générique.
 *   - **Accès au portail client** — si le login org-scoped renvoie
 *     `needsOnboarding`, une confirmation contextualisée présente
 *     l'organisation et le compte. Le rattachement appelle l'API
 *     dédiée uniquement après accord ; en cas d'échec, le dialogue
 *     reste ouvert avec une erreur explicite.
 *   - **MFA handoff** — sur 401 `auth.mfa_required`, le hook `useLogin`
 *     redirige automatiquement vers `/mfa?token=<challengeToken>`. Le
 *     flow affiche brièvement un `FormTransitionStatus` (spinner
 *     localisé) mais PAS de bannière d'erreur (évite un flash).
 *   - **Pending verification handoff** — sur 403
 *     `auth.pending_verification`, le hook redirige vers
 *     `/verify?email=...&phone=...&org=...&resend_at=...&from=login`.
 *     Le flow affiche `FormTransitionStatus` (« Activation requise »)
 *     pendant la navigation.
 *   - **Validation 400** — l'`ApiError` complet est transmis pour
 *     afficher le détail backend et les erreurs par champ.
 *   - **Erreurs serveur (5xx)** — message générique traduit
 *     (`apiErrors.serviceUnavailable` pour une passerelle indisponible,
 *     `apiErrors.unexpectedError` pour les erreurs applicatives).
 *   - **Autres erreurs** — message backend affiché dans la bannière.
 *   - **Session déjà active** — détectée côté Server Component (page
 *     parente avec `getSession()`), PAS dans le flow. Le flow suppose
 *     qu'il est monté dans un contexte non authentifié.
 *
 * **Cycle de vie de l'erreur / notice** :
 *
 *   1. **Mount** — `error` initialisé à `initialError ?? null` (depuis
 *      `?error=`). `notice` initialisé à `initialNotice ?? null`
 *      (depuis `?reset=1` ou `?verified=1`). `defaultEmail` /
 *      `defaultPhoneE164` transmis au form → pré-remplissage via
 *      `useState(() => …)` (lazy init, mount-only).
 *   2. **Submit** — `setError(null)` + `setNotice(null)` +
 *      `setTransitionMessage(null)` AVANT `login.mutate()`. Évite
 *      qu'un ancien message reste affiché pendant la nouvelle
 *      tentative.
 *   3. **Mutation échoue** — `onError` (callback hook) :
 *      - `AUTH_MFA_REQUIRED` → `setTransitionMessage('mfaRequired')`,
 *        pas d'erreur (le hook navigue) ;
 *      - `AUTH_PENDING_VERIFICATION` → `setTransitionMessage('accountActivationRequired')`,
 *        pas d'erreur (le hook navigue) ;
 *      - `status >= 500` → indisponibilité de passerelle ou erreur inattendue ;
 *      - `status === 400` avec `problem.errors[]` → l'`ApiError` complet
 *        (permet le rendu par champ) ;
 *      - `AUTH_INVALID_CREDENTIALS` → code transmis (traduit selon le
 *        canal actif par le form) ;
 *      - autres → `getErrorMessage(apiErr)`.
 *   4. **Mutation réussit sans rattachement** — affiche la timeline de
 *      succès, attend la sortie animée du formulaire avant de recentrer
 *      le shell, puis laisse la dernière étape visible avant la navigation.
 *      Pour `needsOnboarding`, le flow affiche le dialogue de confirmation.
 *
 * ⚠️ **PAS de `useEffect` pour synchroniser `initialError`** — les
 *    props sont utilisées UNIQUEMENT comme état initial. React ne
 *    monte le flow qu'une fois par navigation (route change). Si le
 *    même flow est re-rendu sans changement de route, `initialError`
 *    ne doit PAS écraser l'erreur courante (sinon l'utilisateur qui
 *    tape du texte verrait son erreur précédente réapparaître).
 *
 * ⚠️ **Nettoyage de l'URL au dismiss d'erreur** — `handleDismissError()`
 *    supprime `?error=` de l'URL (`history.replaceState`) APRÈS avoir
 *    mis `error` à `null`. Raison : si l'utilisateur recharge après
 *    avoir explicitement dismissé, le message ne doit PAS réapparaître
 *    (comportement attendu : il l'a vu, il l'a fermé).
 *
 *    En revanche, `?reset=1` / `?verified=1` ne sont PAS nettoyés —
 *    ce sont des notices informatives (« Mot de passe mis à jour »,
 *    « Compte activé »). Un reload les réaffiche, c'est cohérent
 *    (l'utilisateur veut se rappeler ce qui s'est passé).
 *
 * ⚠️ **`initialNotice` — traduit par la page** — le flow reçoit une
 *    chaîne DÉJÀ traduite (ex. « Mot de passe mis à jour »), pas un
 *    code i18n. La page a accès à `getTranslations()` côté serveur,
 *    c'est son rôle. Le flow ne connaît PAS les namespaces i18n.
 *
 * ⚠️ **Bannière notice vs erreur** — la notice (succès) et l'erreur
 *    sont TOUTES DEUX rendues DANS le form (via la prop `notice` /
 *    prop `error` du `LoginForm`). Le form choisit lequel afficher :
 *    `{errorMessage ? <FormAlert error /> : notice ? <FormAlert success /> : null}`.
 *    Priorité visuelle à l'erreur — un utilisateur qui arrive avec
 *    `?reset=1` puis commet une erreur de saisie ne voit QUE l'erreur.
 *
 * ⚠️ **Redirection du login standard** — `useLogin` gère la destination
 *    après l'hydratation de la session. Le flow ne redirige que les cas
 *    `needsOnboarding`, après confirmation ou fermeture du dialogue.
 *
 * ⚠️ **Pré-remplissage — priorité email > phone** — si `defaultEmail`
 *    ET `defaultPhoneE164` sont fournis non vides, le canal email
 *    gagne (design : l'email est le canal par défaut historique).
 *    Voir `LoginForm` pour la logique exacte (`useState(() => …)`).
 *
 * ⚠️ **Pré-remplissage — pas de synchro sur re-render** — le
 *    `LoginForm` lit `defaultEmail` / `defaultPhoneE164` UNIQUEMENT
 *    au mount (lazy initializers). Une navigation vers `/login` avec
 *    des params différents remonte un nouveau flow donc un nouveau
 *    form. Pas de cas où les props changent sans remount en pratique.
 *
 * ⚠️ **`react-hook-form` — PAS utilisé** — `LoginForm` vérifie
 *    localement les champs requis et formats, affiche les erreurs
 *    traduites et focalise le premier champ invalide avant d'appeler
 *    ce flow. Le backend reste la source de vérité métier.
 *
 * Dépend de :
 *   - `@/i18n/navigation` (`useRouter`, préserve la locale des routes)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useState`, `useCallback`)
 *   - `@/components/auth/login-form` (`LoginForm`, `LoginFormValues`)
 *   - `@/components/auth/auth-split-layout`
 *     (`useAuthSplitLayoutSuccessMode`)
 *   - `@/components/auth/auth-success-timeline` (`AuthSuccessTimeline`)
 *   - `@/components/form/form-alert` (`FormAlertValue` — type seulement)
 *   - `@/components/form/form-transition-status` (`FormTransitionStatus`)
 *   - `@/features/auth/hooks/auth/use-login` (`useLogin`)
 *   - `@/lib/api/errors` (`toApiError`, `getErrorCode`,
 *     `getErrorMessage`, `ErrorCode`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/login/page.tsx`
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0024_organization_marketplace` (login org-scoped)
 */

'use client';

import { useCallback, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useLocale, useTranslations } from 'next-intl';

import type { LoginWithOrganizationResponse, PublicOrganizationLookup } from '@workspace/contracts';

import type { FormAlertValue } from '@/components/form/form-alert';
import { AuthSuccessTimeline } from '@/components/auth/auth-success-timeline';
import { useAuthSplitLayoutSuccessMode } from '@/components/auth/auth-split-layout';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { OrganizationPortalOnboardingDialog } from '@/components/auth/organization-portal-onboarding-dialog';
import { LoginForm, type LoginFormValues } from '@/components/auth/login-form';
import { OAuthFlow } from '@/features/auth/flows/oauth-flow';
import { useLogin } from '@/features/auth/hooks/auth/use-login';
import { useJoinOrganization } from '@/features/auth/hooks/me/use-join-organization';
import {
  ErrorCode,
  getErrorCode,
  getErrorMessage,
  getHttpErrorMessageKey,
  toApiError,
} from '@/lib/api/errors';
import { useOrganizationTheme } from '@/hooks/use-organization-theme';
import {
  waitForAuthSuccessRedirect,
  type AuthSuccessStage,
} from '@/lib/auth/auth-success-transition';
import { AnimatePresence } from 'framer-motion';
import { fetchAuthenticatedHomePath } from '@/features/auth/api/session-home';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<LoginFlow>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le flow est monté
 *    dans 2 pages différentes (login générique et org-scoped). Chaque
 *    prop doit être auto-documentée pour que le caller sache
 *    exactement quoi passer.
 */
export interface LoginFlowProps {
  /**
   * Organisation cible — `PublicOrganizationLookup` chargée par la
   * page Server Component (`app/[locale]/(auth)/login/[slug]/page.tsx`).
   *
   * ⚠️ **PAS de `slug` en prop** — la page reçoit le slug de l'URL,
   *    charge l'organization via `getLookup(slug)`, puis passe
   *    l'OBJET au flow. Le flow ne re-résout PAS le slug (pas de
   *    fetch redondant).
   *
   * ⚠️ **`undefined` = login générique** — pas de contexte org, le
   *    backend crée une session sans `organization_id` initial.
   */
  organization?: PublicOrganizationLookup;

  /** Slug from the route, retained when the organization lookup is unavailable. */
  organizationSlug?: string;

  /**
   * Message d'erreur à afficher IMMÉDIATEMENT au mount, avant toute
   * interaction. Provient de `?error=<message>` dans l'URL (déjà
   * décodé par Next.js `searchParams`).
   *
   * ⚠️ **Doit être un message LISIBLE** — pas un code backend
   *    (`auth.session_required`). La page qui redirige vers
   *    `/login?error=…` est responsable de fournir un message
   *    compréhensible (URL-encodé).
   *
   * ⚠️ **`null` / `undefined` = pas d'erreur initiale** — l'état
   *    `error` du flow démarre à `null`, aucune bannière affichée.
   *
   * ⚠️ **Effacé au submit** — `setError(null)` AVANT
   *    `login.mutate()`. L'erreur n'est donc pas "collante" — elle
   *    disparaît dès que l'utilisateur retente sa chance.
   *
   * ⚠️ **Effacé au dismiss** — le `X` de la bannière appelle
   *    `handleDismissError()` qui vide `error` ET supprime `?error=`
   *    de l'URL (`history.replaceState`). Un reload ne réaffiche
   *    PAS l'erreur (l'utilisateur l'a explicitement fermée).
   */
  initialError?: string | null;

  /**
   * Message de succès à afficher IMMÉDIATEMENT au mount (DANS le form,
   * bannière verte au-dessus du switch de canal). Provient de `?reset=1`
   * (retour de password-reset) OU `?verified=1` (retour de
   * verify-contact) dans l'URL.
   *
   * ⚠️ **DÉJÀ TRADUIT par la page** — le flow ne connaît PAS les
   *    namespaces i18n. La page utilise `getTranslations()` (server)
   *    pour résoudre :
   *      - `?reset=1` → `auth.login.resetSuccess` (« Mot de passe
   *        mis à jour, reconnectez-vous ») ;
   *      - `?verified=1` → `auth.login.verifiedNotice` (« Votre compte
   *        a été activé. Connectez-vous pour continuer. »).
   *    et passe la chaîne finale en prop.
   *
   * ⚠️ **`null` / `undefined` = pas de notice** — le bandeau succès
   *    n'est pas rendu.
   *
   * ⚠️ **Effacé au submit** — `setNotice(null)` AVANT
   *    `login.mutate()`, comme l'erreur.
   *
   * ⚠️ **PAS nettoyé de l'URL au dismiss** — contrairement à
   *    `?error=`, un reload RÉAFFICHE la notice (comportement
   *    attendu : c'est une info informative, pas une erreur
   *    éphémère).
   *
   * ⚠️ **Masqué si `error` non-null** — la priorité visuelle va à
   *    l'erreur. Un utilisateur qui arrive avec un `?reset=1` puis
   *    commet une erreur de saisie ne voit QUE l'erreur (géré par
   *    `LoginForm` via `{errorMessage ? <FormAlert error /> : notice ? <FormAlert success /> : null}`).
   */
  initialNotice?: string | null;

  /**
   * Propose l'enrôlement MFA facultatif après une connexion réussie
   * depuis la vérification d'inscription (`verified=1`).
   */
  offerMfaEnrollmentAfterLogin?: boolean;

  /**
   * Email initial à pré-remplir dans le champ email (canal `email`).
   * Provient de `?email=<adresse>` dans l'URL.
   *
   * ⚠️ **Émis par** :
   *      - `useVerify` / `useVerifyContactLink` (post-verify-contact
   *        réussi) → `/login?email=amina@example.cm&verified=1` ;
   *      - `use-login` (redirect pending_verification → verify →
   *        login OK) ;
   *      - tout redirect applicatif qui veut pré-remplir l'email.
   *
   * ⚠️ **Prioritaire sur `defaultPhoneE164`** — si les deux sont
   *    fournis non vides, le canal email gagne (design : email
   *    est le canal par défaut historique).
   *
   * ⚠️ **`null` / `undefined` = pas de pré-remplissage** — le champ
   *    email démarre vide, canal email par défaut.
   *
   * ⚠️ **Lecture UNIQUE au mount** — le `LoginForm` utilise
   *    `useState(() => defaultEmail?.trim() ?? '')`. Un re-render
   *    sans remount est ignoré (protection de la saisie utilisateur).
   *    En pratique, chaque navigation vers `/login` remonte le flow
   *    donc le mount se fait bien à chaque URL différente.
   */
  defaultEmail?: string | null;

  /**
   * Téléphone E.164 initial à pré-remplir dans le champ téléphone
   * (canal `phone`). Provient de `?phone=<E.164>` dans l'URL.
   *
   * ⚠️ **Émis par** :
   *      - `useVerify` / `useVerifyContactLink` (post-verify-contact
   *        par SMS) → `/login?phone=%2B237655000000&verified=1` ;
   *      - tout redirect applicatif qui veut pré-remplir le téléphone.
   *
   * ⚠️ **Format E.164** — avec le `+` initial. Le `<PhoneInput>`
   *    détecte le pays depuis le préfixe. La valeur est trimée au
   *    mount (protection copier-coller).
   *
   * ⚠️ **Ignoré si `defaultEmail` fourni** — le canal email gagne
   *    la priorité.
   *
   * ⚠️ **`null` / `undefined` = pas de pré-remplissage**.
   *
   * ⚠️ **Lecture UNIQUE au mount** — idem `defaultEmail`.
   */
  defaultPhoneE164?: string | null;

  /**
   * Erreur OAuth retournée dans l'URL de login. Elle est affichée par
   * le flow OAuth, qui reste monté uniquement tant que le login n'est
   * pas en transition.
   */
  oauthError?: string | null;

  /**
   * Provider concerné par l'erreur OAuth, transmis depuis
   * `?oauth_provider=`.
   */
  oauthProvider?: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow de login complet.
 *
 * @example Login générique — pas d'erreur initiale
 *   ```tsx
 *   // app/[locale]/(auth)/login/page.tsx
 *   <LoginFlow />
 *   ```
 *
 * @example Login générique — erreur passée en URL
 *   ```tsx
 *   // URL: /login?error=Session+expir%C3%A9e
 *   <LoginFlow initialError="Session expirée" />
 *   ```
 *
 * @example Login org-scoped — notice de reset
 *   ```tsx
 *   // URL: /login/acme-cm?reset=1
 *   <LoginFlow
 *     organization={org}
 *     initialNotice="Mot de passe mis à jour, reconnectez-vous"
 *   />
 *   ```
 *
 * @example Retour verify-contact (email) — notice + prefill email
 *   ```tsx
 *   // URL: /login?email=amina@example.cm&verified=1&resend=0
 *   <LoginFlow
 *     defaultEmail="amina@example.cm"
 *     initialNotice="Votre compte a été activé. Connectez-vous pour continuer."
 *   />
 *   // → canal 'email' sélectionné, champ pré-rempli, notice verte affichée
 *   ```
 *
 * @example Retour verify-contact (phone) — notice + prefill téléphone
 *   ```tsx
 *   // URL: /login?phone=%2B237655000000&verified=1&resend=0
 *   <LoginFlow
 *     defaultPhoneE164="+237655000000"
 *     initialNotice="Votre compte a été activé. Connectez-vous pour continuer."
 *   />
 *   // → canal 'phone' sélectionné, champ pré-rempli, notice verte affichée
 *   ```
 *
 * @example Login org-scoped + prefill + notice
 *   ```tsx
 *   // URL: /login/acme-cm?email=amina@example.cm&verified=1
 *   <LoginFlow
 *     organization={org}
 *     defaultEmail="amina@example.cm"
 *     initialNotice="Votre compte a été activé. Connectez-vous pour continuer."
 *   />
 *   ```
 */
export function LoginFlow({
  organization,
  organizationSlug,
  initialError = null,
  initialNotice = null,
  offerMfaEnrollmentAfterLogin = false,
  defaultEmail,
  defaultPhoneE164,
  oauthError = null,
  oauthProvider = null,
}: LoginFlowProps) {
  const router = useRouter();
  const setAuthSuccessMode = useAuthSplitLayoutSuccessMode();
  const locale = useLocale();
  const apiErrorsT = useTranslations('apiErrors');
  const transitionsT = useTranslations('common.authTransitions');
  const resolvedOrganizationSlug = organization?.slug ?? organizationSlug;
  const scopedLoginPath = resolvedOrganizationSlug
    ? `/login/${encodeURIComponent(resolvedOrganizationSlug)}`
    : '/login';
  const organizationTheme = useOrganizationTheme(organization?.theme);

  // ══════════════════════════════════════════════════════════════════════════
  // STATE — initialisé depuis les props (URL)
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **`useState(initialError)`** — l'état démarre avec la valeur
  //    passée par la page. Après le premier mount, `initialError`
  //    n'est PLUS lu (React ne synchronise pas les props vers l'état
  //    sans `useEffect`). C'est VOULU : le flow ne doit PAS écraser
  //    l'erreur courante si la prop change sans navigation (rare).
  //
  // ⚠️ **Sur submit → clear** — l'utilisateur qui retente sa chance
  //    efface l'erreur initiale. Sinon elle resterait collée au form
  //    jusqu'à un changement d'URL (confus).
  //
  // ⚠️ **`defaultEmail` / `defaultPhoneE164` NE SONT PAS dans le
  //    state du flow** — ils sont transmis TELS QUELS au `LoginForm`
  //    qui fait son propre lazy init (`useState(() => …)`). Le flow
  //    n'a pas besoin de les tracker ; un re-render du flow avec
  //    des props changées ne remonterait PAS le form (React préserve
  //    l'instance), donc les valeurs utilisateur sont préservées.
  const [error, setError] = useState<FormAlertValue>(initialError);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [transitionMessage, setTransitionMessage] = useState<string | null>(null);
  const [successStage, setSuccessStage] = useState<AuthSuccessStage | null>(null);
  const [onboarding, setOnboarding] = useState<LoginWithOrganizationResponse | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const joinOrganization = useJoinOrganization();
  const onboardingT = useTranslations('auth.login.organizationAccess');

  // ══════════════════════════════════════════════════════════════════════════
  // HOOK — useLogin (mutation + MFA handoff + redirect post-success)
  // ══════════════════════════════════════════════════════════════════════════

  const login = useLogin({
    offerMfaEnrollmentAfterLogin,
    onSuccess: (data) => {
      if ('needsOnboarding' in data && data.needsOnboarding) return;
      setSuccessStage('confirming');
      setTransitionMessage(transitionsT('loginSuccess'));
    },
    onNeedsOnboarding: (data) => {
      setAuthSuccessMode(false);
      setSuccessStage(null);
      setTransitionMessage(null);
      setJoinError(null);
      setOnboarding(data);
    },
    onRedirectDelayStarted: () => {
      setSuccessStage('redirecting');
    },
    /**
     * Sur erreur :
     *   - **MFA requise** — `setTransitionMessage('mfaRequired')` +
     *     le hook redirige vers `/mfa?token=`. Pas d'erreur affichée.
     *   - **Pending verification** — `setTransitionMessage('accountActivationRequired')`
     *     + le hook redirige vers `/verify?...`. Pas d'erreur affichée.
     *   - **Validation 400** — l'`ApiError` complet est transmis si
     *     `problem.errors[]` existe (rendu par champ), sinon message
     *     générique `apiErrors.requestNotProcessed`.
     *   - **Erreurs serveur (5xx)** — copie de disponibilité ou d'erreur générique
     *     (message générique localisé).
     *   - **Identifiants invalides** — code transmis pour traduction
     *     par le form (message contextualisé au canal actif).
     *   - **Autres erreurs** — message inline via `<FormAlert>`.
     *     Remplace l'état courant (y compris `initialError`).
     */
    onError: (err) => {
      setAuthSuccessMode(false);
      setSuccessStage(null);
      setTransitionMessage(null);
      const apiErr = toApiError(err);
      const code = getErrorCode(apiErr);

      // MFA — le hook redirige, on affiche le transition status.
      if (code === ErrorCode.AUTH_MFA_REQUIRED) {
        if (apiErr.problem.challengeToken) {
          setTransitionMessage(transitionsT('mfaRequired'));
        }
        return;
      }

      // Pending verification — le hook redirige vers /verify.
      if (code === ErrorCode.AUTH_PENDING_VERIFICATION) {
        const hasPendingContact =
          ('email' in apiErr.problem && typeof apiErr.problem.email === 'string') ||
          ('phoneE164' in apiErr.problem && typeof apiErr.problem.phoneE164 === 'string');
        if (hasPendingContact) {
          setTransitionMessage(transitionsT('accountActivationRequired'));
        }
        return;
      }

      // Ne pas afficher de titre HTTP générique, souvent anglais.
      if (apiErr.status >= 500) {
        const messageKey = getHttpErrorMessageKey(apiErr);
        setError(
          apiErrorsT(
            messageKey === 'databaseUnavailable'
              ? 'databaseUnavailable'
              : messageKey === 'serviceUnavailable'
                ? 'serviceUnavailable'
                : 'unexpectedError',
          ),
        );
      } else if (apiErr.status === 400) {
        setError(apiErr.problem.errors?.length ? apiErr : apiErrorsT('requestNotProcessed'));
      } else if (code === ErrorCode.AUTH_PASSWORD_LOGIN_UNAVAILABLE) {
        setError(code);
      } else if (code === ErrorCode.AUTH_INVALID_CREDENTIALS) {
        setError(code);
      } else {
        setError(getErrorMessage(apiErr));
      }
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // HANDLERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Soumission du form — reset erreur + notice + transition, appelle la
   * mutation.
   *
   * ⚠️ **`orgSlug` conditionnel** — passé UNIQUEMENT si `organization`
   *    est présent (login org-scoped). Le hook choisit alors
   *    `authApi.loginByOrg(orgSlug, body)` au lieu de `authApi.login(body)`.
   *
   * ⚠️ **`setError(null)` + `setNotice(null)` + `setTransitionMessage(null)`**
   *    — efface les messages d'URL ET tout transition status résiduel.
   *    L'utilisateur retente, on ne veut pas garder un message
   *    potentiellement obsolète pendant la nouvelle requête.
   *
   * ⚠️ **`useCallback` avec `[login, organization]`** — `login` est
   *    stable (retourné par `useLogin` qui mémoïse), `organization`
   *    change rarement (une fois au mount). Pas de re-création du
   *    handler à chaque render.
   */
  const handleSubmit = useCallback(
    (values: LoginFormValues) => {
      setError(null);
      setNotice(null);
      setAuthSuccessMode(false);
      setSuccessStage(null);
      setTransitionMessage(null);
      login.mutate({
        ...values,
        ...(resolvedOrganizationSlug ? { orgSlug: resolvedOrganizationSlug } : {}),
      });
    },
    [login, resolvedOrganizationSlug, setAuthSuccessMode, setSuccessStage],
  );

  /**
   * Dismiss de l'erreur — vide l'état ET nettoie `?error=` de l'URL.
   *
   * ⚠️ **`history.replaceState`** (pas `router.replace`) — on ne veut
   *    PAS déclencher une navigation Next.js (re-render, re-fetch). Le
   *    but est uniquement de retirer le param de l'URL courante pour
   *    qu'un reload ne le réaffiche pas.
   *
   * ⚠️ **Préserve les autres params** — `?reset=`, `?verified=`,
   *    `?email=`, `?phone=` restent intacts (seul `error` est
   *    supprimé). Ces params sont des notices informatives qu'on
   *    VEUT garder (voir JSDoc d'en-tête).
   *
   * ⚠️ **Ne nettoie PAS `?reset=` / `?verified=`** — le clic sur le
   *    `X` d'une bannière SUCCÈS n'est pas exposé par `LoginForm`
   *    (les notices succès n'ont pas de bouton dismiss). Seules les
   *    erreurs sont dismissables.
   */
  const handleDismissError = useCallback(() => {
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('error');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);

  /**
   * « Mot de passe oublié ? » — redirige vers `/password/forgot` en
   * préservant le contact actuellement sélectionné si l'utilisateur
   * l'avait déjà saisi.
   *
   * ⚠️ **`?email=` ou `?phone=` optionnel** — le flow de récupération
   *    initialise le canal et le champ depuis le paramètre
   *    correspondant. Si l'utilisateur n'avait rien saisi, pas de
   *    param (le formulaire forgot démarre vide).
   *
   * ⚠️ **`org` conservé dans la query string** — la recherche du compte
   *    reste globale, mais l'utilisateur garde l'identité du portail
   *    et revient au login de la même organisation après la récupération.
   */
  const handleForgotPassword = useCallback(
    (contact: { email?: string; phoneE164?: string }) => {
      const params = new URLSearchParams();
      if (contact.email) params.set('email', contact.email);
      if (contact.phoneE164) params.set('phone', contact.phoneE164);
      if (resolvedOrganizationSlug) params.set('org', resolvedOrganizationSlug);
      const query = params.toString();
      router.push(`/password/forgot${query ? `?${query}` : ''}`);
    },
    [resolvedOrganizationSlug, router],
  );

  const handleJoinOrganization = useCallback(async () => {
    setJoinError(null);
    setSuccessStage('confirming');
    setTransitionMessage(transitionsT('loginSuccess'));
    try {
      await joinOrganization.mutateAsync();
      setOnboarding(null);
      let homePath = scopedLoginPath;
      try {
        homePath = (await fetchAuthenticatedHomePath(locale)) ?? scopedLoginPath;
      } catch (cause) {
        console.error('Unable to resolve the authenticated home after portal linking.', cause);
      }
      setSuccessStage('redirecting');
      await waitForAuthSuccessRedirect();
      router.replace(homePath);
    } catch (cause) {
      console.error('Unable to join the organization portal after confirmation.', cause);
      setAuthSuccessMode(false);
      setSuccessStage(null);
      setTransitionMessage(null);
      setJoinError(onboardingT('joinFailure'));
    }
  }, [
    joinOrganization,
    locale,
    onboardingT,
    router,
    scopedLoginPath,
    setAuthSuccessMode,
    setJoinError,
    setOnboarding,
    setSuccessStage,
    transitionsT,
  ]);

  const handleCloseOnboarding = useCallback(
    async (open: boolean) => {
      if (open || joinOrganization.isPending) return;
      setJoinError(null);
      setOnboarding(null);
      setSuccessStage('confirming');
      setTransitionMessage(transitionsT('loginSuccess'));
      let homePath = scopedLoginPath;
      try {
        homePath = (await fetchAuthenticatedHomePath(locale)) ?? scopedLoginPath;
      } catch (cause) {
        console.error('Unable to resolve the authenticated home after portal login.', cause);
      }
      setSuccessStage('redirecting');
      await waitForAuthSuccessRedirect();
      router.replace(homePath);
    },
    [
      joinOrganization.isPending,
      locale,
      router,
      scopedLoginPath,
      setJoinError,
      setOnboarding,
      setSuccessStage,
      transitionsT,
    ],
  );

  // ══════════════════════════════════════════════════════════════════════════
  // RENDU
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **Layout `gap-8`** — empile le formulaire et les boutons OAuth
  //    avec le même espacement qu'avant leur regroupement dans ce flow.
  //
  // ⚠️ **Transition OU flows de login, jamais les deux** — pendant une
  //    transition (MFA, vérification ou succès), le formulaire et OAuth
  //    sont masqués pour éviter les actions concurrentes.
  //
  // ⚠️ **`defaultEmail` / `defaultPhoneE164` passés TELS QUELS** —
  //    pas de transformation dans le flow. Le `LoginForm` fait son
  //    propre `trim()` + lazy init (`useState(() => …)`). Si le flow
  //    re-render (sans remount du form), ces props ne sont pas
  //    réévaluées — la saisie utilisateur est préservée.
  return (
    <div className="flex flex-col gap-8">
      <AnimatePresence
        mode="wait"
        initial={false}
        onExitComplete={() => {
          if (successStage) setAuthSuccessMode(true);
        }}
      >
        {transitionMessage ? (
          successStage ? (
            <AuthSuccessTimeline key="success-transition" stage={successStage} />
          ) : (
            <FormTransitionStatus key="transition" label={transitionMessage} variant="default" />
          )
        ) : (
          <>
            <div className="flex flex-col gap-4">
              <LoginForm
                organization={organization}
                organizationSlug={resolvedOrganizationSlug}
                onSubmit={handleSubmit}
                isPending={login.isPending}
                error={error}
                notice={notice}
                defaultEmail={defaultEmail}
                defaultPhoneE164={defaultPhoneE164}
                onDismiss={handleDismissError}
                onForgotPassword={handleForgotPassword}
              />
            </div>
            <OAuthFlow
              organization={organization}
              organizationSlug={resolvedOrganizationSlug}
              oauthError={oauthError}
              oauthProvider={oauthProvider}
            />
          </>
        )}
      </AnimatePresence>
      <OrganizationPortalOnboardingDialog
        onboarding={onboarding}
        onOpenChange={handleCloseOnboarding}
        onConfirm={handleJoinOrganization}
        isJoining={joinOrganization.isPending}
        joinError={joinError}
        organizationTheme={organizationTheme}
      />
    </div>
  );
}

LoginFlow.displayName = 'LoginFlow';
