import type { ReactNode } from 'react';

import { TaxScopeWorkspaceLayout } from '@/features/tax/scope/workspace-layout';
import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

/**
 * Protects and scopes country-prefixed platform tax routes.
 *
 * @param props Children and locale route parameters.
 * @returns The authorized tax workspace for the active session country.
 */
export default function CountryTaxLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; countryCode: string }>;
}) {
  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_VALIDATE_RULES} params={params}>
      <TaxScopeWorkspaceLayout>{children}</TaxScopeWorkspaceLayout>
    </PlatformPermissionLayout>
  );
}
