'use client';

/**
 * Rôle : Parcours UI du cas d'usage `assign-platform-role`.
 *
 * Dépend de :
 *   - apps/web/features/access/api/api.ts
 *
 * Ressources DB touchées : roles, permissions, role_permissions, platform_role_assignments
 *
 * À implémenter :
 *   - export function Assign-platform-roleFlow()
 *
 * À respecter :
 *   - États chargement/succès/vide/erreur/refus gérés.
 *   - Navigation clavier et libellés accessibles.
 *
 * Migrations d'origine : 0003_organizations_access
 */
import type { ReactNode } from 'react';

export interface AssignPlatformRoleFlowProps {
  children?: ReactNode;
}

/** Composant AssignPlatformRoleFlow — squelette à compléter. */
export function AssignPlatformRoleFlow({ children }: AssignPlatformRoleFlowProps) {
  return <div data-component="assign-platform-role-flow">{children}</div>;
}
