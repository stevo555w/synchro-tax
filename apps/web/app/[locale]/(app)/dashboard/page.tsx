/**
 * Rôle : Page d'accueil authentifiée — sélection des organisations
 * accessibles (`/dashboard`). Le layout charge la session et les
 * organisations avant rendu ; le dashboard réutilise cette liste dans
 * son cache client.
 *
 * ⚠️ **Pas de fetch doublon au montage** — `<OrganizationDashboardLoader>`
 *    initialise React Query depuis `useAuth().organizations`. La reprise
 *    manuelle et l'actualisation restent disponibles après le premier rendu.
 *
 * ⚠️ **Pas de `getTranslations` ici** — toutes les traductions sont
 *    résolues côté client via `useTranslations` dans
 *    `<OrganizationDashboardLoader>` et `<OrganizationDashboard>`. Éviter le double-fetch server/client
 *    de traductions identiques.
 *
 * Dépend de :
 *   - `@/features/me/organizations/organization-dashboard`
 *     (`OrganizationDashboardLoader`, `OrganizationDashboard`)
 *
 * Utilisé par :
 *   - Route `/[locale]/dashboard` (authentifié, app shell)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0003_organizations_access` (memberships, roles)
 */

import { OrganizationDashboardLoader } from '@/features/me/organizations/organization-dashboard';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rend le dashboard avec les organisations de la session déjà chargée et
 * relaie l'éventuel message issu d'une redirection du portail.
 *
 * @param searchParams - Paramètres de requête résolus par Next.js.
 * @returns Le sélecteur d'organisations.
 */
export default async function DashboardOrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    portalError?: string | string[];
  }>;
}) {
  const { portalError } = await searchParams;
  return <OrganizationDashboardLoader portalAccessError={portalError === 'unavailable'} />;
}
