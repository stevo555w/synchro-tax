/**
 * Rôle : Page publique de vérification de contact (`/verify`) — accepte
 * soit le token HMAC du lien email signup, soit le code OTP. Server
 * Component — le token est traité sans session ; le flow OTP conserve
 * son redirect si une session est déjà active.
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'Verify' })` :
 *   - `title: 'Vérification du contact — GUC'`
 *   - `description` — lue depuis
 *     `auth.Verify.metadata.description`
 *   - `robots: { index: false }` — pas d'indexation SEO
 *
 * ⚠️ **Session déjà active** — les visites OTP sont redirigées côté
 *    client après le rendu. Un lien `?token=` reste traitable même si
 *    l'utilisateur est connecté, car il constitue la preuve d'identité.
 *
 * ⚠️ **`?org=slug` → lookup REST (optionnel)** — si le register était
 *    org-scoped, la page fetch `PublicOrganizationLookup` pour le
 *    branding (logo + displayName dans le header du form). Si le
 *    lookup échoue (slug obsolète, réseau, org non publiée), on
 *    CONTINUE sans branding — pas de `notFound()`. L'utilisateur DOIT
 *    pouvoir vérifier son contact même si le branding org a un souci
 *    (la vérification ne dépend PAS de l'org).
 *
 * ⚠️ **`?token=` — vérification par lien public** — le token est
 *    transmis à `VerifyLinkFlow`, qui appelle
 *    `POST /v1/auth/verify/link` sans session.
 *
 * ⚠️ **Query params et reprise du flow** — `email`, `phone`, `next`,
 *    `from`, `org`, `watch_id` et les échéances sont transmis au flow.
 *    Il les enregistre dans `sessionStorage` pour préserver l'étape
 *    au rechargement; une session existante n'est réutilisée que si
 *    ses contacts correspondent à ceux de l'URL.
 *
 * ⚠️ **`?from=login`** — flag posé par `use-login.onError` quand
 *    le compte est `pending_verification` (utilisateur existant
 *    qui a essayé de se connecter sans activer son compte). Le
 *    flow adapte son header (« Activez votre compte » + eyebrow
 *    « Activation requise ») au lieu de « Vérifiez votre compte ».
 *
 * ⚠️ **`?resend_at=<iso>`** — timestamp ISO 8601 du prochain
 *    renvoi autorisé (calculé backend comme `challenge.createdAt
 *    + 60s`). Utilisé UNIQUEMENT en fallback URL (pas de session
 *    storage) pour initialiser le countdown « Renvoyer » à la
 *    bonne valeur. Si le cooldown est déjà passé, le bouton est
 *    immédiatement actif.
 *
 * ⚠️ **Pas de `<Suspense>`** — `searchParams` est une prop Server
 *    Component, résolue au rendu. Aucun hook client
 *    `useSearchParams()` dans la chaîne.
 *
 * ⚠️ **Back button `← Retour`** — `backHref="/register"` fourni au
 *    split → l'utilisateur peut revenir à l'inscription s'il s'est
 *    trompé d'email/téléphone (pour redemander un code à la bonne
 *    adresse). Ce chemin est VISIBLE sans attendre l'expiration du
 *    code (10 min).
 *
 * ⚠️ **`variant="verify"`** — influence le contenu du carousel
 *    (témoignages adaptés au contexte « vérification de code » :
 *    sécurité, rapidité, sérieux). Aujourd'hui les témoignages sont
 *    partagés entre variants (extensible côté `AuthTestimonialCarousel`).
 *
 * ⚠️ **Pas de guard session storage au niveau page** — le flow
 *    enfant (`VerifyFlow`) fait LUI-MÊME la vérification stricte :
 *      - session `verify` présente → form OTP affiché ;
 *      - session absente MAIS `?email=` / `?phone=` présents →
 *        fallback URL (mode legacy) ;
 *      - ni session ni URL → `<EmptyState title="Lien invalide">`.
 *    Le guard au niveau page NE DOIT PAS dupliquer cette logique —
 *    sinon on aurait 2 redirects concurrents au mount.
 *
 * ⚠️ **`?oauth_error=` — N/A sur cette page** — pas d'OAuthFlow ici
 *    (l'utilisateur vient de s'inscrire, pas de bouton OAuth à
 *    afficher). La vérification OTP est obligatoire pour activer le
 *    compte.
 *
 * Dépend de :
 *   - `next/navigation` (`redirect`)
 *   - `next` (`Metadata`)
 *   - `@/lib/auth/organization-lookup` (`getAuthOrganizationLookup`)
 *   - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/features/auth/flows/verify-flow` (`VerifyFlow`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0024_organization_marketplace` (org context via `orgSlug`)
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { VerifyLinkFlow } from '@/features/auth/flows/verify-link-flow';
import { VerifyFlow } from '@/features/auth/flows/verify-flow';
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
  /** `{ locale }` — segment `[locale]` de l'URL. */
  params: Promise<{ locale: string }>;
  /** Query string de l'URL (`?token=`, `?email=`, `?phone=`, `?org=`). */
  searchParams: Promise<{
    /** Token public signup à usage unique. */
    token?: string | string[];
    /** Reprendre le parcours mot de passe oublié après vérification. */
    next?: string;
    /** Email ciblé (fallback URL — voir JSDoc en-tête). */
    email?: string;
    /** Téléphone E.164 ciblé (fallback URL). */
    phone?: string;
    /** Slug d'organisation pour le branding (optionnel). */
    org?: string;
    /**
     * Flag posé par `use-login` quand le compte est `pending_verification`.
     * Si `'login'`, le form adapte son header (« Activez votre compte »
     * au lieu de « Vérifiez votre compte »).
     *
     * ⚠️ **Vient UNIQUEMENT de `use-login.onError`** — le flow register
     *    ne pose PAS ce flag.
     */
    from?: string;
    /** Marque une demande de code persistée qui attend encore son envoi. */
    delivery?: string;
    /**
     * ISO 8601 — cooldown initial du bouton « Renvoyer » (calculé côté
     * backend comme `challenge.createdAt + 60s`). Passé au flow qui
     * l'utilise UNIQUEMENT en fallback URL (pas de session storage).
     *
     * ⚠️ **Vient de `use-login.onError`** — permet au bouton
     *    « Renvoyer » d'être immédiatement actif si le cooldown est
     *    déjà écoulé (code envoyé il y a > 60s), ou grisé si trop
     *    récent (code envoyé il y a < 60s).
     */
    resend_at?: string;
    /** ISO 8601 — expiration exacte du challenge de vérification. */
    expires_at?: string;
    /** UUID opaque pour écouter une validation par lien sur un autre appareil. */
    watch_id?: string | string[];
  }>;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/verify` — titre « Vérification du contact —
 * GUC », pas d'indexation SEO.
 *
 * ⚠️ **PAS de `organization` passé** — contrairement à
 *    `/login/<slug>` et `/register/<slug>`, cette page n'est PAS
 *    org-scoped. Un `?org=slug` peut être présent (contexte de
 *    register org-scoped), mais la vérification reste user-scoped :
 *    le titre générique « Vérification du contact — GUC » est
 *    préférable à « Acme Enterprise — Vérification du contact — GUC »
 *    (qui suggérerait une page org dédiée).
 *
 *    Si tu veux un titre org-brandé, ajoute `organization` après un
 *    lookup dans `generateMetadata` (avec `React.cache()` pour
 *    dédupliquer avec la page).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'verify',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function VerifyPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const { token, email, phone, org, from, delivery, resend_at, expires_at, next, watch_id } =
    await searchParams;
  const linkWatchIds = Array.isArray(watch_id) ? watch_id : watch_id ? [watch_id] : [];
  const returnToPasswordReset = next === 'password-reset';
  const { organization, unavailable } = org
    ? await getAuthOrganizationLookup(org, locale as Locale)
    : { organization: null, unavailable: false };

  // ── Le lien token est public même si le navigateur a une session ────
  const hasTokenParam = token !== undefined;
  if (hasTokenParam) {
    const linkToken = typeof token === 'string' ? token : '';
    const resetContact = email
      ? new URLSearchParams({ email })
      : phone
        ? new URLSearchParams({ phone })
        : null;
    if (org) resetContact?.set('org', org);
    const resetHref = resetContact
      ? `/password/forgot?${resetContact.toString()}`
      : '/password/forgot';
    return (
      <AuthSplitLayout
        variant="verify"
        organization={organization ?? undefined}
        organizationSlug={org}
        backendUnavailable={unavailable}
        backHref={returnToPasswordReset ? resetHref : '/login'}
      >
        <VerifyLinkFlow
          token={linkToken}
          returnToPasswordReset={returnToPasswordReset}
          organizationSlug={org}
          email={email}
          phoneE164={phone}
        />
      </AuthSplitLayout>
    );
  }

  // ── Organisation (si org-scoped) — branding best-effort ──────────────
  const fromLogin = from === 'login';
  const resetContact = email
    ? new URLSearchParams({ email })
    : phone
      ? new URLSearchParams({ phone })
      : null;
  if (org) resetContact?.set('org', org);
  const resetHref = resetContact
    ? `/password/forgot?${resetContact.toString()}`
    : '/password/forgot';

  // ── Rendu ─────────────────────────────────────────────────────────
  //
  // ⚠️ **Guard session storage délégué au flow** — `VerifyFlow`
  //    vérifie `readChallengeSession('verify')` en priorité,
  //    puis fallback URL (`email`/`phone`), puis `<EmptyState>` si
  //    les deux absents. Ne PAS dupliquer ce guard ici.
  //
  // ⚠️ **`backHref="/register"`** — l'utilisateur peut revenir à
  //    l'inscription pour corriger son email/téléphone. Lien VISIBLE
  //    immédiatement, sans attendre l'expiration du code (10 min).
  return (
    <AuthSplitLayout
      variant="verify"
      organization={organization ?? undefined}
      organizationSlug={org}
      backendUnavailable={unavailable}
      backHref={returnToPasswordReset ? resetHref : '/register'}
    >
      <VerifyFlow
        email={email}
        phoneE164={phone}
        organization={organization ?? undefined}
        organizationSlug={org}
        fromLogin={fromLogin}
        deliveryQueued={delivery === 'queued'}
        deliveryFailed={delivery === 'failed'}
        returnToPasswordReset={returnToPasswordReset}
        initialResendAt={resend_at}
        initialExpiresAt={expires_at}
        linkWatchIds={linkWatchIds}
      />
    </AuthSplitLayout>
  );
}
