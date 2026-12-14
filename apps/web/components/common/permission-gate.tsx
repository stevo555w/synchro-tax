/**
 * Rôle : **Portail de permissions côté UI** — affiche (ou masque) des
 * enfants selon que l'utilisateur possède la/les permission(s) requise(s)
 * dans le contexte courant. **Jamais une frontière de sécurité** — le
 * vrai contrôle est fait backend (RLS + guards NestJS). Ces composants
 * servent à :
 *
 *   - **cacher** les boutons/liens/formulaires non autorisés (UX) ;
 *   - **router** vers la bonne page (redirect si permission manquante) ;
 *   - **typer** fortement (`PermissionCode` union — refuse au
 *     compile-time un code invalide `'accnting.wrte'`).
 *
 * **3 exports** :
 *
 *   1. **`<PermissionGate>`** — vérifie UNE permission, ou N avec
 *      `mode="any"` (OU logique) / `mode="all"` (ET logique). Accepte
 *      toute source portant `permissions` — `Session` (typique),
 *      `{ permissions: ReadonlySet<PermissionCode> }` (résultat de
 *      `getOrgPermissions(orgId)`), ou `Promise<…>` (Server Component
 *      → unwrap via `React.use`). `null` = refus (fail-safe).
 *
 *   2. **`<Can>`** — alias ergonomique de `<PermissionGate>` (même
 *      comportement, API plus courte).
 *
 *   3. **`withPermission()`** — HOC qui wrappe un composant et exige
 *      `session` en prop. Utile pour wrapper une page ou un layout
 *      entier.
 *
 * ⚠️ **`Session.permissions` vs `getOrgPermissions(orgId)`** — la
 *    session contient l'**UNION** de toutes les permissions de toutes
 *    les orgs. Pour gater dans une org spécifique, passer une source
 *    org-scoped :
 *
 *    ```tsx
 *    const perms = await getOrgPermissions(orgId);
 *    <PermissionGate session={{ permissions: perms }} permission={…}>
 *    ```
 *
 *    Le variant `{ permissions }` évite de fabriquer une fausse Session.
 *    Le résultat reste **cached** par `getOrgPermissions` — aucun HTTP
 *    supplémentaire.
 *
 * ⚠️ **Ne PAS importer `toPermissionSet` ici** — la normalisation vit
 *    dans `permissions.ts` (source unique). Ce composant ne fait que
 *    dispatcher vers `hasPermission` / `hasAnyPermission` /
 *    `hasAllPermissions`.
 *
 * ⚠️ **`use()` — résolution de promesse** — un `Promise` prop est
 *    unwrappé via `use()` (React 19). Contrairement aux Hooks, `use()`
 *    **peut** être appelé conditionnellement (voir
 *    react.dev/reference/react/use). Si la promesse résout `null`,
 *    le gate refuse (fallback).
 *
 * ⚠️ **Detect thenable vs `instanceof Promise`** — les promesses
 *    Next.js RSC ne sont pas toujours `instanceof Promise` du realm
 *    client. On utilise un **duck-type check** (`typeof .then ===
 *    'function'`).
 *
 * ⚠️ **Server vs Client Component** — ce fichier est `'use client'`
 *    car il utilise `use()`. En pratique :
 *      - **Server Component** → `<PermissionGate session={promise}>`
 *        (`promise` transmis via le streaming RSC, `use()` le résout).
 *      - **Client Component** → `<PermissionGate session={session}>`
 *        (`session` déjà résolu via `useAuth()`).
 *    Dans les deux cas, `permissions` doit être un `Set` (native, non
 *    sérialisable) OU un `string[]`. React Flight supporte les deux.
 *
 * ⚠️ **Performance** — `use(promise)` suspend le composant jusqu'à
 *    résolution. Un Server Component qui rend 100 `<PermissionGate>`
 *    avec **100 promesses différentes** = 100 suspensions.
 *    **Partager UNE promesse** au niveau du layout :
 *
 *    ```tsx
 *    const sessionPromise = getSession(locale); // 1 seule fois
 *    <PermissionGate session={sessionPromise} …>{…}</PermissionGate>
 *    ```
 *
 * ⚠️ **Sécurité — rappel** — retirer le composant du bundle, appeler
 *    l'API en direct (curl), forger un cookie… sont tous bloqués
 *    **côté backend**. Ce composant ne fait que **cacher**.
 *    **Cacher n'est pas protéger**.
 *
 * Dépend de :
 *   - `@/lib/auth/permissions` (`hasPermission`, `hasAnyPermission`,
 *     `hasAllPermissions`, `toPermissionSet`)
 *   - `@/lib/constants/permissions` (`PermissionCode`)
 *   - `react` (`use`, `ComponentType`, `ReactNode`)
 */

'use client';

import { use, type ComponentType, type ReactNode } from 'react';

import {
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  toPermissionSet,
  type PermissionSet,
} from '@/lib/auth/permissions';
import type { PermissionCode } from '@/lib/constants/permissions';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode de vérification quand plusieurs permissions sont fournies.
 *
 *   - `'any'` (défaut) — au moins UNE permission suffit (OU logique) ;
 *   - `'all'` — TOUTES les permissions sont requises (ET logique).
 */
export type PermissionGateMode = 'any' | 'all';

/**
 * Tout objet qui **expose** un ensemble de permissions. Structural — pas
 * d'héritage requis.
 *
 * Accepte :
 *   - `Session` (permissions = `Set<PermissionCode>`, agrégé) ;
 *   - `{ permissions }` construit à la volée (ex. sortie de
 *     `getOrgPermissions(orgId)` qui est un `Set<PermissionCode>`) ;
 *   - `{ permissions: string[] }` (rare — non typé backend).
 *
 * `null` = pas de source → gate refuse (fail-safe).
 */
export interface PermissionBearing {
  readonly permissions: ReadonlySet<PermissionCode> | readonly string[];
}

/**
 * Source de permissions acceptée par `<PermissionGate>`.
 *
 * ⚠️ Le type `Session` (défini dans `session.ts`) est structurellement
 *    assignable à `PermissionBearing` — pas besoin de l'importer ici.
 */
export type PermissionSource = PermissionBearing | null;

/**
 * Props du `<PermissionGate>`.
 */
export interface PermissionGateProps {
  /**
   * Source de permissions (résolue ou promise).
   *
   * - `Session` → typique (Client Component avec `useAuth()`).
   * - `{ permissions: ReadonlySet<PermissionCode> }` → variant léger
   *   quand on dispose déjà d'un Set org-scoped (`getOrgPermissions`).
   * - `Promise<PermissionSource>` → Server Component avec
   *   `getSession(locale)`.
   * - `null` → refus (fallback rendu).
   */
  session: PermissionSource | Promise<PermissionSource>;
  /**
   * Une ou plusieurs permissions à vérifier. Un tableau vide = autorise
   * tout (no-op). Un `PermissionCode` unique = comportement
   * `hasPermission`.
   */
  permission: PermissionCode | readonly PermissionCode[];
  /** Mode de vérification pour les tableaux (défaut `'any'`). */
  mode?: PermissionGateMode;
  /** Contenu rendu si la ou les permissions sont accordées. */
  children: ReactNode;
  /** Contenu rendu si refusé (défaut `null`). */
  fallback?: ReactNode;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Duck-type : objet portant une méthode `.then` (Promise ou thenable).
 *
 * ⚠️ **Pourquoi pas `instanceof Promise`** — les promesses RSC de
 *    Next.js proviennent du serveur et ne sont pas toujours des
 *    instances du `Promise` client. Le duck-type est plus robuste.
 */
function isThenable<T>(v: unknown): v is Promise<T> {
  return (
    typeof v === 'object' && v !== null && typeof (v as { then?: unknown }).then === 'function'
  );
}

/**
 * Dispatcher central — délègue aux helpers purs de `permissions.ts`.
 *
 * ⚠️ **Pas de re-filtrage ici** — `perms` est déjà `PermissionSet`
 *    (garanti par `toPermissionSet` appelé en amont).
 */
function checkPermissions(
  perms: PermissionSet,
  permission: PermissionCode | readonly PermissionCode[],
  mode: PermissionGateMode,
): boolean {
  if (typeof permission === 'string') return hasPermission(perms, permission);
  if (permission.length === 0) return true; // Aucune contrainte = pass
  return mode === 'all'
    ? hasAllPermissions(perms, permission)
    : hasAnyPermission(perms, permission);
}

// ════════════════════════════════════════════════════════════════════════════
// <PermissionGate /> — composant principal
// ════════════════════════════════════════════════════════════════════════════

/**
 * Portail de permissions — rend `children` si autorisé, `fallback` sinon.
 *
 * @example Client Component — session du contexte
 *   ```tsx
 *   'use client';
 *   const { session } = useAuth();
 *   <PermissionGate session={session} permission={PERMISSION.INVOICES_WRITE}>
 *     <NewInvoiceButton />
 *   </PermissionGate>
 *   ```
 *
 * @example Server Component — session promise partagée
 *   ```tsx
 *   // app/[locale]/(app)/o/[organizationId]/invoices/page.tsx
 *   const sessionPromise = getSession(locale);
 *   <PermissionGate
 *     session={sessionPromise}
 *     permission={[PERMISSION.INVOICES_WRITE, PERMISSION.INVOICES_ISSUE]}
 *     mode="any"
 *   >
 *     <BulkActions />
 *   </PermissionGate>
 *   ```
 *
 * @example Gating org-scoped — Set de `getOrgPermissions`
 *   ```tsx
 *   const perms = await getOrgPermissions(organizationId);
 *   <PermissionGate
 *     session={{ permissions: perms }}
 *     permission={PERMISSION.MARKETPLACE_PUBLISH}
 *     fallback={<Badge variant="muted">Accès restreint</Badge>}
 *   >
 *     <PublishButton />
 *   </PermissionGate>
 *   ```
 */
function PermissionGateComponent({
  session,
  permission,
  mode = 'any',
  children,
  fallback = null,
}: PermissionGateProps) {
  // `use()` autorisé conditionnellement (cf. docs React). `session` null
  // ou undefined → refus (le `== null` couvre les deux).
  const resolved: PermissionSource = isThenable<PermissionSource>(session) ? use(session) : session;

  if (resolved == null) return <>{fallback}</>;

  // Normalisation → Set filtré. Source unique : `permissions.ts`.
  const perms = toPermissionSet(resolved.permissions);
  const allowed = checkPermissions(perms, permission, mode);

  return <>{allowed ? children : fallback}</>;
}

/**
 * Portail de permissions (nom public, avec `displayName` injecté pour
 * les DevTools React).
 */
export const PermissionGate = Object.assign(PermissionGateComponent, {
  displayName: 'PermissionGate',
});

// ════════════════════════════════════════════════════════════════════════════
// <Can /> — alias ergonomique
// ════════════════════════════════════════════════════════════════════════════

/**
 * Alias court de `<PermissionGate>` — API plus lisible en JSX.
 * Comportement identique (même props, même résolution, même fallback).
 *
 * @example
 *   ```tsx
 *   <Can session={session} permission={PERMISSION.AUDIT_READ}>
 *     <AuditLogLink />
 *   </Can>
 *   ```
 */
export const Can = PermissionGate;

// ════════════════════════════════════════════════════════════════════════════
// withPermission — HOC
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options du HOC `withPermission`.
 */
export interface WithPermissionOptions {
  /** Permission(s) requise(s). */
  permission: PermissionCode | readonly PermissionCode[];
  /** Mode de vérification (défaut `'any'`). */
  mode?: PermissionGateMode;
  /** Composant rendu si refusé (défaut `null`). */
  fallback?: ReactNode;
}

/**
 * Props ajoutées au composant wrappé — `session` obligatoire.
 *
 * @deprecated Préférer `P & { session: PermissionSource | Promise<PermissionSource> }`
 *             directement, ou extraire le type depuis
 *             `ReturnType<typeof withPermission>`.
 */
export type WithPermissionProps<P extends object> = P & {
  session: PermissionSource | Promise<PermissionSource>;
};

/**
 * HOC — wrappe un composant pour le rendre conditionnel à une permission.
 *
 * ⚠️ **`session` reste OBLIGATOIRE** — le HOC ne résout PAS la session.
 *    Elle doit venir du contexte `useAuth()` (Client) ou d'une promesse
 *    passée par le parent (Server). Le HOC ajoute `session` à l'union
 *    des props du composant **wrappé** — mais le composant interne
 *    NE LA REÇOIT PAS (props propres).
 *
 * ⚠️ **Usage spécifique** — préférer `<PermissionGate>` / `<Can>` dans
 *    la majorité des cas. Le HOC est utile pour wrapper :
 *      - une **page entière** (`export default withPermission(Page, {…})`) ;
 *      - un **layout** ;
 *      - un composant **utilisé dans 3+ endroits** avec la même perm.
 *
 * @example Wrapper une page entière
 *   ```tsx
 *   // app/[locale]/(app)/admin/users/page.tsx
 *   function PlatformUsersPage() {
 *     return <UsersTable />;
 *   }
 *   export default withPermission(PlatformUsersPage, {
 *     permission: PERMISSION.PLATFORM_MANAGE_USERS,
 *     fallback: <ForbiddenPage />,
 *   });
 *   ```
 */
export function withPermission<P extends object>(
  Component: ComponentType<P>,
  options: WithPermissionOptions,
): ComponentType<P & { session: PermissionSource | Promise<PermissionSource> }> {
  const Wrapped = ({
    session,
    ...rest
  }: P & { session: PermissionSource | Promise<PermissionSource> }) => (
    <PermissionGate
      session={session}
      permission={options.permission}
      mode={options.mode ?? 'any'}
      fallback={options.fallback ?? null}
    >
      <Component {...(rest as P)} />
    </PermissionGate>
  );

  return Object.assign(Wrapped, {
    displayName: `withPermission(${Component.displayName ?? Component.name ?? 'Component'})`,
  });
}
