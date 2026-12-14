import { Suspense, type ReactNode } from 'react';

import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { marketplaceGlobalRegistry } from '@/features/marketplace/overlay/registry';
import { adminPaths } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';

/**
 * Layout du module admin — Marketplace.
 *
 * ⚠️ Gère les référentiels GLOBAUX et la curation des marketplaces publiés :
 *    - catégories de produits (product_categories)
 *    - types de produits (product_types)
 *    - définitions d'attributs (product_attribute_definitions) ← déjà présent
 *    - suggestions de types (product_type_suggestions)
 *    - organisations ayant publié leur marketplace (curation plateforme)
 *
 * Les éléments propres à une organisation (catalog_items,
 * catalog_item_images, catalog_item_attribute_values, settings)
 * vivent sous `o/[organizationId]/marketplace/*` — PAS ici.
 *
 * Permission : `platform.manage_marketplace` (séparée de
 * `platform.manage_users` pour distinguer curation éditoriale
 * de gestion comptes).
 */
export default function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_MANAGE_MARKETPLACE} params={params}>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay
          registry={marketplaceGlobalRegistry}
          basePath={adminPaths.marketplace}
          strictResourceMatch
        />
      </Suspense>
    </PlatformPermissionLayout>
  );
}
