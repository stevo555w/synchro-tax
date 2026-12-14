'use client';

/**
 * Rôle : Formulaire de `accounting_periods` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/accounting/accounting-periods/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : accounting_periods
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

export interface AccountingPeriodsFormProps {
  children?: ReactNode;
}

/** Composant AccountingPeriodsForm — squelette à compléter. */
export function AccountingPeriodsForm({ children }: AccountingPeriodsFormProps) {
  return <div data-component="accounting-periods-form">{children}</div>;
}
