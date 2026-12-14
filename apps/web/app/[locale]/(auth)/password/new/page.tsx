/**
 * Rôle : Page étape 3 du password-reset (`/password/new`) — saisie
 * du nouveau mot de passe. Server Component — rend `<ResetPasswordFlow>` DANS
 * `<AuthSplitLayout variant="reset">`.
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'newPassword' })` :
 *   - `title: 'Nouveau mot de passe — GUC'`
 *   - `description` — lue depuis `auth.newPassword.metadata.description`
 *   - `robots: { index: false }` — pas d'indexation SEO
 *
 * ⚠️ **`?org=` facultatif, sans token dans l'URL** — le `resetToken` (preuve que l'étape 2
 *    a réussi) est stocké en `sessionStorage` (kind
 *    `'password-reset-token'`), JAMAIS dans l'URL. Un token en URL
 *    fuiterait via :
 *      - `Referer` header (envoyé aux ressources tierces) ;
 *      - historique navigateur (visible par un utilisateur tiers) ;
 *      - logs serveur (WAF, proxies).
 *
 * ⚠️ **Session déjà active** — détectée côté client après le rendu
 *    par `AuthSessionGuard`; une panne backend ne bloque pas la page.
 *
 * ⚠️ **Back button `← Retour`** — `backHref="/password/forgot"`
 *    fourni au split → l'utilisateur peut revenir à l'étape 1 pour
 *    recommencer le flow (si son `resetToken` a expiré en
 *    `sessionStorage`, le flow enfant redirige déjà vers
 *    `/password/forgot` — mais le bouton back donne un chemin
 *    VISIBLE sans attendre le redirect).
 *
 * ⚠️ **`variant="reset"`** — même variant que `/password/reset` (les
 *    2 pages partagent le même contexte visuel « reset password »).
 *    Le carousel affiche les mêmes témoignages (sécurité, rapidité).
 *
 * ⚠️ **Pas de guard session storage au niveau page** — le flow
 *    enfant (`ResetPasswordFlow`) fait LUI-MÊME la vérification
 *    stricte de `readChallengeSession('password-reset-token')` :
 *      - session présente + non expirée → form affiché ;
 *      - session absente/expirée/mauvais kind → redirect
 *        `/password/forgot`.
 *    Le guard au niveau page NE DOIT PAS dupliquer cette logique.
 *
 * ⚠️ **Seul `org` peut être lu dans `searchParams`** — toute donnée
 *    sensible transite via `sessionStorage` (voir point précédent).
 *
 * Dépend de :
 *   - `next/navigation` (`redirect`)
 *   - `next` (`Metadata`)
 * - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/features/auth/flows/reset-password-flow`
 *     (`ResetPasswordFlow`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { ResetPasswordFlow } from '@/features/auth/flows/reset-password-flow';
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
  /** Slug du portail propagé sur le parcours de récupération. */
  searchParams: Promise<{ org?: string }>;
}

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/password/new` — titre « Nouveau mot de
 * passe — GUC », pas d'indexation SEO.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'newPassword',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function NewPasswordPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const { org } = await searchParams;

  // ── Rendu ─────────────────────────────────────────────────────────
  //
  // ⚠️ **Guard session storage délégué au flow** — `ResetPasswordFlow`
  //    vérifie `readChallengeSession('password-reset-token')` et
  //    redirige vers `/password/forgot` si absent/expiré.
  //    Ne PAS dupliquer ici.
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
      <ResetPasswordFlow organization={organization ?? undefined} />
    </AuthSplitLayout>
  );
}
