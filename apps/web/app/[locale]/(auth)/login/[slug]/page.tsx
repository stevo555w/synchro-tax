/**
 * Rôle : Page de login **org-scoped** (`/login/<slug>`). Charge
 * l'organisation via `GET /v1/organizations/marketplace/:slug/lookup`,
 * puis rend `<AuthSplitLayout variant="login" organization={org}
 * organizationSlug={slug}>` contenant un `<LoginFlow organization={org} />`
 * qui coordonne le formulaire et OAuth pendant les transitions.
 *
 * **Sources d'erreurs / notices / prefill (identiques à `/login`)** :
 *
 *   - **`?error=<message>`** — message d'erreur URL-encodé.
 *   - **`?oauth_error=<code>`** — code d'erreur OAuth.
 *   - **`?reset=1`** — notice post password-reset.
 *   - **`?verified=1`** — notice post verify-contact (signup OTP).
 *   - **`?contact_changed=email|phone`** — notice post contact-change.
 *   - **`?email=<adresse>`** — prefill email.
 *   - **`?phone=<E.164>`** — prefill téléphone.
 *
 * ⚠️ **PAS de `?org=` ici** — le slug est DÉJÀ dans le path. Un
 *    `?org=autre-slug` est ignoré (le path fait foi, pas de redirect
 *    secondaire — ce serait confus et pourrait boucler).
 *
 * **Priorité de `initialNotice`** (identique à `/login`) :
 *   1. `verified === '1'` → `verifiedNotice`
 *   2. `contact_changed === 'email'` → `channelChangedEmail`
 *   3. `contact_changed === 'phone'` → `channelChangedPhone`
 *   4. `reset === '1'` → `resetSuccess`
 *   5. sinon → `null`
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'login', organization })` :
 *   - `title: '<orgDisplayName> — Connexion — GUC'`
 *   - `description` — lue depuis `auth.login.metadata.description`
 *   - `openGraph.images` — utilise `organization.logoUrl` si présent
 *   - `robots: { index: false }` — pas d'indexation SEO
 *
 * ⚠️ **Lookup indisponible → formulaire conservé sans branding** —
 *    le formulaire reste org-scoped via le slug du chemin. Une
 *    organisation explicitement introuvable affiche
 *    `<OrganizationNotFound>` (pas `notFound()`).
 *    Un slug inconnu (faute de frappe, lien obsolète) affiche une
 *    page friendly avec un bouton « Retour au login » plutôt qu'un
 *    404 brut. Le layout `AuthSplitLayout` reste (carousel désactivé
 *    via `showCarousel={false}`) — cohérence visuelle préservée.
 *
 *    **i18n — `<OrganizationNotFound>` gère ses propres traductions**
 *    (namespace `auth.organizationNotFound`). La page NE DOIT PAS
 *    passer de `backLabel` ni de `title`/`description` traduits
 *    manuellement — le composant les résout via `useTranslations`
 *    selon la locale active. Un override est possible mais rare
 *    (cas métier spécifique).
 *
 *    **Les notices/prefill NE SONT PAS rendus** dans ce cas — un
 *    utilisateur avec un slug invalide n'a pas à voir « Votre compte
 *    a été activé » au-dessus d'une page « Organisation introuvable ».
 *    La notice est perdue, mais c'est acceptable (l'utilisateur a un
 *    problème plus grave à résoudre : le slug).
 *
 * ⚠️ **Lookup via `getAuthOrganizationLookup`** — la
 *    même requête est faite par `generateMetadata` ET par la page.
 *    Sans cache, 2 fetch HTTP identiques par navigation. Avec
 *    `React.cache()`, 1 seul fetch dédupliqué par requête.
 *
 * ⚠️ **Pas de bouton retour sur le login d'entrée** — les liens qui
 *    quitteraient le portail demandent une confirmation. Les étapes
 *    secondaires conservent le slug dans leur bouton retour.
 *
 * ⚠️ **Session déjà active** — détectée côté client après le rendu
 *    par `AuthSessionGuard`; une panne backend ne bloque pas la page.
 *
 * ⚠️ **`initialNotice` — traduit côté Server** — idem `/login`.
 *    `getTranslations()` résout les clés i18n, la chaîne finale est
 *    passée au flow.
 *
 * ⚠️ **`<Button render={<Link>}>` + `nativeButton`** — le `<Button>`
 *    global résout `nativeButton={false}` automatiquement quand
 *    `render` est fourni (voir `packages/ui/src/components/button.tsx`).
 *    Pas besoin de le passer explicitement dans le code de la page
 *    ou du composant `<OrganizationNotFound>`.
 *
 * ⚠️ **Pas de `bg-card` / padding** — le split fournit tout.
 *
 * Dépend de :
 *   - `next` (`Metadata`)
 *   - `next-intl/server` (`getTranslations`)
 *   - `@/lib/auth/organization-lookup` (`getAuthOrganizationLookup`)
 *   - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/components/common/organization-not-found` (`OrganizationNotFound`)
 *   - `@/features/auth/flows/login-flow` (`LoginFlow`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0024_organization_marketplace` (org-scoped login)
 */

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { OrganizationNotFound } from '@/components/common/organization-not-found';
import { LoginFlow } from '@/features/auth/flows/login-flow';
import { getAuthOrganizationLookup } from '@/lib/auth/organization-lookup';
import { generateAuthMetadata } from '@/lib/seo/auth-metadata';
import type { Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props des fonctions Next.js de cette page.
 */
interface PageProps {
  /** `{ locale, slug }` — segments `[locale]/[slug]` de l'URL. */
  params: Promise<{ locale: string; slug: string }>;

  /**
   * Query string de l'URL — mêmes flags que `/login`, y compris les
   * deux paramètres d'erreur OAuth, SAUF `?org=`
   * (le slug est dans le path).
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
  }>;
}

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/login/<slug>` — titre
 * `<orgDisplayName> — Connexion — GUC`, image OpenGraph = logo org
 * si présent, pas d'indexation SEO.
 *
 * ⚠️ **Aucune lecture des `searchParams`** — la metadata est
 *    IDENTIQUE pour toutes les variantes d'URL (`?error=`, etc.).
 *    Les flags sont présentationnels.
 *
 * ⚠️ **`generateAuthMetadata` gère org null** — si le lookup échoue,
 *    `organization: null` → fallback titre « Connexion — GUC » sans
 *    image OG. Pas de crash, pas d'erreur de metadata.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const { organization } = await getAuthOrganizationLookup(slug, locale as Locale);

  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'login',
    organization,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function OrgLoginPage({ params, searchParams }: PageProps) {
  const { locale, slug } = await params;
  const { error, oauth_error, oauth_provider, reset, verified, contact_changed, email, phone } =
    await searchParams;

  // ══════════════════════════════════════════════════════════════════════════
  // Organisation — lookup partagé et cache par requête
  // ══════════════════════════════════════════════════════════════════════════
  const { organization, unavailable } = await getAuthOrganizationLookup(slug, locale as Locale);

  // ══════════════════════════════════════════════════════════════════════════
  // 3. Org introuvable → fallback friendly (pas un 404 brut)
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **`<OrganizationNotFound>` gère ses propres traductions** —
  //    pas de `backLabel`/`title`/`description` passés depuis la
  //    page. Le composant résout via `useTranslations('auth.organizationNotFound')`
  //    selon la locale active. Override possible mais rare (cas
  //    métier spécifique — pas ici).
  //
  // ⚠️ **Notices/prefill NE SONT PAS rendus** — un slug invalide est
  //    plus grave qu'une notice perdue. L'utilisateur doit d'abord
  //    résoudre le slug (retour au login générique).
  if (!organization && !unavailable) {
    return (
      <AuthSplitLayout variant="login" organizationSlug={slug} showCarousel={false}>
        <OrganizationNotFound slug={slug} backHref="/login" />
      </AuthSplitLayout>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 4. Notice (server-side, traduite) — priorité multi-cas
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **Priorité STRICTEMENT identique à `/login`** — un utilisateur
  //    qui arrive sur `/login/acme?verified=1&reset=1` voit la même
  //    notice que sur `/login?verified=1&reset=1`. Pas de divergence
  //    entre les 2 pages (bug de cohérence sinon).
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
  // 5. Rendu
  // ══════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **`organization` passé au split ET au flow** — le split
  //    affiche le branding (logo, displayName, hero text), le flow
  //    utilise `organization.slug` pour le redirect post-login et
  //    `organization.countryCode` pour le PhoneInput.
  return (
    <AuthSplitLayout
      variant="login"
      organization={organization ?? undefined}
      organizationSlug={slug}
      backendUnavailable={unavailable}
    >
      <LoginFlow
        organization={organization ?? undefined}
        organizationSlug={slug}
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
