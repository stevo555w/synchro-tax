/**
 * Rôle : **Pagination keyset (cursor) côté frontend** — alignée sur
 * l'algorithme `apps/api/src/common/pagination/cursor.ts` (curseur
 * `(created_at, id)` base64url), avec des bornes **plus serrées côté
 * frontend** pour l'UX.
 *
 * 3 états gérés :
 *   1. **`limit`** — taille de page (bornée `[1, PAGINATION.maxPageSize]`),
 *      reset la pagination si changée.
 *   2. **`cursor`** — curseur opaque de la page courante (`undefined`
 *      = première page).
 *   3. **`history`** — pile des curseurs PRÉCÉDENTS (permet
 *      "page précédente" en keyset, impossible sans mémoire locale).
 *
 * ⚠️ **Frontend vs backend — bornes différentes (intentionnel)** :
 *      - Backend `cursor.ts` : `DEFAULT_LIMIT = 50`, `MAX_LIMIT = 200`
 *        (safety net générique, jamais atteint par notre client).
 *      - Frontend `PAGINATION` : `defaultPageSize = 20`,
 *        `maxPageSize = 100` (tighter, UI plus réactive).
 *    Le frontend envoie TOUJOURS `limit ≤ 100` ≤ backend `MAX_LIMIT = 200`
 *    → le backend accepte sans erreur. La contrainte plus serrée côté
 *    frontend est un choix UX (pages plus petites = scroll moins long,
 *    re-render plus rapide).
 *
 * ⚠️ **Pourquoi une pile `history`** — la pagination keyset ne
 *    connaît QUE le sens avant (`nextCursor`). Pour revenir en arrière,
 *    il faut mémoriser les curseurs déjà visités. Chaque `nextPage(c)`
 *    pousse le curseur COURANT dans `history`, ce qui permet à
 *    `prevPage()` de restaurer exactement la page précédente.
 *
 * ⚠️ **Modèle `(string | undefined)[]`** — le PREMIER curseur
 *    (`undefined`, page 1) est aussi mémorisé. `history = []` = on est
 *    page 1. `nextPage('c2')` → `history = [undefined]`. `prevPage()`
 *    → `cursor = undefined`, `history = []`. Sans ça, `prevPage`
 *    sauterait de la page 2 à la page 1 sans transition propre.
 *
 * ⚠️ **`setLimit` reset la pagination** — changer `limit` sans reset
 *    casserait le keyset (le dernier curseur dépend de la limite
 *    utilisée). On remet tout à zéro (cohérent avec le backend :
 *    nouveau `LIMIT` → nouvelle pagination).
 *
 * ⚠️ **Ne PAS confondre avec `useDebounce`** — `usePagination` gère
 *    l'ÉTAT (page, curseur, historique). `useDebounce` gère le TIMING
 *    (recherche). Pour une recherche paginée :
 *    `queryKey` doit inclure `{ q: debouncedQuery, ...pagination.queryParams }`.
 *
 * ⚠️ **`queryParams` prêt pour `http.get`** — objet contenant
 *    `{ limit, cursor? }`. Passer directement au client API :
 *    ```ts
 *    http.get('/v1/auth/users', { query: pagination.queryParams })
 *    ```
 *    L'API backend accepte exactement ces 2 noms (`limit`, `cursor`),
 *    cf. `apps/api/src/common/pagination/cursor.ts`.
 *
 * ⚠️ **`limit` borné `[1, PAGINATION.maxPageSize]`** — la validation
 *    backend rejette `limit > MAX_LIMIT = 200`. On borne côté frontend
 *    à `maxPageSize = 100` pour rester dans la fenêtre sûre. `Math.floor`
 *    arrondit les valeurs fractionnaires.
 *
 * ⚠️ **`nextCursor: null` — fin de pagination** — `nextPage(null)` est
 *    un **no-op** : on ne pousse rien dans `history`, on ne change pas
 *    `cursor`. Le bouton "Suivant" doit être `disabled` quand
 *    `!hasMore` (déterminé par le caller via `data.nextCursor === null`).
 *
 * ⚠️ **SSR-safe** — pas de `window`/`document`, uniquement des
 *    `useState`/`useMemo`/`useCallback`. Peut être utilisé dans
 *    n'importe quel Client Component.
 *
 * Dépend de :
 *   - `react` (`useState`, `useMemo`, `useCallback`)
 *   - `@/lib/constants/config` (`PAGINATION.defaultPageSize`,
 *     `PAGINATION.maxPageSize`, `PAGINATION.pageSizeOptions`)
 *
 * Aligné sur (backend) :
 *   - `apps/api/src/common/pagination/cursor.ts` (`MAX_LIMIT`,
 *     `DEFAULT_LIMIT`, `encodeCursor`, `decodeCursor`)
 *   - `apps/api/src/common/pagination/pagination.module.ts`
 *     (`ListQuerySchema` — `?limit`, `?cursor`)
 *
 * Utilisé par :
 *   - `features/auth/users/users-flow.tsx` — liste utilisateurs
 *   - `features/auth/sessions/sessions-flow.tsx` — liste sessions
 *   - `features/auth/devices/devices-flow.tsx` — liste devices
 *   - `features/auth/consents/consents-flow.tsx` — liste consentements
 *   - Toute liste paginée (`?limit` + `?cursor`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_sessions, users — source des curseurs
 *     `(created_at, id)`)
 */

'use client';

import { useCallback, useMemo, useState } from 'react';

import { PAGINATION } from '@/lib/constants/config';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES (boundary — renommage config → vocabulaire "limit")
// ════════════════════════════════════════════════════════════════════════════

/**
 * Limite par défaut — tirée de `PAGINATION.defaultPageSize` (= 20).
 *
 * ⚠️ **Plus serrée que le backend** (`DEFAULT_LIMIT = 50`). Le frontend
 *    envoie toujours `limit=20` explicitement → le défaut backend n'est
 *    jamais utilisé. Choix UX : 20 lignes = page plus courte, scan
 *    visuel plus rapide, moins de scroll.
 */
const DEFAULT_LIMIT = PAGINATION.defaultPageSize;

/**
 * Limite maximale — tirée de `PAGINATION.maxPageSize` (= 100).
 *
 * ⚠️ **Plus serrée que le backend** (`MAX_LIMIT = 200`). Le frontend
 *    ne permet PAS de demander 200 — `setLimit(200)` sera clampé à
 *    `100`. La sécurité du backend reste garantie (il clampe à 200
 *    quoi qu'il arrive), mais l'UI expose un choix plus restreint
 *    aligné sur `PAGINATION.pageSizeOptions = [10, 20, 50, 100]`.
 */
const MAX_LIMIT = PAGINATION.maxPageSize;

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options de `usePagination()`.
 *
 * ⚠️ **`initialLimit`** — si absent, `PAGINATION.defaultPageSize` (20).
 *    Utile pour les listes qui veulent 10 ou 50 éléments dès le départ.
 */
export interface UsePaginationOptions {
  /**
   * Limite initiale (page 1). Sera bornée à
   * `[1, PAGINATION.maxPageSize]`. Défaut : `PAGINATION.defaultPageSize` (20).
   */
  initialLimit?: number;
}

/**
 * Paramètres de query — prêts à passer à `http.get({ query })`.
 *
 * ⚠️ **`cursor` absent de l'objet** (pas `cursor: undefined`) si on
 *    est page 1. Le client API de `@/lib/api/client.ts` skip les
 *    `undefined` du query (déjà géré par `buildUrl`), mais un
 *    `cursor: undefined` explicite serait quand même skippé. On
 *    préfère la version compacte pour la lisibilité des logs.
 */
export interface PaginationQueryParams {
  /** Nombre d'éléments par page (borné `[1, PAGINATION.maxPageSize]`). */
  limit: number;
  /** Curseur opaque (`undefined` = première page). */
  cursor?: string;
}

/**
 * Résultat de `usePagination()` — état + actions + query params.
 */
export interface UsePaginationResult {
  /** Limite courante (bornée `[1, PAGINATION.maxPageSize]`). */
  limit: number;
  /**
   * Curseur courant (`undefined` = première page).
   *
   * ⚠️ **Ne PAS utiliser directement dans les `queryKey`** — passer
   *    par `queryParams` (objet stable et minimal).
   */
  cursor: string | undefined;
  /**
   * Vrai si une page PRÉCÉDENTE existe (au moins un curseur dans
   * l'historique).
   */
  hasPrev: boolean;
  /**
   * Change la limite (`setLimit`). **Reset la pagination** (curseur +
   * historique) pour éviter des états incohérents.
   */
  setLimit: (limit: number) => void;
  /**
   * Passe à la page suivante. `nextCursor = null` = no-op (fin de
   * pagination, le caller doit `disabled` le bouton "Suivant").
   */
  nextPage: (nextCursor: string | null) => void;
  /**
   * Revient à la page précédente. No-op si `hasPrev === false`.
   */
  prevPage: () => void;
  /**
   * Revient à la première page ET vide l'historique. À appeler quand
   * les filtres changent (nouvelle recherche).
   */
  reset: () => void;
  /**
   * Paramètres à passer à `http.get` — `{ limit, cursor? }`.
   *
   * ⚠️ **Objet stable** (mémoïsé) — peut être mis dans les `queryKey`
   *    de React Query directement :
   *    `queryKey: ['users', pagination.queryParams]`.
   */
  queryParams: PaginationQueryParams;
}

/**
 * État interne — regroupe `limit`, `cursor` et `history` pour n'avoir
 * qu'un seul `setState` (évite les mises à jour partielles incohérentes
 * si `setLimit` + `nextPage` étaient appelés en rafale).
 */
interface PaginationState {
  limit: number;
  cursor: string | undefined;
  /**
   * Pile des curseurs PRÉCÉDENTS (le plus récent en fin de tableau).
   *
   * ⚠️ Peut contenir `undefined` (page 1) — cf. JSDoc du fichier.
   */
  history: Array<string | undefined>;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Normalise une limite — miroir de `normalizeLimit` backend, mais avec
 * les bornes frontend (`PAGINATION.defaultPageSize` / `maxPageSize`).
 *
 * ⚠️ **Comportement** :
 *      - `undefined` / `null` / `NaN` → `DEFAULT_LIMIT` (20) ;
 *      - `<= 0` / `Infinity` / `-Infinity` → `DEFAULT_LIMIT` (20) ;
 *      - `> MAX_LIMIT` → `MAX_LIMIT` (clamp à 100, PAS d'erreur) ;
 *      - valeur fractionnaire → `Math.floor`.
 *
 * @param raw - Limite brute (peut être invalide).
 * @returns Limite garantie dans `[1, PAGINATION.maxPageSize]`.
 */
function normalizeLimit(raw: number | undefined | null): number {
  if (raw === undefined || raw === null || Number.isNaN(raw)) {
    return DEFAULT_LIMIT;
  }
  const floored = Math.floor(raw);
  if (!Number.isFinite(floored) || floored < 1) {
    return DEFAULT_LIMIT;
  }
  return Math.min(floored, MAX_LIMIT);
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de pagination keyset aligné sur le backend + bornes frontend.
 *
 * @param options - `{ initialLimit? }`. Si absent, utilise
 *                  `PAGINATION.defaultPageSize` (20).
 * @returns `UsePaginationResult` — état + actions + query params.
 *
 * @example Liste utilisateurs avec navigation
 *   ```tsx
 *   'use client';
 *   function UsersPage() {
 *     const pagination = usePagination();
 *     const { data, isLoading } = useQuery({
 *       queryKey: ['users', pagination.queryParams],
 *       queryFn: () => authApi.users.list(pagination.queryParams),
 *       keepPreviousData: true, // ← évite un flash entre les pages
 *     });
 *
 *     return (
 *       <>
 *         <UsersTable items={data?.items ?? []} isLoading={isLoading} />
 *         <PaginationBar
 *           hasPrev={pagination.hasPrev}
 *           hasNext={data?.nextCursor !== null}
 *           onPrev={pagination.prevPage}
 *           onNext={() => pagination.nextPage(data?.nextCursor ?? null)}
 *         />
 *       </>
 *     );
 *   }
 *   ```
 *
 * @example Recherche + pagination
 *   ```tsx
 *   const [q, setQ] = useState('');
 *   const debouncedQ = useDebounce(q, 300);
 *   const pagination = usePagination();
 *
 *   // Reset la pagination quand la recherche change
 *   useEffect(() => { pagination.reset(); }, [debouncedQ]);
 *
 *   const { data } = useQuery({
 *     queryKey: ['users', { q: debouncedQ, ...pagination.queryParams }],
 *     queryFn: () => authApi.users.list({ q: debouncedQ, ...pagination.queryParams }),
 *   });
 *   ```
 *
 * @example Changer la taille de page (options depuis la config)
 *   ```tsx
 *   import { PAGINATION } from '@/lib/constants/config';
 *
 *   <select
 *     value={pagination.limit}
 *     onChange={(e) => pagination.setLimit(Number(e.target.value))}
 *   >
 *     {PAGINATION.pageSizeOptions.map((size) => (
 *       <option key={size} value={size}>{size}</option>
 *     ))}
 *   </select>
 *   ```
 */
export function usePagination(options: UsePaginationOptions = {}): UsePaginationResult {
  const [state, setState] = useState<PaginationState>({
    limit: normalizeLimit(options.initialLimit),
    cursor: undefined,
    history: [],
  });

  // ══════════════════════════════════════════════════════════════════════
  // ACTIONS
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Change la limite ET reset la pagination.
   *
   * ⚠️ **Reset obligatoire** — un curseur keyset encode `(created_at, id)`
   *    de la dernière ligne. Si la limite change, ce curseur reste valide
   *    mais produirait une page de taille différente à partir d'un point
   *    arbitraire → confusion UX. On recommence à la page 1.
   *
   * ⚠️ **Valeurs suggérées** — `PAGINATION.pageSizeOptions`
   *    (`[10, 20, 50, 100]`). Toute autre valeur est clampée à
   *    `[1, PAGINATION.maxPageSize]`.
   */
  const setLimit = useCallback((nextLimit: number) => {
    setState({
      limit: normalizeLimit(nextLimit),
      cursor: undefined,
      history: [],
    });
  }, []);

  /**
   * Passe à la page suivante — pousse le curseur courant dans
   * l'historique (y compris `undefined` pour la page 1).
   *
   * ⚠️ **`nextCursor === null` = no-op** — fin de pagination. Le
   *    caller doit avoir `disabled` le bouton, mais on défend.
   */
  const nextPage = useCallback((nextCursor: string | null) => {
    if (nextCursor === null) return;
    setState((s) => ({
      limit: s.limit,
      cursor: nextCursor,
      history: [...s.history, s.cursor],
    }));
  }, []);

  /**
   * Revient à la page précédente — restaure le curseur mémorisé.
   *
   * ⚠️ **No-op si `history` vide** — on est déjà page 1.
   */
  const prevPage = useCallback(() => {
    setState((s) => {
      if (s.history.length === 0) return s;
      const prevCursor = s.history[s.history.length - 1];
      return {
        limit: s.limit,
        cursor: prevCursor,
        history: s.history.slice(0, -1),
      };
    });
  }, []);

  /**
   * Revient à la page 1 et vide l'historique — à appeler quand les
   * filtres changent (nouvelle recherche, changement de tri).
   */
  const reset = useCallback(() => {
    setState((s) => ({
      limit: s.limit,
      cursor: undefined,
      history: [],
    }));
  }, []);

  // ══════════════════════════════════════════════════════════════════════
  // QUERY PARAMS (mémoïsé — stable pour React Query)
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Paramètres prêts pour `http.get`.
   *
   * ⚠️ **Objet stable** — ne change QUE si `limit` ou `cursor` change.
   *    Peut être mis directement dans les `queryKey` de React Query :
   *    `['users', pagination.queryParams]` déclenche un refetch
   *    uniquement sur changement réel.
   */
  const queryParams = useMemo<PaginationQueryParams>(() => {
    const params: PaginationQueryParams = { limit: state.limit };
    if (state.cursor !== undefined) {
      params.cursor = state.cursor;
    }
    return params;
  }, [state.limit, state.cursor]);

  return {
    limit: state.limit,
    cursor: state.cursor,
    hasPrev: state.history.length > 0,
    setLimit,
    nextPage,
    prevPage,
    reset,
    queryParams,
  };
}
