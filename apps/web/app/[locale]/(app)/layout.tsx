/**
 * Rôle : **Layout serveur du segment applicatif authentifié**
 * (toutes les pages sous `/[locale]/(app)/…`).
 *
 * **Séquence** :
 *   1. `requireSession(locale)` — vérifie la session avant tout rendu
 *      des pages de ce segment et redirige si elle est invalide.
 *   2. `<AuthProvider initialSession={session}>` — hydrate le contexte
 *      client avec la session pré-chargée (ZÉRO flash de contenu non
 *      authentifié avant le premier render React).
 *   3. `<RefreshMount />` — renouvelle la session active avant expiration.
 *   4. `<AppShell>{children}</AppShell>` — sidebar + topbar + contenu.
 *
 * ⚠️ **Server Component — PAS de hooks React** — `useEffect`,
 *    `useState`, `useContext` sont INTERDITS ici. Un `async function`
 *    React Server Component n'a pas de cycle de vie hooks — il rend
 *    une fois, point. L'ancienne version importait `useEffect` pour
 *    appeler `confirmPendingLoginMethod()` — c'était à la fois
 *    illegal (`react-hooks/rules-of-hooks`) ET redondant.
 *
 * ⚠️ **`confirmPendingLoginMethod()` — bonne place** — la promotion
 *    `sessionStorage.pending` → `localStorage.last` est déjà gérée
 *    par les **hooks client** qui finalisent le login :
 *      - `use-login.onSuccess` → `clearPendingLoginMethod()` +
 *        `rememberLastLoginMethod(channel)`.
 *      - `use-mfa-challenge.onSuccess` → `confirmPendingLoginMethod()`.
 *    L'AppLayout n'a RIEN à faire pour le badge « Dernier utilisé » —
 *    au moment où l'utilisateur arrive ici, le badge est déjà à jour.
 *
 * ⚠️ **Pourquoi l'ancien `useEffect` était sémantiquement faux** —
 *    il se déclenchait à chaque **mount du segment** (navigation
 *    entre `/dashboard/*`, `/o/:orgId/*`, etc.), pas uniquement au
 *    login. Un utilisateur qui avait `pending` résiduel en
 *    `sessionStorage` (cas rare : tab fermé pendant MFA puis
 *    re-ouvert) verrait `pending` promu en `last` sur N'IMPORTE
 *    QUELLE navigation, pas juste après un login réussi. Le résultat
 *    serait un badge « Dernier utilisé » trompeur.
 *
 * ⚠️ **Session obligatoire** — `requireSession()` empêche l'accès au
 *    segment avant rendu. Si un cookie existe après un 401, il tente une
 *    reprise pendant la grâce de 7 jours; une session révoquée ou trop
 *    ancienne doit toujours repasser par le login.
 *
 * ⚠️ **`initialSession` — hydratation SSR** — la prop
 *    `initialSession` du `AuthProvider` est utilisée dans un
 *    `useState(initialSession)` côté client. Le contexte React est
 *    prêt AU PREMIER RENDER avec la session complète (user, orgs,
 *    permissions, expiresAt). Aucune frame où `useAuth().session`
 *    serait `null` dans le segment authentifié.
 *
 * ⚠️ **Chargement à froid** — `loading.tsx` d’un segment ne couvre pas
 *    le layout lui-même. `requireSession()` est donc isolé dans un
 *    composant asynchrone sous un `<Suspense>` explicite afin d’afficher
 *    immédiatement le fallback, y compris au rechargement du dashboard.
 *
 * ⚠️ **`params` = Promise (Next.js 15+)** — d'où le `await params`
 *    avant de récupérer `locale`. Sans l'await, `locale` serait une
 *    Promise et `getSession()` recevrait un objet invalide (erreur
 *    runtime ou comportement indéfini).
 *
 * ⚠️ **Pas de `searchParams`** — ce segment est authentifié, il ne
 *    traite PAS les flags `?email=`, `?reset=1`, `?verified=1`. Ces
 *    flags vivent dans le segment `(auth)` (`/login`, `/verify`,
 *    `/password/*`).
 *
 * Dépend de :
 *   - `react` (`ReactNode` — type seulement)
 *   - `@/components/layout/app-shell` (`AppShell`)
 *   - `./refresh-mount` (`RefreshMount`)
 *   - `@/lib/auth/session` (`requireSession`)
 *   - `@/providers/auth-provider` (`AuthProvider`)
 *
 * Utilisé par : Next.js App Router (convention `layout.tsx`).
 */
import { Suspense, type ReactNode } from 'react';

import { AppShell } from '@/components/layout/app-shell';
import { LoadingState } from '@/components/layout/loading-state';
import { requireSession } from '@/lib/auth/session';
import { AuthProvider } from '@/providers/auth-provider';
import { RefreshMount } from './refresh-mount';
import { ConfirmLoginMethod } from '@/components/auth/confirm-login-method';
import { ForeignResourceOverlay } from '@/components/layout/resource-overlay/foreign-resource-overlay';

/**
 * Layout racine du segment authentifié.
 *
 * @param props.children - Arbre de children rendu par le routeur.
 * @param props.params   - `{ locale }` (Promise — Next.js 15+).
 * @returns Le layout avec `<AuthProvider>` + `<AppShell>`.
 */
export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return (
    <Suspense
      fallback={<LoadingState variant="full-page" className="bg-background text-foreground" />}
    >
      <AuthenticatedAppLayout locale={locale}>{children}</AuthenticatedAppLayout>
    </Suspense>
  );
}

async function AuthenticatedAppLayout({
  locale,
  children,
}: {
  locale: string;
  children: ReactNode;
}) {
  const session = await requireSession(locale);

  return (
    <AuthProvider initialSession={session}>
      <RefreshMount />
      <ConfirmLoginMethod sessionKey={session?.user.id ?? null} />
      <AppShell>
        {children}
        <Suspense fallback={null}>
          <ForeignResourceOverlay />
        </Suspense>
      </AppShell>
    </AuthProvider>
  );
}
