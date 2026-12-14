'use client';

/**
 * @module features/accounting/overlay/resource-overlays
 *
 * @description Points d'entrée client des overlays Accounting. Les registres
 * contiennent des références de composants (fonctions) et doivent donc être
 * consommés dans le graphe client, plutôt que transmis comme données depuis
 * les layouts serveur.
 *
 * Chaque export fixe le registre et reçoit uniquement un `basePath`
 * sérialisable. Le layout serveur peut ainsi conserver ses contrôles
 * d'autorisation et son chargement des paramètres côté serveur.
 *
 * Dépend de :
 *   - `@/components/layout/resource-overlay` (`ResourceOverlay`);
 *   - `./registry` (registres plateforme et organisation).
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/accounting/layout.tsx`;
 *   - `app/[locale]/(app)/o/[organizationId]/accounting/layout.tsx`.
 */

import { ResourceOverlay } from '@/components/layout/resource-overlay';
import type { JSX } from 'react';

import { accountingOrganizationRegistry, accountingRegistry } from './registry';

/**
 * Monte l'overlay du catalogue comptable administré par la plateforme.
 *
 * @param props Préfixe de route Accounting sans locale.
 * @returns Overlay client configuré avec le registre plateforme strict.
 */
export function PlatformAccountingResourceOverlay({ basePath }: { basePath: string }): JSX.Element {
  return <ResourceOverlay registry={accountingRegistry} basePath={basePath} strictResourceMatch />;
}

/**
 * Monte l'overlay comptable dans le contexte de l'organisation active.
 *
 * @param props Préfixe de route Accounting sans locale, propre à l'organisation.
 * @returns Overlay client configuré avec le registre organisationnel strict.
 */
export function OrganizationAccountingResourceOverlay({
  basePath,
}: {
  basePath: string;
}): JSX.Element {
  return (
    <ResourceOverlay
      registry={accountingOrganizationRegistry}
      basePath={basePath}
      strictResourceMatch
    />
  );
}

PlatformAccountingResourceOverlay.displayName = 'PlatformAccountingResourceOverlay';
OrganizationAccountingResourceOverlay.displayName = 'OrganizationAccountingResourceOverlay';
