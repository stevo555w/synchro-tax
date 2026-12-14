'use client';

/**
 * Rôle : Colonnes de table pour `organization_obligations`.
 *
 * Dépend de :
 *   - apps/web/components/common/status-badge.tsx
 *   - apps/web/components/common/money-amount.tsx
 *
 * Ressources DB touchées : organization_obligations
 *
 * À implémenter :
 *   - export const columns: ColumnDef<T>[]
 *
 * À respecter :
 *   - Montants via MoneyAmount, dates via DateDisplay.
 *   - Jamais de couleur seule — toujours icône + texte.
 *
 * Migrations d'origine : 0007_tax_declarations
 */
import type { ReactNode } from 'react';

export interface ColumnsProps {
  children?: ReactNode;
}

/** Composant Columns — squelette à compléter. */
export function Columns({ children }: ColumnsProps) {
  return <div data-component="columns">{children}</div>;
}
