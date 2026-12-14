/**
 * @module app/[locale]/(app)/admin/accounting/categories/layout
 *
 * @description Layout racine de la route admin `/admin/accounting/categories`.
 *
 * **Rôle** — encadre TOUTES les sous-routes (`page.tsx`, `loading.tsx`,
 * overlays futurs) d'une **garde de permission plateforme**. Tant que
 * l'utilisateur n'a pas la permission `platform.manage_references`, le
 * contenu de `<PlatformPermissionLayout>` n'est PAS rendu — la page reste
 * bloquée sur l'état "accès refusé" (ou redirige vers `/login` selon la
 * config du composant).
 *
 * ⚠️ **`params` — Next.js 15** — le segment `[locale]` est un
 *    `Promise<{ locale }>`. `PlatformPermissionLayout` attend cette
 *    promesse non résolue pour extraire la locale côté client.
 *
 * ⚠️ **Aucune logique métier** — ce layout ne fait QUE la garde de
 *    permission. Les données sont chargées par `<page.tsx>` (Client
 *    Component avec TanStack Query). L'overlay de détail/édition est
 *    rendu plus haut dans la hiérarchie (`admin/layout.tsx` ou un
 *    registre dédié) — pas ici.
 *
 * ⚠️ **Permissions** — `PERMISSION.PLATFORM_MANAGE_REFERENCES` est le
 *    code exact utilisé par le backend (`@RequirePermission(...)`) sur
 *    les endpoints `/v1/platform/accounting/categories/*`. Une
 *    divergence casserait l'accès API même si l'UI s'affiche.
 *
 * ⚠️ **Pas de `Suspense` ici** — le layout n'utilise ni `useSearchParams`
 *    ni `useParams`, donc pas de boundary nécessaire. Le `<Suspense>`
 *    requis par `<page.tsx>` (qui lit les searchParams) est posé DANS
 *    la page, à proximité du composant qui en a besoin.
 *
 * Dépend de :
 *   - `react` (`ReactNode`)
 *   - `@/components/layout/platform-permission-layout`
 *     (`PlatformPermissionLayout`)
 *   - `@/lib/constants/permissions` (`PERMISSION`)
 *
 * Utilisé par :
 *   - Route `/[locale]/admin/accounting/categories`
 *
 * Migrations d'origine :
 *   - `0046_accounting_category_posting_config`
 */

import type { ReactNode } from 'react';

import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

/**
 * Layout d'accès à l'administration des catégories comptables.
 *
 * @param props `children` (la page) et `params` (locale — Promise).
 * @returns Le contenu protégé par la garde `platform.manage_references`.
 */
export default function AccountingCategoriesAdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_MANAGE_REFERENCES} params={params}>
      {children}
    </PlatformPermissionLayout>
  );
}
