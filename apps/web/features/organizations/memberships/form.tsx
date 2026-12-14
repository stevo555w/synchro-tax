'use client';

/**
 * Rôle : Formulaire de `organization_memberships` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/organizations/memberships/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : organization_memberships
 *
 * À implémenter :
 *   - export function Form({ initial, onSubmit })
 *
 * À respecter :
 *   - react-hook-form + Zod resolver.
 *   - Le serveur reste l'autorité de validation.
 *
 * Migrations d'origine : 0003_organizations_access
 */
import type { ReactNode } from 'react';

export interface OrganizationMembershipsFormProps {
  children?: ReactNode;
}

/** Composant OrganizationMembershipsForm — squelette à compléter. */
export function OrganizationMembershipsForm({ children }: OrganizationMembershipsFormProps) {
  return <div data-component="memberships-form">{children}</div>;
}
