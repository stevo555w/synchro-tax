'use client';

/**
 * Rôle : Parcours UI du cas d'usage `publish-rule-set`.
 *
 * Dépend de :
 *   - apps/web/features/tax/api/index.ts
 *
 * Ressources DB touchées : tax_regimes, organization_regime_assignments, tax_obligation_types, tax_rule_sets, tax_rules, tax_rule_test_cases, organization_obligations, tax_calculations, tax_calculation_entries
 *
 * À implémenter :
 *   - export function Publish-rule-setFlow()
 *
 * À respecter :
 *   - États chargement/succès/vide/erreur/refus gérés.
 *   - Navigation clavier et libellés accessibles.
 *
 * Migrations d'origine : 0005_tax_reference, 0007_tax_declarations
 */
import type { ReactNode } from 'react';

export interface PublishRuleSetFlowProps {
  children?: ReactNode;
}

/** Composant PublishRuleSetFlow — squelette à compléter. */
export function PublishRuleSetFlow({ children }: PublishRuleSetFlowProps) {
  return <div data-component="publish-rule-set-flow">{children}</div>;
}
