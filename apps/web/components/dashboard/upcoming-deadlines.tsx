'use client';

/**
 * Rôle : Liste des 5 prochaines échéances depuis v_obligations_overview. Chaque ligne : type d'obligation, période, jours restants (badge rouge si <7j, orange si <30j, neutre sinon), lien vers le dossier. Ordre : due_date ASC, limit 5. État vide : 'Aucune échéance à venir'.
 *
 * Dépend de :
 *   - apps/web/features/tax/api/index.ts
 *   - apps/web/components/common/status-badge.tsx
 *
 * Ressources DB touchées : v_obligations_overview
 *
 * À implémenter :
 *   - export function UpcomingDeadlines({ items })
 *
 * À respecter :
 *   - Server Component OK.
 *   - Badge avec icône + texte (pas couleur seule).
 *   - Affiche le fuseau Africa/Douala via formatDate.
 */
import type { ReactNode } from 'react';

export interface UpcomingDeadlinesProps {
  children?: ReactNode;
  organizationId?: string;
}

/** Composant UpcomingDeadlines — squelette à compléter. */
export function UpcomingDeadlines({ children, organizationId }: UpcomingDeadlinesProps) {
  return <div data-component="upcoming-deadlines">{children}</div>;
}
