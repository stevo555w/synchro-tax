'use client';

/**
 * Rôle : Agrège tous les providers client de l'application dans un
 * ordre de dépendance correct. Monté une seule fois dans
 * `app/[locale]/layout.tsx`.
 *
 * **Ordre d'imbrication (de l'extérieur vers l'intérieur)** :
 *
 *   1. **`ThemeProvider`** (next-themes) — outermost. Fournit le thème
 *      à tous les autres providers.
 *
 *   2. **`QueryProvider`** (TanStack Query) — fournit le `QueryClient`.
 *      `AuthProvider` en dépend (via `useQueryClient()` pour
 *      `queryClient.clear()` au logout).
 *
 *   3. **`AuthProvider`** — contexte client par défaut, initialisé
 *      sans session. Le groupe `(app)` monte un provider plus proche
 *      des pages avec la session serveur, après affichage du loading.
 *
 *   4. **`ToastProvider`** (Base UI Toast) — innermost. Dépend de
 *      `AuthProvider` mais pas du thème. Innermost car
 *      les toasts doivent pouvoir être déclenchés depuis n'importe
 *      quel composant enfant, y compris les composants qui
 *      consomment `useAuth()`.
 *
 * Le panneau global d'indisponibilité backend est monté avec le contenu,
 * sous les providers de thème, de requêtes, d'authentification et de toast.
 *
 * ⚠️ **`NextIntlClientProvider` N'EST PAS ici** — il est monté dans
 *    `app/[locale]/layout.tsx` (Server Component) car il dépend de
 *    `locale` et `messages` (props serveur chargées côté serveur).
 *    Il enveloppe `<AppProviders>` de l'extérieur.
 *
 * ⚠️ **`initialSession` — obligatoire** — le layout localisé passe
 *    `null` pour ne pas bloquer le rendu sur l'API. Le layout `(app)`
 *    charge la session et la passe à un `AuthProvider` imbriqué. Les
 *    hooks d'auth publics peuvent toujours mettre à jour ce provider
 *    racine pendant les parcours login/inscription.
 *
 * ⚠️ **Ne PAS ajouter d'autres providers ici sans justifier l'ordre** —
 *    un provider mal ordonné casse l'app silencieusement (ex. Toast
 *    avant les composants qui le déclenchent ; AuthProvider
 *    avant QueryProvider → `useQueryClient()` throw).
 *
 * Dépend de :
 *   - `react` (`ReactNode`)
 *   - `@/lib/auth/session` (TYPE SEULEMENT — `Session`)
 *   - `./theme-provider` (`ThemeProvider` — next-themes)
 *   - `./query-provider` (`QueryProvider` — TanStack Query)
 *   - `./auth-provider` (`AuthProvider` — contexte auth)
 *   - `./toast-provider` (`ToastProvider` — Base UI Toast)
 *   - `@/components/common/backend-unavailable-notice` (alerte globale)
 *
 * Utilisé par :
 *   - `app/[locale]/layout.tsx` — monté une fois, wrappe `{children}`
 *
 * Migrations d'origine : `0002_identity` (via `initialSession`).
 */

import type { ReactNode } from 'react';

import type { Session } from '@/lib/auth/session';
import { BackendUnavailableNotice } from '@/components/common/backend-unavailable-notice';

import { AuthProvider } from './auth-provider';
import { QueryProvider } from './query-provider';
import { ThemeProvider } from './theme-provider';
import { ToastProvider } from './toast-provider';
import { MotionConfig } from 'framer-motion';

/**
 * Props de `<AppProviders>`.
 */
export interface AppProvidersProps {
  /** Enfants à wrapper (contenu de l'application). */
  children: ReactNode;
  /**
   * Session initiale SSR — le layout localisé passe `null`; le layout
   * `(app)` charge la session pour son provider imbriqué.
   *
   */
  initialSession: Session | null;
}

/**
 * Agrège les 4 providers client dans l'ordre de dépendance correct.
 *
 * @param props - `{ children, initialSession }`.
 * @returns L'arbre providers imbriqués.
 *
 * @example Montage dans le layout serveur
 *   ```tsx
 *   // app/[locale]/layout.tsx
 *   export default async function LocaleLayout({ children, params }) {
 *     const { locale } = await params;
 *     const messages = await getMessages();
 *
 *     return (
 *       <html lang={locale}>
 *         <body>
 *           <NextIntlClientProvider locale={locale} messages={messages}>
 *             <AppProviders initialSession={null}>
 *               {children}
 *             </AppProviders>
 *           </NextIntlClientProvider>
 *         </body>
 *       </html>
 *     );
 *   }
 *   ```
 */
export function AppProviders({ children, initialSession }: AppProvidersProps) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <AuthProvider initialSession={initialSession}>
          <ToastProvider>
            <MotionConfig reducedMotion="user">
              <BackendUnavailableNotice />
              {children}
            </MotionConfig>
          </ToastProvider>
        </AuthProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
