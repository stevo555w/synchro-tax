'use client';

/**
 * Rôle : Widget 'Situation fiscale' : régime affecté, exercice en cours, déclarations en attente, alertes de revue. Charge via /v1/tax/organization-obligations et /v1/tax/organizations.
 *
 * Dépend de :
 *   - apps/web/features/tax/api/index.ts
 *
 * Ressources DB touchées : organization_obligations
 *
 * À implémenter :
 *   - export function TaxStatusWidget({ obligations })
 *
 * À respecter :
 *   - Server Component OK.
 *   - Affiche le badge is_demonstration si jeu de démonstration.
 *
 * Migrations d'origine : 0007_tax_declarations
 */
import type { ReactNode } from 'react';

export interface TaxStatusWidgetProps {
  children?: ReactNode;
  organizationId?: string;
}

/** Composant TaxStatusWidget — squelette à compléter. */
export function TaxStatusWidget({ children, organizationId }: TaxStatusWidgetProps) {
  return <div data-component="tax-status-widget">{children}</div>;
}
