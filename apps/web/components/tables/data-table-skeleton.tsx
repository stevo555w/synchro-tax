/**
 * @module tables/data-table-skeleton
 * @description Squelette de chargement dimensionné selon les colonnes et lignes du tableau.
 */

import type React from 'react';

import { Skeleton } from '@workspace/ui/components/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@workspace/ui/components/table';
import { cn } from '@workspace/ui/lib/utils';
import type { DataTableSkeletonKind } from './types';

/**
 * Propriétés de {@link DataTableSkeleton}.
 */
export interface DataTableSkeletonProps {
  /** Nombre de colonnes */
  columns: number;
  /** Nombre de lignes à afficher */
  rows?: number;
  /** Forme attendue du contenu de chaque colonne, dans l’ordre visible. */
  columnKinds?: readonly DataTableSkeletonKind[];
  /** Classes additionnelles */
  className?: string;
}

/**
 * Affiche un tableau de placeholders pendant le chargement des données.
 *
 * @param props Nombre de colonnes et de lignes à prévisualiser, et classes facultatives.
 * @returns Le tableau de chargement.
 */
export function DataTableSkeleton({
  columns,
  rows = 5,
  columnKinds = [],
  className,
}: DataTableSkeletonProps) {
  return (
    <div className={cn('rounded-md border', className)}>
      <Table>
        <TableHeader>
          <TableRow>
            {Array.from({ length: columns }).map((_, i) => (
              <TableHead key={i}>
                <Skeleton className="h-6 w-24" />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <TableRow key={rowIdx}>
              {Array.from({ length: columns }).map((_, colIdx) => (
                <TableCell key={colIdx}>
                  <SkeletonCell kind={columnKinds[colIdx] ?? 'text'} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Affiche un placeholder qui reprend la silhouette de la donnée attendue. */
function SkeletonCell({ kind }: { kind: DataTableSkeletonKind }): React.JSX.Element {
  switch (kind) {
    case 'avatar':
      return <Skeleton className="size-8 rounded-full" />;
    case 'avatarText':
      return (
        <span className="flex items-center gap-2">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <span className="flex min-w-0 flex-col gap-1">
            <Skeleton className="h-4 w-28 max-w-full" />
            <Skeleton className="h-3 w-20 max-w-full" />
          </span>
        </span>
      );
    case 'badge':
      return <Skeleton className="h-6 w-24 rounded-full" />;
    case 'badgeList':
      return (
        <span className="flex gap-1.5">
          <Skeleton className="h-6 w-16 rounded-full" />
          <Skeleton className="h-6 w-14 rounded-full" />
        </span>
      );
    case 'code':
      return <Skeleton className="h-5 w-28 max-w-full rounded" />;
    case 'date':
      return (
        <span className="flex flex-col gap-1">
          <Skeleton className="h-4 w-24 max-w-full" />
          <Skeleton className="h-3 w-14 max-w-full" />
        </span>
      );
    case 'actions':
      return (
        <span className="flex gap-1">
          <Skeleton className="size-7 rounded-md" />
          <Skeleton className="size-7 rounded-md" />
        </span>
      );
    case 'text':
    default:
      return <Skeleton className="h-5 w-full max-w-[200px]" />;
  }
}
