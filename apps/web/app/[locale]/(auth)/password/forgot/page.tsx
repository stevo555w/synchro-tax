/**
 * Rôle : Page « Mot de passe oublié » (`/password/forgot`). Server
 * Component — rend
 * `<ForgotPasswordFlow>` DANS `<AuthSplitLayout variant="forgot">`.
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'forgotPassword' })` :
 *   - `title: 'Mot de passe oublié — GUC'`
 *   - `description` — lue depuis `auth.forgotPassword.metadata.description`
 *   - `robots: { index: false }` — pas d'indexation SEO
 *
 * ⚠️ **Session déjà active** — détectée côté client après le rendu
 *    par `AuthSessionGuard`; une panne backend ne bloque pas la page.
 *
 * ⚠️ **Back button `← Retour`** — `backHref="/login"` fourni au
 *    split → l'utilisateur peut revenir au login s'il se souvient
 *    finalement de son mot de passe.
 *
 * ⚠️ **`?org=` optionnel** — le reset password reste global au
 *    compte, mais un slug présent active le branding, préserve le
 *    retour vers `/login/<slug>` et accompagne les autres étapes.
 *
 * ⚠️ **Pas de `<Suspense>`** — la page ne lit AUCUN `searchParams`
 *    (l'URL `/password/forgot` n'a pas de query à parser). Le flow
 *    enfant peut pré-remplir depuis `?email=` si présent, mais c'est
 *    son propre `useSearchParams()` (wrappé dans `<Suspense>` par
 *    le flow lui-même).
 *
 * ⚠️ **`variant="forgot"`** — influence le contenu du carousel
 *    (témoignages adaptés au contexte « mot de passe oublié » :
 *    empathie, sécurité, récupération rapide). Aujourd'hui les
 *    témoignages sont partagés entre variants (extensible plus
 *    tard côté `AuthTestimonialCarousel`).
 *
 * Dépend de :
 *   - `next/navigation` (`redirect`)
 *   - `next` (`Metadata`)
 * - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/features/auth/flows/forgot-password-flow`
 *     (`ForgotPasswordFlow`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { ForgotPasswordFlow } from '@/features/auth/flows/forgot-password-flow';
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
  /** Slug de portail transmis depuis un login organisationnel. */
  searchParams: Promise<{ org?: string }>;
}

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/password/forgot` — titre « Mot de passe
 * oublié — GUC », pas d'indexation SEO.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'forgotPassword',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function ForgotPasswordPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const { org } = await searchParams;

  const { organization, unavailable } = org
    ? await getAuthOrganizationLookup(org, locale as Locale)
    : { organization: null, unavailable: false };

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <AuthSplitLayout
      variant="forgot"
      organization={organization ?? undefined}
      organizationSlug={org}
      backendUnavailable={unavailable}
      backHref="/login"
    >
      <ForgotPasswordFlow organization={organization ?? undefined} />
    </AuthSplitLayout>
  );
}
