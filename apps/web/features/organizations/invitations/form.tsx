'use client';

/**
 * Rôle : Formulaire de `invitations` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/organizations/invitations/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : invitations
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

export interface InvitationsFormProps {
  children?: ReactNode;
}

/** Composant InvitationsForm — squelette à compléter. */
export function InvitationsForm({ children }: InvitationsFormProps) {
  return <div data-component="invitations-form">{children}</div>;
}
