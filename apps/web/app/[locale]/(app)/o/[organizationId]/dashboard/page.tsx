/**
 * Rôle : Tableau de bord — Server Component pur, streamé via Suspense.
 *
 * Charge en parallèle (Promise.all dans chaque composant) :
 *   - `dashboard-summary` (KPI)
 *   - `v_monthly_cashflow` (trend 6 mois)
 *   - `v_obligations_overview` (prochaines échéances)
 *   - `audit_events` (10 derniers)
 *
 * Dépend de :
 *   - `@/components/dashboard/kpi-grid`
 *   - `@/components/dashboard/trend-chart`
 *   - `@/components/dashboard/upcoming-deadlines`
 *   - `@/components/dashboard/recent-activity`
 *   - `@/components/dashboard/quick-actions`
 *   - `@/components/dashboard/tax-status-widget`
 *   - `@/components/dashboard/skeleton` (fallbacks)
 *   - `@/components/common/skeleton` (fallback table)
 *
 * À respecter :
 *   - **Server Component** — aucun `'use client'` ici.
 *   - Chaque `<Suspense>` a un fallback **de la taille exacte** du
 *     composant réel pour éviter le layout shift.
 *   - Les KPI et QuickActions arrivent vite → pas besoin de Suspense
 *     si le fetch est fait directement dans le composant (Server
 *     Component async). On garde un fallback minimal pour les premières
 *     millisecondes de streaming.
 *   - `notFound()` si l'organisation est inactive (géré côté API +
 *     `requireSession` dans le layout `(app)`).
 */
import { Suspense } from 'react';

import { DemoDashboard } from '@/components/dashboard/demo-dashboard';
import { KpiGrid } from '@/components/dashboard/kpi-grid';
import { QuickActions } from '@/components/dashboard/quick-actions';
import { RecentActivity } from '@/components/dashboard/recent-activity';
import { TaxStatusWidget } from '@/components/dashboard/tax-status-widget';
import { TrendChart } from '@/components/dashboard/trend-chart';
import { UpcomingDeadlines } from '@/components/dashboard/upcoming-deadlines';
import { OrganizationMarketplacePromo } from '@/features/organizations/components/organization-marketplace-promo';
import {
  KpiGridSkeleton,
  QuickActionsSkeleton,
  RecentActivitySkeleton,
  TaxStatusWidgetSkeleton,
  TrendChartSkeleton,
  UpcomingDeadlinesSkeleton,
} from '@/components/dashboard/skeleton';
import { requireOrganization } from '@/lib/auth/session';
import { PERMISSION } from '@/lib/constants/permissions';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoDashboard organizationId={organizationId} />;
  }

  const { organization, session } = await requireOrganization(organizationId, locale);
  const organizationPermissions = session.organizationPermissions[organizationId] ?? [];
  const canPublishMarketplace = organizationPermissions.includes(PERMISSION.MARKETPLACE_PUBLISH);

  return (
    <>
      {organization.kind === 'staff' &&
        organization.details &&
        !organization.details.isMarketplacePublic &&
        canPublishMarketplace && <OrganizationMarketplacePromo organizationId={organizationId} />}

      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {/* ── Actions rapides (statiques, rendu immédiat) ──────────────── */}
        <Suspense fallback={<QuickActionsSkeleton />}>
          <QuickActions />
        </Suspense>

        {/* ── KPI (fetch dashboard-summary) ────────────────────────────── */}
        <Suspense fallback={<KpiGridSkeleton />}>
          <KpiGrid organizationId={organizationId} />
        </Suspense>

        {/* ── Graphique + échéances (fetch v_monthly_cashflow + obligations) */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Suspense fallback={<TrendChartSkeleton />}>
            <TrendChart organizationId={organizationId} />
          </Suspense>

          <Suspense fallback={<UpcomingDeadlinesSkeleton />}>
            <UpcomingDeadlines organizationId={organizationId} />
          </Suspense>
        </div>

        {/* ── Activité récente + statut fiscal ─────────────────────────── */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Suspense fallback={<RecentActivitySkeleton />}>
              <RecentActivity organizationId={organizationId} />
            </Suspense>
          </div>

          <Suspense fallback={<TaxStatusWidgetSkeleton />}>
            <TaxStatusWidget organizationId={organizationId} />
          </Suspense>
        </div>
      </main>
    </>
  );
}
