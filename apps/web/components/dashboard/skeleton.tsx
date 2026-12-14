import type { ReactNode } from 'react';

import { Skeleton } from '@/components/common/skeleton';

function DashboardSkeleton({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-label={label} className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function QuickActionsSkeleton() {
  return (
    <DashboardSkeleton label="Chargement des actions rapides" className="flex flex-wrap gap-2">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} aria-hidden="true" className="h-9 w-36 rounded-md" />
      ))}
    </DashboardSkeleton>
  );
}

export function KpiGridSkeleton() {
  return (
    <DashboardSkeleton
      label="Chargement des indicateurs"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="bg-card space-y-4 rounded-lg border p-5">
          <Skeleton aria-hidden="true" className="h-4 w-28" />
          <Skeleton aria-hidden="true" className="h-8 w-36" />
          <Skeleton aria-hidden="true" className="h-3 w-24" />
        </div>
      ))}
    </DashboardSkeleton>
  );
}

export function TrendChartSkeleton() {
  return (
    <DashboardSkeleton
      label="Chargement du graphique"
      className="bg-card space-y-5 rounded-lg border p-5"
    >
      <Skeleton aria-hidden="true" className="h-5 w-44" />
      <Skeleton aria-hidden="true" className="h-64 w-full rounded-md" />
    </DashboardSkeleton>
  );
}

export function UpcomingDeadlinesSkeleton() {
  return (
    <DashboardSkeleton
      label="Chargement des échéances"
      className="bg-card space-y-5 rounded-lg border p-5"
    >
      <Skeleton aria-hidden="true" className="h-5 w-44" />
      <div className="space-y-4">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-4">
            <Skeleton aria-hidden="true" className="h-4 w-40" />
            <Skeleton aria-hidden="true" className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </DashboardSkeleton>
  );
}

export function RecentActivitySkeleton() {
  return (
    <DashboardSkeleton
      label="Chargement de l’activité récente"
      className="bg-card space-y-5 rounded-lg border p-5"
    >
      <Skeleton aria-hidden="true" className="h-5 w-48" />
      <div className="space-y-4">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton aria-hidden="true" className="size-9 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton aria-hidden="true" className="h-4 w-2/3" />
              <Skeleton aria-hidden="true" className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </DashboardSkeleton>
  );
}

export function TaxStatusWidgetSkeleton() {
  return (
    <DashboardSkeleton
      label="Chargement de la situation fiscale"
      className="bg-card space-y-5 rounded-lg border p-5"
    >
      <Skeleton aria-hidden="true" className="h-5 w-40" />
      <Skeleton aria-hidden="true" className="h-10 w-full rounded-md" />
      <div className="space-y-3">
        <Skeleton aria-hidden="true" className="h-4 w-full" />
        <Skeleton aria-hidden="true" className="h-4 w-4/5" />
        <Skeleton aria-hidden="true" className="h-4 w-3/5" />
      </div>
    </DashboardSkeleton>
  );
}
