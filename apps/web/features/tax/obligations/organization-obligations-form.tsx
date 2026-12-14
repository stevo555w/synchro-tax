'use client';

/**
 * Rôle : Formulaire de `organization-obligations` — réservé aux valideurs de plateforme (platform.manage_references).
 *
 * Dépend de :
 *   - apps/web/features/tax/organization-obligations/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : organization_obligations
 *
 * À respecter :
 *   - Réservé aux rôles de plateforme.
 *   - La vraie vérification reste côté API.
 *
 * Migrations d'origine : 0007_tax_declarations
 */
import type { ReactNode } from 'react';

export interface OrganizationObligationsFormProps {
  children?: ReactNode;
}

/** Composant OrganizationObligationsForm — squelette à compléter. */
export function OrganizationObligationsForm({ children }: OrganizationObligationsFormProps) {
  return <div data-component="organization-obligations-form">{children}</div>;
}
