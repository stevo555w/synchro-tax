/**
 * Rôle : **Debounce de valeur** — retourne une version retardée d'une
 * valeur qui ne se met à jour qu'après `delayMs` ms SANS changement.
 *
 * Cas d'usage principal : **champs de recherche** — taper
 * `"amina"` = 5 frappes = 5 re-renders immédiats, mais UN SEUL appel
 * API (via React Query, `enabled: debounced.length >= 2`).
 *
 * ⚠️ **Pas un throttle** — un throttle garantit un appel toutes les
 *    N ms pendant que l'utilisateur tape ; un debounce attend que
 *    l'utilisateur ARRÊTE de taper. Pour une barre de recherche,
 *    c'est ce qu'on veut : un seul appel à la fin.
 *
 * ⚠️ **Timer cleanup** — le `clearTimeout` dans le cleanup de
 *    `useEffect` est CRITIQUE : sans lui, chaque frappe créerait un
 *    timer qui tirerait `setDebounced` après coup → fuite mémoire +
 *    mises à jour sur composant démonté.
 *
 * ⚠️ **`delayMs` dans les deps** — si le caller change `delayMs` en
 *    cours de frappe (rare mais légal), le timer est annulé et
 *    réarmé avec la nouvelle valeur. Pas de comportement indéfini.
 *
 * ⚠️ **Générique `<T>`** — ne se limite PAS aux strings. Fonctionne
 *    pour `number`, `object`, `Date`, etc. Le caller décide ce qu'il
 *    debounce.
 *
 * ⚠️ **Pas de `useRef` sur la valeur** — le pattern à base de `ref`
 *    (pour ne pas recréer le timer à chaque frappe) est un anti-pattern
 *    ici : on VEUT un timer par frappe (reset à chaque changement).
 *    Le cleanup du `useEffect` fait exactement ça.
 *
 * ⚠️ **SSR-safe** — `useState` + `useEffect` fonctionnent côté serveur
 *    (initial = `value`), et le premier effet côté client programme
 *    un timer qui met à jour après `delayMs`. Pas de `window`/`document`.
 *
 * Dépend de :
 *   - `react` (`useState`, `useEffect`)
 *
 * Utilisé par :
 *   - `features/auth/users/users-flow.tsx` — recherche utilisateurs
 *   - `features/auth/sessions/sessions-flow.tsx` — recherche sessions
 *   - `features/auth/devices/devices-flow.tsx` — recherche devices
 *   - Tout champ de recherche avec appel API backend
 *
 * Migrations d'origine : aucune (hook UI pur).
 */

'use client';

import { useEffect, useState } from 'react';

/**
 * Retourne une version **debounced** de `value`.
 *
 * Le retour vaut `value` immédiatement au premier rendu, puis
 * `delayMs` ms après la DERNIÈRE modification. Si `value` change
 * avant la fin du délai, le timer est annulé et réarmé.
 *
 * @typeParam T - Type de la valeur debouncée (string, number, object…).
 * @param value   - Valeur à debouncer. Tout changement déclenche un
 *                  nouveau timer.
 * @param delayMs - Délai en millisecondes. Défaut : `300` ms (valeur
 *                  standard UX : assez pour absorber la frappe, assez
 *                  court pour rester perçu comme instantané).
 * @returns La valeur stabilisée.
 *
 * @example Recherche d'utilisateurs
 *   ```tsx
 *   'use client';
 *   function UserSearch() {
 *     const [query, setQuery] = useState('');
 *     const debouncedQuery = useDebounce(query, 300);
 *
 *     const users = useQuery({
 *       queryKey: authKeys.users.list({ q: debouncedQuery }),
 *       queryFn: () => authApi.users.list({ q: debouncedQuery }),
 *       enabled: debouncedQuery.length >= 2,
 *     });
 *
 *     return (
 *       <>
 *         <input value={query} onChange={(e) => setQuery(e.target.value)} />
 *         <UsersTable items={users.data?.items ?? []} />
 *       </>
 *     );
 *   }
 *   ```
 *
 * @example Debounce d'un objet de filtres
 *   ```tsx
 *   const [filters, setFilters] = useState({ role: 'all', q: '' });
 *   const debouncedFilters = useDebounce(filters, 500);
 *   // → un seul refetch quand tous les filtres sont stables
 *   ```
 */
export function useDebounce<T>(value: T, delayMs: number = 300): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
