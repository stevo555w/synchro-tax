'use client';

/**
 * Rôle : Parcours UI du cas d'usage `assign-regime`.
 *
 * Dépend de :
 *   - apps/web/features/tax/api/index.ts
 *
 * Ressources DB touchées : tax_regimes, organization_regime_assignments, tax_obligation_types, tax_rule_sets, tax_rules, tax_rule_test_cases, organization_obligations, tax_calculations, tax_calculation_entries
 *
 * À implémenter :
 *   - export function Assign-regimeFlow()
 *
 * À respecter :
 *   - États chargement/succès/vide/erreur/refus gérés.
 *   - Navigation clavier et libellés accessibles.
 *
 * Migrations d'origine : 0005_tax_reference, 0007_tax_declarations
 */
import type { ReactNode } from 'react';

export interface AssignRegimeFlowProps {
  children?: ReactNode;
}

/** Composant AssignRegimeFlow — squelette à compléter. */
export function AssignRegimeFlow({ children }: AssignRegimeFlowProps) {
  return <div data-component="assign-regime-flow">{children}</div>;
}
