/**
 * Rôle : Page **`/me/security/password`** — changement / définition
 * du mot de passe de l'utilisateur authentifié. Server Component —
 * vérifie la session (via `requireSession`) puis rend
 * `<ChangePasswordFlow>` dans une card.
 *
 * **Layout — page de settings (PAS une page auth centrée)** :
 *
 *   - Container `max-w-2xl` centré horizontalement avec padding
 *     responsive ;
 *   - Header LEFT-ALIGNED (eyebrow uppercase + titre `text-2xl` +
 *     description) — la page porte le header, pas le form ;
 *   - Card (`bg-card rounded-xl border p-6 shadow-xs`) enveloppant
 *     le flow — le form reste transparent (aucune chrome interne).
 *
 * ⚠️ **`requireSession` — garde défensive** — le layout `(app)/layout.tsx`
 *    redirige déjà les users non authentifiés. `requireSession` est
 *    une **deuxième couche** qui :
 *      - confirme la session côté RSC (cache partagé — pas de coût
 *        supplémentaire) ;
 *      - redirige vers `/login` si le cookie a expiré entre le
 *        layout et la page (rare, mais possible en cas de
 *        désynchronisation RSC/client) ;
 *      - propage `ApiError` sur réseau/5xx → `error.tsx`.
 *    Ne PAS la retirer.
 *
 * ⚠️ **Pas de `Suspense`** — pas de `useSearchParams`, pas de
 *    `<AsyncComponent>` — tout est rendu au 1er passage RSC.
 *
 * ⚠️ **`getTranslations` (server)** — pas de `useTranslations`
 *    (client). Le header est statique (pas d'interaction), aucune
 *    raison de descendre la traduction côté client.
 *
 * ⚠️ **Responsive** — le container `max-w-2xl` (672 px) est centré
 *    avec `mx-auto`. Sur mobile, il occupe toute la largeur moins
 *    les paddings `p-4`. Sur desktop, il reste dans une colonne
 *    lisible.
 *
 * Dépend de :
 *   - `next-intl/server` (`getTranslations`)
 *   - `@/lib/auth/session` (`requireSession`)
 *   - `@/features/auth/flows/change-password-flow`
 *     (`ChangePasswordFlow`)
 *
 * Utilisé par :
 *   - Route Next.js `/me/security/password`
 *
 * Migrations d'origine : `0002_identity` (users.password_hash).
 */

import { getTranslations } from 'next-intl/server';

import { ChangePasswordFlow } from '@/features/auth/flows/change-password-flow';
import { requireSession } from '@/lib/auth/session';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

interface PageProps {
  params: Promise<{ locale: string }>;
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE
// ════════════════════════════════════════════════════════════════════════════

export default async function ChangePasswordPage({ params }: PageProps) {
  const { locale } = await params;

  // ── Garde défensive — redirige vers /login si 401/403 ─────────────
  await requireSession(locale);

  // ── Traductions server-side (header statique) ────────────────────
  const t = await getTranslations('auth.changePassword');

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 p-4 md:p-6 lg:p-8">
      {/* ══════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED (eyebrow + titre + description)
       * ══════════════════════════════════════════════════════════════ */}
      <header className="space-y-2">
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {t('eyebrow')}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground max-w-prose text-sm">{t('description')}</p>
      </header>

      {/* ══════════════════════════════════════════════════════════════
       *  CARD — le form est transparent, la page fournit la chrome
       * ══════════════════════════════════════════════════════════════ */}
      <div className="bg-card shadow-xs rounded-xl border p-6">
        <ChangePasswordFlow />
      </div>
    </div>
  );
}
