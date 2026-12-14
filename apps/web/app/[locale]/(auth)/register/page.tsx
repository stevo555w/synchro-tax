/**
 * Rôle : Page d'inscription **générique** (`/register`). Server
 * Component — rend
 * `<AuthSplitLayout variant="register">` contenant `<RegisterFlow>` +
 * `<OAuthFlow>`.
 *
 * **Sources d'erreurs initiales** :
 *
 *   - **`?oauth_error=<code>`** — code d'erreur du callback OAuth.
 *     Le callback (déclenché par `<OAuthFlow>` sur cette même page)
 *     redirige vers `/register?oauth_error=<code>` sur échec.
 *     Passé à `<OAuthFlow oauthError={code} />`.
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'register' })` :
 *   - `title: 'Inscription — GUC'`
 *   - `description` — lue depuis `auth.register.metadata.description`
 *   - `robots: { index: false }` — pas d'indexation SEO
 *
 * ⚠️ **Layout — `AuthSplitLayout variant="register"`** — même
 *    structure visuelle que `/login` (split card + carousel droit),
 *    cohérence UX entre les deux pages auth. Le layout gère le
 *    `bg-muted/30`, `rounded-2xl`, le padding et le carousel — la
 *    page est VIDE en chrome (un `bg-card` ici créerait une double
 *    card).
 *
 * ⚠️ **Pas de `<Suspense>`** — `searchParams` est une prop Server
 *    Component, résolue au rendu. Pas de `useSearchParams()` client.
 *
 * ⚠️ **Session déjà active** — détectée côté client après le rendu
 *    par `AuthSessionGuard`; une panne backend ne bloque pas la page.
 *
 * ⚠️ **Layout — 2 flows empilés** — `<RegisterFlow>` (form) +
 *    `<OAuthFlow>` (boutons providers), séparés par `space-y-8`
 *    (le split n'a pas de gap natif entre children).
 *
 * Dépend de :
 *   - `next/navigation` (`redirect`)
 *   - `next` (`Metadata`)
 * - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/features/auth/flows/{register-flow,oauth-flow}`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions, user_consents)
 *   - `0024_organization_marketplace` (register org-scoped)
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { RegisterFlow } from '@/features/auth/flows/register-flow';
import { OAuthFlow } from '@/features/auth/flows/oauth-flow';
import { generateAuthMetadata } from '@/lib/seo/auth-metadata';
import type { Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props des fonctions Next.js de cette page.
 */
interface PageProps {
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
 * Metadata de la page `/register` — titre « Inscription — GUC », pas
 * d'indexation SEO.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'register',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function RegisterPage({ searchParams }: PageProps) {
  const { oauth_error } = await searchParams;

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <AuthSplitLayout variant="register">
      <div className="space-y-8">
        <RegisterFlow />
        <OAuthFlow oauthError={oauth_error ?? null} />
      </div>
    </AuthSplitLayout>
  );
}
