'use client';

/**
 * Rôle : Formulaire de `user_sessions` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/auth/sessions/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : user_sessions
 *
 * À implémenter :
 *   - export function Form({ initial, onSubmit })
 *
 * À respecter :
 *   - react-hook-form + Zod resolver.
 *   - Le serveur reste l'autorité de validation.
 *
 * Migrations d'origine : 0002_identity
 */
import type { ReactNode } from 'react';

export interface UserSessionsFormProps {
  children?: ReactNode;
}

/** Composant UserSessionsForm — squelette à compléter. */
export function UserSessionsForm({ children }: UserSessionsFormProps) {
  return <div data-component="sessions-form">{children}</div>;
}
