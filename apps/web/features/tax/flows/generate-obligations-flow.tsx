'use client';

/**
 * Rôle : Parcours UI du cas d'usage `generate-obligations`.
 *
 * Dépend de :
 *   - apps/web/features/tax/api/index.ts
 *
 * Ressources DB touchées : tax_regimes, organization_regime_assignments, tax_obligation_types, tax_rule_sets, tax_rules, tax_rule_test_cases, organization_obligations, tax_calculations, tax_calculation_entries
 *
 * À implémenter :
 *   - export function Generate-obligationsFlow()
 *
 * À respecter :
 *   - États chargement/succès/vide/erreur/refus gérés.
 *   - Navigation clavier et libellés accessibles.
 *
 * Migrations d'origine : 0005_tax_reference, 0007_tax_declarations
 */
import type { ReactNode } from 'react';

export interface GenerateObligationsFlowProps {
  children?: ReactNode;
}

/** Composant GenerateObligationsFlow — squelette à compléter. */
export function GenerateObligationsFlow({ children }: GenerateObligationsFlowProps) {
  return <div data-component="generate-obligations-flow">{children}</div>;
}
