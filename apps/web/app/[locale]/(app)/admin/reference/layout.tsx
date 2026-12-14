/**
 * @module admin/reference/layout
 *
 * @description **Layout de la section référentiels** — enveloppe les
 * listes de premier niveau et monte leur overlay générique. Les routes
 * imbriquées ont leur propre layout afin de conserver leur portée et
 * d'afficher les détails au-dessus de la liste courante.
 *
 * **Rôle — deux couches** :
 *
 *   1. **Contrôle d'accès** — `<PlatformPermissionLayout>` vérifie que
 *      l'utilisateur possède `PERMISSION.PLATFORM_MANAGE_REFERENCES`
 *      avant de rendre `{children}`. Sans la permission → redirection
 *      ou écran 403 (géré par le composant). Aucune route enfant n'est
 *      accessible sans cette garde.
 *
 *   2. **Overlay générique** — `<ResourceOverlay>` (client) gère
 *      l'affichage des détails / formulaires d'édition / formulaires de
 *      création **par-dessus** les listes de premier niveau, via query
 *      params. Les layouts des listes imbriquées montent leur propre
 *      overlay scoppé.
 *      Placé APRÈS `{children}` dans le DOM (pas avant) pour que le
 *      sheet/drawer se superpose visuellement à la page — z-index plus
 *      élevé.
 *
 * **Pas de page d'accueil de section** — `/admin/reference` ne rend pas
 * de page. Les détails et formulaires des listes de premier niveau
 * s'ouvrent via query params sur la même page :
 *   - `?view=<code>` → `<CountriesDetails id>`
 *   - `?edit=<code>` → `<CountriesForm mode="edit" id>`
 *   - `?create`      → `<CountriesForm mode="create">`
 *
 * **Ordre du rendu** :
 *
 *   ```
 *   <PlatformPermissionLayout>    ← vérifie la permission
 *     {children}                  ← la liste (Server Component)
 *     <Suspense>
 *       <ResourceOverlay>         ← overlay client (Sheet/Drawer)
 *     </Suspense>
 *   </PlatformPermissionLayout>
 *   ```
 *
 * ⚠️ **`Suspense` obligatoire autour de `<ResourceOverlay>`** — Le
 *    composant utilise `useSearchParams`, `useIsMobile` / `useMounted`
 *    (`useSyncExternalStore`) pour lire les paramètres URL. Le
 *    `<Suspense fallback={null}>` évite un flash pendant le pré-rendu
 *    partiel Next.js 15+ (les hooks URL sont client-only, l'overlay
 *    rend `null` côté serveur via `useMounted`).
 *
 * ⚠️ **Registry spécialisé** — Le registry est importé de
 *    `@/features/reference/overlay/registry`. Chaque section
 *    (`reference`, `users`, `marketplace`…) fournit son propre
 *    registry, découplant les bundles inter-features.
 *
 * ⚠️ **`basePath="/admin/reference"`** — Locale-free. L'overlay strip
 *    la locale via `usePathname` de `@/i18n/navigation` avant de
 *    matcher `basePath`. Ne PAS passer `/[locale]/admin/reference`.
 *
 * ⚠️ **`params` propagé au guard** — `<PlatformPermissionLayout>`
 *    reçoit `params` (Promise Next.js 15+) pour résoudre la locale
 *    lors de la redirection éventuelle vers `/login` ou `/403`.
 *
 * ⚠️ **`params` typé `Promise`** — Next.js 15 a changé la signature
 *    des `params` de layout : `params: Promise<{ locale: string }>`.
 *    Le guard en aval gère l'`await`. Ne PAS `await` ici — le
 *    layout reste synchrone, seul le guard consomme la Promise.
 *
 * Dépend de :
 *   - **react** : `Suspense`, `ReactNode`
 *   - **@/components/layout/platform-permission-layout** :
 *     `PlatformPermissionLayout` (guard de permission)
 *   - **@/components/layout/resource-overlay** : `ResourceOverlay`
 *     (overlay Sheet/Drawer générique)
 *   - **@/features/reference/overlay/registry** : `referenceRegistry`
 *     (labels des ressources et composants déjà branchés)
 *   - **@/lib/constants/permissions** : `PERMISSION`
 *
 * Utilisé par :
 *   - Toutes les routes sous `/[locale]/(app)/admin/reference/**`
 */

import { Suspense, type ReactNode } from 'react';

import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { referenceRegistry } from '@/features/reference/overlay/registry';
import { adminPaths } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';

export default function ReferenceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_MANAGE_REFERENCES} params={params}>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={referenceRegistry}
          basePath={adminPaths.referenceBase}
          strictResourceMatch
        />
      </Suspense>
    </PlatformPermissionLayout>
  );
}
