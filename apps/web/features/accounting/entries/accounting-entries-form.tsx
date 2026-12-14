'use client';

/**
 * Rôle : Formulaire de `accounting_entries` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/accounting/accounting-entries/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : accounting_entries
 *
 * À implémenter :
 *   - export function Form({ initial, onSubmit })
 *
 * À respecter :
 *   - react-hook-form + Zod resolver.
 *   - Le serveur reste l'autorité de validation.
 *
 * Migrations d'origine : 0004_accounting
 */
import type { ReactNode } from 'react';

export interface AccountingEntriesFormProps {
  children?: ReactNode;
}

/** Composant AccountingEntriesForm — squelette à compléter. */
export function AccountingEntriesForm({ children }: AccountingEntriesFormProps) {
  return <div data-component="accounting-entries-form">{children}</div>;
}
