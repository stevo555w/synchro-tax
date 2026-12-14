/**
 * Rôle : **Utilitaires purs, indépendants et universels** — helpers
 * sans dépendance, utilisables partout (Server Components, Client
 * Components, Server Actions, hooks, utils). Cinq helpers légers :
 *
 *   1. **`noop`** — fonction vide, remplace `() => {}`.
 *   2. **`sleep`** — Promise-based delay (`setTimeout`), utilisé par
 *      les backoffs (fetcher), les tests, les animations.
 *   3. **`assertNever`** — exhaustiveness check pour discriminated
 *      unions (typesafety au compile-time).
 *   4. **`isDefined`** — type guard pour `filter()` (retire `null |
 *      undefined`).
 *   5. **`isNotNull`** — type guard pour `filter()` (retire `null`,
 *      garde `undefined`).
 *   6. **`isTruthy`** — type guard pour `filter()` (retire
 *      `false | null | undefined | 0 | ''`).
 *
 * ⚠️ **`cn` n'est PAS ici** — il vit dans `@workspace/ui/lib/utils`
 *    (convention shadcn/ui). L'importer depuis
 *    `@workspace/ui/lib/utils` (déjà utilisé par tous les composants
 *    `packages/ui/src/components/*`). Dupliquer ici forcerait à
 *    installer `clsx` + `tailwind-merge` côté `apps/web` (dépendances
 *    déjà transitives via `@workspace/ui`).
 *
 * ⚠️ **Pas de lodash / remeda** — `Object.hasOwn`, `Array.prototype.at`,
 *    `structuredClone`, `crypto.randomUUID` couvrent 90 % des cas
 *    natifs. Les 10 % restants (chunk, omit, pick, groupBy) seront
 *    ajoutés au fil des besoins avec des implémentations courtes et
 *    typées, jamais via une dépendance externe (bundle size).
 *
 * ⚠️ **`sleep` + `assertNever`** — déjà inline dans `fetcher.ts`
 *    (`sleep`) et partout dans les `switch (kind)` (`assertNever`).
 *    Migration future : `fetcher.ts` peut `import { sleep } from
 *    '@/lib/utils/misc'` pour DRY (optionnel, pas bloquant).
 *
 * Dépend de :
 *   - rien (fichier pur, zéro import)
 *
 * Utilisé par (liste non exhaustive) :
 *   - `lib/api/fetcher.ts` — `sleep` pour le backoff (actuellement inline)
 *   - `lib/hooks/use-debounce.ts` — `sleep` (potentiel)
 *   - `features//utils/*.ts` — `assertNever` dans les switch sur enums
 *   - `components/*.tsx — `isDefined` pour filtrer les listes UI
 *   - `hooks//*.ts` — `isDefined` pour filtrer les résultats fetch
 */

// ════════════════════════════════════════════════════════════════════════════
// FONCTIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fonction vide — ne fait rien, ne renvoie rien.
 *
 * ⚠️ **Usage** — comme valeur par défaut pour une prop `() => void`,
 *    ou pour remplacer explicitement une action qu'on ne veut pas
 *    exécuter (ex. `onClick={noop}` sur un bouton désactivé).
 *
 * @example
 *   function Button({ onClick = noop }: { onClick?: () => void }) { … }
 */
export function noop(): void {
  // volontairement vide
}

/**
 * Pause asynchrone de `ms` millisecondes.
 *
 * ⚠️ **Non abortable** — si vous avez besoin d'abort, wrappez dans un
 *    `Promise.race([sleep(n), abortPromise])`. Le cas d'usage principal
 *    (backoff, tests) ne nécessite pas d'abort.
 *
 * ⚠️ **`setTimeout` non-typé par défaut** — en environnement navigateur
 *    il retourne `number`, en Node.js un objet `Timeout`. On ignore
 *    volontairement le handle retourné — un `clearTimeout` n'aurait
 *    aucun sens ici (le timer s'auto-nettoie).
 *
 * @param ms - Durée en millisecondes (doit être ≥ 0).
 * @returns Promise qui resolve après `ms` millisecondes.
 *
 * @example
 *   await sleep(500); // pause 500 ms
 *   for (let i = 0; i < 3; i++) { await sleep(2 ** i * 500); }
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Assertion d'exhaustivité — force le compilateur à vérifier qu'un
 * `switch` (ou un `if/else`) couvre TOUTES les variantes d'un type
 * union discriminé.
 *
 * ⚠️ **Au compile-time** — si vous ajoutez une nouvelle variante à
 *    l'union sans ajouter le `case` correspondant, TypeScript errora
 *    sur `assertNever(x)` : `Argument of type 'X' is not assignable
 *    to parameter of type 'never'`.
 *
 * ⚠️ **Au runtime** — lance une `Error` si atteint (défense en
 *    profondeur — ne devrait jamais arriver, TS ayant validé).
 *
 * @param value - Valeur qui devrait être `never` (union épuisée).
 * @returns Ne retourne jamais.
 * @throws `Error` avec la valeur inattendue (au runtime).
 *
 * @example
 *   function describe(kind: 'income' | 'expense'): string {
 *     switch (kind) {
 *       case 'income':  return 'Recette';
 *       case 'expense': return 'Dépense';
 *       default:        return assertNever(kind); // ← TS valide l'exhaustivité
 *     }
 *   }
 */
export function assertNever(value: never): never {
  throw new Error(
    `assertNever : valeur inattendue "${JSON.stringify(value)}" — ` + `switch non exhaustif ?`,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TYPE GUARDS (pour filter helpers)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Type guard — vérifie que `value` n'est ni `null` ni `undefined`.
 *
 * ⚠️ **Usage principal — `Array.prototype.filter()`** — `filter(isDefined)`
 *    narrow le type de `(T | null | undefined)[]` à `T[]` sans cast.
 *
 * @example
 *   const mixed: Array<string | null | undefined> = ['a', null, 'b', undefined];
 *   const clean: string[] = mixed.filter(isDefined); // ← typé string[]
 *
 * @example
 *   // Filtrer les orgs dont le slug est nullable
 *   const withSlug = orgs.filter((o) => isDefined(o.slug));
 *   // → (MyOrganizationItemDto & { slug: string })[]
 */
export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/**
 * Type guard — vérifie que `value` n'est pas `null` (mais autorise
 * `undefined`).
 *
 * ⚠️ **Différence avec `isDefined`** — `isNotNull(undefined)` retourne
 *    `true` (garde `undefined` dans le type de retour). Utile quand
 *    `null` signifie « explicitement absent » et `undefined` signifie
 *    « pas fourni ».
 *
 * @example
 *   const values: Array<string | null> = ['a', null, 'b'];
 *   const nonNull: string[] = values.filter(isNotNull); // ← typé string[]
 */
export function isNotNull<T>(value: T | null): value is T {
  return value !== null;
}

/**
 * Type guard — vérifie que `value` est "truthy" (`!value` est false).
 *
 * ⚠️ **Retire `false | null | undefined | 0 | '' | 0n | NaN`** — le
 *    type de retour exclut tous ces falsy littéraux.
 *
 * @example
 *   const flags: Array<boolean | string> = [true, false, 'hello', ''];
 *   const truthy = flags.filter(isTruthy); // → (true | 'hello')[]
 */
export function isTruthy<T>(value: T): value is Exclude<T, false | null | undefined | 0 | ''> {
  return Boolean(value);
}
