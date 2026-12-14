/**
 * Rôle : Page d'inscription **org-scoped** (`/register/<slug>`). Charge
 * l'organisation via `GET /v1/organizations/marketplace/:slug/lookup`,
 * puis rend `<AuthSplitLayout variant="register" organization={org}
 * backHref="/login">` contenant `<RegisterFlow organization={org} />`
 * + `<OAuthFlow organization={org} />`.
 *
 * **Sources d'erreurs/notice** — mêmes que `/register` :
 *   - `?oauth_error=<code>` — code d'erreur OAuth.
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'register', organization })` :
 *   - `title: '<orgDisplayName> — Inscription — GUC'`
 *   - `description` — lue depuis `auth.register.metadata.description`
 *   - `openGraph.images` — utilise `organization.logoUrl` si présent
 *   - `robots: { index: false }` — pas d'indexation SEO
 *
 * ⚠️ **Lookup indisponible → inscription conservée sans branding** —
 *    le formulaire reste org-scoped via le slug du chemin. Une
 *    organisation explicitement introuvable affiche
 *    `<OrganizationNotFound>`. Un slug inconnu
 *    (faute de frappe, lien obsolète) affiche une page friendly avec
 *    un bouton « Retour à l'inscription » plutôt qu'un 404 brut ou un
 *    fallback debug (qui n'a sa place qu'en dev). Le layout reste
 *    (carousel désactivé via `showCarousel={false}`) — cohérence
 *    visuelle préservée.
 *
 * ⚠️ **Lookup via `getAuthOrganizationLookup`** — la
 *    même requête est faite par `generateMetadata` ET par la page.
 *    Sans cache, 2 fetch HTTP identiques par navigation. Avec
 *    `React.cache()`, 1 seul fetch dédupliqué par requête.
 *
 * ⚠️ **Back button `← Retour`** — `backHref="/login"` revient au
 *    login de la même organisation ; le layout ajoute le slug au path.
 *
 * ⚠️ **Session déjà active** — détectée côté client après le rendu
 *    par `AuthSessionGuard`; une panne backend ne bloque pas la page.
 *
 * ⚠️ **`oauth_error` dans `searchParams`, PAS `params`** — la version
 *    précédente avait `oauth_error` dans `params` (bug — TypeScript
 *    ne le détectait pas car `params` était typé large). Corrigé ici.
 *
 * ⚠️ **Pas de `bg-card` / padding / `min-h-svh`** — le split fournit
 *    tout. Un `bg-card` ici créerait une double card.
 *
 * Dépend de :
 *   - `next` (`Metadata`)
 *   - `@/lib/auth/organization-lookup` (`getAuthOrganizationLookup`)
 *   - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/components/common/organization-not-found` (`OrganizationNotFound`)
 *   - `@/features/auth/flows/{register-flow,oauth-flow}`
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions, user_consents)
 *   - `0024_organization_marketplace` (register org-scoped)
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { OrganizationNotFound } from '@/components/common/organization-not-found';
import { RegisterFlow } from '@/features/auth/flows/register-flow';
import { OAuthFlow } from '@/features/auth/flows/oauth-flow';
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
  /** Query string de l'URL (`?oauth_error=`). */
  searchParams: Promise<{
    /** Code d'erreur OAuth retourné par le callback BFF. */
    oauth_error?: string;
  }>;
}

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/register/<slug>` — titre
 * `<orgDisplayName> — Inscription — GUC`, image OpenGraph = logo org
 * si présent, pas d'indexation SEO.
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
    page: 'register',
    organization,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function OrgRegisterPage({ params, searchParams }: PageProps) {
  const { locale, slug } = await params;
  const { oauth_error } = await searchParams;

  // ── Organisation — lookup partagé et cache par requête ─────────────
  const { organization, unavailable } = await getAuthOrganizationLookup(slug, locale as Locale);

  // ── Org introuvable → fallback friendly (pas un 404 brut) ────────
  if (!organization && !unavailable) {
    return (
      <AuthSplitLayout variant="register" organizationSlug={slug} showCarousel={false}>
        <OrganizationNotFound slug={slug} backHref="/register" backLabel="Retour à l'inscription" />
      </AuthSplitLayout>
    );
  }

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <AuthSplitLayout
      variant="register"
      organization={organization ?? undefined}
      organizationSlug={slug}
      backendUnavailable={unavailable}
      backHref="/login"
    >
      <div className="space-y-8">
        <RegisterFlow organization={organization ?? undefined} organizationSlug={slug} />
        <OAuthFlow
          organization={organization ?? undefined}
          organizationSlug={slug}
          oauthError={oauth_error ?? null}
        />
      </div>
    </AuthSplitLayout>
  );
}
