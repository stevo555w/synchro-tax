/**
 * @module app/[locale]/(app)/o/[organizationId]/accounting/categories/loading
 *
 * @description Fallback instantané de la route org-scoped
 * `/o/[organizationId]/accounting/categories`.
 *
 * **Rôle** — Next.js l'affiche pendant :
 *   - la navigation client vers la route (résolution du segment
 *     `[locale]/o/[organizationId]/accounting/categories`) ;
 *   - un refetch Suspense-enveloppé.
 *
 * Le layout org (`o/[organizationId]/accounting/layout.tsx`) conserve
 * son contexte tenant autour de ce fallback — pas de perte de session
 * pendant le chargement.
 *
 * ⚠️ **`'use client'` requis** — le composant utilise
 *    `useTranslations()`. Sans directive, échec runtime.
 *
 * ⚠️ **`LoadingState`** — spinner centré + titre + description.
 *    Le `className="min-h-full flex-1"` garantit que le fallback occupe
 *    la même hauteur que la page qu'il remplace.
 *
 * ⚠️ **Même namespace que l'admin** —
 *    `admin.reference.accountingCategories` (source de vérité unique
 *    pour tout le module catégories, org et platform confondus).
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `@/components/layout/route-loading-state`
 *     (`LoadingState`)
 *
 * Utilisé par :
 *   - Route `/[locale]/o/[organizationId]/accounting/categories`
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 */

'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Fallback de chargement de la page org-scoped des catégories
 * comptables.
 *
 * @returns État de chargement centré avec titre + description localisés.
 */
export default function AccountingCategoriesOrgLoading() {
  const t = useTranslations('admin.reference.accountingCategories');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('organizationPage.loading')}
      description={t('organizationPage.loadingDescription')}
    />
  );
}
