/**
 * @module app/[locale]/(app)/admin/accounting/plans/page
 *
 * @description **Page d'administration plateforme des plans comptables**
 * — route `/admin/accounting/plans`.
 *
 * **Portée** : `platform` — l'admin plateforme gère le catalogue
 * **SYSTÈME** des plans comptables (drafts, validation, retrait). Les
 * plans `validated` sont sélectionnables par les organisations.
 *
 * **Architecture** — page **client** (`'use client'`) avec :
 *
 *   1. **`<Suspense>` boundary** — requirement Next.js 15 pour
 *      `useSearchParams()` (build fail sinon).
 *
 *   2. **Parsing URL** — la page ne parse PAS l'URL (les filtres
 *      vivent dans `<AccountPlansList>` state local, pas dans l'URL
 *      pour rester simple). Le pattern `?view=<id>` / `?edit=<id>` /
 *      `?create` reste géré par `<ResourceOverlay>` au niveau du
 *      layout `admin/accounting/layout.tsx`.
 *
 *   3. **Rendu** — `<PageContainer>` + `<PageHeader>` + `<AccountPlansList scope="platform" />`.
 *      La liste gère :
 *        - toggle vue cards/table ;
 *        - recherche debouncée ;
 *        - filtre statut (platform) ;
 *        - bouton créer ;
 *        - actions (view/edit/validate/delete via overlay URL).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Page simple, liste riche** — toute la logique de fetch, filtres,
 *    vues, en-tête et badges vit dans `<AccountPlansList>`.
 *
 * ⚠️ **Overlay URL** — les actions `onViewDetails` / `onEdit` /
 *    `onCreate` appellent `setOverlayTarget({ mode, id, formView })`
 *    qui pousse une query param sur l'URL courante. Le
 *      `<ResourceOverlay>` monté dans le layout Accounting détecte ces
 *      paramètres et rend le composant du registre Accounting.
 *
 * ⚠️ **Pas de refetch manuel** — la liste invalide déjà les caches via
 *    ses mutations internes. La page ne fait rien de plus.
 *
 * ⚠️ **`Suspense` fallback** — utilise un `LoadingState` centré
 *    (au lieu de `null`) pour un feedback immédiat à la navigation.
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`Suspense`)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`FileValidationIcon`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/route-loading-state`
 *     (`LoadingState`)
 *   - `@/features/accounting/account-plans/list` (`AccountPlansList`)
 *
 * Utilisé par :
 *   - Route `/[locale]/admin/accounting/plans`
 *   - Navigation depuis `/admin` (module index), sidebar admin,
 *     command menu
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountPlans`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `page.{eyebrow,title,description,loading,loadingDescription,
 *            globalBadge}`
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0034_account_plan_validation`
 */

'use client';

import { Suspense } from 'react';
import { useTranslations } from 'next-intl';

import { PageContainer } from '@/components/layout/page-container';
import { LoadingState } from '@/components/layout/loading-state';
import { AccountPlansList } from '@/features/accounting/plans/list';

// ════════════════════════════════════════════════════════════════════════════
// PAGE — export default
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page admin `/admin/accounting/plans`.
 *
 * Wrappe le contenu dans un `<Suspense>` pour supporter
 * `useSearchParams()` (Next.js 15) — nécessaire car `<AccountPlansList>`
 * utilise `setOverlayTarget` qui écrit dans l'URL.
 */
export default function AccountPlansAdminPage(): React.JSX.Element {
  return (
    <Suspense fallback={<AccountPlansAdminLoadingFallback />}>
      <AccountPlansAdminView />
    </Suspense>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// FALLBACK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fallback affiché pendant la résolution des searchParams.
 */
function AccountPlansAdminLoadingFallback(): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('page.loading')}
      description={t('page.loadingDescription')}
    />
  );
}

// ════════════════════════════════════════════════════════════════════════════
// VIEW
// ════════════════════════════════════════════════════════════════════════════

/**
 * Vue principale — liste unifiée avec son en-tête et ses filtres.
 *
 * ⚠️ Pas de state local — toute la logique vit dans
 *    `<AccountPlansList>`.
 */
function AccountPlansAdminView(): React.JSX.Element {
  return (
    <PageContainer as="main" size="wide">
      <AccountPlansList scope="platform" />
    </PageContainer>
  );
}
