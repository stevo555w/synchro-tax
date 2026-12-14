/**
 * Rôle : Page étape 2 du password-reset (`/password/reset`) — saisie
 * du code OTP reçu à l'étape 1. Server Component — rend
 * `<VerifyResetCodeFlow>` DANS
 * `<AuthSplitLayout variant="reset">`.
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'resetPassword' })` :
 *   - `title: 'Vérification du code — GUC'`
 *   - `description` — lue depuis `auth.resetPassword.metadata.description`
 *   - `robots: { index: false }` — pas d'indexation SEO
 *
 * ⚠️ **`?email=` / `?phone=` lus PAR LE FLOW, pas par la page** —
 *    `VerifyResetCodeFlow` fait son propre `useSearchParams()` (wrappé
 *    dans `<Suspense>` côté flow) pour pré-remplir l'identifiant cible
 *    et éviter à l'utilisateur de le retaper. La page NE DOIT PAS
 *    lire `searchParams` — ça dupliquerait la logique et forcerait
 *    un `<Suspense>` page-level inutile.
 *
 * ⚠️ **Session déjà active** — détectée côté client après le rendu
 *    par `AuthSessionGuard`; une panne backend ne bloque pas la page.
 *
 * ⚠️ **Back button `← Retour`** — `backHref="/password/forgot"`
 *    fourni au split → l'utilisateur peut revenir à l'étape 1 s'il
 *    a perdu son code, s'est trompé d'email, ou n'a rien reçu.
 *
 * ⚠️ **`variant="reset"`** — même variant que `/password/new` (les
 *    2 pages partagent le même contexte visuel « reset password »).
 *    Le carousel affiche les mêmes témoignages (sécurité, rapidité).
 *
 * ⚠️ **`?org=` facultatif** — la réinitialisation reste liée au
 *    compte utilisateur, mais le slug du portail est conservé dans
 *    la navigation de retour.
 *
 * ⚠️ **Pas de guard `sessionStorage`** — l'étape 2 émet le
 *    `resetToken` en `sessionStorage` (kind `'password-reset-token'`),
 *    elle ne le consomme PAS. Le guard est fait à l'étape 3
 *    (`ResetPasswordFlow` — voir `/password/new`).
 *
 * Dépend de :
 *   - `next/navigation` (`redirect`)
 *   - `next` (`Metadata`)
 * - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/features/auth/flows/verify-reset-code-flow`
 *     (`VerifyResetCodeFlow`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { VerifyResetCodeFlow } from '@/features/auth/flows/verify-reset-code-flow';
import { getAuthOrganizationLookup } from '@/lib/auth/organization-lookup';
import { generateAuthMetadata } from '@/lib/seo/auth-metadata';
import type { Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props des fonctions Next.js de cette page.
 *
 * ⚠️ **La page lit uniquement `?org=`** — le flow enfant lit
 *    `?email=` et `?phone=` via son propre `useSearchParams()`.
 */
interface PageProps {
  /** `{ locale }` — segment `[locale]` de l'URL. */
  params: Promise<{ locale: string }>;
  /** Slug du portail propagé sur le parcours de récupération. */
  searchParams: Promise<{ org?: string }>;
}

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/password/reset` — titre « Vérification du
 * code — GUC », pas d'indexation SEO.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'resetPassword',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function ResetPasswordPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const { org } = await searchParams;

  // ── Rendu ─────────────────────────────────────────────────────────
  //
  // ⚠️ **`?email=` / `?phone=` lus par le flow** — `VerifyResetCodeFlow`
  //    fait son propre `useSearchParams()` (dans son `<Suspense>`).
  //    La page ne passe AUCUNE prop.
  const { organization, unavailable } = org
    ? await getAuthOrganizationLookup(org, locale as Locale)
    : { organization: null, unavailable: false };

  return (
    <AuthSplitLayout
      variant="reset"
      organization={organization ?? undefined}
      organizationSlug={org}
      backendUnavailable={unavailable}
      backHref="/password/forgot"
    >
      <VerifyResetCodeFlow organization={organization ?? undefined} />
    </AuthSplitLayout>
  );
}
