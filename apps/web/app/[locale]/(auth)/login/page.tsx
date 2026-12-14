/**
 * Rôle : Page de login **générique** (`/login`). Server Component —
 * gère le redirect `?org=` vers le login
 * org-scoped, puis rend `<AuthSplitLayout variant="login">`
 * contenant un `<LoginFlow>` qui coordonne formulaire et OAuth pendant
 * les transitions.
 *
 * **Sources d'erreurs / notices / prefill (toutes lues côté Server)** :
 *
 *   - **`?error=<message>`** — message d'erreur URL-encodé (session
 *     expirée, BFF en échec, etc.). Décodé par Next.js, transmis à
 *     `<LoginFlow initialError={error} />` (bannière `destructive`
 *     dans le form).
 *
 *   - **`?oauth_error=<code>`** — code d'erreur du callback OAuth.
 *     Passé à `<LoginFlow oauthError={code} />`.
 *
 *   - **`?reset=1`** — flag post password-reset. Traduit
 *     `auth.login.resetSuccess` → « Mot de passe mis à jour,
 *     reconnectez-vous ».
 *
 *   - **`?verified=1`** — flag post verify-contact (signup OTP
 *     réussi). Traduit `auth.login.verifiedNotice` → « Votre compte
 *     a été activé. Connectez-vous pour continuer. ». **Priorité 1**
 *     sur `contact_changed` et `reset` (l'activation de compte est
 *     l'événement le plus significatif).
 *
 *   - **`?contact_changed=email`** — flag post contact-change réussi
 *     (le contact a été modifié par le flow verify-contact-change).
 *     Traduit `auth.login.channelChangedEmail` → « Votre adresse
 *     e-mail a été modifiée. Connectez-vous avec la nouvelle
 *     adresse. ». **Priorité 2**.
 *
 *   - **`?contact_changed=phone`** — idem pour le téléphone.
 *     Traduit `auth.login.channelChangedPhone` → « Votre numéro de
 *     téléphone a été modifié. Connectez-vous avec le nouveau
 *     numéro. ». **Priorité 2** (exclusif avec `contact_changed=email`).
 *
 *   - **`?email=<adresse>`** — contact email à pré-remplir. Provient
 *     des redirects post-verify (`useVerify`,
 *     `useVerifyContactLink`) pour éviter à l'utilisateur de
 *     retaper son email.
 *
 *   - **`?phone=<E.164>`** — contact téléphone à pré-remplir (idem).
 *
 *   - **`?org=<slug>`** — organisation cible pour login org-scoped.
 *     La page NE REND PAS le login générique dans ce cas — elle
 *     **redirige** (`redirect()` serveur, 307) vers
 *     `/[locale]/login/<slug>?...` en préservant TOUS les autres
 *     flags. Cohérent avec la règle « redirect serveur AVANT le
 *     premier render React ».
 *
 * **Priorité de `initialNotice`** (une seule notice affichée, la plus
 * significative gagne) :
 *
 *   1. `verified === '1'` → `verifiedNotice`
 *   2. `contact_changed === 'email'` → `channelChangedEmail`
 *   3. `contact_changed === 'phone'` → `channelChangedPhone`
 *   4. `reset === '1'` → `resetSuccess`
 *   5. sinon → `null`
 *
 * ⚠️ **Redirect `?org=` — TOUS les flags préservés** — l'URL
 *    `/[locale]/login/<slug>` reçoit les mêmes `error`,
 *    `oauth_error`, `oauth_provider`, `reset`, `verified`,
 *    `contact_changed`, `email`, `phone`. Sans ça, l'utilisateur qui arrive sur
 *    `/login?org=acme&verified=1&email=x` perdrait la notice et le
 *    prefill après redirect. Bug silencieux impossible à déboguer
 *    côté client.
 *
 * ⚠️ **Ordre des vérifications** — session AVANT org (si déjà
 *    connecté, `org` n'a plus d'importance). Redirect org AVANT
 *    `getTranslations` (on ne traduit pas ce qu'on ne rend pas).
 *
 * ⚠️ **`initialNotice` — traduit côté Server** — la page utilise
 *    `getTranslations()` (Server Component) pour résoudre les clés
 *    i18n. Le flow reçoit une chaîne FINALE, pas un code. Si une clé
 *    manque en EN, c'est une erreur de déploiement (build fail), pas
 *    un silence runtime.
 *
 * ⚠️ **Pas de `bg-card` / padding / `min-h-svh`** — `<AuthSplitLayout>`
 *    fournit `bg-card rounded-2xl p-6 lg:p-8` + `bg-muted/30 flex-1
 *    p-3 lg:p-4`. La page est VIDE en chrome. Un `bg-card` ici
 *    créerait une double card dans le split.
 *
 * ⚠️ **Pas de `<Suspense>`** — `searchParams` est une prop Server
 *    Component, résolue au rendu. Aucun `useSearchParams()` client.
 *
 * ⚠️ **Layout — flows coordonnés** — le `<LoginFlow>` orchestre le
 *    formulaire et les boutons OAuth, et masque les deux pendant un
 *    état de transition post-soumission.
 *
 * ⚠️ **Prefill indépendant de la notice** — `?email=` + `?verified=1`
 *    fonctionnent ensemble : l'utilisateur arrive sur le form avec
 *    son email déjà rempli ET une bannière verte lui confirmant
 *    l'activation. Pas de couplage (le prefill marche aussi SANS
 *    notice, ex. `?email=x` seul).
 *
 * Dépend de :
 *   - `next/navigation` (`redirect`)
 *   - `next` (`Metadata`)
 *   - `next-intl/server` (`getTranslations` — notice)
 *   - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/features/auth/flows/{login-flow,oauth-flow}`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0024_organization_marketplace` (login org-scoped)
 */

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { LoginFlow } from '@/features/auth/flows/login-flow';
import { generateAuthMetadata } from '@/lib/seo/auth-metadata';
import type { Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props des fonctions Next.js de cette page.
 */
interface PageProps {
  /** `{ locale }` — segment `[locale]` de l'URL. */
  params: Promise<{ locale: string }>;

  /**
   * Query string de l'URL — TOUS les flags lus par la page.
   *
   * ⚠️ **Tous optionnels** — une URL propre (`/login`) donne 8
   *    `undefined`, le rendu est un login vierge.
   */
  searchParams: Promise<{
    /** Message d'erreur URL-encodé (déjà décodé par Next.js). */
    error?: string;
    /** Code d'erreur OAuth retourné par le callback BFF. */
    oauth_error?: string;
    /** Provider OAuth concerné par l'erreur. */
    oauth_provider?: string;
    /** Flag `reset=1` — notice post password-reset. */
    reset?: string;
    /** Flag `verified=1` — notice post verify-contact (signup OTP). */
    verified?: string;
    /** Flag `contact_changed=email|phone` — notice post contact-change. */
    contact_changed?: string;
    /** Email à pré-remplir dans le formulaire (canal email). */
    email?: string;
    /** Téléphone E.164 à pré-remplir dans le formulaire (canal phone). */
    phone?: string;
    /** Slug d'organisation cible → redirect vers `/login/<slug>`. */
    org?: string;
  }>;
}

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/login` — titre « Connexion — GUC », pas
 * d'indexation SEO.
 *
 * ⚠️ **Aucune lecture des `searchParams`** — la metadata est
 *    IDENTIQUE pour toutes les variantes d'URL (`?error=`, `?reset=`,
 *    etc.). Les flags sont purement présentationnels (notice/error
 *    dans le form), pas du contenu SEO. `robots: { index: false }`
 *    posé par `generateAuthMetadata` de toute façon.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'login',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function LoginPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const {
    error,
    oauth_error,
    oauth_provider,
    reset,
    verified,
    contact_changed,
    email,
    phone,
    org,
  } = await searchParams;

  // ══════════════════════════════════════════════════════════════════════════
  // `?org=` présent → redirect org-scoped en PRÉSERVANT tous les flags
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **Redirect serveur** (`redirect()`) — pas de `router.replace()`
  //    client. La navigation est faite AVANT le premier render React,
  //    pas de flash de login générique puis bascule org.
  //
  // ⚠️ **TOUS les flags préservés** — sinon un utilisateur qui arrive
  //    sur `/login?org=acme&verified=1&email=x` perdrait la notice et
  //    le prefill après redirect. La page org-scoped re-litra
  //    exactement les mêmes params.
  //
  // ⚠️ **`encodeURIComponent(org)`** — un slug avec caractères
  //    spéciaux (rare mais possible) est correctement encodé dans le
  //    path. `URLSearchParams.toString()` encode déjà les values de
  //    query.
  if (org) {
    const qs = new URLSearchParams();
    if (error) qs.set('error', error);
    if (oauth_error) qs.set('oauth_error', oauth_error);
    if (oauth_provider) qs.set('oauth_provider', oauth_provider);
    if (reset) qs.set('reset', reset);
    if (verified) qs.set('verified', verified);
    if (contact_changed) qs.set('contact_changed', contact_changed);
    if (email) qs.set('email', email);
    if (phone) qs.set('phone', phone);
    const query = qs.toString();
    redirect(`/${locale}/login/${encodeURIComponent(org)}${query ? `?${query}` : ''}`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Notice (server-side, traduite) — priorité multi-cas
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **Une seule notice** — l'événement le plus significatif gagne :
  //      1. `verified=1` (activation de compte) ;
  //      2. `contact_changed=email|phone` (contact modifié) ;
  //      3. `reset=1` (mot de passe réinitialisé).
  //
  //    Un utilisateur qui a fait verify-contact PUIS password-reset
  //    (rare mais possible) verra `verifiedNotice` — c'est cohérent,
  //    l'activation est plus récente dans le flow.
  const t = await getTranslations({
    locale: locale as Locale,
    namespace: 'auth.login',
  });

  const initialNotice =
    verified === '1'
      ? t('verifiedNotice')
      : contact_changed === 'email'
        ? t('channelChangedEmail')
        : contact_changed === 'phone'
          ? t('channelChangedPhone')
          : reset === '1'
            ? t('resetSuccess')
            : null;

  // ══════════════════════════════════════════════════════════════════════════
  // Rendu
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **`initialEmail` / `initialPhoneE164`** — passés TELS QUELS
  //    (`null` si absents). Le `LoginFlow` les transmet au `LoginForm`
  //    qui fait son propre `trim()` + lazy init (`useState(() => …)`).
  //    Pas de transformation ici.
  //
  // ⚠️ **Props de LoginFlow** — le flow coordonne le formulaire et les
  //    boutons OAuth pour pouvoir les masquer ensemble pendant la transition.
  return (
    <AuthSplitLayout variant="login">
      <LoginFlow
        initialError={error ?? null}
        initialNotice={initialNotice}
        offerMfaEnrollmentAfterLogin={verified === '1'}
        defaultEmail={email ?? null}
        defaultPhoneE164={phone ?? null}
        oauthError={oauth_error ?? null}
        oauthProvider={oauth_provider ?? null}
      />
    </AuthSplitLayout>
  );
}
