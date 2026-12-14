'use client';

/**
 * @module features/accounting/flows/publish-account-plan-flow
 *
 * @description Frontière de composition pour le parcours de publication
 * d'un plan comptable. Ce composant ne porte pas la mutation métier :
 * celle-ci appartient aux hooks Accounting et au endpoint de validation
 * plateforme; les enfants fournis par l'appelant composent l'interface.
 *
 * Dépend de :
 *   - `react` (`ReactNode`)
 *
 * Données affectées indirectement par la validation côté serveur :
 *   - `account_plans` (publication du référentiel).
 *
 * À respecter :
 *   - États chargement/succès/vide/erreur/refus gérés.
 *   - Navigation clavier et libellés accessibles.
 *
 * La sélection initiale d'un plan et le bootstrap organisationnel sont
 * exécutés par l'API; ils ne sont pas déclenchés par ce composant.
 *
 * Migrations d'origine : `0005_ledger` (account_plans)
 */
import * as React from 'react';
import type { ReactNode } from 'react';

/** Props du conteneur de parcours de publication. */
export interface PublishAccountPlanFlowProps {
  /** Éléments d'interface fournis par le parcours appelant. */
  children?: ReactNode;
}

/**
 * Regroupe les enfants d'un parcours de publication de plan.
 *
 * Ce conteneur n'effectue aucune mutation et ne masque pas les erreurs;
 * l'orchestration et l'état de la publication restent au composant appelant.
 *
 * @param props Enfants UI du parcours.
 * @returns Le sous-arbre de publication identifié pour le style et les tests.
 */
export function PublishAccountPlanFlow({
  children,
}: PublishAccountPlanFlowProps): React.JSX.Element {
  return <div data-component="publish-account-plan-flow">{children}</div>;
}

PublishAccountPlanFlow.displayName = 'PublishAccountPlanFlow';
