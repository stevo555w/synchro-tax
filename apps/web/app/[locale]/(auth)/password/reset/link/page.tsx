/**
 * Rôle : Page publique **`/password/reset/verify?token=…`** — étape 2
 * du password-reset par lien email. Server Component — rend `<PasswordResetLinkFlow>`
 * DANS `<AuthSplitLayout variant="reset">`.
 *
 * **Metadata** — générée par `generateAuthMetadata({ locale, page:
 * 'resetPassword' })` :
 *   - `title: 'Vérification du code — GUC'` (même titre que
 *     `/password/reset` — étape 2 « vérification », que le code
 *     soit saisi OU le lien cliqué) ;
 *   - `description` — lue depuis
 *     `auth.resetPassword.metadata.description` ;
 *   - `robots: { index: false }` — pas d'indexation SEO.
 *
 * ⚠️ **HORS `/me/*`** — le proxy `/me/*` exige une session. Cette
 *    page est sous `(auth)` (public). L'URL générée par le backend
 *    (`{{resetUrl}}` dans `password-reset-code.html`) doit pointer
 *    ici (`/password/reset/verify?token=…`).
 *
 * ⚠️ **Session déjà active** — détectée côté client après le rendu
 *    par `AuthSessionGuard`; une panne backend ne bloque pas la page.
 *
 * ⚠️ **Le flow lit token/email, la page lit le slug `org`** — le
 *    flow utilise `useSearchParams()` pour les données du lien ; la
 *    page conserve le contexte organisationnel dans son layout.
 *
 * ⚠️ **`backHref="/password/forgot"`** — l'utilisateur peut revenir
 *    à l'étape 1 s'il a perdu son lien, s'est trompé d'email, ou n'a
 *    rien reçu. Ce chemin est VISIBLE sans attendre que le token
 *    expire (10 min).
 *
 * ⚠️ **`variant="reset"`** — même variant que `/password/reset` et
 *    `/password/new` (les 3 pages partagent le même contexte visuel
 *    « reset password »). Le carousel affiche les mêmes témoignages
 *    (sécurité, rapidité).
 *
 * ⚠️ **Pas de lookup organisation** — le reset password est global
 *    à l'utilisateur (pas org-scoped). Pas de branding org dans le
 *    header, pas de `?org=` à lire.
 *
 * ⚠️ **Pas de guard `sessionStorage`** — cette page CONSOMME le
 *    token (étape 2) et produit le `resetToken` (stocké en
 *    `sessionStorage` kind `'password-reset-token'` par le flow
 *    enfant). Le guard (vérifier que `resetToken` existe) est fait
 *    à l'étape 3 (`ResetPasswordFlow` — voir `/password/new`).
 *
 * Dépend de :
 *   - `next/navigation` (`redirect`)
 *   - `next` (`Metadata`)
 * - `@/components/auth/auth-session-guard` (vérification de session après le rendu)
 *   - `@/lib/seo/auth-metadata` (`generateAuthMetadata`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/components/auth/auth-split-layout` (`AuthSplitLayout`)
 *   - `@/features/auth/flows/reset-link-password-flow`
 *     (`PasswordResetLinkFlow`)
 *
 * Utilisé par : routing Next.js (page file-system).
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */
import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { PasswordResetLinkFlow } from '@/features/auth/flows/reset-link-password-flow';
import { getAuthOrganizationLookup } from '@/lib/auth/organization-lookup';
import { generateAuthMetadata } from '@/lib/seo/auth-metadata';
import type { Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props des fonctions Next.js de cette page.
 *
 * ⚠️ **Pas de `searchParams`** — le flow enfant lit `?token=` via
 *    `useSearchParams()`. La page n'a aucun query param à parser.
 */
interface PageProps {
  /** `{ locale }` — segment `[locale]` de l'URL. */
  params: Promise<{ locale: string }>;
  /** Slug optionnel propagé depuis le portail organisationnel. */
  searchParams: Promise<{ org?: string }>;
}

// ════════════════════════════════════════════════════════════════════════════
// METADATA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Metadata de la page `/password/reset/verify` — titre « Vérification
 * du code — GUC », pas d'indexation SEO.
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  return generateAuthMetadata({
    locale: locale as Locale,
    page: 'resetPassword',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function PasswordResetVerifyPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const { org } = await searchParams;

  // ── Rendu ─────────────────────────────────────────────────────────
  //
  // ⚠️ **`?token=` lu par le flow** — `PasswordResetLinkFlow` fait son
  //    propre `useSearchParams()`. La page ne passe AUCUNE prop.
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
      <PasswordResetLinkFlow organization={organization ?? undefined} />
    </AuthSplitLayout>
  );
}
