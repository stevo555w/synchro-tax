import { Suspense, type ReactNode } from 'react';

import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { ResourceOverlay } from '@/components/layout/resource-overlay';
import { accessControlRegistry } from '@/features/access/overlay/registry';
import { PERMISSION } from '@/lib/constants/permissions';

/**
 * Rôle : protéger l’espace Access et monter l’overlay partagé sur
 * les routes de liste.
 *
 * L’accès reste contrôlé par `PLATFORM_MANAGE_USERS`. Les fiches et
 * formulaires utilisent les paramètres de query de `ResourceOverlay`
 * (`?view=<id>`, `?edit=<id>` et `?create`) afin de rester au-dessus de la
 * liste courante, sans routes dédiées `[id]` ou `new`.
 *
 * Dépend de :
 *   - `PlatformPermissionLayout` pour la garde de permission plateforme;
 *   - `ResourceOverlay` et `accessControlRegistry` pour les fiches et formulaires;
 *   - `Suspense` pour la lecture client des paramètres de route.
 *
 * Utilisé par toutes les pages sous `/admin/access`.
 */
export default function AccessControlLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_MANAGE_USERS} params={params}>
      {children}
      <Suspense fallback={null}>
        <ResourceOverlay registry={accessControlRegistry} basePath="/admin/access" />
      </Suspense>
    </PlatformPermissionLayout>
  );
}
