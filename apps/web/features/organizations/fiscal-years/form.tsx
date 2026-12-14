'use client';

/**
 * Rôle : Formulaire de `fiscal_years` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/organizations/fiscal-years/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : fiscal_years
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

export interface FiscalYearsFormProps {
  children?: ReactNode;
}

/** Composant FiscalYearsForm — squelette à compléter. */
export function FiscalYearsForm({ children }: FiscalYearsFormProps) {
  return <div data-component="fiscal-years-form">{children}</div>;
}
