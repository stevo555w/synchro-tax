/**
 * Rôle : **Layout du groupe `(auth)`** — shell plein écran pour les
 * 7 pages auth (login, login/<slug>, register, verify, mfa,
 * password/forgot, password/reset, password/new).
 *
 * **Structure** :
 *
 *   ```
 *   <div className="fixed inset-0 flex h-svh flex-col overflow-clip">
 *     <main className="flex min-h-0 flex-1 flex-col overflow-clip">
 *       {children}   ← <AuthSplitLayout>…</AuthSplitLayout>
 *     </main>
 *   </div>
 *   ```
 *
 * ⚠️ **Pas de `<AuthSplitLayout>` ici** — chaque page porte SON
 *    propre split avec SA config (variant, organization, orientation,
 *    backHref). Le shell couvre exactement le viewport ; le document
 *    auth ne défile pas, même lorsque le navigateur tente de faire
 *    défiler un parent pour révéler un champ focalisé. Chaque formulaire
 *    conserve son propre scroll interne.
 *
 * ⚠️ **Pas de providers ici** — `NextIntlClientProvider` et
 *    `AppProviders` sont dans `[locale]/layout.tsx` (root). Le
 *    `(auth)/layout.tsx` hérite tout. Ajouter un provider ici
 *    dupliquerait le contexte (bug `useTranslations`).
 *
 * ⚠️ **Pas de `bg`** — le `bg-muted/30` est porté par chaque
 *    `<AuthSplitLayout>` (le split flottant). Le layout reste
 *    transparent. Un bg sur le layout ferait un effet "double fond"
 *    autour du split flottant.
 *
 * ⚠️ **Pas de route-level error boundary** — les erreurs dans les
 *    pages auth remontent au `error.tsx` du groupe `[locale]`
 *    (fallback Next.js). Pas besoin d'un `error.tsx` local.
 *
 * Dépend de :
 *   - `react` (`ReactNode`)
 *
 * Utilisé par : Next.js (auto-mount sur `(auth)/*`).
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

import type { ReactNode } from 'react';

import { AuthSessionGuard } from '@/components/auth/auth-session-guard';

/**
 * Layout du groupe `(auth)` — shell plein écran.
 *
 * @example
 *   ```tsx
 *   // appliqué automatiquement à toutes les pages (auth)/*
 *   ```
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 flex h-svh flex-col overflow-clip">
      <AuthSessionGuard>
        <main className="flex min-h-0 flex-1 flex-col overflow-clip">{children}</main>
      </AuthSessionGuard>
    </div>
  );
}
