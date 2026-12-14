'use client';

/**
 * Rôle : Formulaire de `organization_identifiers` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/organizations/identifiers/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : organization_identifiers
 *
 * À implémenter :
 *   - export function Form({ initial, onSubmit })
 *
 * À respecter :
 *   - react-hook-form + Zod resolver.
 *   - Le serveur reste l'autorité de validation.
 *
 * Migrations d'origine : 0013_cemac_multicountry
 */
import type { ReactNode } from 'react';

export interface OrganizationIdentifiersFormProps {
  children?: ReactNode;
}

/** Composant OrganizationIdentifiersForm — squelette à compléter. */
export function OrganizationIdentifiersForm({ children }: OrganizationIdentifiersFormProps) {
  return <div data-component="identifiers-form">{children}</div>;
}
