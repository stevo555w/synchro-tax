'use client';

/**
 * Rôle : Formulaire de `catalog_items` (react-hook-form + Zod).
 *
 * Dépend de :
 *   - apps/web/features/accounting/catalog-items/schema.ts
 *   - apps/web/components/common/confirm-dialog.tsx
 *
 * Ressources DB touchées : catalog_items
 *
 * À implémenter :
 *   - export function Form({ initial, onSubmit })
 *
 * À respecter :
 *   - react-hook-form + Zod resolver.
 *   - Le serveur reste l'autorité de validation.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import type { ReactNode } from 'react';

export interface CatalogItemsFormProps {
  children?: ReactNode;
}

/** Composant CatalogItemsForm — squelette à compléter. */
export function CatalogItemsForm({ children }: CatalogItemsFormProps) {
  return <div data-component="catalog-items-form">{children}</div>;
}
