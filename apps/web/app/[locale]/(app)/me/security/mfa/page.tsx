/**
 * Rôle : Page **`/me/security/mfa`** — activation de l'authentification
 * à deux facteurs (TOTP : Google Authenticator, 1Password, Authy…).
 * Server Component — vérifie la session puis rend `<MfaEnrollFlow>`.
 *
 * **Layout — page de settings (PAS une page auth centrée)** :
 *
 *   - Container `max-w-2xl` centré horizontalement avec padding
 *     responsive (`p-4 md:p-6 lg:p-8`) ;
 *   - Header LEFT-ALIGNED (eyebrow uppercase + titre `text-2xl` +
 *     description) — la page porte le header, pas le form ;
 *   - Card (`bg-card rounded-xl border p-6 shadow-xs`) enveloppant
 *     le flow — le form reste transparent.
 *
 * ⚠️ **`requireSession` — garde défensive** — le layout `(app)/layout.tsx`
 *    redirige déjà les users non authentifiés. `requireSession` est
 *    une **deuxième couche** qui :
 *      - confirme la session côté RSC (cache partagé — pas de coût
 *        supplémentaire) ;
 *      - redirige vers `/login` si le cookie a expiré entre le
 *        layout et la page ;
 *      - propage `ApiError` sur réseau/5xx → `error.tsx`.
 *    Ne PAS la retirer.
 *
 * ⚠️ **Pas de `Suspense`** — pas de `useSearchParams`, pas
 *    d'AsyncComponent — tout est rendu au 1er passage RSC.
 *
 * ⚠️ **`getTranslations` (server)** — pas de `useTranslations` client.
 *    Le header est statique (pas d'interaction), aucune raison de
 *    descendre la traduction côté client.
 *
 * Dépend de :
 *   - `next-intl/server` (`getTranslations`)
 *   - `@/lib/auth/session` (`requireSession`)
 *   - `@/features/auth/flows/mfa-enroll-flow` (`MfaEnrollFlow`)
 *
 * Utilisé par :
 *   - Route Next.js `/me/security/mfa`
 *
 * Migrations d'origine :
 *   - `0002_identity` (`mfa_factors`, `recovery_codes`)
 */

import { getTranslations } from 'next-intl/server';

import { MfaEnrollFlow } from '@/features/auth/flows/mfa-enroll-flow';
import { requireSession } from '@/lib/auth/session';
import { dashboardPaths } from '@/lib/constants/routes';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    /** Active l'offre MFA facultative après la connexion post-inscription. */
    optional?: string;
    /** Destination interne; seules les routes connues sont conservées. */
    returnTo?: string;
  }>;
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function MfaSecurityPage({ params, searchParams }: PageProps) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const optional = query.optional === '1';
  const returnTo = query.returnTo === dashboardPaths.home ? dashboardPaths.home : '/';

  // ── Garde défensive — redirige vers /login si 401/403 ─────────────
  await requireSession(locale);

  // ── Traductions server-side (header statique) ────────────────────
  const t = await getTranslations('auth.mfaEnroll');

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 p-4 md:p-6 lg:p-8">
      {/* ══════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED (eyebrow + titre + description)
       * ══════════════════════════════════════════════════════════════ */}
      <header className="space-y-2">
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {t('page.eyebrow')}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{t('page.title')}</h1>
        <p className="text-muted-foreground max-w-prose text-sm">{t('page.description')}</p>
      </header>

      {/* ══════════════════════════════════════════════════════════════
       *  CARD — le flow est transparent, la page fournit la chrome
       * ══════════════════════════════════════════════════════════════ */}
      <div className="bg-card shadow-xs rounded-xl border p-6">
        <MfaEnrollFlow optional={optional} returnTo={returnTo} />
      </div>
    </div>
  );
}
