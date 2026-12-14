/**
 * Rôle : **Flow OAuth** — orchestre le `<OAuthButtons>` avec le hook
 * `useOAuthSignInWithState` (navigation browser + pending state) et
 * l'affichage de l'erreur `?oauth_error=` et `?oauth_provider=`
 * (retour du callback backend).
 *
 * **Contexte d'utilisation** — le flow est rendu par les pages login
 * et register (générique et org-scoped), EN DESSOUS du formulaire
 * email/password. Il ne remplace PAS le form — il le complète. Le
 * séparateur « ou continuer avec » du `<OAuthButtons>` crée la
 * cassure visuelle.
 *
 * **Traduction d'erreur** — le callback (`app/api/auth/callback/route.ts`)
 * redirige vers `/login?oauth_error=<code>&oauth_provider=<provider>`
 * sur échec. La page Server Component lit ces paramètres et les
 * passe au flow. Le provider est validé avant d'être traduit dans
 * le message `provider_unknown`.
 *
 * **Codes d'erreur** émis par le callback :
 *      - `no_session` — cookie absent (URL hit direct, race condition) ;
 *      - `session_invalid` — backend a rejeté le cookie (401) ;
 *      - `backend_error` — backend en panne (5xx) ;
 *      - `unexpected` — erreur réseau/JSON invalide ;
 *      - `oauth_disabled`, `provider_unknown`, `device_limit_reached`.
 *    Chacun a sa clé i18n `auth.oauth.errors.*`.
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que
 *    `login-form`** — la bannière `<FormAlert>` est wrappée dans un
 *    `<motion.div>` qui anime `height` + `marginBottom` + `opacity`
 *    + `y`. Contrairement aux forms dans des conteneurs `flex gap-X`,
 *    ce flow utilise un `marginBottom` POSITIF en `animate` (`1rem`
 *    = mb-4) qui remplace l'ancien `className="mb-4"` sur la
 *    `FormAlert`. L'animation `marginBottom: 0 → 1rem` (show) puis
 *    `1rem → 0` (exit) fait glisser les boutons OAuth en dessous.
 *    Aucun `marginBottom` négatif nécessaire (pas de `flex gap` sur
 *    le parent).
 *
 * ⚠️ **`useOAuthSignInWithState` — avec pending** — le hook retourne
 *    `{ signIn, pendingProvider }`. `signIn` déclenche la navigation
 *    browser (`window.location.href = …`). `pendingProvider` est
 *    disponible pendant la fenêtre de ~100 ms avant la navigation
 *    pour afficher un spinner sur le bouton cliqué. Le flow le
 *    passe à `<OAuthButtons>`.
 *
 * ⚠️ **`orgSlug` préservé** — si `organization` fourni (login/register
 *    org-scoped), le flow passe `{ org: organization.slug }` au
 *    hook. Le backend résout l'org et l'inclut dans le state OAuth
 *    → la session finale portera `organization_id = …` + le
 *    `needsOnboarding` applicable.
 *
 * ⚠️ **Aucun state global complexe** — pas de `useEffect` sur
 *    autre chose que la clé d'erreur. Le `dismissedError` (state
 *    local) permet de rejeter une erreur déjà fermée sans qu'elle
 *    réapparaisse au prochain render.
 *
 * ⚠️ **`oauthError` — null-safe** — si `null` ou `undefined`,
 *    aucun `<FormAlert>` n'est rendu. Si le code est inconnu (backend
 *    en avance, nouvelle erreur), aucun message n'est affiché — pas
 *    de crash, pas de clé brute.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useCallback`, `useEffect`, `useState`)
 *   - `@/components/auth/oauth-buttons` (`OAuthButtons`)
 *   - `@/components/form/form-alert` (`FormAlert`)
 *   - `@/features/auth/hooks/oauth/use-oauth`
 *     (`OAuthProvider`, `useOAuthSignInWithState`)
 *   - `@/lib/auth/last-login-method` (`clearPendingLoginMethod`,
 *     `setPendingLoginMethod`, `useLastLoginMethod`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/login/page.tsx`
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx`
 *   - `app/[locale]/(auth)/register/page.tsx`
 *   - `app/[locale]/(auth)/register/[slug]/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (`oauth_identities`)
 *   - `0024_organization_marketplace` (org scoping via `?org=`)
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import type { PublicOrganizationLookup } from '@workspace/contracts';

import { OAuthButtons } from '@/components/auth/oauth-buttons';
import { FormAlert } from '@/components/form/form-alert';
import { type OAuthProvider, useOAuthSignInWithState } from '@/features/auth/hooks/oauth/use-oauth';
import {
  clearPendingLoginMethod,
  setPendingLoginMethod,
  useLastLoginMethod,
} from '@/lib/auth/last-login-method';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<OAuthFlow>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le flow est monté
 *    dans 4 pages différentes (login/register × générique/[slug]).
 *    Chaque prop doit être auto-documentée pour que le caller sache
 *    exactement quoi passer.
 */
export interface OAuthFlowProps {
  /**
   * Organisation cible — `PublicOrganizationLookup` chargée par la
   * page Server Component quand `?org=` (ou un slug de path) est
   * présent.
   *
   * ⚠️ **Effet** — si fourni, le hook `useOAuthSignInWithState` reçoit
   *    `{ org: organization.slug }`. Le backend inclut l'org dans
   *    le state OAuth → la session finale porte
   *    `organization_id = org.id` + `needsOnboarding` si le user
   *    n'est ni staff ni client de cette org.
   *
   * ⚠️ **`undefined` = OAuth générique** — pas d'org associée, la
   *    session créée n'a pas d'`organization_id` initial.
   */
  organization?: PublicOrganizationLookup;

  /** Slug from the route, retained when lookup data is unavailable. */
  organizationSlug?: string;

  /**
   * Code d'erreur OAuth retourné par le callback backend —
   * transmis via `/login?oauth_error=<code>`.
   *
   * ⚠️ **Valeurs connues** — `no_session`, `session_invalid`,
   *    `backend_error`, `unexpected`, `oauth_disabled`,
   *    `provider_unknown`, `device_limit_reached`. Chacune a sa clé i18n
   *    `auth.oauth.errors.*` (voir `OAUTH_ERROR_KEYS`).
   *
   * ⚠️ **`null` / `undefined` = pas d'erreur** — aucun message
   *    affiché, les boutons fonctionnent normalement.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail.
   */
  oauthError?: string | null;

  /**
   * Provider concerné par l'erreur OAuth, transmis depuis
   * `?oauth_provider=`. Seuls les providers connus sont affichés.
   */
  oauthProvider?: string | null;

  /**
   * Classe CSS additionnelle sur le conteneur racine. Utile pour
   * ajuster le margin-top quand le flow est rendu après un autre
   * bloc (ex. `mt-8` après `LoginFlow`).
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mapping code OAuth → clé i18n `auth.oauth.errors.*`.
 *
 * ⚠️ **Source de vérité des codes** — doit matcher les codes émis
 *    par `app/api/auth/callback/route.ts` (constante `ERROR_CODES`
 *    ou équivalent côté route handler).
 */
const OAUTH_ERROR_KEYS = {
  no_session: 'noSession',
  session_invalid: 'sessionInvalid',
  backend_error: 'backendError',
  unexpected: 'unexpected',
  oauth_disabled: 'disabled',
  provider_unknown: 'providerUnknown',
  device_limit_reached: 'deviceLimitReached',
} as const;

type OAuthErrorKey = (typeof OAUTH_ERROR_KEYS)[keyof typeof OAUTH_ERROR_KEYS];

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow OAuth — erreur optionnelle + 3 boutons providers.
 *
 * @example Login générique (sans org)
 *   ```tsx
 *   <OAuthFlow oauthError={oauthError} />
 *   ```
 *
 * @example Login org-scoped (avec branding + org state)
 *   ```tsx
 *   <OAuthFlow organization={orgLookup} oauthError={oauthError} />
 *   ```
 */
export function OAuthFlow({
  organization,
  organizationSlug,
  oauthError,
  oauthProvider,
  className,
}: OAuthFlowProps) {
  const t = useTranslations('auth.oauth.errors');
  const providersT = useTranslations('auth.oauth');
  const { signIn, pendingProvider } = useOAuthSignInWithState();
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const lastLoginMethod = useLastLoginMethod();
  const resolvedOrganizationSlug = organization?.slug ?? organizationSlug;

  useEffect(() => {
    if (oauthError) clearPendingLoginMethod();
  }, [oauthError]);

  // ── Résolution du message d'erreur (code → clé i18n → message) ────
  const errorKey: OAuthErrorKey | null =
    oauthError && oauthError in OAUTH_ERROR_KEYS
      ? OAUTH_ERROR_KEYS[oauthError as keyof typeof OAUTH_ERROR_KEYS]
      : null;

  const providerName =
    oauthProvider === 'google' || oauthProvider === 'facebook' || oauthProvider === 'apple'
      ? providersT(`providers.${oauthProvider}`)
      : providersT('unknownProvider');
  const errorMessage =
    errorKey === 'providerUnknown'
      ? t('providerUnknown', { provider: providerName })
      : errorKey && t.has(errorKey as Parameters<typeof t>[0])
        ? t(errorKey as Parameters<typeof t>[0])
        : null;

  // ── Handler clic provider — navigation browser via hook ──────────
  //
  // ⚠️ **`org` optionnel** — si organization fourni, passé en option
  //    au hook qui l'inclut dans l'URL authorize. Sinon OAuth
  //    générique.
  const handleProviderClick = useCallback(
    (provider: OAuthProvider) => {
      setPendingLoginMethod(provider);
      signIn(provider, resolvedOrganizationSlug ? { org: resolvedOrganizationSlug } : undefined);
    },
    [signIn, resolvedOrganizationSlug],
  );

  const onDismiss = useCallback(() => {
    setDismissedError(oauthError ?? null);
    const url = new URL(window.location.href);
    url.searchParams.delete('oauth_error');
    url.searchParams.delete('oauth_provider');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [oauthError]);

  const showError = errorMessage && dismissedError !== oauthError;

  return (
    <div className={className}>
      {/* ════════════════════════════════════════════════════════════════
       *  BANNIÈRE ERREUR ANIMÉE — même pattern que login-form
       *
       *  ⚠️ **Particularité — pas de parent `flex gap`** — les boutons
       *     OAuth sont dans un `<div>` simple, sans `gap`. L'espacement
       *     entre l'alerte et les boutons est porté par `marginBottom`
       *     sur la bannière elle-même. On anime donc `marginBottom`
       *     POSITIF (0 → 1rem pendant l'entrée, 1rem → 0 pendant la
       *     sortie) au lieu d'un négatif compensatoire.
       *
       *     Sans ça (si on animait juste `height`), les boutons OAuth
       *     sauteraient instantanément à la fin du fade parce que le
       *     `mb-4` disparaîtrait avec l'unmount.
       * ════════════════════════════════════════════════════════════════ */}
      <AnimatePresence initial={false}>
        {showError && (
          <motion.div
            key="error"
            initial={{ height: 0, opacity: 0, y: -6, marginBottom: 0 }}
            animate={{ height: 'auto', opacity: 1, y: 0, marginBottom: '1rem' }}
            exit={{ height: 0, opacity: 0, y: -6, marginBottom: 0 }}
            transition={{
              height: { duration: 0.24, ease: 'easeInOut' },
              marginBottom: { duration: 0.24, ease: 'easeInOut' },
              opacity: { duration: 0.16, ease: 'easeOut' },
              y: { duration: 0.2, ease: 'easeOut' },
            }}
            className="overflow-hidden"
          >
            <FormAlert alert={errorMessage} variant="error" onDismiss={onDismiss} />
          </motion.div>
        )}
      </AnimatePresence>

      <OAuthButtons
        onProviderClick={handleProviderClick}
        pendingProvider={pendingProvider ?? undefined}
        lastUsedProvider={
          lastLoginMethod === 'google' ||
          lastLoginMethod === 'facebook' ||
          lastLoginMethod === 'apple'
            ? lastLoginMethod
            : undefined
        }
      />
    </div>
  );
}

OAuthFlow.displayName = 'OAuthFlow';
