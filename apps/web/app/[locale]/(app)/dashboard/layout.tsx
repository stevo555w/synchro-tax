/**
 * Rôle : Layout du tableau de bord global. Le layout `(app)` parent a déjà
 * validé la session et hydraté `AuthProvider`; ce segment ne recharge donc
 * pas la session.
 *
 * Les comptes plateforme sont redirigés côté client. Cela conserve le
 * layout authentifié partagé pendant la navigation vers `/admin` et évite
 * un redirect serveur qui relançait tout le chargement de session.
 */

import type { ReactNode } from 'react';

import { PlatformDashboardRouteGate } from './platform-dashboard-route-gate';

/**
 * Rend le contenu du dashboard derrière le gate plateforme.
 *
 * @param props.children - Page de sélection des organisations.
 * @returns Le contenu si l'utilisateur est un membre standard; sinon un
 *          état de transition jusqu'à l'espace plateforme.
 */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <PlatformDashboardRouteGate>{children}</PlatformDashboardRouteGate>;
}
