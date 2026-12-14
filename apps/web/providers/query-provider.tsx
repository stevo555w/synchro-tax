'use client';

/**
 * Rôle : Provider TanStack Query v5 configuré pour l'App Router.
 * Fournit une instance unique de `QueryClient` à toute l'application
 * + les DevTools (dev only).
 *
 * ⚠️ **Une seule instance par app** — `useState(() => new QueryClient())`
 *    garantit la création unique au premier render et la persistance
 *    entre re-renders (contrairement à `useMemo`, qui recréerait le
 *    client si ses deps changeaient — jamais le cas ici, mais le
 *    pattern `useState` est plus explicite).
 *
 * ⚠️ **Configuration par défaut** :
 *      - `staleTime: 60_000` — les données restent fraîches 60 s
 *        avant un refetch automatique (évite les requêtes en rafale
 *        sur les navigations rapides).
 *      - au plus 2 retries, uniquement pour réseau/timeout/429/502-504 ;
 *        aucune relance sur 401/403 ni autres erreurs 4xx définitives ;
 *      - backoff exponentiel borné à 8 s.
 *      - `refetchOnWindowFocus: false` — pas de refetch intempestif
 *        quand l'utilisateur revient sur l'onglet (le realtime est
 *        géré par WebSocket/SSE si nécessaire, pas par focus events).
 *
 * ⚠️ **Cache clearing au logout** — c'est `AuthProvider` +
 *    `useLogout` (`@/features/auth/hooks/use-logout`) qui appellent
 *    `queryClient.clear()` après succès de `POST /api/auth/logout`.
 *    Ce provider ne gère PAS le logout lui-même (séparation des
 *    concerns). Sans ce clear, les données de la session précédente
 *    (profil, sessions, devices, etc.) resteraient en cache et
 *    seraient visibles au prochain login → **fuite de données entre
 *    comptes**. La responsabilité est sur `useLogout`.
 *
 * ⚠️ **DevTools en dev seulement** — `process.env.NODE_ENV !== 'production'`
 *    + `devDependencies` → Turbopack élimine le bundle au build
 *    (dead code elimination).
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`QueryClient`, `QueryClientProvider`)
 *   - `@tanstack/react-query-devtools` (`ReactQueryDevtools` — dev only)
 *   - `react` (`useState`, `ReactNode`)
 *
 * Utilisé par :
 *   - `providers/app-providers.tsx` — monté à la racine client
 *   - `app/[locale]/layout.tsx` (via AppProviders)
 *
 * Migrations d'origine : aucune (provider pur).
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useState, type ReactNode } from 'react';

import { shouldRetryTransientQuery, transientQueryRetryDelay } from '@/lib/api/errors';

/**
 * Props de `<QueryProvider>`.
 */
export interface QueryProviderProps {
  /** Enfants à wrapper (typiquement le reste de l'app). */
  children: ReactNode;
}

/**
 * Fournit un `QueryClient` singleton à toute l'application.
 *
 * @param props - `{ children }`.
 * @returns `<QueryClientProvider>` avec DevTools en dev.
 *
 * @example
 *   ```tsx
 *   <QueryProvider>
 *     <App />
 *   </QueryProvider>
 *   ```
 */
export function QueryProvider({ children }: QueryProviderProps) {
  // `useState(() => new QueryClient())` garantit la création unique
  // au premier render du composant, et la persistance entre re-renders.
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            retry: shouldRetryTransientQuery,
            retryDelay: transientQueryRetryDelay,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      {children}
      {process.env.NODE_ENV !== 'production' && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}
