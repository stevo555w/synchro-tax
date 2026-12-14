'use client';

/**
 * Rôle : Parcours UI du cas d'usage `record-result`.
 *
 * Dépend de :
 *   - apps/web/features/integrations/api/index.ts
 *
 * Ressources DB touchées : integration_providers, integration_connections, integration_capability_types, integration_capabilities, integration_routes, integration_health, integration_exchanges, integration_inbound_events
 *
 * À implémenter :
 *   - export function Record-resultFlow()
 *
 * À respecter :
 *   - États chargement/succès/vide/erreur/refus gérés.
 *   - Navigation clavier et libellés accessibles.
 *
 * Migrations d'origine : 0008_payments_links, 0009_platform, 0015_integration_routing
 */
import type { ReactNode } from 'react';

export interface RecordResultFlowProps {
  children?: ReactNode;
}

/** Composant RecordResultFlow — squelette à compléter. */
export function RecordResultFlow({ children }: RecordResultFlowProps) {
  return <div data-component="record-result-flow">{children}</div>;
}
