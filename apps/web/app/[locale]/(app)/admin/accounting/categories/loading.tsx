/**
 * @module app/[locale]/(app)/admin/accounting/categories/loading
 *
 * @description Fallback instantané de la route
 * `/admin/accounting/categories`.
 *
 * **Rôle** — Next.js l'affiche pendant :
 *   - la navigation client vers la route (résolution du segment
 *     `[locale]/admin/accounting/categories`) ;
 *   - un refetch Suspense-enveloppé (futur `Suspense` boundary
 *     ajouté au-dessus de `<page.tsx>` si nécessaire).
 *
 * Le layout `<AccountingCategoriesAdminLayout>` conserve son enveloppe
 * `PlatformPermissionLayout` autour de ce fallback — la garde de
 * permission reste active pendant le chargement.
 *
 * ⚠️ **`'use client'` requis** — le composant utilise
 *    `useTranslations()`, un hook client-only. Sans directive, le
 *    composant serait un Server Component et l'appel à
 *    `useTranslations` échouerait au runtime.
 *
 * ⚠️ **`LoadingState`** — composant partagé qui affiche un
 *    spinner centré + un titre + une description. Le variant
 *    `centered` centre verticalement dans le conteneur parent. Le
 *    `className="min-h-full flex-1"` garantit que le fallback occupe
 *    la même hauteur que la page qu'il remplace (évite un
 *    layout-shift).
 *
 * ⚠️ **Aucune logique métier** — pas de fetch, pas de state, pas de
 *    mutation. Juste un visuel.
 *
 * Dépend de :
 *   - `react` (JSX)
 *   - `next-intl` (`useTranslations`)
 *   - `@/components/layout/route-loading-state`
 *     (`LoadingState`)
 *
 * Utilisé par :
 *   - Route `/[locale]/admin/accounting/categories` (auto-wrapping
 *     Next.js)
 *
 * Migrations d'origine :
 *   - `0046_accounting_category_posting_config`
 */

'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Fallback de chargement de la page admin des catégories comptables.
 *
 * @returns État de chargement centré avec titre + description localisés.
 */
export default function AccountingCategoriesAdminLoading() {
  const t = useTranslations('admin.reference.accountingCategories');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('page.loading')}
      description={t('page.loadingDescription')}
    />
  );
}
