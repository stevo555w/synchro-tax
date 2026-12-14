'use client';

/**
 * Rôle : Provider de notifications toast basé sur Base UI.
 * Monte le gestionnaire global une seule fois pour toute l'application.
 *
 * Dépend de :
 *   - `@workspace/ui/components/toast` (`Toaster`)
 *
 * À respecter :
 *   - `'use client'` OBLIGATOIRE — Base UI Toast s'appuie sur le contexte
 *     client et un gestionnaire partagé.
 *   - **Un seul `<Toaster />`** dans toute l'app — il connecte le
 *     gestionnaire exporté à son viewport.
 *
 * @example
 * ```tsx
 * import { toast } from '@workspace/ui/components/toast';
 * toast.add({ type: 'success', description: 'Facture enregistrée' });
 * ```
 */

import type { ReactNode } from 'react';
import { Toaster } from '@workspace/ui/components/toast';

export interface ToastProviderProps {
  /** Enfants à wrapper (généralement le reste de l'app). */
  children: ReactNode;
}

/**
 * Fournit le gestionnaire Base UI Toast à toute l'application.
 *
 * ⚠️ Ne PAS monter un autre `<Toaster />` ailleurs — un seul suffit
 * et évite les toasts dupliqués.
 */
export function ToastProvider({ children }: ToastProviderProps) {
  return <Toaster>{children}</Toaster>;
}
