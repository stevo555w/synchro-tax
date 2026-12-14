/**
 * Protège l’espace fiscal de la plateforme et fournit l’overlay des types.
 *
 * Le rôle est vérifié par `PlatformPermissionLayout`; la permission
 * `platform.validate_rules` protège l’accès à l’administration. Le scope
 * serveur canonise les routes pays/global et monte l’overlay sur leur préfixe
 * correspondant.
 *
 * @param props Contenu du segment et paramètres de locale attendus par le garde.
 * @returns Segment fiscal protégé avec son registre d’overlay plateforme.
 */
import type { ReactNode } from 'react';

import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { TaxScopeWorkspaceLayout } from '@/features/tax/scope/workspace-layout';
import { PERMISSION } from '@/lib/constants/permissions';

interface TaxLayoutProps {
  /** Pages de catalogue/règles rendues sous l’espace fiscal plateforme. */
  children: ReactNode;
  /** Paramètres de locale transmis au garde de permissions. */
  params: Promise<{ locale: string }>;
}

export default function TaxLayout({ children, params }: TaxLayoutProps): ReactNode {
  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_VALIDATE_RULES} params={params}>
      <TaxScopeWorkspaceLayout>{children}</TaxScopeWorkspaceLayout>
    </PlatformPermissionLayout>
  );
}
